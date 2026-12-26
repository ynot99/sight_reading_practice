import { type StoredSketch } from '../application/SketchLibrary.js';
import type { SketchOnTheDrive, SketchSyncOutcome } from '../application/SketchSync.js';
import type { SettingsSyncOutcome } from '../application/SettingsSync.js';
import { howHardItIs } from '../application/ScoreLibrary.js';
import type { DriveScore } from '../application/LibrarySync.js';
import type { SyncProgressShown } from '../application/SyncProgress.js';
import { BRING_HERE_ICON, LOOK_ICON, TRASH_ICON } from './icons.js';
import { countOf, howMuchIsWritten } from './inWords.js';
import { anIconButton } from './dom.js';
import type { AppView } from './AppView.js';

/** What happened to the settings, as the status line says it. */
const SETTINGS_WENT: Readonly<Record<SettingsSyncOutcome, string>> = {
  sent: 'sent',
  brought: 'brought here',
  same: 'already the same',
};

/** How often, at most, coming back to the page syncs it: see `syncOnComingBack`. */
const SYNCED_ON_COMING_BACK_AT_MOST_EVERY_MS = 60_000;

/** How long the Sync button says how a sync ended: a glance, the ring going out from it once. */
const SYNC_ENDING_SHOWN_MS = 1_000;

/** A score the drive has, by name and how hard it is - a hollow star where only its notes say. */
function theTitleWithItsStars(score: DriveScore): string {
  const hard = howHardItIs(score);
  return hard === null
    ? score.title
    : `${score.title} · ${String(hard.stars)}${hard.saidBy === 'the reader' ? '★' : '☆'}`;
}

/**
 * What a sync did with the sketches, in a sentence: what went and came, and
 * - only where there were any - which had been changed on two devices at
 * once, and where this device's change went.
 */
function theSketchesSynced(sketches: SketchSyncOutcome): string {
  const said = [`Sketches sent ${String(sketches.sent)}, brought here ${String(sketches.brought)}`];
  if (sketches.conflicts > 0) {
    said.push(
      `${String(sketches.conflicts)} changed on two devices at once: the drive's taken, this device's kept among its versions`,
    );
  }
  return `${said.join('; ')}.`;
}

/** So many scores and so many sketches, whichever of the two there are. */
function scoresAndSketches(scores: number, sketches: number): string {
  return [scores > 0 ? countOf(scores, 'score') : '', sketches > 0 ? countOf(sketches, 'sketch', 'sketches') : '']
    .filter((said) => said !== '')
    .join(' and ');
}

/** A device with a cross on it: taken off this device, the drive keeping its own. */
const TAKE_OFF_THIS_DEVICE_ICON =
  'M13 8.2l-1-1-4 4-4-4-1 1 4 4-4 4 1 1 4-4 4 4 1-1-4-4 4-4zM19 1H9c-1.1 0-2 .9-2 2v3h2V4h10v16H9v-2H7v3c0 1.1.9 2 2 2h10c1.1 0 2-.9 2-2V3c0-1.1-.9-2-2-2z';

/**
 * What syncing with the drive asks of the view: its elements and the
 * runtime, the lists of scores and sketches drawn again, the sketch open
 * and a sketch looked at as it was, the drawer's chords, and a button or
 * a question made as the view makes them.
 */
export type TheViewOfTheSync = Pick<
  AppView,
  | 'chordsBeside'
  | 'deviceBackups'
  | 'doc'
  | 'drawingShown'
  | 'el'
  | 'listen'
  | 'runtime'
  | 'scoreShelf'
  | 'sheets'
  | 'sketchShown'
  | 'sketchesList'
  | 'transport'
  | 'writtenDown'
>;

/**
 * Syncing with the drive, as the page shows it: signing in by a code, a
 * sync pressed for or pressing itself after a quiet spell or as the page
 * is come back to, the Sync button and how far a sync has got and how it
 * ended, a sketch open taken from the drive underneath the editor, and
 * what only the drive has - scores offered, sketches kept there.
 *
 * Its own state is whether a sync is under way, how the last ended or
 * failed, the timers that press the button and take its ending off, and
 * the scores and sketches the drive last had; the sync itself is the
 * runtime's, asked of it through `TheViewOfTheSync`.
 */
