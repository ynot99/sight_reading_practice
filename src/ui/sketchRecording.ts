import type { BeatWeight } from '../application/ports/IMetronome.js';
import type { WhyNothingIsHeard } from '../application/ports/IMicrophone.js';
import { rollAsEvents, rollBeganAtMs, takeWithThePlayingRecorded, theNotesRecorded } from '../application/session/RunRoll.js';
import { VoiceRecorded } from '../application/singing/VoiceRecorded.js';
import { theBeatOfTheClickAt, theClickOfTheTake, type MidiFileEvent } from '../domain/midi/MidiFile.js';
import { midiToLabel } from '../domain/model/Pitch.js';
import { VOICE_FRAME_MS } from '../domain/singing/VoiceFollower.js';
import { asItWas } from './sketchEditing.js';
import type { NoteShownAhead } from './rollPainter.js';
import type { VoiceShown } from './voicePainter.js';
import { MILLISECONDS_A_MINUTE, ROLL_CLICK_LEAD_MS, RUN_ROLL_ID, SLICE_EDGE_MS, TAKE_TICK_MS } from './rollTiming.js';
import type { AppView } from './AppView.js';

/** How far a sketch's beat is carried on past its end to be clicked under a recording: a quarter of an hour of common time at 120. */
const RECORDED_BARS_PAST_THE_END = 500;

/** How early a key may be struck, or a note sung, and still be the first beat's: as a downbeat often is. */
const EARLY_BY_AT_MOST_MS = 150;

/** How long what the microphone came to is said over the drawing, where nothing was heard. */
const SAID_FOR_MS = 6_000;

/** How much of a voice says where it is now, in moments of it: enough that a slip of the voice does not scroll the drawing after it. */
const WHERE_A_VOICE_IS = 10;

/** What is said where a microphone hears nothing, and what to do about it. */
const WHY_NOTHING_IS_HEARD: Readonly<Record<WhyNothingIsHeard, string>> = {
  'not allowed': 'The microphone is not allowed here: let this page use it in the browser',
  'none there': 'No microphone was found',
  'would not begin': 'The microphone would not begin',
};

/** A voice recorded in place of an instrument, and how to let go of the microphone that hears it. */
interface Singing {
  readonly voice: VoiceRecorded;
  readonly stop: () => void;
}

/** The voice of a recording under way, and the moment from which on it is listened to. */
interface VoiceUnderWay {
  readonly voice: VoiceRecorded;
  readonly fromMs: number;
}

/**
 * What recording into a sketch asks of the view: the sketch shown and how it
 * is drawn, where the cursor is, the transport, and writing in what was
 * played.
 */
export type TheViewOfTheRecording = Pick<
  AppView,
  | 'drawing'
  | 'drawingShown'
  | 'el'
  | 'musicDrawn'
  | 'rollPlayback'
  | 'runtime'
  | 'sketchShown'
>;

/**
 * Recording what is played into the sketch being edited: counted in, heard
 * over what is written and its beat, shown as it is played, and written in
 * as one change when it stops - the keys into the notes, or the drums struck
 * on the letters into the drums while they are written. A voice is recorded
 * the same way: shown as a line while it is sung, and written in as the notes
 * it comes to.
 *
 * Its own state is the recording under way and what it has come to so far;
 * the sketch, its drawing and the transport stay the view's, asked of it
 * through `TheViewOfTheRecording`.
 */
export class SketchRecording {
  private readonly host: TheViewOfTheRecording;
  /**
   * Playing being recorded into the sketch shown, while it is: which sketch,
   * the moment of it it goes in at, from the drawing's beginning, and when
   * on the clock that moment falls - after the count-in. What has been
   * played, timed from then; and the clicks of the sketch's beat to sound
   * under it, the next of them still to be handed over.
   */
  private recording: {
    readonly sketchId: string;
    readonly fromMs: number;
    readonly beginsAtMs: number;
    readonly played: MidiFileEvent[];
    /** Takes in a key struck or let go of, at a moment on the page's clock: see `recordIntoTheSketch`. */
    readonly hear: (event: MidiFileEvent) => void;
    readonly clicks: readonly { readonly atMs: number; readonly weight: BeatWeight }[];
    nextClick: number;
    readonly stopListening: () => void;
    /** `null` where an instrument is recorded. */
    readonly sung: VoiceUnderWay | null;
    /** Waiting for the next beat of the count-in, or for the end of it: see `waitForTheBeginning`. */
    begins: ReturnType<typeof setTimeout> | null;
    tick: ReturnType<typeof setInterval> | null;
  } | null = null;
  /** The notes played into a recording under way, where they go, painted as they are played: see `showWhatIsBeingRecorded`. */
  private notesShown: readonly NoteShownAhead[] = [];
  /** The voice sung into a recording under way, where it goes. */
  private voiceShown: VoiceShown | null = null;
  /** Whether the microphone has been asked for and has not answered yet. */
  private asking = false;
  /** Whether the view has gone, and nothing is to be begun any more. */
  private gone = false;
  private saidUntil: ReturnType<typeof setTimeout> | null = null;

