# How it works

The main paths through the program, one picture each, and the files to begin
reading at.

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
2. `changeTheSketchShowing` in `src/ui/AppView.ts` - the door.
3. `src/application/session/chordUnder.ts` - one whole rule in a small file:
   the button that writes a chord under the chosen notes.
