import {
  NARROWEST_PX,
  momentsIn,
  stretchesIn,
  type LineKind,
  type NoteShade,
  type RollScene,
} from './rollView.js';

/**
 * Which part of the drawing a canvas covers.
 *
 * Where its left and top edges are in the drawing, and how wide a second and
 * how tall a row are drawn: everything a scene placed in the run's own time
 * needs to be put on a canvas, and nothing it needs working out again.
 */
export interface RollViewport {
  readonly scrolledPx: number;
  readonly scrolledDownPx: number;
  readonly pxPerSecond: number;
  readonly rowPx: number;
}

/**
 * The colours the drawing is painted in, as the stylesheet names them.
 *
 * Read off it rather than written here, so the look of the drawing stays where
 * the look of everything else is, dark ground and light alike: see the
 * `--roll-ink-*` properties on `.roll`.
 */
export interface RollInks {
  readonly wait: string;
  readonly row: string;
  readonly line: string;
  readonly division: string;
  readonly downbeat: string;
  readonly given: string;
  readonly rushed: string;
  readonly ghost: string;
  readonly ghostEdge: string;
  readonly late: string;
  readonly note: string;
  readonly correct: string;
  readonly wrong: string;
  readonly aside: string;
  /** The rim of a note chosen to be changed: no verdict, so the accent. */
  readonly chosen: string;
  /** The band across a row whose key is sounding: no verdict, so the accent. */
  readonly sounding: string;
  /** The wash over a row of a note of the scale the music is written in: no verdict either. */
  readonly scale: string;
  /** The line under the row an octave begins on. */
  readonly octave: string;
  /** The lines across a row outside the scale: no verdict, the page's lines. */
  readonly outOfKey: string;
  /** A note nothing judged, by the hand that plays it: colours no verdict wears. */
  readonly right: string;
  readonly left: string;
  readonly tickDivision: string;
  readonly tickBeat: string;
  readonly tickDownbeat: string;
  readonly bar: string;
  readonly pedal: string;
  /** A chord's block in the lane under the notes, its edge and its name: no verdict, the page's own. */
  readonly chord: string;
  readonly chordEdge: string;
  readonly chordName: string;
  /** The line of a voice as it is sung: no verdict, so the text's. */
  readonly voice: string;
  /** The bar along the top of a note that says how hard it was struck: no verdict, so the text's. */
  readonly velocity: string;
  /** The typeface of the bar numbers, which is the page's. */
  readonly font: string;
}

/** Each ink, and the name the stylesheet gives it after `--roll-ink-`. */
export const INKS: Readonly<Record<Exclude<keyof RollInks, 'font'>, string>> = {
  wait: 'wait',
  row: 'row',
  line: 'line',
  division: 'division',
  downbeat: 'downbeat',
  given: 'given',
  rushed: 'rushed',
  ghost: 'ghost',
  ghostEdge: 'ghost-edge',
  late: 'late',
  note: 'note',
  correct: 'correct',
  wrong: 'wrong',
  aside: 'aside',
  chosen: 'chosen',
  sounding: 'sounding',
  scale: 'scale',
  octave: 'octave',
  outOfKey: 'out-of-key',
  right: 'right',
  left: 'left',
  tickDivision: 'tick-division',
  tickBeat: 'tick-beat',
  tickDownbeat: 'tick-downbeat',
  bar: 'bar',
  pedal: 'pedal',
  chord: 'chord',
  chordEdge: 'chord-edge',
  chordName: 'chord-name',
  voice: 'voice',
  velocity: 'velocity',
};

/**
 * A colour as a canvas is sure to take it.
 *
 * A colour mixed with transparency comes back from the page as
 * `color(srgb r g b / a)`, which Chrome's canvas takes and which nothing here
 * can check Safari's does. Written out as `rgba()` it is a colour every
 * canvas has taken since there were canvases.
 */
export function asCanvasColour(said: string): string {
  const mixed = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/.exec(
    said.trim(),
  );
  if (mixed === null) {
    return said;
  }
  const [red, green, blue] = [mixed[1], mixed[2], mixed[3]].map((part) =>
    Math.round(Math.min(1, Math.max(0, Number(part))) * 255),
  );
  return `rgba(${String(red)}, ${String(green)}, ${String(blue)}, ${mixed[4] ?? '1'})`;
}