  constructor(host: TheViewOfTheRecording) {
    this.host = host;
  }

  /** Whether a recording is under way, counting in or recording. */
  get isRecording(): boolean {
    return this.recording !== null;
  }

  /** The notes the recording under way comes to, where they go, painted as they are played. */
  get notesBeingRecorded(): readonly NoteShownAhead[] {
    return this.notesShown;
  }

  /** The voice under way as a line, painted as it is sung; `null` where none is. */
  get voiceBeingRecorded(): VoiceShown | null {
    return this.voiceShown;
  }

  /**
   * A drum struck or let go of on the letters, at a moment on the page's
   * clock. Struck only while the drums are written, and a recording begun
   * among the notes is written in before the drums are turned to: any
   * recording under way when one is struck is of the drums.
   */
  hearTheDrums(event: MidiFileEvent): void {
    this.recording?.hear(event);
  }

  /**
   * Records the instrument into the sketch being edited from where the
   * cursor is: a count-in of as many bars as the settings say, at the
   * sketch's pace and metre there, and then whatever is played, heard over
   * what is already written and the sketch's own beat. Nothing is written
   * until it stops: see `writeInWhatWasRecorded`.
   *
   * While the drums are written, what is recorded is the drums struck on
   * the letters of the computer keyboard, and the keys are not: a key is no
   * drum, and among the drums it would be a row of the kit by chance.
   */
  recordIntoTheSketch(): void {
    this.begin(null);
  }

  /**
   * Records a voice into the sketch being edited, as an instrument is, once
   * the microphone is let: asked for at the press, since the browser may
   * have to ask the singer, and the count-in is only begun when it hears.
   */
  async singIntoTheSketch(): Promise<void> {
    const sketchId = this.host.drawingShown.theOtherRollShowing?.sketch?.id;
    if (this.asking || this.recording !== null || sketchId === undefined || this.host.musicDrawn.theDrumsAreWritten()) {
      return;
    }
    this.say(null);
    this.asking = true;
    const voice = new VoiceRecorded();
    const answer = await this.host.runtime.microphone.listen((sound) => {
      voice.hear(sound);
      if (this.recording?.sung?.voice === voice) {
        this.showWhatIsBeingRecorded();
      }
    });
    this.asking = false;
    if (!answer.heard) {
      if (!this.gone) {
        this.say(WHY_NOTHING_IS_HEARD[answer.why]);
      }
      return;
    }
    // The sketch may have been shut, or an instrument begun on, or the page left, while the singer was asked.
    const goesOn = !this.gone && this.recording === null && this.host.drawingShown.theOtherRollShowing?.sketch?.id === sketchId;
    if (!goesOn || !this.begin({ voice, stop: answer.stop })) {
      answer.stop();
    }
  }

