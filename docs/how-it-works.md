# How it works

The main paths through the program, one picture each, and the files to begin
reading at.

## The layers

The code is four layers and the place that joins them. An arrow means "knows
about": the part it leaves uses the part it points at, and never the other way
round.

```mermaid
flowchart TD
    main["main.ts<br/>starts the program"]
    composition["composition<br/>makes the parts and joins them"]
    ui["ui<br/>the screen, its buttons and gestures"]
    application["application<br/>runs, scores, takes, sketches, settings, sync"]
    infrastructure["infrastructure<br/>MIDI, sound, engraving, storage, Google Drive"]
    domain["domain<br/>music alone: notes, bars, chords, judging"]

    main --> ui
    main --> composition
    composition --> infrastructure
    ui --> application
    infrastructure -- fits its ports --> application
    application --> domain
```

- **No arrow leaves the domain.** It knows no screen, no clock and no keyboard,
  only music. So its rules can be tested in milliseconds, and read without
  knowing anything about the rest.
- **A port is a socket.** The application says what it needs, "something that
  tells the time" (`IClock`), and not who does it. The infrastructure brings a
  part that fits (`SystemClock`), and a test brings a clock it winds by hand
  (`ManualClock`). Verovio took the place of another engraver this way.
- **The screen never touches a device.** The `ui` asks the application, and
  nothing in it imports from `infrastructure`.
- **Parts are made in one place**, `createApp`, which is the list of everything
  under the screen. `src/main.ts` calls it and hands what it made to the screen.

The arrows drawn are the ones to remember. Whatever is higher up may also use
the domain directly, and everybody uses `src/shared/`, a few small tools.
[How the code is laid out](architecture.md) says what is in which folder.

Where to begin reading:

1. `src/main.ts` - the start of the program, a page long.
2. `src/application/ports/IClock.ts` and `src/infrastructure/time/SystemClock.ts` -
   the smallest socket there is, and what fits it.
3. `src/composition/createApp.ts` - every part being made and joined.

## A sketch, from a gesture to the drive

A sketch is a list of events - this key down at this millisecond, that key up
at that one - with the beats its bars are counted on and the key it is written
in. In the code it is a `StoredSketch`.

```mermaid
flowchart TD
    begun["A new sketch, a take or a score"] -- begin --> library

    gesture["Pencil, drag, chord button, recording"] --> rule["A pure function:<br/>events in, new events out"]
    rule --> change["changeTheSketchShowing"]
    undo["Ctrl+Z: the events before"] --> change

    change -- the notes as they are now --> library[("SketchLibrary<br/>kept in the browser")]
    change -- as it was before the first change --> versions[("SketchVersions<br/>kept in the browser")]
    change --> roll["RunRoll<br/>notes with a start and an end"]

    roll --> canvas["RollScene, painted on the canvas"]
    roll --> sound["TakePlayer, heard"]

    library -- 10 s after the last change --> drive[("SketchSync<br/>Google Drive, if connected")]
    library -- Score button --> midi["The sketch as a MIDI file"]
    midi --> exercise["Exercise, engraved on the page"]
```

- **Every change of the notes in the editor goes through one door**,
  `changeTheSketchShowing`. A gesture only works out the new events; the door
  keeps them, remembers the old ones for Ctrl+Z and draws the sketch again.
- **Ctrl+Z is the same door.** An undo is a change to the events as they were,
  so nothing has to know how to take back a move, a chord or a recording.
- **The drawing is never read back.** It is worked out from the events each
  time, so it cannot come to disagree with them.
- **A sketch becomes a score by way of a MIDI file.** The page is read from the
  file the sketch would be saved as, so there is one reader of played music
  and not two.

Where to begin reading:

1. `src/application/SketchLibrary.ts` - what a sketch is, and how it is kept.
2. `changeTheSketchShowing` in `src/ui/sketchShown.ts` - the door.
3. `src/application/session/chordUnder.ts` - one whole rule in a small file:
   the button that writes a chord under the chosen notes.

## A press, from the key to its verdict

A piece is walked place by place. A place is everything struck at one moment,
one note or a chord across both hands; in the code it is a `TimelineStep`.
Every note a place asks for ends as Perfect, Good or Miss, and every press
nobody asked for is Wrong.

```mermaid
flowchart TD
    key["A key goes down"] --> struck["Its moment, less<br/>the Input delay"]
    struck --> now{{"Owed at the place<br/>open now?"}}
    now -- no --> next{{"Owed at the next,<br/>and nearer to it?"}}
    next -- no --> before{{"Still owed at<br/>the one just gone?"}}
    before -- no --> aside{{"A grace note, or<br/>the other hand's?"}}

    now -- yes --> near{{"Within the<br/>note's window?"}}
    next -- yes: kept until it opens --> near
    before -- yes: given back to it --> near

    subgraph verdicts["What became of it"]
        perfect(["Perfect"])
        good(["Good"])
        miss(["Miss"])
        wrong(["Wrong"])
    end

    near -- yes --> perfect
    near -- no --> good
    over["The place is over,<br/>a note still owed"] --> miss
    aside -- no --> wrong
    aside -- yes --> nothing["Counts for nothing"]

    verdicts -- at once --> page["The mark on the<br/>page, the picture<br/>of the run"]
    verdicts -- when the run ends --> report["PerformanceReport<br/>the counts<br/>and the grade"]
    report --> history[("PracticeHistory<br/>kept in the browser")]

    style perfect stroke:#2f9e5b,stroke-width:3px
    style good stroke:#d9a400,stroke-width:3px
    style miss stroke:#d64545,stroke-width:3px
    style wrong stroke:#d64545,stroke-width:3px
```

- **The key says which note was meant, the time says how well.** So a right
  note played late is not a wrong one: it goes to the note that wanted it, one
  place back or one ahead, and no further.
- **The window is worked out for each note**, in `perfectWindowMs`: 6% of a
  beat, never under 40 ms, and never past a third of the way to the note
  beside it. That is 60 ms either side for quarters at 60 beats a minute, and
  40 ms from 90 up.
- **The moment of a press is the keyboard's own**, not when the program got
  round to it, and the Input delay is taken off once, before anything asks
  about it.
- **A frame decides when the music moves on, not what a press is worth.** Flow
  in time goes on by itself, Wait each bar stands at the bar line and Wait each
  note at the note. A press the music stood waiting for is the beat, and so
  Perfect. Wait for me keeps no time at all: no press is kept for the next
  place, and every right key is Perfect, except one struck ahead of the other
  hand being heard where that is set to count.
- **A chord is struck together.** Where the music keeps time and its notes come
  further apart than the Chord window, 250 ms unless set otherwise, it begins
  again from the later one. A chord written to be rolled is let off.
- **A missed note is counted and not marked**, except where only the rhythm is
  read: there any key will do, one tap is the whole chord, and a beat nobody
  tapped is drawn.

Where to begin reading:

1. `src/domain/scoring/noteTiers.ts` - the window, and Perfect or Good: the
   whole of it, a hundred lines.
2. `src/domain/matching/ChordMatcher.ts` - which keys a place still wants.
3. `src/application/modes/FlowMode.ts` - a press kept for the next place, and a
   place whose time has run out.
4. `judgeNote` in `src/application/session/PracticeSession.ts` - where the
   last word is said, and told to the page.