/**
 * The same colour with only a share of it seen, for an ink to fade through.
 *
 * Faded to a transparent black instead, the way between them goes through
 * grey wherever a canvas mixes its stops without regard to their alpha.
 */
export function partlySeen(ink: string, share: number): string {
  const parts = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?/.exec(ink.trim());
  const alpha = Number(((parts?.[4] === undefined ? 1 : Number(parts[4])) * share).toFixed(3));
  return parts === null
    ? `rgba(0, 0, 0, ${String(alpha)})`
    : `rgba(${parts[1] ?? '0'}, ${parts[2] ?? '0'}, ${parts[3] ?? '0'}, ${String(alpha)})`;
}

/**
 * The inks of a drawing, read off the stylesheet through a mark of its own.
 *
 * Each ink is a custom property, and a custom property is read back as it was
 * written - `color-mix(...)` and all. Put through `color`, it comes back as the
 * colour it works out to on this page, on this ground.
 */
export function theInksOf(drawing: HTMLElement): RollInks {
  const inks = inksFrom(
    drawing,
    Object.fromEntries(
      Object.entries(INKS).map(([key, name]) => [key, `--roll-ink-${name}`]),
    ) as Record<keyof typeof INKS, string>,
  );
  const font = drawing.ownerDocument.defaultView?.getComputedStyle(drawing).fontFamily ?? 'sans-serif';
  return { ...inks, font };
}

/**
 * Colours the stylesheet names as custom properties, each as it works out
 * under `drawing`, ready for a canvas.
 */
export function inksFrom<Name extends string>(
  drawing: HTMLElement,
  properties: Readonly<Record<Name, string>>,
): Record<Name, string> {
  const probe = drawing.ownerDocument.createElement('span');
  probe.hidden = true;
  drawing.append(probe);
  const view = drawing.ownerDocument.defaultView;
  const read = (property: string): string => {
    probe.style.color = `var(${property})`;
    return asCanvasColour(view?.getComputedStyle(probe).color ?? '');
  };
  const inks = Object.fromEntries(
    Object.entries<string>(properties).map(([key, property]) => [key, read(property)]),
  ) as Record<Name, string>;
  probe.remove();
  return inks;
}

/** A canvas, as far as painting on one goes. */
export interface Surface {
  readonly clientWidth: number;
  readonly clientHeight: number;
  width: number;
  height: number;
  getContext(kind: '2d'): CanvasRenderingContext2D | null;
}

/** A canvas made ready for a picture: sized to the screen's pixels and cleared. */
export interface Readied {
  readonly paint: CanvasRenderingContext2D;
  readonly widePx: number;
  readonly tallPx: number;
  /** A position on the screen's own pixels, so a line one pixel wide is one pixel and not two half ones. */
  readonly snap: (px: number) => number;
}

/**
 * Sizes a canvas's pixels to the screen's and clears it, or `null` where there
 * is nothing to size it to.
 *
 * As many pixels as the screen has, not as many as the page says: on a tablet
 * those are two or three to a page pixel, and a canvas of page pixels is drawn
 * at a half or a third of what the screen can show.
 */
export function readied(surface: Surface, density: number): Readied | null {
  const widePx = surface.clientWidth;
  const tallPx = surface.clientHeight;
  if (widePx <= 0 || tallPx <= 0) {
    return null;
  }
  const wide = Math.round(widePx * density);
  const tall = Math.round(tallPx * density);
  if (surface.width !== wide) {
    surface.width = wide;
  }
  if (surface.height !== tall) {
    surface.height = tall;
  }
  const paint = surface.getContext('2d');
  if (paint === null) {
    return null;
  }
  paint.setTransform(density, 0, 0, density, 0, 0);
  paint.clearRect(0, 0, widePx, tallPx);
  return { paint, widePx, tallPx, snap: (px) => Math.round(px * density) / density };
}

