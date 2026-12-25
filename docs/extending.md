# Extending it

**A new level.** Add an `ExercisePreset` to `presets.ts` (or register one from
anywhere): a generator plus the settings it was tuned for. It appears in the UI
automatically.

**A new rhythmic level.** Add a `RhythmProfile` to `rhythmProfiles.ts`. Material
and rhythm are separate axes — a preset says which pitches and how far they
leap, a profile says what every `VoiceRole` (`lead`, `inner`, `accompaniment`)
does rhythmically — so a new profile combines with every existing preset instead
of multiplying the level list. Short values that are only readable in groups
carry `repeat` in their pool; the group is all-or-nothing against the beat.

**A new kind of material.** Implement `IVoiceGenerator` — two-voice
counterpoint, chromatic passing notes, walking bass — and hand it to
`GrandStaffExerciseGenerator`. Nothing else changes.

**A new melodic figure.** Add a kind to `FIGURE_KINDS` and a shape to
`FigureWalker`. Figures are why `PatternVoiceGenerator` exists, and every level
is built from them: fluent reading is mostly recognising groups — a scale
fragment, a broken chord, a motif answered a step higher — and a line made of
independent random steps offers nothing to recognise. Everything is in scale
degrees, so a figure is in key and correctly spelled for free.

**A new practice mode.** Extend `BasePracticeMode`, override the hooks you care
about, register it. Adding a hook to the interface later cannot break existing
modes, because the base class supplies no-op defaults.

**A different grading policy.** Implement `IScoringStrategy`, register it, and
name it as a mode's `defaultScoringId`. A run is graded by its mode's policy
and by nothing else, since the score is what moves the ladder. Two ship — the
notes alone, and the notes and their timing.

**A new click pattern.** Add it to `CLICK_PATTERNS` and say how many clicks a
beat holds in `clicksPerPulse`. `subdivisionsPerPulseFor` takes the lowest
common multiple of that and what the music needs, so the loop automatically
ticks often enough to sound it.

## Known limits

- *Generated* rhythms stop at sixteenth notes, one dot and triplets; no
  pickup bars. An imported score may go shorter and use other tuplets.
  Sixteenths arrive in beamed pairs and triplets in complete threes, never
  singly and never straddling a beat.
- Values may cross a beat under the `syncopated` level, split at the boundary
  and tied. Everything else stays inside its beat, which is what keeps the
  other levels readable.
- Generated music is deliberately simple: in its key, but for the chromatic
  notes the upper grades lean into the next note with.
- Ruling the bars costs about two seconds more to engrave on a long score,
  since room is made in every bar of it. It is paid when the ruling changes
  and when a piece is opened, not while playing.
- The plan is a plan and nothing more: it says what to play next and waits for
  you to press Start. More would not be hard to add; it is a decision about how
  much the program should do for a reader who has not asked.
