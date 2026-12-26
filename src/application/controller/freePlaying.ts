import { TimeSignature } from '../../domain/model/TimeSignature.js';
import type { Unsubscribe, TypedEventEmitter } from '../../shared/EventEmitter.js';
import {
  FEWEST_BEATS_LAID_OUT,
  MOST_BEATS_LAID_OUT,
  type BeatSound,
  type MetronomeConfig,
} from '../ports/IMetronome.js';
import { Duration } from '../../domain/model/Duration.js';
import type { KeyDown, PedalDown } from '../ExercisePlayer.js';
import type { RuledMoment } from '../rhythmRuler.js';
import { playsFreely } from '../modes/FreePlayFrame.js';
import { tapsWith, tempoOfTaps } from '../tapTempo.js';
import { FreePlayed } from '../freePlay.js';
import { nameTheChord } from '../../domain/harmony/chordName.js';
import { MIN_TEMPO_BPM, MAX_TEMPO_BPM } from '../pace.js';
import type { PracticeController, PracticeControllerDependencies } from '../PracticeController.js';
import type { ControllerEventMap } from '../controllerEvents.js';

/** What a beat of the click in free play becomes when it is tapped. */
const NEXT_BEAT_SOUND: Readonly<Record<BeatSound, BeatSound>> = {
  accent: 'beat',
  beat: 'silent',
  silent: 'accent',
};

/**
 * What free play asks of the controller: whether it is the frame, how the click
 * is set, and the piece on the stand, whose key spells the chords and whose
 * beat the click can take.
 */
export type TheControllerOfFreePlay = Pick<
  PracticeController,
  | 'currentExercise'
  | 'playedUnder'
  | 'settings'
  | 'tempoBpm'
  | 'updateSettings'
>;

/**
 * Playing with nothing asked: what the keys and the pedal are doing, the chord
 * they make, and a click with nothing to follow.
 *
 * Heard only while free play is the frame. Leaving it lets go of the keys, of
 * what was played and of the click together.
 */
export class FreePlaying {
  private readonly host: TheControllerOfFreePlay;
  private readonly deps: Pick<PracticeControllerDependencies, 'clock' | 'metronome' | 'midi'>;
  private readonly emitter: TypedEventEmitter<ControllerEventMap>;
  /** What has been played in free play, while it is the frame; see {@link watch}. */
  private readonly played = new FreePlayed();
  /** See {@link isClicking}. */
  private clicking = false;
  /** The taps of a tempo for the click in free play still counting; see `tapTheTempo`. */
  private taps: readonly number[] = [];
  /**
   * The beats of the click in free play heard lately, on the clock, the
   * first of each bar a downbeat; see `clicksBetween`.
   */
  private beats: RuledMoment[] = [];
  /** Listening to the click in free play, to say each beat as it is heard. */
  private clickWatch: Unsubscribe | null = null;
  private keyWatch: Unsubscribe | null = null;

  constructor(
    host: TheControllerOfFreePlay,
    deps: Pick<PracticeControllerDependencies, 'clock' | 'metronome' | 'midi'>,
    emitter: TypedEventEmitter<ControllerEventMap>,
  ) {
    this.host = host;
    this.deps = deps;
    this.emitter = emitter;
  }

  /**
   * Hears the keys while the reader plays freely, and forgets them otherwise.
   *
   * Armed and disarmed with the other watchers, because the question is the
   * same one at the same moments: what the keys are for just now. Leaving the
   * frame lets go of everything played in it, so coming back starts on an
   * empty keyboard rather than on keys held down an hour ago.
   */
  watch(): void {
    if (!this.isTheFrame) {
      // The click belongs to the frame as the keys do, and goes with them,
      // and so do the beats of it ruled across what was played.
      this.click(false);
      this.beats = [];
      this.keyWatch?.();
      this.keyWatch = null;
      if (this.played.anythingSince(Number.NEGATIVE_INFINITY)) {
        this.played.forget();
        this.emitter.emit('freePlayed', {});
      }
      return;
    }
    this.keyWatch ??= this.deps.midi.subscribe((event) => {
      if (this.played.hear(event, this.deps.clock.now())) {
        this.emitter.emit('freePlayed', {});
      }
    });
  }