  /** Begins a recording of the instrument, or of a voice, where a sketch is being edited; and whether it did. */
  private begin(singing: Singing | null): boolean {
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    const stored = sketch === undefined ? null : this.host.runtime.sketches.find(sketch.id);
    if (showing === null || sketch === undefined || !sketch.editing || stored === null) {
      return false;
    }
    if (this.host.runtime.takePlayer.playing === RUN_ROLL_ID) {
      this.host.rollPlayback.holdTheRoll();
    }
    const origin = rollBeganAtMs(showing.roll);
    const fromMs = this.host.rollPlayback.headIsAtMs();
    const now = this.host.runtime.clock.now();
    // The beat where it goes in, which the count-in is counted at; a sketch
    // with no beat is recorded into at once.
    const beat = theBeatOfTheClickAt(stored.events, stored.beats, fromMs + origin);
    const beatMs = beat === null ? 0 : ((MILLISECONDS_A_MINUTE / beat.crotchetsPerMinute) * 4) / beat.metre.beatType;
    const countIn = beat === null ? 0 : this.host.runtime.controller.settings.countInBars * beat.metre.beatsInBar;
    const beginsAtMs = now + countIn * beatMs;
    for (let at = 0; at < countIn; at += 1) {
      this.host.runtime.metronomeClick.click(now + at * beatMs, beat !== null && at % beat.metre.beatsInBar === 0 ? 'downbeat' : 'beat');
    }
    // The sketch's beat from there on, carried past its end, to be clicked under the playing.
    const carried = theClickOfTheTake(stored.events, stored.beats, RECORDED_BARS_PAST_THE_END) ?? [];
    const clicks = carried
      .filter((each) => each.atMs >= fromMs + origin - SLICE_EDGE_MS)
      .map((each) => ({
        atMs: beginsAtMs + (each.atMs - origin - fromMs),
        weight: (each.beat === 0 ? 'downbeat' : 'beat') as BeatWeight,
      }));
    // Listened to a little before the first beat, for the note begun early for it; what is heard then is
    // written on the beat, and nothing before it: see `theNotesRecorded`. No more than half a beat, or a
    // note of the count-in would be taken for it.
    const earliest = beginsAtMs - Math.min(EARLY_BY_AT_MOST_MS, beatMs > 0 ? beatMs / 2 : EARLY_BY_AT_MOST_MS);
    const played: MidiFileEvent[] = [];
    const hear = (event: MidiFileEvent): void => {
      if (event.atMs < earliest) {
        return;
      }
      played.push({ ...event, atMs: event.atMs - beginsAtMs });
      // Seen as it is played, not a tick later.
      if (event.kind === 'noteOn' || event.kind === 'noteOff') {
        this.showWhatIsBeingRecorded();
      }
    };
    // The keys are not recorded with the drums, nor beside a voice: a key struck to find the note is not sung.
    const deaf = sketch.drums || singing !== null;
    const stopHearingTheKeys = this.host.runtime.midi.subscribe((event) => {
      if (deaf) {
        return;
      }
      const atMs = event.timestampMs;
      if (event.type === 'noteon') {
        hear({ kind: 'noteOn', atMs, midi: event.midi, velocity: event.velocity });
      } else if (event.type === 'noteoff') {
        hear({ kind: 'noteOff', atMs, midi: event.midi });
      } else if (event.type === 'pedal') {
        hear({ kind: 'sustain', atMs, value: event.value });
      }
    });
    this.recording = {
      sketchId: sketch.id,
      fromMs,
      beginsAtMs,
      played,
      hear,
      clicks,
      nextClick: 0,
      stopListening: () => {
        stopHearingTheKeys();
        singing?.stop();
      },
      sung: singing === null ? null : { voice: singing.voice, fromMs: earliest },
      begins: null,
      tick: null,
    };
    this.waitForTheBeginning(beatMs);
    this.sayWhetherItRecords();
    return true;
  }

  /**
   * Waits for the recording to begin a beat at a time, saying how many are
   * left as each is clicked: heard alone, a count-in is a riddle to whoever
   * does not remember how many beats they set. Told from the clock at every
   * beat, so a timer that goes off late puts none of the rest out.
   */
  private waitForTheBeginning(beatMs: number): void {
    const recording = this.recording;
    if (recording === null) {
      return;
    }
    const leftMs = recording.beginsAtMs - this.host.runtime.clock.now();
    const beats = beatMs > 0 ? Math.max(0, Math.round(leftMs / beatMs)) : 0;
    this.showTheCount(beats);
    recording.begins = setTimeout(
      () => {
        if (beats > 1) {
          this.waitForTheBeginning(beatMs);
          return;
        }
        recording.begins = null;
        this.showTheCount(0);
        this.goOnRecording();
      },
      leftMs - Math.max(0, beats - 1) * beatMs,
    );
  }

  /** The beats left before a recording begins, over the drawing: nothing where there are none. */
  private showTheCount(beats: number): void {
    this.host.el.rollCount.textContent = beats === 0 ? '' : String(beats);
    this.host.el.rollCount.hidden = beats === 0;
  }

