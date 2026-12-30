import { SoundFontShelf } from '../../src/infrastructure/audio/SoundFontShelf.js';
import { MemoryShelfDatabase, RecordingFontInstrument } from './soundFontShelf.js';
import { readFileSync } from 'node:fs';
import type { CloudFile, ICloudDrive } from '../../src/application/ports/ICloudDrive.js';
import type { ICodeSignIn, SignInCode } from '../../src/application/ports/ICodeSignIn.js';
import type { ITimingTrail } from '../../src/application/ports/ITimingTrail.js';
import { LibrarySync } from '../../src/application/LibrarySync.js';
import { SettingsSync } from '../../src/application/SettingsSync.js';
import { DriveSync } from '../../src/application/DriveSync.js';
import { SketchSync } from '../../src/application/SketchSync.js';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { PracticeController } from '../../src/application/PracticeController.js';
import { FlowMode } from '../../src/application/modes/FlowMode.js';
import { PracticeModeRegistry } from '../../src/application/modes/PracticeModeRegistry.js';
import { BarMode } from '../../src/application/modes/BarMode.js';
import { NoteMode } from '../../src/application/modes/NoteMode.js';
import { WaitMode } from '../../src/application/modes/WaitMode.js';
import { HOLD_MS } from '../../src/shared/holding.js';
import { LISTEN_MODE_ID, knownFrameIds } from '../../src/application/modes/ListenFrame.js';
import type { AppRuntime } from '../../src/composition/createApp.js';
import type { IMediaKeys, WhatIsSounding } from '../../src/application/ports/IMediaKeys.js';
import { ExercisePresetRegistry } from '../../src/domain/generation/ExercisePresetRegistry.js';
import { BUILT_IN_PRESETS } from '../../src/domain/generation/presets.js';
import { BUILT_IN_RHYTHM_PROFILES } from '../../src/domain/generation/rhythmProfiles.js';
import { RhythmProfileRegistry } from '../../src/domain/generation/RhythmProfile.js';
import { PracticeLadder } from '../../src/application/ladder/PracticeLadder.js';
import { PerformanceRecorder } from '../../src/application/PerformanceRecorder.js';
import { ControlBinding } from '../../src/application/ControlBinding.js';
import { DrillProgress } from '../../src/application/drill/DrillProgress.js';
import { TakeLibrary } from '../../src/application/TakeLibrary.js';
import { SketchLibrary } from '../../src/application/SketchLibrary.js';
import { SketchVersions } from '../../src/application/SketchVersions.js';
import { TakeOnOffer } from '../../src/application/TakeOnOffer.js';
import { TakePlayer } from '../../src/application/TakePlayer.js';
import { BackupService } from '../../src/application/Backup.js';
import { ChangesHere } from '../../src/application/ChangesHere.js';
import { DeviceBackup } from '../../src/application/DeviceBackup.js';
import {
  COUNTED,
  DEFAULT_STORAGE_KEY,
  PASSING_KEYS,
  PUT_TOGETHER,
  TAKES_STORAGE_KEY,
} from '../../src/infrastructure/storage/LocalStorageSettingsStore.js';
import { ScoreLibrary } from '../../src/application/ScoreLibrary.js';
import { InMemoryScoreStore } from '../../src/application/ports/IScoreStore.js';
import { TimeToday } from '../../src/application/TimeToday.js';
import { PracticeHistory } from '../../src/application/PracticeHistory.js';
import { RecordingFileSink } from '../../src/application/ports/IFileSink.js';
import { BUILT_IN_GRADES } from '../../src/application/ladder/grades.js';
import { BUILT_IN_LADDER } from '../../src/application/ladder/ladderSteps.js';
import { MusicXmlSerializer } from '../../src/domain/notation/MusicXmlSerializer.js';
import { PrintedOnce } from '../../src/domain/notation/printedOnce.js';
import { AccuracyScoringStrategy, TimingWeightedScoringStrategy } from '../../src/domain/scoring/strategies.js';
import { ScoringStrategyRegistry } from '../../src/domain/scoring/ScoringStrategyRegistry.js';
import { ScoreFileImporter } from '../../src/infrastructure/notation/ScoreFileImporter.js';
import type { KeyboardTarget } from '../../src/infrastructure/midi/ComputerKeyboardMidiSource.js';
import { ComputerKeyboardMidiSource } from '../../src/infrastructure/midi/ComputerKeyboardMidiSource.js';
import { FakeScoreRenderer } from '../../src/infrastructure/testing/FakeScoreRenderer.js';
import { ManualClock } from '../../src/infrastructure/testing/ManualClock.js';
import { ManualMetronome } from '../../src/infrastructure/testing/ManualMetronome.js';
import { MockMidiAdapter } from '../../src/infrastructure/testing/MockMidiAdapter.js';
import { ScriptedMicrophone } from '../../src/infrastructure/testing/ScriptedMicrophone.js';
import { RecordingPitchPlayer } from '../../src/infrastructure/testing/RecordingPitchPlayer.js';
import { RecordingHitSound } from '../../src/infrastructure/testing/RecordingHitSound.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import type { IAudioWaking } from '../../src/application/ports/IAudioWaking.js';
import type { IScreenWake } from '../../src/application/ports/IScreenWake.js';
import { SettingsRepository } from '../../src/application/SettingsRepository.js';
import type { IVolumeControl } from '../../src/application/ports/IVolumeControl.js';
import type { SampleLoading } from '../../src/application/ports/IPitchPlayer.js';
import { AppView } from '../../src/ui/AppView.js';

