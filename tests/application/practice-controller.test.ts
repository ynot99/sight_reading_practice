import { describe, expect, it, vi } from 'vitest';
import { theRhythmicDictation } from '../../src/domain/solfege/rhythmicDictation.js';
import { CHORDS_IN_A_ROUND, theChordsNamed } from '../../src/domain/solfege/chordsNamed.js';
import { theTransposition } from '../../src/domain/solfege/transposition.js';
import { theMelodicDictation, theMelodicDictationNamed } from '../../src/domain/solfege/melodicDictation.js';
import { theCadenceOfTheKey } from '../../src/domain/solfege/cadence.js';
import { QUESTIONS_IN_A_ROUND, theIntervalsByEar, theIntervalsNamed, theIntervalsNamedByEar } from '../../src/domain/solfege/intervalsByEar.js';
import { PracticeController, type PracticeControllerDependencies } from '../../src/application/PracticeController.js';
import type { PracticeSettings } from '../../src/application/practiceSettings.js';
import { FLOW_MODE_ID, FlowMode } from '../../src/application/modes/FlowMode.js';
import { PracticeModeRegistry } from '../../src/application/modes/PracticeModeRegistry.js';
import { BarMode, BAR_MODE_ID } from '../../src/application/modes/BarMode.js';
import { WAIT_MODE_ID, WaitMode } from '../../src/application/modes/WaitMode.js';
import { NOTE_MODE_ID, NoteMode } from '../../src/application/modes/NoteMode.js';
import { LISTEN_MODE_ID } from '../../src/application/modes/ListenFrame.js';
import { FREE_PLAY_MODE_ID } from '../../src/application/modes/FreePlayFrame.js';
import { ExercisePresetRegistry } from '../../src/domain/generation/ExercisePresetRegistry.js';
import type { ExerciseRequest, IExerciseGenerator } from '../../src/domain/generation/IExerciseGenerator.js';
import { GeneratedExerciseProvider } from '../../src/application/ports/IExerciseProvider.js';
import { BUILT_IN_PRESETS } from '../../src/domain/generation/presets.js';
import { PracticeLadder } from '../../src/application/ladder/PracticeLadder.js';
import { BUILT_IN_GRADES } from '../../src/application/ladder/grades.js';
import { BUILT_IN_LADDER } from '../../src/application/ladder/ladderSteps.js';
import { BUILT_IN_RHYTHM_PROFILES } from '../../src/domain/generation/rhythmProfiles.js';
import { RhythmProfileRegistry } from '../../src/domain/generation/RhythmProfile.js';

import { KeySignature } from '../../src/domain/model/KeySignature.js';
import { TimeSignature } from '../../src/domain/model/TimeSignature.js';
import { MusicXmlSerializer } from '../../src/domain/notation/MusicXmlSerializer.js';
import {
  AccuracyScoringStrategy,
  TimingWeightedScoringStrategy,
} from '../../src/domain/scoring/strategies.js';
import { ScoringStrategyRegistry } from '../../src/domain/scoring/ScoringStrategyRegistry.js';
import { FakeScoreRenderer } from '../../src/infrastructure/testing/FakeScoreRenderer.js';
import { ManualClock } from '../../src/infrastructure/testing/ManualClock.js';
import { ManualMetronome } from '../../src/infrastructure/testing/ManualMetronome.js';
import { MockMidiAdapter } from '../../src/infrastructure/testing/MockMidiAdapter.js';
import { RecordingPitchPlayer } from '../../src/infrastructure/testing/RecordingPitchPlayer.js';
import { rollBeganAtMs } from '../../src/application/session/RunRoll.js';
import { PracticeHistory } from '../../src/application/PracticeHistory.js';
import { DrillProgress } from '../../src/application/drill/DrillProgress.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { DomainError } from '../../src/shared/errors.js';
import {
  MIDI,
  bar,
  beamedSixteenths,
  compoundBarExercise,
  longExercise,
  offBeatAfterALongNote,
  oneHandOpensAlone,
  oneHandWalksUnderAHeldNote,
  staccatoInTheBass,
  p,
  partialVoiceExercise,
  tiedExercise,
  twoBarExercise,
} from '../support/fixtures.js';
import { UNSEEN_NOTE } from '../support/printed.js';
import { measureCount } from '../../src/domain/model/Exercise.js';
import { emptyRoll, theWaits, type RunRoll } from '../../src/application/session/RunRoll.js';
import { Duration } from '../../src/domain/model/Duration.js';
import { noteEntry, restEntry } from '../../src/domain/model/Exercise.js';
import type { Exercise } from '../../src/domain/model/Exercise.js';
import type { MetronomeTick } from '../../src/application/ports/IMetronome.js';

/** Strips the printed tempo so two renderings can be compared note for note. */
function withoutTempoMark(xml: string): string {
  return xml
    .split(/\r?\n/)
    .filter((line) => !line.includes('per-minute') && !line.includes('<sound'))
    .join(' ');
}

/**
 * @param fixedExercise Serve one known exercise instead of generating.
 *
 * Generated material is random by design, so any test that asserts *which*
 * step is which has to pin it down - otherwise a bar that happens to start
 * with a rest makes the test fail once in a while.
 */
function createController(
  fixedExercise = false,
  providerFor?: PracticeControllerDependencies['providerFor'],
  extraSettings: Partial<PracticeSettings> = {},
  history?: PracticeHistory,
  health?: PracticeControllerDependencies['health'],
  drillProgress?: DrillProgress,
): {
  controller: PracticeController;
  renderer: FakeScoreRenderer;
  midi: MockMidiAdapter;
  metronome: ManualMetronome;
  clock: ManualClock;
  instrument: RecordingPitchPlayer;
  playbackInstrument: RecordingPitchPlayer;
} {
  const clock = new ManualClock();
  const midi = new MockMidiAdapter({ clock });
  const metronome = new ManualMetronome(clock);
  const renderer = new FakeScoreRenderer();
  const instrument = new RecordingPitchPlayer();
  const playbackInstrument = new RecordingPitchPlayer();
  let pagesWritten = 0;

  const controller = new PracticeController({
    presets: new ExercisePresetRegistry().registerAll(BUILT_IN_PRESETS),
    rhythms: new RhythmProfileRegistry().registerAll(BUILT_IN_RHYTHM_PROFILES),
    modes: new PracticeModeRegistry().registerAll([
      new WaitMode(),
      new FlowMode(),
      new BarMode(),
      new NoteMode(),
    ]),
    serializer: new MusicXmlSerializer(),
    renderer,
    cursor: renderer.cursor,
    overlay: renderer,
    fade: renderer,
    stuck: renderer,
    ruler: renderer,
    zoom: renderer,
    midi,
    metronome,
    instrument,
    playbackInstrument,
    ...(history === undefined ? {} : { history }),
    ...(drillProgress === undefined ? {} : { drillProgress }),
    clock,
    scorings: new ScoringStrategyRegistry().registerAll([
      new AccuracyScoringStrategy(),
      new TimingWeightedScoringStrategy(),
    ]),
    ladder: new PracticeLadder(BUILT_IN_LADDER, BUILT_IN_GRADES),
    ...(health === undefined ? {} : { health }),
    ...(fixedExercise
      ? {
          providerFor: () => ({
            // The same notes, but each new page a page of its own, as a
            // generator's are: asked for no seed, it draws a new one.
            provide: (request: ExerciseRequest) =>
              Promise.resolve({
                ...twoBarExercise(),
                metadata: { generatorId: 'fixture', seed: request.seed ?? (pagesWritten += 1) },
              }),
          }),
        }
      : {}),
    ...(providerFor === undefined ? {} : { providerFor }),
    initialSettings: {
      countInBars: 0,
      clickOn: false,
      matchToleranceMs: Number.POSITIVE_INFINITY,
      ...extraSettings,
    },
  });

  return { controller, renderer, midi, metronome, clock, instrument, playbackInstrument };
}

/**
 * Plays a run from where it stands to the end of it.
 *
 * Wait mode moves only when the reader does, so a whole passage is played by
 * asking each step what it wants and giving it that. Bounded, because a test
 * that cannot finish is worse than one that fails.
 */
function playItThrough(controller: PracticeController, midi: MockMidiAdapter): void {
  const session = controller.start();
  if (session === null) {
    throw new Error('expected a run');
  }
  for (let guard = 0; guard < 500 && session.status === 'running'; guard += 1) {
    const step = session.currentStep;
    if (step === null) {
      break;
    }
    for (const note of step.expectedMidi) {
      midi.noteOn(note, 0);
    }
  }
}

describe('PracticeController', () => {
  it('adopts the first registered preset and mode as its defaults', () => {
    const { controller } = createController();
    const [firstPreset] = BUILT_IN_PRESETS;

    expect(controller.settings.presetId).toBe(firstPreset?.id);
    expect(controller.settings.modeId).toBe(new WaitMode().id);
    expect(controller.settings.tempoPercent).toBe(100);
    expect(controller.tempoBpm).toBe(firstPreset?.defaults.tempoBpm);
  });

  it('offers a run to listen to before it begins, and to draw after', async () => {
    // What a run does first cannot be moved any earlier than it is: on a frame
    // that runs no pulse it is a click placed at the moment of the press, a
    // moment already gone. So nothing that draws may stand in front of it, and
    // the two moments are announced separately to keep them apart.
    const { controller } = createController(true);
    await controller.loadNewExercise();
    const when: { readonly event: string; readonly status: string | undefined }[] = [];
    controller.events.on('sessionBuilt', ({ session }) => {
      when.push({ event: 'built', status: session.status });
    });
    controller.events.on('sessionCreated', ({ session }) => {
      when.push({ event: 'created', status: session.status });
    });

    controller.start();

    expect(when.map((each) => each.event)).toEqual(['built', 'created']);
    // Bound while it is still idle, so nothing it does is missed; drawn once it
    // is under way, so the drawing is behind the run rather than in front of it.
    expect(when[0]?.status).toBe('idle');
    expect(when[1]?.status).not.toBe('idle');
  });

  it('generates, serialises and renders an exercise', async () => {
    const { controller, renderer } = createController();
    const loaded = vi.fn();
    controller.events.on('exerciseLoaded', loaded);

    const exercise = await controller.loadNewExercise();

    expect(renderer.loadCount).toBe(1);
    expect(renderer.loadedXml).toContain('<score-partwise');
    expect(renderer.cursor.resetCount).toBeGreaterThan(0);
    expect(renderer.cursor.visible).toBe(true);
    expect(loaded).toHaveBeenCalledTimes(1);
    expect(controller.currentExercise).toBe(exercise);
    expect(controller.currentTimeline?.length).toBeGreaterThan(0);
  });

  it('reproduces the same music when only the tempo changes', async () => {
    const { controller, renderer } = createController();
    await controller.loadNewExercise();
    const original = renderer.loadedXml ?? '';

    controller.setTempoBpm(96);
    await controller.reloadExercise();

    expect(renderer.loadedXml).not.toBe(original);
    expect(renderer.loadedXml).toContain('<per-minute>96</per-minute>');
    // Same seed, so the notes are untouched: only the tempo mark differs.
    expect(withoutTempoMark(renderer.loadedXml ?? '')).toBe(withoutTempoMark(original));
  });

  it('produces different music on each new exercise', async () => {
    const { controller, renderer } = createController();
    await controller.loadNewExercise();
    const first = renderer.loadedXml;

    await controller.loadNewExercise();

    expect(renderer.loadedXml).not.toBe(first);
    expect(renderer.loadCount).toBe(2);
  });

  it('adopts a preset’s defaults when the level changes', () => {
    const { controller } = createController();
    const target = BUILT_IN_PRESETS[3];
    if (target === undefined) {
      throw new Error('expected several presets');
    }

    const settings = controller.updateSettings({ presetId: target.id });

    expect(settings.key.equals(target.defaults.key)).toBe(true);
    // The percentage is the reader's and stays theirs; what it is a
    // percentage *of* is the new preset's.
    expect(controller.tempoBpm).toBe(target.defaults.tempoBpm);
    expect(settings.measures).toBe(target.defaults.measures);
  });

  it('lets an explicit override win over the preset defaults', () => {
    const { controller } = createController();
    const target = BUILT_IN_PRESETS[3];
    if (target === undefined) {
      throw new Error('expected several presets');
    }

    const settings = controller.updateSettings({
      presetId: target.id,
      key: KeySignature.major(-2),
      measures: 7,
    });

    expect(settings.key.fifths).toBe(-2);
    expect(settings.measures).toBe(7);
  });

  it('grades a run as its frame grades: in time under a pulse, on the notes where it waits', async () => {
    // One answer, with no choice beside it: what a reading scored is what
    // moves the ladder, and it means the same thing whoever is reading.
    const timedIn = async (modeId: string): Promise<boolean> => {
      const rig = createController(true, undefined, { modeId, countInBars: 0 });
      await rig.controller.loadNewExercise();
      const session = rig.controller.start();
      let timed: boolean | null = null;
      session?.events.on('finished', ({ score }) => {
        timed = 'meanAbsoluteDeviationMs' in score.details;
      });
      // Into the music, which under a pulse is a subdivision after the start,
      // and the first beat played, so there is a reading to grade.
      rig.metronome.advanceSubdivisions(1);
      for (const note of session?.currentStep?.expectedMidi ?? []) {
        rig.midi.noteOn(note, rig.clock.now());
      }
      session?.abort();
      return timed ?? false;
    };

    expect(await timedIn(FLOW_MODE_ID)).toBe(true);
    expect(await timedIn(new WaitMode().id)).toBe(false);
  });

  it('adopts a preset’s rhythm profile with its other defaults', () => {
    const { controller } = createController();
    // A different preset from the one the controller opened on, or the
    // adopt-the-defaults branch never runs.
    const target = BUILT_IN_PRESETS[2];
    if (target === undefined || target.id === controller.settings.presetId) {
      throw new Error('expected several presets');
    }

    controller.updateSettings({ rhythmProfileId: 'sixteenths' });
    const settings = controller.updateSettings({ presetId: target.id });

    expect(settings.rhythmProfileId).toBe(target.defaults.rhythmProfileId);
  });

  it('keeps an explicitly chosen rhythm when the level changes with it', () => {
    const { controller } = createController();
    const target = BUILT_IN_PRESETS[3];
    if (target === undefined) {
      throw new Error('expected several presets');
    }

    const settings = controller.updateSettings({
      presetId: target.id,
      rhythmProfileId: 'sixteenths',
    });

    expect(settings.rhythmProfileId).toBe('sixteenths');
  });

  it('defaults a missing rhythm to the restored level, not to level one', () => {
    const target = BUILT_IN_PRESETS[5];
    if (target === undefined) {
      throw new Error('expected several presets');
    }
    // What settings stored before the rhythm axis existed look like: a preset
    // id and nothing to say which rhythm goes with it.
    const { controller } = createController(false, undefined, { presetId: target.id });

    expect(controller.settings.presetId).toBe(target.id);
    expect(controller.settings.rhythmProfileId).toBe(target.defaults.rhythmProfileId);
    expect(controller.tempoBpm).toBe(target.defaults.tempoBpm);
  });

  it('hands the chosen rhythm profile to the generator', async () => {
    const requests: ExerciseRequest[] = [];
    const { controller } = createController(false, (generator) => ({
      provide: (request) => {
        requests.push(request);
        return Promise.resolve(generator.generate(request));
      },
    }));

    controller.updateSettings({ rhythmProfileId: 'sixteenths' });
    await controller.loadNewExercise();

    expect(requests.at(-1)?.rhythm.id).toBe('sixteenths');
  });

  it('refuses a rhythm profile nobody registered', () => {
    const { controller } = createController();
    controller.updateSettings({ rhythmProfileId: 'no-such-profile' });

    return expect(controller.loadNewExercise()).rejects.toThrow(DomainError);
  });

  it('practises a score that came from outside', async () => {
    const { controller, renderer } = createController();
    const opened = tiedExercise({ title: 'Something Borrowed' });

    const loaded = await controller.openScore(opened);

    expect(loaded.title).toBe('Something Borrowed');
    expect(controller.openedExercise).toBe(opened);
    // The file's own tempo is what 100% means, so at 100% it is read as
    // written and the slider shows the truth about it.
    expect(controller.tempoBpm).toBe(opened.tempoBpm);
    expect(loaded.tempoBpm).toBe(opened.tempoBpm);
    expect(renderer.loadedXml).toContain('Something Borrowed');
    // The timeline is derived from it like any other exercise, which is the
    // whole reason an import has to become one.
    expect(controller.currentTimeline?.length).toBe(4);
  });

  it('lets the reader slow an opened score down', async () => {
    const { controller, renderer } = createController();
    await controller.openScore(tiedExercise({ tempoBpm: 120 }));
    expect(controller.tempoBpm).toBe(120);

    controller.setTempoBpm(60);
    await controller.reloadExercise();

    // Same notes, read at half the speed the file asked for.
    expect(controller.currentExercise?.tempoBpm).toBe(60);
    expect(controller.openedExercise?.tempoBpm).toBe(120);
    // And the page still says what the writer wrote. A printed score states
    // the tempo it was written at and says nothing about how fast anyone is
    // playing it today; what the run is actually taken at is the transport's
    // to say, and it says it.
    expect(renderer.loadedXml).toContain('<per-minute>120</per-minute>');
  });

  it('beats a written tempo change at the reader’s share of it too', async () => {
    // The whole way through, not only in the settings: a Più mosso left at
    // its own beats would be the piece speeding up to somewhere they never
    // asked for, and the metronome is what they would hear it in.
    const { controller, metronome } = createController();
    await controller.openScore({
      ...twoBarExercise({ tempoBpm: 100 }),
      tempoChanges: [{ measureIndex: 1, offsetTicks: 0, tempoBpm: 200 }],
    });
    controller.nudgeTempoPercent(-50);
    await controller.reloadExercise();
    controller.start();

    expect(metronome.currentConfig.bpm).toBe(50);
    expect(metronome.currentConfig.tempos).toEqual([
      { startTicks: 0, bpm: 50 },
      { startTicks: Duration.WHOLE.ticks, bpm: 100 },
    ]);
  });

  it('does not engrave the page again for a change of speed', async () => {
    // Engraving is two and a half seconds on a long score against thirty
    // milliseconds to write the file. Redrawing for a tempo nudge spent
    // nearly all of it on notes nobody had touched, and swallowed the next
    // press while it did.
    const { controller, renderer } = createController();
    await controller.openScore(tiedExercise({ tempoBpm: 120 }));
    const drawn = renderer.loadCount;

    controller.setTempoBpm(60);
    await controller.reloadExercise();
    controller.setTempoBpm(90);
    await controller.reloadExercise();

    expect(renderer.loadCount).toBe(drawn);
    // The run does follow, which is the half that has to keep working.
    expect(controller.currentExercise?.tempoBpm).toBe(90);
  });

  it('leaves the marker where the reader put it for a change of speed', async () => {
    // Reported from the page: nudging the percentage while reading page five
    // put the marker on the first bar of *that* page. It had been sent back
    // to the top of the piece, and the engraver draws one marker for the
    // whole score in the coordinates of its own page - so bar one of page one
    // is drawn at the top of whichever page is up. The music did not change,
    // so nothing the reader knows about the page changed either.
    const { controller, renderer } = createController();
    await controller.openScore(longExercise({ bars: 8 }));
    const at = controller.beginAtBar(5);
    expect(at).toBeGreaterThan(0);
    const puttingBack = renderer.cursor.resetCount;

    controller.nudgeTempoPercent(-20);
    await controller.reloadExercise();

    expect(renderer.cursor.position).toBe(at);
    expect(controller.beginsAt).toBe(at);
    expect(renderer.cursor.resetCount).toBe(puttingBack);
  });

  it('does put the marker back when the music itself changes', async () => {
    // The other half of the same rule: a place in the piece just closed means
    // nothing in the one being opened.
    const { controller, renderer } = createController();
    await controller.openScore(longExercise({ bars: 8 }));
    controller.beginAtBar(5);

    await controller.openScore(tiedExercise());

    expect(renderer.cursor.position).toBe(0);
    expect(controller.beginsAt).toBe(0);
  });

  it('keeps the opened score until something says otherwise', async () => {
    const { controller } = createController();
    await controller.openScore(tiedExercise());

    await controller.reloadExercise();
    expect(controller.openedExercise).not.toBeNull();

    // Asking for a new exercise is asking the generator for one.
    await controller.loadNewExercise();
    expect(controller.openedExercise).toBeNull();
  });

  it('goes back to generating when the material settings change', async () => {
    const { controller } = createController();
    await controller.openScore(tiedExercise());

    const target = BUILT_IN_PRESETS[2];
    if (target === undefined) {
      throw new Error('expected several presets');
    }
    controller.updateSettings({ presetId: target.id });

    expect(controller.openedExercise).toBeNull();
  });

  it('does not carry a slow piece’s beats onto generated material', async () => {
    // 100% means the tempo the material declares, and a file declares its
    // own. The bpm used to be carried straight across, so 80% of a slow piece
    // came back as some number well past full speed on the next one. Now the
    // piece is left behind and the speed it was being read at goes with it.
    const { controller } = createController();
    await controller.openScore({ ...twoBarExercise(), tempoBpm: 40 });
    controller.nudgeTempoPercent(-20);
    expect(controller.tempoPercent).toBe(80);

    await controller.loadNewExercise();

    expect(controller.tempoPercent).toBe(100);
    expect(controller.tempoBpm).toBe(controller.baseTempoBpm);
    expect(controller.tempoBpm).not.toBe(32);
  });

  it('takes a written tempo change at the same share as the rest', async () => {
    // The reader set one number and meant one thing by it: the whole piece at
    // this share of its written speed. A Più mosso left at its own beats would
    // be the piece speeding up to somewhere they never asked for.
    const { controller } = createController();
    await controller.openScore({
      ...twoBarExercise({ tempoBpm: 100 }),
      tempoChanges: [{ measureIndex: 1, offsetTicks: 0, tempoBpm: 200 }],
    });
    controller.nudgeTempoPercent(-50);
    await controller.reloadExercise();

    expect(controller.tempoPercent).toBe(50);
    expect(controller.tempoBpm).toBe(50);
    expect(controller.currentExercise?.tempoChanges).toEqual([
      { measureIndex: 1, offsetTicks: 0, tempoBpm: 100 },
    ]);
  });

  it('draws a note taken early as right, and as displaced', async () => {
    // The whole chain, which is where it was broken: an early press has to
    // reach the page as *correct* before the paler green it is drawn in can
    // mean anything. Called a wrong note it went to the page in red, and the
    // reader was told they had played something they had not.
    const { controller, renderer, midi, metronome, clock } = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      countInBars: 0,
      matchToleranceMs: 250,
    });
    await controller.loadNewExercise();
    controller.start();
    // The music starts here; the first beat is open and the second is not.
    metronome.advanceSubdivisions(1);
    const secondBeat = controller.currentTimeline?.at(1)?.expectedMidi ?? [];
    expect(secondBeat.length).toBeGreaterThan(0);

    // Its note, taken three tenths of a second before it is due - nearer to
    // its own beat than to the one still open.
    clock.set(clock.now() + 700);
    for (const midiNote of secondBeat) {
      midi.noteOn(midiNote, clock.now());
    }
    metronome.advanceSubdivisions(1);

    const early = renderer.played.at(-1);
    expect(early?.midi).toBe(secondBeat[0]);
    expect(early?.correct).toBe(true);
    // Displaced is what makes it paler: the offset is the only thing the
    // drawing reads, so the colour and the position can never disagree.
    expect(early?.offset).toBeLessThan(0);
  });

  it('puts a drilled passage back onto the whole piece', async () => {
    // Reported bars are counted from whatever was being practised. Drilling a
    // second time inside a passage must not walk backwards through the score.
    const { controller } = createController(true);
    // The range is narrowed *after* the page is loaded: asking for new
    // material is what clears one, so setting it first would be undone.
    await controller.loadNewExercise();
    controller.updateSettings({ rangeFromBar: 20, rangeToBar: 27 });
    await controller.reloadExercise();
    const session = controller.start();
    if (session === null) {
      throw new Error('expected a session');
    }
    session.abort();

    const passage = controller.drillWorstPassage(2);
    if (passage === null) {
      // A clean run leaves nothing to drill, which is its own answer.
      expect(controller.settings.rangeFromBar).toBe(20);
      return;
    }
    expect(passage.fromBar).toBeGreaterThanOrEqual(20);
    expect(controller.settings.rangeFromBar).toBe(passage.fromBar);
  });

  it('forgets the practised bars when new material is asked for', async () => {
    const { controller } = createController();
    await controller.loadNewExercise();
    controller.updateSettings({ rangeFromBar: 12, rangeToBar: 16 });

    await controller.loadNewExercise();

    // Bars 12-16 of the piece just closed mean nothing in the one opening,
    // and applying them silently hands back a passage of something the reader
    // never asked to narrow.
    expect(controller.settings.rangeFromBar).toBeNull();
    expect(controller.settings.rangeToBar).toBeNull();
  });

  it('keeps them when the same material is drawn again', async () => {
    const { controller } = createController();
    await controller.loadNewExercise();
    controller.updateSettings({ rangeFromBar: 3, rangeToBar: 4 });

    await controller.reloadExercise();

    // Re-engraving what is already there is not asking for a new piece; the
    // drill and the range boxes both depend on the passage surviving it.
    expect(controller.settings.rangeFromBar).toBe(3);
    expect(controller.settings.rangeToBar).toBe(4);
  });

  it('forgets them when another piece is opened', async () => {
    const { controller } = createController();
    await controller.openScore(longExercise({ bars: 8, title: 'Eight Bars' }));
    controller.choosePassage(3, 5);

    await controller.openScore(longExercise({ bars: 8, title: 'Something Else' }));

    // The markers were dragged around bars of the piece just closed. Left
    // where they were, they would narrow music the reader has not even read
    // yet - and on a shorter piece they would point past the last bar.
    expect(controller.settings.rangeFromBar).toBeNull();
    expect(controller.settings.rangeToBar).toBeNull();
  });

  it('keeps them when the same piece is opened again', async () => {
    const { controller } = createController();
    await controller.openScore(longExercise({ bars: 8, title: 'Eight Bars' }));
    controller.choosePassage(3, 5);

    // A second read of the same file - what the library hands back, and what
    // an edit in MuseScore comes back as. The bars still mean what they said.
    await controller.openScore(longExercise({ bars: 8, title: 'Eight Bars' }));

    expect(controller.settings.rangeFromBar).toBe(3);
    expect(controller.settings.rangeToBar).toBe(5);
  });

  it('forgets them when a score replaces generated material', async () => {
    const { controller } = createController();
    await controller.loadNewExercise();
    controller.updateSettings({ rangeFromBar: 2, rangeToBar: 3 });

    await controller.openScore(longExercise({ bars: 8, title: 'Eight Bars' }));

    expect(controller.settings.rangeFromBar).toBeNull();
    expect(controller.settings.rangeToBar).toBeNull();
  });

  it('says so once, rather than on every fresh page', async () => {
    const { controller } = createController();
    const changed = vi.fn();
    await controller.loadNewExercise();
    controller.events.on('settingsChanged', changed);

    await controller.loadNewExercise();

    // Nothing was narrowed, so nothing was cleared: an event here would save
    // the same settings and redraw the panel for no reason.
    expect(changed).not.toHaveBeenCalled();
  });

  it('names the passage the way a reader would', async () => {
    const { controller } = createController();
    // Generated material has no lasting identity, so the level stands in: the
    // question is whether *this level* is getting easier.
    expect(controller.practiceKey()).toContain('level:');

    await controller.openScore(tiedExercise({ title: 'Something Borrowed' }));
    expect(controller.practiceKey()).toContain('score:Something Borrowed');

    controller.updateSettings({ rangeFromBar: 2, rangeToBar: 4 });
    expect(controller.practiceKey()).toContain('bars:2-4');
  });

  it('carries a renamed piece through the history, and only that piece', async () => {
    // Renaming a score is not starting it again. The keys are built here -
    // the title, and then the passage's bars - so what belongs to a piece is
    // decided here too: titles have spaces in them, and "Old" is the
    // beginning of "Old Man" on any reading a store could invent by itself.
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller } = createController(true, undefined, {}, history);
    history.record('score:Old', { atMs: 1, overall: 0.8, grade: 'B', completed: true });
    history.record('score:Old bars:5-8', { atMs: 2, overall: 0.6, grade: 'C', completed: true });
    history.record('score:Old Man bars:1-4', { atMs: 3, overall: 0.4, grade: 'D', completed: true });

    controller.followTheRename('Old', 'New');

    expect(history.summary('score:New')?.last).toBeCloseTo(0.8);
    expect(history.summary('score:New bars:5-8')?.last).toBeCloseTo(0.6);
    expect(history.summary('score:Old')).toBeNull();
    expect(history.summary('score:Old Man bars:1-4')?.last).toBeCloseTo(0.4);
  });

  it('remembers how a reading went, and compares it with the last', async () => {
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller, midi, clock } = createController(true, undefined, {}, history);
    await controller.loadNewExercise();
    expect(controller.passageHistory()).toBeNull();

    for (let run = 0; run < 2; run += 1) {
      const session = controller.start();
      midi.noteOn(MIDI.C4, clock.now());
      session?.abort();
    }

    const summary = controller.passageHistory();
    expect(summary?.attempts).toBe(2);
    expect(summary?.previous).not.toBeNull();
  });

  it('records what kind of run a reading was, and a picture of it', async () => {
    // Written down as the run ends, because by the time a reader opens the
    // list the squares that are on are whatever is on now - and the picture
    // is read against this run's own timeline.
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller, midi, clock } = createController(
      true,
      undefined,
      { modeId: WAIT_MODE_ID, rhythmOnly: true },
      history,
    );
    await controller.loadNewExercise();

    const session = controller.start();
    midi.noteOn(MIDI.C4, clock.now());
    session?.abort();

    const kept = history.lastReadings()[0];
    expect(kept?.modeId).toBe(WAIT_MODE_ID);
    expect(kept?.modes).toEqual(['rhythm']);
    expect(kept?.picture?.bars.length).toBeGreaterThan(0);
    expect(kept?.picture?.totals.playableSteps).toBeGreaterThan(0);
    expect(kept?.roll).not.toBeUndefined();
    // Stopped rather than played through, so it says where it was left.
    expect(kept?.completed).toBe(false);
    expect(kept?.stoppedAtBar).not.toBeNull();
  });

  it('records the bar a run picked up partway began in, and nothing where it began at the start', async () => {
    // Reaching the end is not reading the passage: begun from the marker at
    // bar three, a run that reaches the last bar has read the last six.
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller, midi, clock } = createController(true, undefined, {}, history);
    await controller.openScore(longExercise());
    const aKeyAndStop = (): void => {
      const session = controller.start();
      midi.noteOn(MIDI.C4, clock.now());
      session?.abort();
    };

    controller.beginAtBar(2);
    aKeyAndStop();
    controller.beginAtTheStart();
    aKeyAndStop();

    // Both runs can end in the same millisecond, so not by which is newer.
    const began = history.lastReadings().map((reading) => reading.startedAtBar);
    expect(began).toHaveLength(2);
    expect(began).toEqual(expect.arrayContaining([3, null]));
  });

  it('begins at the start a run opened on the first chord this reader owes', async () => {
    // Read with the right hand, a piece whose left hand opens alone begins at
    // the right hand's first chord - which is still the start of the reading.
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller, midi, clock, metronome } = createController(
      true,
      undefined,
      { immediateStart: true, modeId: FLOW_MODE_ID, handStaff: 1 },
      history,
    );
    await controller.openScore(oneHandOpensAlone());

    midi.noteOn(MIDI.G4, clock.now());
    metronome.advanceSubdivisions(1);
    expect(controller.session?.currentStep?.index).toBe(1);
    controller.session?.abort();

    expect(history.lastReadings()[0]?.startedAtBar).toBeNull();
  });

  it('keeps no reading of a run stopped while it was being counted in', async () => {
    // His: begun, thought better of in the count-in, and kept as a reading
    // of C, 70% for keys never touched. Nothing was played, so there is
    // nothing to report - and no report is what keeps it out of the list.
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller, metronome } = createController(
      true,
      undefined,
      { modeId: FLOW_MODE_ID, countInBars: 1 },
      history,
    );
    await controller.loadNewExercise();
    const session = controller.start();
    const reported = vi.fn();
    session?.events.on('finished', reported);
    metronome.advanceBeats(2);
    expect(session?.status).toBe('counting-in');

    session?.abort();

    expect(session?.status).toBe('aborted');
    expect(reported).not.toHaveBeenCalled();
    expect(history.lastReadings()).toHaveLength(0);
    expect(metronome.isRunning).toBe(false);
  });

  it('keeps no reading of a run nobody played a key of: stopped, or played to its end', async () => {
    // Left going round on repeat, or stopped late after the count-in: kept,
    // it was an F among the readings to be deleted by hand.
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller, midi, clock, metronome } = createController(true, undefined, { modeId: FLOW_MODE_ID, countInBars: 0 }, history);
    await controller.loadNewExercise();
    const finished = vi.fn();

    // Stopped after the music began, no key touched.
    let session = controller.start();
    session?.events.on('finished', finished);
    metronome.advanceBeats(3);
    session?.abort();
    // Played to its end, no key touched.
    session = controller.start();
    session?.events.on('finished', finished);
    for (let guard = 0; guard < 400 && (session?.status === 'running' || session?.status === 'counting-in'); guard += 1) {
      metronome.advanceBeats(1);
    }
    const nothingPlayed = [finished.mock.calls.length, history.lastReadings().length, session?.status];

    // One key, right or wrong, is playing, and is a reading.
    session = controller.start();
    metronome.advanceBeats(1);
    midi.noteOn(MIDI.C4 - 13, clock.now());
    session?.abort();

    expect(nothingPlayed).toEqual([2, 0, 'completed']);
    expect(history.lastReadings().map((reading) => reading.completed)).toEqual([false]);
  });

  it('keeps no reading of a run paused in its count-in and then stopped', async () => {
    // Paused before the music began is still before the music began.
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller, metronome } = createController(
      true,
      undefined,
      { modeId: FLOW_MODE_ID, countInBars: 1 },
      history,
    );
    await controller.loadNewExercise();
    const session = controller.start();
    metronome.advanceBeats(2);
    session?.pause();
    expect(session?.status).toBe('paused');

    session?.abort();

    expect(session?.status).toBe('aborted');
    expect(history.lastReadings()).toHaveLength(0);
  });

  it('keeps the reading of a run stopped in the count it went back to after a pause', async () => {
    // Counted back in after a pause, the run has bars behind it, and what
    // was played in them is still the reader's.
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller, metronome, midi, clock } = createController(
      true,
      undefined,
      { modeId: FLOW_MODE_ID, countInBars: 1 },
      history,
    );
    await controller.loadNewExercise();
    const session = controller.start();
    // The count, a key in the first bar, and on into the second.
    metronome.advanceBeats(4 + 1);
    midi.noteOn(MIDI.C4, clock.now());
    metronome.advanceBeats(4);
    expect(session?.status).toBe('running');
    session?.pause();
    session?.resume();
    expect(session?.status).toBe('counting-in');

    session?.abort();

    expect(history.lastReadings()).toHaveLength(1);
    expect(history.lastReadings()[0]?.completed).toBe(false);
  });

  it('counts what became of the notes of a reading', async () => {
    // Four numbers, and the way to see at a glance whether anything was
    // played at all.
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller, midi } = createController(true, undefined, { modeId: WAIT_MODE_ID }, history);
    await controller.loadNewExercise();
    const session = controller.start();
    const [low, high] = session?.currentStep?.expectedMidi ?? [];

    midi.noteOn((low ?? 60) + 1, 0);
    midi.noteOn(low ?? 60, 10);
    midi.noteOn(high ?? 72, 20);
    session?.abort();

    expect(history.lastReadings()[0]?.notes).toEqual({ perfect: 2, good: 0, missed: 0, wrong: 1 });
  });

  it('has nothing to drill without a run behind it', () => {
    const { controller } = createController();
    expect(controller.drillWorstPassage()).toBeNull();
  });

  it('honours requested settings when generating', async () => {
    const { controller } = createController();
    controller.updateSettings({
      measures: 3,
      timeSignature: new TimeSignature(3, 4),
      key: KeySignature.major(-1),
    });
    controller.setTempoBpm(84);

    const exercise = await controller.loadNewExercise();

    expect(exercise.staves[0]?.measures).toHaveLength(3);
    expect(exercise.timeSignature.toString()).toBe('3/4');
    expect(exercise.key.name).toBe('F major');
    expect(exercise.tempoBpm).toBe(84);
  });

  it('refuses to start before an exercise is loaded', () => {
    const { controller } = createController();
    const onError = vi.fn();
    controller.events.on('error', onError);

    expect(controller.start()).toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('creates a session and drives the cursor from it', async () => {
    const { controller, renderer, midi } = createController(true);
    await controller.loadNewExercise();
    const created = vi.fn();
    controller.events.on('sessionCreated', created);

    const session = controller.start();

    expect(created).toHaveBeenCalledTimes(1);
    expect(session).not.toBeNull();
    expect(session?.status).toBe('running');
    expect(renderer.cursor.moves).toEqual([0]);

    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    for (const midiNote of step.expectedMidi) {
      midi.noteOn(midiNote, 0);
    }

    expect(renderer.cursor.moves.at(-1)).toBe(1);
  });

  it('puts the marker back at the beginning when a run is stopped', async () => {
    // At the beginning of what is being practised, and said as a move rather
    // than as a reset: a reset is bookkeeping and the page does not follow
    // one, which left a reader who stopped on page three with the marker at
    // bar one and page three still in front of them.
    const { controller, renderer } = createController();
    await controller.loadNewExercise();
    controller.start();
    renderer.cursor.moveTo(3);

    controller.stop();

    expect(controller.session?.status).toBe('aborted');
    expect(renderer.cursor.position).toBe(0);
    expect(renderer.cursor.moves.at(-1)).toBe(0);
  });

  it('replaces the previous session when a new run starts', async () => {
    const { controller } = createController();
    await controller.loadNewExercise();

    const first = controller.start();
    const second = controller.start();

    expect(second).not.toBe(first);
    expect(first?.status).toBe('running');
    expect(controller.session).toBe(second);
  });

  it('tears the session down when a new exercise is loaded', async () => {
    const { controller } = createController();
    await controller.loadNewExercise();
    controller.start();

    await controller.loadNewExercise();

    expect(controller.session).toBeNull();
  });

  it('turns the click off and on again mid-run, keeping when it was to sound', async () => {
    const { controller, metronome } = createController();
    controller.updateSettings({ modeId: FLOW_MODE_ID, clickWhen: 'cycle-2', clickOn: false });
    await controller.loadNewExercise();
    controller.start();
    expect(metronome.currentConfig.muted).toBe(true);

    controller.updateSettings({ clickOn: true });

    expect(controller.settings.clickWhen).toBe('cycle-2');
    expect(metronome.currentConfig.muted).toBe(false);
    expect(metronome.currentConfig.dropout).not.toBeNull();
  });

  it('passes the practice settings through to the session', async () => {
    const { controller, metronome } = createController();
    controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 1, clickOn: false });
    await controller.loadNewExercise();

    const session = controller.start();

    expect(session?.status).toBe('counting-in');
    expect(metronome.isRunning).toBe(true);
    expect(metronome.currentConfig.muted).toBe(true);
    expect(metronome.currentConfig.bpm).toBe(controller.tempoBpm);
  });

  it('clears everything on dispose', async () => {
    const { controller, renderer } = createController();
    await controller.loadNewExercise();
    controller.start();

    controller.dispose();

    expect(controller.session).toBeNull();
    expect(renderer.clearCount).toBe(1);
  });
});