  /**
   * The recording under way: what is written sounds from where the cursor
   * is now, as the cursor walks on, and the beat is handed over a little
   * ahead, as a playback's is. Started when the count-in ends, and then a
   * tick at a time.
   */
  private goOnRecording(): void {
    const recording = this.recording;
    const roll = this.host.drawingShown.theRoll();
    if (recording === null || roll === null) {
      return;
    }
    const now = this.host.runtime.clock.now();
    const atMs = recording.fromMs + Math.max(0, now - recording.beginsAtMs);
    const player = this.host.runtime.takePlayer;
    if (recording.tick === null) {
      if (roll.presses.length > 0) {
        player.setSpeed(1);
        player.play(RUN_ROLL_ID, rollAsEvents(roll), atMs);
      }
      recording.tick = setInterval(() => this.goOnRecording(), TAKE_TICK_MS);
    } else if (player.playing === RUN_ROLL_ID) {
      player.pump();
      // Past what was written, the cursor goes on by itself.
      if (player.finished) {
        player.stop();
      }
    }
    if (this.host.el.rollClick.checked) {
      for (let next = recording.clicks[recording.nextClick]; next !== undefined && next.atMs <= now + ROLL_CLICK_LEAD_MS; ) {
        this.host.runtime.metronomeClick.click(next.atMs, next.weight);
        recording.nextClick += 1;
        next = recording.clicks[recording.nextClick];
      }
    }
    this.host.rollPlayback.rollAtMs = atMs;
    this.host.rollPlayback.describeTheRoll();
    this.showWhatIsBeingRecorded();
  }

  /**
   * Paints the notes the recording under way comes to where they go, a key
   * still down as far as now, so the playing is seen as it is played - and
   * as it will be written in, by the same answer; nothing while none is
   * under way. It is written in only once the recording stops.
   */
  private showWhatIsBeingRecorded(): void {
    const recording = this.recording;
    const scene = this.host.drawing.drawnScene;
    const showing = this.host.drawingShown.theOtherRollShowing;
    const stored = recording === null ? null : this.host.sketchShown.theSketchAsDrawn(recording.sketchId);
    const now = this.host.runtime.clock.now() - (recording?.beginsAtMs ?? 0);
    this.notesShown =
      recording === null || scene === null || showing === null || stored === null
        ? []
        : theNotesRecorded(stored.events, recording.played, recording.fromMs + rollBeganAtMs(showing.roll), now).map((note) => ({
            row: scene.highest - note.midi,
            fromMs: recording.fromMs + note.afterMs,
            untilMs: recording.fromMs + note.afterMs + note.lengthMs,
          }));
    this.voiceShown =
      recording === null || recording.sung === null || scene === null || showing === null
        ? null
        : this.theVoiceSoFar(recording.sung, recording, { highest: scene.highest, beganAtMs: rollBeganAtMs(showing.roll) });
    this.host.drawing.paintTheRoll();
  }

  /**
   * The line of the voice under way, where it goes in the drawing; its note
   * now said over it, and brought onto the screen where it is out of sight -
   * a voice is where it is, whatever rows the drawing was left at.
   */
  private theVoiceSoFar(
    sung: VoiceUnderWay,
    recording: { readonly beginsAtMs: number; readonly fromMs: number },
    roll: { readonly highest: number; readonly beganAtMs: number },
  ): VoiceShown {
    const line = sung.voice.theLineFrom(recording.beginsAtMs);
    const fromMs = recording.fromMs + line.fromMs - recording.beginsAtMs;
    const last = line.pitches
      .slice(-WHERE_A_VOICE_IS)
      .filter((midi) => midi !== null)
      .sort((one, other) => one - other);
    const midi = last[last.length >> 1];
    this.host.el.rollVoice.hidden = false;
    this.host.el.rollVoiceNote.textContent = midi === undefined ? '' : midiToLabel(Math.round(midi));
    if (midi !== undefined && last.length > WHERE_A_VOICE_IS / 2) {
      const untilMs = roll.beganAtMs + fromMs + line.pitches.length * VOICE_FRAME_MS;
      this.host.sketchShown.bringIntoView([{ fromMs: untilMs - WHERE_A_VOICE_IS * VOICE_FRAME_MS, untilMs, midi: Math.round(midi) }]);
    }
    return { fromMs, rows: line.pitches.map((pitch) => (pitch === null ? null : roll.highest - pitch)) };
  }

  /** Says something of the microphone over the drawing for a while, or takes away what is said. */
  private say(what: string | null): void {
    if (this.saidUntil !== null) {
      clearTimeout(this.saidUntil);
      this.saidUntil = null;
    }
    this.host.el.rollVoice.hidden = what === null;
    this.host.el.rollVoiceNote.textContent = what ?? '';
    if (what !== null) {
      this.saidUntil = setTimeout(() => {
        this.say(null);
      }, SAID_FOR_MS);
    }
  }