/** A device that starts asleep only when a test says so, and can be woken. */
class TestAudioWaking implements IAudioWaking {
  private running = true;
  private readonly listeners: (() => void)[] = [];

  asleep(): void {
    this.running = false;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }

  awake(): boolean {
    return this.running;
  }

  wake(): void {
    this.running = true;
    for (const listener of [...this.listeners]) {
      listener();
    }
  }

  onChange(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => undefined;
  }
}

/** Remembers whether the screen was asked to stay up, and how often. */
class CountingScreenWake implements IScreenWake {
  held = false;
  holds = 0;
  releases = 0;

  hold(): void {
    this.held = true;
    this.holds += 1;
  }

  release(): void {
    this.held = false;
    this.releases += 1;
  }
}

// Resolved from the project root: in a jsdom environment `import.meta.url` is
// served over http, so it cannot be turned into a file path.
export const INDEX_HTML = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

/**
 * The views a test has made, so that each can be let go of at the end of it.
 *
 * `mountRealMarkup` puts a fresh body up between tests, which takes every
 * listener bound to an *element* with it - but not the ones bound to the
 * `document`, which are the keys. Left alone they piled up: by the end of the
 * file a single key press ran three hundred handlers, each querying a document
 * that had grown, and the tests that press keys crept from a fraction of a
 * second to several. Under a whole suite they crossed the timeout, which is why
 * a different two of them failed on every run.
 */
const viewsMadeThisTest: AppView[] = [];

/** Installs the real markup, so a renamed id fails this test rather than production. */
export function mountRealMarkup(): void {
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(INDEX_HTML)?.[1] ?? '';
  document.body.innerHTML = body.replace(/<script[\s\S]*?<\/script>/g, '');
}

/** Records what the sample selector asked for. */
class FakeSampleLibrary {
  ready = false;
  loading: SampleLoading = 'lazy';
  loadCalls = 0;

  setLoading(mode: SampleLoading): void {
    this.loading = mode;
  }

  load(): Promise<void> {
    this.loadCalls += 1;
    return Promise.resolve();
  }
}

/** Records the pedal, so the view's routing can be checked. */
class FakeSustain {
  sustained = false;

  setSustain(down: boolean): void {
    this.sustained = down;
  }
}

/** Records what the sliders asked for. */
class FakeVolume implements IVolumeControl {
  volume = 1;

  setVolume(volume: number): void {
    this.volume = volume;
  }
}