describe('what you played, drawn over the score', () => {
  it('is told the key and the clefs, so a press can be spelled and placed', async () => {
    const { controller, renderer } = createController(true);
    await controller.loadNewExercise();

    expect(renderer.overlayContext?.keyAt(0).name).toBe('C major');
    expect(renderer.overlayContext?.clefAt(1, 0)).toBe('treble');
    expect(renderer.overlayContext?.clefAt(2, 0)).toBe('bass');
  });

  it('follows a staff that changes clef partway through', async () => {
    // A left hand climbing into the treble is written in the treble clef, and
    // a mark's ledger lines are counted from the clef it actually sits under.
    const { controller, renderer } = createController();
    const base = tiedExercise();
    const [treble, bass] = base.staves;
    if (treble === undefined || bass === undefined) {
      throw new Error('expected two staves');
    }
    await controller.openScore({
      ...base,
      staves: [treble, { ...bass, clefChanges: [{ measureIndex: 1, offsetTicks: 0, clef: 'treble' as const }] }],
    });

    const lastStep = (controller.currentTimeline?.length ?? 1) - 1;
    expect(renderer.overlayContext?.clefAt(2, 0)).toBe('bass');
    expect(renderer.overlayContext?.clefAt(2, lastStep)).toBe('treble');
  });

  it('draws the notes that belonged there as correct', async () => {
    const { controller, renderer, midi } = createController(true);
    await controller.loadNewExercise();
    const session = controller.start();
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }

    for (const note of step.expectedMidi) {
      midi.noteOn(note, 0);
    }

    // Settled, the whole beat having been played: right notes are drawn
    // palely until the chord they belong to is complete.
    expect(renderer.played).toEqual(
      step.expectedMidi.map((midiNote) => ({
        stepIndex: 0,
        midi: midiNote,
        correct: true,
        offset: 0,
        settled: true,
        tier: 'perfect',
      })),
    );
  });

  it('reddens the marker as the misses pile up on one step', async () => {
    // His idea, and the reason for it: practising with every colour off is
    // reading blind on purpose, but blind he cannot tell *where* he came
    // unstuck - only that he did. The marker is standing on the place.
    const { controller, renderer, midi } = createController(true, undefined, {
      playedNotes: 'hidden',
      cursorWhileRunning: false, cursorWhileListening: false, cursorAtRest: false,
    });
    await controller.loadNewExercise();
    const session = controller.start();
    const wrong = (session?.currentStep?.expectedMidi[0] ?? 60) + 1;
    expect(renderer.trouble).toBe(0);

    midi.noteOn(wrong, 0);
    expect(renderer.trouble).toBe(1);
    // And it comes back even though he put it away: for exactly as long as
    // there is something to say, and nothing is added to the page to say it.
    expect(renderer.cursor.visible).toBe(true);

    midi.noteOn(wrong + 2, 0);
    expect(renderer.trouble).toBe(2);
  });

  it('forgets the trouble when the music moves on', async () => {
    const { controller, renderer, midi } = createController(true, undefined, {
      cursorWhileRunning: false, cursorWhileListening: false, cursorAtRest: false,
    });
    await controller.loadNewExercise();
    const session = controller.start();
    const step = session?.currentStep;
    midi.noteOn((step?.expectedMidi[0] ?? 60) + 1, 0);
    expect(renderer.trouble).toBe(1);

    for (const midiNote of step?.expectedMidi ?? []) {
      midi.noteOn(midiNote, 0);
    }

    expect(renderer.trouble).toBe(0);
    // And the marker goes back where the reader had put it.
    expect(renderer.cursor.visible).toBe(false);
  });

  it('forgets the trouble when the run is over', async () => {
    // Reported from the page: the marker stayed red after the run finished.
    // It says "you are stuck here, now", and a run that is over has neither -
    // what is left of it is the report and the marks. Both ways a run can end
    // come through the same place, so stopping one clears it too.
    const { controller, renderer, midi } = createController(true, undefined, {
      cursorWhileRunning: false, cursorWhileListening: false, cursorAtRest: false,
    });
    await controller.openScore(twoBarExercise());
    // A passage of one bar, so that the step he misses is the *last* one the
    // run has: every step entered clears the trouble on the one before it, so
    // the only trouble a finished run can leave behind is on the step nothing
    // follows.
    controller.updateSettings({ rangeFromBar: 1, rangeToBar: 1 });
    const steps = controller.currentTimeline?.steps ?? [];
    const inBar = steps.filter((step) => step.measureIndex === 0);
    const last = inBar[inBar.length - 1]?.index ?? 0;
    expect((steps[last]?.expectedMidi ?? []).length).toBeGreaterThan(0);
    controller.start();

    // Up to the last step, playing it right. Every step entered clears the
    // trouble on the one before it - so the only trouble a finished run can
    // leave behind is the trouble on its *last* step, which nothing enters a
    // step after.
    for (let guard = 0; guard < 64; guard += 1) {
      const step = controller.session?.currentStep;
      if (step === null || step === undefined || step.index >= last) {
        break;
      }
      for (const midiNote of step.expectedMidi) {
        midi.noteOn(midiNote, 0);
      }
    }
    expect(controller.session?.currentStep?.index).toBe(last);

    const wanted = controller.session?.currentStep?.expectedMidi ?? [];
    midi.noteOn((wanted[0] ?? 60) + 1, 0);
    expect(renderer.trouble).toBe(1);

    for (const midiNote of wanted) {
      midi.noteOn(midiNote, 0);
    }

    expect(controller.session?.status).toBe('completed');
    expect(renderer.trouble).toBe(0);
    // And the marker goes back to being put away, as the reader had it.
    expect(renderer.cursor.visible).toBe(false);
  });

  it('says nothing in a mode that walks on without the reader', async () => {
    // Under the pulse the marker has moved on by the next beat, so reddening
    // it would be a flash rather than a place - and a reader who hid the
    // marker would have it blink back at them on every slip.
    const { controller, renderer, midi, metronome } = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      cursorWhileRunning: false, cursorWhileListening: false, cursorAtRest: false,
    });
    await controller.loadNewExercise();
    const session = controller.start();
    metronome.advanceSubdivisions(1);

    midi.noteOn((session?.currentStep?.expectedMidi[0] ?? 60) + 1, 0);

    expect(renderer.trouble).toBe(0);
    expect(renderer.cursor.visible).toBe(false);
  });

  it('draws a wrong press at the pitch that was actually struck', async () => {
    const { controller, renderer, midi } = createController(true);
    await controller.loadNewExercise();
    const session = controller.start();
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    const wrong = (step.expectedMidi[0] ?? 60) + 1;

    midi.noteOn(wrong, 0);

    // Not "something was wrong here" - the note he actually hit.
    expect(renderer.played).toEqual([{ stepIndex: 0, midi: wrong, correct: false, offset: 0, settled: false }]);
  });

  it('settles the marks of a chord only once the whole of it is found', async () => {
    // His line 49: light green until every note of the beat is right, then
    // the ordinary green. A chord half found is not a chord, and a reader
    // should see which of the two they are looking at without counting.
    const { controller, renderer, midi } = createController(true);
    await controller.loadNewExercise();
    const session = controller.start();
    const chord = session?.currentStep?.expectedMidi ?? [];
    expect(chord.length).toBeGreaterThan(1);

    midi.noteOn(chord[0] ?? 60, 0);
    expect(renderer.played.map((mark) => mark.settled)).toEqual([false]);
    expect(renderer.settled).toEqual([]);

    for (const note of chord.slice(1)) {
      midi.noteOn(note, 0);
    }

    expect(renderer.settled).toContain(0);
    expect(renderer.played.every((mark) => mark.settled === true)).toBe(true);
  });

  it('says a session was discarded only where nothing takes its place', async () => {
    // The announcement is how the page knows to stop offering a run what it
    // offers a run, so it has to arrive every time that is true - and only
    // then. Starting is not one of those times: the last run is being
    // replaced rather than let go of, and saying so put a repaint of the idle
    // transport in front of the downbeat.
    const { controller } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    const discarded = vi.fn();
    controller.events.on('sessionDiscarded', discarded);

    controller.start();
    // Stopping keeps the session: the report of the run stays to be read.
    controller.stop();
    expect(discarded).not.toHaveBeenCalled();

    // And the next run takes the last one's place rather than discarding it.
    controller.start();
    expect(discarded).not.toHaveBeenCalled();

    // A playback does take the session away, with nothing following it.
    controller.listen();
    expect(discarded).toHaveBeenCalledTimes(1);
  });

  it('lets a count-in it was asked for be heard, whatever the click is doing', async () => {
    // With the click switched off the whole metronome was muted, count-in
    // included - so asking to be counted in still pushed the music two bars
    // later and made no sound, which from the reader's seat is the setting
    // doing nothing at all. His: "'Count-in in the playback' опція нічого не
    // робить".
    const { controller, metronome } = createController(true);
    controller.updateSettings({ countInBars: 2, countInPlayback: 'once', clickOn: false });
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));

    controller.listen();

    expect(metronome.currentConfig.muted).toBe(false);
    // And silent from where the music begins, which is what "never click" was
    // asked about.
    expect(metronome.currentConfig.dropout).toEqual({ kind: 'silent-from', fromBar: 2 });
  });

  it('stays silent through a playback nobody asked to be counted into', async () => {
    const { controller, metronome } = createController(true);
    controller.updateSettings({ countInBars: 2, countInPlayback: 'never', clickOn: false });
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));

    controller.listen();

    expect(metronome.currentConfig.muted).toBe(true);
  });

  it('stays silent where the count-in is nought bars long', async () => {
    // Nought bars is no count-in at all, so there is nothing to be heard and
    // nothing to unmute the click for.
    const { controller, metronome } = createController(true);
    controller.updateSettings({ countInBars: 0, countInPlayback: 'once', clickOn: false });
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));

    controller.listen();

    expect(metronome.currentConfig.muted).toBe(true);
  });

  it('counts a playback in when it is asked to, and not otherwise', async () => {
    // His line 84: a performance that begins on the first tick can be
    // listened to, but it cannot be played along with.
    const { controller, metronome, playbackInstrument } = createController(true);
    controller.updateSettings({ countInBars: 1, countInPlayback: 'never' });
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));

    controller.listen();
    metronome.advanceSubdivisions(1);
    expect(playbackInstrument.played.length).toBeGreaterThan(0);

    controller.stopListening();
    playbackInstrument.played.length = 0;
    controller.updateSettings({ countInPlayback: 'once' });

    controller.listen();
    metronome.advanceSubdivisions(4);

    // A bar of counting, and no music in it.
    expect(playbackInstrument.played).toEqual([]);
    metronome.advanceSubdivisions(1);
    expect(playbackInstrument.played.length).toBeGreaterThan(0);
  });

  it('sounds a playback on the part of the instrument that is its own, and nothing of it on the other', async () => {
    const { controller, metronome, instrument, playbackInstrument } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));

    controller.listen();
    metronome.advanceSubdivisions(3);

    expect(playbackInstrument.played.length).toBeGreaterThan(0);
    expect(instrument.played).toEqual([]);
  });

  it('plays a score on no shelf alone, and goes round it where asked, until another is opened', async () => {
    const { controller, metronome } = createController(true);
    controller.updateSettings({ countInBars: 0, repeatRange: true, playbackGoesOn: 'random' });
    await controller.openScore(twoBarExercise({ tempoBpm: 60, title: 'A sketch' }));
    expect(controller.theScoreOpenStandsAlone).toBe(false);
    expect(controller.playbackGoesOnFromHere).toBe('random');
    expect(controller.playbackRepeats).toBe(false);

    controller.playOnlyTheScoreOpen();
    expect(controller.theScoreOpenStandsAlone).toBe(true);
    expect(controller.playbackGoesOnFromHere).toBe('this');
    expect(controller.playbackRepeats).toBe(true);
    // And goes round, never finishing.
    let finished = 0;
    controller.playbackEvents.on('finished', () => {
      finished += 1;
    });
    controller.listen();
    metronome.advanceSubdivisions(40);
    expect(finished).toBe(0);
    controller.stopListening();

    // Another score opened is the shelf's again, the settings answering.
    await controller.openScore(twoBarExercise({ tempoBpm: 60, title: 'A kept one' }));
    expect(controller.theScoreOpenStandsAlone).toBe(false);
    expect(controller.playbackGoesOnFromHere).toBe('random');
    expect(controller.playbackRepeats).toBe(false);
  });

  it('does not go round a piece the playback goes on from', async () => {
    // A piece that went round for ever would never let the next one begin.
    const { controller, metronome } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ countInBars: 0, repeatRange: true });
    expect(controller.playbackRepeats).toBe(true);
    let finished = 0;
    controller.playbackEvents.on('finished', () => {
      finished += 1;
    });

    controller.updateSettings({ playbackGoesOn: 'list' });
    expect(controller.playbackRepeats).toBe(false);
    controller.listen();
    metronome.advanceSubdivisions(40);
    expect(finished).toBe(1);

    // The piece and no further goes round, as it always has.
    controller.updateSettings({ playbackGoesOn: 'this' });
    controller.listen();
    metronome.advanceSubdivisions(40);
    expect(finished).toBe(1);

    // And told while it plays, it lets the piece end.
    controller.updateSettings({ playbackGoesOn: 'random' });
    metronome.advanceSubdivisions(40);
    expect(finished).toBe(2);
  });

  it('does not go round inside the player when every lap is counted in', async () => {
    // A count-in between laps is a break by definition, and the player's
    // repeat exists precisely to leave no gap. So the page starts each lap.
    const { controller } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));

    controller.updateSettings({ countInBars: 1, repeatRange: true, countInPlayback: 'every' });
    expect(controller.countsInEveryLap).toBe(true);

    controller.updateSettings({ countInPlayback: 'once' });
    expect(controller.countsInEveryLap).toBe(false);

    // And nought bars is no count-in, whatever the answer says.
    controller.updateSettings({ countInBars: 0, countInPlayback: 'every' });
    expect(controller.countsInEveryLap).toBe(false);
  });

  it('sets the passage, the hand and the speed the drill asks for', async () => {
    // His line 93. Nothing here is new machinery - a section is the passage
    // this trainer has always had - so what it does is set the same settings
    // a reader would have set by hand.
    const { controller } = createController(true);
    await controller.openScore(longExercise({ bars: 8 }));

    const task = controller.drill.start(4);

    expect(task).toEqual({
      fromBar: 1,
      toBar: 4,
      hand: null,
      tempoPercent: 70,
      stage: 'section',
    });
    expect(controller.settings.rangeFromBar).toBe(1);
    expect(controller.settings.rangeToBar).toBe(4);
    expect(controller.settings.tempoPercent).toBe(70);
  });

  it('asks again for a passage that was not finished', async () => {
    // "Until it is learned perfectly": a run that fell apart is the same
    // bars again, not the next ones.
    const { controller } = createController(true);
    await controller.openScore(longExercise({ bars: 8 }));
    controller.drill.start(4);

    controller.start()?.abort();

    expect(controller.drill.progress.at).toBe(0);
    expect(controller.drill.task?.toBar).toBe(4);
  });

  it('moves on when the passage was played through', async () => {
    const { controller, midi } = createController(true);
    await controller.openScore(longExercise({ bars: 8 }));
    controller.drill.start(4);
    const said: (number | null)[] = [];
    controller.events.on('drillChanged', ({ task }) => said.push(task?.fromBar ?? null));

    playItThrough(controller, midi);

    expect(controller.drill.progress.at).toBe(1);
    expect(said).toEqual([5]);
    // And the settings followed it: the next section is what is in front of
    // the reader now.
    expect(controller.settings.rangeFromBar).toBe(5);
    expect(controller.settings.rangeToBar).toBe(8);
  });

  it('says when the whole plan has been played', async () => {
    const { controller, midi } = createController(true);
    await controller.openScore(longExercise({ bars: 4 }));
    controller.drill.start(4);
    const of = controller.drill.progress.of;
    expect(of).toBe(1);
    let finished = false;
    controller.events.on('drillChanged', ({ task, at }) => {
      finished = task === null && at === of;
    });

    playItThrough(controller, midi);

    expect(finished).toBe(true);
    expect(controller.drill.task).toBeNull();
    // Kept, every step done, for the page to say so until it is put away;
    // and nothing more is asked of the runs after it.
    expect(controller.drill.progress).toEqual({ at: of, of });
    expect(controller.drill.plan).toHaveLength(of);
    playItThrough(controller, midi);
    expect(controller.drill.progress).toEqual({ at: of, of });
    controller.drill.stop();
    expect(controller.drill.progress).toEqual({ at: 0, of: 0 });
  });

  it('takes each section with the left hand first, then the right, then both', async () => {
    // As it was asked for: the left hand is usually the ground the rest is
    // heard against. Staves are numbered down the page, so the left hand's is
    // the higher number, and handed over in counting order the right came
    // first.
    const { controller } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));

    controller.drill.start(1);

    expect(controller.drill.plan.slice(0, 3).map((task) => task.hand)).toEqual([2, 1, null]);
    expect(controller.settings.handStaff).toBe(2);
  });

  describe('kept with its piece', () => {
    const kept = (): DrillProgress => new DrillProgress(new InMemorySettingsStore());
    const withThe = (progress?: DrillProgress) =>
      createController(true, undefined, {}, undefined, undefined, progress);

    it('writes down where the plan has got to, against the piece', async () => {
      const progress = kept();
      const { controller, midi } = withThe(progress);
      await controller.openScore(longExercise({ bars: 8, title: 'Berceuse' }));

      controller.drill.start(4);
      expect(progress.of('score:Berceuse')).toEqual({ sectionBars: 4, at: 0, finishedAtMs: null });

      playItThrough(controller, midi);
      expect(progress.of('score:Berceuse')).toEqual({ sectionBars: 4, at: 1, finishedAtMs: null });
    });

    it('takes a piece’s plan up where it was left, and each piece keeps its own', async () => {
      // A plan in hand went on setting the bars and the hand of the piece it
      // was started on over whatever was opened next.
      const progress = kept();
      progress.keep('score:Berceuse', { sectionBars: 4, at: 1, finishedAtMs: null });
      const { controller } = withThe(progress);

      await controller.openScore(longExercise({ bars: 8, title: 'Berceuse' }));
      expect(controller.drill.progress).toEqual({ at: 1, of: 3 });
      expect(controller.settings.rangeFromBar).toBe(5);

      await controller.openScore(longExercise({ bars: 8, title: 'Canon' }));
      expect(controller.drill.task).toBeNull();
      expect(controller.drill.progress.of).toBe(0);

      await controller.openScore(longExercise({ bars: 8, title: 'Berceuse' }));
      expect(controller.drill.progress).toEqual({ at: 1, of: 3 });
    });

    it('keeps the plan in hand when the same piece is opened again', async () => {
      const { controller, midi } = withThe();
      await controller.openScore(longExercise({ bars: 8, title: 'Berceuse' }));
      controller.drill.start(4);
      playItThrough(controller, midi);

      await controller.openScore(longExercise({ bars: 8, title: 'Berceuse' }));

      expect(controller.drill.progress).toEqual({ at: 1, of: 3 });
    });

    it('cuts the place back to the plan a piece now makes', async () => {
      const progress = kept();
      progress.keep('score:Berceuse', { sectionBars: 4, at: 2, finishedAtMs: null });
      const { controller } = withThe(progress);

      // Read back with half its bars, it is one section and done.
      await controller.openScore(longExercise({ bars: 4, title: 'Berceuse' }));

      expect(controller.drill.task).toBeNull();
    });

    it('records the day the plan is played through, and does not take a finished one up', async () => {
      const progress = kept();
      const { controller, midi } = withThe(progress);
      await controller.openScore(longExercise({ bars: 4, title: 'Berceuse' }));
      controller.drill.start(4);
      const before = Date.now();

      playItThrough(controller, midi);

      const saved = progress.of('score:Berceuse');
      expect(saved?.at).toBe(1);
      expect(saved?.finishedAtMs ?? 0).toBeGreaterThanOrEqual(before);
      expect(controller.drill.finishedAtMs).toBe(saved?.finishedAtMs);

      const another = withThe(progress).controller;
      await another.openScore(longExercise({ bars: 4, title: 'Berceuse' }));
      expect(another.drill.task).toBeNull();
      // Not in hand at all, not even as done: the page would say "done" over
      // a piece the reader has only opened.
      expect(another.drill.progress.of).toBe(0);
      expect(another.drill.finishedAtMs).toBe(saved?.finishedAtMs);
    });

    it('forgets where it got to when stopped, but not that it was once played through', async () => {
      const progress = kept();
      const { controller } = withThe(progress);
      await controller.openScore(longExercise({ bars: 8, title: 'Berceuse' }));
      controller.drill.start(4);

      controller.drill.stop();
      expect(progress.of('score:Berceuse')).toBeNull();

      progress.keep('score:Berceuse', { sectionBars: 4, at: 3, finishedAtMs: 77 });
      controller.drill.start(2);
      expect(progress.of('score:Berceuse')).toEqual({ sectionBars: 2, at: 0, finishedAtMs: 77 });
      const { of } = controller.drill.progress;
      controller.drill.stop();
      // Put away as a plan played through, so it is not taken up again.
      expect(progress.of('score:Berceuse')).toEqual({ sectionBars: 2, at: of, finishedAtMs: 77 });
    });

    it('goes back to a step played through, and never forward', async () => {
      const progress = kept();
      const { controller, midi } = withThe(progress);
      await controller.openScore(longExercise({ bars: 8, title: 'Berceuse' }));
      controller.drill.start(4);
      playItThrough(controller, midi);

      expect(controller.drill.goBackTo(1)).toBeNull();
      expect(controller.drill.goBackTo(2)).toBeNull();
      expect(controller.drill.goBackTo(-1)).toBeNull();
      expect(controller.drill.progress.at).toBe(1);

      const said: (number | null)[] = [];
      controller.events.on('drillChanged', ({ at }) => said.push(at));
      expect(controller.drill.goBackTo(0)?.toBar).toBe(4);

      expect(controller.drill.progress.at).toBe(0);
      expect(said).toEqual([0]);
      expect(controller.settings.rangeToBar).toBe(4);
      expect(progress.of('score:Berceuse')?.at).toBe(0);
    });

    it('goes back into a plan played through', async () => {
      const { controller, midi } = withThe(kept());
      await controller.openScore(longExercise({ bars: 8, title: 'Berceuse' }));
      controller.drill.start(4);
      for (let step = 0; step < 3; step += 1) {
        playItThrough(controller, midi);
      }
      expect(controller.drill.task).toBeNull();

      controller.drill.goBackTo(2);

      expect(controller.drill.task?.stage).toBe('whole');
    });

    it('follows the piece through a rename', async () => {
      const progress = kept();
      const { controller, midi } = withThe(progress);
      await controller.openScore(longExercise({ bars: 8, title: 'Old' }));
      controller.drill.start(4);

      controller.followTheRename('Old', 'New');
      playItThrough(controller, midi);

      expect(progress.of('score:Old')).toBeNull();
      expect(progress.of('score:New')?.at).toBe(1);
    });
  });

  it('is put away without disturbing what it set', async () => {
    const { controller } = createController(true);
    await controller.openScore(longExercise({ bars: 8 }));
    controller.drill.start(4);

    controller.drill.stop();

    expect(controller.drill.task).toBeNull();
    // The passage stays where the drill left it: taking the plan away is not
    // a reason to move the reader somewhere they did not ask to be.
    expect(controller.settings.rangeToBar).toBe(4);
  });

  it('ends the run at the first wrong note, when asked to', async () => {
    // His line 112: counting a rhythm is worth nothing if a slip can be
    // played over. And it does not start again by itself - a run nobody
    // decided to make is not a reading.
    const { controller, midi, renderer } = createController(true);
    controller.updateSettings({ stopAtAMistake: true });
    await controller.loadNewExercise();
    const session = controller.start();
    const wrong = (session?.currentStep?.expectedMidi[0] ?? 60) + 1;

    midi.noteOn(wrong, 0);

    expect(session?.status).toBe('aborted');
    // And the note that ended it is on the page, not swallowed by the
    // stopping: a reader has to be able to see what they hit.
    expect(renderer.played.map((mark) => mark.midi)).toEqual([wrong]);
  });

  it('plays on through a slip while nobody asked for that', async () => {
    const { controller, midi } = createController(true);
    await controller.loadNewExercise();
    const session = controller.start();
    const wrong = (session?.currentStep?.expectedMidi[0] ?? 60) + 1;

    midi.noteOn(wrong, 0);

    expect(session?.status).toBe('running');
  });

  it('keeps a wrong mark on the page when its key comes up', async () => {
    // A wrong try is drawn pale until its beat is played, which is what
    // keeps the tries at one step from burying it; taking them off as the
    // key came up was a second answer to that, and it is gone.
    const { controller, renderer, midi } = createController(true);
    await controller.loadNewExercise();
    const session = controller.start();
    const wrong = (session?.currentStep?.expectedMidi[0] ?? 60) + 1;

    midi.noteOn(wrong, 0);
    midi.noteOff(wrong, 100);

    expect(renderer.played).toEqual([{ stepIndex: 0, midi: wrong, correct: false, offset: 0, settled: false }]);
  });

  it('draws a mistimed press just before the note it was reaching for', async () => {
    // The complaint this exists for: a press too early to count for the beat
    // it was aimed at is judged against the beat before, which used to put the
    // mark a whole note to the left of where it felt like it had been played.
    const { controller, renderer, midi, clock, metronome } = createController(true);
    controller.updateSettings({ modeId: FLOW_MODE_ID });
    await controller.loadNewExercise();
    const session = controller.start();
    // Flow mode runs on the pulse, so the music starts on the first tick.
    metronome.advanceSubdivisions(1);
    const wrong = (session?.currentStep?.expectedMidi[0] ?? 60) + 1;

    // Seven tenths of the way through a one-second step at 60 bpm.
    clock.set(700);
    midi.noteOn(wrong, 700);

    expect(renderer.played).toEqual([
      { stepIndex: 0, midi: wrong, correct: false, offset: 0.7, settled: false },
    ]);
  });

  it('leaves marks on their notes when nothing is keeping time', async () => {
    // Wait mode holds still until the reader plays, so a slow answer is not
    // lateness and must not be drawn as though it were.
    const { controller, renderer, midi, clock } = createController(true);
    await controller.loadNewExercise();
    const session = controller.start();
    const expected = session?.currentStep?.expectedMidi[0] ?? 60;

    clock.set(900);
    midi.noteOn(expected, 900);

    expect(renderer.played).toEqual([
      // Pale, the rest of the chord not having been found yet - and Perfect,
      // a slow answer being nothing to hold against a reader the music waits for.
      { stepIndex: 0, midi: expected, correct: true, offset: 0, settled: false, tier: 'perfect' },
    ]);
  });

  it('draws a key of the chord struck again as a wrong note, over the right one', async () => {
    // On a piano every press is heard, so a key struck a second time is an
    // extra note; the note it was the right key for stays right.
    const { controller, renderer, midi } = createController(true);
    await controller.loadNewExercise();
    const session = controller.start();
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    const note = step.expectedMidi[0] ?? 60;

    midi.noteOn(note, 0);
    midi.noteOff(note, 80);
    midi.noteOn(note, 160);

    expect(renderer.played.map((mark) => [mark.midi, mark.correct])).toEqual([
      [note, true],
      [note, false],
    ]);
  });

  describe('holding the marks back until the run ends', () => {
    async function playAllOf(rig: ReturnType<typeof createController>) {
      const session = rig.controller.start();
      let guard = 200;
      while (session?.status === 'running' && guard > 0) {
        guard -= 1;
        const step = session.currentStep;
        if (step === null) {
          break;
        }
        for (const midi of step.expectedMidi) {
          rig.midi.noteOn(midi, 0);
        }
      }
      return session;
    }

    it('draws nothing while the reader is still reading', async () => {
      const rig = createController(true);
      rig.controller.updateSettings({ playedNotes: 'at-end' });
      await rig.controller.loadNewExercise();
      const session = rig.controller.start();
      const note = session?.currentStep?.expectedMidi[0] ?? 60;

      rig.midi.noteOn(note, 0);

      // Reading is the task, and a mark appearing under the eyes is an answer
      // to a question the reader has already answered.
      expect(rig.renderer.played).toHaveLength(0);
    });

    it('puts the whole reading up at once when it ends', async () => {
      const rig = createController(true);
      rig.controller.updateSettings({ playedNotes: 'at-end' });
      await rig.controller.loadNewExercise();

      await playAllOf(rig);

      expect(rig.renderer.played.length).toBeGreaterThan(0);
    });

    it('shows them for a run that was stopped, too', async () => {
      const rig = createController(true);
      rig.controller.updateSettings({ playedNotes: 'at-end' });
      await rig.controller.loadNewExercise();
      const session = rig.controller.start();
      rig.midi.noteOn(session?.currentStep?.expectedMidi[0] ?? 60, 0);

      session?.abort();

      // Stopping is a decision to look at what happened; a blank page gives
      // the reader nothing for it.
      expect(rig.renderer.played).toHaveLength(1);
    });

    it('draws exactly what a live run would have drawn', async () => {
      async function marksWith(playedNotes: 'live' | 'at-end') {
        const rig = createController(true);
        rig.controller.updateSettings({ playedNotes });
        await rig.controller.loadNewExercise();
        const session = rig.controller.start();
        const step = session?.currentStep;
        rig.midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
        rig.midi.noteOn(21, 5);
        session?.abort();
        return rig.renderer.played;
      }

      // Only *when* they are drawn changes. In particular the offset is a
      // fraction of the gap to the neighbouring note, and is measured while
      // the session still knows the tempo rather than at the end.
      expect(await marksWith('at-end')).toEqual(await marksWith('live'));
    });

    it('draws them as their beats ended: settled where the beat was finished', async () => {
      const rig = createController(true);
      rig.controller.updateSettings({ playedNotes: 'at-end' });
      await rig.controller.loadNewExercise();
      const session = rig.controller.start();
      const first = session?.currentStep?.expectedMidi ?? [];
      rig.midi.noteOn(21, 0);
      for (const note of first) {
        rig.midi.noteOn(note, 0);
      }
      // A try at the next step, which the run stops in the middle of.
      rig.midi.noteOn(22, 5);
      session?.abort();

      const settledAt = (stepIndex: number) =>
        rig.renderer.played.filter((mark) => mark.stepIndex === stepIndex).map((mark) => mark.settled);
      expect(settledAt(0)).toEqual(Array.from({ length: first.length + 1 }, () => true));
      expect(settledAt(1)).toEqual([false]);
    });

    it('starts each run with a clean page', async () => {
      const rig = createController(true);
      rig.controller.updateSettings({ playedNotes: 'at-end' });
      await rig.controller.loadNewExercise();
      const first = rig.controller.start();
      rig.midi.noteOn(first?.currentStep?.expectedMidi[0] ?? 60, 0);
      first?.abort();
      expect(rig.renderer.played).toHaveLength(1);

      rig.controller.start();

      // The marks held from the last reading must not arrive on this one.
      expect(rig.renderer.played).toHaveLength(0);
    });

    it('clears the page when the reader moves the marks off live', async () => {
      const rig = createController(true);
      await rig.controller.loadNewExercise();
      const session = rig.controller.start();
      rig.midi.noteOn(session?.currentStep?.expectedMidi[0] ?? 60, 0);
      expect(rig.renderer.played).toHaveLength(1);

      rig.controller.updateSettings({ playedNotes: 'at-end' });

      expect(rig.renderer.played).toHaveLength(0);
    });
  });

  it('stays out of the way when the reader turns it off', async () => {
    const { controller, renderer, midi } = createController(true);
    controller.updateSettings({ playedNotes: 'hidden' });
    await controller.loadNewExercise();
    const session = controller.start();
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }

    for (const note of step.expectedMidi) {
      midi.noteOn(note, 0);
    }

    expect(renderer.played).toHaveLength(0);
  });

  it('wipes the page when the run restarts or the music changes', async () => {
    const { controller, renderer, midi } = createController(true);
    await controller.loadNewExercise();
    const session = controller.start();
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    midi.noteOn(step.expectedMidi[0] ?? 60, 0);
    expect(renderer.played.length).toBeGreaterThan(0);

    controller.start();
    expect(renderer.played).toHaveLength(0);

    await controller.loadNewExercise();
    expect(renderer.played).toHaveLength(0);
  });

  it('clears the page when the setting is switched off mid-run', async () => {
    const { controller, renderer, midi } = createController(true);
    await controller.loadNewExercise();
    const session = controller.start();
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    midi.noteOn(step.expectedMidi[0] ?? 60, 0);

    controller.updateSettings({ playedNotes: 'hidden' });

    expect(renderer.played).toHaveLength(0);
  });
});

