import { PracticeController } from '../application/PracticeController.js';
import { BarMode } from '../application/modes/BarMode.js';
import { NoteMode } from '../application/modes/NoteMode.js';
import { FlowMode } from '../application/modes/FlowMode.js';
import { NoAudioWaking, type IAudioWaking } from '../application/ports/IAudioWaking.js';
import { NoMediaKeys, type IMediaKeys } from '../application/ports/IMediaKeys.js';
import { theMediaSession } from '../infrastructure/media/MediaSessionKeys.js';
import { NoScreenWake, type IScreenWake } from '../application/ports/IScreenWake.js';
import { ScreenWakeLock } from '../infrastructure/screen/ScreenWakeLock.js';
import { knownFrameIds } from '../application/modes/ListenFrame.js';
import { PracticeModeRegistry } from '../application/modes/PracticeModeRegistry.js';
import { WaitMode } from '../application/modes/WaitMode.js';
import { ScreenKeysMidiSource, type IPlayableKeys } from '../infrastructure/midi/ScreenKeysMidiSource.js';
import type {
  IPitchPlayer,
  ISampleLibrary,
  ISustainPedal,
} from '../application/ports/IPitchPlayer.js';
import type {
  IMidiConnection,
  IMidiDeviceDirectory,
  IMidiSource,
} from '../application/ports/IMidiSource.js';
import type { IMicrophone } from '../application/ports/IMicrophone.js';
import type {
  IClosingCursors,
  IPageRung,
  IHandSwitches,
  IOtherHandMarker,
  IPassageMarkers,
  IRhythmRuler,
  IScorePages,
  IScoreRenderer,
} from '../application/ports/IScoreRenderer.js';
import type { IClickOnce } from '../application/ports/IMetronome.js';
import type { IVolumeControl } from '../application/ports/IVolumeControl.js';
import type { ISettingsStore } from '../application/ports/ISettingsStore.js';
import { SettingsRepository } from '../application/SettingsRepository.js';
import { PracticeHistory } from '../application/PracticeHistory.js';
import { TimeToday } from '../application/TimeToday.js';
import { DrillProgress } from '../application/drill/DrillProgress.js';
import { PerformanceRecorder } from '../application/PerformanceRecorder.js';
import { ControlBinding } from '../application/ControlBinding.js';
import { TakeLibrary } from '../application/TakeLibrary.js';
import { TakeOnOffer } from '../application/TakeOnOffer.js';
import { SketchLibrary } from '../application/SketchLibrary.js';
import { SketchVersions } from '../application/SketchVersions.js';
import { TakePlayer } from '../application/TakePlayer.js';
import { BackupService } from '../application/Backup.js';
import { ChangesHere } from '../application/ChangesHere.js';
import { DeviceBackup } from '../application/DeviceBackup.js';
import { ScoreLibrary } from '../application/ScoreLibrary.js';
import {
  IndexedDbScoreStore,
  browserIndexedDb,
} from '../infrastructure/storage/IndexedDbScoreStore.js';
import { openShelf, openShelfDatabase, type ShelfDatabase } from '../infrastructure/storage/DatabaseShelf.js';
import { GoogleDrive, loadGoogleIdentity } from '../infrastructure/cloud/GoogleDrive.js';
import { theNameOfThisDevice } from '../infrastructure/cloud/nameOfThisDevice.js';
import { LibrarySync } from '../application/LibrarySync.js';
import { SettingsSync } from '../application/SettingsSync.js';
import { DriveSync } from '../application/DriveSync.js';
import { SketchSync } from '../application/SketchSync.js';
import type { ICloudDrive } from '../application/ports/ICloudDrive.js';
import type { ICodeSignIn } from '../application/ports/ICodeSignIn.js';

