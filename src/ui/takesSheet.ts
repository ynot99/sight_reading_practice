import { clockTime, describeTheScrubBar, momentOfTheScrubBar, type ScrubBar } from './scrubBar.js';
import { theTakeOnTheKeys, theTakesKeysAt, theTakesPedalAt, type TakeOnTheKeys } from '../application/takeOnTheKeys.js';
import { barsAreHeardIn } from '../domain/midi/MidiFile.js';
import type { StoredTake } from '../application/TakeLibrary.js';
import { keepInView, lightTheKeys, type KeyLight } from './replayKeys.js';
import { countOf } from './inWords.js';
import { TAKE_TICK_MS } from './rollTiming.js';
import { thePlayingAsAFile, theTakeAsWritten } from './playingAsAFile.js';
import { PAUSE_ICON, PLAY_ICON } from './icons.js';
import type { AppView } from './AppView.js';

/**
 * How often the keep pill's counter is redrawn while a take is open.
 *
 * It counts in whole seconds, so half of one is close enough that the number
 * is never visibly stale, and it costs nothing: the timer only exists between
 * the first thing the keyboard does and the silence that closes the take.
 */
const TAKE_COUNTER_MS = 500;

/**
 * A take as a MIDI file. Written from the events, never stored as bytes: the
 * performance is the kept thing and the file is derived from it, the same way
 * the printed MusicXML is derived from an `Exercise`. In the bars of the click
 * it was played to, where it was played to one, and otherwise in those a
 * sketch of it begins in: see `theTakeAsWritten`.
 */
function theTakeAsAFile(take: StoredTake): Uint8Array {
  return thePlayingAsAFile(theTakeAsWritten(take), takeName(take.savedAtMs));
}