export class DriveSyncing {
  private readonly host: TheViewOfTheSync;
  /** The Sync button pressing itself, set for `SYNC_AFTER_QUIET_MS` after the last change. */
  private syncTimer: ReturnType<typeof setTimeout> | null = null;
  /** When a sync nobody pressed for last began as the page was opened or come back to: see `syncOnComingBack`. */
  private syncedOnComingBackAtMs: number | null = null;
  /**
   * The sketch open in the editor that a sync under way may take from the
   * drive underneath it, having nothing in it to undo: see `syncWithTheDrive`.
   */
  sketchTakenUnderTheEditor: string | null = null;
  /** Whether a sync is under way, pressed for or not. */
  private syncing = false;
  /**
   * The last sync that failed, and the change it failed on.
   *
   * The button does not press itself again for that change: what failed once
   * with nothing different will fail again, every half minute, for as long as
   * the page is open. A new change, or a press, tries again.
   */
  private syncFailed: { readonly change: number; readonly why: string } | null = null;
  /**
   * How the sync the button stood for has just ended, shown on it for a
   * moment, and the timer that takes it off; `null` the rest of the time.
   */
  private syncEnded: { readonly how: 'synced' | 'failed'; readonly timer: ReturnType<typeof setTimeout> } | null = null;
  /** The scores the drive had at the last sync and this device had not: see `scoresNotHere`. */
  private scoresOnlyOnTheDrive: readonly DriveScore[] = [];
  /** The sketches the drive had at the last sync: see `showTheSketchesOnTheDrive`. */
  private sketchesOnTheDrive: readonly SketchOnTheDrive[] = [];

  constructor(host: TheViewOfTheSync) {
    this.host = host;
  }

