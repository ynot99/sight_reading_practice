import type { ISettingsStore } from './ports/ISettingsStore.js';

/**
 * When what is kept here was last changed with the drive not yet told.
 *
 * Told by the shelves themselves, as they are written: each library writes
 * its own whenever it changes, so nothing that keeps something new can be
 * forgotten here.
 */
export class ChangesHere {
  private readonly now: () => number;
  private since: number | null = null;
  private latest: number | null = null;

  constructor(now: () => number) {
    this.now = now;
  }

  /** The first change the drive has not had, or `null` where it has had them all. */
  get sinceMs(): number | null {
    return this.since;
  }

  /** The last change there was on this visit, sent or not. */
  get latestMs(): number | null {
    return this.latest;
  }

  /** Counts all there is as sent, and gives back since when it was not, to be said again by `unsentSince` where it did not go. */
  sent(): number | null {
    const since = this.since;
    this.since = null;
    return since;
  }

  unsentSince(atMs: number | null): void {
    this.since = atMs ?? this.since;
  }

  /** The same shelf, every change of it noticed. */
  watching(store: ISettingsStore): ISettingsStore {
    const changed = (): void => {
      this.latest = this.now();
      this.since ??= this.latest;
    };
    return {
      read: () => store.read(),
      write: (value) => {
        store.write(value);
        changed();
      },
      clear: () => {
        store.clear();
        changed();
      },
    };
  }
}
