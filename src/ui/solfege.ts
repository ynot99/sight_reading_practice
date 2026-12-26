import { SCALES, theNameOfTheKey, type ScaleName } from '../domain/harmony/scales.js';
import { SCALE_COMPLEX_SCALES, theScaleComplex, type ScaleOfTheComplex } from '../domain/solfege/scaleComplex.js';
import {
  INTERVALS,
  INTERVAL_WAYS,
  theIntervalsByEar,
  theIntervalsNamed,
  theIntervalsNamedByEar,
  type IntervalWay,
} from '../domain/solfege/intervalsByEar.js';
import { NamingRound } from '../application/solfege/NamingRound.js';
import { CHORDS_ASKS, theChordsNamed } from '../domain/solfege/chordsNamed.js';
import { KEYS_ASKED, theKeysNamed } from '../domain/solfege/keysNamed.js';
import { theFunctionsNamed } from '../domain/solfege/functionsNamed.js';
import { theCadencesNamed } from '../domain/solfege/cadencesNamed.js';
import { RHYTHM_LEVELS, theRhythmicDictation, theRhythmsRead } from '../domain/solfege/rhythmicDictation.js';
import { PROGRESSION_NAMES, theProgression, theProgressionNamed } from '../domain/solfege/progressions.js';
import { TRANSPOSITION_NAMES, TRANSPOSITIONS, theTransposition } from '../domain/solfege/transposition.js';
import {
  DICTATION_LENGTHS,
  DICTATION_RHYTHMS,
  theMelodicDictation,
  theMelodicDictationNamed,
  type DictationAsked,
  type DictationRhythm,
} from '../domain/solfege/melodicDictation.js';
import { barNumberOf, type Exercise, type NamingQuestion, type PlayedBack } from '../domain/model/Exercise.js';
import { sayWhetherIdle } from './dom.js';
import type { AppView } from './AppView.js';

/** How long a question answered shows how it went before the next is asked. */
const NEXT_QUESTION_AFTER_MS = 1_200;

/** What a list or a button of the Solfege list is kept by: its id without the list's own name. */
function theChoiceOf(control: HTMLElement): string {
  return control.id.replace(/^solfege-/, '');
}

/**
 * The key Tap presses: the one a rhythm is written on, the middle line of
 * the treble staff - any key counting, it is the one the page shows.
 */
const TAPPED_ON = 71;

/** A seed for a round of the solfege list: what is asked stays, the notes asking it change. */
function aFreshSeed(): number {
  return Math.floor(Math.random() * 2 ** 31);
}

/**
 * What music played back asks of the reader, in a sentence: where the answer
 * goes - the keys - and what begins it. Such a page looks like any score with
 * notes missing, and nothing on it said that Play is what sounds the question,
 * nor that it is answered on the keyboard and not on the screen, as a round
 * of naming is. Play is named and not the first key, which also begins it
 * where play-to-start is on: Play begins it everywhere, so the sentence is
 * true whatever the settings.
 */
function theTaskOfMusicPlayedBack(playedBack: PlayedBack): string {
  if (playedBack.inTime === 'throughout') {
    return 'Press ▶ and, after a bar counted in, tap the rhythm through in time - on any key, or on Tap.';
  }
  if (playedBack.inTime === 'each-bar') {
    return 'Press ▶ to hear each bar, then tap its rhythm back in time - on any key, or on Tap.';
  }
  if (playedBack.heard) {
    return 'Press ▶ to hear it, then play it back on the keys from the note given.';
  }
  return 'Press ▶ and play each phrase as written, then again in the new key.';
}

/** What each rhythm of a dictation is called in the list. */
const DICTATION_RHYTHM_NAMES: Readonly<Record<DictationRhythm, string>> = {
  crotchets: 'Crotchets',
  quavers: 'With quavers',
};

/** What each way of hearing an interval is called in the list. */
const INTERVAL_WAY_NAMES: Readonly<Record<IntervalWay, string>> = {
  up: 'Upwards',
  down: 'Downwards',
  together: 'Together',
};

/**
 * What the Solfege list asks of the view: its elements and the runtime,
 * a file picked up as the scores sheet's are, the modes shown again, and
 * the bar placed on and beginning at one, which a bar heard moves.
 */
export type TheViewOfTheSolfege = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'files'
  | 'listen'
  | 'modesSheet'
  | 'places'
  | 'runtime'
>;

/**
 * The Solfege list of the scores sheet and the rounds it opens: intervals
 * by ear or by name, melodic dictation, progressions, cadences, functions,
 * the scale complex - and a round of naming on the page, its questions
 * asked, heard and answered, and another round of the same asked.
 *
 * Its own state is what the list opens and how the last round was made,
 * the intervals asked, the round of naming and the question heard, the
 * music just played through, and the timers of a bar heard and of moving
 * on from a question answered; the music is the runtime's, asked of it
 * through `TheViewOfTheSolfege`.
 */