/** The moment it was kept, which is the only name a take has until it earns one. */
function takeName(savedAtMs: number): string {
  const at = new Date(savedAtMs);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

function takeFileName(savedAtMs: number): string {
  const at = new Date(savedAtMs);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return (
    `take-${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}` +
    `-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`
  );
}

/**
 * What the recordings kept ask of the view: the runtime, whose recorder and
 * player they are, their elements, the keys and the falling notes a recording
 * is watched on, and the drawing and the page one is opened as.
 */
export type TheViewOfTheTakes = Pick<
  AppView,
  | 'doc'
  | 'drawingShown'
  | 'el'
  | 'fallingLane'
  | 'keysOnThePage'
  | 'listen'
  | 'listening'
  | 'replay'
  | 'runtime'
  | 'sheets'
  | 'subscriptions'
  | 'writtenDown'
>;

/**
 * What was played and kept: the pill that says there is something to keep; the
 * list of recordings, each heard, watched on the keys, looked at, written down
 * as a page, saved or deleted; and the slider under the one being heard.
 *
 * Kept here are the recording chosen and the one watched on the keys, and the
 * timers and the frame that follow them: let go of as the view goes.
 */
export class TakesSheet {
  private readonly host: TheViewOfTheTakes;
  /** Which take the transport is showing, playing or not. */
  private selectedTakeId: string | null = null;
  /** The take being watched on the keys, and its presses; see `watchTheTakeOnTheKeys`. */
  takeOnTheKeys: { readonly id: string; readonly keys: TakeOnTheKeys } | null = null;
  /** Follows a sounding take, so the slider says where it has got to. */
  private takeTick: ReturnType<typeof setInterval> | null = null;
  /** The frame the keys under a take or a run shown again are next lit in, while it sounds. */
  private keysFrame: number | null = null;
  /** Pending redraw of the keep pill: the counter, and the silence closing. */
  private silenceWatch: ReturnType<typeof setTimeout> | null = null;

  constructor(host: TheViewOfTheTakes) {
    this.host = host;
  }

  /**
   * Keeps what was just played, and offers it in the list.
   *
   * The recorder has been running since the page opened, so this button is
   * not a start: by the time an idea is worth keeping it has already been
   * played, and a Record button would arrive after the thing it was for.
   */
  private keepTake(): void {
    if (this.host.runtime.takeOnOffer.keep() === null) {
      return;
    }
    this.renderTakes();
    this.describeTake();
  }

  /**
   * How much playing the buttons are offering to keep, if any.
   *
   * Two buttons, one recorder: the desk one and the one beside the fullscreen
   * bar say the same number because they are reading the same thing, not
   * because someone remembered to update both.
   */
  describeTake(): void {
    const recorder = this.host.runtime.recorder;
    const ms = recorder.takeRunningMs;
    const playing = recorder.takeIsOnOffer;
    // Whether the next key press would go on with this take or begin the
    // next one. Shown rather than left to be learnt: the reader who wanted a
    // clean take was waiting out a silence they could not see, and counting
    // seconds under their breath is not a thing a page should ask of anyone.
    const open = playing && !recorder.takeIsSealed;
    const title = !playing
      ? 'Play something and this keeps it.'
      : open
        ? 'Keeps what you have just played, back to the last pause. Playing on adds to it.'
        : 'Already among the takes, until newer ones push it out: this keeps it for good. ' +
          'The next key you press starts a new take.';

    this.host.el.focusKeep.disabled = !playing;
    this.host.el.focusKeepText.textContent = playing ? clockTime(ms) : 'Keep';
    this.host.el.focusKeep.title = title;
    this.host.el.focusKeep.dataset['recording'] = String(open);

    this.watchForTheSilence();
  }

  /**
   * Redraws the pill once the silence that ends a take has run out.
   *
   * One timer, set for the moment it matters rather than a heartbeat that
   * asks four times a second all day. The recorder keeps no clock of its own
   * - that is what lets a whole session be replayed in a test - so counting
   * the silence out is the page's job, and it only has to be done once per
   * stretch of playing.
   */
  private watchForTheSilence(): void {
    if (this.silenceWatch !== null) {
      clearTimeout(this.silenceWatch);
      this.silenceWatch = null;
    }
    const recorder = this.host.runtime.recorder;
    const quiet = recorder.silenceSoFarMs;
    if (quiet === null || quiet >= recorder.silenceMs) {
      return;
    }
    // Whichever comes first: the next second of the counter, or the moment
    // the silence seals the take. One timer answers both, and neither is a
    // heartbeat that goes on asking all day - it stops the moment the take
    // is closed and starts again on the next thing the keyboard does.
    const until = Math.min(TAKE_COUNTER_MS, recorder.silenceMs - quiet + 50);
    this.silenceWatch = setTimeout(() => {
      this.silenceWatch = null;
      // The silence has ended the take if this is the last of the waiting,
      // and it goes onto the list now rather than when the next key is
      // pressed - which may be never, if the page is closed first.
      this.host.runtime.takeOnOffer.fileItIfItHasEnded();
      this.describeTake();
    }, until);
  }

  /**
   * The transport under the kept list: play, where we are, and how long.
   *
   * The reading is polled while something is sounding, because the player
   * keeps no counter to be told about - it works out where it is from the
   * clock, so that what is shown cannot drift from what is heard. Polling is
   * the price of that and it is the cheaper half of the bargain.
   */
  private bindTakeTransport(): void {
    const player = this.host.runtime.takePlayer;

    this.host.listen(this.host.el.takePlay, 'click', () => {
      if (player.playing !== null) {
        player.pause();
      } else if (this.selectedTakeId !== null) {
        // From the top when it is already at the end. Pressing play on a
        // finished take otherwise plays the nothing that is left of it, so
        // the reader had to drag the slider back before it would do anything.
        const from = player.positionMs >= player.durationMs ? 0 : player.positionMs;
        this.playTake(this.selectedTakeId, from);
      }
      this.describeTakeTransport();
    });

    this.host.listen(this.host.el.takeScrub, 'input', () => {
      player.seek(momentOfTheScrubBar(this.takeScrubBar, player.durationMs));
      this.describeTakeTransport();
    });

    this.host.listening.listen();

    this.host.replay.listen();

    // Shut with the sheet: a take going on playing behind a closed list is a
    // sound with nothing on the page to stop it.
    this.host.listen(this.host.el.takesClose, 'click', () => {
      player.stop();
      this.describeTakeTransport();
    });

    this.host.listen(this.host.el.takeOnTheKeys, 'click', () => {
      this.watchTheTakeOnTheKeys();
    });
    this.host.listen(this.host.el.takeOffTheKeys, 'click', () => {
      player.stop();
      this.letGoOfTheTakeOnTheKeys();
    });
  }

  /**
   * Shows the take chosen in the list on the keys: lit as it is played, its
   * notes falling onto them over the page, and its transport with it, just
   * above the bar - where the slider is dragged to any moment of it.
   *
   * The page stays: a reader who plays from the score with no frame at all
   * keeps the recording, and looks at what they played against what is
   * printed. How much of the keys and notes is shown is the keyboard's button,
   * as for everything else that falls.
   */
  private watchTheTakeOnTheKeys(): void {
    const id = this.selectedTakeId;
    const take = id === null ? null : this.host.runtime.takes.find(id);
    if (id === null || take === null) {
      return;
    }
    const player = this.host.runtime.takePlayer;
    this.host.replay.endTheReplay();
    this.host.el.sheetTakes.hidden = true;
    this.takeOnTheKeys = { id, keys: theTakeOnTheKeys(take.events, take.durationMs) };
    this.host.doc.body.dataset['takeOnKeys'] = 'true';
    this.host.el.takeOnKeys.append(this.host.el.takeTransport);
    this.host.el.takeOnKeys.hidden = false;
    this.host.keysOnThePage.applyKeyboardVisibility();
    // Going at once, from where the list had it - asking to watch it is asking
    // to see it played.
    const from = player.positionMs < player.durationMs ? player.positionMs : 0;
    this.playTake(id, from);
  }

  /**
   * Puts the take away from the keys and gives the list its transport back.
   * Whatever is playing goes on: the list is where it can be stopped.
   */
  letGoOfTheTakeOnTheKeys(): void {
    if (this.takeOnTheKeys === null) {
      return;
    }
    this.takeOnTheKeys = null;
    delete this.host.doc.body.dataset['takeOnKeys'];
    this.host.el.sheetTakes.querySelector('.sheet__panel')?.append(this.host.el.takeTransport);
    this.host.el.takeOnKeys.hidden = true;
    this.host.keysOnThePage.putOut();
    this.host.keysOnThePage.applyKeyboardVisibility();
    this.describeTakeTransport();
  }

  /**
   * The take being watched as it stands at the player's moment: its keys lit,
   * and the notes moved there - falling while it plays, and painted once where
   * it is held, so a take dragged to a moment shows that moment.
   */
  private showTheTakeOnTheKeys(): void {
    if (this.takeOnTheKeys === null) {
      return;
    }
    this.lightTheTakesKeys();
    this.letTheKeysFollow();
    this.host.fallingLane.sayWhetherNotesFall();
    if (this.host.fallingLane.notesAreFalling) {
      this.host.fallingLane.letTheNotesFall();
    } else if (!this.host.el.replayKeys.hidden && this.host.runtime.controller.settings.keysShown === 'falling-notes') {
      this.host.fallingLane.paintTheFallingNotes();
    }
  }

  /** The keys of the take being watched lit as they stand at the player's moment. */
  private lightTheTakesKeys(): void {
    const watched = this.takeOnTheKeys;
    if (watched === null) {
      return;
    }
    const at = this.host.runtime.takePlayer.positionMs;
    const down = theTakesKeysAt(watched.keys, at);
    lightTheKeys(
      this.host.keysOnThePage.replayKeyboard,
      new Map<number, KeyLight>(down.map((midi) => [midi, 'heard'])),
      theTakesPedalAt(watched.keys, at),
    );
    if (down.length > 0) {
      keepInView(this.host.keysOnThePage.replayKeyboard, Math.min(...down));
    }
  }

  /**
   * Lights the keys under a take or a run shown again a frame at a time while
   * it sounds, and stops where it stops.
   *
   * The timer that hands the notes to the instrument wakes only every
   * `TAKE_TICK_MS`, and a key lit there went down anything up to that long
   * after its note was heard - behind the sound, and behind the notes falling
   * onto it, which are drawn every frame. Each frame asks the player again,
   * so the keys stop with the music however it was stopped.
   */
  letTheKeysFollow(): void {
    const view = this.host.doc.defaultView;
    if (
      !this.keysFollowThePlayer ||
      this.keysFrame !== null ||
      view === null ||
      typeof view.requestAnimationFrame !== 'function'
    ) {
      return;
    }
    const frame = (): void => {
      this.keysFrame = null;
      if (!this.keysFollowThePlayer) {
        return;
      }
      if (this.takeOnTheKeys !== null) {
        this.lightTheTakesKeys();
      } else {
        this.host.replay.showTheReplaysKeys(this.host.runtime.takePlayer.positionMs);
      }
      this.keysFrame = view.requestAnimationFrame(frame);
    };
    this.keysFrame = view.requestAnimationFrame(frame);
  }

  /** Whether a take watched on the keys, or a run shown again, is sounding now. */
  private get keysFollowThePlayer(): boolean {
    const watched = this.takeOnTheKeys;
    return (
      (watched !== null && this.host.runtime.takePlayer.playing === watched.id) ||
      (watched === null && this.host.replay.replayIsSounding)
    );
  }

  /** Starts a take and follows it until it stops. */
  private playTake(id: string, fromMs = 0): void {
    const take = this.host.runtime.takes.find(id);
    if (take === null) {
      return;
    }
    // Another take than the one on the keys takes the player from under it.
    if (this.takeOnTheKeys !== null && this.takeOnTheKeys.id !== id) {
      this.letGoOfTheTakeOnTheKeys();
    }
    this.selectedTakeId = id;
    // At its own speed. The shelf offers no speed of its own, so a take played
    // after the picture was slowed would come out slow with nothing on screen
    // to explain it - one player, two places asking it for something.
    this.host.runtime.takePlayer.setSpeed(1);
    this.host.runtime.takePlayer.play(id, take.events, fromMs);
    if (this.takeTick === null) {
      this.takeTick = setInterval(() => this.followTake(), TAKE_TICK_MS);
    }
    this.describeTakeTransport();
  }

  private followTake(): void {
    const player = this.host.runtime.takePlayer;
    // Hands over the next slice of the take before drawing where it has got
    // to: the drawing can wait a frame, the sound cannot.
    player.pump();
    if (player.finished) {
      player.pause();
    }
    if (player.playing === null && this.takeTick !== null) {
      clearInterval(this.takeTick);
      this.takeTick = null;
    }
    this.describeTakeTransport();
  }

  /** The takes' slider and the times either side of it. */
  private get takeScrubBar(): ScrubBar {
    return { position: this.host.el.takePosition, scrub: this.host.el.takeScrub, duration: this.host.el.takeDuration };
  }

  private describeTakeTransport(): void {
    const player = this.host.runtime.takePlayer;
    const take = this.selectedTakeId === null ? null : this.host.runtime.takes.find(this.selectedTakeId);
    this.host.el.takeTransport.hidden = take === null;
    if (take === null) {
      return;
    }

    const total = player.durationMs > 0 ? player.durationMs : take.durationMs;
    describeTheScrubBar(this.takeScrubBar, player.positionMs, total);

    const sounding = player.playing !== null;
    this.host.el.takePlayIcon.setAttribute('d', sounding ? PAUSE_ICON : PLAY_ICON);
    const label = sounding ? 'Pause' : 'Play';
    this.host.el.takePlay.title = label;
    this.host.el.takePlay.setAttribute('aria-label', label);
    this.showTheTakeOnTheKeys();
  }

  renderTakes(): void {
    const all = this.host.runtime.takes.list();
    const takes = this.host.el.takesKeptOnly.checked
      ? all.filter((take) => take.shelf === 'kept')
      : all;
    this.host.el.takesEmpty.hidden = takes.length > 0;
    // A take deleted takes the pencil off the page written from it.
    this.host.writtenDown.showThePencilBesideThePills();
    this.host.el.takesEmpty.textContent =
      all.length > 0 && takes.length === 0
        ? 'Nothing kept for good yet. The star on a row puts it out of reach of the tidying.'
        : 'Nothing kept yet. Play something and keep it from the bar.';
    this.host.el.takesClear.disabled = all.length === 0;
    // The opener counts everything, whatever the list is filtered to: it is
    // saying how much is kept here, not how much is on screen.
    this.host.el.takesList.replaceChildren();

    for (const take of takes) {
      const row = this.host.doc.createElement('li');
      const name = this.host.doc.createElement('span');
      name.className = 'takes__name';
      name.textContent = `${takeName(take.savedAtMs)} · ${clockTime(take.durationMs)} · ${countOf(take.noteCount, 'note')}`;

      if (take.shelf === 'recent') {
        name.classList.add('takes__name--recent');
      }

      const hear = this.host.doc.createElement('button');
      hear.type = 'button';
      hear.textContent = '▶';
      hear.title = 'Play this take';
      hear.setAttribute('aria-label', `Play the take from ${takeName(take.savedAtMs)}`);
      this.host.listen(hear, 'click', () => this.playTake(take.id));

      const look = this.host.doc.createElement('button');
      look.type = 'button';
      look.textContent = '▦';
      look.title = 'Look at this take';
      look.setAttribute('aria-label', `Look at the take from ${takeName(take.savedAtMs)}`);
      this.host.listen(look, 'click', () => this.host.drawingShown.showTheTake(take.id));

      const write = this.host.doc.createElement('button');
      write.type = 'button';
      write.textContent = 'Score';
      write.className = 'takes__score';
      // Played without the click, it is written in the bars a sketch of it
      // would begin in, which the reader can count again in the sketch.
      write.title = barsAreHeardIn(take.beats)
        ? 'Write this take down as a score, in the bars of the click it was played to'
        : 'Write this take down as a score, in common time at 120 from its first note: it was played without the click';
      write.setAttribute('aria-label', write.title);
      this.host.listen(write, 'click', () => void this.host.writtenDown.writeTheTakeDown(take.id));

      const save = this.host.doc.createElement('button');
      save.type = 'button';
      save.textContent = 'MIDI';
      save.title = 'Save this take as a MIDI file';
      this.host.listen(save, 'click', () => this.exportTake(take.id));

      const kept = take.shelf === 'kept';
      const promote = this.host.doc.createElement('button');
      promote.type = 'button';
      promote.textContent = kept ? '★' : '☆';
      // Both ways: a reader who kept one by mistake has to be able to say so,
      // and putting it back is not deleting it - only letting the tidying
      // reach it again.
      promote.title = kept
        ? 'Kept for good. Press to let the tidying reach it again.'
        : 'Keep this one for good, out of reach of the tidying.';
      promote.setAttribute(
        'aria-label',
        kept ? 'Stop keeping this take for good' : 'Keep this take for good',
      );
      this.host.listen(promote, 'click', () => {
        this.host.runtime.takes.setShelf(take.id, kept ? 'recent' : 'kept');
        this.renderTakes();
      });

      const remove = this.host.doc.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = 'Delete this take';
      remove.setAttribute('aria-label', `Delete the take from ${takeName(take.savedAtMs)}`);
      this.host.listen(remove, 'click', () => {
        void this.host.sheets.askToDelete(`Delete the take from ${takeName(take.savedAtMs)}?`).then((yes) => {
          if (yes) {
            this.host.runtime.takes.remove(take.id);
            this.renderTakes();
          }
        });
      });

      row.append(name, hear, look, write, promote, save, remove);
      this.host.el.takesList.append(row);
    }
  }

  private exportTake(id: string): void {
    const take = this.host.runtime.takes.find(id);
    if (take === null) {
      return;
    }
    this.host.runtime.files.save(`${takeFileName(take.savedAtMs)}.mid`, theTakeAsAFile(take), 'audio/midi');
  }

  /** The player given to something else, the drawing of a run: the recording is chosen and followed no longer. */
  giveUpThePlayer(): void {
    this.stopFollowing();
    this.letGoOfTheTakeOnTheKeys();
    this.selectedTakeId = null;
    this.describeTakeTransport();
  }

  private stopFollowing(): void {
    if (this.takeTick !== null) {
      clearInterval(this.takeTick);
      this.takeTick = null;
    }
  }

  /** Lets go of the timers and the frame that follow a recording and what may be kept, as the view goes. */
  letGo(): void {
    this.stopFollowing();
    if (this.keysFrame !== null) {
      this.host.doc.defaultView?.cancelAnimationFrame(this.keysFrame);
      this.keysFrame = null;
    }
    if (this.silenceWatch !== null) {
      clearTimeout(this.silenceWatch);
      this.silenceWatch = null;
    }
  }

  /** Listens to what can be kept, to the list and what of it is shown, and to the slider under a recording. */
  listen(): void {
    this.host.subscriptions.push(
      // Everything that was played is filed, whether or not the reader
      // reached for a button - see `TakeOnOffer`.
      this.host.runtime.takeOnOffer.events.on('filed', () => {
        this.renderTakes();
      }),
    );
    this.host.listen(this.host.el.focusKeep, 'click', () => {
      this.keepTake();
    });

    this.host.listen(this.host.el.focusRecordEye, 'click', () => {
      const open = this.host.el.focusRecord.dataset['open'] !== 'true';
      this.host.el.focusRecord.dataset['open'] = String(open);
      this.host.el.focusRecordEye.setAttribute('aria-expanded', String(open));
      const label = open ? 'Hide what can be kept' : 'Show what can be kept';
      this.host.el.focusRecordEye.title = label;
      this.host.el.focusRecordEye.setAttribute('aria-label', label);
    });

    this.host.listen(this.host.el.takesClear, 'click', () => {
      const kept = this.host.runtime.takes.list().length;
      void this.host.sheets.askToTypeIt(`Delete ${countOf(kept, 'kept take')}?`).then((yes) => {
        if (yes) {
          this.host.runtime.takes.forget();
          this.renderTakes();
        }
      });
    });

    this.bindTakeTransport();

    this.host.listen(this.host.el.takesKeptOnly, 'change', () => {
      this.renderTakes();
    });

    this.host.listen(this.host.el.takesClose, 'click', () => {
      this.host.el.sheetTakes.hidden = true;
    });
  }
}