/** Where on the canvas a moment of the run is, and which moments the canvas shows. */
function across(view: RollViewport, widePx: number) {
  const perMs = view.pxPerSecond / 1000;
  return {
    x: (ms: number): number => ms * perMs - view.scrolledPx,
    fromMs: view.scrolledPx / perMs,
    untilMs: (view.scrolledPx + widePx) / perMs,
    /** How many milliseconds a number of pixels is, for reaching a little past the edges. */
    ms: (px: number): number => px / perMs,
  };
}

/** A box with rounded corners, or square ones where the canvas cannot round them. */
export function box(
  paint: CanvasRenderingContext2D,
  x: number,
  y: number,
  wide: number,
  tall: number,
  radii: number | readonly number[],
): void {
  paint.beginPath();
  if (typeof paint.roundRect === 'function') {
    paint.roundRect(x, y, wide, tall, typeof radii === 'number' ? radii : [...radii]);
  } else {
    paint.rect(x, y, wide, tall);
  }
}

/** How wide a line of the grid is drawn, in page pixels. */
const LINE_WIDE: Readonly<Record<LineKind | 'rushed', number>> = {
  division: 1,
  beat: 1,
  downbeat: 2,
  given: 2,
  rushed: 2,
};

/** The dashes a line between the beats is drawn in: see `--roll-ink-division`. */
const DASHES = [3, 3];
/** The dots round a note held into a chord chosen, told apart from the dashes of a chord about to be written. */
const HELD_INTO_THE_CHORD_DOTS = [2, 3];

/** How round the corners of a note, a band and a capsule are. */
const CORNER_PX = 2;
/** How heavy the rim of a chosen note is: enough to find it among its neighbours. */
const CHOSEN_RIM_PX = 2;

/** How thick the line under the row an octave begins on is. */
const OCTAVE_LINE_PX = 1;
/** How far apart the lines across a row outside the scale are, and how thick. */
const HATCH_APART_PX = 6;
const HATCH_LINE_PX = 1;

/**
 * Lines falling to the left across a box, each where across and down add up
 * to the same, a gap apart counted from `laidFrom` - where the drawing's
 * beginning is on the canvas - so the lines of one row meet those of the
 * next, and of the next tile.
 */
function hatch(
  paint: CanvasRenderingContext2D,
  box: { readonly left: number; readonly right: number; readonly top: number; readonly tall: number },
  laidFrom: number,
): void {
  const { left, right, top, tall } = box;
  const first = laidFrom + Math.ceil((left + top - laidFrom) / HATCH_APART_PX) * HATCH_APART_PX;
  for (let sum = first; sum < right + top + tall; sum += HATCH_APART_PX) {
    // Down the line from where it comes into the box to where it leaves.
    const fromY = Math.max(top, sum - right);
    const toY = Math.min(top + tall, sum - left);
    if (toY > fromY) {
      paint.moveTo(sum - fromY, fromY);
      paint.lineTo(sum - toY, toY);
    }
  }
}

/**
 * The bar of how hard a note was struck: how far in from the note's edges it
 * stands - below the rim of a note chosen, which it would otherwise hide
 * under - and how tall it is. Left off a note too small to hold it.
 */
const VELOCITY_INSET_PX = 3;
const VELOCITY_TALL_PX = 2;
/** The pin at the end of the bar of a note at its own level: as wide, and as much again above and below the bar. */
const VELOCITY_PIN_PX = 3;
/** The dashes of the bar of a note as loud as the dynamic over it says: so long, so far apart. */
const VELOCITY_DASH_PX = 3;
const VELOCITY_GAP_PX = 2;
/** And how strongly they are inked: paler than a bar of the note's own, so the two part at a glance. */
const VELOCITY_BORROWED_STRENGTH = 0.45;

function inkOfLine(inks: RollInks, kind: LineKind): string {
  switch (kind) {
    case 'division':
      return inks.division;
    case 'beat':
      return inks.line;
    case 'downbeat':
      return inks.downbeat;
    case 'given':
      return inks.given;
  }
}

function inkOfNote(inks: RollInks, shade: NoteShade): string {
  switch (shade) {
    case 'correct':
      return inks.correct;
    case 'wrong':
      return inks.wrong;
    case 'aside':
      return inks.aside;
    case 'unjudged':
      return inks.note;
    case 'right':
      return inks.right;
    case 'left':
      return inks.left;
  }
}