/**
 * Which program is asking Google for the reader's drive, from the build's
 * environment: `VITE_GOOGLE_CLIENT_ID`, in `.env` on this machine and a
 * repository variable for the published site.
 *
 * Kept out of the repository at his asking. It is not a secret - it names the
 * program, it is in every built copy, and Google lets it sign in only from the
 * addresses registered for it - and a build without it has no drive.
 */
const GOOGLE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '';
/**
 * The second client, which signs in by a code entered on another device - for
 * the iPad's browser, which refuses Google's window. Found the same way, and
 * its secret is no more a secret than the id: Google says so of this kind.
 */
const GOOGLE_CODE_CLIENT_ID: string = import.meta.env.VITE_GOOGLE_DEVICE_CLIENT_ID ?? '';
const GOOGLE_CODE_CLIENT_SECRET: string = import.meta.env.VITE_GOOGLE_DEVICE_CLIENT_SECRET ?? '';
import type { IScoreStore } from '../application/ports/IScoreStore.js';
import type { IStorageGauge } from '../application/ports/IStorageGauge.js';
import { DownloadFileSink } from '../infrastructure/files/DownloadFileSink.js';
import type { IFileSink } from '../application/ports/IFileSink.js';
import { PracticeLadder } from '../application/ladder/PracticeLadder.js';
import { BUILT_IN_GRADES } from '../application/ladder/grades.js';
import { BUILT_IN_LADDER } from '../application/ladder/ladderSteps.js';
import {
  COUNTED,
  DEFAULT_STORAGE_KEY,
  DRILL_STORAGE_KEY,
  HISTORY_STORAGE_KEY,
  KEPT_STORAGE_KEYS,
  PASSING_KEYS,
  PUT_TOGETHER,
  SKETCHES_STORAGE_KEY,
  SKETCH_VERSIONS_STORAGE_KEY,
  TAKES_STORAGE_KEY,
  THIS_DEVICE_KEY,
  TIME_STORAGE_KEY,
  LocalStorageSettingsStore,
  browserStorage,
} from '../infrastructure/storage/LocalStorageSettingsStore.js';
import { KeptTrail } from '../infrastructure/storage/KeptTrail.js';
import type { ITimingTrail } from '../application/ports/ITimingTrail.js';
import {
  BrowserStorageGauge,
  browserCaches,
  keptScores,
  keptWhole,
  browserStorageManager,
} from '../infrastructure/storage/BrowserStorageGauge.js';
import { ExercisePresetRegistry } from '../domain/generation/ExercisePresetRegistry.js';
import { BUILT_IN_PRESETS } from '../domain/generation/presets.js';
import type { IScoreImporter } from '../application/ports/IScoreImporter.js';
import type { IMusicXmlSerializer } from '../domain/notation/MusicXmlSerializer.js';
import { ScoreFileImporter } from '../infrastructure/notation/ScoreFileImporter.js';
import { BUILT_IN_RHYTHM_PROFILES } from '../domain/generation/rhythmProfiles.js';
import { RhythmProfileRegistry } from '../domain/generation/RhythmProfile.js';
import { MusicXmlSerializer } from '../domain/notation/MusicXmlSerializer.js';
import { PrintedOnce } from '../domain/notation/printedOnce.js';
import { ScoringStrategyRegistry } from '../domain/scoring/ScoringStrategyRegistry.js';
import {
  AccuracyScoringStrategy,
  TimingWeightedScoringStrategy,
} from '../domain/scoring/strategies.js';
import { keepAudioAwake } from '../infrastructure/audio/keepAudioAwake.js';
import { WebAudioMetronome, createAudioContextFactory } from '../infrastructure/audio/WebAudioMetronome.js';
import { WebMicrophone } from '../infrastructure/audio/WebMicrophone.js';
import { WebAudioHitSound } from '../infrastructure/audio/WebAudioHitSound.js';
import { WebAudioDrumKit } from '../infrastructure/audio/WebAudioDrumKit.js';
import { AudioClockReading } from '../infrastructure/audio/audioTime.js';
import { WebAudioPitchPlayer } from '../infrastructure/audio/WebAudioPitchPlayer.js';
import { SampledPitchPlayer } from '../infrastructure/audio/SampledPitchPlayer.js';
import { PartOfTheInstrument } from '../infrastructure/audio/PartOfTheInstrument.js';
import { CompositeMidiSource } from '../infrastructure/midi/CompositeMidiSource.js';
import {
  ComputerKeyboardMidiSource,
  type KeyboardTarget,
} from '../infrastructure/midi/ComputerKeyboardMidiSource.js';
import { WebMidiAdapter } from '../infrastructure/midi/WebMidiAdapter.js';
import { browserMidiAccessProvider } from '../infrastructure/midi/webmidi-dom.js';
import { VerovioEngraver } from '../infrastructure/rendering/verovio/VerovioEngraver.js';
import { VerovioScoreRenderer } from '../infrastructure/rendering/verovio/VerovioScoreRenderer.js';
import { engraverInAWorker } from '../infrastructure/rendering/verovio/workerLine.js';
import { SystemClock } from '../infrastructure/time/SystemClock.js';
import type { IClock } from '../application/ports/IClock.js';
import type { ISoundFontShelf } from '../application/ports/ISoundFontShelf.js';
import { SoundFontShelf } from '../infrastructure/audio/SoundFontShelf.js';