export class Solfege {
  private readonly host: TheViewOfTheSolfege;
  /**
   * The intervals a round by ear asks, by their semitones: the thirds, the
   * fourth, the fifth and the octave to begin with, the ones a first ear
   * training course begins with.
   */
  readonly intervalsAsked = new Set<number>([3, 4, 5, 7, 12]);
  /** The questions of the exercise of naming on the page, as they are answered; none for music that is played. */
  naming: NamingRound | null = null;
  /**
   * How the round of the solfege list open was made, for another round of
   * it: the same asked, other notes. Kept with the music it made, so that
   * any other piece opened since has none.
   */
  private roundAgain: { readonly of: Exercise; readonly make: () => Exercise } | null = null;
  /**
   * The music played back that a run has just been played through and
   * judged, until the next run begins: there the strip offers another round,
   * which the verdict offers too until it is put away.
   */
  playedThrough: Exercise | null = null;
  /**
   * What each button of the Solfege list opens, by its name: so that the
   * one opened last can be opened again as the app starts, asked by the
   * list as it was left. Each says whether it opened anything - a round of
   * intervals with none of them chosen does not.
   */
  private readonly solfegeOpens = new Map<string, () => Promise<boolean>>();
  /** The question named by ear last played as it was asked, so it is played once and not at every drawing. */
  private questionHeard: NamingQuestion | null = null;
  /** The moment a question answered is moved on from, while one waits to be. */
  private nextQuestionTimer: ReturnType<typeof setTimeout> | undefined = undefined;
  /** When the bar being played to the reader has been heard, and the marker is theirs again. */
  private heardTimer: ReturnType<typeof setTimeout> | undefined = undefined;

  constructor(host: TheViewOfTheSolfege) {
    this.host = host;
  }

  /** Lets go of the timers, as the view goes: a bar being heard, and a question answered waiting to be moved on from. */
  dispose(): void {
    clearTimeout(this.heardTimer);
    clearTimeout(this.nextQuestionTimer);
  }

  /**
   * Sets the Solfege list as it was left: each choice it still offers, and
   * the intervals a round asks where any of them is still one there is.
   */
  private putBackWhatTheSolfegeListAsked(): void {
    const asked = this.host.runtime.controller.settings.solfegeAsked;
    for (const list of this.host.el.solfege.querySelectorAll<HTMLSelectElement>('select')) {
      const was = asked[theChoiceOf(list)];
      if (was !== undefined && [...list.options].some((option) => option.value === was)) {
        list.value = was;
      }
    }
    const intervals = (asked['intervals-which'] ?? '')
      .split(',')
      .map(Number)
      .filter((semitones) => INTERVALS.some((interval) => interval.semitones === semitones));
    if (intervals.length > 0) {
      this.intervalsAsked.clear();
      for (const semitones of intervals) {
        this.intervalsAsked.add(semitones);
      }
    }
  }

  /** The Solfege list as it was left: filled, set, and filled again, since a list of keys is named in the mode or scale beside it. */
  setTheSolfegeListAsItWasLeft(): void {
    this.fillTheSolfegeLists();
    this.putBackWhatTheSolfegeListAsked();
    this.fillTheSolfegeLists();
  }

  /**
   * A button of the Solfege list: opens what it opens and, where something
   * opened, keeps which it was and when - what "whatever I had open last"
   * asks of the list as the app starts.
   */
  opensFromTheSolfegeList(button: HTMLButtonElement, open: () => Promise<boolean>): void {
    const name = theChoiceOf(button);
    this.solfegeOpens.set(name, open);
    this.host.listen(button, 'click', () => {
      void open().then((opened) => {
        if (opened) {
          this.keepWhatTheSolfegeListAsks({ opened: name, 'opened-at': String(Date.now()) });
        }
      });
    });
  }

  /** The exercise of the Solfege list opened last, and when, where one was and its button is still there. */
  get theSolfegeOpenedLast(): { readonly open: () => Promise<boolean>; readonly atMs: number } | null {
    const asked = this.host.runtime.controller.settings.solfegeAsked;
    const open = this.solfegeOpens.get(asked['opened'] ?? '');
    const atMs = Number(asked['opened-at']);
    return open === undefined || !Number.isFinite(atMs) ? null : { open, atMs };
  }

  /** Keeps a choice of the Solfege list, with the rest of what it asks. */
  keepWhatTheSolfegeListAsks(changes: Readonly<Record<string, string>>): void {
    const { controller } = this.host.runtime;
    controller.updateSettings({ solfegeAsked: { ...controller.settings.solfegeAsked, ...changes } });
  }

