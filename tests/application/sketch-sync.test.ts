import { describe, expect, it } from 'vitest';
import type { CloudFile, ICloudDrive } from '../../src/application/ports/ICloudDrive.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { SketchLibrary } from '../../src/application/SketchLibrary.js';
import { SketchVersions } from '../../src/application/SketchVersions.js';
import {
  SKETCHES_FILE,
  SketchSync,
  whatTheDriveHas,
  type SketchOnTheDrive,
  type SketchSyncOutcome,
} from '../../src/application/SketchSync.js';
import type { HeardBeat, MidiFileEvent } from '../../src/domain/midi/MidiFile.js';

/** A folder on the drive, shared by the devices of a test; a write can be made to fail. */
class FolderDrive implements ICloudDrive {
  readonly signedIn = true;
  readonly files = new Map<string, { id: string; content: string }>();
  writes = 0;
  failing = false;
  /** Run as each read is answered: another device writing between this one's read and its write. */
  meanwhile: (() => void) | null = null;
  private made = 0;

  prepare(): void {}

  connect(): Promise<void> {
    return Promise.resolve();
  }

  list(): Promise<readonly CloudFile[]> {
    return Promise.resolve([...this.files].map(([name, file]) => ({ id: file.id, name })));
  }

  read(id: string): Promise<string> {
    const found = [...this.files.values()].find((file) => file.id === id);
    const answer = found === undefined ? Promise.reject(new Error('gone')) : Promise.resolve(found.content);
    this.meanwhile?.();
    return answer;
  }

  trash(id: string): Promise<void> {
    for (const [name, file] of this.files) {
      if (file.id === id) {
        this.files.delete(name);
      }
    }
    return Promise.resolve();
  }

  write(name: string, content: string, replacing: string | null): Promise<CloudFile> {
    if (this.failing) {
      return Promise.reject(new Error('The drive could not be reached.'));
    }
    this.writes += 1;
    const id = replacing ?? `file-${String((this.made += 1))}`;
    this.files.set(name, { id, content });
    return Promise.resolve({ id, name });
  }

  /** What the drive holds, read plainly: each sketch's id, title and revision. */
  holds(): [string, string, number][] {
    const read = JSON.parse(this.files.get(SKETCHES_FILE)?.content ?? '{"sketches":[]}') as {
      sketches: { id: string; title: string; revision: number }[];
    };
    return read.sketches.map(({ id, title, revision }) => [id, title, revision] as [string, string, number]).sort();
  }
}

const on = (atMs: number, midi: number): MidiFileEvent => ({ kind: 'noteOn', atMs, midi, velocity: 89 / 127 });
const off = (atMs: number, midi: number): MidiFileEvent => ({ kind: 'noteOff', atMs, midi });
const PLAYED: readonly MidiFileEvent[] = [on(0, 60), off(300, 60), on(500, 64), off(800, 64)];
const BEATS: readonly HeardBeat[] = [
  { atMs: 0, beat: 0, beatsInBar: 4 },
  { atMs: 500, beat: 1, beatsInBar: 4 },
];

/** A device: its sketches, its sync to the shared drive, and which sketch it has open. */
function device(drive: FolderDrive) {
  let open: string | null = null;
  const versions = new SketchVersions(new InMemorySettingsStore(), () => 1_000);
  const sketches = new SketchLibrary(new InMemorySettingsStore(), () => 1_000, versions);
  const sync = new SketchSync({ drive, sketches });
  return {
    sketches,
    versions,
    sync: () => sync.sync(open),
    bring: (id: string) => sync.bringHere(id),
    deleteFromTheDrive: (id: string) => sync.deleteFromTheDrive(id),
    edit: (id: string | null) => {
      open = id;
    },
    titles: () => sketches.list().map((sketch) => sketch.title).sort(),
  };
}

type Device = ReturnType<typeof device>;