describe('notes fading behind the reader', () => {
  async function playFirstStep(): Promise<ReturnType<typeof createController>> {
    const rig = createController(true);
    rig.controller.updateSettings({ readAheadSteps: 0 });
    await rig.controller.loadNewExercise();
    const session = rig.controller.start();
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    for (const note of step.expectedMidi) {
      rig.midi.noteOn(note, 0);
    }
    return rig;
  }

  it('dims a step the moment it is done with', async () => {
    const { renderer } = await playFirstStep();
    expect(renderer.faded.has(0)).toBe(true);
  });

  it('dims a step that went by unplayed just the same', async () => {
    const rig = createController(true);
    rig.controller.updateSettings({ readAheadSteps: 0 });
    await rig.controller.loadNewExercise();
    const session = rig.controller.start();

    // Nothing is played; the run is simply abandoned at the first step.
    session?.abort();

    // The page empties as the music passes, however it was played.
    expect(rig.renderer.faded.size).toBe(0);
  });

  it('leaves the page alone unless asked', async () => {
    const rig = createController(true);
    await rig.controller.loadNewExercise();
    const session = rig.controller.start();
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    for (const note of step.expectedMidi) {
      rig.midi.noteOn(note, 0);
    }

    expect(rig.renderer.faded.size).toBe(0);
  });

  it('brings the notes back when the setting is switched off', async () => {
    const rig = await playFirstStep();

    rig.controller.updateSettings({ readAheadSteps: null });

    expect(rig.renderer.faded.size).toBe(0);
  });

  it('starts from a full page on every run and every exercise', async () => {
    const rig = await playFirstStep();
    expect(rig.renderer.faded.size).toBeGreaterThan(0);

    rig.controller.start();
    expect(rig.renderer.faded.size).toBe(0);

    rig.renderer.fadePassed(0);
    await rig.controller.loadNewExercise();
    expect(rig.renderer.faded.size).toBe(0);
  });
});

describe('the veil moved in front of the reader', () => {
  async function startWith(readAheadSteps: number | null) {
    const rig = createController(true);
    rig.controller.updateSettings({ readAheadSteps });
    await rig.controller.loadNewExercise();
    rig.controller.start();
    return rig;
  }

  it('leaves the step under the fingers alone when it is only tidying', async () => {
    const { renderer } = await startWith(0);

    // The distinction the whole setting turns on: dimming what is done never
    // takes the note being played, so nothing is demanded of the reader.
    expect(renderer.faded.has(0)).toBe(false);
  });

  it('takes the step being played, so it has to have been read already', async () => {
    const { renderer } = await startWith(1);

    expect(renderer.faded.has(0)).toBe(true);
    expect(renderer.faded.has(1)).toBe(false);
  });

  it('takes the one after it as well at two steps', async () => {
    const { renderer } = await startWith(2);

    expect(renderer.faded.has(0)).toBe(true);
    expect(renderer.faded.has(1)).toBe(true);
    expect(renderer.faded.has(2)).toBe(false);
  });

  it('keeps the veil ahead as the cursor moves', async () => {
    const rig = await startWith(1);
    const session = rig.controller.session;
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    for (const note of step.expectedMidi) {
      rig.midi.noteOn(note, 0);
    }

    // The second step is now the one being played, and now the one gone.
    expect(rig.renderer.faded.has(1)).toBe(true);
    expect(rig.renderer.faded.has(2)).toBe(false);
  });

  it('gives the notes back when the veil is moved nearer mid-run', async () => {
    const rig = await startWith(2);
    expect(rig.renderer.faded.has(1)).toBe(true);

    rig.controller.updateSettings({ readAheadSteps: 0 });

    // Moving it away must take more; moving it nearer has to give back, or
    // the reader can only ever make the page emptier.
    expect(rig.renderer.faded.has(0)).toBe(false);
    expect(rig.renderer.faded.has(1)).toBe(false);
  });

  it('hides nothing at all when it is switched off', async () => {
    const { renderer } = await startWith(null);
    expect(renderer.faded.size).toBe(0);
  });
});

describe('note size', () => {
  it('re-engraves at the new size', async () => {
    const { controller, renderer } = createController();
    await controller.loadNewExercise();

    controller.updateSettings({ zoom: 1.5 });

    expect(renderer.zoom).toBe(1.5);
    expect(renderer.refreshCount).toBe(1);
  });

  it('does not re-engrave when the size has not moved', async () => {
    const { controller, renderer } = createController();
    await controller.loadNewExercise();
    controller.updateSettings({ zoom: 1.5 });

    controller.updateSettings({ zoom: 1.5 });

    expect(renderer.refreshCount).toBe(1);
  });
});

describe('hearing the hand you are not reading', () => {
  /** The pitches the trainer sounded of its own accord, in the order asked for. */
  function sounded(instrument: RecordingPitchPlayer): number[] {
    return instrument.played.map((note) => note.midi);
  }

  /** Reading the treble against a bass that holds a whole note under it. */
  async function readingTheTreble(): Promise<ReturnType<typeof createController>> {
    const rig = createController(true);
    await rig.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    rig.controller.updateSettings({ handStaff: 1, hearTheOtherHand: true });
    return rig;
  }

  it('lets go of a note the writer marked short halfway through it', async () => {
    // The dot is a reading instruction and it is also a sound. Held for its
    // written length the accompaniment contradicts the page it is played from.
    // His: "зроби половину тривалості".
    const rig = createController(true);
    await rig.controller.openScore(staccatoInTheBass({ tempoBpm: 60 }));
    rig.controller.updateSettings({
      handStaff: 1,
      hearTheOtherHand: true,
      modeId: FLOW_MODE_ID,
      countInBars: 0,
    });
    rig.controller.start();
    rig.metronome.advanceSubdivisions(1);

    const struck = rig.instrument.played.find((note) => note.midi === MIDI.C3);
    const letGo = rig.instrument.stopped.find((note) => note.midi === MIDI.C3);

    // A whole note at sixty is four seconds, and the writer asked for two.
    expect((letGo?.atMs ?? 0) - (struck?.atMs ?? 0)).toBe(2_000);
  });

  describe('where only the rhythm is read', () => {
    // A tap sounds no note of the music, so both hands are the ones the reader
    // is not playing - whichever hand they chose to read the rhythm of - and
    // asking to hear that is asking to hear the music they are tapping.
    async function tapping(settings: Partial<PracticeSettings>): Promise<ReturnType<typeof createController>> {
      const rig = createController(true);
      await rig.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      rig.controller.updateSettings({ rhythmOnly: true, countInBars: 0, hearTheOtherHand: true, ...settings });
      return rig;
    }

    for (const handStaff of [null, 1]) {
      it(`sounds the music of both hands under the pulse, reading ${handStaff === null ? 'both' : 'one'}`, async () => {
        const rig = await tapping({ handStaff, modeId: FLOW_MODE_ID });
        rig.controller.start();
        rig.metronome.advanceSubdivisions(2);

        // The treble's first two beats over the bass's whole note, as written.
        expect(rig.instrument.played.map(({ midi, atMs }) => `${midi}@${atMs}`).sort()).toEqual(
          [`${MIDI.C3}@0`, `${MIDI.C4}@0`, `${MIDI.D4}@1000`].sort(),
        );
      });

      it(`sounds it with each tap where the music waits, reading ${handStaff === null ? 'both' : 'one'}`, async () => {
        const rig = await tapping({ handStaff, modeId: WAIT_MODE_ID, clickOn: false });
        rig.controller.start();
        rig.midi.noteOn(MIDI.F5, 400);

        expect(sounded(rig.instrument).sort()).toEqual([MIDI.C3, MIDI.C4].sort());
      });
    }

    it('sounds nothing unless asked, and nothing of a hand being read by its keys', async () => {
      const unasked = await tapping({ handStaff: null, modeId: FLOW_MODE_ID, hearTheOtherHand: false });
      unasked.controller.start();
      unasked.metronome.advanceSubdivisions(2);
      expect(sounded(unasked.instrument)).toEqual([]);

      // Both hands read by their keys: there is no other hand, to sound or to
      // follow.
      const byTheKeys = await tapping({ handStaff: null, modeId: WAIT_MODE_ID, clickOn: false, rhythmOnly: false });
      const reached: number[] = [];
      byTheKeys.controller.events.on('otherHandReached', ({ stepIndex }) => reached.push(stepIndex));
      byTheKeys.controller.start();
      byTheKeys.midi.noteOn(MIDI.C4, 400);
      byTheKeys.midi.noteOn(MIDI.C3, 400);
      expect(byTheKeys.controller.session?.currentStep?.index).toBe(1);
      expect([sounded(byTheKeys.instrument), reached]).toEqual([[], []]);
    });
  });

  it('says where the other hand will be, and when', async () => {
    // Where the music waits it is in two places at once: the reader's hand and
    // the accompaniment going on under it in written time. The run knows both
    // and only ever said the first, so a marker standing on the reader's next
    // note claimed to be somewhere the music would not reach for three
    // seconds. His: "у wait for notes однією рукою також перемикати курсор по
    // нотам іншої руки щоб не забувати про ритм".
    const rig = createController(true);
    await rig.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 60 }));
    rig.controller.updateSettings({
      handStaff: 1,
      hearTheOtherHand: true,
      modeId: new WaitMode().id,
      countInBars: 0,
      clickOn: false,
    });
    const reached: string[] = [];
    rig.controller.events.on('otherHandReached', ({ stepIndex, atMs }) => {
      reached.push(`${stepIndex}@${atMs}`);
    });

    rig.controller.start();
    rig.midi.noteOn(MIDI.C4, 0);

    // The reader's own step now, and the three quarters under their held note
    // where they are written - a second apart at sixty.
    expect(reached).toEqual(['0@0', '1@1000', '2@2000', '3@3000']);
  });


  it('puts the pulse back on the reader’s own downbeat at each bar line', async () => {
    // Between the other two answers. All the way through is strict time, which
    // in a frame that waits has parted company with the reader by the second
    // bar; with them beat by beat is no pulse at all, and a click that only
    // ever arrives where they put it gives them nothing to play against. His:
    // "варіант метроному у wait for xxx щоб сильну долю збивати на початку
    // кожного бару".
    const rig = createController(true);
    await rig.controller.openScore(longExercise({ bars: 3, tempoBpm: 60 }));
    rig.controller.updateSettings({
      modeId: new WaitMode().id,
      countInBars: 0,
      clickWhen: 'with-my-bars', clickOn: true,
      clickPattern: 'pulse',
    });
    rig.controller.start();
    // A pulse runs in this frame, so the music begins on its first tick.
    rig.metronome.advanceSubdivisions(1);
    for (let beat = 0; beat < 4; beat += 1) {
      const step = rig.controller.session?.currentStep;
      for (const midi of step?.expectedMidi ?? []) {
        rig.midi.noteOn(midi, beat === 3 ? 5_000 : beat * 1_000);
      }
    }
    // The pulse counts on while the reader takes their time over the bar line.
    rig.metronome.advanceSubdivisions(3);
    const before = rig.metronome.nextTickIndex;

    // The downbeat of the second bar, given by the reader wherever they are.
    const downbeat = rig.controller.session?.currentStep;
    for (const midi of downbeat?.expectedMidi ?? []) {
      rig.midi.noteOn(midi, 6_000);
    }

    // The pulse begins again on it rather than counting on from where strict
    // time had got to.
    expect(rig.metronome.isRunning).toBe(true);
    expect(rig.metronome.nextTickIndex).toBe(0);
    expect(before).toBeGreaterThan(0);

    // From the moment the downbeat was struck, however long after the page
    // came to hear it - and only at a bar line: the beats inside the bar are
    // the pulse's own, or there would be no pulse to play against at all.
    expect(rig.metronome.advanceSubdivisions(2).map((tick) => tick.scheduledTimeMs)).toEqual([6_000, 7_000]);
    const inside = rig.controller.session?.currentStep;
    for (const midi of inside?.expectedMidi ?? []) {
      rig.midi.noteOn(midi, 7_000);
    }

    expect(rig.metronome.nextTickIndex).toBeGreaterThan(0);
  });

  it('leaves the pulse alone in a frame that keeps its own time', async () => {
    // There the reader is following the pulse rather than the other way about,
    // so there is nothing to bring back and moving it would move the music.
    const rig = createController(true);
    await rig.controller.openScore(longExercise({ bars: 3, tempoBpm: 60 }));
    rig.controller.updateSettings({
      modeId: FLOW_MODE_ID,
      countInBars: 0,
      clickWhen: 'with-my-bars', clickOn: true,
      clickPattern: 'pulse',
    });
    rig.controller.start();

    // Right through the first bar line and a little past it.
    rig.metronome.advanceSubdivisions(6);

    expect(rig.metronome.nextTickIndex).toBeGreaterThan(4);
  });

  it('is not put back by a bar the reader had nothing to play in', async () => {
    // A step that was nobody's to play is not a downbeat anybody gave, so there
    // is no moment in it to put the pulse back on. Read off the plan and not
    // off the count: both a given downbeat and a skipped one would leave the
    // count at nought, and what tells them apart is which bar the pulse was
    // told it had.
    const base = twoBarExercise({ tempoBpm: 60 });
    const bassAloneInBarTwo: Exercise = {
      ...base,
      staves: [
        {
          staffNumber: 1,
          voice: 1,
          clef: 'treble',
          clefChanges: [],
          measures: [
            bar(noteEntry(p('C4'), Duration.WHOLE)),
            bar(restEntry(Duration.WHOLE)),
            bar(noteEntry(p('E4'), Duration.WHOLE)),
          ],
        },
        {
          staffNumber: 2,
          voice: 2,
          clef: 'bass',
          clefChanges: [],
          measures: [
            bar(noteEntry(p('C3'), Duration.WHOLE)),
            bar(noteEntry(p('G2'), Duration.WHOLE)),
            bar(noteEntry(p('C3'), Duration.WHOLE)),
          ],
        },
      ],
    };
    const rig = createController(true);
    await rig.controller.openScore(bassAloneInBarTwo);
    rig.controller.updateSettings({
      modeId: new WaitMode().id,
      handStaff: 1,
      countInBars: 0,
      clickWhen: 'with-my-bars', clickOn: true,
      clickPattern: 'pulse',
    });
    rig.controller.start();
    rig.metronome.advanceSubdivisions(1);

    // Their own downbeat, which takes the pulse; the second bar is the other
    // hand's alone and is walked past inside the same press.
    for (const midi of rig.controller.session?.currentStep?.expectedMidi ?? []) {
      rig.midi.noteOn(midi, 0);
    }

    // The pulse was given the bar the reader began, and no further.
    const cfg = rig.metronome.currentConfig;
    expect(cfg.endsAtTicks).toBe(Duration.QUARTER.ticks * 4);
  });

  it('leaves the pulse alone where the click was not asked to come back', async () => {
    // The other two answers are untouched: one is strict time and the other is
    // no pulse at all, and neither is a thing to be put back.
    const rig = createController(true);
    await rig.controller.openScore(longExercise({ bars: 3, tempoBpm: 60 }));
    rig.controller.updateSettings({
      modeId: new WaitMode().id,
      countInBars: 0,
      clickWhen: 'always', clickOn: true,
      clickPattern: 'pulse',
    });
    rig.controller.start();
    rig.metronome.advanceSubdivisions(3);
    for (let beat = 0; beat < 5; beat += 1) {
      const step = rig.controller.session?.currentStep;
      for (const midi of step?.expectedMidi ?? []) {
        rig.midi.noteOn(midi, beat * 1_000);
      }
    }

    // Still counting on: strict time never went back to anybody.
    expect(rig.metronome.nextTickIndex).toBeGreaterThan(0);
  });


  it('leaves a frame that keeps time out of the waiting frame\u2019s machinery', async () => {
    // His, of the work on the waiting frame's picture: "Треба зробити це
    // separate щоб якщо ми фіксимо wait for notes режим - то це не пошкодить
    // іншим режимам". It already is, and this is the seam that makes it so: a
    // frame with a pulse never reaches the placing of clicks at all, so nothing
    // there is owed from the entry before it, nothing is taken back for being
    // overtaken, and no waiting is written down outright. The section a gated
    // bar draws still comes from the pair of beats its gate leaves, which is
    // where it came from before any of this.
    const { controller, midi, metronome, clock } = await readingTheTreble();
    controller.updateSettings({ modeId: BAR_MODE_ID, countInBars: 0 });
    const session = controller.start();
    metronome.advanceSubdivisions(1);
    midi.noteOn(MIDI.C4, clock.now());
    // To the bar line, and then seven tenths of a second of not giving it.
    metronome.advanceToTicks(4 * Duration.QUARTER.ticks);
    clock.advance(700);
    midi.noteOn(MIDI.G4, clock.now());
    // The beat the reader has just given is written by the tick that carries
    // it, so the pair is only in the picture once that tick has been delivered.
    metronome.advanceSubdivisions(1);

    const played = session?.roll ?? emptyRoll();
    expect(played.rushes).toEqual([]);
    // And the gate's own pair is still there, still saying how long it waited.
    // Read off the *length* of it: this asserted only that a pair existed, and
    // the pair it was finding was two beats at the very start of the run at one
    // moment - a wait of no width, which says nothing about a gate at all.
    expect(theWaits(played).map((wait) => wait.untilMs - wait.fromMs)).toEqual([700]);
  });

  describe('on the beat, under a pulse', () => {
    /**
     * Treble: C4 | rest, D4, E4 (half). Bass: C3 | G2, D3, C3 (half). The
     * second bar opens on the bass alone, so where the music waits at bar
     * lines it waits at the D, the first note in it the treble owes.
     */
    function aBarThatOpensOnTheBass(): Exercise {
      const base = twoBarExercise({ tempoBpm: 60 });
      return {
        ...base,
        id: 'fixture-bar-opens-on-the-bass',
        staves: [
          {
            staffNumber: 1,
            voice: 1,
            clef: 'treble',
            clefChanges: [],
            measures: [
              bar(noteEntry(p('C4'), Duration.WHOLE)),
              bar(restEntry(Duration.QUARTER), noteEntry(p('D4'), Duration.QUARTER), noteEntry(p('E4'), Duration.HALF)),
            ],
          },
          {
            staffNumber: 2,
            voice: 2,
            clef: 'bass',
            clefChanges: [],
            measures: [
              bar(noteEntry(p('C3'), Duration.WHOLE)),
              bar(noteEntry(p('G2'), Duration.QUARTER), noteEntry(p('D3'), Duration.QUARTER), noteEntry(p('C3'), Duration.HALF)),
            ],
          },
        ],
      };
    }

    /** Places ticks ahead of their being heard until one stands at a place in the plan. */
    function placeUntil(metronome: ManualMetronome, positionTicks: number): MetronomeTick[] {
      const placed: MetronomeTick[] = [];
      while (placed.at(-1)?.positionTicks !== positionTicks) {
        const [next] = metronome.placeAhead(1);
        if (next === undefined) {
          throw new Error('The pulse never got there.');
        }
        placed.push(next);
      }
      return placed;
    }

    it('lays the other hand on the click it sounds with, as the click is placed', async () => {
      // Sounded as each step was entered - when its beat was already being
      // heard - the other hand came the device's delay after the click and
      // the reader playing to it.
      const { controller, metronome, instrument } = await readingTheTreble();
      controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 1 });
      controller.start();
      const quarter = Duration.QUARTER.ticks;

      const first = placeUntil(metronome, 4 * quarter).at(-1);
      expect(controller.session?.status).toBe('counting-in');
      expect(instrument.played.filter((note) => note.midi === MIDI.C3).map((note) => note.atMs)).toEqual([
        first?.scheduledTimeMs,
      ]);

      const second = placeUntil(metronome, 8 * quarter).at(-1);
      expect(instrument.played.filter((note) => note.midi === MIDI.G2).map((note) => note.atMs)).toEqual([
        second?.scheduledTimeMs,
      ]);

      // Heard, each is sounded once.
      metronome.advanceSubdivisions(16);
      expect(sounded(instrument).filter((midi) => midi === MIDI.C3)).toHaveLength(1);
      expect(sounded(instrument).filter((midi) => midi === MIDI.G2)).toHaveLength(1);
    });

    it('lays a bar that opens on the other hand alone, and stops at the first note in it the reader owes', async () => {
      const rig = createController(true);
      await rig.controller.openScore(aBarThatOpensOnTheBass());
      rig.controller.updateSettings({ handStaff: 1, hearTheOtherHand: true, modeId: BAR_MODE_ID, countInBars: 0 });
      rig.controller.start();
      rig.metronome.advanceSubdivisions(1);
      rig.midi.noteOn(MIDI.C4, rig.clock.now());
      const quarter = Duration.QUARTER.ticks;

      const placed = placeUntil(rig.metronome, 4 * quarter + 2 * quarter);
      const opening = placed.find((tick) => tick.positionTicks === 4 * quarter);

      // The G the pulse reaches by itself, on its click; not the D under the
      // reader's first note of the bar, nor anything after it.
      expect(rig.instrument.played.filter((note) => note.midi === MIDI.G2).map((note) => note.atMs)).toEqual([
        opening?.scheduledTimeMs,
      ]);
      expect(sounded(rig.instrument)).not.toContain(MIDI.D3);
      expect(sounded(rig.instrument).filter((midi) => midi === MIDI.C3)).toHaveLength(1);

      // Heard up to the D, where the bar stands - the pulse began again at
      // the reader's C, so from nought; given its beat, it begins again from
      // the press, and the C under the reader's E - a note of theirs that is
      // not the bar's first - is laid on its click.
      rig.metronome.advanceSubdivisions(6);
      expect(rig.controller.session?.waitingAtTheBarLine).toBe(true);
      rig.midi.noteOn(MIDI.D4, rig.clock.now());
      const third = placeUntil(rig.metronome, quarter).at(-1);
      expect(rig.instrument.played.filter((note) => note.midi === MIDI.C3).map((note) => note.atMs)).toEqual([
        0,
        third?.scheduledTimeMs,
      ]);
    });

    it('lays nothing where the other hand is not to be heard', async () => {
      const { controller, metronome, instrument } = await readingTheTreble();
      controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 1, hearTheOtherHand: false });
      controller.start();

      placeUntil(metronome, 8 * Duration.QUARTER.ticks);

      expect(instrument.played).toEqual([]);
    });

    it('lays a note that falls between two clicks where the grid is too fine to tick on every one', async () => {
      // Fives, sevens and thirty-seconds in one bar ask for more ticks to the
      // beat than the loop is ever run at, so a note of the fives falls
      // between two of them: laid by the one before it, at its own moment.
      const quintuplet = Duration.of('16th', 0, { actual: 5, normal: 4 });
      const septuplet = Duration.of('16th', 0, { actual: 7, normal: 4 });
      const thirtySecond = Duration.of('32nd');
      const base = twoBarExercise({ tempoBpm: 60 });
      const exercise: Exercise = {
        ...base,
        id: 'fixture-a-grid-too-fine',
        staves: [
          {
            staffNumber: 1,
            voice: 1,
            clef: 'treble',
            clefChanges: [],
            measures: [bar(noteEntry(p('C4'), Duration.WHOLE)), bar(noteEntry(p('D4'), Duration.WHOLE))],
          },
          {
            staffNumber: 2,
            voice: 2,
            clef: 'bass',
            clefChanges: [],
            measures: [
              bar(
                ...['C3', 'D3', 'E3', 'F3', 'G3'].map((name) => noteEntry(p(name), quintuplet)),
                ...['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3'].map((name) => noteEntry(p(name), septuplet)),
                ...['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4'].map((name) => noteEntry(p(name), thirtySecond)),
                noteEntry(p('C3'), Duration.QUARTER),
              ),
              bar(noteEntry(p('G2'), Duration.WHOLE)),
            ],
          },
        ],
      };
      const rig = createController(true);
      await rig.controller.openScore(exercise);
      rig.controller.updateSettings({ handStaff: 1, hearTheOtherHand: true, modeId: FLOW_MODE_ID, countInBars: 1 });
      rig.controller.start();
      const quarter = Duration.QUARTER.ticks;
      const placed = placeUntil(rig.metronome, 4 * quarter + quarter / 2);
      const music = placed.find((tick) => tick.positionTicks === 4 * quarter);

      // The D of the fives, a fifth of a beat in: two hundred milliseconds.
      expect((quarter / 5) % (placed[1]?.positionTicks ?? 1)).not.toBe(0);
      const d = rig.instrument.played.find((note) => note.midi === MIDI.D3);
      expect(d?.atMs).toBeCloseTo((music?.scheduledTimeMs ?? -1) + 200, 6);
    });

    it('forgets what a run laid ahead when it ends, so the next run sounds it', async () => {
      // Laid in one run and never reached, a step was still counted as laid
      // in the next - where, given by the reader at a bar line, it was never
      // sounded at all.
      const { controller, metronome, midi, clock, instrument } = await readingTheTreble();
      controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
      controller.start();
      metronome.advanceSubdivisions(1);
      placeUntil(metronome, 4 * Duration.QUARTER.ticks);
      expect(sounded(instrument)).toContain(MIDI.G2);
      controller.stop();

      controller.updateSettings({ modeId: BAR_MODE_ID });
      controller.start();
      metronome.advanceSubdivisions(1);
      midi.noteOn(MIDI.C4, clock.now());
      metronome.advanceToTicks(4 * Duration.QUARTER.ticks);
      const before = instrument.played.length;
      midi.noteOn(MIDI.G4, clock.now());

      expect(instrument.played.slice(before).map((note) => note.midi)).toContain(MIDI.G2);
    });

    it('leaves the step a pulse begun by the reader starts on to sound with their key', async () => {
      const { controller, metronome, midi, clock } = await readingTheTreble();
      controller.updateSettings({ modeId: BAR_MODE_ID, countInBars: 0 });
      const session = controller.start();
      const placedSteps: number[] = [];
      session?.events.on('musicPlaced', ({ steps }) => {
        placedSteps.push(...steps.map((step) => step.stepIndex));
      });
      metronome.advanceSubdivisions(1);
      midi.noteOn(MIDI.C4, clock.now());
      metronome.advanceToTicks(4 * Duration.QUARTER.ticks);
      placedSteps.length = 0;
      const downbeat = controller.session?.currentStep?.index;

      midi.noteOn(MIDI.G4, clock.now());

      expect(downbeat).toBeDefined();
      expect(placedSteps).not.toContain(downbeat);
    });

    it('lays nothing the reader owes where the music waits at every note', async () => {
      const { controller, metronome, midi, clock } = await readingTheTreble();
      controller.updateSettings({ modeId: NOTE_MODE_ID, countInBars: 0 });
      const session = controller.start();
      const placedSteps: number[] = [];
      session?.events.on('musicPlaced', ({ steps }) => {
        placedSteps.push(...steps.map((step) => step.stepIndex));
      });
      metronome.advanceSubdivisions(1);
      midi.noteOn(MIDI.C4, clock.now());

      metronome.placeAhead(16);

      // Every step of this treble is the reader's.
      expect(placedSteps).toEqual([]);
    });

    it('takes back what was laid ahead when the run is held, and sounds it again as the bar is played again', async () => {
      const { controller, metronome, instrument } = await readingTheTreble();
      controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
      controller.start();
      metronome.advanceSubdivisions(1);
      const quarter = Duration.QUARTER.ticks;
      // The second bar's bass laid, and not yet begun.
      placeUntil(metronome, 4 * quarter);
      const laid = instrument.played.find((note) => note.midi === MIDI.G2);
      expect(laid).toBeDefined();

      controller.pause();

      expect(instrument.heard).not.toContain(laid);

      // Picked up from the top of the bar it was held in, and on to the
      // second bar again: its bass is laid again, rather than counted as done.
      controller.resume();
      const before = instrument.played.length;
      metronome.placeAhead(8);
      expect(instrument.played.slice(before).map((note) => note.midi)).toContain(MIDI.G2);
    });
  });

  it('holds the other hand at a bar line until the reader gives the beat', async () => {
    // His: "ліва рука на старті бару грається одразу не чекаючи на мене".
    // Under a pulse the step is entered when the beat falls, so the
    // accompaniment sounds with it - but where a mode gates at bar lines the
    // step is entered *at* the line and the bar then waits there. Sounding
    // then is answering a note nobody has struck.
    const { controller, instrument, midi, metronome, clock } = await readingTheTreble();
    controller.updateSettings({ modeId: BAR_MODE_ID, countInBars: 0 });
    controller.start();
    // Through the gate at the first note, so the run is properly going.
    metronome.advanceSubdivisions(1);
    midi.noteOn(MIDI.C4, clock.now());
    const beforeTheLine = sounded(instrument).length;

    // To the bar line, where the next bar's step is entered and waits.
    metronome.advanceToTicks(4 * Duration.QUARTER.ticks);

    expect(sounded(instrument)).toHaveLength(beforeTheLine);

    // Given its beat, the bar begins and the other hand comes in with it.
    midi.noteOn(MIDI.G4, clock.now());

    expect(sounded(instrument).length).toBeGreaterThan(beforeTheLine);
  });

  it('holds the other hand at every note until the reader plays it, where every note waits', async () => {
    // His, asking for the frame: "продивись щоб hear other hand випадково не
    // гралась". The music stands at a note the reader has not met, and the
    // other hand with it; it comes in with the press.
    const { controller, instrument, midi, metronome, clock } = await readingTheTreble();
    controller.updateSettings({ modeId: NOTE_MODE_ID, countInBars: 0 });
    controller.start();
    metronome.advanceSubdivisions(1);

    // The first note's bass waits for the first note.
    expect(sounded(instrument)).toEqual([]);
    midi.noteOn(MIDI.C4, clock.now());
    expect(sounded(instrument)).toEqual([MIDI.C3]);

    // The rest of the bar met on its beats, which reaches the second bar's
    // chord: its bass is not heard before the treble is.
    for (const note of [MIDI.D4, MIDI.E4, MIDI.F4]) {
      metronome.advanceSubdivisions(4);
      midi.noteOn(note, clock.now());
    }
    metronome.advanceSubdivisions(4);
    const atTheChord = sounded(instrument).length;
    // Standing there, however long it stands.
    metronome.advanceSubdivisions(8);
    clock.advance(2_000);

    expect(sounded(instrument)).toHaveLength(atTheChord);

    midi.noteOn(MIDI.G4, clock.now());

    expect(sounded(instrument).slice(atTheChord)).toEqual(
      expect.arrayContaining([MIDI.G2, MIDI.D3]),
    );
  });

  it('plays the piece instead of beginning a run, in the listening frame', async () => {
    // His: Start replaces playback. There is no run to begin where the
    // machine does the playing, so the one button reaches for the
    // performance that has always existed.
    const { controller } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ modeId: LISTEN_MODE_ID });

    const session = controller.start();

    // No session at all, and a performance under way instead.
    expect(session).toBeNull();
    expect(controller.session).toBeNull();
    expect(controller.isListening).toBe(true);
  });

  it('is still the frame the reader left the app in', async () => {
    // It is not in the mode registry - nothing about it is a practice mode -
    // so the restoring code had to be told, or a reader who shut the app
    // watching the machine play came back to a run waiting for them.
    const { controller } = createController(true, undefined, { modeId: LISTEN_MODE_ID });

    expect(controller.settings.modeId).toBe(LISTEN_MODE_ID);
    expect(controller.machinePlays).toBe(true);
  });

  it('begins nothing when the opening chord is played where the machine plays', async () => {
    // Listening for it there reached for a practice mode the frame is not,
    // and threw from inside the keyboard's listener.
    const { controller, midi, clock } = createController(true, undefined, {
      immediateStart: true,
      modeId: LISTEN_MODE_ID,
    });
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    const opening = controller.currentTimeline?.at(0)?.expectedMidi ?? [];
    expect(opening.length).toBeGreaterThan(0);

    expect(controller.waitingForTheOpening).toBe(false);
    expect(controller.openingRefusedWhileTheMachinePlays).toBe(true);
    expect(() => {
      for (const key of opening) {
        midi.noteOn(key, clock.now());
      }
    }).not.toThrow();
    expect(controller.session).toBeNull();
    expect(controller.isListening).toBe(false);

    // Said only while nothing plays in it, and only where it was asked for.
    controller.start();
    expect(controller.isListening).toBe(true);
    expect(controller.openingRefusedWhileTheMachinePlays).toBe(false);
    controller.stop();
    expect(controller.openingRefusedWhileTheMachinePlays).toBe(true);
    controller.updateSettings({ immediateStart: false });
    expect(controller.openingRefusedWhileTheMachinePlays).toBe(false);
    controller.updateSettings({ immediateStart: true, modeId: FLOW_MODE_ID });
    expect(controller.openingRefusedWhileTheMachinePlays).toBe(false);
  });

  describe('free play', () => {
    it('begins nothing, by the button or by playing the opening, even when playing is how runs start', async () => {
      // A press in free play is the reader playing, never the opening of a
      // run - and the opening chord is exactly what a reader idly playing
      // the piece in front of them is most likely to play.
      const { controller, midi, clock } = createController(true, undefined, {
        immediateStart: true,
        modeId: FREE_PLAY_MODE_ID,
      });
      await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      const opening = controller.currentTimeline?.at(0)?.expectedMidi ?? [];
      expect(opening.length).toBeGreaterThan(0);

      for (const key of opening) {
        midi.noteOn(key, clock.now());
      }
      expect(controller.session).toBeNull();
      expect(controller.start()).toBeNull();
      expect(controller.session).toBeNull();
      expect(controller.isListening).toBe(false);

      // And the same opening, the moment the frame is one a run is played in.
      for (const key of opening) {
        midi.noteOff(key, clock.now());
      }
      controller.updateSettings({ modeId: FLOW_MODE_ID });
      for (const key of opening) {
        midi.noteOn(key, clock.now());
      }
      expect(controller.session).not.toBeNull();
    });

    it('hears no key once the controller has been let go of', async () => {
      const { controller, midi, clock } = createController(true, undefined, { modeId: FREE_PLAY_MODE_ID });
      await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      midi.noteOn(60, clock.now());
      expect(controller.freePlay.keysDown).toEqual([60]);

      controller.dispose();
      midi.noteOn(64, clock.now());
      expect(controller.freePlay.keysDown).toEqual([60]);
    });

    it('keeps what is played, at the moments it was heard, and says each time something went down or up', async () => {
      const { controller, midi, clock } = createController(true, undefined, { modeId: FREE_PLAY_MODE_ID });
      let told = 0;
      controller.events.on('freePlayed', () => {
        told += 1;
      });
      const at = clock.now();

      // Stamped by the keyboard on a clock of its own, a minute away: what is
      // drawn is drawn at the moment the page heard it.
      midi.noteOn(60, at - 60_000);
      midi.pedal(true, at);
      clock.advance(400);
      midi.noteOff(60, at + 400);
      midi.noteOn(64, at + 400);
      clock.advance(100);

      expect(told).toBe(4);
      expect(controller.freePlay.keysDown).toEqual([64]);
      expect(controller.freePlay.pedalDown).toBe(true);
      expect(controller.freePlay.pressesBetween(at - 1000, at + 1000)).toEqual([
        { midi: 60, fromMs: at, untilMs: at + 400 },
        { midi: 64, fromMs: at + 400, untilMs: at + 500 },
      ]);
      expect(controller.freePlay.pedalBetween(at - 1000, at + 1000)).toEqual([{ fromMs: at, untilMs: at + 500 }]);
      expect(controller.freePlay.anythingSince(at + 10_000)).toBe(true);
    });

    it('hears nothing in any other frame, and lets go of what was played on leaving', async () => {
      const { controller, midi, clock } = createController(true, undefined, { modeId: FREE_PLAY_MODE_ID });
      midi.noteOn(60, clock.now());
      let told = 0;
      controller.events.on('freePlayed', () => {
        told += 1;
      });

      controller.updateSettings({ modeId: FLOW_MODE_ID });

      // Leaving says so once, since what was lit has gone.
      expect(told).toBe(1);
      expect(controller.freePlay.keysDown).toEqual([]);
      expect(controller.freePlay.anythingSince(Number.NEGATIVE_INFINITY)).toBe(false);
      midi.noteOn(62, clock.now());
      expect(controller.freePlay.keysDown).toEqual([]);
      expect(told).toBe(1);

      // Back in, it hears again, from an empty keyboard.
      controller.updateSettings({ modeId: FREE_PLAY_MODE_ID });
      midi.noteOn(65, clock.now());
      expect(controller.freePlay.keysDown).toEqual([65]);
    });

    it('names the chord the keys held make, spelled as the page spells its black keys', async () => {
      const { controller, midi, clock } = createController(true, undefined, { modeId: FREE_PLAY_MODE_ID });
      expect(controller.freePlay.chord).toBeNull();

      // With nothing on the page, as chord charts spell it.
      for (const key of [58, 62, 65]) {
        midi.noteOn(key, clock.now());
      }
      expect(controller.freePlay.chord).toBe('B♭');
      midi.noteOn(68, clock.now());
      expect(controller.freePlay.chord).toBe('B♭7');

      // A page in a sharp key spells the same keys with sharps.
      await controller.openScore(twoBarExercise({ key: KeySignature.major(5) }));
      expect(controller.freePlay.chord).toBe('A♯7');

      for (const key of [58, 62, 65, 68]) {
        midi.noteOff(key, clock.now());
      }
      expect(controller.freePlay.chord).toBeNull();
    });

    it('is still the frame the reader left the app in, and keeps no time', () => {
      // Not a practice mode, so asking the registry about it would throw.
      const { controller } = createController(true, undefined, { modeId: FREE_PLAY_MODE_ID });

      expect(controller.settings.modeId).toBe(FREE_PLAY_MODE_ID);
      expect(controller.freePlay.isTheFrame).toBe(true);
      expect(controller.machinePlays).toBe(false);
      controller.updateSettings({ clickOn: false, countInBars: 0 });
      expect(controller.needsTheAudioClock).toBe(false);
    });
  });

  it('waits for the reader before answering them', async () => {
    // Nothing keeps time in this mode but the reader, so an accompaniment
    // that had already gone would be answering a note nobody had struck.
    const { controller, instrument } = await readingTheTreble();

    controller.start();

    expect(instrument.played).toEqual([]);
  });

  it('sounds the other hand as the reader reaches each step', async () => {
    // Practising one hand against silence is practising something the piece
    // never asks for: the part only means what it means against the other.
    const { controller, midi, instrument, clock } = await readingTheTreble();
    const first = controller.currentTimeline?.at(0);
    const left = (first?.notes ?? []).filter((note) => note.staffNumber === 2).map((n) => n.midi);
    const right = (first?.notes ?? []).filter((note) => note.staffNumber === 1).map((n) => n.midi);
    expect(left.length).toBeGreaterThan(0);
    expect(right.length).toBeGreaterThan(0);
    controller.start();

    for (const midiNote of right) {
      midi.noteOn(midiNote, clock.now());
    }

    // The hand being read is the reader's to play; the other one answers.
    for (const midiNote of left) {
      expect(sounded(instrument)).toContain(midiNote);
    }
    for (const midiNote of right) {
      expect(sounded(instrument)).not.toContain(midiNote);
    }
  });

  it('goes on in time while the reader holds out the beat', async () => {
    // His correction, and the whole point: in this mode the music must go on
    // *in rhythm* while he holds a long note out to his next entry. The mode
    // reaches every step he owes nothing on the instant it can, so played as
    // they were reached the whole phrase between two entries arrived as one
    // cluster with no rhythm in it.
    const { controller, midi, instrument, clock } = await readingTheTreble();
    // Reading the bass instead: it holds a whole note under a treble that
    // plays four quarters, so three of those quarters are his to wait through.
    controller.updateSettings({ handStaff: 2 });
    controller.start();
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());

    // A quarter apart at sixty beats, counted from the moment he played -
    // not from when the run began, and not all at once.
    expect(instrument.played.map((note) => note.atMs)).toEqual([5_000, 6_000, 7_000, 8_000]);
  });

  it('counts from the key going down, not from hearing about it', async () => {
    // Those are as far apart as a press takes to arrive, and the whole phrase
    // after it came out that much late - which is what a reader feels as lag.
    const { controller, midi, instrument, clock } = await readingTheTreble();
    controller.updateSettings({ handStaff: 2 });
    controller.start();
    clock.set(5_000);

    // The key went down 80 ms ago; the page is only hearing about it now.
    midi.noteOn(p('C3').midi, 4_920);

    expect(instrument.played.map((note) => note.atMs)).toEqual([4_920, 5_920, 6_920, 7_920]);
  });

  it('strikes a key the other hand writes in two voices once', async () => {
    // A unison in the accompaniment is one key, as it is in the reader's own
    // hand and in a playback. Struck twice it knocks.
    const base = twoBarExercise({ tempoBpm: 60 });
    const doubled = {
      ...base,
      staves: [
        ...base.staves,
        {
          staffNumber: 2,
          voice: 3,
          clef: 'bass' as const,
          clefChanges: [],
          measures: [
            bar(noteEntry(p('C3'), Duration.HALF), restEntry(Duration.HALF)),
            bar(restEntry(Duration.WHOLE)),
          ],
        },
      ],
    };
    const rig = createController(true);
    await rig.controller.openScore(doubled);
    rig.controller.updateSettings({ handStaff: 1, hearTheOtherHand: true, modeId: WAIT_MODE_ID });
    rig.controller.start();

    rig.midi.noteOn(p('C4').midi, rig.clock.now());

    expect(rig.instrument.played.filter((each) => each.midi === p('C3').midi)).toHaveLength(1);
    // For the whole note, the longer of the two.
    expect(rig.instrument.stopped.find((each) => each.midi === p('C3').midi)?.atMs).toBe(4_000);
  });

  it('takes back the rest of the other hand when the reader comes in ahead of it', async () => {
    // The bass walks four quarters under a held treble note. Coming into the
    // next bar after two of them, the other two were still to sound - and the
    // next bar's bass sounded with them: two of the other hand at once.
    const rig = createController(true);
    await rig.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 60 }));
    rig.controller.updateSettings({ handStaff: 1, hearTheOtherHand: true, modeId: WAIT_MODE_ID });
    const overtaken = vi.fn();
    rig.controller.events.on('otherHandOvertaken', overtaken);
    rig.controller.start();
    rig.midi.noteOn(p('C4').midi, rig.clock.now());

    rig.clock.set(1_500);
    rig.midi.noteOn(p('D4').midi, rig.clock.now());

    expect(rig.instrument.heard.map((note) => [note.midi, note.atMs])).toEqual([
      [p('C3').midi, 0],
      [p('D3').midi, 1_000],
      [p('G2').midi, 1_500],
    ]);
    expect(overtaken).toHaveBeenCalledWith({ atMs: 1_500 });
  });

  it('takes back what the other hand laid out when the run is walked away from, stopped or begun again', async () => {
    // The bass walks four quarters under a held treble note, laid out as
    // the reader plays it. Left a second and a half in, the two quarters to
    // come played on without them - into the next run, through its waiting
    // for the first chord.
    for (const how of ['stopped', 'begun again'] as const) {
      const rig = createController(true);
      await rig.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 60 }));
      rig.controller.updateSettings({ handStaff: 1, hearTheOtherHand: true, modeId: WAIT_MODE_ID });
      rig.controller.start();
      rig.midi.noteOn(p('C4').midi, rig.clock.now());
      rig.clock.set(1_500);
      if (how === 'stopped') {
        rig.controller.stop();
        expect(rig.controller.session?.status).toBe('aborted');
      } else {
        rig.controller.start();
      }
      expect(rig.instrument.heard.map((note) => [note.midi, note.atMs]), how).toEqual([
        [p('C3').midi, 0],
        [p('D3').midi, 1_000],
      ]);
      // Taken back once: begun again, nothing is left over to take back.
      rig.clock.set(2_500);
      rig.controller.start();
      expect(rig.instrument.takenBackFrom, how).toEqual([1_500]);
    }
    // Where it laid nothing out, it takes nothing back: whatever else the instrument has to sound is not its.
    const rig = createController(true);
    await rig.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 60 }));
    rig.controller.updateSettings({ handStaff: 1, hearTheOtherHand: true, modeId: WAIT_MODE_ID });
    rig.controller.start();
    rig.controller.start();
    rig.controller.stop();
    expect(rig.instrument.takenBackFrom).toEqual([]);
  });

  it('takes back what the other hand laid out when the run is paused, and lays it again from where the reader picks up', async () => {
    // The walking bass, held a second and a half in: the two quarters still
    // to come played on into the pause.
    const rig = createController(true);
    await rig.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 60 }));
    rig.controller.updateSettings({ handStaff: 1, hearTheOtherHand: true, modeId: WAIT_MODE_ID });
    rig.controller.start();
    rig.midi.noteOn(p('C4').midi, rig.clock.now());
    rig.clock.set(1_500);
    rig.controller.pause();
    expect(rig.controller.session?.status).toBe('paused');
    expect(rig.instrument.heard.map((note) => [note.midi, note.atMs])).toEqual([
      [p('C3').midi, 0],
      [p('D3').midi, 1_000],
    ]);
    // Picked up at the next note, the other hand comes in with it, and nothing is taken back twice.
    rig.clock.set(5_000);
    rig.controller.resume();
    rig.midi.noteOn(p('D4').midi, rig.clock.now());
    expect(rig.instrument.heard.map((note) => [note.midi, note.atMs])).toEqual([
      [p('C3').midi, 0],
      [p('D3').midi, 1_000],
      [p('G2').midi, 5_000],
    ]);
    expect(rig.instrument.takenBackFrom).toEqual([1_500]);
  });

  it('lets the end of the piece after the last note owed sound, until a run begins', async () => {
    // One bar: the reader's bass a whole note, the treble four quarters over
    // it. Their note is the last they owe, so the run is over at once, and
    // what the treble has still to play is the end of the piece.
    const rig = createController(true);
    const base = twoBarExercise({ tempoBpm: 60 });
    await rig.controller.openScore({ ...base, staves: base.staves.map((staff) => ({ ...staff, measures: staff.measures.slice(0, 1) })) });
    rig.controller.updateSettings({ handStaff: 2, hearTheOtherHand: true, modeId: WAIT_MODE_ID, immediateStart: true });
    const session = rig.controller.start();
    // The bass's whole note, the reader's opening chord.
    const opening = [p('C3').midi];
    expect(session?.currentStep?.expectedMidi).toContain(p('C3').midi);
    rig.clock.set(4_000);
    for (const key of opening) {
      rig.midi.noteOn(key, rig.clock.now());
      rig.midi.noteOff(key, rig.clock.now() + 100);
    }
    expect(session?.status).toBe('completed');
    const atTheEnd = rig.instrument.heard.map((note) => note.atMs);
    expect(atTheEnd).toEqual([4_000, 5_000, 6_000, 7_000]);
    // Begun again by its first chord a second and a half on: the quarters still to come are taken back.
    rig.clock.set(5_500);
    for (const key of opening) {
      rig.midi.noteOn(key, rig.clock.now());
    }
    expect(rig.controller.session).not.toBe(session);
    expect(rig.instrument.heard.map((note) => note.atMs).filter((atMs) => (atMs ?? 0) < 5_500)).toEqual([4_000, 5_000]);
    expect(rig.instrument.heard.map((note) => note.atMs)).not.toContain(6_000);
    expect(rig.instrument.heard.map((note) => note.atMs)).not.toContain(7_000);
  });

  it('takes nothing back from a reader who comes in after the other hand', async () => {
    const rig = createController(true);
    await rig.controller.openScore(oneHandWalksUnderAHeldNote({ tempoBpm: 60 }));
    rig.controller.updateSettings({ handStaff: 1, hearTheOtherHand: true, modeId: WAIT_MODE_ID });
    const overtaken = vi.fn();
    rig.controller.events.on('otherHandOvertaken', overtaken);
    rig.controller.start();
    rig.midi.noteOn(p('C4').midi, rig.clock.now());

    rig.clock.set(4_200);
    rig.midi.noteOn(p('D4').midi, rig.clock.now());

    expect(rig.instrument.heard.map((note) => note.midi)).toEqual(
      ['C3', 'D3', 'E3', 'F3', 'G2'].map((name) => p(name).midi),
    );
    expect(overtaken).not.toHaveBeenCalled();
  });

  it('holds each note for as long as it is written', async () => {
    const { controller, midi, instrument, clock } = await readingTheTreble();
    controller.start();

    midi.noteOn(p('C4').midi, clock.now());

    // As long as it is written and no longer: the stop is asked for at the
    // moment the note ends rather than left to the next step to cut it off.
    // At sixty beats a quarter is a second, and this bass note is a whole.
    const note = (controller.currentTimeline?.at(0)?.notes ?? []).find(
      (each) => each.staffNumber === 2,
    );
    const beats = (note?.durationTicks ?? 0) / Duration.QUARTER.ticks;
    expect(beats).toBeGreaterThan(0);
    const [held] = instrument.stopped;
    expect(held?.atMs).toBeCloseTo(beats * 1000, 5);
  });

  it('says nothing while both hands are being read', async () => {
    // There is no other hand then, and sounding one would be the trainer
    // playing the piece at the reader.
    const { controller, midi, instrument, clock } = await readingTheTreble();
    controller.updateSettings({ handStaff: null });
    controller.start();

    midi.noteOn(p('C4').midi, clock.now());

    expect(instrument.played).toEqual([]);
  });

  it('is silent until it is asked for', async () => {
    const { controller, midi, instrument, clock } = await readingTheTreble();
    controller.updateSettings({ hearTheOtherHand: false });
    controller.start();

    midi.noteOn(p('C4').midi, clock.now());

    expect(instrument.played).toEqual([]);
  });

  it('holds a press that went past the hand it is played against', async () => {
    // His: late is allowed, early is not. The accompaniment is laid a written
    // second after the reader's last press, and a note struck at once has
    // gone by it - so it is Good rather than Perfect: the right key, off its
    // moment, and drawn as one.
    const { controller, midi, renderer, clock } = await readingTheTreble();
    controller.start();

    midi.noteOn(p('C4').midi, clock.now());
    midi.noteOn(p('D4').midi, clock.now());

    expect(renderer.played.map((mark) => mark.midi)).toEqual([p('C4').midi, p('D4').midi]);
    expect(renderer.played.map((mark) => [mark.correct, mark.tier])).toEqual([
      [true, 'perfect'],
      [true, 'good'],
    ]);
  });

  it('plays on through a note struck ahead of the hand being heard', async () => {
    // The right key, off its moment: Good, not a mistake, so asked to stop at
    // a mistake the run goes on.
    const { controller, midi, clock, renderer } = await readingTheTreble();
    controller.updateSettings({ stopAtAMistake: true });
    const session = controller.start();
    const reddened = vi.spyOn(renderer, 'showTrouble');

    midi.noteOn(p('C4').midi, clock.now());
    midi.noteOn(p('D4').midi, clock.now());

    expect(session?.status).toBe('running');
    // Nor does it redden the marker, which is for a reader stuck on a note.
    expect(reddened.mock.calls.filter(([missteps]) => missteps > 0)).toEqual([]);
  });

  it('holds nothing where no other hand is sounding', async () => {
    // With the accompaniment silent there is nothing to be early against, and
    // a waiting mode's whole promise is that it does not mind how long the
    // reader takes. The setting stays on; it simply has nothing to say.
    const { controller, midi, renderer, clock } = await readingTheTreble();
    controller.updateSettings({ hearTheOtherHand: false });
    controller.start();

    midi.noteOn(p('C4').midi, clock.now());
    midi.noteOn(p('D4').midi, clock.now());

    expect(renderer.played.map((mark) => mark.correct)).toEqual([true, true]);
  });

  it('leaves it alone where the reader did not ask to be held to it', async () => {
    const { controller, midi, renderer, clock } = await readingTheTreble();
    controller.updateSettings({ rushingCounts: false });
    controller.start();

    midi.noteOn(p('C4').midi, clock.now());
    midi.noteOn(p('D4').midi, clock.now());

    expect(renderer.played.map((mark) => mark.correct)).toEqual([true, true]);
  });

  it('takes back what it was holding, and what was still to come', async () => {
    // The accompaniment is laid out ahead of the reader as far as their next
    // entry, so a run stopped in the middle of that would play on alone.
    const { controller, midi, instrument, clock } = await readingTheTreble();
    controller.start();
    midi.noteOn(p('C4').midi, clock.now());
    const scheduled = instrument.stopped.length;
    expect(scheduled).toBeGreaterThan(0);

    controller.stop();

    expect(instrument.stopped.length).toBeGreaterThan(scheduled);
    expect(instrument.stopped.some((note) => note.atMs === undefined)).toBe(true);
  });
});