  /** Fills every list of the Solfege list that is empty, and names its keys in the scale or mode chosen beside them. */
  private fillTheSolfegeLists(): void {
    this.nameTheKeysOfTheScaleComplex();
    this.showTheIntervalsAsked();
    this.showTheDictationAsked();
    if (this.host.el.solfegeChordsAsks.options.length === 0) {
      this.host.el.solfegeChordsAsks.replaceChildren(
        new Option('Their quality', 'quality'),
        new Option('Their quality and position', 'positions'),
        new Option('Triads and sevenths', 'sevenths'),
      );
    }
    if (this.host.el.solfegeKeysAs.options.length === 0) {
      this.host.el.solfegeKeysAs.replaceChildren(new Option('Major keys', 'major'), new Option('Minor keys', 'minor'), new Option('Either', 'either'));
    }
    if (this.host.el.solfegeFunctionsMode.options.length === 0) {
      this.host.el.solfegeFunctionsMode.replaceChildren(new Option('Major', 'major'), new Option('Minor', 'minor'));
    }
    this.nameTheKeysOfTheList(this.host.el.solfegeFunctionsKey, this.host.el.solfegeFunctionsMode.value === 'minor' ? 'minor' : 'major');
    this.showTheProgressionsAsked();
    if (this.host.el.solfegeRhythmLevel.options.length === 0) {
      this.host.el.solfegeRhythmLevel.replaceChildren(new Option('Crotchets, quavers and minims', 'simple'), new Option('Dotted notes and semiquavers too', 'dotted'));
    }
    if (this.host.el.solfegeCadencesMode.options.length === 0) {
      this.host.el.solfegeCadencesMode.replaceChildren(new Option('Major', 'major'), new Option('Minor', 'minor'));
    }
    this.nameTheKeysOfTheList(this.host.el.solfegeCadencesKey, this.host.el.solfegeCadencesMode.value === 'minor' ? 'minor' : 'major');
    if (this.host.el.solfegeTransposeMode.options.length === 0) {
      this.host.el.solfegeTransposeMode.replaceChildren(new Option('Major', 'major'), new Option('Minor', 'minor'));
      this.host.el.solfegeTransposeBy.replaceChildren(...TRANSPOSITION_NAMES.map((name) => new Option(TRANSPOSITIONS[name].called, name)));
    }
    this.nameTheKeysOfTheList(this.host.el.solfegeTransposeKey, this.host.el.solfegeTransposeMode.value === 'minor' ? 'minor' : 'major');
  }

  /**
   * Fills the lists a progression is asked by: which, named by its numerals
   * in the mode chosen - "ii7–V7–I", "iiø7–V7–i" - the key, the mode, and
   * whether in that key or through every key; each choice kept as the mode
   * changes.
   */
  showTheProgressionsAsked(): void {
    const minor = this.host.el.solfegeProgressionsMode.value === 'minor';
    if (this.host.el.solfegeProgressionsMode.options.length === 0) {
      this.host.el.solfegeProgressionsMode.replaceChildren(new Option('Major', 'major'), new Option('Minor', 'minor'));
      this.host.el.solfegeProgressionsWhere.replaceChildren(new Option('In this key', 'one'), new Option('Through every key', 'every'));
    }
    const which = this.host.el.solfegeProgressionsWhich.value;
    this.host.el.solfegeProgressionsWhich.replaceChildren(...PROGRESSION_NAMES.map((name) => new Option(theProgressionNamed(name, minor), name)));
    if (which !== '') {
      this.host.el.solfegeProgressionsWhich.value = which;
    }
    this.nameTheKeysOfTheList(this.host.el.solfegeProgressionsKey, minor ? 'minor' : 'major');
  }

  /** Opens an exercise of the solfege list as a score is opened: on no shelf, so a playback of it goes on to no other piece. */
  async openTheExercise(exercise: Exercise): Promise<void> {
    this.host.el.sheetScores.hidden = true;
    await this.host.files.pickUpTheFile(exercise);
    this.host.runtime.controller.playOnlyTheScoreOpen();
  }

  /**
   * Fills the lists a melodic dictation is asked by: major or minor, every
   * key of the one chosen by its tonic - kept by its signature when the mode
   * changes - how long a phrase is, and its rhythm.
   */
  showTheDictationAsked(): void {
    const fill = (list: HTMLSelectElement, options: readonly (readonly [string, string])[]): void => {
      if (list.options.length === 0) {
        list.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
      }
    };
    fill(this.host.el.solfegeDictationMode, [
      ['major', 'Major'],
      ['minor', 'Minor'],
    ]);
    fill(
      this.host.el.solfegeDictationBars,
      DICTATION_LENGTHS.map((bars) => [String(bars), `${String(bars)} bars`] as const),
    );
    fill(
      this.host.el.solfegeDictationRhythm,
      DICTATION_RHYTHMS.map((rhythm) => [rhythm, DICTATION_RHYTHM_NAMES[rhythm]] as const),
    );
    this.nameTheKeysOfTheList(this.host.el.solfegeDictationKey, this.host.el.solfegeDictationMode.value === 'minor' ? 'minor' : 'major');
  }

  /**
   * Fills a list of keys by their signatures, seven flats to seven sharps,
   * each named in the scale given - the key chosen kept by its signature, so
   * A minor turned major is C major, as the signature has it.
   */
  nameTheKeysOfTheList(list: HTMLSelectElement, scale: ScaleName): void {
    const fifths = list.value === '' ? 0 : Number(list.value);
    list.replaceChildren(...Array.from({ length: 15 }, (_, at) => at - 7).map((each) => new Option(theNameOfTheKey({ fifths: each, scale }), String(each))));
    list.value = String(fifths);
  }