/** What a sync says the drive has and the device does not: the sketches there are to bring here. */
function offered(each: Device, outcome: SketchSyncOutcome): readonly SketchOnTheDrive[] {
  return outcome.onTheDrive.filter(({ id }) => each.sketches.find(id) === null);
}

/** A sync's outcome as counts, and what it offers, by what the reader is shown of each. */
function said(each: Device, outcome: SketchSyncOutcome) {
  return {
    sent: outcome.sent,
    brought: outcome.brought,
    conflicts: outcome.conflicts,
    offered: offered(each, outcome).map(({ id, title, begunAtMs, sketch }) => ({ id, title, begunAtMs, noteCount: sketch.noteCount })),
  };
}

describe('the sketches kept the same on every device that has them', () => {
  it('offers one begun on another device rather than bringing it, and keeps it in step once brought', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const older = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Older', 1);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 2);

    const sent = await ipad.sync();
    expect(said(ipad, sent)).toEqual({ sent: 2, brought: 0, conflicts: 0, offered: [] });
    // Listed all the same, as the drive has them, newest first.
    expect(sent.onTheDrive.map(({ title, sketch }) => [title, sketch.events])).toEqual([
      ['Idea', idea.events],
      ['Older', older.events],
    ]);
    const written = drive.files.get(SKETCHES_FILE)?.id;
    // Offered, newest first, and not brought.
    expect(said(pc, await pc.sync())).toEqual({
      sent: 0,
      brought: 0,
      conflicts: 0,
      offered: [
        { id: idea.id, title: 'Idea', begunAtMs: 2, noteCount: 2 },
        { id: older.id, title: 'Older', begunAtMs: 1, noteCount: 2 },
      ],
    });
    expect(pc.titles()).toEqual([]);

    await pc.bring(idea.id);
    expect(pc.sketches.find(idea.id)?.events).toEqual(idea.events);
    expect(pc.sketches.find(idea.id)?.beats).toEqual(idea.beats);
    expect(pc.sketches.unsentSinceMs).toBeNull();
    // In step on both: nothing to send, and the drive not written again.
    const writes = drive.writes;
    expect(offered(pc, await pc.sync()).map(({ title }) => title)).toEqual(['Older']);
    expect((await ipad.sync()).sent).toBe(0);
    expect(drive.writes).toBe(writes);
    // Written again, it is the same file, not another beside it.
    pc.sketches.rename(idea.id, 'Again');
    await pc.sync();
    expect(drive.files.get(SKETCHES_FILE)?.id).toBe(written);
  });

  it('takes a change made on one device to the other that has it, a revision on', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    await ipad.sync();
    await pc.bring(idea.id);

    pc.sketches.changeTheNotes(idea.id, PLAYED.slice(0, 2));
    pc.sketches.rename(idea.id, 'Better');
    expect((await pc.sync()).sent).toBe(1);
    expect((await ipad.sync()).brought).toBe(1);

    expect(ipad.sketches.find(idea.id)?.title).toBe('Better');
    expect(ipad.sketches.find(idea.id)?.noteCount).toBe(1);
    expect(drive.holds()).toEqual([[idea.id, 'Better', 2]]);
  });

  it('keeps both where one was changed on each device: the drive\'s taken, this one\'s among its versions', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    await ipad.sync();
    await pc.bring(idea.id);

    pc.sketches.changeTheNotes(idea.id, PLAYED.slice(0, 2));
    ipad.sketches.changeTheNotes(idea.id, [...PLAYED, on(900, 67), off(1_000, 67)]);
    await pc.sync();
    const synced = await ipad.sync();
    expect([synced.sent, synced.brought, synced.conflicts]).toEqual([0, 1, 1]);

    // The drive's notes; the iPad's a version of it, and no second sketch anywhere.
    expect(ipad.sketches.find(idea.id)?.noteCount).toBe(1);
    expect(ipad.titles()).toEqual(['Idea']);
    expect(ipad.versions.of(idea.id).map((version) => [version.why, version.sketch.noteCount])).toEqual([['drive', 3]]);
    expect(ipad.sketches.unsentSinceMs).toBeNull();
    expect(offered(pc, await pc.sync())).toEqual([]);
    expect(drive.holds().map(([, title]) => title)).toEqual(['Idea']);
  });

  it('takes one deleted here off this device only, and offers it back', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    await ipad.sync();
    await pc.bring(idea.id);

    ipad.sketches.remove(idea.id);
    const synced = await ipad.sync();
    expect([synced.sent, offered(ipad, synced).map(({ title }) => title)]).toEqual([0, ['Idea']]);
    expect(drive.holds()).toEqual([[idea.id, 'Idea', 1]]);
    expect(pc.titles()).toEqual(['Idea']);
    expect(offered(pc, await pc.sync())).toEqual([]);

    await ipad.bring(idea.id);
    expect(ipad.titles()).toEqual(['Idea']);
    await expect(ipad.bring('nowhere')).rejects.toThrow('no longer on the drive');
  });

  it('leaves the sketch open in the editor as it is, and settles it at the sync after', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    await ipad.sync();
    await pc.bring(idea.id);

    pc.sketches.rename(idea.id, 'Renamed on the PC');
    await pc.sync();
    ipad.edit(idea.id);
    expect((await ipad.sync()).brought).toBe(0);
    expect(ipad.titles()).toEqual(['Idea']);

    ipad.edit(null);
    expect((await ipad.sync()).brought).toBe(1);
    expect(ipad.titles()).toEqual(['Renamed on the PC']);
  });

  it('sends one the drive has at an older revision than here, a revision past both', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    await ipad.sync();
    ipad.sketches.rename(idea.id, 'Twice');
    await ipad.sync();
    ipad.sketches.rename(idea.id, 'Thrice');
    await ipad.sync();
    expect(drive.holds()).toEqual([[idea.id, 'Thrice', 3]]);
    // The drive put back to an older file of it, at revision 1.
    const file = drive.files.get(SKETCHES_FILE);
    drive.files.set(SKETCHES_FILE, {
      id: file?.id ?? '',
      content: (file?.content ?? '').replace('"revision":3', '"revision":1'),
    });

    expect((await ipad.sync()).sent).toBe(1);
    expect(drive.holds()).toEqual([[idea.id, 'Thrice', 4]]);
  });

  it('loses nothing where two devices change one sketch and sync at the same moment', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    await ipad.sync();
    await pc.bring(idea.id);

    ipad.sketches.rename(idea.id, 'Idea, iPad');
    pc.sketches.rename(idea.id, 'Idea, PC');
    await Promise.all([ipad.sync(), pc.sync()]);
    // However the two went, a sync each after and both changes are on both.
    await ipad.sync();
    await pc.sync();
    await ipad.sync();
    // One sketch on both and on the drive, under one of the two names; the
    // other name kept as a version on the device whose change it was.
    const kept = ipad.sketches.find(idea.id)?.title ?? '';
    expect(['Idea, iPad', 'Idea, PC']).toContain(kept);
    for (const each of [ipad, pc]) {
      expect([each.titles(), offered(each, await each.sync())]).toEqual([[kept], []]);
    }
    expect(drive.holds().map(([, title]) => title)).toEqual([kept]);
    const lost = kept === 'Idea, iPad' ? 'Idea, PC' : 'Idea, iPad';
    const loser = lost === 'Idea, PC' ? pc : ipad;
    expect(loser.versions.of(idea.id).map((version) => version.sketch.title)).toContain(lost);
  });

  it('settles again where another device wrote the drive between this one\'s reading it and writing it', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    await ipad.sync();
    await pc.bring(idea.id);
    ipad.sketches.rename(idea.id, 'Idea, iPad');
    await ipad.sync();
    const theIpads = drive.files.get(SKETCHES_FILE)?.content ?? '';
    // Put back to the PC's last sight of it, and the iPad's written again
    // just after the PC has read it.
    ipad.sketches.rename(idea.id, 'Idea, iPad');
    pc.sketches.rename(idea.id, 'Idea, PC');
    drive.files.set(SKETCHES_FILE, { id: drive.files.get(SKETCHES_FILE)?.id ?? '', content: theIpads.replace('"revision":2', '"revision":1').replace('Idea, iPad', 'Idea') });
    let reads = 0;
    drive.meanwhile = () => {
      reads += 1;
      if (reads === 1) {
        drive.files.set(SKETCHES_FILE, { id: drive.files.get(SKETCHES_FILE)?.id ?? '', content: theIpads });
      }
    };

    expect(said(pc, await pc.sync())).toEqual({ sent: 0, brought: 1, conflicts: 1, offered: [] });
    expect(pc.titles()).toEqual(['Idea, iPad']);
    expect(pc.versions.of(idea.id)[0]?.sketch.title).toBe('Idea, PC');
    expect(drive.holds().map(([, title]) => title)).toEqual(['Idea, iPad']);
  });

  it('writes after settling three times, however often another device writes meanwhile', async () => {
    const drive = new FolderDrive();
    const pc = device(drive);
    const ipad = device(drive);
    const mine = pc.sketches.begin({ events: PLAYED, beats: BEATS }, 'Mine', 1);
    const shared = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Shared', 2);
    await ipad.sync();
    await pc.sync();
    await pc.bring(shared.id);
    // Changed on the iPad, to be brought in the first round only.
    ipad.sketches.rename(shared.id, 'Shared, renamed');
    await ipad.sync();
    pc.sketches.rename(mine.id, 'Mine, again');
    let reads = 0;
    drive.meanwhile = () => {
      reads += 1;
      const file = drive.files.get(SKETCHES_FILE);
      drive.files.set(SKETCHES_FILE, { id: file?.id ?? '', content: `${file?.content ?? ''} ` });
    };

    const synced = await pc.sync();
    expect([synced.sent, synced.brought]).toEqual([1, 1]);
    // Read twice a time, three times.
    expect(reads).toBe(6);
    expect(drive.holds().map(([, title]) => title).sort()).toEqual(['Mine, again', 'Shared, renamed']);
  });

  it('keeps as a version a sketch written over at its own revision, the drive\'s taken', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    await ipad.sync();
    // The PC in step at revision 1, with other notes than the drive's.
    pc.sketches.takeFromTheDrive({ ...idea, title: 'Idea, PC' }, 1);

    expect(said(pc, await pc.sync())).toEqual({ sent: 0, brought: 1, conflicts: 1, offered: [] });
    expect(pc.titles()).toEqual(['Idea']);
    expect(pc.versions.of(idea.id)[0]?.sketch.title).toBe('Idea, PC');
    // In step and the same: nothing.
    expect(said(ipad, await ipad.sync())).toEqual({ sent: 0, brought: 0, conflicts: 0, offered: [] });
    // Open, it is left for the sync after.
    const other = device(drive);
    other.sketches.takeFromTheDrive({ ...idea, title: 'Elsewhere' }, 1);
    other.edit(idea.id);
    expect((await other.sync()).conflicts).toBe(0);
    expect(other.titles()).toEqual(['Elsewhere']);
  });

  it('takes a sketch off the drive and nothing else, and writes nothing where it is not there', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const kept = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Kept', 1);
    const old = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Old', 2);
    await ipad.sync();
    ipad.sketches.remove(old.id);
    const file = drive.files.get(SKETCHES_FILE)?.id;

    await pc.deleteFromTheDrive(old.id);
    expect(drive.holds()).toEqual([[kept.id, 'Kept', 1]]);
    // Written over the one file, not beside it.
    expect(drive.files.get(SKETCHES_FILE)?.id).toBe(file);
    expect(offered(pc, await pc.sync()).map(({ title }) => title)).toEqual(['Kept']);
    // Not there, nothing is written.
    const writes = drive.writes;
    await pc.deleteFromTheDrive(old.id);
    await pc.deleteFromTheDrive('sketch-nobody');
    expect(drive.writes).toBe(writes);
    // A device that still has it sends it back.
    const again = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Again', 3);
    await ipad.sync();
    await pc.deleteFromTheDrive(again.id);
    await ipad.sync();
    expect(drive.holds().map(([, title]) => title).sort()).toEqual(['Again', 'Kept']);
  });

  it('takes a sketch off the drive without writing over one another device sent meanwhile', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const old = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Old', 1);
    await ipad.sync();
    const before = drive.files.get(SKETCHES_FILE)?.content ?? '';
    const sent = device(drive);
    const meanwhile = sent.sketches.begin({ events: PLAYED, beats: BEATS }, 'Sent meanwhile', 2);
    await sent.sync();
    const after = drive.files.get(SKETCHES_FILE)?.content ?? '';
    // Put back to before it was sent, and sent just after the PC has read it.
    const id = drive.files.get(SKETCHES_FILE)?.id ?? '';
    drive.files.set(SKETCHES_FILE, { id, content: before });
    drive.meanwhile = () => {
      drive.meanwhile = null;
      drive.files.set(SKETCHES_FILE, { id, content: after });
    };

    await pc.deleteFromTheDrive(old.id);
    expect(drive.holds().map(([each]) => each)).toEqual([meanwhile.id]);
  });

  it('marks nothing sent where the drive could not be written, and sends it at the next sync', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    await ipad.sync();
    ipad.sketches.rename(idea.id, 'Renamed');

    drive.failing = true;
    await expect(ipad.sync()).rejects.toThrow('could not be reached');
    expect(ipad.sketches.forTheDrive().map(({ unsent }) => unsent)).toEqual([true]);

    drive.failing = false;
    expect((await ipad.sync()).sent).toBe(1);
    expect(drive.holds()).toEqual([[idea.id, 'Renamed', 2]]);
  });

  it('takes the chords kept on one device to another, and those let go of on either off both', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    ipad.sketches.keepTheChord([60, 64, 67]);
    ipad.sketches.keepTheChord([57, 60, 64]);
    expect(ipad.sketches.unsentSinceMs).not.toBeNull();
    // With no sketch to send, the chords are still sent.
    await ipad.sync();
    expect(ipad.sketches.unsentSinceMs).toBeNull();
    await pc.sync();
    expect(pc.sketches.keptChords()).toEqual([[60, 64, 67], [57, 60, 64]]);
    expect(pc.sketches.unsentSinceMs).toBeNull();

    pc.sketches.letGoOfTheChord([60, 64, 67]);
    await pc.sync();
    await ipad.sync();
    expect(ipad.sketches.keptChords()).toEqual([[57, 60, 64]]);
    // The last let go of, the drive says none rather than nothing.
    ipad.sketches.letGoOfTheChord([57, 60, 64]);
    await ipad.sync();
    await pc.sync();
    expect(pc.sketches.keptChords()).toEqual([]);
    // In step, the drive is not written again.
    const writes = drive.writes;
    await pc.sync();
    await ipad.sync();
    expect(drive.writes).toBe(writes);
  });

  it('keeps what each device kept, and lets go of what each let go of, where both changed the chords between syncs', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    // Kept on each before either ever synced: both kept.
    ipad.sketches.keepTheChord([60, 64, 67]);
    pc.sketches.keepTheChord([53, 57, 60]);
    await ipad.sync();
    await pc.sync();
    await ipad.sync();
    expect(ipad.sketches.keptChords()).toEqual([[60, 64, 67], [53, 57, 60]]);
    expect(pc.sketches.keptChords()).toEqual([[60, 64, 67], [53, 57, 60]]);

    ipad.sketches.letGoOfTheChord([60, 64, 67]);
    ipad.sketches.keepTheChord([55, 59, 62]);
    pc.sketches.letGoOfTheChord([53, 57, 60]);
    pc.sketches.keepTheChord([57, 60, 64]);
    await pc.sync();
    await ipad.sync();
    await pc.sync();
    expect(ipad.sketches.keptChords()).toEqual([[57, 60, 64], [55, 59, 62]]);
    expect(pc.sketches.keptChords()).toEqual([[57, 60, 64], [55, 59, 62]]);
  });

  it('settles the chords again where another device wrote the drive between this one\'s reading it and writing it', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    ipad.sketches.keepTheChord([60, 64, 67]);
    await ipad.sync();
    await pc.sync();
    const id = drive.files.get(SKETCHES_FILE)?.id ?? '';
    pc.sketches.keepTheChord([53, 57, 60]);
    await pc.sync();
    const after = drive.files.get(SKETCHES_FILE)?.content ?? '';
    drive.files.set(SKETCHES_FILE, { id, content: JSON.stringify({ version: 1, sketches: [], chords: [[60, 64, 67]] }) });
    // The PC's chord lands on the drive just after the iPad has read it.
    drive.meanwhile = () => {
      drive.meanwhile = null;
      drive.files.set(SKETCHES_FILE, { id, content: after });
    };
    ipad.sketches.keepTheChord([55, 59, 62]);
    await ipad.sync();
    expect(ipad.sketches.keptChords()).toEqual([[60, 64, 67], [53, 57, 60], [55, 59, 62]]);
    await pc.sync();
    expect(pc.sketches.keptChords()).toEqual([[60, 64, 67], [53, 57, 60], [55, 59, 62]]);
  });

  it('leaves the chords here as they were where the drive could not be written, and sends them at the next sync', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    ipad.sketches.keepTheChord([60, 64, 67]);
    drive.failing = true;
    await expect(ipad.sync()).rejects.toThrow('could not be reached');
    expect(ipad.sketches.unsentSinceMs).not.toBeNull();
    drive.failing = false;
    await ipad.sync();
    expect(ipad.sketches.unsentSinceMs).toBeNull();
    await device(drive).sync();
    expect(JSON.parse(drive.files.get(SKETCHES_FILE)?.content ?? '{}')).toMatchObject({ chords: [[60, 64, 67]] });
  });

  it('keeps the chords on the drive where a sketch is taken off it, and takes this device\'s where the drive has none', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const old = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Old', 1);
    ipad.sketches.keepTheChord([60, 64, 67]);
    await ipad.sync();
    await ipad.deleteFromTheDrive(old.id);
    const pc = device(drive);
    await pc.sync();
    expect(pc.sketches.keptChords()).toEqual([[60, 64, 67]]);

    // A file from before the drive had chords: this device's are the list.
    const id = drive.files.get(SKETCHES_FILE)?.id ?? '';
    drive.files.set(SKETCHES_FILE, { id, content: JSON.stringify({ version: 1, sketches: [] }) });
    await pc.sync();
    expect(pc.sketches.keptChords()).toEqual([[60, 64, 67]]);
    expect(JSON.parse(drive.files.get(SKETCHES_FILE)?.content ?? '{}')).toMatchObject({ chords: [[60, 64, 67]] });
    // Chords on the drive that do not hold together are left out.
    drive.files.set(SKETCHES_FILE, {
      id,
      content: JSON.stringify({ version: 1, sketches: [], chords: [[60, 64, 67], [60], [60, 128], 'C', [57, 64, 60]] }),
    });
    await pc.sync();
    expect(pc.sketches.keptChords()).toEqual([[60, 64, 67], [57, 60, 64]]);
  });

  it('reads past what on the drive it cannot, and a file that is no list at all as an empty drive', async () => {
    const drive = new FolderDrive();
    const pc = device(drive);
    const good = { id: 'good', title: 'Good', begunAtMs: 1, events: [], beats: [], key: [0, 0] };
    drive.files.set(SKETCHES_FILE, {
      id: 'file-9',
      content: JSON.stringify({
        version: 1,
        sketches: [
          { ...good, revision: 2 },
          { ...good, id: 'no-revision' },
          { ...good, id: 'half', revision: 1.5 },
          { ...good, id: 'nought', revision: 0 },
          { id: 'broken', revision: 1 },
          null,
        ],
      }),
    });
    expect(offered(pc, await pc.sync()).map(({ id }) => id)).toEqual(['good']);
    // Written back without what it could not read.
    pc.sketches.begin({ events: PLAYED, beats: BEATS }, 'Mine', 3);
    await pc.sync();
    expect(drive.holds().map(([, title]) => title)).toEqual(['Good', 'Mine']);

    const other = new FolderDrive();
    other.files.set(SKETCHES_FILE, { id: 'file-1', content: 'not json' });
    const fresh = device(other);
    fresh.sketches.begin({ events: PLAYED, beats: BEATS }, 'Mine', 1);
    expect((await fresh.sync()).sent).toBe(1);
    expect(other.holds().map(([, title]) => title)).toEqual(['Mine']);
  });
});