/**
 * How strongly a note drawn by its hand is filled, by how hard it was struck:
 * never so faint it is lost, and full only at the loudest.
 */
export function strengthOf(loudness: number): number {
  return FAINTEST_NOTE + (1 - FAINTEST_NOTE) * Math.min(1, Math.max(0, loudness));
}

/** The strength of the softest note drawn by its hand. */
const FAINTEST_NOTE = 0.3;

/** A note that would be written - by a chord pressed in the drawer - and where, from the drawing's beginning. */
export interface NoteShownAhead {
  readonly row: number;
  readonly fromMs: number;
  readonly untilMs: number;
}

/**
 * Paints the part of the grid a canvas covers: see `RollTiles`.
 *
 * In the order the marks lie over one another, which is part of what they
 * say. The waits go under the rows, which are a dark wash with the ground
 * showing through, so a wait comes out darker where the black keys are - his
 * "на чорні ноти також буде темне жовтий колір", falling out of the order
 * rather than needing a colour of its own. The bands saying how far a note was
 * off go under the presses, being a stretch of ground; and the notes the music
 * asked for go over them, because an outline under the note that answered it
 * is an outline nobody can see. His: "чи можеш зробити ghost ноти щоб вони
 * малювалися поверх моїх нот".
 */
export function paintTheGrid(
  surface: Surface,
  scene: RollScene,
  view: RollViewport,
  inks: RollInks,
  density: number,
  soundingRows: readonly number[] = [],
  ahead: readonly NoteShownAhead[] = [],
  recording: readonly NoteShownAhead[] = [],
): void {
  const ready = readied(surface, density);
  if (ready === null) {
    return;
  }
  const { paint, widePx, tallPx, snap } = ready;
  const { x, fromMs, untilMs, ms } = across(view, widePx);
  const rowPx = view.rowPx;
  const y = (row: number): number => row * rowPx - view.scrolledDownPx;
  const shows = (row: number): boolean => y(row) + rowPx > 0 && y(row) < tallPx;
  const wide = (from: number, until: number): number => Math.max(NARROWEST_PX, x(until) - x(from));

  paint.fillStyle = inks.wait;
  for (const wait of stretchesIn(scene.waits, fromMs, untilMs)) {
    paint.fillRect(x(wait.fromMs), 0, x(wait.untilMs) - x(wait.fromMs), tallPx);
  }

  paint.fillStyle = inks.row;
  for (const row of scene.blackRows) {
    if (shows(row)) {
      paint.fillRect(0, y(row), widePx, rowPx);
    }
  }
  // The rows of each scale, as far as the next, lit over the keys' shading,
  // which still shows through: a black key in the scale is a lit dark row.
  paint.fillStyle = inks.scale;
  for (const span of scene.scaleSpans) {
    const left = Math.max(0, x(span.fromMs));
    const right = Math.min(widePx, x(span.untilMs));
    if (right <= left) {
      continue;
    }
    for (const row of span.rows) {
      if (shows(row)) {
        paint.fillRect(left, y(row), right - left, rowPx);
      }
    }
  }
  // The rows outside each scale, lined across: told from a row of it by a
  // pattern, where a shade alone is also what the black keys are given. The
  // lines are the drawing's, laid from its beginning, so they move with it.
  paint.strokeStyle = inks.outOfKey;
  paint.lineWidth = HATCH_LINE_PX;
  paint.beginPath();
  for (const span of scene.scaleSpans) {
    const left = Math.max(0, x(span.fromMs));
    const right = Math.min(widePx, x(span.untilMs));
    // A span out of sight crosses no box, and draws nothing.
    for (const row of span.outside) {
      if (shows(row)) {
        hatch(paint, { left, right, top: y(row), tall: rowPx }, x(0) + y(0));
      }
    }
  }
  paint.stroke();
  // Where each octave begins, a line along the foot of its row: under the
  // tonic the rows are lit from, or under C.
  paint.fillStyle = inks.octave;
  for (const span of scene.octaves) {
    const left = Math.max(0, x(span.fromMs));
    const right = Math.min(widePx, x(span.untilMs));
    if (right <= left) {
      continue;
    }
    for (const row of span.rows) {
      if (shows(row)) {
        paint.fillRect(left, y(row) + rowPx - OCTAVE_LINE_PX, right - left, OCTAVE_LINE_PX);
      }
    }
  }
  // The rows of the keys sounding now, across the whole width: which row a
  // key played is, found by looking rather than by counting.
  paint.fillStyle = inks.sounding;
  for (const row of soundingRows) {
    if (shows(row)) {
      paint.fillRect(0, y(row), widePx, rowPx);
    }
  }

  // A little past either edge, so a two-pixel line half off the screen is
  // still drawn half on it.
  for (const line of momentsIn(scene.lines, fromMs - ms(2), untilMs + ms(2))) {
    const left = snap(x(line.atMs));
    if (line.kind === 'division') {
      paint.strokeStyle = inks.division;
      paint.lineWidth = 1;
      paint.setLineDash(DASHES);
      paint.beginPath();
      paint.moveTo(left + 0.5, 0);
      paint.lineTo(left + 0.5, tallPx);
      paint.stroke();
      paint.setLineDash([]);
      continue;
    }
    paint.fillStyle = inkOfLine(inks, line.kind);
    paint.fillRect(left, 0, LINE_WIDE[line.kind], tallPx);
  }
  paint.fillStyle = inks.rushed;
  for (const rush of momentsIn(scene.rushes, fromMs - ms(2), untilMs + ms(2))) {
    paint.fillRect(snap(x(rush.atMs)), 0, LINE_WIDE.rushed, tallPx);
  }

  for (const slip of stretchesIn(scene.slips, fromMs, untilMs)) {
    if (!shows(slip.row)) {
      continue;
    }
    paint.globalAlpha = slip.strength;
    paint.fillStyle = slip.kind === 'late' ? inks.late : inks.rushed;
    box(paint, x(slip.fromMs), y(slip.row), x(slip.untilMs) - x(slip.fromMs), rowPx, CORNER_PX);
    paint.fill();
  }
  paint.globalAlpha = 1;

  for (const note of stretchesIn(scene.notes, fromMs - ms(NARROWEST_PX), untilMs)) {
    if (!shows(note.row)) {
      continue;
    }
    const left = x(note.fromMs);
    // Still down when the run ended, so it runs to the edge rather than stopping.
    const corners = note.open ? [CORNER_PX, 0, 0, CORNER_PX] : CORNER_PX;
    if (note.muted === true) {
      // Silenced: its place only, in dashes in its hand's ink and filled
      // with nothing, since nothing of it is heard.
      paint.strokeStyle = note.shade === 'right' || note.shade === 'left' ? inkOfNote(inks, note.shade) : inks.note;
      paint.lineWidth = 1;
      paint.setLineDash(DASHES);
      box(paint, left + 0.5, y(note.row) + 0.5, wide(note.fromMs, note.untilMs) - 1, rowPx - 1, corners);
      paint.stroke();
      paint.setLineDash([]);
      continue;
    }
    if (note.shade === 'unjudged') {
      // An outline, because a fill in any colour is a verdict and there was not one.
      paint.strokeStyle = inks.note;
      paint.lineWidth = 1;
      box(paint, left + 0.5, y(note.row) + 0.5, wide(note.fromMs, note.untilMs) - 1, rowPx - 1, corners);
      paint.stroke();
      continue;
    }
    if (note.shade === 'right' || note.shade === 'left') {
      paint.globalAlpha = strengthOf(note.loudness);
      paint.fillStyle = inkOfNote(inks, note.shade);
      box(paint, left, y(note.row), wide(note.fromMs, note.untilMs), rowPx, corners);
      paint.fill();
      paint.globalAlpha = 1;
      continue;
    }
    paint.fillStyle = inkOfNote(inks, note.shade);
    box(paint, left, y(note.row), wide(note.fromMs, note.untilMs), rowPx, corners);
    paint.fill();
  }
  // How hard each was struck, as a bar along its top: as long, of the note's
  // length, as the note was loud of the loudest - a soft note a short bar, a
  // note struck as hard as a key goes the whole of it. Seen at a glance
  // across a phrase, where a number on every note would be read one by one.
  // And where its loudness comes from, by the bar's shape, in the one ink:
  // whole where it is as loud as it was struck, as every note of a run is;
  // pinned at its end where the note is at a level of its own; in dashes
  // where it borrows the dynamic over it, and paler, which is what the
  // dashed edge of a level's button says of the chosen notes.
  paint.fillStyle = inks.velocity;
  for (const note of stretchesIn(scene.notes, fromMs - ms(NARROWEST_PX), untilMs)) {
    const room = wide(note.fromMs, note.untilMs) - 2 * VELOCITY_INSET_PX;
    // Nothing of a note silenced is heard, however hard it is struck.
    if (note.muted === true || !shows(note.row) || room <= 0 || rowPx < 2 * VELOCITY_INSET_PX + VELOCITY_TALL_PX) {
      continue;
    }
    const left = x(note.fromMs) + VELOCITY_INSET_PX;
    const top = y(note.row) + VELOCITY_INSET_PX;
    const long = room * note.loudness;
    if (note.written?.own === false) {
      paint.globalAlpha = VELOCITY_BORROWED_STRENGTH;
      for (let at = 0; at < long; at += VELOCITY_DASH_PX + VELOCITY_GAP_PX) {
        paint.fillRect(left + at, top, Math.min(VELOCITY_DASH_PX, long - at), VELOCITY_TALL_PX);
      }
      paint.globalAlpha = 1;
      continue;
    }
    paint.fillRect(left, top, long, VELOCITY_TALL_PX);
    if (note.written?.own === true) {
      paint.fillRect(left + long - VELOCITY_PIN_PX, top - VELOCITY_TALL_PX / 2, VELOCITY_PIN_PX, VELOCITY_TALL_PX * 2);
    }
  }
  // Rimmed after every note is down, so a neighbour drawn later cannot cover it.
  paint.strokeStyle = inks.chosen;
  paint.lineWidth = CHOSEN_RIM_PX;
  for (const note of stretchesIn(scene.notes, fromMs - ms(NARROWEST_PX), untilMs)) {
    if (note.chosen !== true || !shows(note.row)) {
      continue;
    }
    const inset = CHOSEN_RIM_PX / 2;
    box(
      paint,
      x(note.fromMs) + inset,
      y(note.row) + inset,
      wide(note.fromMs, note.untilMs) - CHOSEN_RIM_PX,
      rowPx - CHOSEN_RIM_PX,
      CORNER_PX,
    );
    paint.stroke();
  }
  // A note held into a chord chosen in the lane from before it, heard in it
  // and not chosen with it: rimmed in dots, as belonging and not chosen.
  paint.setLineDash(HELD_INTO_THE_CHORD_DOTS);
  for (const note of stretchesIn(scene.notes, fromMs - ms(NARROWEST_PX), untilMs)) {
    if (note.heldIntoTheChordChosen !== true || !shows(note.row)) {
      continue;
    }
    const inset = CHOSEN_RIM_PX / 2;
    box(paint, x(note.fromMs) + inset, y(note.row) + inset, wide(note.fromMs, note.untilMs) - CHOSEN_RIM_PX, rowPx - CHOSEN_RIM_PX, CORNER_PX);
    paint.stroke();
  }
  paint.setLineDash([]);

  // A capsule the press sits inside: filled, so it is a container rather than
  // a pair of edges to measure between, and rimmed more heavily than it is
  // filled, or it has no rim.
  paint.lineWidth = 1;
  for (const ghost of stretchesIn(scene.ghosts, fromMs - ms(NARROWEST_PX), untilMs)) {
    if (!shows(ghost.row)) {
      continue;
    }
    const left = x(ghost.fromMs);
    const span = wide(ghost.fromMs, ghost.untilMs);
    paint.fillStyle = inks.ghost;
    box(paint, left, y(ghost.row), span, rowPx, CORNER_PX);
    paint.fill();
    paint.strokeStyle = inks.ghostEdge;
    box(paint, left + 0.5, y(ghost.row) + 0.5, span - 1, rowPx - 1, CORNER_PX);
    paint.stroke();
  }

  // The notes being recorded, as they are played: filled in the accent, as
  // notes no verdict judged, and rimmed as the chosen are, which they will
  // be once written in. A key still down reaches the cursor.
  for (const note of recording) {
    if (!shows(note.row)) {
      continue;
    }
    paint.fillStyle = inks.chosen;
    paint.globalAlpha = RECORDING_STRENGTH;
    box(paint, x(note.fromMs), y(note.row), wide(note.fromMs, note.untilMs), rowPx, CORNER_PX);
    paint.fill();
    paint.globalAlpha = 1;
  }

  // The notes a chord would be written as, before it is: rimmed as a chosen
  // note is, in the accent and no verdict, but dashed and empty, as nothing
  // is there yet. Over everything, so a note already there shows through.
  paint.strokeStyle = inks.chosen;
  paint.lineWidth = CHOSEN_RIM_PX;
  paint.setLineDash(DASHES);
  for (const note of ahead) {
    if (!shows(note.row)) {
      continue;
    }
    const inset = CHOSEN_RIM_PX / 2;
    box(paint, x(note.fromMs) + inset, y(note.row) + inset, wide(note.fromMs, note.untilMs) - CHOSEN_RIM_PX, rowPx - CHOSEN_RIM_PX, CORNER_PX);
    paint.stroke();
  }
  paint.setLineDash([]);
  paint.lineWidth = 1;
}