export interface Rig {
  readonly runtime: AppRuntime;
  readonly screenWake: CountingScreenWake;
  readonly audioWaking: TestAudioWaking;
  readonly mediaKeys: RecordingMediaKeys;
  readonly view: AppView;
  readonly instrument: RecordingPitchPlayer;
  readonly hitSound: RecordingHitSound;
  readonly drumKit: RecordingPitchPlayer;
  readonly metronome: ManualMetronome;
  readonly midi: MockMidiAdapter;
  readonly microphone: ScriptedMicrophone;
  readonly renderer: FakeScoreRenderer;
  readonly clock: ManualClock;
  readonly store: InMemorySettingsStore;
  readonly settings: SettingsRepository;
  readonly metronomeVolume: FakeVolume;
  readonly instrumentVolume: FakeVolume;
  readonly playbackVolume: FakeVolume;
  readonly sustain: FakeSustain;
  readonly samples: FakeSampleLibrary;
  readonly soundFonts: SoundFontShelf;
  readonly fontInstrument: RecordingFontInstrument;
  readonly recorder: PerformanceRecorder;
  readonly volumeKnob: ControlBinding;
  readonly metronomeKnob: ControlBinding;
  readonly takes: TakeLibrary;
  readonly sketches: SketchLibrary;
  readonly sketchVersions: SketchVersions;
  readonly scores: ScoreLibrary;
  readonly scoreStore: InMemoryScoreStore;
  readonly files: RecordingFileSink;
  readonly drive: FolderDrive;
  readonly trail: HeldTrail;
}

/** The timings kept for the next visit, held in memory. */
class HeldTrail implements ITimingTrail {
  kept: readonly string[] = [];

  keep(lines: readonly string[]): void {
    this.kept = [...lines];
  }

  lastKept(): readonly string[] {
    return this.kept;
  }
}

/** A drive folder held in memory, standing in for Google's. */
class FolderDrive implements ICloudDrive, ICodeSignIn {
  readonly files = new Map<string, { id: string; content: string }>();
  /** Out, unless a test signs in: then a Sync button standing by the clock presses itself. */
  signedIn = false;
  prepared = 0;
  /** Built without the client that signs in by a code, unless a test says otherwise. */
  available = false;
  /** Confirms the code the moment it is shown, unless a test says otherwise. */
  signInWithCode = (show: (code: SignInCode) => void): Promise<void> => {
    show({ code: 'ABCD-EFGH', url: 'https://www.google.com/device' });
    this.signedIn = true;
    return Promise.resolve();
  };
  private made = 0;

  prepare(): void {
    this.prepared += 1;
  }

  connect(): Promise<void> {
    return Promise.resolve();
  }

  list(): Promise<readonly CloudFile[]> {
    return Promise.resolve([...this.files].map(([name, file]) => ({ id: file.id, name })));
  }

  read(id: string): Promise<string> {
    const found = [...this.files.values()].find((file) => file.id === id);
    return found === undefined ? Promise.reject(new Error('gone')) : Promise.resolve(found.content);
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
    const id = replacing ?? `file-${String((this.made += 1))}`;
    this.files.set(name, { id, content });
    return Promise.resolve({ id, name });
  }
}

/**
 * The keys on the screen, played into the rig's one keyboard - which is what
 * the controller and the instrument both hear here, as the composite source
 * is in `createApp`.
 */
function keysOnTheScreen(midi: MockMidiAdapter, clock: ManualClock): AppRuntime['screenKeys'] {
  const held = new Set<number>();
  const release = (key: number): void => {
    if (held.delete(key)) {
      midi.noteOff(key, clock.now());
    }
  };
  return {
    subscribe: () => () => undefined,
    press: (key) => {
      if (!held.has(key)) {
        held.add(key);
        midi.noteOn(key, clock.now());
      }
    },
    release,
    releaseAll: () => {
      for (const key of [...held]) {
        release(key);
      }
    },
  };
}

