import { describe, expect, it } from 'vitest';
import { BackupService } from '../../src/application/Backup.js';
import { ChangesHere } from '../../src/application/ChangesHere.js';
import { DeviceBackup, type BackupOnTheDrive } from '../../src/application/DeviceBackup.js';
import type { CloudFile, ICloudDrive } from '../../src/application/ports/ICloudDrive.js';
import { InMemoryScoreStore } from '../../src/application/ports/IScoreStore.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { howManySketches, howManyTakes, sketchesTogether, takesTogether } from '../../src/application/shelvesPutTogether.js';
import { ManualClock } from '../../src/infrastructure/testing/ManualClock.js';

/** A drive folder that knows when each file was written, by a clock the test moves. */
class FolderDrive implements ICloudDrive {
  readonly signedIn = true;
  readonly files = new Map<string, CloudFile & { content: string }>();
  now = 1_000;
  writes = 0;
  refusing = false;

  prepare(): void {}

  connect(): Promise<void> {
    return Promise.resolve();
  }

  list(): Promise<readonly CloudFile[]> {
    return Promise.resolve([...this.files.values()].map(({ content: _content, ...file }) => file));
  }

  read(id: string): Promise<string> {
    const found = this.files.get(id);
    return found === undefined ? Promise.reject(new Error('gone')) : Promise.resolve(found.content);
  }

  write(name: string, content: string, replacing: string | null): Promise<CloudFile> {
    if (this.refusing) {
      return Promise.reject(new Error('Google Drive could not be reached.'));
    }
    this.writes += 1;
    const id = replacing ?? `file-${String(this.writes)}`;
    this.files.set(id, { id, name, content, modifiedAtMs: this.now });
    return Promise.resolve({ id, name });
  }

  trash(id: string): Promise<void> {
    this.files.delete(id);
    return Promise.resolve();
  }

  names(): string[] {
    return [...this.files.values()].map((file) => file.name).sort();
  }
}

/** How many devices have been given a word of their own, over a whole test. */
function words(): () => string {
  let made = 0;
  return () => `word${String((made += 1))}`;
}

/** What a browser keeps for the site, which it may clear. */
function browser() {
  return {
    settings: new InMemorySettingsStore(),
    takes: new InMemorySettingsStore(),
    sketches: new InMemorySettingsStore(),
    memory: new InMemorySettingsStore(),
  };
}

function device(drive: FolderDrive, newId: () => string, kind = 'iPad', keeps = browser()) {
  const changes = new ChangesHere(() => drive.now);
  const takes = changes.watching(keeps.takes);
  const backup = new BackupService({
    stores: new Map([
      ['settings', keeps.settings],
      ['takes', takes],
      ['sketches', keeps.sketches],
    ]),
    together: new Map([
      ['takes', takesTogether],
      ['sketches', sketchesTogether],
    ]),
    scoreStore: new InMemoryScoreStore(),
    clock: new ManualClock(5_000),
    reread: () => Promise.resolve(),
  });
  const own = new DeviceBackup({
    drive,
    backup,
    memory: keeps.memory,
    changes,
    device: kind,
    newId,
    counted: new Map([
      ['takes', { thing: 'recording', howMany: howManyTakes }],
      ['sketches', { thing: 'sketch', things: 'sketches', howMany: howManySketches }],
    ]),
    settingsKey: 'settings',
    passing: new Set(['settings']),
    now: () => drive.now,
  });
  return {
    keeps,
    own,
    changes,
    /** Records these, each named by when. */
    record: (...at: number[]) => {
      const kept = (keeps.takes.read() as { takes?: unknown[] } | null)?.takes ?? [];
      takes.write({ takes: [...kept, ...at.map((savedAtMs) => ({ id: `take-${String(savedAtMs)}`, savedAtMs }))] });
    },
    recorded: () => ((keeps.takes.read() as { takes?: { savedAtMs: number }[] } | null)?.takes ?? []).map((take) => take.savedAtMs),
  };
}

const theOne = (backups: readonly BackupOnTheDrive[]): BackupOnTheDrive => {
  const [only] = backups;
  if (only === undefined || backups.length > 1) {
    throw new Error(`one backup, and there are ${String(backups.length)}`);
  }
  return only;
};

