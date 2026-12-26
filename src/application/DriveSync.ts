import { DEVICE_REQUESTS_AT_MOST, type BackupOnTheDrive, type DeviceBackup } from './DeviceBackup.js';
import type { LibrarySync, SyncOutcome } from './LibrarySync.js';
import type { StoredScoreSummary } from './ports/IScoreStore.js';
import type { SettingsRepository } from './SettingsRepository.js';
import { SETTINGS_REQUESTS_AT_MOST, type SettingsSync, type SettingsSyncOutcome } from './SettingsSync.js';
import { SKETCH_REQUESTS_AT_MOST, type SketchLeftOpen, type SketchSync, type SketchSyncOutcome } from './SketchSync.js';
import { SyncProgress, type SyncProgressShown } from './SyncProgress.js';

/**
 * How long after the last change here the Sync button presses itself.
 *
 * Long enough that a run of changes - stars given to three scores, a setting
 * tried and put back, the notes of a phrase written into a sketch - goes in
 * one sync rather than one each. His: "auto sync з debounce у 30 секунд".
 * Ten seconds since a sketch is edited on one device and opened on another
 * a moment later: half a minute was long enough to get up and cross the
 * room, and the other device then opened the sketch as it was before.
 */
export const SYNC_AFTER_QUIET_MS = 10_000;

/**
 * How long after the first change to what only the backup carries it is sent.
 *
 * Every reading is such a change, and the backup is a megabyte or two: sent
 * after each, it would go up between any two runs. Told from the first change
 * and not from the last, or a reader who never rests would never be backed up.
 */
export const BACKUP_WITHIN_MS = 5 * 60_000;

export interface DriveSyncOutcome {
  readonly library: SyncOutcome;
  readonly settings: SettingsSyncOutcome;
  readonly sketches: SketchSyncOutcome;
  /** The backups the drive has, this device's among them. */
  readonly backups: readonly BackupOnTheDrive[];
}

export interface DriveSyncDependencies {
  readonly library: Pick<LibrarySync, 'sync'>;
  readonly settings: Pick<SettingsSync, 'sync'>;
  readonly sketches: Pick<SketchSync, 'sync'>;
  /** This device's backup, which goes last: a sync changes what is in it. */
  readonly device: Pick<DeviceBackup, 'sync' | 'unsentSinceMs' | 'changedAtMs'>;
  /** When the sketches were last changed here with the drive not yet told, or `null`: see `SketchLibrary.unsentSinceMs`. */
  readonly sketchesUnsentSinceMs: () => number | null;
  /** The scores kept here, as they stand. */
  readonly scores: () => readonly StoredScoreSummary[];
  /** When the shared settings last changed, and where the last sync is remembered. */
  readonly repository: SettingsRepository;
  /** Wall-clock milliseconds. */
  readonly now: () => number;
}

/**
 * One sync of everything the drive carries, and whether this device has
 * anything the drive has not yet had.
 *
 * Only this device's side can be known without signing in: what another
 * device has sent is on the drive, and the drive is not asked until the
 * reader presses. So "something to sync" means something changed *here* since
 * the last sync - a score kept, its marks, a shared setting. Opening a piece
 * is not a change worth asking for: it travels with the next sync all the
 * same.
 */
export class DriveSync {
  private readonly deps: DriveSyncDependencies;

  constructor(dependencies: DriveSyncDependencies) {
    this.deps = dependencies;
  }

  /**
   * One sync of everything, leaving as it is the sketch open on the page
   * (`openSketch`): see `SketchSync`. How far it has got is told as it goes,
   * in requests to the drive: see `SyncProgress`.
   */
  async sync(tell?: (shown: SyncProgressShown) => void, openSketch: SketchLeftOpen = null): Promise<DriveSyncOutcome> {
    // The library is synced first, and what comes after it is held back for
    // until it knows how much it will ask.
    const after = SETTINGS_REQUESTS_AT_MOST + SKETCH_REQUESTS_AT_MOST + DEVICE_REQUESTS_AT_MOST;
    const progress = tell === undefined ? undefined : new SyncProgress(tell, after);
    const library = await this.deps.library.sync(progress);
    const settings = await this.deps.settings.sync(progress);
    const sketches = await this.deps.sketches.sync(openSketch, progress);
    const backups = await this.deps.device.sync(progress);
    // At least as late as anything now here: a score brought from a device
    // whose clock runs ahead would otherwise look like a change made since.
    this.deps.repository.rememberTheSync(Math.max(this.deps.now(), this.latestChange()));
    return { library, settings, sketches, backups };
  }

  /**
   * When a sync nobody pressed for is due: `SYNC_AFTER_QUIET_MS` after the last change
   * here, and every change puts it off again; or `BACKUP_WITHIN_MS` after the
   * first change that only the backup carries, whichever comes sooner. `null`
   * while the drive has had everything.
   */
  get dueAtMs(): number | null {
    const unsaved = this.deps.device.unsentSinceMs;
    const due = [
      ...(this.hasSomethingToSync ? [this.latestChange() + SYNC_AFTER_QUIET_MS] : []),
      ...(unsaved === null ? [] : [unsaved + BACKUP_WITHIN_MS]),
    ];
    return due.length === 0 ? null : Math.min(...due);
  }

  /** The moment of the last change here: a score kept, its marks, a shared setting, or what only the backup carries. */
  get latestChangeAtMs(): number {
    return Math.max(this.latestChange(), this.deps.device.changedAtMs);
  }

  /**
   * Whether this device has something for the others that the drive has not
   * had. Not what only the backup carries: it goes by itself, and a button
   * standing after every reading would ask for a press nobody owes.
   */
  get hasSomethingToSync(): boolean {
    // A sketch says itself whether the drive has had it, whatever the clocks.
    if (this.deps.sketchesUnsentSinceMs() !== null) {
      return true;
    }
    const last = this.deps.repository.lastSyncedAtMs;
    if (last === null) {
      return this.deps.scores().length > 0 || this.deps.repository.sharedSettings().changedAtMs > 0;
    }
    return this.latestChange() > last;
  }

  private latestChange(): number {
    let latest = Math.max(this.deps.repository.sharedSettings().changedAtMs, this.deps.sketchesUnsentSinceMs() ?? 0);
    for (const score of this.deps.scores()) {
      latest = Math.max(latest, score.savedAtMs, score.markedAtMs ?? 0);
    }
    return latest;
  }
}