  /** Opens a round of melodic dictation as the sheet asks for it - played back or named, another each time. */
  async openTheMelodicDictation(round: (asked: DictationAsked) => Exercise): Promise<void> {
    const asked = {
      fifths: Number(this.host.el.solfegeDictationKey.value),
      minor: this.host.el.solfegeDictationMode.value === 'minor',
      bars: DICTATION_LENGTHS.find((bars) => String(bars) === this.host.el.solfegeDictationBars.value) ?? 2,
      rhythm: DICTATION_RHYTHMS.find((rhythm) => rhythm === this.host.el.solfegeDictationRhythm.value) ?? 'crotchets',
    };
    await this.openTheRound(() => round({ ...asked, seed: aFreshSeed() }));
  }

  /**
   * Opens a round of the solfege list, keeping how it was made: the end of
   * the round offers another, the same asked with other notes, where it
   * used to end with nowhere to go but back to the list.
   */
  async openTheRound(make: () => Exercise): Promise<void> {
    const round = make();
    // Kept before it is opened, being the music the controller is handed:
    // the page is up and answered while the opening still finishes.
    this.roundAgain = { of: round, make };
    await this.openTheExercise(round);
  }

  /** How another round of the music open is made, where it is a round of the solfege list. */
  get anotherRound(): (() => Exercise) | null {
    const again = this.roundAgain;
    return again !== null && again.of === this.host.runtime.controller.openedExercise ? again.make : null;
  }

  /** Opens another round of the one open, where it is a round of the solfege list. */
  async openAnotherRound(): Promise<void> {
    const make = this.anotherRound;
    if (make !== null) {
      await this.openTheRound(make);
    }
  }

  /**
   * Draws the intervals a round by ear may ask, each chosen or not, and the
   * ways they may be heard; and dims the button that opens a round while
   * none is chosen, saying why.
   */
  showTheIntervalsAsked(): void {
    const which = this.host.el.solfegeIntervalsWhich;
    if (which.childElementCount === 0) {
      which.replaceChildren(
        ...INTERVALS.map((interval) => {
          const chip = this.host.doc.createElement('button');
          chip.type = 'button';
          chip.className = 'solfege__chip';
          chip.dataset['semitones'] = String(interval.semitones);
          chip.textContent = interval.short;
          chip.title = interval.called;
          chip.setAttribute('aria-label', interval.called);
          return chip;
        }),
      );
    }
    for (const chip of which.querySelectorAll<HTMLElement>('[data-semitones]')) {
      chip.setAttribute('aria-pressed', String(this.intervalsAsked.has(Number(chip.dataset['semitones']))));
    }
    const ways = this.host.el.solfegeIntervalsWay;
    if (ways.options.length === 0) {
      ways.replaceChildren(...INTERVAL_WAYS.map((way) => new Option(INTERVAL_WAY_NAMES[way], way)));
    }
    const none = this.intervalsAsked.size === 0;
    // Named with the words on them, which are what a reader would say to ask for them.
    sayWhetherIdle(this.host.el.solfegeIntervalsOpen, none ? 'Hear & play back: choose an interval or more to be asked' : 'Hear & play back ten intervals', none);
    sayWhetherIdle(this.host.el.solfegeIntervalsNameThem, none ? 'Read & name: choose an interval or more to be asked' : 'Read & name ten intervals', none);
    sayWhetherIdle(this.host.el.solfegeIntervalsHearName, none ? 'Hear & name: choose an interval or more to be asked' : 'Hear & name ten intervals', none);
  }

  /**
   * Opens a round of the intervals the sheet asks for, the way it asks -
   * played back by ear, or named - another round each time, as a dictation
   * is another each lesson.
   */
  async openTheIntervals(how: 'by ear' | 'by name' | 'named by ear'): Promise<boolean> {
    if (this.intervalsAsked.size === 0) {
      return false;
    }
    const way = INTERVAL_WAYS.find((each) => each === this.host.el.solfegeIntervalsWay.value) ?? 'up';
    const asked = { semitones: [...this.intervalsAsked], way };
    const round = how === 'by ear' ? theIntervalsByEar : how === 'by name' ? theIntervalsNamed : theIntervalsNamedByEar;
    await this.openTheRound(() => round({ ...asked, seed: aFreshSeed() }));
    return true;
  }

  /**
   * Fills the lists a scale complex is asked for by: its scales, and every
   * key of the one chosen by its tonic, from seven flats to seven sharps -
   * the key kept by its signature when the scale changes, so A minor turned
   * major is C major, as the signature has it.
   */
  nameTheKeysOfTheScaleComplex(): void {
    const scaleList = this.host.el.solfegeComplexScale;
    if (scaleList.options.length === 0) {
      scaleList.replaceChildren(
        ...SCALE_COMPLEX_SCALES.map((scale) => {
          const called = SCALES[scale].called;
          return new Option(`${called.charAt(0).toUpperCase()}${called.slice(1)}`, scale);
        }),
      );
    }
    this.nameTheKeysOfTheList(this.host.el.solfegeComplexKey, this.theScaleOfTheComplexAsked());
  }

