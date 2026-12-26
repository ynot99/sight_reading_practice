import { FLOW_MODE_ID } from '../application/modes/FlowMode.js';
import {
  modeIsOn,
  modesOn,
  settingsForFrame,
  settingsForMode,
  type PlayedWith,
} from '../application/modes/challengeModes.js';
import { LISTEN_MODE_ID } from '../application/modes/ListenFrame.js';
import { FREE_PLAY_MODE_ID } from '../application/modes/FreePlayFrame.js';
import { BAR_MODE_ID } from '../application/modes/BarMode.js';
import { NOTE_MODE_ID } from '../application/modes/NoteMode.js';
import { WAIT_MODE_ID } from '../application/modes/WaitMode.js';
import type { PracticeSettings } from '../application/practiceSettings.js';
import { FRAME_ICON, FRAME_NAME, FRAME_SLUG } from './framesInWords.js';
import type { AppView } from './AppView.js';

/**
 * The frames that have a button, in the order the buttons stand.
 *
 * His, and it is a ladder: the least help first and the most last. The bar
 * line gives one place a bar to be found again, every note gives one at each
 * note while the beat still runs, waiting gives one at every note with no beat
 * at all. Flowing in time, which gives no help
 * at all, has no button: it is what is left when none is pressed. Free play
 * comes last, off the ladder: there is nothing on the page to be helped with.
 */
const FRAMES_OFFERED: readonly string[] = [
  BAR_MODE_ID,
  NOTE_MODE_ID,
  WAIT_MODE_ID,
  LISTEN_MODE_ID,
  FREE_PLAY_MODE_ID,
];

/** The frame a button stands for, read off the slug it is marked with. */
function frameOfTheButton(button: HTMLElement): string | null {
  return FRAMES_OFFERED.find((frame) => FRAME_SLUG[frame] === button.dataset['frame']) ?? null;
}

/*
 * One line each, the length the squares say theirs in.
 *
 * They stand in one row now, and a card with a sentence on it beside cards
 * with a phrase is a row that does not line up. Said once and read in two
 * places - the card and the line under the settings select - so there is one
 * answer to what each frame does.
 */
const FRAME_WHAT: Readonly<Record<string, string>> = {
  [BAR_MODE_ID]: 'The bar line waits for you',
  [NOTE_MODE_ID]: 'Each note waits for you',
  [WAIT_MODE_ID]: 'The cursor waits for you',
  [FLOW_MODE_ID]: 'The beat carries the music',
  [LISTEN_MODE_ID]: 'The machine plays it to you',
  [FREE_PLAY_MODE_ID]: 'Play anything, nothing is judged',
};

/**
 * A control in the drawer that can have nothing to say.
 *
 * Named rather than discovered, because the list is the claim: these are the
 * settings another setting can empty, and a control added to the drawer is
 * not quietly assumed to be one of them.
 */
type IdleControl =
  | 'preset'
  | 'rhythm'
  | 'key'
  | 'time-signature'
  | 'measures'
  | 'playing-ahead'
  | 'hear-other-hand'
  | 'rushing-counts'
  | 'click-when'
  | 'dark-system-theme';

/**
 * Why a control has nothing to say just now, or `null` where it has.
 *
 * His: dim the modes another mode has emptied. The squares already say so,
 * and the drawer is where the same answers are written down - a switch
 * standing there at full strength, doing nothing whatever it is set to, is
 * the program letting the reader decide something that has no content.
 *
 * Left usable all the same. Unlike the squares, nothing here contradicts
 * anything: an answer given early is simply waiting for the setting that
 * gives it meaning, and refusing it would mean the reader could not set a
 * mode up before turning it on.
 */
function whyItIsIdle(
  control: IdleControl,
  settings: PracticeSettings,
  keepsTime: boolean,
  opened: boolean,
): string | null {
  switch (control) {
    // These describe material the program writes. With a score on the stand
    // there is nothing for them to describe - and which of the two is being
    // read is a fact rather than a mode, so nobody has to declare it: open a
    // score and they empty, ask for a fresh exercise and they fill again.
    case 'preset':
    case 'rhythm':
    case 'key':
    case 'time-signature':
    case 'measures':
      return opened ? 'A score is on the stand; this writes the exercises.' : null;
    case 'playing-ahead':
      return keepsTime ? 'Under a pulse the beat says where a press belongs, not the reader.' : null;
    // Where only the rhythm is read the reader plays none of the notes, so
    // both hands are the ones they are not playing, and this sounds the music.
    case 'hear-other-hand':
      return settings.handStaff === null && !settings.rhythmOnly
        ? 'Both hands are being read, so there is no other one to hear.'
        : null;
    case 'rushing-counts':
      return settings.hearTheOtherHand && (settings.handStaff !== null || settings.rhythmOnly)
        ? null
        : 'Nothing of the other hand is sounding to be ahead of.';
    case 'click-when':
      return settings.clickOn ? null : 'The metronome is off. The switch at the top turns it on.';
    case 'dark-system-theme':
      return settings.theme === 'system' ? null : 'Used only when the theme is System.';
    default:
      return null;
  }
}