describe('being reminded to rest', () => {
  /**
   * Plays a note a minute until that many minutes have gone by.
   *
   * A minute apart because the timer counts the gaps between notes: anything
   * shorter than a break is time at the keyboard, so a note a minute counts
   * the minutes exactly and costs the suite a few dozen events instead of a
   * few thousand.
   */
  function playFor(rig: ReturnType<typeof createController>, minutes: number): void {
    for (let at = 0; at <= minutes * 60_000; at += 60_000) {
      rig.midi.noteOn(60, at);
    }
  }

  it('says nothing until the reader has been at it long enough', async () => {
    const rig = createController(true, undefined, { restEveryMinutes: 30 });
    await rig.controller.loadNewExercise();
    let said = 0;
    rig.controller.events.on('restDue', () => {
      said += 1;
    });

    playFor(rig, 20);

    expect(said).toBe(0);
    expect(rig.controller.rests.sittingMs).toBe(20 * 60_000);
  });

  it('says so once the time is up and nothing is playing', async () => {
    const rig = createController(true, undefined, { restEveryMinutes: 30 });
    await rig.controller.loadNewExercise();
    const said: number[] = [];
    rig.controller.events.on('restDue', ({ sittingMs }) => {
      said.push(sittingMs);
    });

    playFor(rig, 31);

    // Once, and not once for every note played after it fell due.
    expect(said).toHaveLength(1);
    expect(said[0]).toBeGreaterThanOrEqual(30 * 60_000);
  });

  it('waits for the run to end rather than interrupting it', async () => {
    // His own note about this says the important half: never in the middle of
    // playing. A reminder that interrupts a run is one to be resented and
    // then turned off for good.
    const rig = createController(true, undefined, { restEveryMinutes: 30 });
    await rig.controller.loadNewExercise();
    let said = 0;
    rig.controller.events.on('restDue', () => {
      said += 1;
    });
    rig.controller.start();

    playFor(rig, 31);
    expect(said).toBe(0);

    rig.controller.stop();

    expect(said).toBe(1);
  });

  it('starts the clock again when the rest is taken', async () => {
    const rig = createController(true, undefined, { restEveryMinutes: 30 });
    await rig.controller.loadNewExercise();
    playFor(rig, 31);

    rig.controller.rests.taken();

    expect(rig.controller.rests.sittingMs).toBe(0);
  });

  it('lets the music go round again once the rest has been put off', async () => {
    // Reported from the tablet: the repeat button stopped working after a
    // break was offered and declined. A rest still owed holds back the things
    // that start something new - a passage going round again is one - and
    // "later" left the debt standing, so it held it back for the rest of the
    // session.
    const rig = createController(true, undefined, { restEveryMinutes: 30 });
    await rig.controller.loadNewExercise();
    playFor(rig, 31);
    expect(rig.controller.rests.isOwed).toBe(true);

    rig.controller.rests.putOff();

    expect(rig.controller.rests.isOwed).toBe(false);
  });

  it('asks again a few minutes after being put off', async () => {
    // The other half of the same line. Left said and owed, the reminder was
    // spent by the first refusal and never came back at all.
    const rig = createController(true, undefined, { restEveryMinutes: 30 });
    await rig.controller.loadNewExercise();
    const said: number[] = [];
    rig.controller.events.on('restDue', ({ sittingMs }) => {
      said.push(sittingMs);
    });
    playFor(rig, 31);
    expect(said).toHaveLength(1);

    rig.controller.rests.putOff();
    // Not at once, and not never.
    rig.midi.noteOn(60, 32 * 60_000);
    expect(said).toHaveLength(1);

    playFor(rig, 36);

    expect(said).toHaveLength(2);
    expect(said[1]).toBeGreaterThan(said[0] ?? 0);
  });

  it('waits exactly as long as the reader asked it to', async () => {
    // Three snooze buttons, and the number on the button is the answer: two
    // minutes has to mean two, or the buttons are decoration.
    const rig = createController(true, undefined, { restEveryMinutes: 30 });
    await rig.controller.loadNewExercise();
    const said: number[] = [];
    rig.controller.events.on('restDue', ({ sittingMs }) => {
      said.push(sittingMs);
    });
    playFor(rig, 31);

    rig.controller.rests.putOff(60_000);
    // Half a minute on, and it holds its tongue.
    rig.midi.noteOn(60, 31.5 * 60_000);
    expect(said).toHaveLength(1);

    // A minute and a half on, and the minute they asked for has passed.
    rig.midi.noteOn(60, 32.5 * 60_000);

    expect(said).toHaveLength(2);
  });

  it('waits a whole interval again when the rest is skipped', async () => {
    // The other answer, and the difference is the reader's to say: skipping
    // passes this one over rather than putting it off a few minutes. The
    // clock still keeps what it has - they have been sitting half an hour,
    // and skipping does not undo that - so a skip buys the interval, not the
    // half hour.
    const rig = createController(true, undefined, { restEveryMinutes: 30 });
    await rig.controller.loadNewExercise();
    const said: number[] = [];
    rig.controller.events.on('restDue', ({ sittingMs }) => {
      said.push(sittingMs);
    });
    playFor(rig, 31);

    rig.controller.rests.skipped();
    // Twenty more minutes of playing, and still nothing: a skip is worth a
    // whole interval, not a few minutes.
    for (let at = 32; at <= 50; at += 1) {
      rig.midi.noteOn(60, at * 60_000);
    }
    expect(said).toHaveLength(1);
    expect(rig.controller.rests.sittingMs).toBeGreaterThanOrEqual(50 * 60_000);

    for (let at = 51; at <= 62; at += 1) {
      rig.midi.noteOn(60, at * 60_000);
    }

    expect(said).toHaveLength(2);
  });

  it('keeps what it has when the rest is put off', async () => {
    // They have still been playing for half an hour. The next quiet moment
    // should say so again rather than start the half hour over.
    const rig = createController(true, undefined, { restEveryMinutes: 30 });
    await rig.controller.loadNewExercise();
    playFor(rig, 31);

    rig.controller.rests.putOff();

    expect(rig.controller.rests.sittingMs).toBeGreaterThanOrEqual(30 * 60_000);
  });

  it('says nothing at all when the reader has turned it off', async () => {
    const rig = createController(true, undefined, { restEveryMinutes: 0 });
    await rig.controller.loadNewExercise();
    let said = 0;
    rig.controller.events.on('restDue', () => {
      said += 1;
    });

    playFor(rig, 60);

    expect(said).toBe(0);
  });
});

describe('ruling the bars', () => {
  it('makes room in the page it prints, and keeps it out of the music', async () => {
    // The engraver is given a score with rests nobody sees in it, so the
    // beats of a bar stand at even distances. What the trainer *announces* -
    // and so what the library keeps and what anything else reads - is the
    // music, without a word of that scaffolding in it.
    const { controller, renderer } = createController();
    const announced: string[] = [];
    controller.events.on('exerciseLoaded', ({ musicXml }) => announced.push(musicXml));

    await controller.openScore(twoBarExercise());
    expect(renderer.loadedXml).not.toMatch(UNSEEN_NOTE);

    controller.updateSettings({ rhythmRuler: 'quarter' });
    await controller.reloadExercise();

    expect(renderer.loadedXml).toMatch(UNSEEN_NOTE);
    expect(announced[announced.length - 1]).not.toMatch(UNSEEN_NOTE);
  });

  it('gives the cheap page back when it is turned off again', async () => {
    // The spacers are the expensive half of this feature: on his City of
    // Tears there are 1032 of them, and they cost about 150 kB of MusicXML
    // and two seconds of engraving. Nothing on the page says whether they are
    // there, so a refactor that made them unconditional would take those two
    // seconds on every score and look exactly the same - which is the kind of
    // fault that lives for months.
    //
    // The way back is the half that is easy to break: the printing is only
    // redone when the file it would write has changed, so a ruler that stayed
    // in the printed score after being turned off would go on being paid for
    // while drawing nothing at all.
    const { controller, renderer } = createController();

    await controller.openScore(twoBarExercise());
    expect(renderer.loadedXml).not.toMatch(UNSEEN_NOTE);
    // And the drawing is asked for nothing either, rather than being handed
    // marks it would have to decide to ignore.
    expect(renderer.ruler).toEqual([]);

    controller.updateSettings({ rhythmRuler: 'quarter' });
    await controller.reloadExercise();
    expect(renderer.loadedXml).toMatch(UNSEEN_NOTE);
    expect(renderer.ruler.length).toBeGreaterThan(0);

    controller.updateSettings({ rhythmRuler: 'off' });
    await controller.reloadExercise();
    expect(renderer.loadedXml).not.toMatch(UNSEEN_NOTE);
    expect(renderer.ruler).toEqual([]);
  });

  it('rules where the metronome clicks, and moves the lines when the click changes', async () => {
    const { controller, renderer } = createController();
    await controller.openScore(twoBarExercise());

    controller.updateSettings({ rhythmRuler: 'metronome', clickPattern: 'pulse' });
    await controller.reloadExercise();
    // A ruled page, so evened out for the lines like any other.
    expect(renderer.loadedXml).toMatch(UNSEEN_NOTE);
    expect(renderer.ruler).toHaveLength(8);

    // Chosen in the drawer, or brought with the piece: no new page needed.
    controller.updateSettings({ clickPattern: 'division' });
    expect(renderer.ruler).toHaveLength(16);

    // A ruler of note values pays the click no attention.
    controller.updateSettings({ rhythmRuler: 'quarter' });
    controller.updateSettings({ clickPattern: 'subdivision' });
    expect(renderer.ruler).toHaveLength(8);
  });

  it('changes the hand a playback is sounding, without stopping it', async () => {
    // His line 76, reported from the page: the hand was read once when the
    // performance started, so a reader listening to both hands who asked for
    // one of them went on hearing both until they stopped the music - which
    // is the one thing they were trying not to do.
    const { controller, metronome, playbackInstrument } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    // The left hand's own notes, read off the fixture rather than typed out.
    const bass = new Set(
      twoBarExercise({ tempoBpm: 60 })
        .staves.filter((staff) => staff.staffNumber === 2)
        .flatMap((staff) => staff.measures)
        .flatMap((measure) => measure.entries)
        .flatMap((entry) => (entry.kind === 'note' ? entry.pitches : []))
        .map((pitch) => pitch.midi),
    );

    controller.listen();
    metronome.advanceSubdivisions(1);
    const heardBoth = playbackInstrument.played.length;
    expect(playbackInstrument.played.some((note) => bass.has(note.midi))).toBe(true);

    controller.updateSettings({ handStaff: 1 });
    metronome.advanceSubdivisions(6);

    const after = playbackInstrument.played.slice(heardBoth);
    expect(after.length).toBeGreaterThan(0);
    expect(after.some((note) => bass.has(note.midi))).toBe(false);
  });

  it('says which beats are about to pass, and when', async () => {
    // The marker on the notes stands still under a held note while the beats
    // go on passing, and that gap is where a reader loses count. Nothing in a
    // waiting mode can say those beats one at a time - the run reaches them
    // all at once - so they are promised ahead, with the moment each falls.
    const { controller, midi, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({
      handStaff: 2,
      rhythmRuler: 'quarter',
      rulerCursor: true,
    });
    const promised: { atMs: number; weight: string }[] = [];
    controller.events.on('beatsAhead', ({ beats }) => {
      for (const beat of beats) {
        promised.push({ atMs: beat.atMs, weight: beat.mark.weight });
      }
    });
    controller.start();
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());

    // The beat he played, now; then the three he will wait through, a quarter
    // apart at sixty beats.
    expect(promised).toEqual([
      { atMs: 5_000, weight: 'downbeat' },
      { atMs: 6_000, weight: 'beat' },
      { atMs: 7_000, weight: 'beat' },
      { atMs: 8_000, weight: 'beat' },
    ]);
  });

  it('runs on the grid the ruler is drawn in, not the click', async () => {
    // Reported from the page: a line was drawn at the end of the first bar of
    // Inside a House and the marker never stood on it. It was running on the
    // metronome grid: ruled in eighths with the click on the beat, it
    // skipped every line the click had no opinion about, which is most of
    // them. Two questions, answered separately by the reader.
    const { controller, midi, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({
      handStaff: 2,
      rhythmRuler: 'eighth',
      clickPattern: 'pulse',
      rulerCursor: true,
    });
    const promised: number[] = [];
    controller.events.on('beatsAhead', ({ beats }) => {
      for (const beat of beats) {
        promised.push(beat.atMs);
      }
    });
    controller.start();
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());

    // Eighths at sixty beats are half a second apart, from the line he is on
    // up to the one he comes in on - which stays his.
    expect(promised).toEqual([5_000, 5_500, 6_000, 6_500, 7_000, 7_500, 8_000, 8_500]);
  });

  it('runs the marker along it while the machine plays too', async () => {
    // Reported from the page: nothing moved along the ruler during a
    // playback. A performance goes past the session entirely, and only the
    // session was saying where the beats were.
    const { controller, metronome, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ rhythmRuler: 'quarter', rulerCursor: true });
    const promised: number[] = [];
    controller.events.on('beatsAhead', ({ beats }) => {
      for (const beat of beats) {
        promised.push(beat.mark.ticks);
      }
    });

    controller.listen();
    metronome.advanceSubdivisions(4);
    void clock;

    // The quarters of the first bar, in order, as the performance reaches
    // them - not one lump at the start and not nothing at all.
    expect(promised.length).toBeGreaterThanOrEqual(4);
    expect(promised.slice(0, 4)).toEqual([
      0,
      Duration.QUARTER.ticks,
      Duration.HALF.ticks,
      Duration.HALF.ticks + Duration.QUARTER.ticks,
    ]);
  });

  it('runs the marker along the clicks when the ruler follows the metronome', async () => {
    const { controller, metronome } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ rhythmRuler: 'metronome', clickPattern: 'division', rulerCursor: true });
    const promised: number[] = [];
    controller.events.on('beatsAhead', ({ beats }) => {
      for (const beat of beats) {
        promised.push(beat.mark.ticks);
      }
    });

    controller.listen();
    metronome.advanceSubdivisions(4);

    expect(promised.slice(0, 4)).toEqual([
      0,
      Duration.EIGHTH.ticks,
      Duration.QUARTER.ticks,
      Duration.QUARTER.ticks + Duration.EIGHTH.ticks,
    ]);
  });

  it('says nothing about beats while the reader has not asked for them', async () => {
    const { controller, midi, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, rhythmRuler: 'quarter' });
    let said = 0;
    controller.events.on('beatsAhead', () => {
      said += 1;
    });
    controller.start();

    midi.noteOn(p('C3').midi, clock.now());

    expect(said).toBe(0);
  });

  it('is the same piece, so the reader keeps their place in it', async () => {
    // Ruling the bars re-engraves the page, and a re-engraving is not new
    // music: the marker stays where it was put.
    const { controller, renderer } = createController();
    await controller.openScore(longExercise({ bars: 8 }));
    const at = controller.beginAtBar(5);
    expect(at).toBeGreaterThan(0);

    controller.updateSettings({ rhythmRuler: 'eighth' });
    await controller.reloadExercise();

    expect(controller.beginsAt).toBe(at);
    expect(renderer.cursor.position).toBe(at);
  });
});