export interface AppRuntimeOptions {
  readonly scoreContainer: HTMLElement;
  readonly keyboardTarget: KeyboardTarget;
  /** Defaults to this device's browser storage. */
  readonly settingsStore?: ISettingsStore;
  /** Where past readings are kept; browser storage by default. */
  readonly historyStore?: ISettingsStore;
  /** Where the day counter is kept, so a test can hand it nothing. */
  readonly timeStore?: ISettingsStore;
  /** Where each piece's section plan has got to; tests pass their own. */
  readonly drillStore?: ISettingsStore;
  /** Where kept takes live; browser storage by default. */
  readonly takeStore?: ISettingsStore;
  /** Where the sketches live; browser storage by default. */
  readonly sketchStore?: ISettingsStore;
  readonly sketchVersionStore?: ISettingsStore;
  /** Where kept scores live; the browser's database by default. */
  readonly scoreStore?: IScoreStore;
  /** Where a finished file is handed over; a download by default. */
  readonly fileSink?: IFileSink;
  /** Where the piano samples live; resolved against the page by default. */
  readonly sampleBaseUrl?: string;
  /** Where a soundfont of the reader's own is kept; for the visit only where there is none. */
  readonly soundFontDatabase?: ShelfDatabase | null;
}

/**
 * Everything the UI is allowed to talk to.
 *
 * Deliberately expressed in ports rather than in concrete adapters, so the
 * view can be driven by test doubles exactly as it is driven in the browser.
 */