  /** The scale the sheet asks a scale complex in. */
  private theScaleOfTheComplexAsked(): ScaleOfTheComplex {
    return SCALE_COMPLEX_SCALES.find((scale) => scale === this.host.el.solfegeComplexScale.value) ?? 'major';
  }

  /**
   * Begins asking the questions an exercise of naming asks, from its first;
   * or, for music that is played, puts the answers away.
   */
  askToNameIt(exercise: Exercise): void {
    clearTimeout(this.nextQuestionTimer);
    this.questionHeard = null;
    this.naming = exercise.byName === undefined ? null : new NamingRound(exercise.byName);
    this.showTheQuestion();
  }

  /**
   * Greys the marker while the bar it stands on is played to the reader, a
   * rhythm to tap back: until then no press begins it, and the marker in its
   * own colour would say it was waiting for one. `null` gives it back now.
   */
  showTheBarBeingHeard(untilMs: number | null): void {
    clearTimeout(this.heardTimer);
    if (untilMs === null) {
      delete this.host.el.score.dataset['hearing'];
      return;
    }
    this.host.el.score.dataset['hearing'] = 'true';
    this.heardTimer = setTimeout(() => {
      delete this.host.el.score.dataset['hearing'];
    }, Math.max(0, untilMs - this.host.runtime.clock.now()));
  }

  /**
   * Shows the question being asked: the marker on its bar, the part of it
   * asked now and that part's choices, under what was picked for the parts
   * before it - one row of choices at a time, so a question of four chords
   * takes no more room than one of an interval. Answered, the row of what
   * was picked says which were right, the right answer beside each that
   * was not, until it is moved on from. Over, the round says how it went.
   * For music played back, in the same place, what it asks and where it is
   * answered.
   */
  showTheQuestion(): void {
    const round = this.naming;
    const exercise = this.host.runtime.controller.openedExercise;
    const playedBack = exercise?.playedBack;
    this.host.el.scoreAnswers.hidden = round === null && playedBack === undefined;
    this.sayHowManyInARow();
    // The room the answers take at the top of the page, kept clear of the music.
    this.host.el.scoreAnswersNext.hidden = true;
    // Another round, once this one is over: every question answered, or the
    // music played back played through.
    const over = round === null ? exercise !== null && this.playedThrough === exercise : round.asking === null;
    this.host.el.scoreAnswersAgain.hidden = !over;
    // A rhythm can be tapped on the screen as well as on the keys - while
    // there is a run to tap it into: played through, it is begun again by ▶.
    this.host.el.scoreAnswersTap.hidden = round !== null || (playedBack?.inTime ?? false) === false || !this.host.el.scoreAnswersAgain.hidden;
    if (round === null) {
      // Music played back is answered on the keys: the place says only how.
      if (playedBack === undefined) {
        delete this.host.el.score.dataset['asking'];
      } else {
        this.host.el.score.dataset['asking'] = playedBack.inTime === false ? 'played-back' : 'tapped-back';
        // Played through, how it is played is known: what is left is what next,
        // short enough to stand beside the button that offers it.
        this.host.el.scoreAnswersAsks.textContent = this.host.el.scoreAnswersAgain.hidden
          ? theTaskOfMusicPlayedBack(playedBack)
          : 'Played through: ▶ to play it again, or another round.';
        this.host.el.scoreAnswersParts.replaceChildren();
      }
      return;
    }
    this.host.el.score.dataset['asking'] = 'named';
    const question = round.asking;
    if (question === null || exercise === null) {
      const { right, of } = round.score;
      this.host.el.scoreAnswersAsks.textContent = `${String(right)} of ${String(of)} right.`;
      this.host.el.scoreAnswersParts.replaceChildren();
      return;
    }
    if (this.host.places.placedOnBar !== question.measureIndex) {
      this.host.places.beginAt(question.measureIndex);
    }
    // Heard, as it is asked: once, and again only when asked again.
    if (this.questionHeard !== question && exercise.namedByEar === true) {
      this.questionHeard = question;
      this.host.runtime.controller.questions.hearTheBarNamed(question.measureIndex);
    }
    const answered = round.answered;
    const picked = answered?.picked ?? round.pickedSoFar;
    const asking = answered === null ? picked.findIndex((each) => each === null) : -1;
    const part = question.parts[asking];
    const where = `${String(round.place + 1)} of ${String(round.questions.length)} · bar ${String(barNumberOf(exercise, question.measureIndex))}`;
    this.host.el.scoreAnswersAsks.textContent = part === undefined ? where : `${where}: ${part.asks.toLowerCase()}?`;
    // What was picked, part by part - judged, once it all is, and then each
    // a button that plays the question as that answer would have it, where
    // an answer is a sound: the one picked heard beside the right one.
    const given = this.host.doc.createElement('div');
    given.className = 'score__answers-row score__answers-given';
    const chipOf = (part: number, choice: string, title: string): HTMLElement => {
      if (answered === null || question.parts[part]?.heardAs?.[choice] === undefined) {
        const chip = this.host.doc.createElement('span');
        chip.className = 'solfege__chip';
        chip.textContent = choice;
        chip.title = title;
        return chip;
      }
      const chip = this.host.doc.createElement('button');
      chip.type = 'button';
      chip.className = 'solfege__chip';
      chip.textContent = choice;
      chip.title = `${title} - hear it`;
      chip.dataset['hear'] = choice;
      chip.dataset['part'] = String(part);
      return chip;
    };
    question.parts.forEach((each, at) => {
      const choice = picked[at];
      if (choice === null || choice === undefined) {
        return;
      }
      const said = chipOf(at, choice, each.asks);
      if (answered !== null) {
        said.dataset['verdict'] = choice === each.answer ? 'right' : 'wrong';
      }
      given.append(said);
      if (answered !== null && choice !== each.answer) {
        const right = chipOf(at, each.answer, `${each.asks}: the right answer`);
        right.dataset['verdict'] = 'right';
        given.append(right);
      }
    });
    // Wrong, it waits to be moved on from: there is the right answer to see, and to hear.
    this.host.el.scoreAnswersNext.hidden = answered === null || answered.right;
    const rows: HTMLElement[] = [];
    if (part !== undefined) {
      const row = this.host.doc.createElement('div');
      row.className = 'score__answers-row';
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', part.asks);
      row.append(
        ...part.choices.map((choice) => {
          const chip = this.host.doc.createElement('button');
          chip.type = 'button';
          chip.className = 'solfege__chip';
          chip.textContent = choice;
          chip.dataset['part'] = String(asking);
          chip.dataset['choice'] = choice;
          return chip;
        }),
      );
      rows.push(row);
    }
    // The choices first, under the question, and what was picked under them:
    // a phrase picks a note at a time, and its row grows past the strip.
    if (given.childElementCount > 0) {
      rows.push(given);
    }
    this.host.el.scoreAnswersParts.replaceChildren(...rows);
  }