export function createRig(
  webMidiOverride?: AppRuntime['webMidi'],
  store: InMemorySettingsStore = new InMemorySettingsStore(),
  scoreStore: InMemoryScoreStore = new InMemoryScoreStore(),
  drillStore: InMemorySettingsStore = new InMemorySettingsStore(),
  fontDatabase: MemoryShelfDatabase = new MemoryShelfDatabase(),
): Rig {
  const clock = new ManualClock();
  const fontInstrument = new RecordingFontInstrument();
  const soundFonts = new SoundFontShelf(fontDatabase, fontInstrument);
  const midi = new MockMidiAdapter({ clock });
  const metronome = new ManualMetronome(clock);
  const renderer = new FakeScoreRenderer();
  const presets = new ExercisePresetRegistry().registerAll(BUILT_IN_PRESETS);
  const modes = new PracticeModeRegistry().registerAll([
    new WaitMode(),
    new FlowMode(),
    new BarMode(),
    new NoteMode(),
  ]);
  const rhythms = new RhythmProfileRegistry().registerAll(BUILT_IN_RHYTHM_PROFILES);
  const instrument = new RecordingPitchPlayer();
  const hitSound = new RecordingHitSound();
  const drumKit = new RecordingPitchPlayer();
  const screenWake = new CountingScreenWake();
  // Awake unless a test says otherwise, which is what a desk browser is.
  const audioWaking = new TestAudioWaking();
  const mediaKeys = new RecordingMediaKeys();
  const ladder = new PracticeLadder(BUILT_IN_LADDER, BUILT_IN_GRADES);
  const recorder = new PerformanceRecorder(clock);
  recorder.listenTo(midi);
  const volumeKnob = new ControlBinding();
  volumeKnob.listenTo(midi);
  const metronomeKnob = new ControlBinding();
  metronomeKnob.listenTo(midi);
  const changesHere = new ChangesHere(() => Date.now());
  const takeStore = changesHere.watching(new InMemorySettingsStore());
  const takes = new TakeLibrary(takeStore);
  const sketchVersions = new SketchVersions(new InMemorySettingsStore(), () => Date.now());
  const sketches = new SketchLibrary(new InMemorySettingsStore(), () => Date.now(), sketchVersions);
  const takeOnOffer = new TakeOnOffer(recorder, takes, () => Date.now());
  const files = new RecordingFileSink();
  const importer = new ScoreFileImporter();
  // As `createApp` has it.
  const serializer = new PrintedOnce(new MusicXmlSerializer());
  const scores = new ScoreLibrary({
    store: scoreStore,
    serializer,
    importer,
    keeper: { askToKeep: () => Promise.resolve(null) },
  });
  const scorings = new ScoringStrategyRegistry().registerAll([
    new AccuracyScoringStrategy(),
    new TimingWeightedScoringStrategy(),
  ]);

  const settings = new SettingsRepository(store, {
    presetIds: presets.list().map((preset) => preset.id),
    modeIds: knownFrameIds(modes.list().map((mode) => mode.id)),
    rhythmProfileIds: rhythms.list().map((profile) => profile.id),
    ladderStepIds: ladder.list().map((step) => step.id),
  });
  const restored = settings.load();
  const metronomeVolume = new FakeVolume();
  const instrumentVolume = new FakeVolume();
  const playbackVolume = new FakeVolume();
  const sustain = new FakeSustain();
  const samples = new FakeSampleLibrary();

  const controller = new PracticeController({
    presets,
    rhythms,
    modes,
    serializer,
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
    playbackInstrument: instrument,
    clock,
    scorings,
    ladder,
    drillProgress: (() => {
      const progress = new DrillProgress(drillStore);
      progress.load();
      return progress;
    })(),
    initialSettings: {
      countInBars: 0,
      clickOn: false,
      matchToleranceMs: Number.POSITIVE_INFINITY,
      ...restored.practice,
    },
  });
  controller.events.on('settingsChanged', ({ settings: current }) => {
    settings.savePractice(current, Date.now());
  });
  // As `createApp` has it.
  recorder.followTheClick(controller.events);

  const takePlayer = new TakePlayer({ instrument, clock });
  const microphone = new ScriptedMicrophone();
  const backup = new BackupService({
    stores: new Map([
      [DEFAULT_STORAGE_KEY, store],
      [TAKES_STORAGE_KEY, takeStore],
    ]),
    together: PUT_TOGETHER,
    scoreStore,
    clock,
    reread: async () => {
      takes.load();
      await scores.load();
    },
  });

  // Its own, so a test can put readings in it and see them listed.
  const practiceHistory = new PracticeHistory(new InMemorySettingsStore());

  // What the device keeps, as a browser that answers everything would say it.
  const storage = {
    read: () =>
      Promise.resolve({
        usedBytes: 42 * 1024 * 1024,
        quotaBytes: 100 * 1024 * 1024 * 1024,
        persisted: false,
        parts: [
          { kind: 'scores' as const, bytes: 12 * 1024 * 1024, count: 98 },
          { kind: 'sound' as const, bytes: 20 * 1024 * 1024, count: null },
        ],
        shelves: [
          { name: 'settings', characters: 3_000 },
          { name: 'takes', characters: 1_200_000 },
        ],
      }),
  };

  const drive = new FolderDrive();
  const trail = new HeldTrail();
  const librarySync = new LibrarySync({ drive, store: scoreStore, reload: () => scores.load() });
  const sketchSync = new SketchSync({ drive, sketches });
  let devices = 0;
  const deviceBackup = new DeviceBackup({
    drive,
    backup,
    memory: new InMemorySettingsStore(),
    changes: changesHere,
    device: 'iPad',
    newId: () => `made${String((devices += 1))}`,
    counted: COUNTED,
    settingsKey: DEFAULT_STORAGE_KEY,
    passing: PASSING_KEYS,
    now: () => Date.now(),
  });
  const driveSync = new DriveSync({
    library: librarySync,
    sketches: sketchSync,
    device: deviceBackup,
    sketchesUnsentSinceMs: () => sketches.unsentSinceMs,
    settings: new SettingsSync({
      drive,
      settings,
      apply: (practice) => {
        controller.updateSettings(practice);
      },
    }),
    scores: () => scores.list(),
    repository: settings,
    now: () => Date.now(),
  });

  const runtime: AppRuntime = {
    controller,
    history: practiceHistory,
    timeToday: new TimeToday(new InMemorySettingsStore()),
    presets,
    rhythms,
    ladder,
    recorder,
    takePlayer,
    midi,
    microphone,
    backup,
    storage,
    trail,
    cloudDrive: drive,
    codeSignIn: drive,
    librarySync,
    sketchSync,
    deviceBackup,
    driveSync,
    volumeKnob,
    metronomeKnob,
    takes,
    sketches,
    sketchVersions,
    takeOnOffer,
    scores,
    files,
    importer,
    serializer,
    scorings,
    modes,
    webMidi: webMidiOverride ?? midi,
    computerKeyboard: new ComputerKeyboardMidiSource(
      document as unknown as KeyboardTarget,
      clock,
    ),
    screenKeys: keysOnTheScreen(midi, clock),
    // The same object the session sounds through, as in `createApp`: one
    // instrument stands behind the reader's keys, the playback and the rest's
    // chime, and splitting it here hid a note that was left ringing.
    pitchPlayer: instrument,
    hitSound,
    drumKit,
    screenWake,
    audio: audioWaking,
    mediaKeys,
    sustain,
    samples,
    renderer,
    clock,
    settings,
    metronomeClick: metronome,
    metronomeVolume,
    instrumentVolume,
    playbackVolume,
    soundFonts,
    dispose: () => undefined,
  };

  const view = new AppView(runtime, document);
  viewsMadeThisTest.push(view);
  return {
    runtime,
    view,
    screenWake,
    audioWaking,
    mediaKeys,
    instrument,
    hitSound,
    drumKit,
    metronome,
    midi,
    microphone,
    renderer,
    clock,
    store,
    settings,
    metronomeVolume,
    instrumentVolume,
    playbackVolume,
    sustain,
    samples,
    soundFonts,
    fontInstrument,
    recorder,
    volumeKnob,
    metronomeKnob,
    takes,
    sketches,
    sketchVersions,
    scores,
    scoreStore,
    drive,
    files,
    trail,
  };
}