  /** Lets go of what is recorded, of the microphone and of what is said of it, when the view goes. */
  letGo(): void {
    this.gone = true;
    if (this.recording !== null) {
      this.letGoOfWhatIsHeard(this.recording);
      this.recording = null;
    }
    this.say(null);
  }

  private letGoOfWhatIsHeard(recording: {
    readonly stopListening: () => void;
    readonly begins: ReturnType<typeof setTimeout> | null;
    readonly tick: ReturnType<typeof setInterval> | null;
  }): void {
    recording.stopListening();
    this.showTheCount(0);
    if (recording.begins !== null) {
      clearTimeout(recording.begins);
    }
    if (recording.tick !== null) {
      clearInterval(recording.tick);
    }
  }

  /**
   * Stops recording and writes in what was played, from where it went in,
   * over what is there: one change, put back as one, the keys of it chosen.
   * Stopped during the count-in, nothing was recorded. The cursor stays
   * where the recording stopped, and the marker where it began.
   */
  writeInWhatWasRecorded(): void {
    const recording = this.recording;
    if (recording === null) {
      return;
    }
    this.recording = null;
    this.showWhatIsBeingRecorded();
    this.say(null);
    this.letGoOfWhatIsHeard(recording);
    this.host.runtime.metronomeClick.takeBackTheClicks();
    if (this.host.runtime.takePlayer.playing === RUN_ROLL_ID) {
      this.host.runtime.takePlayer.stop();
    }
    const stoppedAtMs = this.host.runtime.clock.now() - recording.beginsAtMs;
    const showing = this.host.drawingShown.theOtherRollShowing;
    const sketch = showing?.sketch;
    const stored = this.host.sketchShown.theSketchAsDrawn(recording.sketchId);
    this.sayWhetherItRecords();
    if (stoppedAtMs < 0 || showing === null || sketch === undefined || sketch.id !== recording.sketchId || stored === null) {
      this.host.rollPlayback.describeTheRoll();
      return;
    }
    const origin = rollBeganAtMs(showing.roll);
    const { sung } = recording;
    const played =
      sung === null
        ? recording.played
        : sung.voice.asPlayedFrom(sung.fromMs).map((event) => ({ ...event, atMs: event.atMs - recording.beginsAtMs }));
    if (sung !== null && played.length === 0) {
      this.say('No voice was heard');
    }
    const { events, pasted } = takeWithThePlayingRecorded(stored.events, played, recording.fromMs + origin, stoppedAtMs);
    this.host.rollPlayback.rollPlacedAtMs = recording.fromMs;
    this.host.rollPlayback.rollAtMs = recording.fromMs + stoppedAtMs;
    if (events !== stored.events) {
      this.host.sketchShown.changeTheSketchShowing(events, [...sketch.before, asItWas(stored, sketch.chosen)], pasted);
    }
    this.host.rollPlayback.describeTheRoll();
  }

  /** The button of what is being recorded pressed while it is - counting in or under way - and both saying what a press would do. */
  sayWhetherItRecords(): void {
    const singing = this.recording !== null && this.recording.sung !== null;
    const recording = this.recording !== null && !singing;
    const bars = this.host.runtime.controller.settings.countInBars;
    const countedIn = bars > 0 ? `, after ${String(bars)} ${bars === 1 ? 'bar' : 'bars'} counted in` : '';
    const drums = this.host.musicDrawn.theDrumsAreWritten();
    this.host.el.rollSing.setAttribute('aria-pressed', String(singing));
    this.host.el.rollSing.title = singing
      ? 'Stop recording, and write in what was sung'
      : drums
        ? 'A voice is written as notes: go back to them from the drums to sing'
        : `Sing into the sketch from the cursor${countedIn}. In headphones, or the click and the sketch are heard for your voice.`;
    this.host.el.rollSing.setAttribute('aria-label', this.host.el.rollSing.title);
    if (drums) {
      this.host.el.rollSing.dataset['idle'] = 'true';
    } else {
      delete this.host.el.rollSing.dataset['idle'];
    }
    const what = drums ? 'Record the drums, struck on the letters Q to O or Z to the full stop,' : 'Record into the sketch';
    this.host.el.rollRecord.setAttribute('aria-pressed', String(recording));
    this.host.el.rollRecord.title = recording
      ? 'Stop recording, and write in what was played'
      : `${what} from the cursor${countedIn}`;
    this.host.el.rollRecord.setAttribute('aria-label', this.host.el.rollRecord.title);
  }
}