/** How strongly a note being recorded is filled: enough to read as a note, faint enough to say it is not written yet. */
const RECORDING_STRENGTH = 0.55;

/** How tall a tick on the ruler stands, and how wide: tall for a bar, short for a beat. */
const TICKS: Readonly<Record<LineKind, { readonly tall: number; readonly wide: number }>> = {
  division: { tall: 4, wide: 1 },
  beat: { tall: 7, wide: 1 },
  downbeat: { tall: 11, wide: 2 },
  given: { tall: 11, wide: 2 },
};

/** Where a bar's number stands, off its line: a little in and a little down. */
const BAR_NAME_IN_PX = 3;
const BAR_NAME_DOWN_PX = 3;
const BAR_NAME_PX = 10;
/** As wide as a bar's number might be, so one begun off the left edge is still drawn. */
const BAR_NAME_WIDEST_PX = 48;

function inkOfTick(inks: RollInks, kind: LineKind): string {
  switch (kind) {
    case 'division':
      return inks.tickDivision;
    case 'beat':
      return inks.tickBeat;
    case 'downbeat':
      return inks.tickDownbeat;
    case 'given':
      return inks.given;
  }
}

/**
 * Paints the part of the ruler a canvas covers: the metre, and the bars' numbers.
 *
 * Small and bright, at his asking: the grid's own grey is right behind the
 * music, where the lines must not compete with the notes, and wrong on a ruler
 * a metre long that is read at a glance from a music stand. Short enough that
 * the bar numbers still read over them.
 */