/**
 * A tap on the drawing as a browser sends it: down, up, and the click after -
 * a finger's unless said otherwise, which adds a note to those chosen or
 * takes it out.
 */
export function tapTheDrawing(init: PointerEventInit, on: Element = element('roll-body')): void {
  for (const type of ['pointerdown', 'pointerup']) {
    on.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 31, ...init }));
  }
  on.dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
}

export function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) {
    throw new Error(`#${id} is missing from index.html`);
  }
  return found as T;
}

/** The Modes sheet's button for a frame, by the slug it is marked with. */
export function frameButton(slug: string): HTMLButtonElement {
  const found = element('modes-grid').querySelector<HTMLButtonElement>(`button[data-frame="${slug}"]`);
  if (found === null) {
    throw new Error(`no button for the ${slug} frame`);
  }
  return found;
}

/** Where the MIDI viewer's head stands, in seconds, as its line is told. */
export function headAt(drawn: Element | null | undefined): string | undefined {
  return drawn?.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-at');
}

/** A press and a let-go on a sheet's dimmed area, outside its panel. */
export function tapOutside(sheet: HTMLElement): void {
  sheet.dispatchEvent(new Event('pointerdown', { bubbles: true }));
  sheet.dispatchEvent(new MouseEvent('click', { bubbles: true }));
}

