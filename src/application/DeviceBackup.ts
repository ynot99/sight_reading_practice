import { readBackup, type BackupService } from './Backup.js';
import type { ChangesHere } from './ChangesHere.js';
import type { CloudFile, ICloudDrive } from './ports/ICloudDrive.js';
import type { ISettingsStore } from './ports/ISettingsStore.js';
import type { SyncProgress } from './SyncProgress.js';

/** The most a sync of the backup asks the drive: the folder listed, and the file written. */
export const DEVICE_REQUESTS_AT_MOST = 2;

/** So many of one thing, to be said in words. */
export interface CountedThing {
  readonly thing: string;
  /** Said of more than one, where an s is not enough. */
  readonly things?: string;
  readonly many: number;
}

/** What is counted on a shelf, and how. */
export interface WhatIsCounted {
  readonly thing: string;
  readonly things?: string;
  readonly howMany: (shelf: unknown) => number;
}

/** A device's backup, as the drive's folder shows it without its being read. */
export interface BackupOnTheDrive {
  readonly fileId: string;
  /** What the device is: "iPad". */
  readonly device: string;
  /** Which of them it is: a word it made up for itself. */
  readonly id: string;
  /** When it was last sent, or `null` where the drive does not say. */
  readonly sentAtMs: number | null;
  /** Whether it is the backup of this device. */
  readonly ours: boolean;
}

/** What this device remembers of its own backup, kept apart from what is backed up. */
interface Remembered {
  readonly id: string;
  /** What was last sent, told by its mark. */
  readonly mark: string;
  /** How many of each thing were in it, by shelf. */
  readonly counts: Readonly<Record<string, number>>;
}

export interface DeviceBackupDependencies {
  readonly drive: ICloudDrive;
  readonly backup: Pick<BackupService, 'shelves' | 'restore'>;
  /**
   * Where this device remembers which backup is its own. Never in a backup:
   * put back on another device, it would have two of them write one file.
   */
  readonly memory: ISettingsStore;
  readonly changes: Pick<ChangesHere, 'sinceMs' | 'latestMs' | 'sent' | 'unsentSince'>;
  /** What this device is, as its browser gives it away: "iPad". */
  readonly device: string;
  readonly newId: () => string;
  /** What is counted, by the shelf it is on. */
  readonly counted: ReadonlyMap<string, WhatIsCounted>;
  /** The shelf of the settings, which only a device of the same kind takes. */
  readonly settingsKey: string;
  /** Shelves that change by themselves while the page is open, and are no reason to send. */
  readonly passing: ReadonlySet<string>;
  readonly now: () => number;
}

const NAMED = /^Backup of (.+) \(([a-z0-9]+)\)\.json$/;

function nameOf(device: string, id: string): string {
  return `Backup of ${device} (${id}).json`;
}

/** A text told from another by a short mark: sameness is all that is asked of it. */
function markOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193);
  }
  return `${text.length.toString(36)}-${(hash >>> 0).toString(36)}`;
}

/**
 * A backup of each device on the drive: everything it keeps but the scores,
 * which the drive has already, in a file of the device's own.
 *
 * The recordings, the readings and the plans were on one device and nowhere
 * else, and a browser may clear what a site keeps - Safari does, a week
 * unvisited. So it goes with every sync that finds it changed, unasked.
 *
 * What it must never do is send a cleared device over its own good backup.
 * The word a device goes by is kept with the rest and goes with it, so a
 * cleared one is a new device and begins a file of its own. And where the word
 * is left and the shelves are not - a database that would not open - there
 * being less than half of anything that was sent before is taken for that:
 * a new file is begun, and the old one is left as it was. A reader who had
 * thrown half their recordings away has a file too many.
 */
export class DeviceBackup {
  private readonly deps: DeviceBackupDependencies;

  constructor(dependencies: DeviceBackupDependencies) {
    this.deps = dependencies;
  }

  /** Since when the drive has not had what is kept here, or `null` where it has. */
  get unsentSinceMs(): number | null {
    return this.deps.changes.sinceMs;
  }

  /** The last change here that a backup is for. */
  get changedAtMs(): number {
    return this.deps.changes.latestMs ?? 0;
  }