export interface AppRuntime {
  readonly controller: PracticeController;
  readonly presets: ExercisePresetRegistry;
  readonly rhythms: RhythmProfileRegistry;
  readonly ladder: PracticeLadder;
  /** Always capturing, so what was just played can still be kept. */
  readonly recorder: PerformanceRecorder;
  /** The knob the reader taught to drive the note volume, if they have. */
  readonly volumeKnob: ControlBinding;
  /** The knob the reader taught to drive the metronome's volume - the same one, if they chose so. */
  readonly metronomeKnob: ControlBinding;
  readonly takes: TakeLibrary;
  /** The sketches being written, each begun from a recording. */
  readonly sketches: SketchLibrary;
  /** The earlier versions of each sketch, on this device. */
  readonly sketchVersions: SketchVersions;
  /** The take the keep button offers, filed on the list as soon as it ends. */
  readonly takeOnOffer: TakeOnOffer;
  /**
   * Every reading that has been recorded, for the list of them.
   *
   * Handed to the page as well as to the controller: the controller asks it
   * about the passage in front of the reader, and the page asks it about all
   * of them at once. One history, two questions.
   */
  readonly history: PracticeHistory;
  /**
   * How long the application has been open today.
   *
   * Not the same question as the rest reminder's: that one counts notes,
   * because hands are what a rest is for.
   */
  readonly timeToday: TimeToday;
  /** Plays a kept take back, so an idea can be heard rather than only listed. */
  readonly takePlayer: TakePlayer;
  /** Every input at once - the instrument, the computer's keys and the keys on the screen - as the recorder hears them: what is recorded into a sketch. */
  readonly midi: IMidiSource;
  /** What a voice is recorded into a sketch by, asked for only when one is. */
  readonly microphone: IMicrophone;
  /** Carries everything off this device, since an installed app cannot see the tab's. */
  readonly backup: BackupService;
  /** What the device keeps for the trainer, and whether it will be kept. */
  readonly storage: IStorageGauge;
  /** Where the start timings are kept, so a page closed in the middle leaves them. */
  readonly trail: ITimingTrail;
  /** The reader's Google Drive, one folder of it. */
  readonly cloudDrive: ICloudDrive;
  /** The same drive, signed in to by a code where Google's window cannot open. */
  readonly codeSignIn: ICodeSignIn;
  /** Keeps the library the same on every device, through that folder. */
  readonly librarySync: LibrarySync;
  readonly sketchSync: SketchSync;
  /** What only this device keeps, kept on the drive as well. */
  readonly deviceBackup: DeviceBackup;
  /** The library and the settings together, and whether there is anything to send. */
  readonly driveSync: DriveSync;
  /** Scores kept between visits, so a file is chosen from the disk once. */
  readonly scores: ScoreLibrary;
  readonly files: IFileSink;
  readonly importer: IScoreImporter;
  /** Writes a score as MusicXML: as the library keeps one, and as one is saved to the disk. */
  readonly serializer: IMusicXmlSerializer;
  readonly scorings: ScoringStrategyRegistry;
  readonly modes: PracticeModeRegistry;
  readonly webMidi: IMidiSource & IMidiConnection & IMidiDeviceDirectory;
  readonly computerKeyboard: IMidiSource & IToggleableInput & Pick<ComputerKeyboardMidiSource, 'strikeThePadsWith'>;
  /** The keys drawn on the screen, which play where the reader plays freely. */
  readonly screenKeys: IMidiSource & IPlayableKeys;
  readonly pitchPlayer: IPitchPlayer;
  /**
   * The drum a key is heard as where only its moment is judged, and a run
   * tapped that way plays back through: see `WebAudioHitSound`.
   */
  readonly hitSound: IPitchPlayer;
  /** The drums a sketch is written with, each key a drum of the kit: see `WebAudioDrumKit`. */
  readonly drumKit: IPitchPlayer;
  /** Keeps the screen up while the reader is playing. */
  readonly screenWake: IScreenWake;
  /** The audio device, and whether it can sound anything yet. */
  readonly audio: IAudioWaking;
  /** The transport keys the platform has outside this page. */
  readonly mediaKeys: IMediaKeys;
  /** `null` when the instrument has no dampers to lift. */
  readonly sustain: ISustainPedal | null;
  /** `null` when the instrument needs nothing downloaded. */
  readonly samples: ISampleLibrary | null;
  readonly renderer: IScoreRenderer &
    IPassageMarkers &
    IScorePages &
    IHandSwitches &
    IOtherHandMarker &
    IRhythmRuler &
    IClosingCursors &
    IPageRung;
  /**
   * The page's own clock, which every moment the run announces is on.
   *
   * The view times things - a look, a beat about to fall - and a delay is
   * the difference between a promised moment and now. Asking the same clock
   * the moment was made on is the only way those two are the same question.
   */
  readonly clock: IClock;
  readonly settings: SettingsRepository;
  /**
   * One click, on demand, for the page's own reasons.
   *
   * Narrowed from the metronome rather than being it: hearing a run back wants
   * the beat sounded at recorded moments, and nothing in the page has any
   * business starting or stopping the pulse a run rides on.
   */
  readonly metronomeClick: IClickOnce;
  readonly metronomeVolume: IVolumeControl;
  readonly instrumentVolume: IVolumeControl;
  /** How loud the piece played to the reader is, under the instrument's own. */
  readonly playbackVolume: IVolumeControl;
  /** A soundfont of the reader's own, and which of its presets the keys sound from. */
  readonly soundFonts: ISoundFontShelf;
  dispose(): void;
}