  /** Whether the frame now chosen is the one where the reader plays freely. */
  get isTheFrame(): boolean {
    return playsFreely(this.host.playedUnder.modeId);
  }

  /** Whether the click is going in free play. */
  get isClicking(): boolean {
    return this.clicking;
  }

  /**
   * Starts or stops the click in free play, and nowhere else.
   *
   * A pulse with nothing to follow: beats at the reader's own tempo, the
   * first of each bar marked, until it is stopped or the frame is left.
   * Outside free play the metronome belongs to the runs and performances,
   * which set it going themselves.
   */
  click(on: boolean): void {
    const wanted = on && this.isTheFrame;
    if (wanted === this.clicking) {
      return;
    }
    this.clicking = wanted;
    if (wanted) {
      this.deps.metronome.configure(this.whatTheMetronomeIsTold());
      // On the beat being placed, a look-ahead before it is heard, and not
      // on its being heard. The metronome only finds a beat has been heard
      // when it next looks, every twenty milliseconds, and the page then
      // waits for a frame to show it: measured in Chrome, the dot lit 10 to
      // 19 ms after the click, and later where timers are coarser. Placed,
      // the moment it will be heard is known, and shown on it.
      this.clickWatch = this.deps.metronome.onTickPlaced((tick) => {
        if (tick.isPulse) {
          this.beats.push({ weight: tick.isDownbeat ? 'downbeat' : 'beat', atMs: tick.scheduledTimeMs });
          this.emitter.emit('freeClickPlaced', {
            beat: tick.beat - 1,
            beatsInBar: this.host.settings.freePlayBeats.length,
            atMs: tick.scheduledTimeMs,
          });
        }
      });
      this.deps.metronome.start();
    } else {
      this.clickWatch?.();
      this.clickWatch = null;
      this.deps.metronome.stop();
      this.emitter.emit('freeClickPlaced', {
        beat: null,
        beatsInBar: this.host.settings.freePlayBeats.length,
        atMs: this.deps.clock.now(),
      });
    }
  }

  /** The click, where it is going, taken on at what it has just been set to. */
  clickAsItIsNowSet(): void {
    if (this.clicking) {
      this.deps.metronome.configure(this.whatTheMetronomeIsTold());
    }
  }

  /** Stops hearing the keys and the click, as the controller goes. */
  letGo(): void {
    this.clickWatch?.();
    this.clickWatch = null;
    this.keyWatch?.();
    this.keyWatch = null;
  }

  /** The click in free play faster or slower, held to what a metronome can play. */
  nudgeBpm(deltaBpm: number): number {
    const from = Math.round(this.host.settings.freePlayBpm);
    this.host.updateSettings({
      freePlayBpm: Math.min(MAX_TEMPO_BPM, Math.max(MIN_TEMPO_BPM, from + deltaBpm)),
    });
    return this.host.settings.freePlayBpm;
  }

  /**
   * A tap of the beat for the click in free play, read off the clock: two or
   * more close together set its bpm to what they were tapped at, and each
   * one after moves it to what the latest few say. Returns the bpm, or
   * `null` where this tap only began a count.
   */
  tapTheTempo(): number | null {
    this.taps = tapsWith(this.taps, this.deps.clock.now());
    const bpm = tempoOfTaps(this.taps);
    if (bpm === null) {
      return null;
    }
    this.host.updateSettings({
      freePlayBpm: Math.min(MAX_TEMPO_BPM, Math.max(MIN_TEMPO_BPM, Math.round(bpm))),
    });
    return this.host.settings.freePlayBpm;
  }

  /**
   * The click in free play as the piece on the stand beats it: a beat for
   * each felt beat of its bar - three in 3/4, two in 6/8 - the first marked,
   * at the tempo a run of it is taken at, counted in those beats. Its opening
   * bar and tempo, where either changes later. `null` with nothing on the
   * stand.
   */
  clickOfThePiece(): { readonly beats: readonly BeatSound[]; readonly bpm: number } | null {
    const exercise = this.host.currentExercise;
    if (exercise === null) {
      return null;
    }
    const metre = exercise.timeSignature;
    const count = Math.min(MOST_BEATS_LAID_OUT, Math.round(metre.pulsesPerMeasure));
    const bpm = (this.host.tempoBpm * Duration.QUARTER.ticks) / metre.ticksPerPulse;
    return {
      beats: Array.from({ length: count }, (_, at): BeatSound => (at === 0 ? 'accent' : 'beat')),
      bpm: Math.min(MAX_TEMPO_BPM, Math.max(MIN_TEMPO_BPM, Math.round(bpm))),
    };
  }