describe('what the drive has of a sketch, against the one here', () => {
  it('is newer only past the revision here, changed on both where this one was changed too, and newer at that revision where it was written over', () => {
    const library = new SketchLibrary(new InMemorySettingsStore(), () => 0);
    const mine = library.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    const other = { ...mine, title: 'Elsewhere' };
    for (const revision of [1, 2, 3]) {
      for (const unsent of [false, true]) {
        for (const theirs of [mine, other]) {
          for (const theirRevision of [1, 2, 3]) {
            const said = whatTheDriveHas({ sketch: mine, revision, unsent }, { sketch: theirs, revision: theirRevision });
            const expected =
              theirRevision > revision
                ? unsent
                  ? 'changed on both'
                  : 'newer'
                : theirRevision === revision && !unsent && theirs !== mine
                  ? 'changed on both'
                  : 'nothing new';
            expect(said, `${String(revision)} ${String(unsent)} ${theirs.title} ${String(theirRevision)}`).toBe(expected);
          }
        }
      }
    }
  });

  it('is read for one sketch, with the revision the drive has it at', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    const sync = new SketchSync({ drive, sketches: ipad.sketches });
    expect(await sync.theDrivesCopyOf(idea.id)).toBeNull();
    await ipad.sync();
    ipad.sketches.rename(idea.id, 'Again');
    await ipad.sync();
    const copy = await sync.theDrivesCopyOf(idea.id);
    expect([copy?.sketch.title, copy?.revision]).toEqual(['Again', 2]);
    expect(await sync.theDrivesCopyOf('nowhere')).toBeNull();
  });

  it('is passed over for the one here where that is asked: kept as a version, and this one sent over it next', async () => {
    const drive = new FolderDrive();
    const ipad = device(drive);
    const pc = device(drive);
    const idea = ipad.sketches.begin({ events: PLAYED, beats: BEATS }, 'Idea', 1);
    await ipad.sync();
    await pc.bring(idea.id);
    pc.sketches.rename(idea.id, 'Idea, PC');
    await pc.sync();
    const theirs = await new SketchSync({ drive, sketches: ipad.sketches }).theDrivesCopyOf(idea.id);
    if (theirs === null) {
      throw new Error('expected the drive to have it');
    }
    ipad.sketches.keepThisOneOver(theirs.sketch, theirs.revision);
    expect(ipad.versions.of(idea.id).map((version) => [version.why, version.sketch.title])).toEqual([['passed over', 'Idea, PC']]);
    expect(said(ipad, await ipad.sync())).toEqual({ sent: 1, brought: 0, conflicts: 0, offered: [] });
    expect(drive.holds()).toEqual([[idea.id, 'Idea', 3]]);
    // And the other device takes it, as it would any newer one.
    await pc.sync();
    expect(pc.titles()).toEqual(['Idea']);
    // Of a sketch not here, nothing.
    ipad.sketches.keepThisOneOver({ ...theirs.sketch, id: 'nowhere' }, 9);
    expect(ipad.sketches.find('nowhere')).toBeNull();
    expect(ipad.versions.of('nowhere')).toEqual([]);
  });
});