describe('the click in a mode that waits', () => {
  it('sounds the beat the reader plays, and the ones they will not', async () => {
    // His words: the metronome sounds when he presses the keys, and where it
    // is the other hand’s turn while he rests or holds, it goes on in
    // rhythm without waiting for him.
    const { controller, midi, metronome, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    // Reading the bass, which holds a whole note under four treble quarters:
    // three of those beats are his to wait through.
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true });
    controller.start();
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());

    expect(metronome.clicks).toEqual([
      { atMs: 5_000, weight: 'downbeat' },
      { atMs: 6_000, weight: 'beat' },
      { atMs: 7_000, weight: 'beat' },
      { atMs: 8_000, weight: 'beat' },
    ]);
  });

  it('writes the beat the music had ready while it waited for him', async () => {
    // The grid of a waiting run is even, and the waiting goes into the picture
    // as a section rather than as a gap between two lines that should have been
    // a beat apart. Which needs the beat that fell due while the music stood
    // still: written, and never sounded - a click there would be the machine
    // telling him he is late, which is the opposite of a frame that waits.
    const { controller, midi, metronome, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true });
    const session = controller.start();
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());
    // A written bar is four seconds here, so the second bar fell due at nine.
    // He takes it at ten.
    clock.set(10_000);
    midi.noteOn(p('G2').midi, clock.now());
    midi.noteOn(p('D3').midi, clock.now());

    const beats = session?.roll.beats ?? [];
    expect(beats.map((beat) => beat.atMs)).toEqual([
      // The beat the music began with, which he then took five seconds to reach.
      0,
      5_000,
      6_000,
      7_000,
      8_000,
      9_000,
      10_000,
      // And the bar he has just begun, laid out ahead of him from his own entry.
      11_000,
      12_000,
      13_000,
    ]);
    // The pair a bar line's gate leaves, at the same place in the music: where
    // it fell, and where he gave it. Which is what the section is drawn from.
    expect(beats.filter((beat) => beat.positionTicks === Duration.QUARTER.ticks * 4)).toHaveLength(
      2,
    );
    expect(metronome.clicks.map((click) => click.atMs)).not.toContain(9_000);
  });

  it('keeps none of the beats laid out ahead of a run stopped before they fell', async () => {
    // Stopping takes back the clicks not yet heard, so the beats written for
    // them never happened. Kept, the picture of a run stopped a moment into a
    // long note ran on to the end of it, and a replay clicked them.
    const { controller, midi, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true });
    const session = controller.start();
    clock.set(5_000);
    midi.noteOn(p('C3').midi, clock.now());
    // The whole bar laid out ahead of him at five, six, seven and eight.
    clock.set(6_500);

    controller.stop();

    expect((session?.roll.beats ?? []).map((beat) => beat.atMs)).toEqual([0, 5_000, 6_000]);
  });

  it('keeps none laid out ahead of a pause either', async () => {
    const { controller, midi, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true });
    const session = controller.start();
    clock.set(5_000);
    midi.noteOn(p('C3').midi, clock.now());
    clock.set(6_500);

    controller.pause();

    expect((session?.roll.beats ?? []).map((beat) => beat.atMs)).toEqual([0, 5_000, 6_000]);
  });

  it('takes back the beats the reader came in ahead of', async () => {
    // Come in early and the music moves on from there, so the beats still
    // standing in the stretch he left were scheduled and never happened. Drawn,
    // they are lines at no distance from each other in a grid meant to be even.
    // His: "просто придеться скіпати одразу до наступної ноти яку я натиснув".
    const { controller, midi, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true });
    const session = controller.start();
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());
    // The whole bar laid out ahead of him at five, six, seven and eight. He
    // comes in for the second bar at six and a half, which is two and a half
    // seconds before it was due.
    clock.set(6_500);
    midi.noteOn(p('G2').midi, clock.now());
    midi.noteOn(p('D3').midi, clock.now());

    const beats = session?.roll.beats ?? [];
    // Seven and eight are gone; his own, and the bar he has just begun, remain.
    expect(beats.map((beat) => beat.atMs)).toEqual([
      0,
      5_000,
      6_000,
      6_500,
      7_500,
      8_500,
      9_500,
    ]);
    // And the arrival itself, written on its own: the beat he overtook never
    // fell, so there is no second beat at that place to measure it against.
    expect(session?.roll.rushes).toEqual([{ atMs: 6_500, byMs: 2_500 }]);
  });

  it('writes down the chord the run was begun with', async () => {
    // The only presses of a run that never come through the ordinary door: the
    // run did not exist when they were played, so nothing recorded them, and
    // they were handed straight to the mode to be judged. Judged and invisible -
    // the chord he began with was missing from the picture of the run it began.
    // His: "є інша бага при стартових нотах: їх просто нема у MIDI viewer коли я
    // починаю гру".
    const { controller, midi, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true, immediateStart: true });
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());
    clock.set(5_200);
    midi.noteOff(p('C3').midi, clock.now());

    expect(controller.session?.status).toBe('running');
    const presses = controller.session?.roll.presses ?? [];
    expect(presses.map((press) => [press.midi, press.downAtMs, press.upAtMs])).toEqual([
      [p('C3').midi, 5_000, 5_200],
    ]);
    // And with the verdict it was given, because it is written before it is
    // judged - which is the order the ordinary door uses, and the reason the
    // verdict has a press to attach itself to.
    expect(presses[0]?.verdict).toBe('correct');
  });

  it('writes its beats down even where the reader hears none', async () => {
    // Two questions, and they had been asked as one: the beats of a waiting run
    // were written only where the reader had asked to hear them, so practising
    // without a click left the picture of the run with no grid and no sections
    // at all. His, on finding it himself: "я тестував без метроному, тому і
    // лінії не малюються у цьому випадку". The roll keeps the pulse rather than
    // the volume, and always said so.
    const { controller, midi, metronome, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickOn: false });
    const session = controller.start();
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());
    // A written bar is four seconds here, so the second bar fell due at nine.
    clock.set(10_000);
    midi.noteOn(p('G2').midi, clock.now());
    midi.noteOn(p('D3').midi, clock.now());

    expect((session?.roll.beats ?? []).map((beat) => beat.atMs)).toEqual([
      0,
      5_000,
      6_000,
      7_000,
      8_000,
      9_000,
      10_000,
      11_000,
      12_000,
      13_000,
    ]);
    // The second bar fell due at nine and he took it at ten, and the picture
    // says so - with no click having sounded at any point.
    expect(theWaits(session?.roll ?? emptyRoll())).toEqual([
      // The five seconds he took to reach the first note at all,
      { fromMs: 0, untilMs: 5_000 },
      // and the second bar, which fell due at nine and which he took at ten.
      { fromMs: 9_000, untilMs: 10_000 },
    ]);
    expect(metronome.clicks).toEqual([]);
  });

  it('follows the music and not the pulse, where the two have parted', async () => {
    // A reader who asks for the click to go on whatever they do still has the
    // music waiting for them: the pulse is a thing to keep up with, not a record
    // of where the music reached. Written down as though it were, its ticks were
    // the machine's own grid laid over the reader's, and the two walked apart
    // without limit - measured on a run taken at a third of the written speed,
    // the notes asked for sat in the first four seconds of the picture and the
    // notes played ran to twelve.
    //
    // His: "краще взагалі не залежати від метроному, а залежати від flow самої
    // гри... він має дивитись як йшла музика, та розуміти де були паузи".
    const { controller, midi, metronome, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'always', clickOn: true, countInBars: 0 });
    const session = controller.start();
    // Four seconds of pulse, and he plays nothing for any of them.
    for (let guard = 0; guard < 4; guard += 1) {
      metronome.advanceSubdivisions(1);
      clock.advance(1_000);
    }

    midi.noteOn(p('C3').midi, clock.now());

    // The music's own beats: where it began, where he took it, and the written
    // bar laid out from his entry. Nothing at one, two or three seconds, which
    // is where the pulse was counting while the music stood still.
    expect((session?.roll.beats ?? []).map((beat) => beat.atMs)).toEqual([
      0, 4_000, 5_000, 6_000, 7_000,
    ]);
    // And the four seconds it stood still for, which is the thing that frame
    // exists to show and which the pulse knows nothing about.
    expect(theWaits(session?.roll ?? emptyRoll())).toEqual([{ fromMs: 0, untilMs: 4_000 }]);
  });

  it('runs the pulse for a count-in even where nothing else wants one', async () => {
    // The count-in is the one reason a pulse ever runs for a while and then has
    // no further part to play, and it is the reason it is asked for separately
    // from whether the pulse has anything to do afterwards.
    const { controller, metronome } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true, countInBars: 1 });

    controller.start();

    expect(metronome.isRunning).toBe(true);
  });

  it('lets go of the pulse once a count-in is over and nothing else wants it', async () => {
    // It was told to fall *silent* after the count and never told to stop, so it
    // went on counting the written bars to itself - unheard, and written into
    // the picture of the run all the same. Drawn, that was the machine's grid
    // laid over the reader's: two at once, their places disagreeing and their
    // moments interleaved.
    const { controller, midi, metronome, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true, countInBars: 1 });
    const session = controller.start();
    // Four beats of counting, and the fifth tick is the music's first beat.
    for (let guard = 0; guard < 5; guard += 1) {
      metronome.advanceSubdivisions(1);
      clock.advance(1_000);
    }

    expect(metronome.isRunning).toBe(false);

    // And the pulse is asked for more anyway, as a running one would deliver.
    // Nothing of it reaches the run: the beats are the reader's, in order.
    for (let guard = 0; guard < 3; guard += 1) {
      metronome.advanceSubdivisions(1);
      clock.advance(1_000);
    }
    midi.noteOn(p('C3').midi, clock.now());
    for (let guard = 0; guard < 9; guard += 1) {
      metronome.advanceSubdivisions(1);
      clock.advance(1_000);
    }
    midi.noteOn(p('G2').midi, clock.now());
    midi.noteOn(p('D3').midi, clock.now());

    const beats = session?.roll.beats ?? [];
    expect(beats.length).toBeGreaterThan(4);
    const moments = beats.map((beat) => beat.atMs);
    expect([...moments].sort((left, right) => left - right)).toEqual(moments);
    const places = beats.map((beat) => beat.positionTicks);
    expect([...places].sort((left, right) => left - right)).toEqual(places);
  });

  it('sections every note that waited, however fine the beat it fell on', async () => {
    // A section was read off the beats worth *drawing*, and the divisions are
    // filtered out of those so that a grid clicking them is not a grey wash. But
    // a beat too fine to be given a line of its own is still a beat he came in
    // on, and the music stood still for it just the same. Clicking the divisions
    // of compound time, four of his six entries were the same distance late and
    // had nothing at all to show for it. His: "не може
    // бути щоб на кожну ноту я ідеально влучав прямо завжди".
    const { controller, midi, clock } = createController(true);
    await controller.openScore(compoundBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({
      handStaff: 1,
      clickWhen: 'with-me', clickOn: true,
      countInBars: 0,
      clickPattern: 'division',
    });
    const session = controller.start();

    // Six eighths. A written eighth is half a second here, and he takes one and
    // three tenths over each - eight hundred milliseconds of standing still.
    let at = 0;
    for (let guard = 0; guard < 8 && session?.status === 'running'; guard += 1) {
      at += 1_300;
      clock.set(at);
      for (const note of session?.currentStep?.expectedMidi ?? []) {
        midi.noteOn(note, clock.now());
      }
    }

    const waited = theWaits(session?.roll ?? emptyRoll());
    expect(waited).toHaveLength(6);
    // The first is the wait before he came in at all; every one after it is a
    // note of the music standing still for the same three tenths of a second.
    expect(waited.slice(1).map((wait) => wait.untilMs - wait.fromMs)).toEqual([
      800, 800, 800, 800, 800,
    ]);
  });

  it('marks an entry taken early between the clicks, where no beat is drawn', async () => {
    // The fault the sections had, from the other side. An early arrival used to
    // ride on the beat the reader placed, and a beat placed between the clicks
    // they chose is a division - filtered out of the grid so that clicking the
    // divisions is not a rattle - so it had nothing to be drawn on and nothing
    // marked it at all. It is written on its own now, as the waiting it mirrors
    // is read off a pair of its own.
    const { controller, midi, clock } = createController(true);
    await controller.openScore(offBeatAfterALongNote({ tempoBpm: 60 }));
    controller.updateSettings({
      handStaff: 1,
      clickWhen: 'with-me', clickOn: true,
      countInBars: 0,
      clickPattern: 'pulse',
    });
    const session = controller.start();

    clock.set(1_000);
    midi.noteOn(p('C4').midi, clock.now());
    // The written distance to the next entry is two beats and a half, so it fell
    // due at three and a half seconds. He takes it at two - a second and a half
    // early, and on the second half of a beat, where the click has nothing.
    clock.set(2_000);
    midi.noteOn(p('D4').midi, clock.now());

    expect(session?.roll.rushes).toEqual([{ atMs: 2_000, byMs: 1_500 }]);
  });

  it('writes the beats it places into the picture of the run', async () => {
    // A frame that waits runs no pulse, so nothing announces its beats - and the
    // drawing of such a run had no grid at all. His: "у wait for notes все ще не
    // малюється смужок у midi viewer діалозі". The beats are placed here; they
    // are as much that run's grid as a pulse's ticks are of another's.
    const { controller, midi, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true });
    const session = controller.start();
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());

    const beats = session?.roll.beats ?? [];
    expect(beats.map((beat) => [beat.atMs, beat.weight])).toEqual([
      // The beat the music began with, and then the four he placed.
      [0, 'downbeat'],
      [5_000, 'downbeat'],
      [6_000, 'beat'],
      [7_000, 'beat'],
      [8_000, 'beat'],
    ]);
    // And each with its place in the music, which is what names the bars and
    // puts the notes that were asked for where they belong.
    expect(beats.map((beat) => beat.positionTicks)).toEqual([
      0,
      0,
      Duration.QUARTER.ticks,
      Duration.HALF.ticks,
      Duration.HALF.ticks + Duration.QUARTER.ticks,
    ]);
  });

  it('writes the first beat of the music down once, not twice', async () => {
    // A frame that waits runs a pulse for its count-in, and the tick that ends
    // the count *is* the first beat of the music. The reader's own entry then
    // placed it a second time, at the same instant: heard, the metronome clicked
    // twice; drawn, it was a bar line given nought milliseconds late, with an
    // empty band to show the waiting. His: "є якісь подвійні смужки які і два
    // рази грають метроном".
    const { controller, midi, clock, metronome } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({
      modeId: new WaitMode().id,
      clickWhen: 'with-me', clickOn: true,
      countInBars: 1,
    });
    const session = controller.start();
    // Through the count, whose last tick is the music's first beat.
    metronome.advanceSubdivisions(5);
    metronome.clicks.length = 0;

    for (const note of session?.currentStep?.expectedMidi ?? []) {
      midi.noteOn(note, clock.now());
    }

    const first = (session?.roll.beats ?? []).filter((beat) => beat.positionTicks === 0);
    expect(first).toHaveLength(1);
    // And it is not clicked again either: the machine does not agree with itself.
    expect(metronome.clicks.filter((asked) => asked.atMs === clock.now())).toHaveLength(0);
  });

  it('leaves the pulse to count the reader in and no further', async () => {
    // Reported from the page: the metronome went on playing by itself, and
    // every beat he played came out clicked twice. A count-in is asked for by
    // its own setting, so the pulse was running for that - and then went on
    // clicking through music that was standing still waiting for him.
    const { controller, metronome } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true, countInBars: 1 });

    controller.start();

    // Silent from the bar the music begins in, which is what the count-in's
    // own answer has always meant.
    expect(metronome.currentConfig.dropout).toEqual({ kind: 'silent-from', fromBar: 1 });
    expect(metronome.currentConfig.muted).toBe(false);
  });

  it('marks the divisions when the reader asked to hear them', async () => {
    // Reported from the page: the subdivisions he had turned on were ignored
    // by the click he places. They were never offered to it - only the felt
    // beats were - and a click he places is still the click he chose the
    // pattern for.
    const { controller, midi, metronome, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true, clickPattern: 'division' });
    controller.start();
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());

    // Eighths through a bar of four four: the beats where they were, and a
    // division between each pair of them.
    expect(metronome.clicks).toEqual([
      { atMs: 5_000, weight: 'downbeat' },
      { atMs: 5_500, weight: 'division' },
      { atMs: 6_000, weight: 'beat' },
      { atMs: 6_500, weight: 'division' },
      { atMs: 7_000, weight: 'beat' },
      { atMs: 7_500, weight: 'division' },
      { atMs: 8_000, weight: 'beat' },
      { atMs: 8_500, weight: 'division' },
    ]);
  });

  it('marks only the bar when that is all the reader asked for', async () => {
    const { controller, midi, metronome, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true, clickPattern: 'downbeat' });
    controller.start();
    clock.set(5_000);

    midi.noteOn(p('C3').midi, clock.now());

    expect(metronome.clicks).toEqual([{ atMs: 5_000, weight: 'downbeat' }]);
  });

  it('stops at the beat the reader comes in on', async () => {
    // That one is his to place. Clicking it before he arrives would be the
    // machine playing his part for him.
    const { controller, midi, metronome, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickWhen: 'with-me', clickOn: true });
    controller.start();
    midi.noteOn(p('C3').midi, clock.now());

    // The next thing the bass owes is the downbeat of bar two, and no click
    // was laid out for it.
    expect(metronome.clicks.map((click) => click.atMs)).not.toContain(4_000);
  });

  it('says nothing while the reader asked for no click', async () => {
    const { controller, midi, metronome, clock } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ handStaff: 2, clickOn: false });
    controller.start();

    midi.noteOn(p('C3').midi, clock.now());

    expect(metronome.clicks).toEqual([]);
  });
});

describe('cursor visibility', () => {
  it('shows the cursor by default', async () => {
    const { controller, renderer } = createController();
    expect(controller.settings.cursorWhileRunning).toBe(true);

    await controller.loadNewExercise();

    expect(renderer.cursor.visible).toBe(true);
  });

  it('takes the marker away while the reader plays, and gives it back after', async () => {
    // What the No cursor square writes, and the whole of it: the place on
    // the page is the reader's to keep *while they are playing*. Between
    // runs the marker is where they are about to begin, which is not a
    // challenge - and the one the machine drags along while it plays to them
    // is not one either.
    const { controller, renderer } = createController(true);
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));

    controller.updateSettings({ cursorWhileRunning: false });

    // Nothing is running, so nothing has changed on the page yet.
    expect(renderer.cursor.visible).toBe(true);

    controller.start();

    expect(renderer.cursor.visible).toBe(false);

    controller.stop();

    expect(renderer.cursor.visible).toBe(true);
  });

  it('hides the cursor as soon as the setting is turned off', async () => {
    const { controller, renderer } = createController();
    await controller.loadNewExercise();

    controller.updateSettings({ cursorWhileRunning: false, cursorWhileListening: false, cursorAtRest: false });

    expect(renderer.cursor.visible).toBe(false);
  });

  it('keeps it hidden across a new exercise', async () => {
    const { controller, renderer } = createController();
    controller.updateSettings({ cursorWhileRunning: false, cursorWhileListening: false, cursorAtRest: false });

    await controller.loadNewExercise();
    await controller.loadNewExercise();

    expect(renderer.cursor.visible).toBe(false);
  });

  it('is back at the first note before the count-in is heard', async () => {
    // The count-in exists to prepare the reader for the first bar, and the
    // cursor used to sit wherever the last run abandoned it for the whole of
    // it - so they spent it looking at the wrong end of the piece.
    const { controller, renderer, metronome } = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      countInBars: 1,
    });
    await controller.loadNewExercise();

    // A run carried some way in, then paused: nothing has put the cursor back.
    controller.start();
    metronome.advanceSubdivisions(6);
    controller.pause();
    expect(renderer.cursor.position).toBeGreaterThan(0);

    const session = controller.start();

    expect(session?.status).toBe('counting-in');
    expect(renderer.cursor.position).toBe(0);
  });

  it('still follows the music while hidden', async () => {
    const { controller, renderer, midi } = createController(true);
    controller.updateSettings({ cursorWhileRunning: false, cursorWhileListening: false, cursorAtRest: false });
    await controller.loadNewExercise();

    const session = controller.start();
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    for (const midiNote of step.expectedMidi) {
      midi.noteOn(midiNote, 0);
    }

    // The position keeps advancing; only the marker is invisible.
    expect(renderer.cursor.moves).toEqual([0, 1]);
    expect(renderer.cursor.visible).toBe(false);
  });

  it('answers a playback with the answer given for playbacks', async () => {
    // His own case, said in his words: never while he plays, sometimes while
    // the machine plays it back.
    const { controller, renderer } = createController(true);
    controller.updateSettings({
      cursorWhileRunning: false,
      cursorWhileListening: true,
      cursorAtRest: false,
    });
    await controller.loadNewExercise();
    expect(renderer.cursor.visible).toBe(false);

    controller.listen();
    // Following along is most of the value of hearing it played.
    expect(renderer.cursor.visible).toBe(true);

    controller.stopListening();

    // A performance is not a decision about the rest of the page: it must not
    // undo the aid the reader turned off everywhere else.
    expect(renderer.cursor.visible).toBe(false);
  });

  it('marks what the reader plays along with a performance, where asked', async () => {
    // His: he plays along with the playback to check himself, and the page
    // said nothing either way - the only thing a performance could not tell
    // him. A mirror rather than a verdict: the marks are drawn and nothing is
    // counted, reported or held against him.
    const { controller, renderer, midi } = createController(true);
    controller.updateSettings({ markWhileListening: true });
    await controller.loadNewExercise();
    controller.listen();
    const wanted = controller.currentTimeline?.at(0)?.expectedMidi[0] ?? 60;

    midi.noteOn(wanted, 0);
    midi.noteOn(wanted + 1, 0);

    expect(renderer.played.map((note) => note.correct)).toEqual([true, false]);
  });

  it('lights the notes a performance is sounding, where asked', async () => {
    // A different question from marking what the reader plays: one says
    // "check yourself", this says "watch where the music is". The marker
    // already names the beat; this names which of its notes, which is the
    // part a dense texture hides.
    const { controller, renderer, metronome } = createController(true);
    controller.updateSettings({ showPlaybackNotes: true, countInBars: 0 });
    await controller.loadNewExercise();
    controller.listen();
    metronome.advanceSubdivisions(1);

    const lit = renderer.played.filter((note) => note.sounding === true);
    expect(lit.length).toBeGreaterThan(0);
    // Its own statement, not a verdict about anybody: nothing is being judged.
    expect(lit.every((note) => note.correct)).toBe(true);
  });

  it('moves the light on rather than leaving a trail behind it', async () => {
    // What has been played is already said by the veil, and a page that
    // filled up as the music went would be saying it twice.
    const { controller, renderer, metronome } = createController(true);
    controller.updateSettings({ showPlaybackNotes: true, countInBars: 0 });
    await controller.loadNewExercise();
    controller.listen();

    metronome.advanceSubdivisions(5);

    // Whatever is lit belongs to one beat: the beat being sounded. The ones
    // before it were put out as the music passed them.
    const lit = renderer.played.filter((note) => note.sounding === true);
    expect(lit.length).toBeGreaterThan(0);
    expect(new Set(lit.map((note) => note.stepIndex)).size).toBe(1);
  });

  it('leaves the page dark for a playback nobody asked to watch', async () => {
    const { controller, renderer, metronome } = createController(true);
    controller.updateSettings({ countInBars: 0 });
    await controller.loadNewExercise();
    controller.listen();
    metronome.advanceSubdivisions(4);

    expect(renderer.played.filter((note) => note.sounding === true)).toHaveLength(0);
  });

  it('says nothing about a playback the reader is only listening to', async () => {
    // Off by default, because a performance is also how a piece is listened
    // to: a page filling with red while nobody is being judged would be the
    // program marking a reader who never asked to be.
    const { controller, renderer, midi } = createController(true);
    await controller.loadNewExercise();
    controller.listen();

    midi.noteOn((controller.currentTimeline?.at(0)?.expectedMidi[0] ?? 60) + 1, 0);

    expect(renderer.played).toHaveLength(0);
  });

  it('stops marking once the performance is over', async () => {
    // The watch stands down with the music. A press between performances is
    // the reader trying something out, not an answer to anything.
    const { controller, renderer, midi } = createController(true);
    controller.updateSettings({ markWhileListening: true });
    await controller.loadNewExercise();
    controller.listen();
    controller.stopListening();

    midi.noteOn(controller.currentTimeline?.at(0)?.expectedMidi[0] ?? 60, 0);

    expect(renderer.played).toHaveLength(0);
  });

  it('takes the marker off a playback when that is what was asked', async () => {
    // Which the machine used to overrule in two places: "hide the marker" was
    // a setting a playback simply ignored.
    const { controller, renderer } = createController(true);
    controller.updateSettings({ cursorWhileListening: false, cursorAtRest: true });
    await controller.loadNewExercise();
    expect(renderer.cursor.visible).toBe(true);

    controller.listen();

    expect(renderer.cursor.visible).toBe(false);
  });

  it('takes it away for a run and gives it back at the end', async () => {
    // The other half of the same wish, and what the third answer is for: no
    // marker while reading, and one afterwards to see where it stopped.
    const { controller, renderer } = createController(true);
    controller.updateSettings({ cursorWhileRunning: false, cursorAtRest: true });
    await controller.loadNewExercise();
    expect(renderer.cursor.visible).toBe(true);

    controller.start();
    expect(renderer.cursor.visible).toBe(false);

    controller.stop();
    expect(renderer.cursor.visible).toBe(true);
  });

  it('keeps it through a re-engraving while the exercise plays itself', async () => {
    const { controller, renderer } = createController(true);
    controller.updateSettings({
      cursorWhileRunning: false,
      cursorWhileListening: true,
      cursorAtRest: false,
    });
    await controller.loadNewExercise();
    controller.listen();
    expect(renderer.cursor.visible).toBe(true);

    // Which is what changing the tempo from the stand does, and it used to
    // take the marker away in the middle of the performance.
    await controller.reloadExercise();

    expect(renderer.cursor.visible).toBe(true);

    controller.stopListening();
    expect(renderer.cursor.visible).toBe(false);
  });

  it('ends a performance when the music it was of is replaced', async () => {
    // Left running, it went on playing the notes of the piece before this one
    // over a page already engraved with the new one - and drove the marker
    // across that page while it did.
    const { controller } = createController(true);
    await controller.loadNewExercise();
    controller.listen();
    expect(controller.isListening).toBe(true);

    await controller.openScore(twoBarExercise({ title: 'Something Else' }));

    expect(controller.isListening).toBe(false);
  });

  it('ends it for a fresh generated exercise too', async () => {
    const { controller } = createController(true);
    await controller.openScore(twoBarExercise({ title: 'On The Stand' }));
    controller.listen();
    expect(controller.isListening).toBe(true);

    await controller.loadNewExercise();

    expect(controller.isListening).toBe(false);
  });

  it('leaves the cursor alone when there was nothing to stop', async () => {
    const { controller, renderer } = createController(true);
    await controller.loadNewExercise();
    controller.updateSettings({ cursorWhileRunning: false, cursorWhileListening: false, cursorAtRest: false });

    controller.stopListening();

    expect(renderer.cursor.visible).toBe(false);
  });

  it('brings it back when the setting is turned on again', async () => {
    const { controller, renderer } = createController();
    await controller.loadNewExercise();
    controller.updateSettings({ cursorWhileRunning: false, cursorWhileListening: false, cursorAtRest: false });

    controller.updateSettings({ cursorWhileRunning: true, cursorWhileListening: true, cursorAtRest: true });

    expect(renderer.cursor.visible).toBe(true);
  });

  it('puts the cursor back after the score is re-engraved', async () => {
    const { controller, renderer, midi } = createController(true);
    await controller.loadNewExercise();
    const session = controller.start();
    const step = session?.currentStep;
    if (step === undefined || step === null) {
      throw new Error('expected a first step');
    }
    for (const note of step.expectedMidi) {
      midi.noteOn(note, 0);
    }
    expect(renderer.cursor.position).toBe(1);

    // Going fullscreen changes the width; the engraver rewinds when it
    // re-renders, so the position has to be restored.
    controller.refreshScore();

    expect(renderer.refreshCount).toBe(1);
    expect(renderer.cursor.position).toBe(1);
  });

  it('does not force a cursor move when nothing is running', async () => {
    const { controller, renderer } = createController();
    await controller.loadNewExercise();
    const movesBefore = renderer.cursor.moves.length;

    controller.refreshScore();

    expect(renderer.cursor.moves).toHaveLength(movesBefore);
    expect(renderer.cursor.visible).toBe(true);
  });

  it('leaves visibility alone when other settings change', async () => {
    const { controller, renderer } = createController();
    await controller.loadNewExercise();
    controller.updateSettings({ cursorWhileRunning: false, cursorWhileListening: false, cursorAtRest: false });

    controller.setTempoBpm(90);

    expect(renderer.cursor.visible).toBe(false);
  });
});