  /** Sends this device's backup where it has changed, and says what backups the drive has, the newest first. */
  async sync(progress?: SyncProgress): Promise<readonly BackupOnTheDrive[]> {
    const drive = progress === undefined ? this.deps.drive : progress.counting(this.deps.drive);
    const since = this.deps.changes.sent();
    try {
      const files = await drive.list();
      const written = await this.send(drive, files);
      if (written === null) {
        progress?.spare(1);
        return this.backupsAmong(files);
      }
      return this.backupsAmong([
        ...files.filter((file) => file.id !== written.id),
        { ...written, modifiedAtMs: this.deps.now() },
      ]);
    } catch (error) {
      this.deps.changes.unsentSince(since);
      throw error;
    }
  }

  /**
   * Adds to this device what a backup on the drive has and it has not, and
   * says how much of each thing came.
   *
   * The settings only from a device of the same kind: the volume, the delay of
   * the keys and the size of the page are of the iPad they were set on.
   */
  async putBack(from: BackupOnTheDrive): Promise<readonly CountedThing[]> {
    await this.deps.drive.connect();
    const document = readBackup(JSON.parse(await this.deps.drive.read(from.fileId)));
    const alike = from.device === this.deps.device;
    const stores = Object.fromEntries(
      Object.entries(document.stores).filter(([key]) => alike || key !== this.deps.settingsKey),
    );
    const before = this.countsOf(this.deps.backup.shelves().stores);
    await this.deps.backup.restore({ ...document, stores });
    const after = this.countsOf(this.deps.backup.shelves().stores);
    // A cleared device goes on with the backup it had: all that is in it is
    // here again, so what is sent over it next has no less.
    if (alike && this.remembered() === null) {
      this.remember({ id: from.id, mark: '', counts: {} });
    }
    return [...this.deps.counted].map(([key, { thing, things }]) => ({
      thing,
      ...(things === undefined ? {} : { things }),
      many: (after[key] ?? 0) - (before[key] ?? 0),
    }));
  }

  /** Takes a backup off the drive, into its bin. This device's own is sent again once something changes here. */
  async deleteFromTheDrive(backup: BackupOnTheDrive): Promise<void> {
    await this.deps.drive.connect();
    await this.deps.drive.trash(backup.fileId);
  }

  /** Writes the backup where there is anything in it that was not in the last, or nothing. */
  private async send(drive: ICloudDrive, files: readonly CloudFile[]): Promise<CloudFile | null> {
    const document = this.deps.backup.shelves();
    const counts = this.countsOf(document.stores);
    if (Object.values(counts).every((many) => many === 0)) {
      return null;
    }
    const mark = markOf(
      JSON.stringify(Object.entries(document.stores).filter(([key]) => !this.deps.passing.has(key))),
    );
    const last = this.remembered();
    if (last?.mark === mark) {
      return null;
    }
    const cleared = last !== null && Object.entries(last.counts).some(([key, many]) => (counts[key] ?? 0) * 2 < many);
    const id = last === null || cleared ? this.deps.newId() : last.id;
    const name = nameOf(this.deps.device, id);
    const written = await drive.write(
      name,
      JSON.stringify(document),
      files.find((file) => file.name === name)?.id ?? null,
    );
    this.remember({ id, mark, counts });
    return { id: written.id, name };
  }

  private countsOf(stores: Readonly<Record<string, unknown>>): Record<string, number> {
    return Object.fromEntries([...this.deps.counted].map(([key, { howMany }]) => [key, howMany(stores[key])]));
  }

  private backupsAmong(files: readonly CloudFile[]): readonly BackupOnTheDrive[] {
    const mine = this.remembered()?.id;
    return files
      .flatMap((file): BackupOnTheDrive[] => {
        const [, device, id] = NAMED.exec(file.name) ?? [];
        return device === undefined || id === undefined
          ? []
          : [{ fileId: file.id, device, id, sentAtMs: file.modifiedAtMs ?? null, ours: id === mine }];
      })
      .sort((left, right) => (right.sentAtMs ?? 0) - (left.sentAtMs ?? 0));
  }

  private remembered(): Remembered | null {
    const kept = this.deps.memory.read() as Partial<Record<keyof Remembered, unknown>> | null;
    if (typeof kept !== 'object' || kept === null || typeof kept.id !== 'string' || typeof kept.mark !== 'string') {
      return null;
    }
    const counts = typeof kept.counts === 'object' && kept.counts !== null ? Object.entries(kept.counts) : [];
    return {
      id: kept.id,
      mark: kept.mark,
      counts: Object.fromEntries(counts.filter((entry): entry is [string, number] => typeof entry[1] === 'number')),
    };
  }

  private remember(what: Remembered): void {
    this.deps.memory.write(what);
  }
}