  /**
   * A press on the answers: a choice picked for its part of the question,
   * which is judged once every part is and moved on from a moment later -
   * or at once, by another press while it shows how it went.
   */
  answerTheQuestion(event: Event): void {
    const round = this.naming;
    if (round === null) {
      return;
    }
    if (round.answered !== null) {
      clearTimeout(this.nextQuestionTimer);
      this.moveOnFrom(round);
      return;
    }
    const chip = (event.target as Element | null)?.closest<HTMLElement>('[data-choice]');
    const part = Number(chip?.dataset['part']);
    const choice = chip?.dataset['choice'];
    if (choice === undefined || !Number.isInteger(part) || !round.pick(part, choice)) {
      return;
    }
    // Answered - the question still the one asked until it is moved on from - a bar heard goes on the page, to see what was heard.
    const asked = round.asking;
    if (round.answered !== null && asked !== null) {
      this.host.runtime.controller.questions.showTheBarNamed(asked.measureIndex);
    }
    this.showTheQuestion();
    // Moved on from by itself only where it was right: a wrong answer waits,
    // there being the right one to see and to hear.
    if (round.answered !== null && round.answers.at(-1)?.right === true) {
      this.nextQuestionTimer = setTimeout(() => {
        if (this.naming === round) {
          this.moveOnFrom(round);
        }
      }, NEXT_QUESTION_AFTER_MS);
    }
  }

  /**
   * How many questions have been answered right one after another, beside
   * the question - nothing before the first right one - and once they are
   * over, the most there were: a round of naming's, or the questions of
   * music played back that the run found with no key wrong.
   */
  sayHowManyInARow(): void {
    const round = this.naming;
    const controller = this.host.runtime.controller;
    const found = controller.openedExercise?.playedBack === undefined ? null : controller.questions.foundInARow;
    const status = controller.session?.status;
    const run =
      round !== null
        ? { inARow: round.inARow, most: round.mostInARow, over: round.over }
        : found === null
          ? null
          : { ...found, over: status === 'completed' || status === 'aborted' };
    const said =
      run === null ? '' : run.over ? (run.most > 1 ? `best ${String(run.most)} in a row` : '') : run.inARow > 0 ? `${String(run.inARow)} in a row` : '';
    const streak = this.host.el.scoreAnswersStreak;
    streak.value = said;
    streak.hidden = said === '';
  }

  /**
   * Moves a round of naming on from the question answered - and, where that
   * was its last, keeps how the round went among the readings.
   */
  private moveOnFrom(round: NamingRound): void {
    if (round.next() && round.over) {
      this.host.runtime.controller.questions.recordTheRoundNamed(round.score);
    }
    this.showTheQuestion();
  }