/**
 * What the sheet of the modes asks of the view: the runtime, whose settings
 * the squares are, its elements, and the controls said again once one is
 * turned.
 */
export type TheViewOfTheModes = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
  | 'runtime'
  | 'syncControlsFromSettings'
>;

/**
 * The modes a run may be played in, as squares: the sheet they are chosen in,
 * the ones that are on said in the corner while the sheet is shut, and every
 * control another setting has emptied dimmed, with the reason.
 *
 * Kept here is only what the corner last showed.
 */
export class ModesSheet {
  private readonly host: TheViewOfTheModes;
  /** The modes last drawn in the corner, so an unchanged set is left alone. */
  private modesShown: string | null = null;

  constructor(host: TheViewOfTheModes) {
    this.host = host;
  }

  /**
   * The modes, as squares in front of the reader.
   *
   * His shape and his reasons: four lines apart in a drawer are four things
   * to remember, and four squares are a state you can see. Each square is the
   * setting it names and nothing besides - there is one answer to "am I
   * playing survival", and this is another way of reading and writing it,
   * not a second copy of it.
   */
  bindTheModes(): void {
    // Opening it is the list every other sheet is in. It was bound here
    // alone once, and was then the only sheet a tap outside did not close.
    const cards = [...this.host.el.modesGrid.querySelectorAll('button[data-mode]')];
    this.host.listen(this.host.el.modesClose, 'click', () => {
      this.host.el.sheetModes.hidden = true;
    });
    for (const button of this.host.el.frameChoices) {
      const frame = frameOfTheButton(button);
      if (frame === null) {
        continue;
      }
      // Said once, from the same tables the corner and a reading's row read.
      button.querySelector('path')?.setAttribute('d', FRAME_ICON[frame] ?? '');
      const name = button.querySelector('.frame__name');
      if (name !== null) {
        name.textContent = FRAME_NAME[frame] ?? '';
      }
      const what = button.querySelector('.frame__what');
      if (what !== null) {
        what.textContent = FRAME_WHAT[frame] ?? '';
      }
      this.host.listen(button, 'click', () => {
        const controller = this.host.runtime.controller;
        controller.updateSettings(settingsForFrame(frame, controller.settings));
        this.host.syncControlsFromSettings();
      });
    }
    for (const card of cards) {
      if (!(card instanceof HTMLButtonElement)) {
        continue;
      }
      this.host.listen(card, 'click', () => {
        const on = card.getAttribute('aria-pressed') !== 'true';
        const controller = this.host.runtime.controller;
        controller.updateSettings(settingsForMode(card.dataset['mode'] ?? '', on, controller.settings));
        this.host.syncControlsFromSettings();
      });
    }
  }

  /**
   * Draws each square as on or off.
   *
   * Nothing is out of reach any more. Two of these empty each other - "one
   * wrong note ends the run" says nothing while "any note counts" - and the
   * answer used to be that the second square refused and explained itself.
   * His, and better: both answer, and turning one on turns the other off,
   * which the reader watches happen.
   */
  showTheModes(): void {
    const settings = this.host.runtime.controller.settings;
    // One of them lit at most: the frame chosen, where it is not the plain
    // one, which has no button and is what none lit means.
    const chosen =
      this.host.el.frameChoices.find((button) => frameOfTheButton(button) === settings.modeId) ?? null;
    for (const button of this.host.el.frameChoices) {
      button.setAttribute('aria-pressed', String(button === chosen));
    }
    // The frame first, where it is not the plain one: those are exactly the
    // cases where Start does something other than what a reader expects,
    // which is what a corner is for. Left unsaid, a reader could sit down to
    // practise and have the machine play at them.
    // And on the button that acts on it. The reader presses Start without
    // looking; what it will start is the one thing it may need to say, and
    // only where the answer is not the plain one.
    // Neither where the music open is not played by them: a frame or a mode
    // shown there is one chosen for other music, and says this will be
    // played by it.
    const apply = this.host.runtime.controller.theModesApply;
    this.host.el.focusPlayFrame.replaceChildren();
    const badge = apply ? (chosen?.querySelector('svg') ?? null) : null;
    if (badge !== null) {
      this.host.el.focusPlayFrame.append(badge.cloneNode(true));
    }
    this.host.el.focusPlayFrame.hidden = badge === null;
    for (const card of this.host.el.modesGrid.querySelectorAll('button[data-mode]')) {
      if (!(card instanceof HTMLButtonElement)) {
        continue;
      }
      const mode = card.dataset['mode'] ?? '';
      card.setAttribute('aria-pressed', String(modeIsOn(mode, settings)));
    }
    // The corner says what the page is showing. A run shown again was played
    // with what it was played with, whatever has been chosen since, and the
    // page is that run's until it is over.
    this.showWhichModesAreOn(
      apply
        ? this.cardsOf(this.host.runtime.controller.replay.playedWith ?? { modeId: settings.modeId, modes: modesOn(settings) })
        : [],
    );
  }