/**
 * A button in a list row, found by what it says it does.
 *
 * By title rather than by position: the rows gained a button and every test
 * that had counted along the row started clicking the wrong one.
 */
/**
 * Starts, holds or picks up the machine's own performance.
 *
 * It had a button of its own with three labels; listening is a frame now, so
 * the frame is named and the one transport does the rest. Naming it again
 * when it is already named costs nothing - the controller only acts on a
 * frame that actually changes.
 */
/** Remembers what the page said it was sounding, and answers for it. */
class RecordingMediaKeys implements IMediaKeys {
  readonly said: (WhatIsSounding | null)[] = [];

  sounding(what: WhatIsSounding | null): void {
    this.said.push(what);
  }

  /** What is being said now, which is the last thing said. */
  get now(): WhatIsSounding | null {
    return this.said[this.said.length - 1] ?? null;
  }
}

export async function pressListen(controller: PracticeController): Promise<void> {
  controller.updateSettings({ modeId: LISTEN_MODE_ID });
  element<HTMLButtonElement>('focus-play').click();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

export function rowButton(listId: string, title: string): HTMLButtonElement {
  const found = element(listId).querySelector<HTMLButtonElement>(`button[title="${title}"]`);
  if (found === null) {
    throw new Error(`No "${title}" button in #${listId}.`);
  }
  return found;
}

/**
 * Opens a sketch of the list in the editor by its button - the first, or the
 * one given - once it has been written down on the page under the editor.
 */
export async function editTheSketch(button: HTMLButtonElement | null | undefined = rowButton('sketches-list', 'Edit this sketch')): Promise<void> {
  button?.click();
  await vi.waitFor(() => {
    expect(element('sheet-roll').hidden).toBe(false);
  });
}

/**
 * Waits for something to become true, rather than for a length of time.
 *
 * A fixed pause is a race with whatever else the machine happens to be doing,
 * and it fails where it matters least - on a loaded continuous-integration
 * runner rather than on the desk where it was written.
 */
export async function waitFor(condition: () => boolean, timeoutMs = 5_000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for the page to catch up.');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** Answers the delete question the page now asks before anything goes. */
export async function confirmDeletion(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  element<HTMLButtonElement>('confirm-yes').click();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Emptying a whole shelf is not a button press: the word has to be typed. */
export async function confirmByTyping(word = 'delete'): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  const typed = element<HTMLInputElement>('confirm-typed');
  typed.value = word;
  typed.dispatchEvent(new Event('input'));
  element<HTMLButtonElement>('confirm-yes').click();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** Every test of a file on a page of its own: the shipped markup put up fresh, and every view it made let go of after. */
export function onAFreshPage(): void {
  beforeEach(() => {
    mountRealMarkup();
  });
  afterEach(() => {
    for (const view of viewsMadeThisTest.splice(0)) {
      view.dispose();
    }
  });
}

/** Holds a finger on the metronome's button long enough to be a hold, and lets go. */
export function holdTheMetronome(): void {
  const button = element<HTMLButtonElement>('focus-metronome');
  vi.useFakeTimers();
  try {
    button.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    vi.advanceTimersByTime(HOLD_MS);
    // The finger lets go, and the click that makes is the hold's.
    button.dispatchEvent(new Event('pointerup', { bubbles: true }));
    button.click();
  } finally {
    vi.useRealTimers();
  }
}