  /** Lets go of the timers, as the view goes: a press set for later, and a sync's ending shown. */
  dispose(): void {
    if (this.syncTimer !== null) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.syncEnded !== null) {
      clearTimeout(this.syncEnded.timer);
      this.syncEnded = null;
    }
  }

  /**
   * Makes the library the same here as on the drive, and says what happened.
   *
   * The scores the drive has and this device does not are listed rather than
   * brought: what is kept here is the reader's choice.
   */
  async signInWithACode(): Promise<void> {
    this.host.el.driveCode.disabled = true;
    this.host.el.driveStatus.textContent = 'Asking Google for a code…';
    try {
      await this.host.runtime.codeSignIn.signInWithCode(({ code, url }) => {
        this.host.el.driveStatus.textContent = `On a phone or a computer, open ${url} and enter ${code}`;
      });
    } catch (error) {
      this.host.el.driveStatus.textContent =
        error instanceof Error ? error.message : 'Google did not let the trainer in.';
      return;
    } finally {
      this.host.el.driveCode.disabled = false;
    }
    await this.syncWithTheDrive();
  }

  async syncWithTheDrive(): Promise<void> {
    // Only a sync the button stood for says on it how it ended: one with
    // nothing to send, as the page is come back to, has no button to say it on.
    const stood = !this.host.el.scoreSync.hidden;
    let ended: 'synced' | 'failed' = 'synced';
    this.syncing = true;
    const change = this.host.runtime.driveSync.latestChangeAtMs;
    this.host.el.driveSync.disabled = true;
    this.host.el.scoreSync.disabled = true;
    this.showHowFarTheSyncHasGot({ answered: 0, expected: null });
    this.offerToSync();
    try {
      // The sketch open on the page is left as it is, to be settled at the
      // next sync - where it has a change to undo, which is of the notes
      // here. With none, there is nothing of it to lose: what the drive has
      // newer is taken, and shown, as the page opened on it from another
      // device's last sketch has to be.
      const open = (): string | null => {
        const sketch = this.host.el.sheetRoll.hidden ? undefined : this.host.drawingShown.theOtherRollShowing?.sketch;
        if (sketch === undefined) {
          return null;
        }
        if (sketch.before.length === 0 && sketch.after.length === 0) {
          this.sketchTakenUnderTheEditor = sketch.id;
          return null;
        }
        return sketch.id;
      };
      const { library, settings, sketches, backups } = await this.host.runtime.driveSync.sync((shown) => {
        this.showHowFarTheSyncHasGot(shown);
      }, open);
      if (sketches.brought > 0) {
        this.showTheSketchTakenUnderTheEditor();
      }
      this.host.el.driveStatus.textContent = `Synced. Sent ${String(library.sent)}, brought here ${String(library.brought)}. ${theSketchesSynced(sketches)} Settings ${SETTINGS_WENT[settings]}.`;
      this.scoresOnlyOnTheDrive = library.onlyOnTheDrive;
      this.showWhatOnlyTheDriveHas();
      this.sketchesOnTheDrive = sketches.onTheDrive;
      this.host.deviceBackups.show(backups);
      this.host.scoreShelf.renderScores();
      this.host.sketchesList.renderSketches();
      // Chords kept on another device are in the drawer, if it is open.
      this.host.chordsBeside.showTheChordsOfTheKey();
    } catch (error) {
      const why = error instanceof Error ? error.message : 'Google Drive could not be reached.';
      this.host.el.driveStatus.textContent = why;
      this.syncFailed = { change, why };
      ended = 'failed';
    } finally {
      this.syncing = false;
      this.sketchTakenUnderTheEditor = null;
      this.showHowFarTheSyncHasGot(null);
      this.host.el.driveSync.disabled = false;
      this.host.el.scoreSync.disabled = false;
      if (stood) {
        this.showHowTheSyncEnded(ended);
      }
      this.offerToSync();
    }
  }

  /**
   * Says on the Sync button for a moment how the sync ended: synced, and
   * only then gone, since a button that vanishes leaves nothing to say
   * whether it went; or failed, and then waiting on a press as before.
   */
  private showHowTheSyncEnded(how: 'synced' | 'failed'): void {
    if (this.syncEnded !== null) {
      clearTimeout(this.syncEnded.timer);
    }
    const timer = setTimeout(() => {
      this.syncEnded = null;
      this.standTheSyncButton();
    }, SYNC_ENDING_SHOWN_MS);
    this.syncEnded = { how, timer };
  }

  /**
   * Says how far the sync under way has got, as the share of its requests
   * to the drive answered: round the edge of the button by the clock, and
   * in words in the settings. Before it is known how many there will be,
   * the edge breathes and the words say only that it syncs. `null` once
   * none is under way.
   */
  private showHowFarTheSyncHasGot(shown: SyncProgressShown | null): void {
    const button = this.host.el.scoreSync;
    const share = shown === null || shown.expected === null ? null : shown.answered / shown.expected;
    if (share === null) {
      button.style.removeProperty('--sync-share');
    } else {
      button.style.setProperty('--sync-share', share.toFixed(3));
    }
    if (shown === null) {
      delete button.dataset['syncMeasured'];
      return;
    }
    button.dataset['syncMeasured'] = String(share !== null);
    this.host.el.driveStatus.textContent = share === null ? 'Syncing…' : `Syncing… ${String(Math.round(share * 100))}%`;
  }

  /**
   * Draws the sketch open in the editor again as the sync has left it, where
   * the drive's was taken underneath it: see `showTheSketchAgain`.
   */
  private showTheSketchTakenUnderTheEditor(): void {
    if (this.sketchTakenUnderTheEditor !== null) {
      this.host.sketchShown.showTheSketchAgain(this.sketchTakenUnderTheEditor);
    }
  }

  /**
   * Syncs without a press as the page is opened and each time it is come
   * back to - from the other device, as often as not, with what was done
   * there waiting on the drive, which is not asked otherwise until something
   * changes here. Only where the drive can be asked without a press - Google
   * opens a window for one, and a window needs a press - and where syncing
   * was asked for; not during a run, nor while one is under way. Coming and
   * going between windows, at most once a minute.
   */
  syncOnComingBack(): void {
    const now = Date.now();
    if (
      this.host.doc.visibilityState === 'hidden' ||
      !this.host.runtime.controller.settings.offerToSync ||
      !this.host.runtime.cloudDrive.signedIn ||
      this.syncing ||
      this.host.transport.isPlaying ||
      this.host.runtime.controller.isListening ||
      (this.syncedOnComingBackAtMs !== null && now - this.syncedOnComingBackAtMs < SYNCED_ON_COMING_BACK_AT_MOST_EVERY_MS)
    ) {
      return;
    }
    this.syncedOnComingBackAtMs = now;
    void this.syncWithTheDrive();
  }

  /** Stands the Sync button by the clock or takes it away, and sets it to press itself. */
  offerToSync(): void {
    this.standTheSyncButton();
    this.pressTheSyncButtonSoon();
  }

  /**
   * Stands the Sync button by the clock, or takes it away.
   *
   * Where he asked for it, while this device has something the drive has not
   * had, and only between runs - the corner's rule, since over the music is
   * not where anything but the music belongs. A sync that failed sent
   * nothing, so what there was to send is still there and the button stays:
   * its label says it failed, and pressing it again is the retry.
   */
  private standTheSyncButton(): void {
    const idle = !this.host.transport.isPlaying && !this.host.runtime.controller.isListening;
    this.host.el.scoreSync.hidden =
      !this.host.runtime.controller.settings.offerToSync ||
      !idle ||
      (!this.host.runtime.driveSync.hasSomethingToSync && this.syncEnded?.how !== 'synced');
    this.sayWhatTheSyncButtonDoes();
  }

  /**
   * Whether the button will press itself, said on it.
   *
   * It presses itself only while Google lets the trainer in without asking:
   * signing in opens Google's window, and a browser allows that only in
   * answer to a press - so after the page is opened again, or once Google's
   * hour is up, it waits for one. And not again on a change it already failed
   * on. In both cases it says so, in the colour of something waiting on the
   * reader, since a button that looks the same whether or not it will press
   * itself is a sync he would believe had happened. His: "якось помітити
   * кнопку що auto sync не працює".
   */
  private sayWhatTheSyncButtonDoes(): void {
    const button = this.host.el.scoreSync;
    const failed = this.failedOnThisChange();
    const [state, text, title] = this.syncing
      ? ['syncing', 'Syncing…', 'Syncing with Google Drive']
      : this.syncEnded?.how === 'synced'
        ? ['synced', 'Synced', 'Synced with Google Drive']
        : failed !== null
          ? ['by-hand', 'Sync failed', failed]
          : !this.host.runtime.cloudDrive.signedIn
            ? [
                'by-hand',
                'Tap to sync',
                'Google asks for a press to let the trainer in, so this waits for one before it can sync on its own again.',
              ]
            : [
                'on-its-own',
                'Sync',
                'Syncs on its own ten seconds after the last change, or now if pressed.',
              ];
    button.dataset['sync'] = state;
    if (this.syncEnded === null) {
      delete button.dataset['syncEnded'];
    } else {
      button.dataset['syncEnded'] = this.syncEnded.how;
    }
    this.host.el.scoreSyncText.textContent = text;
    button.title = title;
  }

  /** Why the last sync failed, while nothing has changed since to try again for. */
  private failedOnThisChange(): string | null {
    const failed = this.syncFailed;
    return failed !== null && failed.change === this.host.runtime.driveSync.latestChangeAtMs
      ? failed.why
      : null;
  }

  /**
   * Syncs by itself once it is due - `SYNC_AFTER_QUIET_MS` after the last
   * change, as if the button were pressed - where it may.
   *
   * Set from the moment of the change rather than from whenever this is
   * asked, so being asked again - which the clock does every few seconds -
   * never puts it off; only a new change does. His: "я хочу щоб ця кнопка сама
   * натискалася 30 секунд".
   */
  private pressTheSyncButtonSoon(): void {
    if (this.syncTimer !== null) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
    const due = this.host.runtime.driveSync.dueAtMs;
    if (due === null) {
      return;
    }
    this.syncTimer = setTimeout(
      () => {
        this.syncTimer = null;
        // Whether it may is asked when it is due and not before: a run may
        // have begun, or Google's hour run out, in the half minute between.
        this.standTheSyncButton();
        if (this.maySyncUnasked()) {
          void this.syncWithTheDrive();
        }
      },
      Math.max(0, due - Date.now()),
    );
  }

  /**
   * Whether a sync that is due may go without a press: asked for in the
   * settings, between runs, let in by Google without asking, and not on a
   * change it has already failed on. Asked of these and not of the button,
   * which does not stand for this device's backup alone.
   */
  private maySyncUnasked(): boolean {
    return (
      this.host.runtime.controller.settings.offerToSync &&
      !this.host.transport.isPlaying &&
      !this.host.runtime.controller.isListening &&
      !this.syncing &&
      this.host.runtime.cloudDrive.signedIn &&
      this.failedOnThisChange() === null
    );
  }

  /**
   * Every sketch the drive had at the last sync, under a line of its own:
   * each to look at as the drive has it, to bring here or take off this
   * device, and to take off the drive. Drawn from the drive's list and from
   * what this device has now, so bringing one here or taking it off changes
   * its row and not the list.
   */
  showTheSketchesOnTheDrive(): void {
    const list = this.host.el.driveSketches;
    list.replaceChildren(...this.sketchesOnTheDrive.map((entry) => this.aSketchOnTheDrive(entry)));
    list.hidden = list.childElementCount === 0;
    this.host.el.driveSketchesSaid.hidden = list.hidden;
    this.offerToBringAll();
  }

  /**
   * What the drive has and this device has not, told from what is kept here
   * now rather than from what was asked for: a score the browser would not
   * take is still not here, whatever the drive gave.
   */
  private notHere(): { readonly scores: readonly DriveScore[]; readonly sketches: readonly SketchOnTheDrive[] } {
    const kept = new Set(this.host.runtime.scores.list().map((score) => score.id));
    return {
      scores: this.scoresOnlyOnTheDrive.filter((score) => !kept.has(score.id)),
      sketches: this.sketchesOnTheDrive.filter((entry) => this.host.runtime.sketches.find(entry.id) === null),
    };
  }

  /** Offers to bring all of it at once, where there is more than the one its own row brings. */
  private offerToBringAll(): void {
    const { scores, sketches } = this.notHere();
    this.host.el.driveBringAll.hidden = scores.length + sketches.length < 2;
    this.host.el.driveBringAll.textContent = `Bring all here: ${scoresAndSketches(scores.length, sketches.length)}`;
  }

  /**
   * Brings here everything the drive has and this device has not, saying how
   * far it has got. What had come before the drive stopped answering is kept,
   * and the same button brings the rest.
   */
  private async bringAllHere(): Promise<void> {
    const wanted = this.notHere();
    const { driveBringAll, driveStatus, driveSync, scoreSync } = this.host.el;
    const buttons = [driveBringAll, driveSync, scoreSync];
    const all = wanted.scores.length + wanted.sketches.length;
    const say = (brought: number): void => {
      driveStatus.textContent = `Bringing here… ${String(brought)} of ${String(all)}`;
    };
    for (const button of buttons) {
      button.disabled = true;
    }
    say(0);
    let stopped: string | null = null;
    try {
      // The sketches first: one reading of the drive brings them all.
      const sketches =
        wanted.sketches.length === 0
          ? 0
          : await this.host.runtime.sketchSync.bringAllHere(wanted.sketches.map((entry) => entry.id));
      say(sketches);
      await this.host.runtime.librarySync.bringAllHere(wanted.scores, (scores) => {
        say(sketches + scores);
      });
    } catch (error) {
      stopped = error instanceof Error ? error.message : 'Google Drive could not be reached.';
    } finally {
      for (const button of buttons) {
        button.disabled = false;
      }
    }
    const left = this.notHere();
    const came = scoresAndSketches(
      wanted.scores.length - left.scores.length,
      wanted.sketches.length - left.sketches.length,
    );
    const notCome = scoresAndSketches(left.scores.length, left.sketches.length);
    driveStatus.textContent = [
      came === '' ? 'Nothing was brought here.' : `Brought here ${came}.`,
      notCome === '' ? '' : `Not brought: ${notCome}.`,
      stopped ?? '',
    ]
      .filter((line) => line !== '')
      .join(' ');
    this.showWhatOnlyTheDriveHas();
    this.host.scoreShelf.renderScores();
    this.host.sketchesList.renderSketches();
  }

  /**
   * A row of the drive's sketches. What a button cannot do is said on it and
   * dimmed rather than taken away, and said where the drive's reasons are
   * when it is pressed, a finger having no pointer to ask with. Asked again
   * when pressed, since the sketch may have changed since the row was drawn.
   */
  private aSketchOnTheDrive(entry: SketchOnTheDrive): HTMLLIElement {
    const row = this.host.doc.createElement('li');
    const title = this.host.doc.createElement('span');
    title.textContent = `${entry.title} · ${howMuchIsWritten(entry.sketch.events)}`;
    const here = this.host.runtime.sketches.find(entry.id) !== null;
    const keep = here
      ? anIconButton(this.host.doc, TAKE_OFF_THIS_DEVICE_ICON, 'Take off this device', `Take ${entry.title} off this device`)
      : anIconButton(this.host.doc, BRING_HERE_ICON, 'Bring here', `Bring ${entry.title} here`);
    const look = anIconButton(this.host.doc, LOOK_ICON, 'Look at it as the drive has it', `Look at ${entry.title} as the drive has it`);
    const remove = anIconButton(this.host.doc, TRASH_ICON, 'Delete from the drive', `Delete ${entry.title} from the drive`);
    const refuse = (button: HTMLButtonElement, why: string | null): void => {
      if (why !== null) {
        button.dataset['idle'] = 'true';
        button.title = `${button.title}. ${why}`;
      }
    };
    refuse(keep, here ? this.whyNotTakenOffThisDevice(entry.id) : null);
    refuse(remove, this.whyNotDeletedFromTheDrive(entry.id));
    const ways = this.host.doc.createElement('span');
    ways.className = 'drive-only__ways';
    ways.append(keep, look, remove);
    const ask = (done: () => Promise<void>, refused: string, after: () => void): void => {
      keep.disabled = true;
      remove.disabled = true;
      void done()
        .then(after)
        .catch((error: unknown) => {
          keep.disabled = false;
          remove.disabled = false;
          this.host.el.driveStatus.textContent = error instanceof Error ? error.message : refused;
        });
    };
    const refused = (why: string | null): boolean => {
      if (why === null) {
        return false;
      }
      this.host.el.driveStatus.textContent = why;
      this.showTheSketchesOnTheDrive();
      return true;
    };
    keep.addEventListener('click', () => {
      if (!here) {
        ask(() => this.host.runtime.sketchSync.bringHere(entry.id), 'That sketch could not be brought here.', () => {
          this.host.sketchesList.renderSketches();
        });
        return;
      }
      if (refused(this.whyNotTakenOffThisDevice(entry.id))) {
        return;
      }
      // The drive has it as it is here, so nothing is lost and nothing asked.
      this.host.runtime.sketches.remove(entry.id);
      this.host.sketchesList.renderSketches();
      this.host.writtenDown.showThePencilBesideThePills();
    });
    look.addEventListener('click', () => {
      this.lookAtTheSketchOnTheDrive(entry.sketch);
    });
    remove.addEventListener('click', () => {
      if (refused(this.whyNotDeletedFromTheDrive(entry.id))) {
        return;
      }
      void this.host.sheets.askToTypeIt(
        `Delete ${entry.title} from the drive? A device that still has it will send it back at its next sync.`,
      ).then((yes) => {
        if (yes) {
          ask(() => this.host.runtime.sketchSync.deleteFromTheDrive(entry.id), 'That sketch could not be taken off the drive.', () => {
            this.sketchesOnTheDrive = this.sketchesOnTheDrive.filter((each) => each.id !== entry.id);
            this.showTheSketchesOnTheDrive();
          });
        }
      });
    });
    row.append(title, ways);
    return row;
  }

  /** Why a sketch here may not be taken off this device, or none: changed since the drive had it, the change is only here. */
  private whyNotTakenOffThisDevice(id: string): string | null {
    return this.host.runtime.sketches.forTheDrive().some(({ sketch, unsent }) => sketch.id === id && unsent)
      ? 'Changed here since the last sync: sync first, or the change is lost.'
      : null;
  }

  /** Why a sketch may not be taken off the drive, or none: this device would send it straight back. */
  private whyNotDeletedFromTheDrive(id: string): string | null {
    return this.host.runtime.sketches.find(id) === null
      ? null
      : 'This device has it too, and would send it back at the next sync: take it off this device first.';
  }

  /**
   * Opens the drawing on a sketch as the drive has it, to look at and listen
   * to before bringing it here. Nothing in it is changed, as nothing in a
   * recording is: what is edited is a sketch kept here.
   */
  private lookAtTheSketchOnTheDrive(sketch: StoredSketch): void {
    // The settings step aside for the picture asked for from them.
    this.host.el.sheetSettings.hidden = true;
    this.host.drawingShown.lookAtASketchAsItWas(
      sketch,
      'On the drive: bring it here to edit it.',
      'Edit the notes. Only a sketch kept here is edited: bring this one here first.',
    );
  }

  /** The scores only the drive has, each to bring here or take off the drive. */
  private showWhatOnlyTheDriveHas(): void {
    const { scores } = this.notHere();
    const list = this.host.el.driveOnly;
    list.replaceChildren(
      ...scores.map((score) =>
        this.anOfferFromTheDrive({
          said: theTitleWithItsStars(score),
          name: score.title,
          bring: () =>
            this.host.runtime.librarySync.bringHere(score).then(() => {
              this.host.scoreShelf.renderScores();
            }),
          notBrought: 'That score could not be brought here.',
          remove: () => this.host.runtime.librarySync.deleteFromTheDrive(score),
          notRemoved: 'That score could not be taken off the drive.',
          gone: () => {
            this.scoresOnlyOnTheDrive = this.scoresOnlyOnTheDrive.filter((each) => each.id !== score.id);
            list.hidden = list.childElementCount === 0;
            this.offerToBringAll();
          },
        }),
      ),
    );
    list.hidden = scores.length === 0;
    this.offerToBringAll();
  }

  /**
   * A row of a list of what only the drive has: what it is, and two icons,
   * since the pane is narrow and the words would crowd the name out - one
   * to bring it here, one to take it off the drive once the word is typed.
   * Either done, the row goes and the list is told; refused, the drive's
   * reason is said where the sync's is, and both can be pressed again.
   */
  private anOfferFromTheDrive(offer: {
    readonly said: string;
    readonly name: string;
    readonly bring: () => Promise<void>;
    readonly notBrought: string;
    readonly remove: () => Promise<void>;
    readonly notRemoved: string;
    readonly gone: () => void;
  }): HTMLLIElement {
    const row = this.host.doc.createElement('li');
    const title = this.host.doc.createElement('span');
    title.textContent = offer.said;
    const bring = anIconButton(this.host.doc, BRING_HERE_ICON, 'Bring here', `Bring ${offer.name} here`);
    const remove = anIconButton(this.host.doc, TRASH_ICON, 'Delete from the drive', `Delete ${offer.name} from the drive`);
    const ways = this.host.doc.createElement('span');
    ways.className = 'drive-only__ways';
    ways.append(bring, remove);
    const ask = (done: () => Promise<void>, refused: string): void => {
      bring.disabled = true;
      remove.disabled = true;
      void done()
        .then(() => {
          row.remove();
          offer.gone();
        })
        .catch((error: unknown) => {
          bring.disabled = false;
          remove.disabled = false;
          this.host.el.driveStatus.textContent = error instanceof Error ? error.message : refused;
        });
    };
    bring.addEventListener('click', () => {
      ask(offer.bring, offer.notBrought);
    });
    remove.addEventListener('click', () => {
      void this.host.sheets.askToTypeIt(
        `Delete ${offer.name} from the drive? A device that still has it will send it back at its next sync.`,
      ).then((yes) => {
        if (yes) {
          ask(offer.remove, offer.notRemoved);
        }
      });
    });
    row.append(title, ways);
    return row;
  }

  /** Listens to the buttons that sync and that sign in by a code, where there is a code to sign in by. */
  listen(): void {
    this.host.listen(this.host.el.driveSync, 'click', () => {
      void this.syncWithTheDrive();
    });

    this.host.listen(this.host.el.driveBringAll, 'click', () => {
      void this.bringAllHere();
    });

    this.host.el.driveCode.hidden = !this.host.runtime.codeSignIn.available;
    this.host.listen(this.host.el.driveCode, 'click', () => {
      void this.signInWithACode();
    });

    this.host.listen(this.host.el.scoreSync, 'click', () => {
      void this.syncWithTheDrive();
    });
  }
}