describe('climbing the ladder', () => {
  /**
   * Plays every step of a page correctly, to the end - a new page, since only
   * a first reading counts.
   */
  async function readCleanly(rig: ReturnType<typeof createController>): Promise<void> {
    await rig.controller.loadNewExercise();
    playCleanly(rig);
  }

  /** Plays every step of the page that is open correctly, to the end. */
  function playCleanly(rig: ReturnType<typeof createController>): void {
    const session = rig.controller.start();
    let guard = 200;
    while (session?.status === 'running' && guard > 0) {
      guard -= 1;
      const step = session.currentStep;
      if (step === null) {
        break;
      }
      for (const midi of step.expectedMidi) {
        rig.midi.noteOn(midi, 0);
      }
    }
  }

  /**
   * Reads the whole exercise, but fumbles two extra notes at every step.
   *
   * The run has to *finish* to be evidence: an abandoned one is not a reading
   * at all, and under accuracy grading it scores a flat 100%.
   */
  async function readBadly(rig: ReturnType<typeof createController>): Promise<void> {
    await rig.controller.loadNewExercise();
    const session = rig.controller.start();
    let guard = 200;
    while (session?.status === 'running' && guard > 0) {
      guard -= 1;
      const step = session.currentStep;
      if (step === null) {
        break;
      }
      rig.midi.noteOn(21, 0);
      rig.midi.noteOn(22, 0);
      for (const midi of step.expectedMidi) {
        rig.midi.noteOn(midi, 0);
      }
    }
  }

  async function onTheLadder(stepId = 'grade-1.three') {
    const rig = createController(true);
    rig.controller.ladder.standOn(stepId);
    await rig.controller.loadNewExercise();
    return rig;
  }

  it('adopts everything a rung stands for', async () => {
    const rig = await onTheLadder('grade-5.across');

    expect(rig.controller.settings.presetId).toBe('sequences');
    expect(rig.controller.settings.rhythmProfileId).toBe('syncopated');
    expect(rig.controller.ladder.step?.label).toBe('Grade 5 · b');
  });

  it('moves up after two clean readings, and not after one', async () => {
    const rig = await onTheLadder();

    await readCleanly(rig);
    expect(rig.controller.ladder.step?.id).toBe('grade-1.three');

    await readCleanly(rig);
    expect(rig.controller.ladder.step?.id).toBe('grade-1.keys');
  });

  it('moves down after two readings that came apart', async () => {
    const rig = await onTheLadder();

    await readBadly(rig);
    expect(rig.controller.ladder.step?.id).toBe('grade-1.three');

    await readBadly(rig);
    expect(rig.controller.ladder.step?.id).toBe('grade-1.eighths');
  });

  it('ignores a run that was stopped, however it was scored', async () => {
    const rig = await onTheLadder();

    // Accuracy grades the notes that fell due, so a run abandoned at the
    // first step is a flawless 100%. Twice would be a promotion earned by
    // pressing Stop.
    rig.controller.start()?.abort();
    rig.controller.start()?.abort();

    expect(rig.controller.ladder.step?.id).toBe('grade-1.three');
  });

  it('starts the count again on arriving, so it cannot bounce', async () => {
    const rig = await onTheLadder();
    await readCleanly(rig);
    await readCleanly(rig);
    expect(rig.controller.ladder.step?.id).toBe('grade-1.keys');

    // Two clean readings got the reader here. Falling straight back must not
    // hand those same two readings back as a reason to climb again.
    await readBadly(rig);
    await readBadly(rig);
    expect(rig.controller.ladder.step?.id).toBe('grade-1.three');

    await readBadly(rig);
    expect(rig.controller.ladder.step?.id).toBe('grade-1.three');
  });

  it('says so when it moves', async () => {
    const rig = await onTheLadder();
    const moved = vi.fn();
    rig.controller.events.on('ladderMoved', moved);

    await readCleanly(rig);
    await readCleanly(rig);

    expect(moved).toHaveBeenCalledTimes(1);
    expect(moved.mock.calls[0]?.[0]).toMatchObject({ direction: 'up' });
  });

  it('stays at the ends instead of falling off them', async () => {
    const top = await onTheLadder('grade-5.all');
    await readCleanly(top);
    await readCleanly(top);
    expect(top.controller.ladder.step?.id).toBe('grade-5.all');

    const bottom = await onTheLadder('initial.right');
    await readBadly(bottom);
    await readBadly(bottom);
    expect(bottom.controller.ladder.step?.id).toBe('initial.right');
  });

  it('does not count a passage being drilled', async () => {
    const rig = await onTheLadder();
    rig.controller.updateSettings({ rangeFromBar: 1, rangeToBar: 2 });
    await rig.controller.reloadExercise();

    playCleanly(rig);
    playCleanly(rig);

    // Reading the same two bars until they are right is practice, but it is
    // not evidence about the next unseen page.
    expect(rig.controller.ladder.step?.id).toBe('grade-1.three');
  });

  it('takes no step for a page played to its end with no key touched, and one for a page played badly', async () => {
    // A lap left going round on repeat is not the reader reading badly.
    const rig = await onTheLadder();
    rig.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    await rig.controller.loadNewExercise();
    const session = rig.controller.start();
    for (let guard = 0; guard < 400 && (session?.status === 'running' || session?.status === 'counting-in'); guard += 1) {
      rig.metronome.advanceBeats(1);
    }
    const untouched = [session?.status, rig.controller.settings.ladderStreak];

    await rig.controller.loadNewExercise();
    const played = rig.controller.start();
    for (let guard = 0; guard < 400 && (played?.status === 'running' || played?.status === 'counting-in'); guard += 1) {
      rig.midi.noteOn(21, rig.clock.now());
      rig.metronome.advanceBeats(1);
    }

    expect([untouched, played?.status, rig.controller.settings.ladderStreak]).toEqual([['completed', 0], 'completed', -1]);
  });

  it('keeps the streak in the settings, so a reload carries it on', async () => {
    const rig = await onTheLadder();
    await readCleanly(rig);
    expect(rig.controller.settings.ladderStreak).toBe(1);

    // What a reload hands the next controller: the settings as they were kept.
    const reloaded = createController(true, undefined, rig.controller.settings);
    await readCleanly(reloaded);

    expect(reloaded.controller.ladder.step?.id).toBe('grade-1.keys');
    // And starts again on arriving.
    expect(reloaded.controller.settings.ladderStreak).toBe(0);
  });

  it('counts the readings that came apart below zero, and turns round either way', async () => {
    const rig = await onTheLadder();
    await readBadly(rig);
    expect(rig.controller.settings.ladderStreak).toBe(-1);

    await readCleanly(rig);
    expect(rig.controller.settings.ladderStreak).toBe(1);
    await readBadly(rig);
    expect(rig.controller.settings.ladderStreak).toBe(-1);

    // Neither clean nor come apart: one stray key at every step.
    await rig.controller.loadNewExercise();
    const session = rig.controller.start();
    let overall = Number.NaN;
    session?.events.on('finished', ({ score }) => {
      overall = score.overall;
    });
    for (let guard = 200; session?.status === 'running' && guard > 0; guard -= 1) {
      const step = session.currentStep;
      if (step === null) {
        break;
      }
      rig.midi.noteOn(21, 0);
      for (const midi of step.expectedMidi) {
        rig.midi.noteOn(midi, 0);
      }
    }
    expect(overall).toBeGreaterThan(0.6);
    expect(overall).toBeLessThan(0.9);
    expect(rig.controller.settings.ladderStreak).toBe(0);

    await readCleanly(rig);
    expect(rig.controller.settings.ladderStreak).toBe(1);
    // Stepping off the route by hand leaves nothing behind for coming back.
    rig.controller.updateSettings({ rhythmProfileId: 'triplets' });
    expect(rig.controller.settings.ladderStreak).toBe(0);
  });

  it('counts only the first reading of a page', async () => {
    const rig = await onTheLadder();

    playCleanly(rig);
    // Read again, the page passes on what the first reading learnt from it.
    playCleanly(rig);
    expect(rig.controller.ladder.step?.id).toBe('grade-1.three');

    // One more first reading makes the two that move the reader.
    await readCleanly(rig);
    expect(rig.controller.ladder.step?.id).toBe('grade-1.keys');
  });

  it('does not count a reading of a page already heard played', async () => {
    const rig = await onTheLadder();
    rig.controller.listen();
    rig.controller.stopListening();

    playCleanly(rig);
    await readCleanly(rig);

    expect(rig.controller.ladder.step?.id).toBe('grade-1.three');
  });

  it('leaves the page unread by a run stopped before any key was played', async () => {
    const rig = await onTheLadder();
    rig.controller.start()?.abort();

    playCleanly(rig);
    await readCleanly(rig);

    expect(rig.controller.ladder.step?.id).toBe('grade-1.keys');
  });

  it('does not count a run that repeats itself', async () => {
    const rig = await onTheLadder();
    rig.controller.updateSettings({ repeatRange: true });

    await readCleanly(rig);
    await readCleanly(rig);

    expect(rig.controller.ladder.step?.id).toBe('grade-1.three');
  });

  it('steps off the ladder when the axes are set by hand', async () => {
    const rig = await onTheLadder();

    rig.controller.updateSettings({ rhythmProfileId: 'triplets' });

    expect(rig.controller.ladder.step).toBeNull();
    expect(rig.controller.settings.ladderStepId).toBeNull();
  });

  it('stays on it when only the tempo or the bar count moves', async () => {
    const rig = await onTheLadder();

    rig.controller.setTempoBpm(48);
    rig.controller.updateSettings({ measures: 8 });

    // Slowing a rung down is how it is meant to be met, not a way off it.
    expect(rig.controller.ladder.step?.id).toBe('grade-1.three');
  });

  it('never moves a reader who is off the ladder', async () => {
    const rig = createController(true);
    await rig.controller.loadNewExercise();
    expect(rig.controller.ladder.step).toBeNull();

    await readCleanly(rig);
    await readCleanly(rig);

    expect(rig.controller.ladder.step).toBeNull();
  });

  it('writes a rung that draws its material from one of them, chosen by the page', async () => {
    const handed: IExerciseGenerator[] = [];
    const requests: ExerciseRequest[] = [];
    const rig = createController(false, (generator) => {
      handed.push(generator);
      return {
        provide: (request) => {
          requests.push(request);
          return new GeneratedExerciseProvider(generator).provide(request);
        },
      };
    });
    rig.controller.ladder.standOn('grade-5.all');
    await rig.controller.loadNewExercise();

    const drawing = handed.at(-1);
    const request = {
      measures: 4,
      key: KeySignature.major(0),
      timeSignature: new TimeSignature(4, 4),
      tempoBpm: 60,
      rhythm: new RhythmProfileRegistry().registerAll(BUILT_IN_RHYTHM_PROFILES).get('flowing'),
    };
    const madeBy = new Set<string>();
    for (let seed = 0; seed < 40; seed += 1) {
      madeBy.add(drawing?.generate({ ...request, seed }).metadata.generatorId ?? '');
    }
    expect([...madeBy].sort()).toEqual(['gen.figures', 'gen.melody-intervals', 'gen.sequences']);
    // The material is not a key or a metre: the generator is not asked to draw it.
    expect(Object.keys(requests.at(-1)?.drawnFrom ?? {}).sort()).toEqual(['keys', 'times']);

    // A rung of one material writes with that material's own generator.
    rig.controller.ladder.standOn('grade-5.slowing');
    const page = await rig.controller.loadNewExercise();
    expect(page.metadata.generatorId).toBe('gen.sequences');
  });

  it('hands the generator the keys and metres a rung draws from, and none off it', async () => {
    const requests: ExerciseRequest[] = [];
    const rig = createController(false, () => ({
      provide: (request) => {
        requests.push(request);
        return Promise.resolve(twoBarExercise());
      },
    }));
    rig.controller.ladder.standOn('grade-1.all');
    await rig.controller.loadNewExercise();
    expect(requests.at(-1)?.drawnFrom?.keys?.map((key) => key.name)).toEqual([
      'C major',
      'D minor',
      'G major',
      'F major',
      'A minor',
    ]);
    expect(requests.at(-1)?.drawnFrom?.times?.map(String)).toEqual(['4/4', '3/4', '2/4']);
    expect(Object.keys(requests.at(-1)?.drawnFrom ?? {}).sort()).toEqual(['keys', 'times']);

    // Written as the route has reached by then.
    expect(requests.at(-1)?.writing).toEqual({
      staccato: true,
      accents: true,
      hairpins: true,
      dynamics: ['p', 'mp', 'mf', 'f'],
    });

    // A rung of one key asks for that key.
    rig.controller.ladder.standOn('grade-1.three');
    await rig.controller.loadNewExercise();
    expect(requests.at(-1)?.drawnFrom).toBeUndefined();

    // And so does a key set by hand, which leaves the route.
    rig.controller.ladder.standOn('grade-1.all');
    rig.controller.updateSettings({ key: KeySignature.major(2) });
    await rig.controller.loadNewExercise();
    expect(requests.at(-1)?.drawnFrom).toBeUndefined();
    expect(requests.at(-1)?.key.name).toBe('D major');
    // Off the route the page is the plain one the settings describe.
    expect(requests.at(-1)?.writing).toBeUndefined();
  });

  it('puts a reader who left back on at the rung, not past it', async () => {
    const rig = createController(true);
    await rig.controller.loadNewExercise();

    const step = rig.controller.ladder.move(1);

    expect(step?.id).toBe('initial.right');
  });
});

describe('the pace, as a share of the written tempo', () => {
  it('starts at what the music says', async () => {
    const { controller } = createController();
    await controller.loadNewExercise();

    expect(controller.tempoPercent).toBe(100);
    expect(controller.tempoBpm).toBe(controller.baseTempoBpm);
  });

  it('moves in whole steps of the written tempo', () => {
    const { controller } = createController();
    const base = controller.baseTempoBpm;

    expect(controller.nudgeTempoPercent(-5)).toBe(95);
    expect(controller.tempoBpm).toBe(Math.round(base * 0.95));

    controller.nudgeTempoPercent(-5);
    expect(controller.tempoPercent).toBe(90);
  });

  it('stays on the grid however the tempo was reached', () => {
    const { controller } = createController();
    // Set by hand from the slider, to something no step would land on.
    controller.setTempoBpm(Math.round(controller.baseTempoBpm * 0.83));

    expect(controller.nudgeTempoPercent(-5)).toBe(80);
  });

  it('is a share of the piece, not a number of beats', async () => {
    const { controller } = createController(true);
    await controller.loadNewExercise();
    const generated = controller.baseTempoBpm;
    controller.nudgeTempoPercent(-20);
    expect(controller.tempoPercent).toBe(80);

    // A file brings its own tempo, and 80% has to mean 80% of that one -
    // "a bit slower" is the same gesture at 60 and at 132.
    await controller.openScore(twoBarExercise({ tempoBpm: 132 }));

    expect(controller.baseTempoBpm).toBe(132);
    expect(controller.baseTempoBpm).not.toBe(generated);
    // And it opens at what it is written at. A share is a share *of*
    // something, and eighty per cent of the exercise just closed says
    // nothing whatever about this piece.
    expect(controller.tempoPercent).toBe(100);
    expect(controller.tempoBpm).toBe(132);
  });

  it('opens a different piece at its own written speed', async () => {
    // His report: the percentage stayed put while the piece under it changed,
    // so a score opened after an hour of slow practice began at six tenths of
    // a tempo nobody had looked at yet.
    const { controller } = createController();
    await controller.openScore({ ...twoBarExercise({ tempoBpm: 100 }), title: 'One' });
    controller.nudgeTempoPercent(-40);
    expect(controller.tempoPercent).toBe(60);

    await controller.openScore({ ...tiedExercise({ tempoBpm: 90 }), title: 'Another' });

    expect(controller.tempoPercent).toBe(100);
    expect(controller.tempoBpm).toBe(90);
  });

  it('keeps the speed when the same piece is opened again', async () => {
    // Which is what the library does when a file is read back after being
    // edited in MuseScore: the piece the reader was working on, at the speed
    // they were working on it. Identity is the title, as it is for the
    // passage.
    const { controller } = createController();
    await controller.openScore({ ...twoBarExercise(), title: 'One' });
    controller.nudgeTempoPercent(-40);

    await controller.openScore({ ...twoBarExercise(), title: 'One' });

    expect(controller.tempoPercent).toBe(60);
  });

  it('leaves a piece behind at the speed it was being read', async () => {
    const { controller } = createController();
    await controller.openScore(twoBarExercise());
    controller.nudgeTempoPercent(-40);

    await controller.loadNewExercise();

    expect(controller.tempoPercent).toBe(100);
  });

  it('keeps it between one generated exercise and the next', async () => {
    // The same stand with different notes on it.
    const { controller } = createController();
    controller.nudgeTempoPercent(-20);

    await controller.loadNewExercise();

    expect(controller.tempoPercent).toBe(80);
  });

  it('does not carry an opened score off the stand and onto the next visit', async () => {
    // The report: the page was opened and the tempo already read past 100%,
    // with nobody having touched it. A file's tempo used to be written into
    // the settings - the calibration piece is a file, and so is every score
    // - and the next visit, with nothing on the stand, read those beats
    // against the preset's own written tempo. A percentage means the same
    // thing whatever is in front of the reader, so there is nothing left to
    // read wrongly.
    const first = createController();
    await first.controller.openScore(twoBarExercise({ tempoBpm: 80 }));
    expect(first.controller.tempoBpm).toBe(80);
    expect(first.controller.tempoPercent).toBe(100);

    const next = createController(false, undefined, first.controller.settings);

    expect(next.controller.tempoPercent).toBe(100);
    expect(next.controller.tempoBpm).toBe(next.controller.baseTempoBpm);
  });

  it('keeps the share the reader chose across the visit, not the beats', async () => {
    // Generated material either side, which is the same stand: what is kept
    // is the percentage, and it is read against whatever the next visit puts
    // in front of the reader.
    const first = createController();
    first.controller.nudgeTempoPercent(-20);
    await first.controller.loadNewExercise();

    const next = createController(false, undefined, first.controller.settings);

    expect(next.controller.tempoPercent).toBe(80);
    expect(next.controller.tempoBpm).toBe(Math.round(next.controller.baseTempoBpm * 0.8));
  });

  it('honours a tempo given in beats, even past what the buttons reach', () => {
    // The box promises a range of beats and has to keep that promise. The
    // quarter-to-double bound belongs to the buttons, where a runaway press
    // could actually happen.
    const { controller } = createController();
    const base = controller.baseTempoBpm;

    controller.setTempoBpm(base * 3);

    expect(controller.tempoBpm).toBe(base * 3);
    expect(controller.tempoPercent).toBe(300);
    // And the buttons take it back inside their own bounds at the first press.
    expect(controller.nudgeTempoPercent(5)).toBe(200);
  });

  it('will not run away in either direction', () => {
    const { controller } = createController();
    for (let press = 0; press < 60; press += 1) {
      controller.nudgeTempoPercent(-5);
    }
    expect(controller.tempoPercent).toBeGreaterThanOrEqual(25);

    for (let press = 0; press < 80; press += 1) {
      controller.nudgeTempoPercent(5);
    }
    expect(controller.tempoPercent).toBeLessThanOrEqual(200);
  });
});

describe('surviving a piece you already know', () => {
  async function survivalRun(
    overrides: Partial<PracticeSettings> = {},
    health?: PracticeControllerDependencies['health'],
  ) {
    const rig = createController(
      true,
      undefined,
      { modeId: FLOW_MODE_ID, survival: true, ...overrides },
      undefined,
      health,
    );
    await rig.controller.loadNewExercise();
    const readings: number[] = [];
    rig.controller.events.on('healthChanged', ({ health: value }) => readings.push(value));
    return { ...rig, readings };
  }

  it('is drained by the clock in Wait mode, where the music does not move', async () => {
    // It used to be switched off here on the reasoning that nothing moves
    // without the reader, so there is nothing to survive. His line 53 asks
    // for the other reading of it: a bar that falls while you hunt and fills
    // completely on every beat you find - room to think, and a reason not to
    // sit in one place.
    const rig = await survivalRun({ modeId: undefined });
    rig.controller.updateSettings({ modeId: new WaitMode().id });
    rig.controller.start();

    expect(rig.controller.survival.runs).toBe(true);
    expect(rig.controller.survival.keepsTime).toBe(false);

    // Three seconds of hunting, drained a tick at a time the way the page
    // does it.
    for (let at = 0; at < 6; at += 1) {
      rig.clock.set(rig.clock.now() + 500);
      rig.controller.survival.drainWhileWaiting();
    }

    expect(rig.controller.survival.health).toBeLessThan(1);
    expect(rig.controller.survival.health).toBeGreaterThan(0);
  });

  it('fills again on every beat the reader finds', async () => {
    const rig = await survivalRun({ modeId: undefined });
    rig.controller.updateSettings({ modeId: new WaitMode().id });
    const session = rig.controller.start();
    for (let at = 0; at < 6; at += 1) {
      rig.clock.set(rig.clock.now() + 500);
      rig.controller.survival.drainWhileWaiting();
    }
    expect(rig.controller.survival.health).toBeLessThan(1);

    for (const note of session?.currentStep?.expectedMidi ?? []) {
      rig.midi.noteOn(note, rig.clock.now());
    }

    expect(rig.controller.survival.health).toBe(1);
  });

  it('fills the bar with a beat found while waiting, the wrong tries on the way costing nothing', async () => {
    // Hunting for a note is what waiting is for; standing still is what
    // empties the bar.
    const rig = await survivalRun({ modeId: undefined });
    rig.controller.updateSettings({ modeId: new WaitMode().id });
    const session = rig.controller.start();
    for (let at = 0; at < 6; at += 1) {
      rig.clock.set(rig.clock.now() + 500);
      rig.controller.survival.drainWhileWaiting();
    }
    expect(rig.controller.survival.health).toBeLessThan(1);

    const wanted = session?.currentStep?.expectedMidi ?? [];
    rig.midi.noteOn((wanted[0] ?? 60) + 1, rig.clock.now());
    for (const note of wanted) {
      rig.midi.noteOn(note, rig.clock.now());
    }

    expect(rig.controller.survival.health).toBe(1);
  });

  it('ends the run when the hunting has gone on too long', async () => {
    const rig = await survivalRun({ modeId: undefined });
    rig.controller.updateSettings({ modeId: new WaitMode().id });
    const session = rig.controller.start();

    // A minute of nothing, a second at a time.
    for (let at = 0; at < 60; at += 1) {
      rig.clock.set(rig.clock.now() + 1_000);
      rig.controller.survival.drainWhileWaiting();
    }

    expect(rig.controller.survival.health).toBe(0);
    expect(session?.status).toBe('aborted');
  });

  it('is not lost while the page was away', async () => {
    // One tick is worth at most a second however long it has really been: a
    // page put away with a run going should not come back to a run that was
    // lost while nobody was watching.
    const rig = await survivalRun({ modeId: undefined });
    rig.controller.updateSettings({ modeId: new WaitMode().id });
    rig.controller.start();

    rig.clock.set(rig.clock.now() + 10 * 60_000);
    rig.controller.survival.drainWhileWaiting();

    expect(rig.controller.survival.health).toBeGreaterThan(0.85);
  });

  it('drains as the music goes by', async () => {
    const rig = await survivalRun();
    rig.controller.start();

    rig.metronome.advanceSubdivisions(8);

    expect(rig.controller.survival.health).toBeLessThan(1);
    expect(rig.readings.length).toBeGreaterThan(1);
  });

  it('falls at the same rate per beat however busy the music is', async () => {
    // The pulse ticks at the resolution the shortest note needs, so a piece
    // of sixteenths ticks four times as often as one of quarters. Draining
    // per tick would make busy music four times as harsh for no reason a
    // player could name; per beat, a beat of music costs a beat's worth.
    //
    // Only the drain: the penalties for missing are left out because busy
    // music genuinely *is* harder - there are more notes to miss - and that
    // is the design rather than the thing under test.
    async function drainOverWholePiece(exercise: Exercise) {
      const rig = createController(
        false,
        () => ({ provide: () => Promise.resolve(exercise) }),
        { modeId: FLOW_MODE_ID, survival: true },
        undefined,
        { rewardPerBeat: 0, missPenalty: 0, wrongPenalty: 0 },
      );
      await rig.controller.loadNewExercise();
      rig.controller.start();
      // Generously past the end; the pulse stops when the music does.
      rig.metronome.advanceSubdivisions(400);
      return 1 - rig.controller.survival.health;
    }

    // A bar of 2/4 in sixteenths is two beats and every one of them is played.
    expect(await drainOverWholePiece(beamedSixteenths())).toBeCloseTo(2 * 0.035, 3);
    // Two bars of 4/4 are eight beats, of which the last two ask for nothing:
    // the second bar's whole note is being held over a rest in the bass, and
    // time the reader cannot be asked anything at costs them nothing.
    expect(await drainOverWholePiece(twoBarExercise())).toBeCloseTo(6 * 0.035, 3);
  });

  it('counts the beat the music is written in, not the one the settings say', async () => {
    // An opened score keeps the metre it was written in while the settings go
    // on saying whatever the generator was last asked for. Read from the
    // settings, a bar of 6/8 was counted as three beats instead of two, and
    // the bar fell half as fast again as it should for the whole piece.
    const sixEight: Exercise = {
      ...twoBarExercise(),
      timeSignature: new TimeSignature(6, 8),
      staves: [
        {
          staffNumber: 1,
          voice: 1,
          clef: 'treble',
          clefChanges: [],
          measures: [
            bar(
              ...['C4', 'D4', 'E4', 'F4', 'G4', 'A4'].map((name) =>
                noteEntry(p(name), Duration.EIGHTH),
              ),
            ),
          ],
        },
      ],
    };

    const rig = createController(
      false,
      () => ({ provide: () => Promise.resolve(sixEight) }),
      // The settings disagree with the file, which is the ordinary case.
      { modeId: FLOW_MODE_ID, survival: true, timeSignature: new TimeSignature(4, 4) },
      undefined,
      { rewardPerBeat: 0, missPenalty: 0, wrongPenalty: 0 },
    );
    await rig.controller.loadNewExercise();
    rig.controller.start();
    rig.metronome.advanceSubdivisions(400);

    // Two dotted quarters, because that is what a bar of 6/8 is felt as.
    expect(1 - rig.controller.survival.health).toBeCloseTo(2 * 0.035, 3);
  });

  it('falls at the same rate per bar however slow the piece is', async () => {
    // Measured in beats rather than seconds, so the tempo does not decide how
    // hard the game is - which is the whole reason a slow melody is playable.
    const slow = await survivalRun();
    slow.controller.setTempoBpm(40);
    await slow.controller.reloadExercise();
    slow.controller.start();
    slow.metronome.advanceSubdivisions(8);

    const fast = await survivalRun();
    fast.controller.setTempoBpm(160);
    await fast.controller.reloadExercise();
    fast.controller.start();
    fast.metronome.advanceSubdivisions(8);

    expect(slow.controller.survival.health).toBeCloseTo(fast.controller.survival.health, 10);
  });

  it('climbs while the reader keeps up', async () => {
    // The same music twice, played and unplayed: only the playing differs, so
    // only the playing can explain the gap.
    async function healthAfter(play: boolean): Promise<number> {
      const rig = await survivalRun();
      const session = rig.controller.start();
      for (let at = 0; at < 8; at += 1) {
        if (play) {
          for (const midi of session?.currentStep?.expectedMidi ?? []) {
            rig.midi.noteOn(midi, rig.clock.now());
          }
        }
        rig.metronome.advanceSubdivisions(1);
      }
      return rig.controller.survival.health;
    }

    expect(await healthAfter(true)).toBeGreaterThan(await healthAfter(false));
  });

  it('does not charge a hand for the bars that belong to the other one', async () => {
    // The complaint this answers: practising one hand, whole stretches ask
    // nothing of it, and the bar used to fall straight through them with no
    // note in reach to earn anything back. Whether the reader survived was
    // then decided by how many notes their hand happened to have, which is a
    // property of the music and not of the playing.
    //
    // Staff 2 is the left hand. It has two notes across eight beats here.
    // Played
    // perfectly, that has to be enough - and a perfect run must never fall.
    async function healthAfterAPerfectRunOf(handStaff: number | null): Promise<number> {
      const rig = await survivalRun({ handStaff });
      let due: readonly number[] = [];
      rig.controller.events.on('sessionCreated', ({ session }) => {
        // What *this run* asks for here, which practising one hand narrows.
        session.events.on('stepEntered', ({ expectedMidi }) => {
          due = expectedMidi;
        });
      });
      const session = rig.controller.start();

      for (let at = 0; at < 40; at += 1) {
        for (const midi of due) {
          rig.midi.noteOn(midi, rig.clock.now());
        }
        due = [];
        rig.metronome.advanceSubdivisions(1);
      }
      expect(session?.status).toBe('completed');
      return rig.controller.survival.health;
    }

    expect(await healthAfterAPerfectRunOf(2)).toBe(1);
    // And not because one hand is special: reading both is the same rule.
    expect(await healthAfterAPerfectRunOf(null)).toBe(1);
  });

  it('ends the run when the bar empties', async () => {
    // A drain the two-bar fixture cannot outlast, so the bar empties before
    // the music runs out and it is the bar that stops the run.
    const rig = await survivalRun({}, { drainPerBeat: 0.5 });
    const session = rig.controller.start();

    // Nothing played at all: every step is one the music took away.
    rig.metronome.advanceSubdivisions(8);

    expect(rig.controller.survival.health).toBe(0);
    expect(session?.status).toBe('aborted');
  });

  it('reports the run as unfinished, because it was', async () => {
    const rig = await survivalRun({}, { drainPerBeat: 0.5 });
    const session = rig.controller.start();
    rig.metronome.advanceSubdivisions(8);

    // The one lie this feature could tell would be a report saying the reader
    // reached the end.
    expect(session?.report?.completed).toBe(false);
  });

  it('starts each run with a full bar', async () => {
    const rig = await survivalRun();
    rig.controller.start();
    rig.metronome.advanceSubdivisions(6);
    expect(rig.controller.survival.health).toBeLessThan(1);

    rig.controller.start();

    expect(rig.controller.survival.health).toBe(1);
  });

  it('leaves the bar alone when it is switched off', async () => {
    const rig = await survivalRun({ survival: false });
    rig.controller.start();
    rig.metronome.advanceSubdivisions(20);

    expect(rig.controller.survival.health).toBe(1);
    expect(rig.readings).toEqual([]);
  });
});

describe('pausing before the music has begun', () => {
  it('takes a pause during the count-in, rather than ignoring it', async () => {
    const { controller } = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      countInBars: 1,
    });
    await controller.loadNewExercise();
    const session = controller.start();
    expect(session?.status).toBe('counting-in');

    controller.pause();

    // The button is right there and says Pause; refusing silently was the
    // control lying about what it does.
    expect(session?.status).toBe('paused');
  });

  it('gives the whole count back on resuming', async () => {
    const rig = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      countInBars: 1,
    });
    await rig.controller.loadNewExercise();
    const session = rig.controller.start();
    rig.metronome.advanceSubdivisions(2);
    rig.controller.pause();

    rig.controller.resume();

    // Back to the count and to the whole of it: half a count-in gives the
    // reader no tempo, which is the only thing it is for.
    expect(session?.status).toBe('counting-in');
  });

  it('resumes into the music when the pause came after the count', async () => {
    const rig = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      countInBars: 0,
    });
    await rig.controller.loadNewExercise();
    const session = rig.controller.start();
    rig.metronome.advanceSubdivisions(2);
    expect(session?.status).toBe('running');

    rig.controller.pause();
    rig.controller.resume();

    expect(session?.status).toBe('running');
  });
});

describe('starting from the top of the page', () => {
  it('brings the page back before the run begins', async () => {
    const { controller, renderer } = createController(true);
    await controller.loadNewExercise();
    const before = renderer.scrollToStartCount;

    controller.start();

    // A long piece is scrolled through as it is read and stays where it was
    // left; the cursor goes to bar one and the reader was looking at bar 40.
    expect(renderer.scrollToStartCount).toBe(before + 1);
  });
});

describe('choosing a passage with the markers', () => {
  /** Eight bars, numbered from one, so a slice has room on both sides. */
  async function opened(bars = 8) {
    const rig = createController();
    await rig.controller.openScore(longExercise({ bars, title: 'Eight Bars' }));
    return rig;
  }

  it('takes the bars the markers were dragged around', async () => {
    const rig = await opened();

    expect(rig.controller.choosePassage(3, 5)).toEqual({ fromBar: 3, toBar: 5 });
    expect(rig.controller.settings.rangeFromBar).toBe(3);
    expect(rig.controller.settings.rangeToBar).toBe(5);
  });

  it('narrows a passage that is already a passage', async () => {
    // The engraving *is* the passage once one is chosen, so the caller works
    // in the piece's own bar numbers and these come through unchanged.
    const rig = await opened();
    rig.controller.choosePassage(3, 6);
    await rig.controller.reloadExercise();

    expect(rig.controller.choosePassage(4, 5)).toEqual({ fromBar: 4, toBar: 5 });
  });

  it('widens back past what is on the page', async () => {
    // The bars outside a passage are not engraved at all, so a marker
    // dragged off the edge asks for bars nothing on the page can measure.
    // This is the only place that knows how far out they go.
    const rig = await opened();
    rig.controller.choosePassage(4, 5);
    await rig.controller.reloadExercise();

    expect(rig.controller.choosePassage(2, 5)).toEqual({ fromBar: 2, toBar: 5 });
  });

  it('stops at the ends of the piece however far the drag went', async () => {
    const rig = await opened();

    expect(rig.controller.choosePassage(-40, 900)).toEqual({ fromBar: null, toBar: null });
    expect(rig.controller.choosePassage(-40, 3)).toEqual({ fromBar: 1, toBar: 3 });
  });

  it('is the whole piece again once both markers are back at the ends', async () => {
    // "The whole piece" stays one state rather than two that have to be kept
    // in step: pulled back out to both ends, there is no range at all.
    const rig = await opened();
    rig.controller.choosePassage(3, 5);

    expect(rig.controller.choosePassage(1, 8)).toEqual({ fromBar: null, toBar: null });
    expect(rig.controller.settings.rangeFromBar).toBeNull();
    expect(rig.controller.settings.rangeToBar).toBeNull();
  });

  it('will not let the markers cross', async () => {
    const rig = await opened();

    expect(rig.controller.choosePassage(6, 2)).toEqual({ fromBar: 6, toBar: 6 });
  });

  it('counts places in the playing, not the numbers printed on the page', async () => {
    // A score that starts at bar 40 - which is what an excerpt carried out of
    // a longer piece looks like - is still eight bars of playing, and its
    // third bar is the third one played. The page goes on saying 40.
    const rig = createController();
    await rig.controller.openScore({ ...longExercise({ bars: 8 }), firstBarNumber: 40 });

    expect(rig.controller.pieceBarRange).toEqual({ firstBar: 1, lastBar: 8 });

    rig.controller.choosePassage(3, 5);
    const loaded = await rig.controller.reloadExercise();

    expect(loaded.firstBarNumber).toBe(40);
    expect(measureCount(loaded)).toBe(8);
    expect(rig.controller.barNumber(0)).toBe(40);

    rig.controller.updateSettings({ countInBars: 0 });
    const session = rig.controller.start();
    expect(session?.currentStep?.measureIndex).toBe(2);
  });

  it('lands on the bar held, not on the one its printed number also names', async () => {
    // His, measured on City of Tears. A repeat is written out, so the page
    // says "5" twice and the sixth bar played is the second of them. Read as
    // a printed number and turned back into a place by subtracting the first
    // bar's number, a passage landed as many bars early as the piece had
    // re-read - a hold on the thirty-eighth bar put the marker on the
    // thirty-second.
    const rig = createController();
    await rig.controller.openScore({
      ...longExercise({ bars: 8 }),
      // Bars three and four read twice, so the last bar played is printed 6.
      barLabels: [1, 2, 3, 4, 3, 4, 5, 6].map((number, at) => ({
        number,
        repeated: at === 4 || at === 5,
      })),
    });

    // The seventh bar played, which the page calls 5.
    rig.controller.choosePassage(7, 7);
    rig.controller.updateSettings({ countInBars: 0 });
    const session = rig.controller.start();

    expect(rig.controller.barNumber(6)).toBe(5);
    expect(session?.currentStep?.measureIndex).toBe(6);
  });
});

describe('what was decided about each press', () => {
  it('is written down, including when no mark was drawn and why', async () => {
    // Every fault here has been invisible from outside: a mark in the wrong
    // colour, in the wrong place, or missing altogether all look the same on
    // a page - like nothing happening. Guessing from a description of that
    // costs more than writing the decisions down.
    const { controller, midi, metronome, clock } = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      countInBars: 0,
      playedNotes: 'hidden',
    });
    await controller.loadNewExercise();
    const session = controller.start();
    metronome.advanceSubdivisions(1);

    for (const midiNote of session?.currentStep?.expectedMidi ?? []) {
      midi.noteOn(midiNote, clock.now());
    }

    const log = controller.judgingLog;
    expect(log.length).toBeGreaterThan(0);
    expect(log[0]?.drawn).toBe(false);
    expect(log[0]?.why).toBe('marks are turned off');
    expect(log[0]?.stepIndex).toBe(0);
  });

  it('says a mark was drawn when one was', async () => {
    const { controller, midi, metronome, clock } = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      countInBars: 0,
    });
    await controller.loadNewExercise();
    const session = controller.start();
    metronome.advanceSubdivisions(1);
    for (const midiNote of session?.currentStep?.expectedMidi ?? []) {
      midi.noteOn(midiNote, clock.now());
    }

    expect(controller.judgingLog.every((press) => press.drawn)).toBe(true);
    expect(controller.judgingLog[0]?.verdict).toBe('correct');
  });

  it('keeps a bounded ring rather than a session-long history', async () => {
    const { controller, midi, metronome, clock } = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      countInBars: 0,
    });
    await controller.loadNewExercise();
    controller.start();
    metronome.advanceSubdivisions(1);
    for (let press = 0; press < 400; press += 1) {
      midi.noteOn(60 + (press % 12), clock.now());
    }

    expect(controller.judgingLog.length).toBeLessThanOrEqual(300);
  });
});

