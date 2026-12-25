# Piano Sight-Reading Trainer

Practise reading piano music with a MIDI keyboard, in the browser. It writes an
exercise or opens a score of yours, follows you as you play, and shows what was
right, late or wrong. Free, open source, and works offline after the first
visit.

**[Open it](https://ynot99.github.io/sight_reading_practice/)** - nothing to
install.

![A generated exercise of four bars on two staves](public/og-image.png)

## What it does

**Reading**

- Writes new exercises on a ladder of six grades, so there is always a page you
  have not seen.
- Opens your own scores: MusicXML, `.mxl` and MIDI files.
- Runs in time with a metronome, or waits for you at every bar or every note.
  It can also just play the music to you.
- Practises some of the bars, one hand, or a slower pace, and picks out the bars
  that went worst.
- Makes it harder when you ask: notes that disappear, no cursor, rhythm only.

**Writing**

- A sketch editor: draw or record notes and drums, on bars, with undo.
- Chords beside it: those of the key, the circle of fifths, and a list of every
  chord that has the notes you chose.
- A sketch can be read as a score or saved as a MIDI file.

**Around it**

- Keeps what you play, so a good idea can be saved after you played it.
- Syncs scores, sketches and settings between devices through your Google Drive,
  if you connect it.

![The sketch editor, with the chords of the key beside the notes](docs/sketch-editor.png)

## What you need

- **Chrome, Edge or Opera on a computer.** Other browsers may not see a MIDI
  keyboard.
- **A MIDI keyboard.** Without one, the computer's keys play:
  `z s x d c v g b h n j m` is the lower octave and `q 2 w 3 e r 5 t 6 y 7 u`
  the upper.

### On an iPad

An iPad's browser cannot see a MIDI keyboard. Plug the keyboard into a computer
on the same Wi-Fi, run this there, and open the address it prints on the iPad:

```bash
npm run bridge
```

The first time takes a little setup: see [the bridge](tools/midi-bridge/README.md).
Add the page to the Home Screen to have it without the browser around it.

## Running it yourself

Needs Node 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
```

| Command             | What it does                                       |
| ------------------- | -------------------------------------------------- |
| `npm run dev`       | Runs it here, updated as the code changes          |
| `npm run build`     | Checks the types, then builds into `dist/`         |
| `npm run bridge`    | Builds, then serves it and the keyboard to an iPad |
| `npm test`          | Runs every test                                    |
| `npm run typecheck` | Checks the types                                   |
| `npm run lint`      | Checks the code against its rules                  |

## Reading further

- [How it works](docs/how-it-works.md) - the main paths through the program, in
  pictures. Begin here to understand the code.
- [How the code is laid out](docs/architecture.md) - the layers, the decisions
  that hold them together, and the tests.
- [Extending it](docs/extending.md) - adding a level, a mode, a way of grading.
- [What it does, in detail](docs/features.md) - every feature, and why it works
  the way it does.

## Licence

MIT.

The bundled piano is not ours to license. The recordings in
`public/samples/piano/` are a reduction of the **Salamander Grand Piano V3**
by **Alexander Holm** — a Yamaha C5 sampled at sixteen velocity layers —
published under [Creative Commons Attribution
3.0](http://creativecommons.org/licenses/by/3.0/), and taken here from the
subset [Tone.js publishes](https://tonejs.github.io/audio/salamander). The
original library is at
<https://archive.org/details/SalamanderGrandPianoV3>.

Attribution is a condition of that licence, so it belongs where the licence
is stated rather than only beside the files. What was cut down and how is in
`public/samples/piano/CREDITS.md`, next to the recordings themselves.