/** An input source the user can switch on and off. */
export interface IToggleableInput {
  readonly isEnabled: boolean;
  enable(): void;
  disable(): void;
}

/** The shelves that outgrew the small store, which take a moment to open. */
export interface KeptShelves {
  readonly takes: ISettingsStore;
  readonly sketches: ISettingsStore;
  readonly history: ISettingsStore;
  /** The database itself, for what is too large to be read before the page is up: a soundfont. */
  readonly database: ShelfDatabase | null;
}

/**
 * Opens the takes and the readings in the browser's database, moving them out
 * of the small store the first time.
 *
 * Before `createApp` rather than inside it: both are read while the
 * application is built, and a database only answers later. Here all the same,
 * because this is the one place adapters are made.
 */
export async function openTheShelves(): Promise<KeptShelves> {
  const database = await openShelfDatabase(browserIndexedDb());
  const local = browserStorage();
  return {
    takes: await openShelf(database, local, TAKES_STORAGE_KEY),
    sketches: await openShelf(database, local, SKETCHES_STORAGE_KEY),
    history: await openShelf(database, local, HISTORY_STORAGE_KEY),
    database,
  };
}

/**
 * Composition root.
 *
 * This is the only place where concrete adapters meet the application. Every
 * other module receives its collaborators through constructor parameters, so
 * swapping Verovio, Web MIDI or Web Audio for something else - or for a test
 * double - happens here and nowhere else.
 */