describe('the last run that reached an end', () => {
  it('outlives the session, so what it measured can still be acted on', async () => {
    // The live session is replaced the moment anything starts another run,
    // and with repeat left on the replacement arrives before the reader can
    // look at what the last one measured.
    const { controller, midi, metronome, clock } = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      countInBars: 0,
    });
    await controller.loadNewExercise();
    const first = controller.start();
    metronome.advanceSubdivisions(1);
    for (const midiNote of first?.currentStep?.expectedMidi ?? []) {
      midi.noteOn(midiNote, clock.now());
    }
    first?.abort();
    const measured = controller.lastReport;
    expect(measured).not.toBeNull();

    controller.start();

    // A fresh session has measured nothing; the run before it still has.
    expect(controller.session?.report).toBeNull();
    expect(controller.lastReport).toBe(measured);
  });

  describe('dimming what the run will not ask for', () => {
    it('says the whole piece and both hands when nothing is narrowed', async () => {
      const { controller, renderer } = createController(true);
      await controller.loadNewExercise();

      // Every step, and no hand singled out: there is nothing to dim, and
      // saying so is not the same as being switched off.
      expect(renderer.reading).toEqual({
        staves: [],
        from: 0,
        to: (controller.currentTimeline?.length ?? 0) - 1,
      });
    });

    it('names the hand being read when one is', async () => {
      const { controller, renderer } = createController(true);
      await controller.loadNewExercise();

      controller.updateSettings({ handStaff: 2 });

      expect(renderer.reading?.staves).toEqual([2]);
    });

    it('narrows to the passage when one is chosen', async () => {
      const { controller, renderer } = createController(true);
      await controller.loadNewExercise();
      const whole = renderer.reading;

      // The fixture is two bars, so each end has to be narrowed on its own.
      controller.updateSettings({ rangeToBar: 1 });
      expect(renderer.reading?.to).toBeLessThan(whole?.to ?? Infinity);

      controller.updateSettings({ rangeFromBar: 2, rangeToBar: null });
      expect(renderer.reading?.from).toBeGreaterThan(whole?.from ?? 0);
    });

    it('dims nothing of music answered by name, whatever the hand and the passage say', async () => {
      // Nothing is played, so nothing is the other hand's or outside the
      // passage - and a note kept off the page is not to be shown dimmed.
      const { controller, renderer } = createController(false, undefined, { handStaff: 2 });
      await controller.openScore(theIntervalsNamedByEar({ semitones: [3, 7], way: 'up', seed: 4 }));
      expect(renderer.reading).toBeNull();
      controller.updateSettings({ handStaff: 1, rangeFromBar: 2, rangeToBar: 3 });
      expect(renderer.reading).toBeNull();
      // And music that is played is dimmed again by the passage.
      await controller.openScore(theIntervalsByEar({ semitones: [3, 7], way: 'up', seed: 4 }));
      controller.updateSettings({ rangeFromBar: 2, rangeToBar: 3 });
      expect(renderer.reading?.from).toBeGreaterThan(0);
    });

    it('says nothing at all when the reader has turned it off', async () => {
      // Off means off: a page that dims nothing is what was asked for, and
      // the renderer is told that rather than being told a reading it should
      // then ignore.
      const { controller, renderer } = createController(true);
      await controller.loadNewExercise();
      expect(renderer.reading).not.toBeNull();

      controller.updateSettings({ dimUnplayed: false });

      expect(renderer.reading).toBeNull();
    });

    it('starts saying it again when it is turned back on', async () => {
      const { controller, renderer } = createController(true);
      await controller.loadNewExercise();
      controller.updateSettings({ dimUnplayed: false, handStaff: 1 });

      controller.updateSettings({ dimUnplayed: true });

      expect(renderer.reading?.staves).toEqual([1]);
    });
  });

  describe('starting by playing the opening', () => {
    /** The notes the run would ask for first. */
    function opening(controller: PracticeController): readonly number[] {
      return controller.currentTimeline?.at(0)?.expectedMidi ?? [];
    }

    it('starts the run when the opening chord is played', async () => {
      // The reader's hands are already on the keys; reaching for the tablet
      // to begin, and reaching back, is most of what starting costs.
      const { controller, midi, clock } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
      });
      await controller.loadNewExercise();
      expect(controller.session).toBeNull();

      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, clock.now());
      }

      expect(controller.session).not.toBeNull();
    });

    it('starts the clock before it scrolls the page back to the top', async () => {
      // His question, and the right one: a click is placed on the audio graph
      // the moment the pulse starts, and nothing the main thread does after
      // that can move it - so work done *before* the start is added in front
      // of the sound and work done after it is not. Scrolling a long piece
      // back to its first bar is a layout and a scroll over a whole engraving,
      // and it used to stand between the key he pressed to begin and the
      // downbeat he pressed it for.
      const rig = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
      });
      await rig.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      const order: string[] = [];
      const started = rig.metronome.start.bind(rig.metronome);
      rig.metronome.start = () => {
        order.push('clock');
        started();
      };
      rig.renderer.onScrollToStart = () => order.push('page');

      for (const midiNote of opening(rig.controller)) {
        rig.midi.noteOn(midiNote, rig.clock.now());
      }

      expect(order).toEqual(['clock', 'page']);
    });

    it('starts the run by playing in every frame there is', async () => {
      // His: "ця фіча має працювати у будь якому режимі". It is the
      // controller's and not a mode's - what begins is whatever run the reader
      // has chosen - but the frame with a gate at the first note is the one
      // that could have deadlocked, each side waiting for the other, so all
      // three are said here rather than assumed.
      for (const modeId of [FLOW_MODE_ID, new WaitMode().id, BAR_MODE_ID]) {
        const { controller, midi, clock, metronome } = createController(true, undefined, {
          immediateStart: true,
          modeId,
        });
        await controller.loadNewExercise();
        expect(controller.session, modeId).toBeNull();

        for (const midiNote of opening(controller)) {
          midi.noteOn(midiNote, clock.now());
        }
        // The pulse, where the frame keeps time, hands the run its first beat.
        metronome.advanceSubdivisions(1);

        expect(controller.session, modeId).not.toBeNull();
        expect(controller.session?.status, modeId).toBe('running');
      }
    });

    it('begins with the pedal where the foot left it', async () => {
      // Pedal on, then play: where the opening chord is what starts the run,
      // the foot always moves before there is a session to hear it, so the
      // lift had no press to close and the span was dropped entirely. His:
      // "якщо я натискаю його рано, то воно показується що воно з самого
      // початку взагалі не було натиснуто".
      const { controller, midi, clock, metronome } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
      });
      await controller.loadNewExercise();
      midi.pedal(true, clock.now());

      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, clock.now());
      }
      metronome.advanceSubdivisions(1);
      midi.pedal(false, clock.now() + 900);

      const roll = controller.session?.roll ?? null;
      expect(roll?.pedal).toEqual([
        { downAtMs: roll === null ? -1 : rollBeganAtMs(roll), upAtMs: 900 },
      ]);
    });

    it('waits for the first chord this reader owes, not the one on the page', async () => {
      // A piece that opens with the left hand alone, read with the right hand
      // only. The step the marker sits on has nothing in it for this reader, so
      // the watch stood down and no amount of correct playing began the run -
      // the app was waiting for notes it had itself switched off. His: "у play
      // to start - якщо якась рука вимкнена - та курсор може стояти на
      // вимкнених нотах, та чекати на гру вимкнених нот".
      const { controller, midi, clock, renderer, metronome } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
        handStaff: 1,
      });
      await controller.openScore(oneHandOpensAlone());

      midi.noteOn(MIDI.G4, clock.now());

      expect(controller.session).not.toBeNull();
      // Where the marker goes too, so the place a run begins is a place that
      // can be seen rather than guessed at.
      expect(renderer.cursor.position).toBe(1);
      metronome.advanceSubdivisions(1);

      // And the music begins at that chord rather than a bar in front of it: a
      // bar this reader cannot play is not a bar they can be counted into.
      expect(controller.session?.currentStep?.index).toBe(1);
    });

    it('stands down where the reader has nothing to play in the whole passage', async () => {
      // Not a run that cannot begin but a passage that cannot be read at all,
      // and there is no chord to wait for. Starting on the next stray key
      // would be starting on noise.
      const { controller, midi, clock } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
        handStaff: 2,
      });
      await controller.openScore(partialVoiceExercise());

      for (const stray of [MIDI.C4, MIDI.D4, MIDI.G3]) {
        midi.noteOn(stray, clock.now());
      }

      expect(controller.session).toBeNull();
    });

    it('hands the run the chord, not the hunt for it', async () => {
      // Nothing is graded while the watch is listening, so the keys tried on
      // the way to the opening chord are not mistakes - they are looking for
      // it. Every press since the watch was armed was handed to the run all
      // the same, so a run begun this way opened with a row of wrong notes
      // against its first step, drawn and counted. His: "при play to start -
      // всі неправильні ноти теж рахуються... щоб перші ноти завжди
      // рахувалися та малювалися як правильними".
      const { controller, midi, clock, metronome } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
      });
      await controller.openScore(twoBarExercise({ tempoBpm: 60 }));

      // A hand landing a semitone off, twice, before it finds the chord.
      midi.noteOn(MIDI.F5, clock.now());
      midi.noteOn(MIDI.D4, clock.now());
      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, clock.now());
      }
      metronome.advanceSubdivisions(1);

      const played = controller.session?.roll.presses ?? [];
      expect(played.map((press) => press.midi)).toEqual([...opening(controller)]);
      expect(played.every((press) => press.verdict !== 'wrong')).toBe(true);
    });

    it('keeps a note of the chord struck twice, which is playing and not hunting', async () => {
      // The rule is what the page asked for rather than what the matcher
      // happened to still need. A chord note pressed again is a press the
      // reader made - so is an ornament leaning on the chord - and the picture
      // of the run is poorer for losing either.
      const { controller, midi, metronome } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
      });
      await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      const wanted = opening(controller);
      const first = wanted[0] ?? MIDI.C3;
      const second = wanted[1] ?? MIDI.C4;

      midi.noteOn(first, 0);
      midi.noteOn(first, 10);
      midi.noteOn(second, 20);
      metronome.advanceSubdivisions(1);

      expect(controller.session?.roll.presses.map((press) => press.midi)).toEqual([
        first,
        first,
        second,
      ]);
    });

    it('forgets the chord it had collected when the window ran out', async () => {
      // Two notes of the chord, then a long wait, then the whole chord: the
      // matcher throws the first two away and starts the attempt again, so the
      // run must not be handed them either - they belong to an attempt that
      // was abandoned.
      const { controller, midi, metronome } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
        matchToleranceMs: 100,
      });
      await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      const wanted = opening(controller);

      midi.noteOn(wanted[0] ?? MIDI.C4, 0);
      for (const midiNote of wanted) {
        midi.noteOn(midiNote, 5_000);
      }
      metronome.advanceSubdivisions(1);

      expect(controller.session?.roll.presses.map((press) => press.midi)).toEqual([...wanted]);
    });

    it('waits, and does not punish, while the wrong notes are played', async () => {
      // Nothing is being graded yet, so a wrong note is not a mistake - it is
      // simply not the thing being waited for.
      const { controller, midi, clock } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
      });
      await controller.loadNewExercise();
      const wanted = new Set(opening(controller));

      for (const stray of [40, 41, 42]) {
        if (!wanted.has(stray)) {
          midi.noteOn(stray, clock.now());
        }
      }

      expect(controller.session).toBeNull();
      expect(controller.lastReport).toBeNull();
    });

    it('counts the chord that started it as played, not as owed', async () => {
      // Otherwise the reader plays the first chord to begin and is then asked
      // for it again, which is the feature undoing itself. Wait mode is the
      // one that can be asked plainly: the music holds still until the notes
      // are played, so being past the first step is proof it was credited.
      const { controller, midi, clock } = createController(true, undefined, {
        immediateStart: true,
      });
      await controller.loadNewExercise();

      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, clock.now());
      }

      expect(controller.session?.status).toBe('running');
      expect(controller.session?.currentStep?.index).toBe(1);
    });

    it('counts it however late the page heard about it', async () => {
      // Reported from the page: with immediate start the first note is not
      // counted, and has to be played twice. A press carries the moment the
      // key went down; the page hears about it later, by the way it came and
      // by whatever the two clocks disagree about. Judged against the
      // early-press window, the chord that started the run was thrown away
      // for being too old - and the run then asked for it again.
      const { controller, midi, clock } = createController(true, undefined, {
        immediateStart: true,
      });
      await controller.loadNewExercise();
      const wentDown = clock.now() - 300;

      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, wentDown);
      }

      expect(controller.session?.status).toBe('running');
      expect(controller.session?.currentStep?.index).toBe(1);
    });

    it('corrects it for the input delay, like every other press', async () => {
      // These are the only presses that do not come through the door where
      // that is done, the run having had no ears when they were played. Left
      // uncorrected they were the one press in the run judged against a
      // different idea of when it happened - and the mark for the first note
      // was drawn away from the beat because of it.
      const { controller, midi, clock } = createController(true, undefined, {
        immediateStart: true,
        inputLatencyMs: 100,
      });
      await controller.loadNewExercise();
      const wentDown = clock.now() - 300;

      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, wentDown);
      }

      // Struck 300 ms before the step was entered, and heard about 100 ms
      // after it was struck.
      expect(controller.session?.stepResults[0]?.deviationMs).toBe(-400);
    });

    it('does nothing at all while the setting is off', async () => {
      const { controller, midi, clock } = createController(true, undefined, {
        modeId: FLOW_MODE_ID,
      });
      await controller.loadNewExercise();

      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, clock.now());
      }

      expect(controller.session).toBeNull();
    });

    it('stands down while something is already playing', async () => {
      // A performance is happening to the music, so a press is a press.
      const { controller, midi, clock } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
      });
      await controller.loadNewExercise();
      controller.listen();

      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, clock.now());
      }

      expect(controller.session).toBeNull();
      expect(controller.isListening).toBe(true);
    });

    it('waits for the chord the run would ask for, not the piece’s first', async () => {
      // A place put somewhere else, or a passage chosen, moves what the run
      // begins with - so it moves what starts it.
      const { controller, midi, clock } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
      });
      await controller.loadNewExercise();
      const later = controller.currentTimeline?.steps.find((step) => step.measureIndex === 1);
      controller.beginAtBar(1);

      // The piece's own opening no longer starts anything.
      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, clock.now());
      }
      expect(controller.session).toBeNull();

      for (const midiNote of later?.expectedMidi ?? []) {
        midi.noteOn(midiNote, clock.now());
      }
      expect(controller.session).not.toBeNull();
    });

    it('listens again once the run it started is over', async () => {
      const { controller, midi, clock } = createController(true, undefined, {
        immediateStart: true,
        modeId: FLOW_MODE_ID,
      });
      await controller.loadNewExercise();
      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, clock.now());
      }
      const first = controller.session;
      expect(first).not.toBeNull();

      controller.stop();
      controller.beginAtTheStart();
      for (const midiNote of opening(controller)) {
        midi.noteOn(midiNote, clock.now());
      }

      expect(controller.session).not.toBeNull();
      expect(controller.session).not.toBe(first);
    });
  });

  it('outlives the material too, since a run is about the hands', async () => {
    const { controller, midi, metronome, clock } = createController(true, undefined, {
      modeId: FLOW_MODE_ID,
      countInBars: 0,
    });
    await controller.loadNewExercise();
    const session = controller.start();
    metronome.advanceSubdivisions(1);
    for (const midiNote of session?.currentStep?.expectedMidi ?? []) {
      midi.noteOn(midiNote, clock.now());
    }
    session?.abort();

    await controller.loadNewExercise();

    expect(controller.lastReport).not.toBeNull();
  });
});

describe('a run shown again on the page', () => {
  // His: "See replay щоб перейти у ноти та побачити гру на самих нотах".

  /**
   * A run under the metronome, which ticks here once a quarter: the first chord
   * a moment after its beat, the second note on its own, a wrong note after
   * it, and stopped there.
   */
  async function aRunPlayed(): Promise<ReturnType<typeof createController> & { readonly roll: RunRoll }> {
    const rig = createController(true);
    await rig.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    rig.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    rig.controller.start();
    rig.metronome.advanceSubdivisions(1);
    rig.clock.advance(30);
    rig.midi.noteOn(MIDI.C3);
    rig.midi.noteOn(MIDI.C4);
    rig.metronome.advanceSubdivisions(1);
    rig.midi.noteOn(MIDI.D4);
    rig.clock.advance(500);
    rig.midi.noteOn(MIDI.C5);
    rig.controller.stop();
    const roll = rig.controller.lastRoll;
    if (roll === null) {
      throw new Error('expected the run to have been written down');
    }
    return { ...rig, roll };
  }

  const at = (renderer: FakeScoreRenderer): string[] =>
    renderer.played.map((mark) => `${String(mark.stepIndex)}:${String(mark.midi)}`);

  it('marks a beat nobody tapped where its tap was owed, as marks are shown, and only where the keys are taps', async () => {
    // The second beat left untapped, every other one tapped on time.
    const run = async (settings: Partial<PracticeSettings>): Promise<{ beforeTheEnd: string[]; atTheEnd: string[] }> => {
      const rig = createController(true);
      const { controller, metronome, midi, clock, renderer } = rig;
      await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0, rhythmOnly: true, hearTheOtherHand: false, ...settings });
      const missed = (): string[] =>
        renderer.played
          .filter((mark) => mark.missed === true)
          .map((mark) => `${String(mark.stepIndex)}:${String(mark.offset)}:${String(mark.tap === true)}:${String(mark.settled)}`);
      controller.start();
      metronome.advanceSubdivisions(1);
      const began = clock.now();
      const steps = controller.currentTimeline?.playableSteps ?? [];
      for (const [at, step] of steps.entries()) {
        const due = began + (step.onsetTicks / Duration.QUARTER.ticks) * 1_000;
        while (clock.now() + metronome.subdivisionMs <= due) {
          metronome.advanceSubdivisions(1);
        }
        clock.set(due);
        for (const key of at === 1 ? [] : (step.expectedMidi.slice(0, 1))) {
          midi.noteOn(key, due);
        }
      }
      metronome.advanceToTicks(Duration.QUARTER.ticks * 3 + 1);
      const beforeTheEnd = missed();
      let guard = 64;
      while (controller.session?.status !== 'completed' && guard > 0) {
        metronome.advanceSubdivisions(1);
        guard -= 1;
      }
      return { beforeTheEnd, atTheEnd: missed() };
    };

    // On the beat, drawn as its window closes.
    expect(await run({ playedNotes: 'live' })).toEqual({ beforeTheEnd: ['1:0:true:true'], atTheEnd: ['1:0:true:true'] });
    // With the rest at the end, where marks are held.
    expect(await run({ playedNotes: 'at-end' })).toEqual({ beforeTheEnd: [], atTheEnd: ['1:0:true:true'] });
    expect(await run({ playedNotes: 'hidden' })).toEqual({ beforeTheEnd: [], atTheEnd: [] });
    // Read by its keys, a note may yet be played late and credited.
    expect(await run({ playedNotes: 'live', rhythmOnly: false })).toEqual({ beforeTheEnd: [], atTheEnd: [] });
  });

  it('hands the run whose notes the click is on', async () => {
    const rig = createController(true);
    const { controller } = rig;
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    const q = Duration.QUARTER.ticks;
    // The bass alone strikes only at the bar lines; both hands, every beat.
    controller.updateSettings({
      modeId: FLOW_MODE_ID,
      countInBars: 0,
      handStaff: 2,
      clickPattern: 'notes',
      clickNotesOf: 'both-hands',
    });
    controller.start();

    expect(rig.metronome.currentConfig.clickedNotes?.at).toEqual([0, q, 2 * q, 3 * q, 4 * q]);
  });

  it('gives the notes coming to the closing cursors only where they are asked for, from a moment on', async () => {
    const rig = createController(true);
    const { controller } = rig;
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
    controller.start();
    rig.metronome.advanceSubdivisions(1);
    const steps = (from: number, until: number): number[] =>
      controller.notesClosingBetween(from, until).map((notes) => notes.stepIndex);

    expect(steps(0, 60_000)).toEqual([]);

    controller.updateSettings({ closingCursors: true });
    const began = controller.notesClosingBetween(-60_000, 60_000)[0]?.atMs ?? Number.NaN;
    expect(steps(began, began + 2_001)).toEqual([0, 1, 2]);
    expect(steps(began + 1, began + 2_001)).toEqual([1, 2]);
  });

  it('gives the pedal the run held down between two moments on its own clock', async () => {
    const { controller, roll } = await aRunPlayed();
    const began = rollBeganAtMs(roll);
    controller.replay.begin(
      {
        ...roll,
        pedal: [
          { downAtMs: began + 500, upAtMs: began + 1_500 },
          { downAtMs: began + 3_000, upAtMs: null },
        ],
      },
      { modeId: FLOW_MODE_ID, modes: [] },
    );
    const between = (from: number, until: number): [number, number][] =>
      controller.replay.pedalBetween(from, until).map((span) => [span.fromMs, span.untilMs]);

    expect(between(1_500, 3_000)).toEqual([]);
    expect(between(1_000, 3_001)).toEqual([
      [500, 1_500],
      [3_000, Number.POSITIVE_INFINITY],
    ]);
    expect(between(60_000, 61_000)).toEqual([[3_000, Number.POSITIVE_INFINITY]]);
  });

  it('draws a press in rhythm only as a tap, as it is played and as it is shown again, and no other', async () => {
    const rig = createController(true);
    const { controller, renderer } = rig;
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0, rhythmOnly: true });
    controller.start();
    rig.metronome.advanceSubdivisions(1);
    rig.midi.noteOn(MIDI.G4);
    // Chosen otherwise mid-run, the run is still judged as it began.
    controller.updateSettings({ rhythmOnly: false });
    rig.metronome.advanceSubdivisions(1);
    rig.midi.noteOn(MIDI.G4);
    controller.stop();
    const taps = (): (boolean | undefined)[] => renderer.played.map((mark) => mark.tap);
    expect(taps()).toEqual([true, true]);
    const roll = controller.lastRoll;
    if (roll === null) {
      throw new Error('expected the run to have been written down');
    }

    renderer.played.length = 0;
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: ['rhythm'] });
    controller.replay.end();
    expect(taps()).toEqual([true, true]);
    renderer.played.length = 0;
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });
    controller.replay.end();
    expect(taps()).toEqual([undefined, undefined]);

    renderer.played.length = 0;
    controller.start();
    rig.metronome.advanceSubdivisions(1);
    rig.midi.noteOn(MIDI.C4);
    expect(taps()).toEqual([undefined]);
  });

  it('draws a tap with no note left for it in grey where it landed, live and shown again', async () => {
    const rig = createController(true, undefined, { matchToleranceMs: 250 });
    const { controller, renderer, midi, metronome, clock } = rig;
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0, rhythmOnly: true });
    controller.start();
    const steps = controller.currentTimeline?.playableSteps ?? [];
    const tap = (): void => {
      midi.noteOn(MIDI.G4, clock.now());
      midi.noteOff(MIDI.G4, clock.now() + 20);
    };
    for (const step of steps.slice(0, 4)) {
      metronome.advanceToTicks(step.onsetTicks);
      tap();
    }
    // Nearer the fourth note than the fifth: that note had its tap, and these are heard all the same -
    // the first a moment after it, which a judged tap would be drawn on its note for.
    clock.advance(100);
    tap();
    clock.advance(300);
    tap();
    metronome.advanceToTicks((steps[4]?.onsetTicks ?? 0) + Duration.QUARTER.ticks / 2);
    const extras = (): unknown[] =>
      renderer.played.filter((mark) => mark.extra === true).map((mark) => [mark.stepIndex, mark.tap, mark.settled, mark.offset.toFixed(2)]);
    expect(extras()).toEqual([[3, true, true, '0.10'], [3, true, true, '0.40']]);
    // The log says where each was drawn: the same place.
    expect(controller.judgingLog.filter((press) => press.verdict === 'duplicate').map((press) => [press.drawn, press.why, press.offset.toFixed(2)])).toEqual([
      [true, '', '0.10'],
      [true, '', '0.40'],
    ]);
    controller.stop();

    const roll = controller.lastRoll;
    if (roll === null) {
      throw new Error('expected the run to have been written down');
    }
    renderer.played.length = 0;
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: ['rhythm'] });
    controller.replay.end();
    expect(extras()).toEqual([[3, true, true, '0.10'], [3, true, true, '0.40']]);
    renderer.played.length = 0;
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });
    controller.replay.end();
    expect([extras(), renderer.played.length]).toEqual([[], 4]);
  });

  it('draws a tap kept for the beat ahead as it is made, and puts its verdict in its place when the beat opens, each once', async () => {
    const drawn = async (settings: Partial<PracticeSettings>, taps: readonly { readonly early: number; readonly midi: number }[]): Promise<unknown[][]> => {
      const rig = createController(true, undefined, { matchToleranceMs: 250 });
      const { controller, renderer, midi, metronome, clock } = rig;
      await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0, rhythmOnly: true, ...settings });
      controller.start();
      const steps = controller.currentTimeline?.playableSteps ?? [];
      metronome.advanceToTicks(steps[0]?.onsetTicks ?? 0);
      const beganAt = clock.now();
      midi.noteOn(MIDI.G4, clock.now());
      // A tap judged as it is made lands as it is drawn.
      const onTheBeat = renderer.played.map((mark) => [mark.stepIndex, mark.landing === true]);
      renderer.played.length = 0;
      // Taps inside the window before the second beat, before its tick is heard.
      for (const tap of taps) {
        clock.set(beganAt + 1_000 - tap.early);
        midi.noteOn(tap.midi, clock.now());
      }
      const asMade = renderer.played.map((mark) => [mark.midi, mark.extra === true, mark.landing === true, mark.offset.toFixed(2)]);
      metronome.advanceToTicks(steps[1]?.onsetTicks ?? 0);
      const opened = renderer.played.map((mark) => [mark.midi, mark.extra === true, mark.landing === true, mark.tier ?? null, mark.offset.toFixed(2)]);
      return [onTheBeat, asMade, opened];
    };
    expect(await drawn({}, [{ early: 120, midi: MIDI.G4 }, { early: 100, midi: MIDI.F5 }])).toEqual([
      [[0, true]],
      // Each where it landed, in grey, landing now.
      [
        [MIDI.G4, true, true, '-0.12'],
        [MIDI.F5, true, true, '-0.10'],
      ],
      // The first one's verdict in its place, not landing again; the second, judged for nothing, as it was.
      [
        [MIDI.F5, true, true, null, '-0.10'],
        [MIDI.G4, false, false, 'good', '-0.12'],
      ],
    ]);
    // Close enough to be Perfect, the verdict is drawn on its note, and the
    // grey where it landed goes: one press, one stroke.
    expect((await drawn({}, [{ early: 50, midi: MIDI.G4 }]))[2]).toEqual([[MIDI.G4, false, false, 'perfect', '0.00']]);
    // Two taps of one key: the second, judged for nothing, stays where it landed as the first is judged.
    expect((await drawn({}, [{ early: 50, midi: MIDI.G4 }, { early: 30, midi: MIDI.G4 }]))[2]).toEqual([
      [MIDI.G4, true, false, null, '-0.03'],
      [MIDI.G4, false, false, 'perfect', '0.00'],
    ]);
    // Held to the end, nothing is drawn as it is made.
    expect((await drawn({ playedNotes: 'at-end' }, [{ early: 120, midi: MIDI.G4 }])).slice(0, 2)).toEqual([[], []]);
  });

  it('begins a run from the chord that began it in every frame that keeps time, the click with it, however long the device took to sound', async () => {
    // The device takes 300 ms to wake after the chord that began the run.
    const judged = async (modeId: string, clickOn: boolean): Promise<unknown[]> => {
      const rig = createController(true, undefined, { matchToleranceMs: 250 });
      const { controller, midi, metronome, clock } = rig;
      await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      controller.updateSettings({ modeId, countInBars: 0, immediateStart: true, clickOn, hearTheOtherHand: false });
      const steps = controller.currentTimeline?.playableSteps ?? [];
      clock.advance(500);
      const chordAt = clock.now();
      // Its notes 15 ms apart, as a hand plays a chord.
      for (const [at, key] of (steps[0]?.expectedMidi ?? []).entries()) {
        midi.noteOn(key, chordAt + at * 15);
      }
      metronome.delayBy(300);
      metronome.advanceSubdivisions(1);
      // The next note a beat on from the chord, which is where the click heard is too.
      const nextAt = chordAt + 1_000;
      while (clock.now() + metronome.subdivisionMs <= nextAt) {
        metronome.advanceSubdivisions(1);
      }
      clock.set(nextAt);
      for (const key of steps[1]?.expectedMidi ?? []) {
        midi.noteOn(key, nextAt);
      }
      metronome.advanceToTicks((steps[1]?.onsetTicks ?? 0) + Duration.QUARTER.ticks / 2);
      return controller.judgingLog.map((press) => [press.verdict, press.stepIndex, press.deviationMs]);
    };
    for (const modeId of [FLOW_MODE_ID, BAR_MODE_ID, NOTE_MODE_ID]) {
      for (const clickOn of [true, false]) {
        const log = await judged(modeId, clickOn);
        // On the beat, its notes as far apart as they were played - but where the frame waits at the
        // bar line, whose gate the chord opens and which judges its notes as one - and the next dead on,
        // with the click and without.
        const spread = modeId === BAR_MODE_ID ? 0 : 15;
        expect(log, `${modeId} ${String(clickOn)}`).toEqual([
          ['correct', 0, 0],
          ['correct', 0, spread],
          ['correct', 1, 0],
        ]);
      }
    }
  });

  it('keeps what a run was played with, as it was, for showing it again', async () => {
    const rig = createController(true);
    const { controller } = rig;
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0, survival: true });
    controller.start();
    rig.metronome.advanceSubdivisions(1);
    rig.midi.noteOn(MIDI.C4);
    controller.stop();
    const roll = controller.lastRoll;
    if (roll === null) {
      throw new Error('expected the run to have been written down');
    }

    // Chosen afresh after it, which the run was not played with.
    controller.updateSettings({ modeId: WAIT_MODE_ID, survival: false });
    const playedWith = controller.lastPlayedWith;
    expect(playedWith).toEqual({ modeId: FLOW_MODE_ID, modes: ['survival'] });
    expect(controller.replay.playedWith).toBeNull();

    controller.replay.begin(roll, { modeId: BAR_MODE_ID, modes: ['blind'] });
    expect(controller.replay.playedWith).toEqual({ modeId: BAR_MODE_ID, modes: ['blind'] });

    controller.replay.end();
    expect(controller.replay.playedWith).toBeNull();
  });

  it('rules the run where it reached the lines the page is ruled in', async () => {
    const { controller, roll } = await aRunPlayed();
    controller.updateSettings({ rhythmRuler: 'eighth' });
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });
    const ruled = (): [string, number][] =>
      controller.replay.rulingBetween(0, 1_001).map((moment) => [moment.weight, Math.round(moment.atMs)]);

    expect(ruled()).toEqual([
      ['downbeat', 0],
      ['division', 500],
      ['beat', 1_000],
    ]);

    // Ruled afresh, read afresh.
    controller.updateSettings({ rhythmRuler: 'quarter' });
    expect(ruled()).toEqual([
      ['downbeat', 0],
      ['beat', 1_000],
    ]);
  });

  it('rules the run where the click falls where the page is not ruled', async () => {
    const { controller, roll, renderer } = await aRunPlayed();
    controller.updateSettings({ rhythmRuler: 'off', clickPattern: 'pulse' });
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });
    const ruled = (): [string, number][] =>
      controller.replay.rulingBetween(0, 1_001).map((moment) => [moment.weight, Math.round(moment.atMs)]);

    expect(ruled()).toEqual([
      ['downbeat', 0],
      ['beat', 1_000],
    ]);
    // The click divided, the lane divided with it - and the page left bare.
    controller.updateSettings({ clickPattern: 'division' });
    expect(ruled()).toEqual([
      ['downbeat', 0],
      ['division', 500],
      ['beat', 1_000],
    ]);
    expect(renderer.ruler).toEqual([]);
  });

  it('clears the page and puts the marker where the music began', async () => {
    const { controller, renderer, roll } = await aRunPlayed();
    expect(renderer.played.length).toBeGreaterThan(0);

    expect(controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] })).toBe(true);

    expect(controller.replay.going).toBe(true);
    expect(renderer.played).toEqual([]);
    expect(renderer.cursor.position).toBe(0);
  });

  it('shows the marker as a performance does, whatever it does at rest', async () => {
    const { controller, renderer, roll } = await aRunPlayed();
    controller.updateSettings({ cursorAtRest: false, cursorWhileListening: true });
    expect(renderer.cursor.visible).toBe(false);

    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });

    expect(renderer.cursor.visible).toBe(true);

    controller.replay.end();

    expect(renderer.cursor.visible).toBe(false);
  });

  it('draws each mark as its key went down, and the marker where the music was', async () => {
    const { controller, renderer, roll } = await aRunPlayed();
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });

    controller.replay.showAt(500);

    expect(at(renderer)).toEqual([`0:${String(MIDI.C3)}`, `0:${String(MIDI.C4)}`]);
    expect(renderer.cursor.position).toBe(0);

    controller.replay.showAt(1_200);

    expect(at(renderer)).toContain(`1:${String(MIDI.D4)}`);
    expect(at(renderer)).not.toContain(`1:${String(MIDI.C5)}`);
    expect(renderer.cursor.position).toBe(1);
  });

  it('starts the marks again when the playback is put back', async () => {
    const { controller, renderer, roll } = await aRunPlayed();
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });
    controller.replay.showAt(1_600);

    controller.replay.showAt(100);

    expect(at(renderer)).toEqual([`0:${String(MIDI.C3)}`, `0:${String(MIDI.C4)}`]);
    expect(renderer.cursor.position).toBe(0);
  });

  it('ends with the whole run on the page, as the run left it', async () => {
    const { controller, renderer, roll } = await aRunPlayed();
    const left = at(renderer);
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });
    controller.replay.showAt(500);

    controller.replay.end();

    expect(controller.replay.going).toBe(false);
    expect([...at(renderer)].sort()).toEqual([...left].sort());
  });

  it('draws its marks again on the piece put up again', async () => {
    // A change of tempo puts the same piece up again, and a page put up again
    // is a clean one.
    const { controller, renderer, roll } = await aRunPlayed();
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });
    controller.replay.showAt(1_200);
    const shown = at(renderer);

    await controller.reloadExercise();

    expect(renderer.clearPlayedCount).toBeGreaterThan(0);
    expect(at(renderer)).toEqual(shown);
  });

  it('keeps the marker where the replay is when the page is laid out again', async () => {
    // Laid out again - a turn into fullscreen - the marker used to be put back
    // on the last step of the run behind the replay.
    const { controller, renderer, roll } = await aRunPlayed();
    // The run stopped on its second step; the replay is still on its first.
    expect(controller.session?.currentIndex).toBe(1);
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });
    controller.replay.showAt(500);

    controller.refreshScore();

    expect(renderer.cursor.position).toBe(0);
  });

  it('shows nothing, and touches nothing, where the run does not fit the music open', async () => {
    const { controller, renderer } = await aRunPlayed();
    const left = at(renderer);
    const elsewhere: RunRoll = {
      presses: [
        { midi: MIDI.C4, downAtMs: 0, upAtMs: 100, velocity: 0.7, verdict: 'correct', stepIndex: 40, deviationMs: 0 },
      ],
      beats: [],
      pedal: [],
      rushes: [],
      truncated: false,
    };

    expect(controller.replay.canShow(elsewhere)).toBe(false);
    expect(controller.replay.begin(elsewhere, { modeId: FLOW_MODE_ID, modes: [] })).toBe(false);
    expect(at(renderer)).toEqual(left);
  });

  it('is not shown over a run that is going', async () => {
    const { controller, metronome, roll } = await aRunPlayed();
    controller.start();
    metronome.advanceSubdivisions(1);

    expect(controller.replay.canShow(roll)).toBe(false);
  });

  it('begins no run on a key touched while it is shown', async () => {
    // A key brushed while watching is not the reader deciding to play.
    const { controller, midi, roll } = await aRunPlayed();
    controller.updateSettings({ immediateStart: true });
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });

    // The whole of the chord a run would begin on.
    midi.noteOn(MIDI.C3);
    midi.noteOn(MIDI.C4);

    expect(controller.session?.status).not.toBe('running');
    expect(controller.session?.status).not.toBe('counting-in');
  });

  it('is over when another piece is opened, or a run begun', async () => {
    const first = await aRunPlayed();
    first.controller.replay.begin(first.roll, { modeId: FLOW_MODE_ID, modes: [] });

    await first.controller.openScore(twoBarExercise({ tempoBpm: 60, title: 'Another' }));

    expect(first.controller.replay.going).toBe(false);

    const second = await aRunPlayed();
    second.controller.replay.begin(second.roll, { modeId: FLOW_MODE_ID, modes: [] });

    second.controller.start();

    expect(second.controller.replay.going).toBe(false);
  });

  it('says it is over, however it ended', async () => {
    // Stop is not the only end of one, and what stands over the page for it has
    // to come down with it. His: "нема шляху позбутися намальованого піаніно".
    const ends: Record<string, (rig: Awaited<ReturnType<typeof aRunPlayed>>) => unknown> = {
      stopped: ({ controller }) => {
        controller.replay.end();
      },
      'another piece': ({ controller }) =>
        controller.openScore(twoBarExercise({ tempoBpm: 60, title: 'Another' })),
      'a new exercise': ({ controller }) => controller.loadNewExercise(),
      'a run': ({ controller }) => controller.start(),
      'a performance': ({ controller }) => {
        controller.listen();
      },
    };
    for (const [how, end] of Object.entries(ends)) {
      const rig = await aRunPlayed();
      rig.controller.replay.begin(rig.roll, { modeId: FLOW_MODE_ID, modes: [] });
      let said = 0;
      rig.controller.events.on('replayEnded', () => {
        said += 1;
      });

      await end(rig);

      expect({ how, said, replaying: rig.controller.replay.going }).toEqual({ how, said: 1, replaying: false });

      // And once: there is nothing more to end.
      rig.controller.replay.end();

      expect({ how, said }).toEqual({ how, said: 1 });
    }
  });

  it('says nothing where there was none', async () => {
    const { controller } = await aRunPlayed();
    let said = 0;
    controller.events.on('replayEnded', () => {
      said += 1;
    });

    controller.start();
    controller.stop();
    controller.listen();
    controller.replay.end();

    expect(said).toBe(0);
  });

  it('stays through the same piece put up again', async () => {
    const { controller, roll } = await aRunPlayed();
    controller.replay.begin(roll, { modeId: FLOW_MODE_ID, modes: [] });
    let said = 0;
    controller.events.on('replayEnded', () => {
      said += 1;
    });

    await controller.reloadExercise();

    expect(said).toBe(0);
    expect(controller.replay.going).toBe(true);
  });
});