describe('the backup of a device', () => {
  it('goes to a file of its own, which every change after is written over', async () => {
    const drive = new FolderDrive();
    const newId = words();
    const ipad = device(drive, newId);
    const pc = device(drive, newId, 'Windows');
    ipad.record(1);
    pc.record(2);
    await ipad.own.sync();
    drive.now = 2_000;
    await pc.own.sync();

    drive.now = 3_000;
    ipad.record(3);
    const backups = await ipad.own.sync();

    expect(drive.names()).toEqual(['Backup of Windows (word2).json', 'Backup of iPad (word1).json']);
    // Newest first, with which of them is this one.
    expect(backups.map(({ device: of, sentAtMs, ours }) => ({ of, sentAtMs, ours }))).toEqual([
      { of: 'iPad', sentAtMs: 3_000, ours: true },
      { of: 'Windows', sentAtMs: 2_000, ours: false },
    ]);
  });

  it('is sent only where something is in it that was not, and never empty', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive, words());
    await ipad.own.sync();
    expect(drive.writes).toBe(0);

    ipad.record(1);
    await ipad.own.sync();
    // The settings are synced on their own, and are no reason to send it all.
    ipad.keeps.settings.write({ volume: 3 });
    await ipad.own.sync();
    expect(drive.writes).toBe(1);

    ipad.record(2);
    await ipad.own.sync();
    expect(drive.writes).toBe(2);
  });

  it('holds no scores, which the drive has', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive, words());
    ipad.record(1);
    await ipad.own.sync();

    const [file] = [...drive.files.values()];
    expect(JSON.parse(file?.content ?? '')).toMatchObject({ scores: [], stores: { takes: { takes: [{ id: 'take-1' }] } } });
  });

  it('is never written over by the device once its browser has cleared it', async () => {
    const drive = new FolderDrive();
    const newId = words();
    const before = device(drive, newId);
    before.record(1, 2, 3);
    await before.own.sync();

    // Everything gone, and the word it went by with it.
    const after = device(drive, newId);
    await after.own.sync();
    after.record(4);
    const backups = await after.own.sync();

    expect(drive.names()).toEqual(['Backup of iPad (word1).json', 'Backup of iPad (word2).json']);
    const old = backups.find((backup) => !backup.ours);
    expect(await after.own.putBack(old ?? theOne([]))).toEqual([
      { thing: 'recording', many: 3 },
      { thing: 'sketch', things: 'sketches', many: 0 },
    ]);
    expect(after.recorded()).toEqual([1, 2, 3, 4]);
  });

  it('is left as it was where the shelves come up empty and the word does not', async () => {
    // A database that would not open: the small store, with the word in it,
    // is there all the same.
    const drive = new FolderDrive();
    const newId = words();
    const before = device(drive, newId);
    before.record(1, 2, 3, 4);
    await before.own.sync();
    before.keeps.takes.write({ takes: [] });

    const shut = device(drive, newId, 'iPad', before.keeps);
    shut.record(5);
    await shut.own.sync();

    expect(drive.names()).toEqual(['Backup of iPad (word1).json', 'Backup of iPad (word2).json']);
    expect([...drive.files.values()][0]?.content).toContain('take-4');
  });

  it('is the same one still where a few recordings were thrown away', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive, words());
    ipad.record(1, 2, 3, 4);
    await ipad.own.sync();
    ipad.keeps.takes.write({ takes: [{ id: 'take-1', savedAtMs: 1 }, { id: 'take-2', savedAtMs: 2 }] });

    await ipad.own.sync();

    expect(drive.names()).toEqual(['Backup of iPad (word1).json']);
    expect([...drive.files.values()][0]?.content).not.toContain('take-4');
  });

  it('is gone on with by the cleared device it was put back on, and not by another', async () => {
    const drive = new FolderDrive();
    const newId = words();
    const before = device(drive, newId);
    before.record(1, 2);
    const kept = theOne(await before.own.sync());

    const pc = device(drive, newId, 'Windows');
    await pc.own.putBack(kept);
    const cleared = device(drive, newId);
    await cleared.own.putBack(kept);
    cleared.record(3);
    await cleared.own.sync();
    await pc.own.sync();

    expect(drive.names()).toEqual(['Backup of Windows (word2).json', 'Backup of iPad (word1).json']);
  });

  it('gives its settings only to a device of the same kind', async () => {
    const drive = new FolderDrive();
    const newId = words();
    const before = device(drive, newId);
    before.record(1);
    before.keeps.settings.write({ delayOfTheKeys: 40 });
    const kept = theOne(await before.own.sync());

    const ipad = device(drive, newId);
    const pc = device(drive, newId, 'Windows');
    pc.keeps.settings.write({ delayOfTheKeys: 5 });
    await ipad.own.putBack(kept);
    await pc.own.putBack(kept);

    expect([ipad.keeps.settings.read(), pc.keeps.settings.read()]).toEqual([{ delayOfTheKeys: 40 }, { delayOfTheKeys: 5 }]);
    expect(pc.recorded()).toEqual([1]);
  });

  it('is owed from the first change on, until the drive has it', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive, words());
    expect(ipad.own.unsentSinceMs).toBeNull();

    drive.now = 2_000;
    ipad.record(1);
    drive.now = 3_000;
    ipad.record(2);
    expect([ipad.own.unsentSinceMs, ipad.own.changedAtMs]).toEqual([2_000, 3_000]);

    drive.refusing = true;
    await expect(ipad.own.sync()).rejects.toThrow('could not be reached');
    expect(ipad.own.unsentSinceMs).toBe(2_000);

    drive.refusing = false;
    await ipad.own.sync();
    expect(ipad.own.unsentSinceMs).toBeNull();
  });

  it('is taken off the drive when asked, and is no file of any other name', async () => {
    const drive = new FolderDrive();
    await drive.write('library.json', '{}', null);
    await drive.write('Backup of a friend.json', '{}', null);
    const ipad = device(drive, words());
    ipad.record(1);
    const kept = theOne(await ipad.own.sync());

    await ipad.own.deleteFromTheDrive(kept);

    expect(drive.names()).toEqual(['Backup of a friend.json', 'library.json']);
    expect(await ipad.own.sync()).toEqual([]);
  });
});