export function createApp(options: AppRuntimeOptions): AppRuntime {
  const clock = new SystemClock();
  const audioContextFactory = createAudioContextFactory();
  // Awake from the reader's first touch of the page, and kept awake.
  //
  // A browser will not start an audio context outside a user gesture, and a
  // key on a MIDI keyboard is not one - as far as the page is concerned nobody
  // has touched it. So the first thing to ask for sound created a context that
  // was suspended and then waited for it, and a run that begins by playing
  // stood still until a finger reached the screen. Asking for a click and
  // hearing one have to be the same moment: that is what playing with a
  // metronome means.
  const waking =
    typeof document === 'undefined' ? null : keepAudioAwake(audioContextFactory, document);
  // The platform's media keys, where there is a platform to ask; their
  // silence begun at the touch that wakes the audio, ahead of any music.
  const mediaKeys = typeof navigator === 'undefined' ? null : theMediaSession();
  waking?.onChange(() => {
    mediaKeys?.prime();
  });

  // One crossing between the page's clock and the audio clock for the click
  // and the notes beside it, or a note placed from a tick lands elsewhere on
  // the audio clock than the tick's own click.
  const reading = new AudioClockReading();
  const metronome = new WebAudioMetronome(audioContextFactory, {}, reading);

  // Recorded piano, with the synthesised tone standing in until the samples
  // have downloaded - a key must never be silent while waiting on the network.
  const pitchPlayer = new SampledPitchPlayer(audioContextFactory, {
    baseUrl: options.sampleBaseUrl ?? 'samples/piano/',
    fallback: new WebAudioPitchPlayer(audioContextFactory, { reading }),
    reading,
  });
  const playback = new PartOfTheInstrument(pitchPlayer);
  // Read after the page is up: until then the keys sound from the piano above.
  const soundFonts = new SoundFontShelf(options.soundFontDatabase ?? null, pitchPlayer);
  void soundFonts.open();
  const hitSound = new WebAudioHitSound(audioContextFactory, () => pitchPlayer.volume, { reading });
  const drumKit = new WebAudioDrumKit(audioContextFactory, () => pitchPlayer.volume, { reading });

  const webMidi = new WebMidiAdapter(browserMidiAccessProvider(), clock);
  const computerKeyboard = new ComputerKeyboardMidiSource(options.keyboardTarget, clock);
  const screenKeys = new ScreenKeysMidiSource(clock);

  const midi = new CompositeMidiSource([webMidi, computerKeyboard, screenKeys]);

  // Verovio lays the music out in a worker of its own, so a long score is
  // laid out while the page goes on answering the reader.
  const renderer = new VerovioScoreRenderer(
    options.scoreContainer,
    new VerovioEngraver(engraverInAWorker()),
  );
  // One printer for the library and the engraver, which print a file just
  // opened the same way one after the other: see `PrintedOnce`.
  const serializer = new PrintedOnce(new MusicXmlSerializer());

  const importer = new ScoreFileImporter();
  const presets = new ExercisePresetRegistry().registerAll(BUILT_IN_PRESETS);
  const rhythms = new RhythmProfileRegistry().registerAll(BUILT_IN_RHYTHM_PROFILES);
  const scorings = new ScoringStrategyRegistry().registerAll([
    new AccuracyScoringStrategy(),
    new TimingWeightedScoringStrategy(),
  ]);
  const modes = new PracticeModeRegistry().registerAll([
    new FlowMode(),
    new BarMode(),
    new NoteMode(),
    new WaitMode(),
  ]);
  const ladder = new PracticeLadder(BUILT_IN_LADDER, BUILT_IN_GRADES);

  const settingsStore =
    options.settingsStore ?? new LocalStorageSettingsStore(browserStorage());
  const settings = new SettingsRepository(
    settingsStore,
    {
      presetIds: presets.list().map((preset) => preset.id),
      // The listening frame among them, though the registry does not hold
      // it: it is the same setting, and a reader who left the app watching
      // the machine play should find it there when they come back.
      modeIds: knownFrameIds(modes.list().map((mode) => mode.id)),
      rhythmProfileIds: rhythms.list().map((profile) => profile.id),
      ladderStepIds: ladder.list().map((step) => step.id),
    },
  );
  // Recording from the moment the page opens, because an idea worth keeping
  // is one the player notices after playing it.
  const recorder = new PerformanceRecorder(clock);
  const takePlayer = new TakePlayer({ instrument: pitchPlayer, clock, sustain: pitchPlayer });
  const disposeRecorder = recorder.listenTo(midi);
  // Listening from the start too: a knob taught on an earlier visit has to
  // work without the reader teaching it again.
  const volumeKnob = new ControlBinding();
  const disposeKnob = volumeKnob.listenTo(midi);
  const metronomeKnob = new ControlBinding();
  const disposeMetronomeKnob = metronomeKnob.listenTo(midi);
  // What only this device keeps, each change of it noticed: see `DeviceBackup`.
  const changesHere = new ChangesHere(() => Date.now());
  const takeStore = changesHere.watching(
    options.takeStore ?? new LocalStorageSettingsStore(browserStorage(), TAKES_STORAGE_KEY),
  );
  const takes = new TakeLibrary(takeStore);
  takes.load();
  const takeOnOffer = new TakeOnOffer(recorder, takes, () => Date.now());
  const sketchStore = changesHere.watching(
    options.sketchStore ?? new LocalStorageSettingsStore(browserStorage(), SKETCHES_STORAGE_KEY),
  );
  const sketchVersionStore = changesHere.watching(
    options.sketchVersionStore ?? new LocalStorageSettingsStore(browserStorage(), SKETCH_VERSIONS_STORAGE_KEY),
  );
  const sketchVersions = new SketchVersions(sketchVersionStore, () => Date.now());
  sketchVersions.load();
  const sketches = new SketchLibrary(sketchStore, () => Date.now(), sketchVersions);
  sketches.load();

  const historyStore = changesHere.watching(
    options.historyStore ?? new LocalStorageSettingsStore(browserStorage(), HISTORY_STORAGE_KEY),
  );
  const history = new PracticeHistory(historyStore);
  history.load();

  const timeStore =
    options.timeStore ?? new LocalStorageSettingsStore(browserStorage(), TIME_STORAGE_KEY);
  const timeToday = new TimeToday(timeStore);
  timeToday.load();

  const drillStore = changesHere.watching(
    options.drillStore ?? new LocalStorageSettingsStore(browserStorage(), DRILL_STORAGE_KEY),
  );
  const drillProgress = new DrillProgress(drillStore);
  drillProgress.load();

  const scoreStore = options.scoreStore ?? new IndexedDbScoreStore();
  const storage = new BrowserStorageGauge(
    browserStorageManager(),
    browserStorage(),
    [
      { name: 'settings', key: DEFAULT_STORAGE_KEY },
      { name: 'readings', key: HISTORY_STORAGE_KEY },
      { name: 'time today', key: TIME_STORAGE_KEY },
      { name: 'takes', key: TAKES_STORAGE_KEY },
      { name: 'sketches', key: SKETCHES_STORAGE_KEY },
      { name: 'versions of sketches', key: SKETCH_VERSIONS_STORAGE_KEY },
      { name: 'section plans', key: DRILL_STORAGE_KEY },
    ],
    {
      parts: [
        keptScores(scoreStore),
        keptWhole('readings', [historyStore], () => history.everyReading().length),
        keptWhole('takes', [takeStore], () => takes.list().length),
        keptWhole('sketches', [sketchStore, sketchVersionStore], () => sketches.list().length),
        keptWhole('settings', [settingsStore, timeStore, drillStore], () => null),
      ],
      caches: browserCaches(),
    },
  );
  const scores = new ScoreLibrary({ store: scoreStore, serializer, importer, keeper: storage });
  const cloudDrive = new GoogleDrive({
    clientId: GOOGLE_CLIENT_ID,
    identity: loadGoogleIdentity(options.scoreContainer.ownerDocument),
    fetch: (url, init) => fetch(url, init),
    now: () => Date.now(),
    byCode: {
      clientId: GOOGLE_CODE_CLIENT_ID,
      clientSecret: GOOGLE_CODE_CLIENT_SECRET,
      storage: browserStorage(),
      wait: (ms) =>
        new Promise((done) => {
          setTimeout(done, ms);
        }),
    },
  });
  const librarySync = new LibrarySync({
    drive: cloudDrive,
    store: scoreStore,
    reload: () => scores.load(),
  });

  // Everything kept between visits, so one file can carry all of it. Keyed by
  // where each blob lives, which is what a restore has to put it back under.
  const kept = new Map([
    [DEFAULT_STORAGE_KEY, settingsStore],
    [TAKES_STORAGE_KEY, takeStore],
    [SKETCHES_STORAGE_KEY, sketchStore],
    [SKETCH_VERSIONS_STORAGE_KEY, sketchVersionStore],
    [HISTORY_STORAGE_KEY, historyStore],
    [TIME_STORAGE_KEY, timeStore],
    [DRILL_STORAGE_KEY, drillStore],
  ]);
  // Loudly, and at startup. A store that is kept but not carried costs
  // nothing until the day the reader needs the file, and then it costs them
  // whatever was in it - so the one failure this must not have is a quiet
  // one.
  const uncarried = KEPT_STORAGE_KEYS.filter((key) => !kept.has(key));
  if (uncarried.length > 0) {
    throw new Error(`The backup would not carry: ${uncarried.join(', ')}.`);
  }
  const backup = new BackupService({
    stores: kept,
    together: PUT_TOGETHER,
    scoreStore,
    clock,
    reread: async () => {
      takes.load();
      sketchVersions.load();
      sketches.load();
      history.load();
      timeToday.load();
      drillProgress.load();
      await scores.load();
    },
  });

  const restored = settings.load();
  metronome.setVolume(restored.audio.metronomeVolume);
  pitchPlayer.setVolume(restored.audio.instrumentVolume);
  playback.setVolume(restored.audio.playbackVolume);
  pitchPlayer.setLoading(restored.audio.sampleLoading);
  volumeKnob.bindTo(restored.audio.volumeController);
  metronomeKnob.bindTo(restored.audio.metronomeController);


  const controller = new PracticeController({
    presets,
    rhythms,
    modes,
    ladder,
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
    instrument: pitchPlayer,
    playbackInstrument: playback,
    history,
    drillProgress,
    clock,
    scorings,
    initialSettings: ladder.whereAVisitBegins(restored.practice),
  });
  recorder.followTheClick(controller.events);

  // Whatever the reader changes is what they will find next time.
  controller.events.on('settingsChanged', ({ settings: current }) => {
    settings.savePractice(current, Date.now());
  });
  const sketchSync = new SketchSync({ drive: cloudDrive, sketches });
  const deviceBackup = new DeviceBackup({
    drive: cloudDrive,
    backup,
    memory: new LocalStorageSettingsStore(browserStorage(), THIS_DEVICE_KEY),
    changes: changesHere,
    device: theNameOfThisDevice(typeof navigator === 'undefined' ? { userAgent: '' } : navigator),
    newId: () => Math.random().toString(36).slice(2, 8).padEnd(6, '0'),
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
      drive: cloudDrive,
      settings,
      apply: (practice) => {
        controller.updateSettings(practice);
      },
    }),
    scores: () => scores.list(),
    repository: settings,
    now: () => Date.now(),
  });

  return {
    controller,
    presets,
    rhythms,
    ladder,
    recorder,
    takePlayer,
    midi,
    microphone: new WebMicrophone(audioContextFactory, reading, typeof navigator === 'undefined' ? undefined : navigator.mediaDevices),
    backup,
    storage,
    trail: new KeptTrail(browserStorage()),
    cloudDrive,
    codeSignIn: cloudDrive,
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
    history,
    timeToday,
    scores,
    files: options.fileSink ?? new DownloadFileSink(document),
    importer,
    serializer,
    scorings,
    modes,
    webMidi,
    computerKeyboard,
    screenKeys,
    pitchPlayer,
    hitSound,
    drumKit,
    // A tablet on a music stand is looked at and not touched: a piece played
    // through sends every note as MIDI and nothing at all to the screen, so
    // the device decides nobody is there and turns the page off mid-bar.
    audio: waking ?? new NoAudioWaking(),
    // Reached only where there is a platform to ask; everywhere else the keys
    // are somebody else's and this says nothing about them.
    mediaKeys: mediaKeys ?? new NoMediaKeys(),
    screenWake:
      typeof navigator === 'undefined' || typeof document === 'undefined'
        ? new NoScreenWake()
        : new ScreenWakeLock(navigator, document),
    sustain: pitchPlayer,
    samples: pitchPlayer,
    renderer,
    clock,
    settings,
    metronomeClick: metronome,
    metronomeVolume: metronome,
    instrumentVolume: pitchPlayer,
    playbackVolume: playback,
    soundFonts,
    dispose(): void {
      controller.dispose();
      takeOnOffer.dispose();
      disposeRecorder();
      disposeKnob();
      volumeKnob.dispose();
      disposeMetronomeKnob();
      metronomeKnob.dispose();
      computerKeyboard.disable();
      void webMidi.disconnect();
      metronome.stop();
      pitchPlayer.stopAll();
      renderer.dispose();
    },
  };
}