  /** Lays the click in free play out as the piece on the stand beats it: see `clickOfThePiece`. */
  takeTheClickFromThePiece(): void {
    const click = this.clickOfThePiece();
    if (click !== null) {
      this.host.updateSettings({ freePlayBeats: click.beats, freePlayBpm: click.bpm });
    }
  }

  /** A beat more in the bar of the click in free play, plain, or one fewer from its end. */
  changeTheBeats(delta: 1 | -1): readonly BeatSound[] {
    const beats = this.host.settings.freePlayBeats;
    const wanted = Math.min(MOST_BEATS_LAID_OUT, Math.max(FEWEST_BEATS_LAID_OUT, beats.length + delta));
    this.host.updateSettings({
      freePlayBeats: wanted > beats.length ? [...beats, 'beat'] : beats.slice(0, wanted),
    });
    return this.host.settings.freePlayBeats;
  }

  /** Marks a beat of the click in free play, leaves it plain, or leaves it out, in turn. */
  turnTheBeat(index: number): readonly BeatSound[] {
    const beats = this.host.settings.freePlayBeats;
    const sound = beats[index];
    if (sound !== undefined) {
      this.host.updateSettings({
        freePlayBeats: beats.map((each, at) => (at === index ? NEXT_BEAT_SOUND[sound] : each)),
      });
    }
    return this.host.settings.freePlayBeats;
  }

  /** What the metronome is told in free play: the beat, in the bar the reader laid out. */
  private whatTheMetronomeIsTold(): MetronomeConfig {
    const beats = this.host.settings.freePlayBeats;
    return {
      bpm: this.host.settings.freePlayBpm,
      tempos: [],
      // Every beat a crotchet, so a bar of six is six beats and not two.
      timeSignature: new TimeSignature(beats.length, 4),
      bars: [],
      beatsOfTheBar: beats,
      subdivisionsPerPulse: 1,
      click: 'pulse',
      dropout: null,
      endsAtTicks: null,
      muted: false,
    };
  }

  /** The keys down in free play now, none outside it. */
  get keysDown(): readonly number[] {
    return this.played.keysDown;
  }

  /** Whether the pedal is down in free play now. */
  get pedalDown(): boolean {
    return this.played.pedalDown;
  }

  /**
   * The chord the keys held in free play make, or `null` where they make none
   * with a name. Spelled as the page's key signature spells its black keys,
   * the one it opens in; with nothing on the page, as chord charts do.
   */
  get chord(): string | null {
    return nameTheChord(this.played.keysDown, this.host.currentExercise?.key.fifths ?? null);
  }

  /**
   * The presses in free play down at some time between two moments on the
   * clock, a key still down lasting until now. What ended before the first
   * moment is let go of: whatever draws it has moved on past it.
   */
  pressesBetween(fromMs: number, untilMs: number): readonly KeyDown[] {
    this.played.forgetBefore(fromMs);
    return this.played.pressesBetween(fromMs, untilMs, this.deps.clock.now());
  }

  /** The pedal in free play between two moments on the clock, as the presses are. */
  pedalBetween(fromMs: number, untilMs: number): readonly PedalDown[] {
    return this.played.pedalBetween(fromMs, untilMs, this.deps.clock.now());
  }

  /** Whether anything played in free play is down now, or came up at or after a moment. */
  anythingSince(ms: number): boolean {
    return this.played.anythingSince(ms);
  }

  /**
   * The beats of the click in free play heard between two moments on the
   * clock, to be ruled across what was played as they were. What was heard
   * before the first moment is let go of, as the presses are: whatever draws
   * it has moved on past it.
   */
  clicksBetween(fromMs: number, untilMs: number): readonly RuledMoment[] {
    this.beats = this.beats.filter((beat) => beat.atMs >= fromMs);
    return this.beats.filter((beat) => beat.atMs <= untilMs);
  }

  /** Whether the click in free play is going, or a beat of it was heard at or after a moment. */
  clickHeardSince(ms: number): boolean {
    return this.clicking || this.beats.some((beat) => beat.atMs >= ms);
  }
}