describe('telling the page where the steps are', () => {
  it('hands the engraver, with the score, where on it each step is printed', async () => {
    // By the names the notes are printed under, so an engraver that keeps
    // them finds a step's notes by name.
    const { controller, renderer } = createController();

    await controller.openScore(twoBarExercise());

    expect(renderer.loadedSteps.map((step) => step.printed.map((here) => here.id))).toEqual([
      ['n0-1-0-0', 'n0-2-0-0'],
      ['n0-1-1-0'],
      ['n0-1-2-0'],
      ['n0-1-3-0'],
      ['n1-1-0-0', 'n1-2-0-0', 'n1-2-0-1'],
      ['r1-2-1'],
    ]);
  });
});

describe('the click in free play', () => {
  it('goes only in free play, at its own tempo held to what a metronome can play', async () => {
    const { controller, metronome } = createController(true);
    await controller.loadNewExercise();

    controller.freePlay.click(true);
    expect(controller.freePlay.isClicking).toBe(false);
    expect(metronome.isRunning).toBe(false);

    controller.updateSettings({ modeId: FREE_PLAY_MODE_ID });
    controller.freePlay.click(true);
    expect(metronome.isRunning).toBe(true);
    expect(metronome.currentConfig.bpm).toBe(100);
    expect(metronome.currentConfig.click).toBe('pulse');
    expect(metronome.currentConfig.timeSignature.beats).toBe(4);

    // A bpm at a time, from a whole number of them.
    controller.updateSettings({ freePlayBpm: 97.4 });
    expect(controller.freePlay.nudgeBpm(1)).toBe(98);
    expect(metronome.currentConfig.bpm).toBe(98);
    controller.updateSettings({ freePlayBpm: 300 });
    expect(controller.freePlay.nudgeBpm(1)).toBe(300);
    controller.updateSettings({ freePlayBpm: 20 });
    expect(controller.freePlay.nudgeBpm(-1)).toBe(20);
  });

  it('beats in the bar the reader lays out, a beat at a time, from the next click', async () => {
    const { controller, metronome } = createController(true, undefined, { modeId: FREE_PLAY_MODE_ID });
    await controller.loadNewExercise();
    controller.freePlay.click(true);
    expect(metronome.currentConfig.beatsOfTheBar).toEqual(['accent', 'beat', 'beat', 'beat']);

    // Tapped round: marked, plain, left out, and marked again.
    expect(controller.freePlay.turnTheBeat(1)).toEqual(['accent', 'silent', 'beat', 'beat']);
    expect(controller.freePlay.turnTheBeat(1)).toEqual(['accent', 'accent', 'beat', 'beat']);
    expect(controller.freePlay.turnTheBeat(0)).toEqual(['beat', 'accent', 'beat', 'beat']);
    expect(controller.freePlay.turnTheBeat(9)).toEqual(['beat', 'accent', 'beat', 'beat']);

    // One fewer from the end, and one more plain.
    expect(controller.freePlay.changeTheBeats(-1)).toEqual(['beat', 'accent', 'beat']);
    expect(metronome.currentConfig.timeSignature.beats).toBe(3);
    expect(metronome.currentConfig.beatsOfTheBar).toEqual(['beat', 'accent', 'beat']);
    expect(controller.freePlay.changeTheBeats(1)).toEqual(['beat', 'accent', 'beat', 'beat']);

    // Never fewer than one, nor more than twelve.
    for (let press = 0; press < 5; press += 1) {
      controller.freePlay.changeTheBeats(-1);
    }
    expect(controller.settings.freePlayBeats).toEqual(['beat']);
    for (let press = 0; press < 15; press += 1) {
      controller.freePlay.changeTheBeats(1);
    }
    expect(controller.settings.freePlayBeats).toHaveLength(12);
    // Six and more beats of a crotchet each, not two of a dotted minim.
    expect(metronome.currentConfig.timeSignature.pulsesPerMeasure).toBe(12);
  });

  it('takes the tempo of taps a few at a time, held to what a metronome can play', async () => {
    const { controller, clock, metronome } = createController(true, undefined, { modeId: FREE_PLAY_MODE_ID });
    await controller.loadNewExercise();
    controller.freePlay.click(true);

    expect(controller.freePlay.tapTheTempo()).toBeNull();
    clock.advance(600);
    expect(controller.freePlay.tapTheTempo()).toBe(100);
    clock.advance(400);
    // Six hundred and four hundred apart: a hundred and twenty.
    expect(controller.freePlay.tapTheTempo()).toBe(120);
    expect(metronome.currentConfig.bpm).toBe(120);

    // A pause, and the next tap only begins again.
    clock.advance(5_000);
    expect(controller.freePlay.tapTheTempo()).toBeNull();
    expect(controller.settings.freePlayBpm).toBe(120);

    clock.advance(150);
    expect(controller.freePlay.tapTheTempo()).toBe(300);
  });

  it('lays the click out as the piece on the stand beats it, at the tempo a run of it is taken at', async () => {
    const { controller, metronome } = createController(true, undefined, { modeId: FREE_PLAY_MODE_ID });
    // Nothing on the stand, nothing to take.
    expect(controller.freePlay.clickOfThePiece()).toBeNull();
    controller.freePlay.takeTheClickFromThePiece();
    expect(controller.settings.freePlayBpm).toBe(100);
    await controller.openScore(twoBarExercise({ tempoBpm: 84 }));
    controller.freePlay.click(true);
    controller.updateSettings({ freePlayBeats: ['beat', 'beat'], freePlayBpm: 100 });

    // A beat a crotchet in 4/4, the first marked, at the run's tempo.
    expect(controller.freePlay.clickOfThePiece()).toEqual({ beats: ['accent', 'beat', 'beat', 'beat'], bpm: 84 });
    controller.freePlay.takeTheClickFromThePiece();
    expect([controller.settings.freePlayBeats, controller.settings.freePlayBpm]).toEqual([['accent', 'beat', 'beat', 'beat'], 84]);
    expect([metronome.currentConfig.beatsOfTheBar, metronome.currentConfig.bpm]).toEqual([['accent', 'beat', 'beat', 'beat'], 84]);
    // Taken at half the written tempo, half the clicks.
    controller.setTempoBpm(42);
    expect(controller.freePlay.clickOfThePiece()?.bpm).toBe(42);

    // In 6/8 two of a dotted crotchet: at 84 crotchets a minute, 56 of them.
    await controller.openScore(compoundBarExercise({ tempoBpm: 84 }));
    controller.setTempoBpm(84);
    expect(controller.freePlay.clickOfThePiece()).toEqual({ beats: ['accent', 'beat'], bpm: 56 });
    // Never slower than a metronome goes.
    controller.setTempoBpm(24);
    expect(controller.freePlay.clickOfThePiece()?.bpm).toBe(20);
    // Nor more beats than a bar laid out beat by beat may have.
    const sixteen = twoBarExercise({ timeSignature: new TimeSignature(16, 4) });
    await controller.openScore({
      ...sixteen,
      staves: sixteen.staves.map((staff) => ({
        ...staff,
        measures: [bar(...[0, 1, 2, 3].map(() => noteEntry(p(staff.clef === 'bass' ? 'C3' : 'C4'), Duration.WHOLE)))],
      })),
    });
    expect(controller.freePlay.clickOfThePiece()?.beats).toHaveLength(12);
  });

  it('keeps the beats heard, to be ruled across what was played, and lets them go with the frame', async () => {
    const { controller, metronome, clock } = createController(true, undefined, { modeId: FREE_PLAY_MODE_ID });
    await controller.loadNewExercise();
    const began = clock.now();
    controller.freePlay.click(true);

    metronome.advanceSubdivisions(5);

    // A hundred beats a minute, so six hundred milliseconds apart.
    const heard = controller.freePlay.clicksBetween(began, began + 10_000);
    expect(heard.map((beat) => beat.weight)).toEqual(['downbeat', 'beat', 'beat', 'beat', 'downbeat']);
    expect(heard.map((beat) => beat.atMs - began)).toEqual([0, 600, 1_200, 1_800, 2_400]);
    expect(controller.freePlay.clicksBetween(began, began + 1_200)).toHaveLength(3);
    // What is before the moment asked from is let go of.
    expect(controller.freePlay.clicksBetween(began + 1_000, began + 10_000)).toHaveLength(3);
    expect(controller.freePlay.clicksBetween(began, began + 10_000)).toHaveLength(3);

    // Placed ahead of being heard, a beat is kept from then, at the moment
    // it will be heard - which is not yet.
    metronome.placeAhead(1);
    expect(controller.freePlay.clicksBetween(began, clock.now())).toHaveLength(3);
    expect(controller.freePlay.clicksBetween(began, began + 10_000).at(-1)?.atMs).toBe(began + 3_000);

    // Heard lately while it goes, and after it stops for as long as a beat is.
    expect(controller.freePlay.clickHeardSince(began + 5_000)).toBe(true);
    controller.freePlay.click(false);
    expect(controller.freePlay.clickHeardSince(began + 3_000)).toBe(true);
    expect(controller.freePlay.clickHeardSince(began + 3_001)).toBe(false);

    controller.updateSettings({ modeId: FLOW_MODE_ID });
    expect(controller.freePlay.clicksBetween(Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY)).toEqual([]);
  });

  it('gives the metronome up to a performance', async () => {
    const { controller, metronome } = createController(true, undefined, {
      modeId: FREE_PLAY_MODE_ID,
      freePlayBpm: 137,
    });
    await controller.loadNewExercise();
    controller.freePlay.click(true);

    controller.listen();

    expect(controller.freePlay.isClicking).toBe(false);
    expect(metronome.isRunning).toBe(true);
    expect(metronome.currentConfig.bpm).not.toBe(controller.settings.freePlayBpm);
  });
});

describe('music played back by ear', () => {
  const round = (): Exercise => theIntervalsByEar({ semitones: [4, 7], way: 'up', seed: 3 });
  /** The question's keys the instrument was asked for, and when: the reader's own presses are heard otherwise. */
  const asked = (instrument: RecordingPitchPlayer): string[] =>
    instrument.played.filter((note) => note.velocity === 0.7).map((note) => `${String(note.midi)}@${String(note.atMs)}`);

  it('keeps every answer off the page until it is found, each found going on it, and hides them again for another run', async () => {
    const { controller, renderer, midi } = createController(false, undefined, { modeId: new WaitMode().id });
    await controller.openScore(round());
    const found = Array.from({ length: QUESTIONS_IN_A_ROUND }, (_, bar) => bar * 2 + 1);
    expect([...renderer.concealed]).toEqual(found);

    const session = controller.start();
    const first = session?.currentStep;
    for (const key of first?.expectedMidi ?? []) {
      midi.noteOn(key, 0);
    }
    // The given note is given; the answer still hidden until it is played.
    expect(renderer.concealed.has(1)).toBe(true);
    for (const key of session?.currentStep?.expectedMidi ?? []) {
      midi.noteOn(key, 0);
    }
    expect([...renderer.concealed]).toEqual(found.slice(1));
    // A run begun again hides them again.
    controller.stop();
    controller.start();
    expect([...renderer.concealed]).toEqual(found);
    controller.stop();
    playItThrough(controller, midi);
    expect([...renderer.concealed]).toEqual([]);
    // Music that is read has nothing hidden.
    await controller.openScore(twoBarExercise());
    expect([...renderer.concealed]).toEqual([]);
  });

  it('plays each bar before it is answered, again when asked, and waits for the very keys whatever the modes say', async () => {
    const { controller, instrument, midi, clock } = createController(false, undefined, {
      modeId: new FlowMode().id,
      rhythmOnly: true,
      pitchClassOnly: true,
      stopAtAMistake: true,
      handStaff: 2,
    });
    const exercise = round();
    await controller.openScore(exercise);
    const timeline = controller.currentTimeline;
    const bar = (index: number): string[] =>
      [timeline?.at(index * 2), timeline?.at(index * 2 + 1)].map((step, at) => `${String(step?.expectedMidi[0] ?? 0)}@${String(clock.now() + at * 2_000)}`);
    const firstBar = bar(0);

    const session = controller.start();
    expect(asked(instrument)).toEqual(firstBar);
    // Asked again, the bar it is at again, from now.
    clock.advance(5_000);
    instrument.played.length = 0;
    controller.questions.hearAgain();
    expect(asked(instrument)).toEqual(bar(0));
    // A wrong key is wrong and stops nothing; the same note an octave off is not the answer.
    const given = timeline?.at(0)?.expectedMidi[0] ?? 0;
    const answer = timeline?.at(1)?.expectedMidi[0] ?? 0;
    midi.noteOn(given, 0);
    midi.noteOn(answer + 12, 0);
    expect([session?.status, session?.currentStep?.index]).toEqual(['running', 1]);
    instrument.played.length = 0;
    midi.noteOn(answer, 0);
    // On into the next bar, which is heard as it is reached.
    expect(session?.currentStep?.index).toBe(2);
    expect(asked(instrument)).toEqual(bar(1));
    // Asked again there, that bar's question, not the first.
    clock.advance(5_000);
    instrument.played.length = 0;
    controller.questions.hearAgain();
    expect(asked(instrument)).toEqual(bar(1));
    // Answered to the end, it was played as Wait is, with no mode on, whatever was chosen.
    for (let guard = 0; guard < 50 && session?.status === 'running'; guard += 1) {
      for (const key of session.currentStep?.expectedMidi ?? []) {
        midi.noteOn(key, 0);
      }
    }
    expect(controller.lastPlayedWith).toEqual({ modeId: new WaitMode().id, modes: [] });
  });

  it('plays a dictation after the cadence of its key, a chord a beat and then a beat of rest, the whole phrase across its bars, and again from anywhere in it', async () => {
    const { controller, instrument, midi, clock } = createController(false, undefined, { modeId: new WaitMode().id });
    const dictation = theMelodicDictation({ fifths: -1, minor: true, bars: 2, rhythm: 'crotchets', seed: 4 });
    await controller.openScore(dictation);
    const timeline = controller.currentTimeline;
    // A beat at seventy-two crotchets a minute.
    const beatMs = 60_000 / 72;
    const phrase = (from: number): string[] => {
      const steps = (timeline?.steps ?? []).filter((step) => step.measureIndex < 2);
      return [
        ...theCadenceOfTheKey(dictation.key).flatMap((chord, at) => chord.map((key) => `${String(key)}@${String(Math.round(from + at * beatMs))}`)),
        ...steps.map((step, at) => `${String(step.expectedMidi[0] ?? 0)}@${String(Math.round(from + 5 * beatMs + at * beatMs))}`),
      ];
    };
    const heard = (): string[] =>
      instrument.played.filter((note) => note.velocity === 0.7).map((note) => `${String(note.midi)}@${String(Math.round(note.atMs ?? 0))}`);

    const session = controller.start();
    expect(heard()).toEqual(phrase(clock.now()));
    // Into its second bar: the same phrase asked again, from its key.
    for (let guard = 0; guard < 20 && (session?.currentStep?.measureIndex ?? 0) < 1; guard += 1) {
      for (const key of session?.currentStep?.expectedMidi ?? []) {
        midi.noteOn(key, 0);
      }
    }
    expect(session?.currentStep?.measureIndex).toBe(1);
    clock.advance(10_000);
    instrument.played.length = 0;
    controller.questions.hearAgain();
    expect(heard()).toEqual(phrase(clock.now()));
  });

  it('plays nothing of a phrase to be transposed, found from what is written and not heard, hiding only the bars to transpose', async () => {
    const { controller, instrument, renderer, midi } = createController(false, undefined, { modeId: new FlowMode().id });
    await controller.openScore(theTransposition({ fifths: 0, minor: false, by: 'upAFourth', seed: 6 }));
    const timeline = controller.currentTimeline;
    const hidden = [...renderer.concealed].map((index) => timeline?.at(index)?.measureIndex);
    expect(hidden.length).toBeGreaterThan(0);
    expect(hidden.every((bar) => [2, 3, 6, 7, 10, 11].includes(bar ?? -1))).toBe(true);
    const session = controller.start();
    // Through the phrase as written and into the one to transpose: nothing played for it.
    for (let guard = 0; guard < 40 && (session?.currentStep?.measureIndex ?? 0) < 2; guard += 1) {
      for (const key of session?.currentStep?.expectedMidi ?? []) {
        midi.noteOn(key, 0);
      }
    }
    controller.questions.hearAgain();
    expect([session?.currentStep?.measureIndex, asked(instrument)]).toEqual([2, []]);
    // Waited for, whatever was chosen.
    expect(session?.status).toBe('running');
  });

  it('keeps every note of a bar to be named by ear off the page, plays it when asked, and shows it once answered', async () => {
    const { controller, instrument, renderer, clock } = createController(false, undefined, { modeId: new WaitMode().id });
    await controller.openScore(theChordsNamed({ asks: 'sevenths', heard: true, seed: 2 }));
    const timeline = controller.currentTimeline;
    const ofBar = (bar: number): number[] => (timeline?.steps ?? []).filter((step) => step.measureIndex === bar).map((step) => step.index);
    expect([...renderer.concealed].sort((one, other) => one - other)).toEqual(Array.from({ length: CHORDS_IN_A_ROUND }, (_, bar) => ofBar(bar)).flat());
    // Asked, the bar's chord heard from now.
    clock.advance(3_000);
    controller.questions.hearTheBarNamed(4);
    expect(asked(instrument)).toEqual((timeline?.at(ofBar(4)[0] ?? 0)?.notes ?? []).map((note) => `${String(note.midi)}@${String(clock.now())}`));
    // Answered, on the page.
    controller.questions.showTheBarNamed(4);
    expect(ofBar(4).some((index) => renderer.concealed.has(index))).toBe(false);
    expect(ofBar(5).every((index) => renderer.concealed.has(index))).toBe(true);
    // Read off the page, nothing kept off it and nothing heard.
    instrument.played.length = 0;
    await controller.openScore(theChordsNamed({ asks: 'sevenths', heard: false, seed: 2 }));
    controller.questions.hearTheBarNamed(4);
    expect([[...renderer.concealed], asked(instrument)]).toEqual([[], []]);
  });

  it('plays a rhythm to tap back in time: no count-in, the bar waiting for the downbeat the reader gives on any key', async () => {
    const { controller, instrument, midi, metronome, clock } = createController(false, undefined, {
      modeId: new WaitMode().id,
      countInBars: 1,
      rhythmOnly: false,
      clickOn: true,
    });
    await controller.openScore(theRhythmicDictation({ level: 'simple', seed: 3 }));
    const session = controller.start();
    // The question heard at once, once, with no bar counted in before it: the run waiting for the downbeat the reader gives.
    const first = asked(instrument);
    expect([session?.status, first.length > 0]).toEqual(['counting-in', true]);
    // Any key is the downbeat, once the bar is heard; the bar it begins, asked already, not asked again.
    const began: number[] = [];
    session?.events.on('barBegan', ({ stepIndex }) => {
      began.push(stepIndex);
    });
    metronome.advanceSubdivisions(1);
    clock.advance(Math.max(...instrument.stopped.map((note) => note.atMs ?? 0)) - clock.now());
    midi.noteOn(30, clock.now());
    expect([session?.status, began, asked(instrument)]).toEqual(['running', [0], first]);
    // Played in time from the bar line, any key counting, whatever was chosen.
    controller.stop();
    expect(controller.lastPlayedWith).toEqual({ modeId: BAR_MODE_ID, modes: ['rhythm'] });
  });

  it('begins no bar of a rhythm while it is being played: not on the press that began the run, nor on a late tap of the bar before', async () => {
    const { controller, instrument, midi, metronome, clock } = createController(false, undefined, { modeId: new WaitMode().id, clickOn: true });
    await controller.openScore(theRhythmicDictation({ level: 'simple', seed: 3 }));
    const heard: number[] = [];
    controller.events.on('listeningUntil', ({ atMs }) => {
      heard.push(atMs);
    });
    const lastHeard = (): number => Math.max(...instrument.stopped.map((note) => note.atMs ?? 0));
    const session = controller.start();
    const began: number[] = [];
    session?.events.on('barBegan', ({ stepIndex }) => {
      began.push(stepIndex);
    });
    // Heard until its last note stops; a press before then, the one the run began on, begins nothing.
    expect(heard).toEqual([lastHeard()]);
    midi.noteOn(30, clock.now());
    metronome.advanceSubdivisions(1);
    midi.noteOn(30, (heard[0] ?? 0) - 1);
    expect([session?.status, began]).toEqual(['running', []]);
    // Heard, the next press is the downbeat.
    clock.advance((heard[0] ?? 0) - clock.now());
    midi.noteOn(30, clock.now());
    expect(began).toEqual([0]);
    // Through the bar, every note of it tapped: a tap after, late, takes the reader to the next bar, heard from now, and does not begin it.
    for (let guard = 0; guard < 40 && session?.currentStep?.measureIndex === 0; guard += 1) {
      const step = session.currentStep;
      const next = controller.currentTimeline?.at(step.index + 1) ?? null;
      for (const key of step.expectedMidi) {
        midi.noteOn(key, clock.now());
      }
      if (next !== null && next.measureIndex !== 0) {
        break;
      }
      metronome.advanceSubdivisions(1);
    }
    midi.noteOn(30, clock.now());
    expect([session?.currentStep?.measureIndex, heard.length, heard[1] === lastHeard(), began.length]).toEqual([1, 2, true, 1]);
    // Heard, it is.
    clock.advance((heard[1] ?? 0) - clock.now());
    midi.noteOn(30, clock.now());
    expect(began.length).toBe(2);
  });

  it('waits for no question of music played back note by note to be heard: an answer given early is the answer', async () => {
    const { controller, midi, clock } = createController(false, undefined, { modeId: new WaitMode().id });
    await controller.openScore(theIntervalsByEar({ semitones: [7], way: 'up', seed: 4 }));
    const heard: number[] = [];
    controller.events.on('listeningUntil', ({ atMs }) => {
      heard.push(atMs);
    });
    const session = controller.start();
    for (let guard = 0; guard < 10 && session?.currentStep?.index === 0; guard += 1) {
      for (const key of session.currentStep.expectedMidi) {
        midi.noteOn(key, clock.now());
      }
    }
    const answer = session?.currentStep;
    for (const key of answer?.expectedMidi ?? []) {
      midi.noteOn(key, clock.now());
    }
    expect([heard, session?.currentStep?.index]).toEqual([[], (answer?.index ?? 0) + 1]);
  });

  it('begins no run and gives no performance of music answered by name, the keys beginning nothing either; music read begins as ever', async () => {
    // A run asked the reader to play bars whose question is what they are -
    // hidden, where heard - and a performance played every answer of the round.
    const { controller, midi, clock } = createController(false, undefined, { modeId: new WaitMode().id, immediateStart: true });
    await controller.openScore(theChordsNamed({ asks: 'quality', heard: true, seed: 2 }));
    const firstChord = controller.currentTimeline?.at(0)?.expectedMidi ?? [];
    expect([controller.isAnsweredByName, firstChord.length > 0]).toEqual([true, true]);
    // The chord asked, struck while working it out: nothing begun.
    for (const key of firstChord) {
      midi.noteOn(key, clock.now());
    }
    const byKeys = controller.session?.status ?? null;
    const byStart = controller.start();
    controller.updateSettings({ modeId: LISTEN_MODE_ID });
    controller.listen();
    expect([byKeys, byStart, controller.isListening]).toEqual([null, null, false]);

    // Music that is read: the keys and Start begin it, and it is heard.
    controller.updateSettings({ modeId: new WaitMode().id });
    await controller.openScore(twoBarExercise({ tempoBpm: 60 }));
    for (const key of controller.currentTimeline?.at(0)?.expectedMidi ?? []) {
      midi.noteOn(key, clock.now());
    }
    expect([controller.isAnsweredByName, controller.session?.status]).toEqual([false, 'running']);
    controller.stop();
    expect(controller.start()).not.toBeNull();
    controller.stop();
    controller.updateSettings({ modeId: LISTEN_MODE_ID });
    controller.listen();
    expect(controller.isListening).toBe(true);
  });

  it('hears a phrase named by its degrees after its key, over every bar it runs over, and each degree offered in its rhythm', async () => {
    const { controller, instrument, renderer, clock } = createController(false, undefined, { modeId: new WaitMode().id });
    const round = theMelodicDictationNamed({ fifths: -1, minor: true, bars: 2, rhythm: 'quavers', seed: 4 });
    await controller.openScore(round);
    const timeline = controller.currentTimeline;
    const ofThePhrase = (timeline?.steps ?? []).filter((step) => step.measureIndex < 2 && step.notes.length > 0);
    const beatMs = 60_000 / 72;
    const heard = (): string[] => instrument.played.filter((note) => note.velocity === 0.7).map((note) => `${String(note.midi)}@${String(Math.round(note.atMs ?? 0))}`);
    // Kept off the page, every bar of every phrase.
    expect(renderer.concealed.size).toBe((timeline?.steps ?? []).filter((step) => step.notes.length > 0).length);

    clock.advance(1_000);
    controller.questions.hearTheBarNamed(0);
    const from = clock.now();
    expect(heard()).toEqual([
      ...theCadenceOfTheKey(round.key).flatMap((chord, at) => chord.map((key) => `${String(key)}@${String(Math.round(from + at * beatMs))}`)),
      ...ofThePhrase.map((step) => `${String(step.notes[0]?.midi ?? 0)}@${String(Math.round(from + 5 * beatMs + (step.onsetTicks / Duration.QUARTER.ticks) * beatMs))}`),
    ]);

    // An answer offered for its third note: the phrase in its own rhythm, that note moved, no cadence.
    clock.advance(10_000);
    instrument.played.length = 0;
    const part = round.byName?.[0]?.parts[2];
    const other = (part?.choices ?? []).find((choice) => choice !== part?.answer) ?? '';
    controller.questions.hearTheAnswerAs(0, 2, other);
    const now = clock.now();
    expect(heard()).toEqual(
      (part?.heardAs?.[other] ?? []).map((keys, at) => `${String(keys[0] ?? 0)}@${String(Math.round(now + ((ofThePhrase[at]?.onsetTicks ?? 0) / Duration.QUARTER.ticks) * beatMs))}`),
    );
    // Shown once answered, the whole of it.
    controller.questions.showTheBarNamed(0);
    expect(ofThePhrase.some((step) => renderer.concealed.has(step.index))).toBe(false);
  });

  it('counts the questions of music played back found with no key wrong, one after another, a run at a time', async () => {
    const { controller, midi, clock } = createController(false, undefined, { modeId: new WaitMode().id });
    await controller.openScore(round());
    const timeline = controller.currentTimeline;
    const found = vi.fn();
    controller.events.on('questionFound', found);
    const play = (bar: number, wrongFirst: boolean): void => {
      for (const step of [timeline?.at(bar * 2), timeline?.at(bar * 2 + 1)]) {
        if (wrongFirst && step === timeline?.at(bar * 2 + 1)) {
          midi.noteOn((step?.expectedMidi[0] ?? 60) + 1, clock.now());
        }
        for (const key of step?.expectedMidi ?? []) {
          midi.noteOn(key, clock.now());
        }
      }
    };
    controller.start();
    const before = controller.questions.foundInARow;
    play(0, false);
    const one = controller.questions.foundInARow;
    play(1, false);
    play(2, true);
    const broken = controller.questions.foundInARow;
    play(3, false);
    expect([before, one, broken, controller.questions.foundInARow]).toEqual([null, { inARow: 1, most: 1 }, { inARow: 0, most: 2 }, { inARow: 1, most: 2 }]);
    expect(found.mock.calls.map(([event]) => (event as { right: boolean }).right)).toEqual([true, true, false, true]);
    // Begun again, counted again; music that is read asks none.
    controller.stop();
    controller.start();
    expect(controller.questions.foundInARow).toBeNull();
    controller.stop();
    await controller.openScore(twoBarExercise());
    controller.start();
    for (const key of controller.currentTimeline?.at(0)?.expectedMidi ?? []) {
      midi.noteOn(key, clock.now());
    }
    expect([controller.questions.foundInARow, found.mock.calls.length]).toEqual([null, 4]);
  });

  it('keeps a round of naming among the readings of its music by the share answered right, and nothing for music that is read', async () => {
    const history = new PracticeHistory(new InMemorySettingsStore());
    const { controller } = createController(false, undefined, { modeId: new WaitMode().id }, history);
    await controller.openScore(theChordsNamed({ asks: 'quality', heard: true, seed: 2 }));
    controller.questions.recordTheRoundNamed({ right: 7, of: 10 });
    controller.questions.recordTheRoundNamed({ right: 0, of: 0 });
    await controller.openScore(twoBarExercise());
    controller.questions.recordTheRoundNamed({ right: 10, of: 10 });
    expect(
      history.lastReadings(5).map((reading) => [reading.key, reading.overall, reading.grade, reading.completed, reading.notes, reading.picture]),
    ).toEqual([['score:Chords by ear', 0.7, 'C', true, undefined, undefined]]);
  });

  it('plays a bar named as an answer offered would have it, each moment for half a bar of the round, and nothing for an answer that is no sound', async () => {
    const { controller, instrument, clock } = createController(false, undefined, { modeId: new WaitMode().id });
    const round = theIntervalsNamed({ semitones: [3, 7], way: 'up', seed: 4 });
    await controller.openScore(round);
    clock.advance(2_500);
    const now = clock.now();
    const asked = (): string[] => instrument.played.filter((note) => note.velocity === 0.7).map((note) => `${String(note.midi)}@${String(note.atMs)}`);
    const stopped = (): string[] => instrument.stopped.map((note) => `${String(note.midi)}@${String(note.atMs)}`);
    const [[given = 0] = [], [other = 0] = []] = round.byName?.[3]?.parts[0]?.heardAs?.['P5'] ?? [];
    // Half a bar of four crotchets at sixty: two seconds.
    controller.questions.hearTheAnswerAs(3, 0, 'P5');
    expect([asked(), stopped()]).toEqual([
      [`${String(given)}@${String(now)}`, `${String(other)}@${String(now + 2_000)}`],
      [`${String(given)}@${String(now + 2_000)}`, `${String(other)}@${String(now + 4_000)}`],
    ]);
    expect(other - given).toBe(7);
    // No such answer, no such part, no such bar: nothing.
    instrument.played.length = 0;
    controller.questions.hearTheAnswerAs(3, 0, 'M7');
    controller.questions.hearTheAnswerAs(3, 1, 'P5');
    controller.questions.hearTheAnswerAs(30, 0, 'P5');
    expect(asked()).toEqual([]);
  });

  it('hears each answer, and each question, of a bar named alone: what was sounding put out, what had yet to begin taken back', async () => {
    // Two answers pressed one after the other rang together, two chords at once.
    const { controller, instrument, clock } = createController(false, undefined, { modeId: new WaitMode().id });
    const round = theIntervalsNamed({ semitones: [3, 7], way: 'up', seed: 4 });
    await controller.openScore(round);
    const as = (choice: string): readonly (readonly number[])[] => round.byName?.[3]?.parts[0]?.heardAs?.[choice] ?? [];
    const [[given = 0] = [], [fifth = 0] = []] = as('P5');
    const [, [third = 0] = []] = as('m3');
    clock.advance(1_000);
    controller.questions.hearTheAnswerAs(3, 0, 'P5');
    clock.advance(500);
    const stopsBefore = instrument.stopped.length;
    controller.questions.hearTheAnswerAs(3, 0, 'm3');
    const heard = instrument.heard.filter((note) => note.velocity === 0.7).map((note) => `${String(note.midi)}@${String(note.atMs)}`);
    expect([heard, instrument.stopped.slice(stopsBefore, stopsBefore + 2).map((note) => `${String(note.midi)}@${String(note.atMs)}`)]).toEqual([
      // The fifth that had yet to sound never does; the third sounds after the note given again.
      [`${String(given)}@1000`, `${String(given)}@1500`, `${String(third)}@3500`],
      [`${String(given)}@1500`, `${String(fifth)}@1500`],
    ]);

    // And a question heard puts out an answer still sounding, as an answer puts out a question.
    await controller.openScore(theChordsNamed({ asks: 'quality', heard: true, seed: 2 }));
    clock.advance(1_000);
    controller.questions.hearTheBarNamed(0);
    const questionKeys = instrument.played.slice(-3).map((note) => note.midi);
    clock.advance(300);
    const before = instrument.stopped.length;
    controller.questions.hearTheAnswerAs(0, 0, 'Minor');
    expect(instrument.stopped.slice(before, before + questionKeys.length).map((note) => `${String(note.midi)}@${String(note.atMs)}`)).toEqual(
      questionKeys.map((key) => `${String(key)}@${String(clock.now())}`),
    );
  });

  it('asks for bars laid out by their time where a question has several notes to find, and of no other music', async () => {
    // How many notes a bar hides is part of finding them; one note says nothing by it.
    const { controller, renderer } = createController(false, undefined, { modeId: new WaitMode().id });
    const asked: string[] = [];
    for (const music of [
      theRhythmicDictation({ level: 'simple', seed: 3 }),
      theMelodicDictation({ fifths: -1, minor: true, bars: 2, rhythm: 'crotchets', seed: 4 }),
      theTransposition({ fifths: 0, minor: false, by: 'upAFourth', seed: 6 }),
      round(),
      theChordsNamed({ asks: 'quality', heard: true, seed: 2 }),
      twoBarExercise(),
    ]) {
      await controller.openScore(music);
      asked.push(`${music.title}: ${String(renderer.loadedLayout.barsByTheirTime)}`);
    }
    expect(asked).toEqual([
      'Rhythmic dictation: true',
      'Melodic dictation: true',
      `${theTransposition({ fifths: 0, minor: false, by: 'upAFourth', seed: 6 }).title}: true`,
      'Intervals played back: false',
      'Chords by ear: false',
      `${twoBarExercise().title}: false`,
    ]);
  });

  it('asks nothing of music that is read', async () => {
    const { controller, instrument } = createController(false, undefined, { modeId: new WaitMode().id });
    await controller.openScore(twoBarExercise());
    controller.start();
    controller.questions.hearAgain();
    expect(asked(instrument)).toEqual([]);
  });
});
