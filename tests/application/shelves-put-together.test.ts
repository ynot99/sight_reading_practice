import { describe, expect, it } from 'vitest';
import type { MidiFileEvent } from '../../src/domain/midi/MidiFile.js';
import { DrillProgress } from '../../src/application/drill/DrillProgress.js';
import { InMemorySettingsStore, type ISettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { PracticeHistory, type PracticeAttempt } from '../../src/application/PracticeHistory.js';
import {
  plansTogether,
  readingsTogether,
  sketchesTogether,
  takesTogether,
  timeTogether,
  versionsTogether,
  type PutTogether,
} from '../../src/application/shelvesPutTogether.js';
import { SketchLibrary } from '../../src/application/SketchLibrary.js';
import { SketchVersions } from '../../src/application/SketchVersions.js';
import { TakeLibrary } from '../../src/application/TakeLibrary.js';
import { TimeToday } from '../../src/application/TimeToday.js';

/**
 * Two shelves as the libraries themselves write them down, put together and
 * read back by the same library: a change of how one is written fails here.
 */
function together(put: PutTogether, here: (store: ISettingsStore) => void, there: (store: ISettingsStore) => void): ISettingsStore {
  const mine = new InMemorySettingsStore();
  const theirs = new InMemorySettingsStore();
  here(mine);
  there(theirs);
  const both = new InMemorySettingsStore();
  both.write(put(mine.read(), theirs.read()));
  // Put back a second time, it adds nothing.
  expect(put(both.read(), theirs.read())).toEqual(both.read());
  return both;
}

/** One key, struck and let go of. */
const played = (midi: number): readonly MidiFileEvent[] => [
  { kind: 'noteOn', atMs: 0, midi, velocity: 80 },
  { kind: 'noteOff', atMs: 500, midi },
];
const NOTE = played(60);

describe('two copies of a shelf put together', () => {
  it('has the recordings of both, oldest first', () => {
    const keeping = (...at: number[]) => (store: ISettingsStore) => {
      const takes = new TakeLibrary(store);
      for (const atMs of at) {
        takes.keepTake({ events: NOTE, beats: [], durationMs: atMs, noteCount: 1 }, atMs);
      }
    };

    const takes = new TakeLibrary(together(takesTogether, keeping(2_000, 4_000), keeping(1_000, 2_000, 3_000)));
    takes.load();

    expect(takes.list().map((take) => take.savedAtMs).sort()).toEqual([1_000, 2_000, 3_000, 4_000]);
  });

  it('has the readings of both, the passages in the order they were last read', () => {
    const attempt = (atMs: number, overall = 0.5): PracticeAttempt => ({ atMs, overall, grade: 'C', completed: true });
    const both = together(
      readingsTogether,
      (store) => {
        const history = new PracticeHistory(store);
        history.record('Canon', attempt(10));
        history.record('Berceuse', attempt(20));
      },
      (store) => {
        const history = new PracticeHistory(store);
        history.record('Canon', attempt(5, 0.9));
        history.record('Canon', attempt(10));
        history.record('Etude', attempt(15));
        history.record('Canon', attempt(30));
      },
    );

    const read = both.read() as { passages: Record<string, readonly PracticeAttempt[]> };
    expect(Object.entries(read.passages).map(([key, readings]) => [key, readings.map(({ atMs }) => atMs)])).toEqual([
      ['Etude', [15]],
      ['Berceuse', [20]],
      ['Canon', [5, 10, 30]],
    ]);
    const history = new PracticeHistory(both);
    history.load();
    expect(history.summary('Canon')).toMatchObject({ attempts: 3, best: 0.9 });
  });

  it('has the sketches of both, one both have as it is here', () => {
    const begun = (title: string, atMs: number) => (store: ISettingsStore) => {
      const sketches = new SketchLibrary(store, () => atMs);
      sketches.begin({ events: NOTE, beats: [] }, title, atMs);
      const shared = sketches.begin({ events: NOTE, beats: [] }, 'Shared', 1_000);
      sketches.rename(shared.id, `Shared, as in ${title}`);
    };

    const sketches = new SketchLibrary(together(sketchesTogether, begun('Here', 3_000), begun('There', 2_000)), () => 0);
    sketches.load();

    expect(sketches.list().map((sketch) => sketch.title).sort()).toEqual(['Here', 'Shared, as in Here', 'There']);
  });

  it('has the versions of a sketch from both, newest first', () => {
    const at = (...moments: number[]) => (store: ISettingsStore) => {
      let now = 0;
      const versions = new SketchVersions(store, () => now);
      const sketches = new SketchLibrary(new InMemorySettingsStore(), () => 0);
      const sketch = sketches.begin({ events: NOTE, beats: [] }, 'Idea', 1_000);
      for (const [index, moment] of moments.entries()) {
        now = moment;
        versions.keep({ ...sketch, events: played(60 + index) }, 'drive');
      }
    };

    const both = together(versionsTogether, at(2_000), at(1_000, 3_000));

    const read = both.read() as { sketches: Record<string, readonly { at: number }[]> };
    expect(Object.values(read.sketches).map((versions) => versions.map((version) => version.at))).toEqual([
      [3_000, 2_000, 1_000],
    ]);
  });

  it('has the longer time of a day, and not the two added up', () => {
    const DAY = new Date(2026, 11, 20, 12).getTime();
    const spent = (ms: number, atMs: number) => (store: ISettingsStore) => {
      new TimeToday(store).add(atMs, ms);
    };
    const other = DAY - 3 * 86_400_000;

    const time = new TimeToday(together(timeTogether, spent(600_000, DAY), (store) => {
      spent(900_000, DAY)(store);
      const both = new TimeToday(store);
      both.load();
      both.add(other, 300_000);
    }));
    time.load();

    expect([time.msOn(DAY), time.msOn(other)]).toEqual([900_000, 300_000]);
  });

  it('has the plan of a piece both have as it is here', () => {
    const plan = (name: string, sectionBars: number) => (store: ISettingsStore) => {
      const progress = new DrillProgress(store);
      progress.keep(name, { sectionBars, at: 0, finishedAtMs: null });
      progress.keep('Shared', { sectionBars, at: 0, finishedAtMs: null });
    };

    const plans = new DrillProgress(together(plansTogether, plan('Here', 4), plan('There', 8)));
    plans.load();

    expect(['Here', 'There', 'Shared'].map((piece) => plans.of(piece)?.sectionBars)).toEqual([4, 8, 4]);
  });

  it('is the one there is, where the other holds nothing', () => {
    for (const put of [takesTogether, readingsTogether, sketchesTogether, versionsTogether, timeTogether, plansTogether]) {
      const shelf = { version: 1, something: [1] };
      expect([put(null, shelf), put(shelf, null), put(shelf, undefined), put(null, null)]).toEqual([shelf, shelf, shelf, null]);
    }
  });
});