  /**
   * Says on the page whether its music is played back: the modes dimmed,
   * saying why - such music is answered as it is heard or read, whatever
   * they say for music that is read - and, where it is heard, the button
   * that plays its question again.
   */
  showWhatIsPlayedBack(exercise: Exercise): void {
    const playedBack = exercise.playedBack !== undefined;
    this.host.el.scoreHearAgain.hidden = exercise.playedBack?.heard !== true && exercise.namedByEar !== true;
    sayWhetherIdle(
      this.host.el.focusModes,
      playedBack
        ? 'Modes: this page is answered on the keys as it asks, whatever they say for music that is read'
        : exercise.byName !== undefined
          ? 'Modes: this page is answered with the buttons above, not played'
          : 'Modes',
      !this.host.runtime.controller.theModesApply,
    );
    // And what they would play it with, said on Start and in the corner, only where they do.
    this.host.modesSheet.showTheModes();
  }

  /**
   * Opens the scale complex the sheet asks for, as a score is opened: on no
   * shelf, so a playback of it goes on to no other piece.
   */
  async openTheScaleComplex(): Promise<void> {
    const exercise = theScaleComplex({ fifths: Number(this.host.el.solfegeComplexKey.value), scale: this.theScaleOfTheComplexAsked() });
    await this.openTheExercise(exercise);
  }

  /** Listens to the Solfege list: what each of it asks and the rounds it opens - and to a round open on the page. */
  listenToTheList(): void {
    this.host.listen(this.host.el.solfegeComplexScale, 'change', () => {
      this.nameTheKeysOfTheScaleComplex();
    });
    this.opensFromTheSolfegeList(this.host.el.solfegeComplexOpen, async () => {
      await this.openTheScaleComplex();
      return true;
    });
    this.host.listen(this.host.el.solfegeIntervalsWhich, 'click', (event) => {
      const chip = (event.target as Element | null)?.closest<HTMLElement>('[data-semitones]');
      const semitones = Number(chip?.dataset['semitones']);
      if (chip === null || chip === undefined || !Number.isInteger(semitones)) {
        return;
      }
      if (!this.intervalsAsked.delete(semitones)) {
        this.intervalsAsked.add(semitones);
      }
      this.showTheIntervalsAsked();
      this.keepWhatTheSolfegeListAsks({ 'intervals-which': [...this.intervalsAsked].sort((one, other) => one - other).join(',') });
    });
    // Every list of it, kept as it is changed - after its own listener, so a
    // list of keys renamed for another mode is kept by the key it still is.
    this.host.listen(this.host.el.solfege, 'change', (event) => {
      const list = (event.target as Element | null)?.closest('select');
      if (list !== null && list !== undefined) {
        this.keepWhatTheSolfegeListAsks({ [theChoiceOf(list)]: list.value });
      }
    });
    this.opensFromTheSolfegeList(this.host.el.solfegeIntervalsOpen, () => this.openTheIntervals('by ear'));
    this.opensFromTheSolfegeList(this.host.el.solfegeIntervalsNameThem, () => this.openTheIntervals('by name'));
    this.opensFromTheSolfegeList(this.host.el.solfegeIntervalsHearName, () => this.openTheIntervals('named by ear'));
    this.host.listen(this.host.el.solfegeTransposeMode, 'change', () => {
      this.nameTheKeysOfTheList(this.host.el.solfegeTransposeKey, this.host.el.solfegeTransposeMode.value === 'minor' ? 'minor' : 'major');
    });
    this.opensFromTheSolfegeList(this.host.el.solfegeTransposeOpen, async () => {
      const asked = {
        fifths: Number(this.host.el.solfegeTransposeKey.value),
        minor: this.host.el.solfegeTransposeMode.value === 'minor',
        by: TRANSPOSITION_NAMES.find((name) => name === this.host.el.solfegeTransposeBy.value) ?? 'upASecond',
      };
      await this.openTheRound(() => theTransposition({ ...asked, seed: aFreshSeed() }));
      return true;
    });
    this.host.listen(this.host.el.solfegeProgressionsMode, 'change', () => {
      this.showTheProgressionsAsked();
    });
    this.opensFromTheSolfegeList(this.host.el.solfegeProgressionsOpen, async () => {
      await this.openTheExercise(
        theProgression({
          progression: PROGRESSION_NAMES.find((name) => name === this.host.el.solfegeProgressionsWhich.value) ?? 'cadence',
          fifths: Number(this.host.el.solfegeProgressionsKey.value),
          minor: this.host.el.solfegeProgressionsMode.value === 'minor',
          throughEveryKey: this.host.el.solfegeProgressionsWhere.value === 'every',
        }),
      );
      return true;
    });
    this.host.listen(this.host.el.solfegeFunctionsMode, 'change', () => {
      this.nameTheKeysOfTheList(this.host.el.solfegeFunctionsKey, this.host.el.solfegeFunctionsMode.value === 'minor' ? 'minor' : 'major');
    });
    for (const [button, round] of [
      [this.host.el.solfegeRhythmOpen, theRhythmicDictation],
      [this.host.el.solfegeRhythmRead, theRhythmsRead],
    ] as const) {
      this.opensFromTheSolfegeList(button, async () => {
        const level = RHYTHM_LEVELS.find((each) => each === this.host.el.solfegeRhythmLevel.value) ?? 'simple';
        await this.openTheRound(() => round({ level, seed: aFreshSeed() }));
        return true;
      });
    }
    this.host.listen(this.host.el.solfegeCadencesMode, 'change', () => {
      this.nameTheKeysOfTheList(this.host.el.solfegeCadencesKey, this.host.el.solfegeCadencesMode.value === 'minor' ? 'minor' : 'major');
    });
    for (const [button, heard] of [
      [this.host.el.solfegeCadencesOpen, false],
      [this.host.el.solfegeCadencesByEar, true],
    ] as const) {
      this.opensFromTheSolfegeList(button, async () => {
        const asked = { fifths: Number(this.host.el.solfegeCadencesKey.value), minor: this.host.el.solfegeCadencesMode.value === 'minor', heard };
        await this.openTheRound(() => theCadencesNamed({ ...asked, seed: aFreshSeed() }));
        return true;
      });
    }
    for (const [button, heard] of [
      [this.host.el.solfegeFunctionsOpen, false],
      [this.host.el.solfegeFunctionsByEar, true],
    ] as const) {
      this.opensFromTheSolfegeList(button, async () => {
        const asked = { fifths: Number(this.host.el.solfegeFunctionsKey.value), minor: this.host.el.solfegeFunctionsMode.value === 'minor', heard };
        await this.openTheRound(() => theFunctionsNamed({ ...asked, seed: aFreshSeed() }));
        return true;
      });
    }
    this.opensFromTheSolfegeList(this.host.el.solfegeKeysOpen, async () => {
      const as = KEYS_ASKED.find((each) => each === this.host.el.solfegeKeysAs.value) ?? 'major';
      await this.openTheRound(() => theKeysNamed({ as, seed: aFreshSeed() }));
      return true;
    });
    for (const [button, heard] of [
      [this.host.el.solfegeChordsOpen, false],
      [this.host.el.solfegeChordsByEar, true],
    ] as const) {
      this.opensFromTheSolfegeList(button, async () => {
        const asks = CHORDS_ASKS.find((each) => each === this.host.el.solfegeChordsAsks.value) ?? 'quality';
        await this.openTheRound(() => theChordsNamed({ asks, heard, seed: aFreshSeed() }));
        return true;
      });
    }
    this.host.listen(this.host.el.solfegeDictationMode, 'change', () => {
      this.showTheDictationAsked();
    });
    this.opensFromTheSolfegeList(this.host.el.solfegeDictationOpen, async () => {
      await this.openTheMelodicDictation(theMelodicDictation);
      return true;
    });
    this.opensFromTheSolfegeList(this.host.el.solfegeDictationName, async () => {
      await this.openTheMelodicDictation(theMelodicDictationNamed);
      return true;
    });
    this.listenToTheRound();
  }