export function paintTheRuler(
  surface: Surface,
  scene: RollScene,
  view: RollViewport,
  inks: RollInks,
  density: number,
): void {
  const ready = readied(surface, density);
  if (ready === null) {
    return;
  }
  const { paint, widePx, tallPx, snap } = ready;
  const { x, fromMs, untilMs, ms } = across(view, widePx);
  for (const line of momentsIn(scene.lines, fromMs - ms(2), untilMs + ms(2))) {
    const tick = TICKS[line.kind];
    paint.fillStyle = inkOfTick(inks, line.kind);
    paint.fillRect(snap(x(line.atMs)), tallPx - tick.tall, tick.wide, tick.tall);
  }
  paint.fillStyle = inks.bar;
  paint.font = `${String(BAR_NAME_PX)}px ${inks.font}`;
  paint.textBaseline = 'top';
  // A bar a flag is over is named on the flag, and not twice.
  const flagged = (atMs: number): boolean => scene.marks.some((mark) => Math.abs(mark.atMs - atMs) < 1);
  for (const bar of momentsIn(scene.bars, fromMs - ms(BAR_NAME_WIDEST_PX), untilMs)) {
    if (!flagged(bar.atMs)) {
      paint.fillText(bar.name, x(bar.atMs) + BAR_NAME_IN_PX, BAR_NAME_DOWN_PX);
    }
  }
}

