# How the code is laid out

The layers, and the decisions that hold them together.
[How it works](how-it-works.md) draws the main paths through the program, one
picture each, and is the place to begin.

## The layers

Four layers, dependencies pointing strictly inwards: the domain knows nothing
about the application, the application knows nothing about the browser. They are
drawn in [How it works](how-it-works.md#the-layers).

| Folder                         | What is in it                                                             |
| ------------------------------ | ------------------------------------------------------------------------- |
| **Domain**                     | Music alone, with no screen, clock or device                              |
| `src/domain/model/`            | Notes, bars, keys and metres, and the `Exercise` made of them             |
| `src/domain/timeline/`         | An `Exercise` as the steps to be played, in order                         |
| `src/domain/matching/`         | Whether the keys pressed are the chord asked for                          |
| `src/domain/scoring/`          | What a run was worth: verdicts, reports, the bars that went worst         |
| `src/domain/generation/`       | Writing exercises, the same ones again from the same seed                 |
| `src/domain/difficulty/`       | How hard a score looks                                                    |
| `src/domain/notation/`         | Reading and writing MusicXML, and a MIDI file read as a score             |
| `src/domain/midi/`             | What was played or drawn, as events: takes, sketches, drums, MIDI files   |
| `src/domain/harmony/`          | Chords and scales: what they are called, and what goes with what          |
| `src/domain/solfege/`          | The questions of the solfege exercises                                    |
| **Application**                | What the program does, asking for what it needs through ports             |
| `src/application/`             | `PracticeController`, the scores, takes and sketches kept, settings, sync |
| `src/application/session/`     | One run from start to end, and a run or a sketch as notes on a roll       |
| `src/application/modes/`       | Who moves the cursor: the click, the reader, or the bar line              |
| `src/application/ladder/`      | The grades and the rungs through them                                     |
| `src/application/drill/`       | Learning a piece section by section                                       |
| `src/application/solfege/`     | A round of a solfege exercise                                             |
| `src/application/ports/`       | What the application needs, said as interfaces                            |
| **Infrastructure**             | The only code that touches the browser and its devices                    |
| `src/infrastructure/midi/`     | Keyboards: over MIDI, over the bridge, the computer's own, on the screen  |
| `src/infrastructure/audio/`    | The click, the piano, the drums, soundfonts                               |
| `src/infrastructure/rendering/`| Verovio, in a worker of its own, and what is drawn over its page          |
| `src/infrastructure/notation/` | Opening a file: MusicXML, `.mxl` or `.mid`                                |
| `src/infrastructure/storage/`  | What the browser keeps between visits                                     |
| `src/infrastructure/cloud/`    | Google Drive                                                              |
| `src/infrastructure/files/`    | Saving a file to the device                                               |
| `src/infrastructure/media/`    | The play and pause keys of a keyboard or a headset                        |
| `src/infrastructure/screen/`   | Keeping the screen awake                                                  |
| `src/infrastructure/time/`     | The clock                                                                 |
| `src/infrastructure/testing/`  | Stand-ins for all of it, which the tests use                              |
| **Around them**                |                                                                           |
| `src/ui/`                      | The page: `AppView`, and a module for each area of it                     |
| `src/composition/`             | `createApp`, the one place parts are made and joined                      |
| `src/shared/`                  | Small tools that know nothing of music                                    |

Beside `src/` stand `tools/midi-bridge/`, which passes a keyboard's notes from a
computer to a tablet, and `tests/`, laid out as `src/` is.

## The one idea that holds it together

An `Exercise` is the single source of truth, and **two** things are derived
from it:

```
                    ┌─ MusicXmlSerializer ─► MusicXML ─► Verovio ─► what you see
   Exercise ────────┤
                    └─ buildTimeline ──────► TimelineStep[] ──► what you must play
```

Because the printed page and the expected-event list come from the same value,
they cannot drift apart. A test asserts this directly: every note and rest a
step names is on the page Verovio draws, and everything it draws is some step's
(`tests/infrastructure/verovio-compatibility.test.ts`).

A `TimelineStep` is one cursor position: every note that starts at the same
musical instant, across both staves. A held bass note under a running melody is
demanded once, at its onset — exactly as a player experiences it. Rest
positions are kept as steps with nothing expected, because the rest is drawn
there and the marker stands on it.

## Judging what you play

MIDI does not deliver a chord; it delivers three note-ons a few milliseconds
apart, in any order. `ChordMatcher` collects them inside a configurable
tolerance window and reports the moment the expected set is complete:

- notes inside the window accumulate, in any order;
- a note arriving after the window starts a **fresh attempt** (so a hesitant
  half-chord is not silently completed a second later);
- `toleranceMs: Infinity` disables that rule, and the session hands it to every
  step of a mode that keeps no time and to any chord the writer marked to be
  rolled. The window asks whether two notes were struck *together*, which is a
  question about time: in Wait mode nothing is timing the reader, and a chord
  being learned is taken slowly - held to 250 ms, the second note restarted the
  attempt and forgot the first, so a chord found one note at a time could never
  be completed at all;
- `pitchClassOnly` ignores octaves, for beginners drilling note names.

**Marks that show *when*, not just *what*.** A played note is drawn at its
step's notehead, shifted by how early or late the press was as a fraction of
the gap to the neighbouring note. The application works out the fraction from
the timeline, the renderer turns it into pixels, and neither has to know the
other's units. Only Flow mode offsets anything: in Wait mode the music holds
still until you play, so a slow answer is not lateness.

## Modes, and why they are strategies

Wait mode and Flow mode differ in exactly two decisions: *when does the cursor
advance*, and *what counts as being on time*. `IPracticeMode` encapsulates just
those. The session owns everything else — lifecycle, subscriptions, the step
cursor, the results — and hands modes a narrow `PracticeContext` that can
report a verdict and finish a step but cannot touch the state machine.

Flow mode grades timing against the **scheduled** onset derived from the tempo,
never against the moment a tick callback happened to run, so audio-scheduler
jitter never reaches your score. A press landing just before a beat is held
back and judged against the note it was reaching for, rather than counted as a
wrong note added to the one going out.

## Session lifecycle

```
  idle ──start──► counting-in ──countInComplete──► running ──complete──► completed
                       │                            │  ▲                    │
                       │                        pause│  │resume        start│
                       └────────abort───────────►  paused ◄──abort──────────┘
                                                     │                  ▼
                                                  aborted ──reset──► idle
```

The table lives in `SessionState.ts` as data, and every legal and illegal edge
is asserted in `tests/application/session-state.test.ts`.

## Ports and their adapters

| Port                 | Production adapter                              | Test double            |
| -------------------- | ----------------------------------------------- | ---------------------- |
| `IMidiSource`        | `WebMidiAdapter`, `WebSocketMidiSource`, `ComputerKeyboardMidiSource`, `CompositeMidiSource` | `MockMidiAdapter` |
| `IMidiConnection`    | `WebMidiAdapter`                                | `MockMidiAdapter`      |
| `IMidiDeviceDirectory` | `WebMidiAdapter`                              | `MockMidiAdapter`      |
| `IMetronome`         | `WebAudioMetronome`                             | `ManualMetronome`      |
| `IClock`             | `SystemClock`                                   | `ManualClock`          |
| `IScoreRenderer` / `IScoreCursor` / `IPlayedNoteOverlay` / `IScoreZoom` | `VerovioScoreRenderer` | `FakeScoreRenderer` |
| `IExerciseProvider`  | `GeneratedExerciseProvider`                     | any stub               |
| `ISettingsStore`     | `LocalStorageSettingsStore`                     | `InMemorySettingsStore` |
| `IVolumeControl`     | `WebAudioMetronome`, `WebAudioPitchPlayer`      | any stub               |
| `IPitchPlayer` / `ISustainPedal` | `SampledPitchPlayer` (falls back to `WebAudioPitchPlayer`) | `SilentPitchPlayer` |
| `IScoringStrategy`   | `AccuracyScoringStrategy`, `TimingWeightedScoringStrategy` | any stub    |

Everything is wired in one place, `src/composition/createApp.ts`. Nothing else
in the code base constructs an adapter.

## Testing

```bash
npm test
npm run coverage
```

The whole practice loop runs headless: a `ManualClock`, a `ManualMetronome` and
a `MockMidiAdapter` replay an entire performance — count-in, chord windows,
timing deviations, scoring — in milliseconds, with no hardware, no DOM and no
`setTimeout` (there is a test asserting that last part).

What the suite covers:

- **Domain** — pitch spelling and enharmonics, tick arithmetic, key signatures,
  exercise validation, timeline construction, chord matching (window restarts,
  duplicates, wrong notes, octave-insensitive mode), MusicXML structure and
  accidental rules, generator determinism and range/key constraints, scoring.
- **Application** — the session FSM, both practice modes end to end, controller
  orchestration and cursor synchronisation.
- **Infrastructure** — MIDI message decoding, device selection and hot-plug
  against a fake `MIDIAccess`; the Web Audio metronome's look-ahead scheduler
  against a fake `AudioContext` and fake timers; and the renderer against the
  real Verovio, whose WASM runs in Node: that it lays out what our serializer
  emits, and that its drawing and our steps agree.
- **UI** — `AppView` is mounted against the real `index.html` markup in jsdom,
  so a renamed element id fails a test instead of the app.

Not covered: what a browser adds. Every place on a page is read off the SVG
Verovio writes rather than asked of a layout engine, so jsdom is enough for
the renderer; how the stylesheet lays the pages out is not, and the stylesheet
tests read it as text.