  /**
   * The cards of the Modes sheet a run is played with: its frame, where it is
   * not the plain one, and then the squares that are on, in the sheet's order.
   */
  private cardsOf(playedWith: PlayedWith): HTMLButtonElement[] {
    const cards: HTMLButtonElement[] = [];
    const frame = this.host.el.frameChoices.find((button) => frameOfTheButton(button) === playedWith.modeId);
    if (frame !== undefined) {
      cards.push(frame);
    }
    for (const card of this.host.el.modesGrid.querySelectorAll('button[data-mode]')) {
      if (card instanceof HTMLButtonElement && playedWith.modes.includes(card.dataset['mode'] ?? '')) {
        cards.push(card);
      }
    }
    return cards;
  }

  /**
   * Which modes are on, in the corner where the day's clock stands.
   *
   * His, and asked for there: the sheet that sets them is shut by the time
   * the reader is at the keys, and a mode turned on three pieces ago is
   * otherwise invisible until it does something. Each mark is the square's
   * own icon, its own colour and its own name, cloned rather than drawn
   * again - a second drawing of a mode is a second answer to one question,
   * and the two disagree the first time either is changed.
   *
   * Redrawn only when the set has actually changed: this runs on every
   * settings sync, which is most of what the view does.
   */
  private showWhichModesAreOn(cards: readonly HTMLButtonElement[]): void {
    const named = (card: HTMLButtonElement): string =>
      card.dataset['mode'] ?? card.dataset['frame'] ?? '';

    const shape = cards.map(named).join(' ');
    if (shape === this.modesShown) {
      return;
    }
    this.modesShown = shape;
    this.host.el.scoreModes.replaceChildren();
    const names: string[] = [];
    for (const card of cards) {
      const mode = named(card);
      const name =
        card.querySelector('.mode-card__name')?.textContent ??
        card.querySelector('.frame__name')?.textContent ??
        mode;
      const mark = this.host.doc.createElement('span');
      mark.className = `score__mode score__mode--${mode}`;
      mark.dataset['mode'] = mode;
      mark.title = name;
      const icon = card.querySelector('svg');
      if (icon !== null) {
        mark.append(icon.cloneNode(true));
      }
      this.host.el.scoreModes.append(mark);
      names.push(name);
    }
    // Nothing on is nothing to say, rather than an empty strip of furniture.
    this.host.el.scoreModes.hidden = names.length === 0;
    this.host.el.scoreModes.setAttribute('aria-label', `Modes on: ${names.join(', ')}`);
  }

  /**
   * Dims every control another setting has emptied, and says why.
   *
   * His, and the same rule the squares follow: a switch that does nothing
   * whatever it is set to should not be standing at full strength. The
   * dimming is the stylesheet's; what is said here is only which controls
   * have nothing to say, and the reason goes on the label so a pointer can
   * ask for it.
   *
   * The *label* and not the input: a checkbox dimmed on its own leaves its
   * own sentence bright beside it, which is the half a reader actually reads.
   */
  dimWhatHasNothingToSay(): void {
    const settings = this.host.runtime.controller.settings;
    const keepsTime = this.host.runtime.controller.survival.keepsTime;
    const opened = this.host.runtime.controller.openedExercise !== null;
    const controls: readonly (readonly [IdleControl, HTMLElement])[] = [
      ['preset', this.host.el.preset],
      ['rhythm', this.host.el.rhythm],
      ['key', this.host.el.key],
      ['time-signature', this.host.el.timeSignature],
      ['measures', this.host.el.measures],
      ['playing-ahead', this.host.el.playingAhead],
      ['hear-other-hand', this.host.el.hearOtherHand],
      ['rushing-counts', this.host.el.rushingCounts],
      ['click-when', this.host.el.dropout],
      ['dark-system-theme', this.host.el.darkSystemTheme],
    ];
    for (const [name, control] of controls) {
      const carrier = control.closest('label, .control-group');
      if (!(carrier instanceof HTMLElement)) {
        continue;
      }
      const why = whyItIsIdle(name, settings, keepsTime, opened);
      if (why === null) {
        delete carrier.dataset['idle'];
        carrier.removeAttribute('title');
      } else {
        carrier.dataset['idle'] = 'true';
        carrier.title = why;
      }
    }
  }
}