/** How far a chord's block stands in from the edges of its lane and from the next, and how round it is. */
const CHORD_IN_PX = 2;
const CHORD_CORNER_PX = 4;
/** How far its words stand in from its left edge, and from each other. */
const CHORD_WORDS_IN_PX = 5;
const CHORD_NAME_PX = 13;
const CHORD_NUMERAL_PX = 11;
/** The smallest a chord's name is written, smaller each pixel down from its own size, before it is left out. */
const CHORD_NAME_LEAST_PX = 8;

/**
 * Paints the part of the lane of chords a canvas covers: a block for each
 * chord as long as it lasts, its name and its degree written in it - kept in
 * sight at the left of the screen while the block goes on past it. Where the
 * block is too short for them, the degree is left out, and the name written
 * smaller, as far as it can still be read; shorter still, it is left out as
 * well, and a pointer resting on the block still says it. Edged in dashes where it is only most of the notes, and
 * in the ink of a chosen note where its notes are chosen.
 */
export function paintTheChords(
  surface: Surface,
  scene: RollScene,
  view: RollViewport,
  inks: RollInks,
  density: number,
): void {
  const ready = readied(surface, density);
  if (ready === null) {
    return;
  }
  const { paint, widePx, tallPx } = ready;
  const { x, fromMs, untilMs } = across(view, widePx);
  paint.textBaseline = 'middle';
  for (const chord of stretchesIn(scene.chords, fromMs, untilMs)) {
    const left = x(chord.fromMs) + CHORD_IN_PX / 2;
    const right = x(chord.untilMs) - CHORD_IN_PX / 2;
    box(paint, left, CHORD_IN_PX, right - left, tallPx - 2 * CHORD_IN_PX, CHORD_CORNER_PX);
    paint.fillStyle = inks.chord;
    paint.fill();
    // Chosen, rimmed as a chosen note is: its notes are the ones chosen.
    paint.strokeStyle = chord.chosen ? inks.chosen : inks.chordEdge;
    paint.lineWidth = chord.chosen ? 2 : 1;
    paint.setLineDash(chord.exactly ? [] : [3, 2]);
    paint.stroke();
    paint.setLineDash([]);
    paint.lineWidth = 1;
    let nameWide = 0;
    let words = Number.NEGATIVE_INFINITY;
    let size = CHORD_NAME_PX + 1;
    while (words < left + CHORD_WORDS_IN_PX && size > CHORD_NAME_LEAST_PX) {
      size -= 1;
      paint.font = `700 ${String(size)}px ${inks.font}`;
      nameWide = paint.measureText(chord.name).width;
      words = Math.min(Math.max(left, 0) + CHORD_WORDS_IN_PX, right - CHORD_WORDS_IN_PX - nameWide);
    }
    if (words < left + CHORD_WORDS_IN_PX) {
      continue;
    }
    paint.fillStyle = inks.chordName;
    paint.fillText(chord.name, words, tallPx / 2);
    paint.font = `${String(CHORD_NUMERAL_PX)}px ${inks.font}`;
    const numeralAt = words + nameWide + CHORD_WORDS_IN_PX;
    if (numeralAt + paint.measureText(chord.numeral).width <= right - CHORD_WORDS_IN_PX) {
      paint.fillStyle = inks.bar;
      paint.fillText(chord.numeral, numeralAt, tallPx / 2);
    }
  }
}

/** Where a pedal span sits in its lane, and how round it is. */
const PEDAL_DOWN_PX = 4;
const PEDAL_TALL_PX = 7;
const PEDAL_CORNER_PX = 4;

/** Paints the part of the pedal lane a canvas covers. */
export function paintThePedal(
  surface: Surface,
  scene: RollScene,
  view: RollViewport,
  inks: RollInks,
  density: number,
): void {
  const ready = readied(surface, density);
  if (ready === null) {
    return;
  }
  const { paint, widePx } = ready;
  const { x, fromMs, untilMs, ms } = across(view, widePx);
  paint.fillStyle = inks.pedal;
  for (const span of stretchesIn(scene.pedal, fromMs - ms(NARROWEST_PX), untilMs)) {
    const left = x(span.fromMs);
    box(paint, left, PEDAL_DOWN_PX, Math.max(NARROWEST_PX, x(span.untilMs) - left), PEDAL_TALL_PX, PEDAL_CORNER_PX);
    paint.fill();
  }
}