  /** Listens to a round on the page: an answer pressed or tapped, and its question heard again. */
  private listenToTheRound(): void {
    this.host.listen(this.host.el.scoreAnswers, 'click', (event) => {
      // The question heard again, which has a listener of its own: nothing moved on from.
      const hearing = (event.target as Element | null)?.closest('#score-hear-again');
      if (hearing !== null && hearing !== undefined) {
        return;
      }
      // An answer heard as it would sound: heard, and nothing moved on from.
      const heard = (event.target as Element | null)?.closest<HTMLElement>('[data-hear]');
      const asked = this.naming?.asking;
      if (heard !== null && heard !== undefined && asked !== null && asked !== undefined) {
        this.host.runtime.controller.questions.hearTheAnswerAs(asked.measureIndex, Number(heard.dataset['part']), heard.dataset['hear'] ?? '');
        return;
      }
      const again = (event.target as Element | null)?.closest('[data-another-round]');
      if (again !== null && again !== undefined) {
        void this.openAnotherRound();
        return;
      }
      this.answerTheQuestion(event);
    });
    // A key down as the finger goes down, which is when a tap is heard - a
    // click is said as it comes up, a tap's length late - and up with it.
    this.host.listen(this.host.el.scoreAnswersTap, 'pointerdown', (event) => {
      event.preventDefault();
      this.host.runtime.screenKeys.press(TAPPED_ON);
    });
    for (const up of ['pointerup', 'pointercancel', 'pointerleave'] as const) {
      this.host.listen(this.host.el.scoreAnswersTap, up, () => {
        this.host.runtime.screenKeys.release(TAPPED_ON);
      });
    }
    this.host.listen(this.host.el.scoreHearAgain, 'click', () => {
      const named = this.naming?.asking ?? null;
      if (named !== null && this.host.runtime.controller.openedExercise?.namedByEar === true) {
        this.host.runtime.controller.questions.hearTheBarNamed(named.measureIndex);
        return;
      }
      this.host.runtime.controller.questions.hearAgain();
    });
  }
}
