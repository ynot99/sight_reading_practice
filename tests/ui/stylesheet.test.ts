import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INKS } from '../../src/ui/rollPainter.js';

const HTML = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');

/**
 * The sheet with its comments taken out.
 *
 * A comment carries no braces, so it would otherwise be read as part of the
 * selector that follows it - and this file is heavily commented.
 */
const CSS = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/**
 * Every rule in the sheet, as selector and body.
 *
 * Innermost braces only, which is what skips past `@media` without needing to
 * understand it: the rules inside are exactly the ones that matter here.
 */
function rules(): { selector: string; body: string; at: number }[] {
  return [...CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    // The whole selector, newlines and all - a grouped rule lists several,
    // one per line, and keeping only the last quietly checked one of them.
    // Comments are gone already, so nothing else can be in here.
    selector: (match[1] ?? '').trim().replace(/\s*\n\s*/g, ' '),
    body: match[2] ?? '',
    at: match.index ?? 0,
  }));
}

/**
 * The stylesheet, checked for the one mistake it keeps making.
 *
 * Not a test of how the page looks - that is not something a string can
 * answer - but of an invariant no other test can see. jsdom does not apply
 * the stylesheet, so a rule that quietly reveals a hidden element passes
 * every UI test in the suite and shows up only as a layout that moves on the
 * reader's iPad.
 */
describe('the stylesheet', () => {
  it('keeps the exercise button beside a fresh exercise, the row given to the words', () => {
    const fresh = rules().find((rule) => rule.selector === '.scores__fresh');
    const beside = rules().find((rule) => rule.selector === '.scores__exercise');
    const row = rules().find((rule) => rule.selector === '.scores__fresh-row');

    expect(row?.body).toMatch(/display\s*:\s*flex/);
    expect(fresh?.body).toMatch(/flex\s*:\s*1 1 auto/);
    expect(fresh?.body).toMatch(/min-width\s*:\s*0/);
    expect(beside?.body).toMatch(/flex\s*:\s*none/);
  });

  it('draws how far a sync has got round the edge of its button, over the border, and breathes until it knows', () => {
    const ring = rules().find((rule) => rule.selector === ".score__reading[data-sync='syncing']::before")?.body ?? '';
    const breathing =
      rules().find((rule) => rule.selector === ".score__reading[data-sync='syncing'][data-sync-measured='false']::before")
        ?.body ?? '';

    expect(rules().find((rule) => rule.selector === '.score__reading')?.body).toMatch(/position\s*:\s*relative/);
    expect(ring).toMatch(/position\s*:\s*absolute/);
    // On the border rather than inside it, so the button keeps its size.
    expect(ring).toMatch(/inset\s*:\s*-1px/);
    expect(ring).toMatch(/--ring-turned\s*:\s*var\(--sync-share, 0\)/);
    expect(ring).toMatch(/conic-gradient\(var\(--accent\) calc\(var\(--ring-turned\) \* 1turn\), transparent 0\)/);
    // Only the edge: what is inside the padding is cut away, on Safari as well.
    expect(ring).toMatch(/[^-]mask\s*:[^;]*content-box exclude/);
    expect(ring).toMatch(/-webkit-mask-composite\s*:\s*xor/);
    expect(ring).toMatch(/pointer-events\s*:\s*none/);
    expect(breathing).toMatch(/background\s*:\s*var\(--accent\)/);
    expect(breathing).toMatch(/animation\s*:\s*ring-breathes /);
    expect(CSS).toMatch(/@keyframes ring-breathes/);
  });

  it('stands the strip of the last taps over the bar and out of its flow, taking no touch, the strip alone', () => {
    const live = rules().find((rule) => rule.selector === '.live-hits')?.body ?? '';
    expect(live).toMatch(/position\s*:\s*absolute/);
    expect(live).toMatch(/bottom\s*:\s*calc\(100% \+ 8px\)/);
    expect(live).toMatch(/pointer-events\s*:\s*none/);
    expect(live).toMatch(/width\s*:\s*min\(260px, calc\(100vw - 32px\)\)/);
    // The bar is what it stands over: positioned, so the strip rides with it.
    expect(rules().find((rule) => rule.selector === '.focus-bar')?.body).toMatch(/position\s*:\s*fixed/);
    expect(rules().find((rule) => rule.selector === '.live-hits .hit-bar__ends')?.body).toMatch(/display\s*:\s*none/);
    // Over the strip after a run's own rule, which it narrows.
    const own = rules().find((rule) => rule.selector === '.hit-bar__strip');
    const narrowed = rules().find((rule) => rule.selector === '.live-hits .hit-bar__strip');
    expect(narrowed?.body).toMatch(/height\s*:\s*18px/);
    expect(narrowed?.at ?? 0).toBeGreaterThan(own?.at ?? Infinity);
    // Each mark fading by itself, over as long as the page says, where motion is welcome.
    const fading = rules().find((rule) => rule.selector === '.live-hits .hit-bar__tick');
    expect(inWhichMedia(fading?.at ?? 0)).toBe('@media (prefers-reduced-motion: no-preference)');
    expect(fading?.body).toMatch(/animation\s*:\s*live-tick-fades var\(--live-tick-ms\) linear forwards/);
    expect(CSS).toMatch(/@keyframes live-tick-fades\s*\{\s*0%,\s*65%\s*\{\s*filter\s*:\s*opacity\(1\);\s*\}\s*100%\s*\{\s*filter\s*:\s*opacity\(0\);/);
  });

  it('flashes a tap as it lands, thick and at full strength, once and only where motion is welcome', () => {
    const landing = rules().find((rule) => rule.selector === '.played-tick--landing');
    expect(inWhichMedia(landing?.at ?? 0)).toBe('@media (prefers-reduced-motion: no-preference)');
    expect(landing?.body).toMatch(/animation\s*:\s*tap-lands 160ms ease-out\s*(;|$)/);
    // From thicker and brighter than the stroke it leaves, which is 2.5 and pale while its beat goes on.
    expect(CSS).toMatch(/@keyframes tap-lands\s*\{\s*from\s*\{[^}]*stroke-width\s*:\s*7;[^}]*opacity\s*:\s*1;/);
    expect(rules().find((rule) => rule.selector === '.played-tick')?.body).toMatch(/stroke-width\s*:\s*2\.5/);
  });

  it('colours the Sync button for a moment by how a sync ended, a ring going out from it once where motion is welcome', () => {
    const synced = rules().find((rule) => rule.selector === ".score__reading[data-sync-ended='synced']");
    const failed = rules().find((rule) => rule.selector === ".score__reading[data-sync-ended='failed']");
    const byHand = rules().find((rule) => rule.selector === ".score__reading[data-sync='by-hand']");
    const ring = rules().find((rule) => rule.selector === '.score__reading[data-sync-ended]');

    expect(synced?.body).toMatch(/border-color\s*:\s*var\(--correct\)/);
    expect(failed?.body).toMatch(/border-color\s*:\s*var\(--wrong\)/);
    // Over the colour of a button waiting on a press, which a failed one is too.
    expect(failed?.at ?? 0).toBeGreaterThan(byHand?.at ?? Infinity);
    expect(inWhichMedia(ring?.at ?? 0)).toBe('@media (prefers-reduced-motion: no-preference)');
    expect(ring?.body).toMatch(/animation\s*:\s*sync-ended 1s/);
    // As a shadow, so the button keeps its size.
    expect(CSS).toMatch(/@keyframes sync-ended\s*\{[^@]*box-shadow/);
  });

  it('keeps the two icons of a row of what only the drive has together, at their own size', () => {
    const ways = rules().find((rule) => rule.selector === '.drive-only__ways')?.body ?? '';
    expect(ways).toMatch(/display\s*:\s*flex/);
    expect(ways).toMatch(/flex\s*:\s*none/);
    // Square round the icon, over the padding `.button` gives every button and
    // later in the sheet: a selector of its own alone would lose to it.
    expect(rules().find((rule) => rule.selector === '.button.drive-only__way')?.body).toMatch(/padding\s*:\s*6px;/);
  });

  it('gives the left hand of what the machine plays an ink of its own over the keys, the one the drawing gives that hand', () => {
    const keys = rules().find((rule) => rule.selector === '.replay-keys')?.body ?? '';
    expect(keys).toMatch(/--keys-heard-left\s*:\s*var\(--star-8\)/);
    // And the key it lands on, in the same ink.
    expect(
      rules().find((rule) => rule.selector === ".replay-keys__white[data-lit='heard-left']::after, .replay-keys__black[data-lit='heard-left']::after")?.body,
    ).toMatch(/background\s*:\s*var\(--keys-heard-left\)/);
    expect(CSS).toMatch(/--roll-ink-left\s*:\s*color-mix\(in srgb, var\(--star-8\)/);
  });

  it('lights the grade being read', () => {
    const lit = rules().find((rule) => rule.selector === ".grades__grade[aria-pressed='true']");
    expect(lit?.body).toMatch(/background\s*:\s*var\(--accent\)/);
    expect(rules().find((rule) => rule.selector === '.grades')?.body).toMatch(/flex-wrap\s*:\s*wrap/);
  });

  it('scrolls the squares inside their sheet', () => {
    // The panel has a height and hides what overflows it. `.controls` was given
    // a scroll of its own when the metronome sheet outgrew its panel; the modes
    // grid never was, so on a short window - a phone upright, or a browser
    // window not much taller than it is wide - the last row of squares was cut
    // off with no scrollbar and no way down to it. His report, from a phone.
    const grid = rules().find((rule) => rule.selector === '.modes');

    expect(grid?.body).toMatch(/overflow-y\s*:\s*auto/);
    // Filling the sheet is what lets it scroll, and without this the rows
    // would stretch to share the room wherever there is room to share.
    expect(grid?.body).toMatch(/min-height\s*:\s*0/);
    expect(grid?.body).toMatch(/align-content\s*:\s*start/);
  });

  it('names no colour the sheet does not define', () => {
    // A `var()` naming nothing falls through to whatever was inherited, which
    // on a page of dark text on white is usually *almost* right - so it ships
    // looking fine and is wrong only where the inherited colour differs. jsdom
    // applies no stylesheet, so no other test in the suite can see it.
    //
    // A name with a fallback after it is excused, and several here are: the
    // drawing's own lengths are written from the page at run time and the sheet
    // only says what they are until they arrive. Asked per *occurrence* and not
    // per name, because one rule spelling a fallback does not make every other
    // use of that name safe - which is exactly how `--muted` slipped through.
    // A property registered with `@property` has a value of its own until one
    // is set, which is what it is registered for.
    const defined = new Set([
      ...[...CSS.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1] ?? ''),
      ...[...CSS.matchAll(/@property\s+(--[a-z0-9-]+)/g)].map((match) => match[1] ?? ''),
    ]);
    const bare = [...CSS.matchAll(/var\(\s*(--[a-z0-9-]+)\s*([,)])/g)]
      .filter((match) => match[2] === ')')
      .map((match) => match[1] ?? '');

    expect([...new Set(bare)].filter((name) => !defined.has(name))).toEqual([]);
  });

  it('dresses the scrollbars in both spellings or in neither', () => {
    // One thing said twice: the standard properties, which Firefox and new
    // Chromium read, and the WebKit pseudo-elements, which are what Safari and
    // the iPad have. Either alone leaves half the readers looking at the
    // platform's own bar beside a page that has been dressed - which reads as
    // something broken rather than as a default.
    const standard = rules().find((rule) => rule.body.includes('scrollbar-color'));
    const webkit = rules().find((rule) => rule.selector.includes('::-webkit-scrollbar-thumb'));

    expect(standard?.body).toMatch(/scrollbar-width\s*:\s*thin/);
    expect(webkit?.body ?? '').not.toBe('');
  });

  it('gives every star a colour of its own, in both themes', () => {
    // A band with no rule falls through to whatever the row inherited, which
    // is a difficulty drawn in the colour of "unjudged" - right-looking and
    // wrong, and invisible to every other test because jsdom applies no sheet.
    const all = rules();
    for (let band = 1; band <= 10; band += 1) {
      const rule = all.find((each) => each.selector === `.scores__stars[data-band='${band}']`);

      expect(rule?.body ?? '', `band ${band}`).toContain(`color: var(--star-${band});`);
      // Defined on the light ground and on the dark - the dark written twice,
      // for the system's dark and the reader's. One definition is a ramp that
      // disappears into one of the two themes.
      expect(CSS.split(`--star-${band}:`).length - 1, `--star-${band}`).toBe(3);
    }
  });

  it('gives no two stars the same colour', () => {
    // A ramp with two rungs the same is a ramp that lies: the reader reads a
    // colour and gets the wrong one of two neighbours, and the sheet still
    // looks like ten answers.
    const grounds = rules().filter((rule) => rule.body.includes('--star-1:'));

    // One block per theme, the dark one twice, and none may be short.
    expect(grounds).toHaveLength(3);
    for (const ground of grounds) {
      const colours = [...Array(10).keys()].map((at) => {
        const found = new RegExp(`--star-${at + 1}:\\s*([^;]+);`).exec(ground.body);
        return (found?.[1] ?? '').trim();
      });

      expect(colours.filter((colour) => colour === '')).toEqual([]);
      expect(new Set(colours).size).toBe(10);
    }
  });

  it('leaves the drawing of a run no scrollbars, since it does not scroll', () => {
    // The maps under it and beside it are its scrollbars, and they answer the
    // question better: where in the run the view is *and* where the reader
    // stopped. His: "може варто горизонтальний скрол замінити на minimap?".
    // The place itself is kept by the program and not by the page, which
    // scrolled a frame ahead of anything painted to follow it.
    const roll = rules().find((rule) => rule.selector === '.roll');

    expect(roll?.body).toMatch(/overflow\s*:\s*hidden/);
    expect(rules().some((rule) => rule.selector.startsWith('.roll::-webkit-scrollbar'))).toBe(false);
    // And each lane keeps what is painted in it to itself: the ruler to its
    // width, the two buttons under a chosen flag hanging over the drawing, so
    // it stands over it.
    for (const lane of ['.roll__keys', '.roll__grid', '.roll__pedal']) {
      expect(rules().find((rule) => rule.selector === lane)?.body, lane).toMatch(/overflow\s*:\s*hidden/);
    }
    const ruler = rules().find((rule) => rule.selector === '.roll__ruler')?.body;
    expect(ruler).toMatch(/clip-path\s*:\s*inset\(0 0 -48px 0\)/);
    expect(ruler).toMatch(/z-index\s*:\s*1/);
    expect(ruler).not.toMatch(/overflow/);
  });

  it('stands the map against the drawing, in the place the bar had', () => {
    // Under it with a gap it read as a third thing on the sheet rather than as
    // the edge of the drawing. His: "мені не дуже подобається як minimap сидить
    // під MIDI viewer".
    const map = rules().find((rule) => rule.selector === '.roll-map');

    expect(map?.body).not.toMatch(/margin-top/);
    // Square where it meets the drawing, rounded where it does not.
    expect(map?.body).toMatch(/border-top-left-radius\s*:\s*0/);
    expect(map?.body).toMatch(/border-top-right-radius\s*:\s*0/);
    // And in one column with it, which the sheet's own gap does not reach: no
    // margin was not enough, the sheet spaced the two apart all the same.
    // His: "між MIDI viewer та горизонтальним minimap є gap".
    const frame = rules().find((rule) => rule.selector === '.roll-frame')?.body ?? '';
    expect(frame).toMatch(/flex-direction\s*:\s*column/);
    expect(frame).not.toMatch(/gap/);
    // Square on the drawing's side of the join too, or its rounded corner
    // stands over the map's square one.
    const drawing = rules().find((rule) => rule.selector === '.roll')?.body ?? '';
    expect(drawing).toMatch(/border-bottom-left-radius\s*:\s*0/);
    expect(drawing).toMatch(/border-bottom-right-radius\s*:\s*0/);
  });

  it('stands the bar above the keyboard of a replay, and lets a narrow row of keys scroll', () => {
    // Moved by an attribute and a length the sheet names, so nothing is
    // measured to put the bar where the keys are not. His: "на телефоні
    // клавіатуру придеться буде зробити scrollable".
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';

    expect(body('.replay-keys')).toMatch(/position\s*:\s*fixed/);
    expect(body('.replay-keys')).toMatch(/inset\s*:\s*0/);
    // Over the keys; the notes falling down the page pass behind it.
    expect(body("body[data-replaying='true'] .focus-bar")).toMatch(/bottom\s*:[^;]*var\(--replay-keys\)/);
    expect(body("body[data-listening='true'] .focus-bar")).toMatch(/bottom\s*:[^;]*var\(--replay-keys\)/);
    expect(body("body[data-keys-hidden='true'] .focus-bar")).not.toMatch(/var\(--replay-keys\)/);
    expect(body('.replay-keys__scroller')).toMatch(/overflow-x\s*:\s*auto/);
    expect(body('.replay-keys__white')).toMatch(/min-width\s*:\s*14px/);
    // The key's own colour never moves: Chrome runs a background-color
    // transition on the compositor, and the end of one flickered the light
    // back on under a page painting every frame. A layer's opacity fades it.
    expect(body('.replay-keys__white')).not.toMatch(/transition/);
    expect(body('.replay-keys__black')).not.toMatch(/transition/);
    const layer = body('.replay-keys__white::after, .replay-keys__black::after');
    expect(layer).toMatch(/transition\s*:\s*opacity\s+300ms/);
    expect(layer).toMatch(/opacity\s*:\s*0\s*;/);
    expect(layer).toMatch(/inset\s*:\s*0/);
    expect(layer).toMatch(/pointer-events\s*:\s*none/);
    const down = body('.replay-keys__white[data-shade]::after, .replay-keys__black[data-shade]::after');
    expect(down).toMatch(/opacity\s*:\s*1\s*;/);
    expect(down).toMatch(/transition\s*:\s*none/);
    // No colour by the press itself, or the light would lose it as it fades.
    expect(rules().some((rule) => /\[data-shade='/.test(rule.selector) && /replay-keys/.test(rule.selector))).toBe(false);
    expect(body('.replay-keys__pedal')).toMatch(/transition\s*:[^;]*background-color/);
    expect(body(".replay-keys__pedal[data-down='true']")).toMatch(/transition\s*:\s*none/);
  });

  it('lays the falling notes over the whole page, the score showing through and taking its touches', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';

    // The height of the screen, with no ground of its own, and taking no
    // touch: the score under it is the score.
    expect(body('.replay-keys')).toMatch(/inset\s*:\s*0/);
    expect(body('.replay-keys')).toMatch(/pointer-events\s*:\s*none/);
    expect(body('.replay-keys')).not.toMatch(/background/);
    // The keys have their ground, which does take a touch.
    expect(body('.replay-keys::before')).toMatch(/height\s*:\s*calc\(\s*var\(--replay-keys\)/);
    expect(body('.replay-keys::before')).toMatch(/background\s*:\s*var\(--surface\)/);
    expect(body('.replay-keys::before')).toMatch(/pointer-events\s*:\s*auto/);
    // Inside what scrolls, so the two move as one, as wide as the row comes
    // out - the screen, or more where the row scrolls - with the keys at the
    // foot and the lane all the rest.
    expect(body('.replay-keys__track')).toMatch(/flex-direction\s*:\s*column/);
    expect(body('.replay-keys__track')).toMatch(/justify-content\s*:\s*flex-end/);
    expect(body('.replay-keys__track')).toMatch(/width\s*:\s*max-content/);
    expect(body('.replay-keys__track')).toMatch(/min-width\s*:\s*100%/);
    expect(body('.replay-keys__lane')).toMatch(/flex\s*:\s*1 1 auto/);
    expect(body('.replay-keys__row')).toMatch(/flex\s*:\s*0 0 var\(--replay-keys\)/);
    // Half seen, so the score reads through the notes.
    expect(body('.replay-keys__lane > canvas')).toMatch(/position\s*:\s*absolute/);
    expect(body('.replay-keys__lane > canvas')).toMatch(/width\s*:\s*100%/);
    expect(body('.replay-keys__lane > canvas')).toMatch(/opacity\s*:\s*var\(--falling-notes-opacity\)/);
    // The keyboard alone keeps its place and lets nothing fall.
    expect(body(".replay-keys[data-shows='keys'] .replay-keys__lane")).toMatch(/visibility\s*:\s*hidden/);
    // A key's place along the keyboard is counted from the row, not from the
    // dock with the pedal's mark in front of it; and the row is slid with a
    // finger where it is too wide for its screen.
    expect(body('.replay-keys__row')).toMatch(/position\s*:\s*relative/);
    expect(body('.replay-keys__row')).toMatch(/pointer-events\s*:\s*auto/);
    // And the pedal's mark stands level with the keys, over their ground,
    // with a lane of its own above it the height of the notes' - the same
    // kind of lane, half seen, and put away with the notes'.
    expect(body('.replay-keys__side')).toMatch(/flex-direction\s*:\s*column/);
    expect(body('.replay-keys__side')).not.toMatch(/align-self|height/);
    expect(body('.replay-keys__pedal-foot')).toMatch(/flex\s*:\s*0 0 var\(--replay-keys\)/);
    expect(body('.replay-keys__side')).toMatch(/position\s*:\s*relative/);
  });

  it('lets the falling notes be seen through the bar, without a blur worked out every frame', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';
    const faint = body("body[data-notes-falling='true'] .focus-bar");

    expect(faint).toMatch(/opacity\s*:\s*0\.3\b/);
    expect(faint).toMatch(/(^|[^-])backdrop-filter\s*:\s*none/);
    expect(faint).toMatch(/-webkit-backdrop-filter\s*:\s*none/);
    expect(
      body("body[data-notes-falling='true'] .focus-bar:hover, body[data-notes-falling='true'] .focus-bar:has(:focus-visible)"),
    ).toMatch(/opacity\s*:\s*1\b/);
  });

  it('lights the metronome button as a switch that is on, whenever the click is', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';

    // The same light as the repeat's, the switch beside it.
    expect(body("#focus-metronome[data-click='on']")).toBe(body(".focus-bar__toggle[aria-pressed='true']"));
    expect(body("#focus-metronome[data-click='off'] svg")).toBe(body(".focus-bar__toggle[aria-pressed='false'] svg"));
  });

  it('marks Start as the replay while a run is shown again, in place of the frame', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';
    const at = (selector: string): number => rules().findIndex((rule) => rule.selector === selector);

    expect(body('.focus-bar__badge--replay')).toMatch(/display\s*:\s*none/);
    expect(body("body[data-replaying='true'] .focus-bar__badge--replay")).toMatch(/display\s*:\s*flex/);
    expect(body("body[data-replaying='true'] #focus-play-frame")).toMatch(/display\s*:\s*none/);
    // Hidden by a rule as strong as the one that shows every badge, so it
    // has to come after it.
    expect(at('.focus-bar__badge--replay')).toBeGreaterThan(at('.focus-bar__badge'));
  });

  it('marks whether the pedal falls on its mark, and takes a press on the whole of its place', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';

    // Pressed, in a picture that takes no touches.
    expect(body('.replay-keys__pedal-foot')).toMatch(/pointer-events\s*:\s*auto/);
    // An empty ring, filled where the pedal falls, white on the mark lit by it.
    expect(body('.replay-keys__pedal-dot')).toMatch(/border\s*:\s*1\.5px solid var\(--accent\)/);
    expect(body('.replay-keys__pedal-dot')).not.toMatch(/(^|[;\s])background\s*:/);
    expect(body(".replay-keys__pedal-foot[data-falls='true'] .replay-keys__pedal-dot")).toMatch(
      /background\s*:\s*var\(--accent\)/,
    );
    expect(body(".replay-keys__pedal[data-down='true'] .replay-keys__pedal-dot")).toMatch(/border-color\s*:\s*#ffffff/);
    // And it changes as the mark does: at once as the pedal goes down, and in
    // the mark's own time as it comes up.
    const time = (selector: string): string[] =>
      [...body(selector).matchAll(/(\d+ms ease-out)/g)].map((found) => found[1] ?? '');
    expect(time('.replay-keys__pedal-dot')).toEqual(time('.replay-keys__pedal').slice(0, 2));
    expect(time('.replay-keys__pedal-dot')).toHaveLength(2);
    expect(body(".replay-keys__pedal[data-down='true'] .replay-keys__pedal-dot")).toMatch(/transition\s*:\s*none/);
    expect(body(".replay-keys__pedal[data-down='true']")).toMatch(/transition\s*:\s*none/);
    expect(
      body(".replay-keys__pedal-foot[data-falls='true'] .replay-keys__pedal[data-down='true'] .replay-keys__pedal-dot"),
    ).toMatch(/background\s*:\s*#ffffff/);
    expect(body(".replay-keys__pedal-foot[data-idle='true'] .replay-keys__pedal-dot")).toMatch(/opacity\s*:\s*0\.35/);
    // Placed in the mark it marks, which makes room for it.
    expect(body('.replay-keys__pedal')).toMatch(/position\s*:\s*relative/);
  });

  it('draws the closing cursors as the marker is drawn, and white within its blue where they meet', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';
    const wash = (selector: string): string => /--marker-wash\s*:\s*([^;]+);/.exec(body(selector))?.[1] ?? '';

    // The marker's own band, in the marker's own blue.
    expect(wash('.score__closing')).toBe(wash('.score__cursor'));
    expect(body('.score__closing')).toMatch(/position\s*:\s*absolute/);
    expect(body('.score__closing')).toMatch(/pointer-events\s*:\s*none/);
    // Met: white, seen through, inside blue - white alone is nothing on the
    // white page.
    const met = body(".score__closing[data-met='true']");
    expect(met).toMatch(/rgb\(37 99 235 \/ 70%\)[^]*rgb\(255 255 255 \/ 75%\)[^]*rgb\(37 99 235 \/ 70%\)/);
  });

  it('takes a finger held on the metronome button for nothing but a hold', () => {
    const body = rules().find((rule) => rule.selector === '#focus-metronome')?.body ?? '';

    expect(body).toMatch(/-webkit-touch-callout\s*:\s*none/);
    expect(body).toMatch(/(^|[;\s])user-select\s*:\s*none/);
  });

  it('draws a switch that says on by its lit track and its thumb across', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';

    expect(body(".switch[aria-checked='true'] .switch__track")).toMatch(/background\s*:\s*var\(--accent\)/);
    expect(body(".switch[aria-checked='true'] .switch__thumb")).toMatch(/transform\s*:\s*translateX\(18px\)/);
    expect(body('.switch__track')).toMatch(/background\s*:\s*var\(--border\)/);
  });

  it('shows on the keyboard button which of the three is over the page', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';

    expect(body("#focus-keyboard[data-shows='falling-notes'], #focus-keyboard[data-shows='keys']")).toMatch(
      /color\s*:\s*var\(--accent\)/,
    );
    expect(body("#focus-keyboard[data-shows='keys'] .keys-icon__falling")).toMatch(/display\s*:\s*none/);
    expect(body("#focus-keyboard[data-shows='none'] svg")).toMatch(/opacity\s*:\s*0\.35/);
  });

  it('lights a key and the note falling onto it in one colour for each way of lighting it', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';
    expect(body('.replay-keys')).toMatch(/--keys-edge\s*:/);
    // In the page's ink, so a bar line reads on whichever paper it falls over.
    expect(body('.replay-keys')).toMatch(/--keys-bar-line\s*:\s*var\(--ink\)\s*;/);
    for (const shade of ['perfect', 'good', 'wrong', 'aside', 'heard']) {
      expect(body('.replay-keys'), shade).toMatch(new RegExp(`--keys-${shade}\\s*:`));
      expect(
        body(`.replay-keys__white[data-lit='${shade}']::after, .replay-keys__black[data-lit='${shade}']::after`),
        shade,
      ).toMatch(new RegExp(`background\\s*:\\s*var\\(--keys-${shade}\\)`));
    }
  });

  it('shows the keyboard toggle button only mid-run during replay and playback, in free play and over a take', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';

    expect(body('#focus-keyboard')).toMatch(/display\s*:\s*none/);
    // Whether the chord held is named: in free play alone, its eye shut while it is not.
    expect(body('#focus-chord-names')).toMatch(/display\s*:\s*none/);
    expect(body("body[data-free-play='true'] #focus-chord-names")).toMatch(/display\s*:\s*inline-flex/);
    expect(body("#focus-chord-names[aria-pressed='true'] .chord-names__off, #focus-chord-names[aria-pressed='false'] .chord-names__on")).toMatch(/display\s*:\s*none/);
    expect(
      body(
        "body[data-replaying='true'] .focus-bar[data-playing='true'] #focus-keyboard, body[data-listening='true'] .focus-bar[data-playing='true'] #focus-keyboard, body[data-free-play='true'] #focus-keyboard, body[data-take-on-keys='true'] #focus-keyboard",
      ),
    ).toMatch(/display\s*:\s*inline-flex/);
  });

  it('lets a finger slide along the keys in free play only where there is no row to scroll', () => {
    const still = rules().filter((rule) => /touch-action\s*:\s*none/.test(rule.body) && rule.selector.includes('replay-keys__row'));

    expect(still.map((rule) => rule.selector)).toEqual([
      "body[data-free-play='true'] .replay-keys__row[data-scrolls='false']",
    ]);
  });

  it('says where the section plan stands at the top of the screen, out of the music, and not in free play', () => {
    const body = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';

    expect(body('.drill-pill')).toMatch(/position\s*:\s*fixed/);
    expect(body('.drill-pill')).toMatch(/top\s*:\s*calc\(env\(safe-area-inset-top/);
    // One line, cut short rather than wrapped down onto the score.
    expect(body('.drill-pill')).toMatch(/white-space\s*:\s*nowrap/);
    expect(body('.drill-pill')).toMatch(/text-overflow\s*:\s*ellipsis/);
    expect(body("body[data-free-play='true'] .drill-pill")).toMatch(/display\s*:\s*none/);
  });

  it('darkens the key under a resting pointer in free play only, and the white one only off its black key', () => {
    const hovered = rules().filter((rule) => rule.selector.includes(':hover') && rule.selector.includes('replay-keys__'));
    const white = hovered.find((rule) => rule.selector.includes('replay-keys__white:hover'));
    const black = hovered.find((rule) => rule.selector.includes('replay-keys__black:hover') && !rule.selector.includes(':has'));

    expect(hovered.length).toBeGreaterThanOrEqual(2);
    for (const rule of hovered) {
      // Free play only, and not where a touch leaves the last key "hovered".
      expect(rule.selector, rule.selector).toMatch(/^body\[data-free-play='true'\] /);
      expect(inWhichMedia(rule.at), rule.selector).toBe('@media (hover: hover)');
    }
    expect(white?.selector).toContain(':not(:has(.replay-keys__black:hover))');
    expect(white?.body).toMatch(/background\s*:/);
    expect(black?.body).toMatch(/background\s*:/);
  });

  it('stands the slider of the playback volume over its speaker, out of the strip, and hovers it open only where something hovers', () => {
    const body = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';
    const shows = /display\s*:\s*flex/;

    expect(body('.playback-volume')).toMatch(/position\s*:\s*relative/);
    expect(body('.playback-volume__panel')).toMatch(/position\s*:\s*absolute/);
    expect(body('.playback-volume__panel')).toMatch(/bottom\s*:\s*100%/);
    expect(body('.playback-volume__panel')).toMatch(/display\s*:\s*none/);

    const opened = rules().filter(
      (rule) => rule.selector.includes('.playback-volume__panel') && shows.test(rule.body),
    );
    const by = (state: string): (typeof opened)[number] | undefined =>
      opened.find((rule) => rule.selector.includes(`.playback-volume${state} .playback-volume__panel`));
    expect(by("[data-open='true']")).toBeDefined();
    // Held, however far the pointer has strayed from the slider.
    expect(by(':active')).toBeDefined();
    // A touch leaves what it tapped "hovered", and the slider would never go.
    expect(inWhichMedia(by(':hover')?.at ?? 0)).toBe('@media (hover: hover)');
    expect(by(':hover')?.selector).not.toContain(':active');
  });

  it('strikes the microphone through, and stills it, where playing starts nothing', () => {
    const body = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';

    expect(body('.score__listening-struck')).toMatch(/display\s*:\s*none/);
    expect(body(".score__listening[data-refused='true'] .score__listening-struck")).toMatch(
      /display\s*:\s*inline/,
    );
    // Heavier than the breathing, which stands inside a media query.
    expect(body(".score__listening[data-refused='true'] svg")).toMatch(/animation\s*:\s*none/);
    expect(body('.score__listening svg')).toMatch(/fill\s*:\s*currentColor/);
  });

  it('names the chord held at the top of the screen, over the lane and out of the way of a touch', () => {
    const body = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';
    const pill = body('.free-chord');

    expect(pill).toMatch(/position\s*:\s*fixed/);
    expect(pill).toMatch(/top\s*:\s*calc\(env\(safe-area-inset-top/);
    expect(pill).toMatch(/pointer-events\s*:\s*none/);
    // Over the keys' layer, which is where the notes rise.
    const over = Number(/z-index\s*:\s*(\d+)/.exec(pill)?.[1]);
    const keys = Number(/z-index\s*:\s*(\d+)/.exec(body('.replay-keys'))?.[1]);
    expect(over).toBeGreaterThan(keys);
  });

  it('puts away in free play and over a take what there is nothing to do with, and lifts the bar over the keys', () => {
    // No run to start or rewind, nothing to repeat - and no fewer put away
    // than the keyboard's button that comes in, so the row is never longer
    // than it is between runs. In free play the speed stays, as the click's
    // tempo; over a take there is nothing to play faster.
    const hidden = rules().find((rule) => rule.selector.startsWith("body[data-free-play='true'] #focus-play"));
    const putAway = ['#focus-play', '#focus-rewind', '#focus-repeat'];
    expect(hidden?.selector.split(',').map((each) => each.trim())).toEqual([
      ...putAway.map((what) => `body[data-free-play='true'] ${what}`),
      ...[...putAway, '.focus-bar__row > #focus-speed'].map((what) => `body[data-take-on-keys='true'] ${what}`),
    ]);
    expect(hidden?.body).toMatch(/display\s*:\s*none/);

    const lifted = rules().find(
      (rule) => rule.selector === "body[data-free-play='true'] .focus-bar, body[data-take-on-keys='true'] .focus-bar",
    );
    const keysHidden = rules().find((rule) => rule.selector === "body[data-keys-hidden='true'] .focus-bar");
    expect(lifted?.body).toMatch(
      /bottom\s*:\s*calc\(var\(--focus-bar-foot\) \+ var\(--replay-keys\) \+ var\(--under-the-keys\)\)/,
    );
    // Above the rule for keys put away, which weighs the same and has to win.
    expect(lifted?.at ?? Infinity).toBeLessThan(keysHidden?.at ?? 0);
  });

  it('stands the slider in a strip under the keys, lifting the keys and the bar by it, and nowhere when put away', () => {
    // Over the page it covered the music and the notes falling onto it.
    const body = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';
    const strip = body('.under-the-keys');

    expect(strip).toMatch(/position\s*:\s*fixed/);
    expect(strip).toMatch(/bottom\s*:\s*env\(safe-area-inset-bottom, 0px\)/);
    expect(strip).toMatch(/height\s*:\s*var\(--under-the-keys\)/);
    expect(Number(/z-index\s*:\s*(\d+)/.exec(strip)?.[1])).toBeGreaterThan(
      Number(/z-index\s*:\s*(\d+)/.exec(body('.replay-keys'))?.[1]),
    );
    // Nothing under the keys unless a slider stands there.
    expect(rules().find((rule) => rule.selector === ':root' && rule.body.includes('--under-the-keys'))?.body).toMatch(
      /--under-the-keys\s*:\s*0px/,
    );
    expect(body("body[data-slider='shown']")).toMatch(/--under-the-keys\s*:\s*44px/);
    expect(body("body[data-slider='put-away'] .under-the-keys")).toMatch(/display\s*:\s*none/);
    // The slider gives way on a narrow screen, not the buttons past the edge of it.
    expect(body('.under-the-keys .take-transport')).toMatch(/min-width\s*:\s*0/);
    // The keys stand on it, their ground reaching under it, and the bar over both.
    expect(body('.replay-keys')).toMatch(/padding-bottom\s*:\s*calc\([^;]*var\(--under-the-keys\)\)/);
    expect(body('.replay-keys::before')).toMatch(/height\s*:\s*calc\([^;]*var\(--under-the-keys\)\)/);
    expect(body("body[data-keys-hidden='true'] .focus-bar")).toMatch(
      /bottom\s*:\s*calc\(var\(--focus-bar-foot\) \+ var\(--under-the-keys\)\)/,
    );
    // Its switch under the pedal's mark, only where there is a slider.
    expect(body('.replay-keys__slider-toggle')).toMatch(/display\s*:\s*none/);
    expect(body('body[data-slider] .replay-keys__slider-toggle')).toMatch(/display\s*:\s*flex/);
    // The width of the mark's column, an arrow turned up while the strip is away,
    // and the mark raised over it so the two do not touch.
    expect(body('.replay-keys__slider-toggle')).toMatch(/left\s*:\s*4px/);
    expect(body('.replay-keys__slider-toggle')).toMatch(/right\s*:\s*4px/);
    expect(body('.replay-keys__slider-toggle')).not.toMatch(/(^|[\s;])width\s*:/);
    expect(body(".replay-keys__slider-toggle[aria-pressed='false'] svg")).toMatch(/transform\s*:\s*rotate\(180deg\)/);
    expect(body('.replay-keys__slider-toggle svg')).not.toMatch(/transform/);
    expect(body('body[data-slider] .replay-keys__pedal-foot')).toMatch(/align-items\s*:\s*flex-start/);
    expect(body('body[data-slider] .replay-keys__pedal-foot')).toMatch(/padding-top\s*:\s*10px/);
    // Watching is asked for from the list and ended on the page.
    expect(body("#take-off-the-keys, body[data-take-on-keys='true'] #take-on-the-keys")).toMatch(/display\s*:\s*none/);
    expect(body("body[data-take-on-keys='true'] #take-off-the-keys")).toMatch(/display\s*:\s*inline-flex/);
  });

  it('keeps the speed beside the run’s buttons over a replay, on a ground of its own', () => {
    // The row folds away to what is marked to stay mid-run, and a replay's
    // speed is set while it is watched. His: "Так, можна додати й швидкість".
    const speed =
      rules().find(
        (rule) =>
          rule.selector ===
          "body[data-replaying='true'] .focus-bar[data-playing='true'] .focus-bar__row > #focus-speed",
      )?.body ?? '';

    expect(speed).toMatch(/display\s*:\s*flex/);
    expect(speed).toMatch(/background\s*:\s*var\(--surface\)/);
  });

  it('keeps the boxes on the maps off the edges across them', () => {
    // A border lying on the clip's own edge is lost to the rounding wherever
    // that edge falls between device pixels. His: "не видно нижній border".
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';

    expect(body('.roll-map__window')).toMatch(/top\s*:\s*1px/);
    expect(body('.roll-map__window')).toMatch(/bottom\s*:\s*1px/);
    expect(body('.roll-pitch-map__window')).toMatch(/left\s*:\s*1px/);
    expect(body('.roll-pitch-map__window')).toMatch(/right\s*:\s*1px/);
  });

  it('gives the corner of the page one line, not a ragged one', () => {
    // The clock, the listening light and the way back to the last reading are
    // buttons of different heights - one carries two lines of text where
    // another carries one. Hung from their tops they came out ragged along the
    // bottom, which in a corner that is mostly chrome reads as something having
    // gone wrong rather than as a layout. His: ".score__top {align-items:
    // stretch;}".
    const row = rules().find((rule) => rule.selector === '.score__top');

    expect(row?.body).toMatch(/align-items\s*:\s*stretch/);
    // It is a row at all, which is what makes the question one worth asking.
    expect(row?.body).toMatch(/display\s*:\s*flex/);
  });

  it('brings each satellite in over the bar before it leaves the screen', () => {
    // The bar is centred and about 420px wide, so the room beside it is half of
    // whatever the screen has over that - and the left pill is four buttons to
    // the right pill's two. Measured in a real browser: the left needs some
    // 890px of screen and the right about 680, so they cross over at different
    // widths. One breakpoint of 560px served both, and the left pill stood
    // 175px off the side of a phone held upright, which is where he found it,
    // and 45px off an 820px window long before anything looked like a phone.
    const aside = /@media \(max-width: (\d+)px\) \{\s*\.focus-aside \{/.exec(CSS);
    const both = /@media \(max-width: (\d+)px\) \{\s*\.focus-aside,\s*\.focus-record \{/.exec(
      CSS,
    );
    const joined = rules().find((rule) => rule.selector === '.focus-aside, .focus-record');

    expect(Number(aside?.[1] ?? 0)).toBeGreaterThanOrEqual(890);
    expect(Number(both?.[1] ?? 0)).toBeGreaterThanOrEqual(680);
    // And narrower still they hang off nothing at all. Above the bar is no
    // answer on a phone: below 560px the tempo leaves the transport row, the
    // bar narrows to 294px, and two pills at its two edges overlap by 56. They
    // join the column the bar already is instead.
    expect(joined?.body).toMatch(/position\s*:\s*static/);
  });

  it('keeps room in the modes grid for the square that is chosen', () => {
    // The chosen square scales by a twentieth and tilts two degrees, which
    // puts some six pixels past the column it sits in. The grid scrolls, so a
    // square in the rightmost column put a horizontal bar under the whole
    // sheet for those six pixels - his report. Padding is where they go:
    // content overflowing into a scroll container's own padding is not
    // overflow. Measured in a real browser; jsdom lays nothing out.
    const grid = rules().find((rule) => rule.selector === '.modes');
    const chosen = rules().find((rule) => rule.selector === ".mode-card[aria-pressed='true']");
    const room = Number(/padding:\s*(\d+)px/.exec(grid?.body ?? '')?.[1] ?? '0');

    expect(chosen?.body).toMatch(/transform\s*:\s*scale/);
    expect(room).toBeGreaterThanOrEqual(8);
  });

  it('washes the squares left off in their colour on a light sheet, and fills only the one that is on', () => {
    // A dark square on a white sheet reads as a hole in the page. Each theme
    // says how much of a square's own colour shows while it is off; the dark
    // one fills it and dims it, as it always did.
    const dark = CSS.indexOf('@media (prefers-color-scheme: dark)');
    const token = (name: string, from: number): string =>
      new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(CSS.slice(from))?.[1]?.trim() ?? '';
    const card = rules().find((rule) => rule.selector === '.mode-card')?.body ?? '';
    const chosen = rules().find((rule) => rule.selector === ".mode-card[aria-pressed='true']")?.body ?? '';

    expect(card).toMatch(/background\s*:\s*color-mix\(in srgb, var\(--mode-ground, #2a2f3a\) var\(--mode-card-fill\), var\(--surface\)\)/);
    expect(card).toMatch(/(^|[^-])color\s*:\s*color-mix\(in srgb, var\(--mode-ground, #2a2f3a\) var\(--mode-card-ink\), #e9edf5\)/);
    expect(card).toMatch(/filter\s*:\s*var\(--mode-card-dim\)/);
    expect(['--mode-card-fill', '--mode-card-ink', '--mode-card-dim'].map((name) => [token(name, 0), token(name, dark)])).toEqual([
      ['12%', '100%'],
      ['100%', '0%'],
      ['none', 'saturate(0.55) brightness(0.72)'],
    ]);
    expect(chosen).toMatch(/background\s*:\s*var\(--mode-ground, #2a2f3a\)/);
    expect(chosen).toMatch(/(^|[^-])color\s*:\s*#e9edf5/);
  });

  it('says two things at once on a strip of bars', () => {
    // What was read there is the cell's colour; whether the music had to stop
    // for the reader is a mark on it. A bar that waited is very often a bar
    // with wrong notes in it, so one colour ranking the two would lose
    // whichever came second. jsdom applies no stylesheet, so only the rules
    // can say that these are two channels rather than one.
    const bar = rules().find((rule) => rule.selector === '.run-strip__bar');
    const wrong = rules().find((rule) => rule.selector === ".run-strip__bar[data-state='wrong']");
    const waited = rules().find(
      (rule) => rule.selector === ".run-strip__bar[data-waited='true']",
    );

    expect(bar?.body).toMatch(/background/);
    expect(wrong?.body).toMatch(/background/);
    // Not a background of its own: that is the second channel, drawn over the
    // first rather than instead of it.
    expect(waited?.body).not.toMatch(/background/);
    expect(waited?.body).toMatch(/box-shadow/);
    // And the cells share the width, so a forty-bar piece is still one glance.
    expect(bar?.body).toMatch(/flex\s*:\s*1 1 0/);
  });

  it('keeps a slider inside the column it is given', () => {
    // A range input carries `margin: 2px` from the browser's own sheet, and a
    // margin sits outside a width of 100%: a slider in the last column stood
    // 2px past the pane, and a pane that scrolls down grew a bar across as
    // well. Two pixels, under the whole form. Which section it showed up in
    // followed the column count rather than the pane, which is why it came and
    // went - measured in a real browser, because jsdom lays nothing out.
    const stretched = rules().find(
      (rule) => rule.selector === ".control-group > select, .control-group > input[type='range']",
    );
    const slider = rules().find(
      (rule) => rule.selector === ".control-group > input[type='range']",
    );

    expect(stretched?.body).toMatch(/width\s*:\s*100%/);
    expect(slider?.body).toMatch(/margin\s*:\s*0/);
  });

  it('matches a pane as a list, because one box belongs to four', () => {
    // The box of checkboxes is shared - its labels are page's, playing's,
    // modes' and sound's - so it names all four and the showing rules have to
    // match one word of several. With `=` it could name none, and a box naming
    // no pane is a cell in *every* pane: an empty one, holding a column of the
    // grid open, which is what put Practice a third of the way in from the
    // left. His report.
    const showing = rules().filter((rule) => rule.selector.includes("[data-showing='"));

    expect(showing).toHaveLength(1);
    expect(showing[0]?.selector).toContain('[data-pane~=');
    expect(showing[0]?.selector).not.toContain("[data-pane='");
  });

  it('hides every pane but the one showing, and never says how to show one', () => {
    // A rule showing the chosen pane had to name a display, and `revert`
    // named the browser's: a checkbox's label went back to inline, over the
    // column the stylesheet puts them in, and a pane's boxes ran on in one
    // line. Hidden only, each control keeps the display of its own rule.
    const panes = [...HTML.matchAll(/data-chooses="([a-z-]+)"/g)].map((match) => match[1] ?? '');
    const showing = rules().filter((rule) => rule.selector.includes("[data-showing='"));

    expect(panes.length).toBeGreaterThan(5);
    for (const pane of panes) {
      expect(showing[0]?.selector, pane).toContain(
        `.sheet__panel[data-showing='${pane}'] [data-pane]:not([data-pane~='${pane}'])`,
      );
    }
    expect(showing[0]?.body).toMatch(/display\s*:\s*none/);
    const panesShown = rules()
      .filter((rule) => rule.selector.includes('[data-pane'))
      .filter((rule) => /display\s*:(?!\s*none)/.test(rule.body));
    expect(panesShown.map((rule) => rule.selector)).toEqual([]);
    // Each checkbox a line of its own, by its own rule.
    expect(rules().find((rule) => rule.selector === '.control-group--checks label')?.body).toMatch(
      /display\s*:\s*flex/,
    );
  });

  it('writes every variant below the rule it varies', () => {
    // A variant of a class weighs exactly what the class weighs, so between
    // `.sheet__panel` and `.sheet__panel--wide` nothing decides but which
    // comes last. The wide one stood above the base rule from the day it was
    // written: the settings sheet was 520px wide and 640px tall the whole
    // time, every number in the variant reached nothing, and the test beside
    // this one read that losing rule and believed what it said. Two of the
    // transport's buttons were losing their padding to the same mistake.
    //
    // Written over the whole sheet rather than the one component, because the
    // next variant will be somewhere else. jsdom applies no stylesheet, so
    // nothing else in the suite can see a declaration that never lands.
    const bases = new Map<string, number>();
    for (const rule of rules()) {
      if (/^\.[A-Za-z0-9_-]+$/.test(rule.selector) && !rule.selector.includes('--')) {
        if (!bases.has(rule.selector)) {
          bases.set(rule.selector, rule.at);
        }
      }
    }

    const above = rules().filter((rule) => {
      const base = /^(\.[A-Za-z0-9_-]+?)--[A-Za-z0-9-]+$/.exec(rule.selector)?.[1];
      return base !== undefined && bases.has(base) && rule.at < (bases.get(base) ?? 0);
    });

    expect(bases.size).toBeGreaterThan(20);
    expect(above.map((rule) => rule.selector)).toEqual([]);
  });

  it('draws the transport icons at a size it states, not one left over', () => {
    // An `<svg>` carries `overflow: hidden` from the browser's own sheet, so
    // as a flex item its automatic minimum size is zero: squeeze the box it
    // sits in and it rescales silently, with nothing in the file to say so.
    // These asked for 26px inside a content box of 14px for as long as they
    // existed, and were drawn at 14px. Fixing the padding they were squeezed
    // by nearly doubled every icon on the transport bar, which he saw at once.
    //
    // So the mark must fit the box with room to spare: then the number in the
    // file is the number on screen, and a padding changed later cannot quietly
    // resize it again.
    const button = rules().find((rule) => rule.selector === '.focus-bar__button--icon');
    const icon = rules().find((rule) => rule.selector === '.focus-bar__button--icon svg');
    const base = rules().find((rule) => rule.selector === '.focus-bar__button');
    const px = (body: string | undefined, property: string): number =>
      Number(new RegExp(property + ':\\s*(\\d+)px').exec(body ?? '')?.[1] ?? '0');

    const across = px(button?.body, 'width');
    const border = px(base?.body, 'border');
    const drawn = px(icon?.body, 'width');

    expect(across).toBeGreaterThan(0);
    expect(drawn).toBeGreaterThan(0);
    // No side padding to squeeze it, and small enough for the box that leaves.
    expect(button?.body).toMatch(/padding:\s*0;/);
    expect(drawn).toBeLessThanOrEqual(across - 2 * border);
  });

  it('lets nothing outrank the browser on what hidden means', () => {
    // An author rule that sets a display beats the browser's own
    // `[hidden] { display: none }`. Three components have been made into flex
    // boxes over this project's life and each one became permanently visible
    // while still carrying the attribute.
    const guard = rules().find((rule) => rule.selector === '[hidden]');

    expect(guard).toBeDefined();
    expect(guard?.body).toMatch(/display\s*:\s*none\s*!important/);
  });

  it('keeps that rule where nothing can be declared before it', () => {
    // `!important` wins regardless of order, but a reader of the file should
    // meet the invariant before the rules it governs.
    const guard = rules().find((rule) => rule.selector === '[hidden]');
    const firstComponent = rules().find(
      (rule) => rule.selector.startsWith('.') && /display\s*:/.test(rule.body),
    );

    expect(guard).toBeDefined();
    expect(guard?.at ?? Infinity).toBeLessThan(firstComponent?.at ?? 0);
  });

  it('says it once rather than per component', () => {
    // Every `X[hidden]` rule that was added one at a time is a place the next
    // component will be forgotten.
    const perComponent = rules().filter(
      (rule) => rule.selector.includes('[hidden]') && rule.selector !== '[hidden]',
    );

    expect(perComponent.map((rule) => rule.selector)).toEqual([]);
  });

  it('keeps everything that changes out of the transport row', () => {
    // Nothing in the row may size itself to text that changes while the
    // reader plays: a width that moves moves every button beside it, and a
    // thumb is aiming at one of those. What the page has to say is said in
    // the middle of it now, or by the page drawing the thing itself.
    const inTheRow = rules().filter((rule) => rule.selector.startsWith('.focus-bar__'));
    for (const rule of inTheRow) {
      expect(rule.body).not.toMatch(/width\s*:\s*max-content/);
    }
    expect(rules().some((rule) => rule.selector === '.focus-bar__status')).toBe(false);
    expect(rules().some((rule) => rule.selector === '.focus-notice')).toBe(false);
  });

  it('takes the transport away while the music is going', () => {
    // Only the marked buttons survive mid-run, and the bar loses its own
    // ground so the two that stay are floating over the score rather than
    // sitting in a strip of furniture. jsdom applies no stylesheet, so
    // without this the attribute could be set on a bar that still shows
    // everything and every UI test would pass.
    const stripped = rules().find(
      (rule) => rule.selector === ".focus-bar[data-playing='true']",
    );
    const row = rules().find(
      (rule) => rule.selector === ".focus-bar[data-playing='true'] .focus-bar__row > *:not([data-mid-run])",
    );

    expect(stripped?.body).toMatch(/background\s*:\s*transparent/);
    expect(stripped?.body).toMatch(/box-shadow\s*:\s*none/);
    expect(row?.body).toMatch(/display\s*:\s*none/);
    // The take recorder and the drawer's handle go with it.
    const hidden = rules().find(
      (rule) =>
        rule.selector.includes("[data-playing='true']") && rule.selector.includes('.focus-record'),
    );
    expect(hidden?.selector).toContain('.focus-bar__handle');
    expect(hidden?.body).toMatch(/display\s*:\s*none/);
  });

  it('stands the settings sections down the side, not across the top', () => {
    // The shape every settings window has, and his own examples: the system
    // settings, MuseScore, Reaper. The list stays put while the pane beside
    // it scrolls, so the reader can see where they are and what else there is
    // without losing either. jsdom applies no stylesheet, so the view tests
    // cannot see any of this.
    const body = rules().find((rule) => rule.selector === '.settings-body');
    const rail = rules().find((rule) => rule.selector === '.settings-sections');
    const pane = rules().find((rule) => rule.selector === '.settings-body > .controls');

    expect(body?.body).toMatch(/display\s*:\s*flex/);
    expect(rail?.body).toMatch(/flex-direction\s*:\s*column/);
    // A fixed rail and a pane that takes what is left: the list must not
    // shrink away as the pane fills up.
    expect(rail?.body).toMatch(/flex\s*:\s*0 0/);
    expect(pane?.body).toMatch(/overflow-y\s*:\s*auto/);

    // The marks beside the names are drawn rather than filled: the rest of
    // this page's icons are solid glyphs the size of a thumb, and a solid
    // shape the size of a word reads as a blot.
    const icon = rules().find((rule) => rule.selector === '.settings-sections__tab svg');
    expect(icon?.body).toMatch(/fill\s*:\s*none/);
    expect(icon?.body).toMatch(/stroke\s*:\s*currentColor/);
    // A box of its own rather than a letter on a line: inline, an svg sits on
    // the text baseline and hangs below the word it belongs to.
    expect(icon?.body).toMatch(/display\s*:\s*block/);

    // And the panel is wide enough for several columns of it: the rail takes
    // a fixed slice off the left before the settings get any of it.
    const panel = rules().find((rule) => rule.selector === '.sheet__panel--wide');
    const widest = Number(/width:\s*min\((\d+)px/.exec(panel?.body ?? '')?.[1] ?? '0');
    expect(widest).toBeGreaterThan(1000);

    // Spent on wider columns rather than more of them, which is the only way
    // a wider sheet reaches the controls: at the old 190px the grid answered
    // every extra 200px with another narrow column. `auto-fill`, not
    // `auto-fit` - Library holds a single group, and a collapsed track would
    // draw its slider across the whole width of the sheet.
    expect(pane?.body).toMatch(/repeat\(auto-fill,\s*minmax\(280px/);

    // And it holds one height rather than a ceiling. His report: the sheet
    // changed size as he moved down the rail, which moves the rail under his
    // finger - the panes hold between one group and thirteen. Written as one
    // number used twice, because a plain height would be cut back by the
    // ceiling every sheet carries, and that ceiling is right for the sheets
    // that really do fit what is in them.
    // Spelt so that `max-height` cannot answer for it: a word boundary sits
    // between the dash and the word, so a bare `\bheight` matches both of them.
    expect(panel?.body).toMatch(/(?<!-)height:\s*var\(--sheet-height\)/);
    expect(panel?.body).toMatch(/max-height:\s*var\(--sheet-height\)/);

    // And a tab is a row of a mark and a name, which nothing may undo. The
    // rules that decide panes are heavier than the tab's own - a class and
    // two attributes against a class and one - so writing the tab's rule
    // again does not settle it, which is what a
    // `.settings-sections__tab[data-pane] { display: flex }` was trying to do
    // while the chosen tab went on breaking into a column. It is settled by
    // the rail not claiming to be a pane, so nothing that decides panes can
    // reach a tab at all.
    const tab = rules().find((rule) => rule.selector === '.settings-sections__tab');
    const reaching = rules().filter(
      (rule) =>
        rule.selector.includes('.settings-sections__tab') &&
        rule.selector.includes('[data-pane'),
    );

    expect(tab?.body).toMatch(/display\s*:\s*flex/);
    expect(reaching).toEqual([]);
  });

  it('wraps a row of buttons rather than scrolling the form sideways', () => {
    // His report: a horizontal scrollbar in the settings, now and then. The
    // rows of two buttons are what did it. Their words never break - the words
    // are the button - so "Copy a judging log" beside "Save it as a file"
    // wants some 280px in a column of about 250, and a pane that scrolls one
    // way scrolls both. A wider sheet is no answer: the grid spends more room
    // on more columns of the same width. jsdom lays nothing out, so the rule
    // is the only place this can be read.
    const row = rules().find((rule) => rule.selector === '.ladder-row');
    const button = rules().find((rule) => rule.selector === '.ladder-row .button');

    expect(row?.body).toMatch(/flex-wrap\s*:\s*wrap/);
    // And the words stay whole: it is the row that gives way, not the label.
    expect(button?.body).toMatch(/white-space\s*:\s*nowrap/);
  });

  it('hangs both satellites off the bar, which stays in the middle', () => {
    // His: the middle pill is always in the middle. A reader looks for it
    // there, and it is the one thing on the page whose place must not depend
    // on what is beside it - which it did, for one commit, when the two were
    // laid out as a row and the bar was pushed along by its neighbour. Both
    // satellites are measured from the bar's own edges instead. jsdom lays
    // nothing out, so no view test can see the bar move.
    const bar = rules().find((rule) => rule.selector === '.focus-bar');
    const aside = rules().find((rule) => rule.selector === '.focus-aside');
    const record = rules().find((rule) => rule.selector === '.focus-record');
    const gone = rules().find(
      (rule) => rule.selector.includes('.focus-aside') && rule.body.includes('none'),
    );

    expect(bar?.body).toMatch(/position\s*:\s*fixed/);
    expect(bar?.body).toMatch(/left\s*:\s*50%/);
    expect(aside?.body).toMatch(/position\s*:\s*absolute/);
    expect(aside?.body).toMatch(/right\s*:\s*100%/);
    expect(record?.body).toMatch(/left\s*:\s*100%/);
    // One row each, and both aligned to the bar's foot: three pills of one
    // height along the bottom of the page read as three, and a stack of them
    // does not.
    expect(record?.body).not.toMatch(/flex-direction\s*:\s*column/);
    expect(aside?.body).not.toMatch(/flex-direction\s*:\s*column/);
    expect(record?.body).toMatch(/bottom\s*:\s*0/);
    expect(aside?.body).toMatch(/bottom\s*:\s*0/);
    // Nothing is reached for mid-run, and a bare page keeps none of it.
    expect(gone?.selector).toMatch(/data-playing/);
    expect(gone?.selector).toMatch(/data-bare/);
  });

  it('never lets a square change the size of the sheet it is in', () => {
    // Reported: pressing a square made the dialog jump. A square that gained
    // a state also gained 22 pixels of padding, which grew its row and the
    // whole panel with it - under the finger that had just pressed something
    // else. So a square's state may be said with paint and movement, never
    // with its box. jsdom lays nothing out, so no view test can see a jump.
    const states = rules().filter(
      (rule) => rule.selector.startsWith('.mode-card[') || rule.selector.includes(' .mode-card['),
    );

    for (const rule of states) {
      expect(rule.body).not.toMatch(/(^|[;{\s])(padding|margin|width|height|font-size|border-width)\s*:/);
    }
  });

  it('empties the bar down to the way out when only the page is wanted', () => {
    // The same rule mid-run follows, for the reader's own "just the music":
    // what stays is named, so anything added to the row goes by default.
    // jsdom applies no stylesheet, so without this the attribute could be set
    // on a bar that still shows everything and the view test would pass.
    const stripped = rules().find((rule) => rule.selector === "body[data-bare='true'] .focus-bar");
    const row = rules().find(
      (rule) =>
        rule.selector === "body[data-bare='true'] .focus-bar__row > *:not([data-bare])",
    );

    expect(stripped?.body).toMatch(/background\s*:\s*transparent/);
    expect(row?.body).toMatch(/display\s*:\s*none/);
    // The drawer goes with it, whatever the reader left open - and so does
    // the day's clock, which stands over the music from the other side of the
    // layout and would otherwise be the one thing left on a bare page.
    const hidden = rules().find(
      (rule) =>
        rule.selector.includes("[data-bare='true']") && rule.selector.includes('.focus-bar__drawer'),
    );
    expect(hidden?.body).toMatch(/display\s*:\s*none/);
    expect(hidden?.selector).toContain('.score__today');
    // And the word that playing begins the run.
    expect(hidden?.selector).toContain('.score__listening');
    // The modes standing in the same corner go with it. A reader who asked
    // for the page alone did not mean "except those".
    expect(hidden?.selector).toContain('.score__modes');
  });

  it('lets the list of places scroll itself, and keeps the way in below it', () => {
    // Reported twice: the sheet would not scroll under the pointer. The list
    // is the scrolling thing, as it is in every other sheet here - a wheel
    // over a row turns the list the row is in, which is what a reader tries
    // first - and being capped is also what keeps the naming row in sight.
    // jsdom lays nothing out, so no view test can see a wheel do nothing.
    const list = rules().find((rule) => rule.selector === '.takes__list');
    const places = rules().find((rule) => rule.selector === '.places__list');

    expect(list?.body).toMatch(/overflow-y\s*:\s*auto/);
    expect(places?.body).toMatch(/max-height\s*:\s*min\(/);
    // Nothing else in the sheet may take the scrolling off it again.
    expect(rules().find((rule) => rule.selector === '.places')).toBeUndefined();
  });

  it('keeps the button in a row on one line, whatever is typed beside it', () => {
    // Reported: "Keep it" broke across two lines. A full-width box in a flex
    // row takes the row and leaves the button what is left, which in a narrow
    // sheet was not enough for two words. jsdom lays nothing out, so no view
    // test can see a button wrap.
    const button = rules().find((rule) => rule.selector === '.ladder-row .button');
    const box = rules().find((rule) => rule.selector === '.ladder-row .sheet__input');

    expect(button?.body).toMatch(/white-space\s*:\s*nowrap/);
    expect(button?.body).toMatch(/flex\s*:\s*none/);
    // The box is what gives up the room, so it has to be allowed to.
    expect(box?.body).toMatch(/min-width\s*:\s*0/);
  });

  it('marks the place the reader is in, in the list of places', () => {
    // The only thing that makes "where am I" visible in that list, and jsdom
    // applies no stylesheet, so the view test can see the attribute and
    // nothing at all about whether it shows.
    const here = rules().find(
      (rule) => rule.selector === ".takes__list button.places__go[aria-pressed='true']",
    );

    expect(here?.body).toMatch(/var\(--accent\)/);
  });

  it('dims a control with nothing to say rather than taking it away', () => {
    // His words: lower the opacity. Not `display: none` - a reader looking
    // for a setting that has gone has no way to find out that another one
    // took it - and not `disabled`, since nothing here contradicts anything
    // and setting a mode up before turning it on is reasonable. jsdom
    // applies no stylesheet, so no view test can see this.
    const dimmed = rules().find((rule) => rule.selector === ".controls [data-idle='true']");

    expect(dimmed?.body).toMatch(/opacity\s*:\s*0?\.\d+/);
    expect(dimmed?.body).not.toMatch(/display\s*:\s*none/);
    // A take's own row, where one played without the click cannot be
    // written down.
    const take = rules().find((rule) => rule.selector === ".takes__list button[data-idle='true']");
    expect(take?.body).toMatch(/opacity\s*:\s*0?\.\d+/);
    // And the buttons that change a recording, over its drawing.
    const head = rules().find((rule) => rule.selector === ".sheet__head .button[data-idle='true']");
    expect(head?.body).toMatch(/opacity\s*:\s*0?\.\d+/);
  });

  it('hides only what a repeat says it was called', () => {
    // The number in the corner says where in the playing this bar is, and the
    // marker, the report and the passage all count by it - so it can never be
    // what this takes away. jsdom applies no stylesheet, so no view test can
    // see which of the three went.
    const rule = rules().find((each) => each.selector.includes("data-repeats='hidden'"));

    expect(rule?.body).toMatch(/display\s*:\s*none/);
    expect(rule?.selector).toContain('.bar-printed');
    expect(rule?.selector).toContain('.repeat-mark');
    expect(rule?.selector).not.toContain('.bar-position');
  });

  it('takes the modes further back while the music is going', () => {
    // His: a reminder between runs and furniture during one. Not gone - a
    // reader glancing down mid-piece to check that survival really is on
    // should find the answer - but far enough back that the ink wins. jsdom
    // applies no stylesheet, so the attribute is all a view test can see.
    const faded = rules().find(
      (rule) => rule.selector === "body[data-playing='true'] .score__modes",
    );
    const opacity = /opacity\s*:\s*(0?\.\d+)/.exec(faded?.body ?? '');

    expect(opacity).not.toBeNull();
    expect(Number(opacity?.[1])).toBeLessThan(1);
    expect(Number(opacity?.[1])).toBeGreaterThan(0);
  });

  it('lets the page show through what stands over it', () => {
    // His: a mark in the corner that covers a note should leave enough of it
    // to be seen, and as much of it as the clock beside it does. One number
    // for both, because "as transparent as that" is one answer. jsdom
    // applies no stylesheet, so no view test can see through anything.
    const clock = rules().find((rule) => rule.selector === '.score__today');
    const mark = rules().find((rule) => rule.selector === '.score__mode');

    for (const rule of [clock, mark]) {
      expect(rule?.body).toMatch(/background:\s*color-mix\([^;]*var\(--over-the-page\)/);
      expect(rule?.body).toMatch(/transparent/);
    }
  });

  it('lets one corner place the clock and the modes beneath it', () => {
    // Asked for beside the pill, and beside is the stylesheet stacking them:
    // a second corner measured in pixels against the first lands on top of it
    // the moment either changes height, which the clock does as soon as a
    // streak gives it a second line. jsdom lays nothing out, so no view test
    // can see them collide.
    const corner = rules().find((rule) => rule.selector === '.score__corner');
    const clock = rules().find((rule) => rule.selector === '.score__today');
    const modes = rules().find((rule) => rule.selector === '.score__modes');

    expect(corner?.body).toMatch(/position\s*:\s*absolute/);
    expect(corner?.body).toMatch(/flex-direction\s*:\s*column/);
    expect(clock?.body).not.toMatch(/position\s*:\s*absolute/);
    expect(modes?.body).not.toMatch(/position\s*:\s*absolute/);
  });

  it('keeps quick replay off the bar until there is a run to replay', () => {
    // The row's one button the other way round: it survives a run like pause
    // and stop, and has nothing to say between runs, where the button that
    // begins a reading is Start. jsdom applies no stylesheet, so nothing in
    // the view tests can see this.
    const waiting = rules().find(
      (rule) =>
        rule.selector.includes('#focus-replay') && rule.selector.includes("data-playing='true'"),
    );

    expect(waiting?.body).toMatch(/display\s*:\s*none/);
    // And Stop keeps the same company: it has nothing to end between runs,
    // and a button greyed out over a page where nothing is happening is
    // furniture. It is not redundant, though - Play holds a run and Stop
    // ends one - so it is hidden rather than taken away.
    expect(waiting?.selector).toContain('#focus-stop');
  });

  it('reddens the marker where the reader keeps missing', () => {
    // The state is written on the surface the marker stands on and the
    // colour is taken from there. jsdom applies no stylesheet, so nothing in
    // the view tests can see this.
    const steps = rules().filter((rule) => rule.selector.includes('[data-trouble='));

    expect(steps.length).toBeGreaterThanOrEqual(4);
    for (const step of steps) {
      expect(step.selector).toContain('.score__cursor:not(.score__cursor--other)');
      expect(step.body).toMatch(/filter\s*:/);
    }
    // Stronger and stronger, so the ladder says how much rather than only
    // that something is wrong.
    const strength = steps.map((step) => Number.parseFloat(/saturate\(([\d.]+)\)/.exec(step.body)?.[1] ?? '0'));
    for (let at = 1; at < strength.length; at += 1) {
      expect(strength[at]).toBeGreaterThan(strength[at - 1] ?? 0);
    }
  });

  it('tells the three weights of the ruler apart at a glance', () => {
    // Reported from the page: the ruler was so faint he could barely see it,
    // and a division looked like a beat. A shade of difference is not a
    // difference when the thing behind it is notation, so the division is
    // dashed and the beats are not - and none of the three is a whisper.
    const rules_ = rules();
    const base = rules_.find((rule) => rule.selector === '.ruler-line');
    const beat = rules_.find((rule) => rule.selector === '.ruler-line--beat');
    const downbeat = rules_.find((rule) => rule.selector === '.ruler-line--downbeat');

    expect(base?.body).toMatch(/stroke-dasharray/);
    expect(beat?.body).toMatch(/stroke-dasharray\s*:\s*none/);
    expect(downbeat?.body).toMatch(/stroke-dasharray\s*:\s*none/);
    const opacity = (body: string | undefined): number =>
      Number.parseFloat(/opacity\s*:\s*(?:calc\()?\s*([\d.]+)/.exec(body ?? '')?.[1] ?? '0');
    expect(opacity(base?.body)).toBeGreaterThan(0.3);
    expect(opacity(downbeat?.body)).toBeGreaterThan(opacity(beat?.body));
    const width = (body: string | undefined): number =>
      Number.parseFloat(/stroke-width\s*:\s*([\d.]+)/.exec(body ?? '')?.[1] ?? '0');
    expect(width(downbeat?.body)).toBeGreaterThan(width(beat?.body));
    expect(width(beat?.body)).toBeGreaterThan(width(base?.body));
    // And one number turns all three down together, so that turning the
    // ruler down never turns a division into a beat.
    for (const rule of [base, beat, downbeat]) {
      expect(rule?.body).toContain('--ruler-strength');
    }
  });

  it('colours the ruler by how deep into the beat a line lies, in no colour of a verdict and not the ink', () => {
    // Each depth its own colour, read from the page's tokens so a dark page
    // has its own; and none of them the ink of the bar lines and stems, nor
    // red or yellow, which under a note would read as its mark.
    const rules_ = rules();
    const strokes = [0, 1, 2, 3].map(
      (depth) => /stroke\s*:\s*var\((--[\w-]+)\)/.exec(rules_.find((rule) => rule.selector === `.ruler-line[data-depth='${String(depth)}']`)?.body ?? '')?.[1],
    );
    expect(strokes).toEqual(['--ink-muted', '--ruler-part', '--ruler-part-of-a-part', '--ruler-finer']);
    const base = rules_.find((rule) => rule.selector === '.ruler-line');
    expect(base?.body).not.toMatch(/(^|[^-])stroke\s*:/);
    for (const token of ['--ruler-part', '--ruler-part-of-a-part', '--ruler-finer']) {
      const values = [...CSS.matchAll(new RegExp(`${token}:\\s*(#[0-9a-f]+)`, 'g'))].map((match) => match[1]);
      // Light, the system's dark and Dark's own.
      expect(values).toHaveLength(3);
      for (const value of values) {
        expect(['#b91c1c', '#f87171', '#ca8a04', '#fde047', '#000000', '#d5dae2']).not.toContain(value);
      }
    }
  });

  it('counts a recording in over the drawing without taking a touch from it', () => {
    const count = rules().find((rule) => rule.selector === '.roll-count');

    expect(count?.body).toMatch(/pointer-events\s*:\s*none/);
    expect(count?.body).toMatch(/position\s*:\s*absolute/);
  });

  it('lets a touch through the middle of the page to the music under it', () => {
    // The card covering the score is transparent and covers all of it, so
    // taking touches would kill the two gestures the page is read with - a
    // held finger on a bar to put the place there, a tap to raise the passage
    // markers - and kill them silently, since nothing would happen at all.
    // Only the verdict takes a touch, and only because a tap is how it is
    // dismissed. jsdom applies no stylesheet, so nothing else can see this.
    const card = rules().find((rule) => rule.selector === '.score-card');
    const verdict = rules().find((rule) => rule.selector === '.score-card__verdict');

    expect(card?.body).toMatch(/pointer-events\s*:\s*none/);
    expect(verdict?.body).toMatch(/pointer-events\s*:\s*auto/);
    // And the count never does: it is a phase that ends on its own, and a tap
    // that dismissed it would leave the run starting on a blank page.
    const count = rules().find((rule) => rule.selector === '.score-card__count');
    expect(count?.body).not.toMatch(/pointer-events\s*:\s*auto/);
  });

  it('centres the middle of the page above the transport bar, not behind it', () => {
    // The frame is the window and the bar floats over its foot: a verdict
    // centred in the whole frame, taller than the room above the bar, ran on
    // underneath it. The card keeps clear by where the bar stands - its foot,
    // which the bar itself is placed by, and its height, which the view tells.
    const card = rules().find((rule) => rule.selector === '.score-card');
    expect(card?.body).toMatch(
      /--score-card-foot\s*:\s*calc\(var\(--focus-bar-foot\)\s*\+\s*var\(--focus-bar-height\)/,
    );
    expect(card?.body).toMatch(/padding-bottom\s*:\s*var\(--score-card-foot\)/);
    const bar = rules().find((rule) => rule.selector === '.focus-bar');
    expect(bar?.body).toMatch(/bottom\s*:\s*var\(--focus-bar-foot\)/);
    const root = rules().find((rule) => rule.selector === ':root');
    expect(root?.body).toMatch(/--focus-bar-height\s*:\s*\d+px/);
  });

  it('puts the rung after the title away while the music is going, and keeps the title', () => {
    // The readings in a row move only when a run ends, so over the music the
    // marks would say nothing new. jsdom applies no stylesheet.
    const playing = rules().find((rule) => rule.selector === "body[data-playing='true'] .page-label__rung");
    expect(playing?.body).toMatch(/display\s*:\s*none/);
    expect(rules().some((rule) => /data-playing='true'\][^,{]*\.page-label(?![_\w-])/.test(rule.selector))).toBe(false);
    const here = rules().find((rule) => rule.selector === '.page-label__mark--here');
    expect(here?.body).toMatch(/fill\s*:\s*var\(--accent\)/);
    // An empty place is not drawn in the border colour, which in the dark is
    // the near neighbour of a sheet's panel: the places vanished into it.
    const mark = rules().find((rule) => rule.selector === '.ladder-track__mark');
    expect(mark?.body).not.toMatch(/background\s*:\s*var\(--border\)/);
    expect(mark?.body).toMatch(/background\s*:/);
  });

  it('lays a rest over the verdict, in the same room above the bar', () => {
    // A rest falls due when the music stops, which is when a verdict goes up,
    // and stacked in one column the two were taller than the page. Out of the
    // flow and painted after it, the rest stands over the verdict; its insets
    // are the card's own padding, so it is centred where the verdict is.
    const rest = rules().find((rule) => rule.selector === '.score-card__rest');
    expect(rest?.body).toMatch(/position\s*:\s*absolute/);
    expect(rest?.body).toMatch(/inset\s*:\s*24px 24px var\(--score-card-foot\)/);
    expect(rest?.body).toMatch(/max-height\s*:\s*calc\(100% - 24px - var\(--score-card-foot\)\)/);
    // Raised by a number: the verdict comes later in the page, and its blur
    // makes it a layer of its own, so without one it was painted on top.
    expect(rest?.body).toMatch(/z-index\s*:\s*[1-9]/);
    const verdict = rules().find((rule) => rule.selector === '.score-card__verdict');
    expect(verdict?.body).not.toMatch(/z-index\s*:/);
  });

  it('says a marker will not scroll the page before anyone touches it', () => {
    // A browser decides whether a touch is going to scroll as the touch
    // begins, from what is under the finger. Said only once the drag had
    // started, it was too late by then: the marker could be nudged sideways
    // with great care and not moved down the page at all. jsdom applies no
    // stylesheet, so nothing else in the suite can see this.
    const hit = rules().find((rule) => rule.selector === '.passage-marker__hit');

    expect(hit?.body).toMatch(/touch-action\s*:\s*none/);
    // Invisible, not absent: it is a fingertip's worth of area to aim at.
    expect(hit?.body).toMatch(/fill\s*:\s*transparent/);
  });

  it('lets a hand switch be aimed at without scrolling the page', () => {
    // The same rule the passage markers live by: a browser decides whether a
    // touch will scroll from what is under the finger at the moment it lands,
    // so it has to be said on the shape rather than when the press arrives.
    const hit = rules().find((rule) => rule.selector === '.hand-switch__hit');
    const tab = rules().find((rule) => rule.selector === '.hand-switch__tab');

    expect(hit?.body).toMatch(/touch-action\s*:\s*none/);
    // Invisible, not absent: it is a fingertip's worth of area to aim at.
    expect(hit?.body).toMatch(/fill\s*:\s*transparent/);
    // The drawn tab is a label on the switch and must not swallow the touch.
    expect(tab?.body).toMatch(/pointer-events\s*:\s*none/);
    // And a hand that is off looks different from one that is on, which is
    // the whole of what the switch says.
    const off = rules().find((rule) => rule.selector === ".hand-switch[data-on='false'] .hand-switch__tab");
    expect(off?.body).toMatch(/opacity\s*:/);
  });

  it('draws the arrow on a handle over it rather than in front of it', () => {
    // The handles are buttons and the arrow is a label on one. A label that
    // swallowed the touch would leave the button working everywhere except
    // in the middle, which is where a thumb lands.
    const arrow = rules().find((rule) => rule.selector === '.passage-marker__arrow');

    expect(arrow?.body).toMatch(/pointer-events\s*:\s*none/);
  });

  it('says whether a take is still open without moving anything', () => {
    // The dot beats while the take is still open and goes quiet once the
    // silence has sealed it, which is what saves the reader counting that
    // silence out under their breath. In the fullscreen bar it has to cost
    // no width at all: a control that changes size is a control a thumb
    // aims at and misses.
    const live = rules().find((rule) => rule.selector === "[data-recording='true'] .button__dot");
    const sealed = rules().find((rule) => rule.selector === "[data-recording='false'] .button__dot");

    expect(live?.body).toMatch(/animation\s*:/);
    expect(sealed?.body).toMatch(/background\s*:/);
    for (const rule of [live, sealed]) {
      expect(rule?.body).not.toMatch(/width|height|padding|margin|font-size|border/);
    }
  });

  it('keeps the start mark out of the way of a finger too', () => {
    // It is a sign and not a control, and it stands on a bar line where a
    // passage marker may be standing as well: a mark that took the touch
    // would make that marker unusable.
    const mark = rules().find((rule) => rule.selector === '.start-marker');

    expect(mark?.body).toMatch(/pointer-events\s*:\s*none/);
  });

  it('keeps the page label out of the way of a finger', () => {
    // It is printed on the page, so it sits over the music: a label that
    // swallowed a touch would put a dead patch in the corner of every page,
    // which is exactly where a marker at bar one stands. Longer now that it
    // carries the title too, so it covers more of that corner.
    const label = rules().find((rule) => rule.selector === '.page-label');

    expect(label?.body).toMatch(/pointer-events\s*:\s*none/);
    expect(label?.body).toMatch(/fill\s*:/);
  });

  it('takes the scrollbar away from a score that is turned', () => {
    // A page that can also be nudged upward by half a system is not a page,
    // and the reader who nudged it has no way back to where the turn had put
    // them. jsdom applies no stylesheet, so nothing else in the suite can see
    // this rule at all.
    const paged = rules().find((rule) => rule.selector === ".score__scroll[data-paged='true']");

    expect(paged?.body).toMatch(/overflow\s*:\s*hidden/);
    expect(paged?.body).toMatch(/touch-action\s*:\s*none/);
  });

  it('gives the reading frame the height of the screen, not a minimum', () => {
    // A minimum lets the frame grow to whatever ends up inside it - a page,
    // the strip above it, the room kept below it for the transport bar - and
    // anything over a screenful becomes a scrollbar on a layout whose whole
    // promise is that there is nothing to scroll. Fixed, there is nowhere to
    // grow, and no arithmetic has to keep it in line.
    const frame = rules().find((rule) => rule.selector === '.score');

    expect(frame?.body).toMatch(/(^|[^-])height\s*:\s*100dvh/);
    expect(frame?.body).not.toMatch(/min-height/);
  });

  it('draws a page as a block, so no text line hangs under it', () => {
    // An `<svg>` is inline by default: it stands on a baseline, and the line
    // keeps room under it for the tails of letters that are not there. Five
    // and a half pixels of nothing under every page, which was most of the
    // scrollbar that would not go away.
    const page = rules().find((rule) => rule.selector === '.score__surface svg');

    expect(page?.body).toMatch(/display\s*:\s*block/);
  });

  it('never paints a Good note in the colour of a wrong one', () => {
    // A press judged Good was right and a little off its beat. A switch once
    // drew it red, the colour of Wrong, which is a verdict nobody gave: the
    // colours are the verdicts, so a Good note is Good's colour whatever is set.
    const good = rules().filter((rule) => rule.selector.includes('played--loose'));

    expect(good.length).toBeGreaterThan(0);
    for (const rule of good) {
      expect(rule.body).not.toMatch(/--wrong/);
      expect(rule.body).toMatch(/var\(--mark-good\)/);
    }
  });

  it('marks a cut passage without moving anything to do it', () => {
    // The drawer says which bars, and it is shut most of the time - so the
    // handle carries a mark while a passage is cut. Taken out of the flow,
    // like everything else that appears and disappears up here: in it, the
    // grab bar would shift sideways the moment the reader narrowed the piece.
    const mark = rules().find(
      (rule) => rule.selector === ".focus-bar__handle[data-passage='true']::after",
    );

    expect(mark).toBeDefined();
    expect(mark?.body).toMatch(/position\s*:\s*absolute/);
    expect(
      rules().find((rule) => rule.selector === '.focus-bar__handle')?.body,
    ).toMatch(/position\s*:\s*relative/);
  });

  it('answers a press before the work it starts finishes', () => {
    // A touch device has no hover, so without an active state the only sign a
    // button was hit is whatever it eventually causes. The tempo buttons
    // re-engrave the page, which on a long piece is most of a second, and the
    // reader pressed again in the meantime.
    const pressed = rules().find(
      (rule) => rule.selector === '.focus-bar__button:active:not(:disabled)',
    );

    expect(pressed).toBeDefined();
    expect(pressed?.body).toMatch(/transform\s*:/);
  });

  it('lays the box that chooses notes over the drawing, out of the way of the pointer', () => {
    // Placed by the pointer in the stage, and never the thing the pointer is
    // over, or the drag drawing it would be taken by the box itself.
    const ruleOf = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';
    expect(ruleOf('.roll-box')).toMatch(/position\s*:\s*absolute/);
    expect(ruleOf('.roll-box')).toMatch(/pointer-events\s*:\s*none/);
    expect(ruleOf('.roll-stage')).toMatch(/position\s*:\s*relative/);
    expect(HTML).toMatch(/<div class="roll-stage">\s*<div id="roll-body"[^>]*><\/div>[\s\S]*?<div id="roll-box"/);
  });

  it('lays the chart of the chords over the drawing, four bars to a row and two on a phone, each chord tinted with what it does', () => {
    const ruleOf = (selector: string, media = ''): string =>
      rules().find((rule) => rule.selector === selector && inWhichMedia(rule.at) === media)?.body ?? '';
    expect(HTML).toMatch(/<div class="roll-frame">\s*(?:<!--[\s\S]*?-->\s*)?<div id="roll-chart" class="roll-chart" hidden><\/div>/);
    expect(ruleOf('.roll-frame')).toMatch(/position\s*:\s*relative/);
    expect(ruleOf('.roll-chart')).toMatch(/position\s*:\s*absolute/);
    expect(ruleOf('.roll-chart')).toMatch(/inset\s*:\s*0/);
    expect(ruleOf('.roll-chart')).toMatch(/overflow-y\s*:\s*auto/);
    expect(ruleOf('.roll-chart')).toMatch(/background\s*:\s*var\(--surface\)/);
    expect(ruleOf('.roll-chart__grid')).toMatch(/grid-template-columns\s*:\s*repeat\(4, minmax\(0, 1fr\)\)/);
    expect(ruleOf('.roll-chart__grid', '@media (max-width: 600px)')).toMatch(/grid-template-columns\s*:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    // A chord as wide as its share of the bar, which the page sets on it.
    expect(ruleOf('.roll-chart__chord')).toMatch(/flex\s*:\s*1 1 0/);
    expect(ruleOf('.roll-chart__goes-on')).toMatch(/flex\s*:\s*1 1 0/);
    // What each does, in none of the verdicts' inks.
    const inks = ['tonic', 'subdominant', 'dominant'].map((does) => ruleOf(`.roll-chart__chord[data-function='${does}']`));
    expect(inks.map((rule) => /--chord-function\s*:\s*var\(--star-\d\)/.test(rule))).toEqual([true, true, true]);
    expect(new Set(inks).size).toBe(3);
    for (const rule of inks) {
      expect(rule).not.toMatch(/perfect|good|wrong|aside|--star-2|--star-3|--star-7/);
    }
    expect(ruleOf(".roll-chart__chord[data-of-the-key='false']")).toMatch(/border-style\s*:\s*dashed/);
    expect(ruleOf(".roll-chart__chord[data-here='true']")).toMatch(/outline\s*:\s*2px solid var\(--accent\)/);
    // A section begins a row of its own.
    expect(ruleOf('.roll-chart__bar[data-section]')).toMatch(/grid-column-start\s*:\s*1/);
    // The curves over it, kept in view as it scrolls, as wide as it, in none of the verdicts' inks either.
    expect(ruleOf('.roll-chart__curves')).toMatch(/position\s*:\s*sticky/);
    expect(ruleOf('.roll-chart__curves')).toMatch(/background\s*:\s*var\(--surface\)/);
    expect(ruleOf('.roll-chart__curves svg')).toMatch(/width\s*:\s*100%/);
    expect(ruleOf('.roll-chart__tension, .roll-chart__tension-trend')).toMatch(/stroke\s*:\s*var\(--star-5\)/);
    expect(ruleOf('.roll-chart__brightness, .roll-chart__brightness-trend')).toMatch(/stroke\s*:\s*var\(--text\)/);
    expect(ruleOf('.roll-chart__tension, .roll-chart__brightness, .roll-chart__tension-trend, .roll-chart__brightness-trend')).toMatch(
      /fill\s*:\s*none/,
    );
    // Each chord's steps faint under the trend.
    expect(ruleOf('.roll-chart__tension, .roll-chart__brightness')).toMatch(/opacity\s*:\s*0\.35/);
    expect(ruleOf('.roll-chart__tension-trend, .roll-chart__brightness-trend')).toMatch(/stroke-width\s*:\s*2\.5/);
  });

  it('puts the circle of fifths and the chords under it beside the drawing where the screen is wide, and under it side by side where it is tall', () => {
    const ruleOf = (selector: string, media = ''): string =>
      rules().find((rule) => rule.selector === selector && inWhichMedia(rule.at) === media)?.body ?? '';
    const portrait = '@media (orientation: portrait)';
    // The drawing, then a column of the circle over the chords, the keep and the delete at its foot.
    expect(HTML).toMatch(
      /<div class="roll-harmony">\s*<div class="roll-room">\s*<div class="roll-frame">[\s\S]*?id="roll-map"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>\s*<div id="roll-side" class="roll-side" hidden>\s*(?:<!--[\s\S]*?-->\s*)?<div id="roll-circle" class="roll-circle">\s*<button id="roll-circle-names"[\s\S]*?<\/button>\s*<button id="roll-circle-keys-shown"[\s\S]*?<\/button>\s*(?:<!--[\s\S]*?-->\s*)?<div id="roll-circle-draft" class="roll-circle-draft" hidden>[\s\S]*?id="roll-circle-draft-yes"[\s\S]*?<\/div>\s*(?:<!--[\s\S]*?-->\s*)?<div id="roll-circle-keys" class="roll-circle-keys"[^>]*><\/div>\s*<\/div>\s*<div id="roll-chords"[^>]*>[\s\S]*?id="roll-chords-keep"[^>]*>\+<\/button>\s*<button id="roll-chords-forget"[\s\S]*?<\/button>\s*<\/div>\s*<\/div>\s*<\/div>\s*<\/div>/,
    );
    expect(ruleOf('.roll-harmony')).toMatch(/display\s*:\s*flex/);
    expect(ruleOf('.roll-harmony')).not.toMatch(/flex-direction/);
    expect(ruleOf('.roll-harmony')).toMatch(/flex\s*:\s*1 1 auto/);
    expect(ruleOf('.roll-harmony')).toMatch(/min-height\s*:\s*0/);
    expect(ruleOf('.roll-room')).toMatch(/min-width\s*:\s*0/);
    expect(ruleOf('.roll-side')).toMatch(/flex-direction\s*:\s*column/);
    expect(ruleOf('.roll-side')).toMatch(/flex\s*:\s*none/);
    expect(ruleOf('.roll-side')).toMatch(/width\s*:\s*min\(300px, 32vw\)/);
    expect(ruleOf('.roll-side')).toMatch(/min-height\s*:\s*0/);
    expect(ruleOf('.roll-circle')).toMatch(/flex\s*:\s*none/);
    // The switch of the name in the middle in the circle's corner, which the round drawing leaves empty.
    expect(ruleOf('.roll-circle')).toMatch(/position\s*:\s*relative/);
    expect(ruleOf('.roll-circle-names')).toMatch(/position\s*:\s*absolute/);
    expect(ruleOf('.roll-circle-names')).toMatch(/top\s*:\s*0/);
    expect(ruleOf('.roll-circle-names')).toMatch(/left\s*:\s*0/);
    expect(ruleOf('.roll-circle-keys-shown')).toMatch(/position\s*:\s*absolute/);
    expect(ruleOf('.roll-circle-keys-shown')).toMatch(/right\s*:\s*0/);
    // Under it, the octave of keys, as wide as the circle, and the room it takes given back while it is hidden.
    expect(ruleOf('.roll-circle')).toMatch(/flex-direction\s*:\s*column/);
    expect(ruleOf('.roll-circle')).toMatch(/--circle-keys\s*:\s*34px/);
    expect(ruleOf(".roll-circle[data-keys='false']")).toMatch(/--circle-keys\s*:\s*0px/);
    // Pressed only while they draft, the draft ringed rather than filled, and its keep and leave over them.
    expect(ruleOf('.roll-circle-keys')).toMatch(/pointer-events\s*:\s*none/);
    expect(ruleOf(".roll-circle-keys[data-drafts='true']")).toMatch(/pointer-events\s*:\s*auto/);
    expect(
      ruleOf(".roll-circle-keys[data-draft='true'] .replay-keys__white[data-lit]::after, .roll-circle-keys[data-draft='true'] .replay-keys__black[data-lit]::after"),
    ).toMatch(/box-shadow\s*:\s*inset 0 0 0 3px var\(--accent\)/);
    // The chords offered next ringed in dashes in the accent, and the goal asked for pressed in it.
    expect(ruleOf('.roll-circle__chord[data-hint] path')).toMatch(/stroke\s*:\s*var\(--accent\)/);
    expect(ruleOf('.roll-circle__chord[data-hint] path')).toMatch(/stroke-dasharray/);
    expect(ruleOf(".roll-goals__goal[aria-pressed='true']")).toMatch(/background\s*:\s*var\(--accent\)/);
    expect(ruleOf('.roll-goals')).toMatch(/grid-template-columns\s*:\s*repeat\(4, minmax\(0, 1fr\)\)/);
    expect(ruleOf('.roll-circle-draft')).toMatch(/position\s*:\s*absolute/);
    expect(ruleOf('.roll-circle-draft')).toMatch(/bottom\s*:\s*var\(--circle-keys\)/);
    expect(ruleOf('.roll-circle-keys')).toMatch(/align-self\s*:\s*stretch/);
    expect(ruleOf('.roll-circle-keys')).toMatch(/height\s*:\s*calc\(var\(--circle-keys\) - 4px\)/);
    expect(ruleOf('.roll-circle__drawing', portrait)).toMatch(/height\s*:\s*calc\(100% - var\(--circle-keys\)\)/);
    // Lit in the accent, never a verdict's colour, the root the more.
    expect(ruleOf('.roll-circle-keys .replay-keys__white[data-lit]::after, .roll-circle-keys .replay-keys__black[data-lit]::after')).toMatch(/var\(--accent\) 55%/);
    expect(ruleOf(".roll-circle-keys .replay-keys__white[data-root='true']::after, .roll-circle-keys .replay-keys__black[data-root='true']::after")).toMatch(/background\s*:\s*var\(--accent\)/);
    expect(ruleOf('.roll-circle__drawing')).toMatch(/aspect-ratio\s*:\s*1/);
    expect(ruleOf('.roll-circle__drawing')).toMatch(/max-height\s*:\s*100%/);
    // Under the chords' column the rest of its height, scrolled where there are more.
    expect(ruleOf('.roll-chords')).toMatch(/flex\s*:\s*1 1 auto/);
    expect(ruleOf('.roll-chords')).toMatch(/min-height\s*:\s*0/);
    expect(ruleOf('.roll-chords')).toMatch(/overflow-y\s*:\s*auto/);
    expect(ruleOf('.roll-chords')).toMatch(/overflow-x\s*:\s*hidden/);
    expect(ruleOf('.roll-chords__list')).toMatch(/display\s*:\s*grid/);
    expect(ruleOf('.roll-chords__list')).toMatch(/grid-template-columns\s*:\s*repeat\(auto-fill, minmax\(64px, 1fr\)\)/);
    expect(ruleOf('.roll-chords__chord')).toMatch(/min-height\s*:\s*44px/);
    // Tall: under the drawing, the circle as high as the room and the chords beside it.
    expect(ruleOf('.roll-harmony', portrait)).toMatch(/flex-direction\s*:\s*column/);
    expect(ruleOf('.roll-side', portrait)).toMatch(/flex-direction\s*:\s*row/);
    expect(ruleOf('.roll-side', portrait)).toMatch(/height\s*:\s*min\(32vh, calc\(100vw - 32px\)\)/);
    expect(ruleOf('.roll-side', portrait)).toMatch(/width\s*:\s*auto/);
    expect(ruleOf('.roll-circle', portrait)).toMatch(/height\s*:\s*100%/);
    expect(ruleOf('.roll-chords', portrait)).toMatch(/flex\s*:\s*1 1 0/);
    expect(ruleOf('.roll-chords', portrait)).toMatch(/min-width\s*:\s*0/);
    // Lit with the accent, never a verdict's colour; the music's chord more than the key's.
    expect(ruleOf(".roll-circle__chord[data-in-the-key='true'] path")).toMatch(/var\(--accent\) 18%/);
    expect(ruleOf(".roll-circle__chord[data-here='true'] path")).toMatch(/var\(--accent\) 60%/);
    // Edged under a resting pointer, only where something hovers.
    const hovered = rules().find((rule) => rule.selector === '.roll-circle__chord:hover path');
    expect(inWhichMedia(hovered?.at ?? 0)).toBe('@media (hover: hover)');
    expect(hovered?.body).toMatch(/stroke\s*:\s*var\(--accent\)/);
    // Focus is the slice's own edge, for a key only: the browser's ring is round its box.
    expect(ruleOf('.roll-circle__chord:focus')).toMatch(/outline\s*:\s*none/);
    expect(ruleOf('.roll-circle__chord:focus-visible path')).toMatch(/stroke\s*:\s*var\(--accent\)/);
    // The way round and the names over it let a finger through to the slices.
    expect(ruleOf('.roll-circle__names')).toMatch(/pointer-events\s*:\s*none/);
    expect(ruleOf('.roll-circle__way')).toMatch(/pointer-events\s*:\s*none/);
    expect(ruleOf('.roll-circle__step')).toMatch(/stroke\s*:\s*var\(--accent\)/);
  });

  it('scrolls the list of all chords by itself, between what narrows it and what keeps a chord of it', () => {
    const places = (selector: string): number[] => rules().flatMap((rule) => (rule.selector === selector ? [rule.at] : []));
    const bodies = (selector: string): string =>
      rules()
        .filter((rule) => rule.selector.split(',').some((each) => each.trim() === selector))
        .map(({ body }) => body)
        .join(';');
    // The list between the drawer's two others: the key's chords, and the foot, which are not its to move.
    expect(HTML).toMatch(
      /<div id="roll-chords-of-the-key"[\s\S]*?<div id="roll-chords-list"[^>]*><\/div>\s*<\/div>\s*(?:<!--[\s\S]*?-->\s*)?<div id="chord-finder"[^>]* hidden>[\s\S]*?<div id="chord-finder-list"[^>]*><\/div>\s*<\/div>\s*(?:<!--[\s\S]*?-->\s*)?<div class="roll-chords__row roll-chords__foot">\s*<button id="chord-finder-open"/,
    );
    expect(bodies('.chord-finder')).toMatch(/flex\s*:\s*1 1 auto/);
    expect(bodies('.chord-finder')).toMatch(/min-height\s*:\s*170px/);
    expect(bodies('.chord-finder__list')).toMatch(/min-height\s*:\s*0/);
    expect(bodies('.chord-finder__list')).toMatch(/overflow-y\s*:\s*auto/);
    expect(bodies('.chord-finder__sizes')).toMatch(/flex\s*:\s*none/);
    expect(bodies('.chord-finder__says')).toMatch(/flex\s*:\s*none/);
    // Its chords are the drawer's to look at and the browser's to scroll: said after the drawer's own, which would win.
    expect(bodies('.chord-finder__chord')).toMatch(/touch-action\s*:\s*manipulation/);
    expect(places('.chord-finder__chord')[0] ?? 0).toBeGreaterThan(places('.roll-chords__chord')[0] ?? Number.POSITIVE_INFINITY);
    // The button's own size of type is written further down, and is outweighed.
    expect(bodies('.chord-finder__sizes .chord-finder__size')).toMatch(/font-size\s*:\s*12px/);
  });

  it('puts the switch of whether the editing is heard in the corner over the keys, its face by its state', () => {
    const ruleOf = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';
    expect(HTML).toMatch(/<div class="roll-stage">\s*<div id="roll-body"[^>]*><\/div>\s*(?:<!--[\s\S]*?-->\s*)?<button id="roll-sounds"/);
    const corner = ruleOf('.roll-sounds');
    expect(corner).toMatch(/position\s*:\s*absolute/);
    expect(corner).toMatch(/top\s*:\s*0/);
    expect(corner).toMatch(/left\s*:\s*0/);
    expect(corner).toMatch(/width\s*:\s*var\(--roll-keys\)/);
    expect(corner).toMatch(/height\s*:\s*var\(--roll-ruler\)/);
    // The keys' width named where the switch can read it, beside the drawing's.
    expect(ruleOf('.roll-stage')).toMatch(/--roll-keys\s*:\s*44px/);
    expect(ruleOf('.roll')).not.toMatch(/--roll-keys\s*:/);
    expect(ruleOf(".roll-sounds[aria-pressed='true'] .roll-sounds__off, .roll-sounds[aria-pressed='false'] .roll-sounds__on")).toMatch(
      /display\s*:\s*none/,
    );
  });

  it('gives the drawing the room the chords leave it, never laying them over its notes', () => {
    const ruleOf = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';
    expect(ruleOf('.roll-room')).toMatch(/display\s*:\s*flex/);
    expect(ruleOf('.roll-room')).not.toMatch(/flex-direction/);
    expect(ruleOf('.roll-room')).toMatch(/flex\s*:\s*1 1 auto/);
    expect(ruleOf('.roll-room')).toMatch(/min-height\s*:\s*0/);
    expect(ruleOf('.roll-frame')).toMatch(/min-width\s*:\s*0/);
    expect(ruleOf('.roll-chords')).not.toMatch(/position\s*:\s*absolute/);
    // Its buttons' padding outweighs the button's own, which is written later
    // in the sheet: a name in a narrow cell would run out of it.
    expect(ruleOf('.roll-chords .button')).toMatch(/padding\s*:\s*4px\s*;/);
    expect(ruleOf('.roll-chords .button')).toMatch(/min-width\s*:\s*0/);
    expect(ruleOf('.button')).toMatch(/padding\s*:\s*8px 14px/);
    // A finger on the chords is followed by the page, which tells a slide over them from a scroll.
    expect(ruleOf('.roll-chords__chord')).toMatch(/touch-action\s*:\s*none/);
  });

  it('gives the drawing of a run the whole screen, on every screen', () => {
    const room = rules().filter((rule) => rule.selector === '.sheet__panel--room');
    expect(room.map((rule) => inWhichMedia(rule.at))).toEqual(['']);
    expect(room[0]?.body).toMatch(/--sheet-height\s*:\s*100%/);
    expect(room[0]?.body).toMatch(/(?<!-)width\s*:\s*100%/);
    expect(room[0]?.body).toMatch(/border-radius\s*:\s*0/);
    expect(room[0]?.body).toMatch(/padding\s*:\s*max\(16px,\s*env\(safe-area-inset-top/);
    const edge = rules().filter((rule) => rule.selector === '.sheet--room');
    expect(edge.map((rule) => inWhichMedia(rule.at))).toEqual(['']);
    expect(edge[0]?.body).toMatch(/padding\s*:\s*0/);
    // Written after every sheet's own, so it wins over the gutter.
    expect(edge[0]?.at ?? 0).toBeGreaterThan(rules().find((rule) => rule.selector === '.sheet')?.at ?? Infinity);
    expect(HTML).toMatch(/<div id="sheet-roll" class="sheet sheet--room"/);
  });

  it('keeps a caret out of the range iOS magnifies the page for', () => {
    // Anything under 16px makes iOS zoom the whole page in on focus and never
    // undo it - which is a score left magnified because a bar number was
    // tapped. Said once, by element, so a new field cannot miss it.
    const fields = rules().find((rule) => rule.selector === 'input, select, textarea');

    expect(fields).toBeDefined();
    expect(fields?.body).toMatch(/font-size\s*:\s*max\(16px/);

    // And every rule that gives a field's class its letters says it again,
    // after them: a class outranks the element, and `font: inherit` took the
    // fields back to the 12 to 15 px of the text around them.
    const fieldClasses = new Set(
      [...HTML.matchAll(/<(?:input|select|textarea)\b[^>]*?class="([^"]*)"/g)].flatMap((match) =>
        (match[1] ?? '').split(/\s+/),
      ),
    );
    expect(fieldClasses.has('number-input')).toBe(true);
    const lettered = rules().filter(
      (rule) =>
        /(^|;|\s)font(-size)?\s*:/.test(rule.body) &&
        [...fieldClasses].some((name) => new RegExp(`\\.${name}(?![\\w-])`).test(rule.selector)),
    );
    expect(lettered.map((rule) => rule.selector)).toContain('.sheet__search');
    for (const rule of lettered) {
      const sizes = [...rule.body.matchAll(/font(?:-size)?\s*:[^;]*/g)].map((match) => match[0]);
      expect(sizes.at(-1), rule.selector).toMatch(/^font-size\s*:\s*max\(16px, 1em\)/);
    }
  });

  it('stops a scroll at the edge of the score instead of handing it on', () => {
    // Past the top of a long piece the drag used to chain out to the page,
    // where a tablet reads the overscroll as a gesture of its own.
    const scroll = rules().find((rule) => rule.selector === '.score__scroll');

    expect(scroll?.body).toMatch(/overscroll-behavior\s*:\s*contain/);
    expect(rules().find((rule) => rule.selector === 'body')?.body).toMatch(
      /overscroll-behavior\s*:\s*none/,
    );
  });

  it('stretches a control only inside the column meant for it', () => {
    // Unscoped, `select { width: 100% }` caught the MIDI picker in the header
    // too. It then asked for the whole row and pushed the connection controls
    // onto a second line under the title, for no reason a reader could see.
    const stretched = rules().filter((rule) => /^\s*width\s*:\s*100%/m.test(rule.body));
    const bare = stretched.filter((rule) =>
      rule.selector.split(',').some((part) => /^(select|input)/.test(part.trim())),
    );

    expect(bare.map((rule) => rule.selector)).toEqual([]);
  });

  it('puts the question above the thing it is asking about', () => {
    // The confirm sheet is the only one raised from another. Sharing a
    // stacking level with the list it was opened from put it behind that
    // list: visible only as a page that had dimmed twice and stopped
    // responding to anything.
    const base = rules().find((rule) => rule.selector === '.sheet')?.body ?? '';
    const over = rules().find((rule) => rule.selector === '.sheet--over')?.body ?? '';
    const level = (body: string): number =>
      Number(/z-index\s*:\s*(\d+)/.exec(body)?.[1] ?? '0');

    expect(level(over)).toBeGreaterThan(level(base));
    expect(HTML).toMatch(/id="sheet-confirm"[^>]*class="[^"]*sheet--over/);
  });

  it('raises each sheet above the one it was opened from', () => {
    // Readings opens a reading, which opens the picture of what was played,
    // and each stands over the last rather than shutting it. The view writes
    // the depth on the sheet; these are the steps it is raised by.
    const level = (selector: string): number => {
      const body = rules().find((rule) => rule.selector === selector)?.body ?? '';
      return Number(/z-index\s*:\s*(\d+)/.exec(body)?.[1] ?? '0');
    };
    const deep = ['2', '3', '4', '5'].map((over) => level(`.sheet[data-over='${over}']`));

    expect(deep[0]).toBeGreaterThan(level('.sheet'));
    for (let at = 1; at < deep.length; at += 1) {
      expect(deep[at]).toBeGreaterThan(deep[at - 1] ?? 0);
    }
  });

  it('asks the viewport to reach under the safe areas', () => {
    // The stylesheet already offsets by `env(safe-area-inset-*)`, and without
    // `viewport-fit=cover` those resolve to zero - so the transport pill sits
    // under a tablet's home indicator and the offsets do nothing.
    const viewport = /<meta[^>]*name="viewport"[^>]*>/.exec(HTML)?.[0] ?? '';

    expect(viewport).toContain('viewport-fit=cover');
  });

  it('keeps the title and the corner clear of a phone’s notch, and a tablet’s layout as it was', () => {
    const notched = ['.score__scroll', '.score__corner', '.score__pages'].flatMap((selector) =>
      rules().filter((rule) => rule.selector === selector && /safe-area-inset/.test(rule.body)),
    );
    const phone = (rule: { at: number }): string => inWhichMedia(rule.at);

    expect(notched).toHaveLength(3);
    for (const rule of notched) {
      // Only on a screen with a side under the smallest tablet's, which is
      // 744px on an iPad mini.
      const sides = [...phone(rule).matchAll(/max-(?:width|height):\s*(\d+)px/g)].map((match) => Number(match[1]));
      expect(sides).toHaveLength(2);
      for (const side of sides) {
        expect(side).toBeLessThan(744);
      }
      // Later than every rule it narrows, or that one would win.
      const plain = rules().filter((other) => other.selector === rule.selector && phone(other) === '');
      expect(plain.length).toBeGreaterThan(0);
      for (const other of plain) {
        expect(other.body).not.toMatch(/safe-area-inset/);
        expect(rule.at).toBeGreaterThan(other.at);
      }
    }
    // Never less room than before, where the screen keeps nothing back.
    const body = (selector: string): string => notched.find((rule) => rule.selector === selector)?.body ?? '';
    expect(body('.score__scroll')).toMatch(/padding-top\s*:\s*max\(8px, env\(safe-area-inset-top, 0px\)\)/);
    expect(body('.score__scroll')).toMatch(/padding-left\s*:\s*env\(safe-area-inset-left, 0px\)/);
    expect(body('.score__scroll')).toMatch(/padding-right\s*:\s*env\(safe-area-inset-right, 0px\)/);
    expect(body('.score__corner')).toMatch(/top\s*:\s*max\(12px, env\(safe-area-inset-top, 0px\)\)/);
    expect(body('.score__corner')).toMatch(/right\s*:\s*max\(12px, env\(safe-area-inset-right, 0px\)\)/);
    expect(body('.score__pages')).toMatch(/right\s*:\s*max\(8px, env\(safe-area-inset-right, 0px\)\)/);
  });

  it('can be installed, which is the only way off the fullscreen chrome', () => {
    // Safari's floating close button and its swipe-down cannot be turned off
    // from a page - a browser has to leave a way out of fullscreen. Added to
    // a Home Screen there is no fullscreen to leave.
    expect(HTML).toMatch(/<link[^>]*rel="manifest"/);
    expect(HTML).toMatch(/name="apple-mobile-web-app-capable"[^>]*content="yes"/);
    expect(HTML).toMatch(/<link[^>]*rel="apple-touch-icon"/);
  });

  it('leaves the music the only thing on the page', () => {
    // There is one layout now. The desk it used to be hidden behind - a
    // header, a toolbar and a side panel - is gone rather than hidden, so
    // what this used to check by looking for `display: none` is checked by
    // looking for the markup at all.
    for (const gone of ['toolbar', 'panel', 'app-header', 'layout']) {
      expect(HTML).not.toContain(`class="${gone}"`);
    }
    // And the settings are not hidden anywhere: they live in a sheet, which
    // is the one way into them from where the reader is actually reading.
    expect(HTML).toContain('id="sheet-settings"');
  });

  it('gives every fullscreen control a name on hover', () => {
    // The bar is icons now, and an icon that has to be guessed at is not a
    // label. `aria-label` says it to a screen reader and nothing else; `title`
    // is what a mouse gets.
    const bar = HTML.slice(HTML.indexOf('id="focus-bar"'));
    const buttons = [...bar.matchAll(/<button[\s\S]*?>/g)].map((match) => match[0]);

    expect(buttons.length).toBeGreaterThan(10);
    for (const button of buttons) {
      const named = /aria-label="([^"]+)"/.exec(button)?.[1];
      expect({ button: named ?? button.slice(0, 40), titled: button.includes('title="') }).toEqual({
        button: named ?? button.slice(0, 40),
        titled: true,
      });
    }
  });

  it('gives every control in the bar an id of its own', () => {
    // Two buttons shared an id once, and only the first was ever wired up:
    // the other sat in the drawer looking like a control and doing nothing.
    const bar = HTML.slice(HTML.indexOf('id="focus-bar"'));
    const ids = [...bar.matchAll(/id="(focus-[a-z-]+)"/g)].map((match) => match[1]);

    expect(ids.length).toBeGreaterThan(10);
    expect([...new Set(ids)]).toHaveLength(ids.length);
  });

  it('does not name file types the reader may be unable to choose', () => {
    // iOS resolves `accept` to its own file types, and `.mxl` is not one it
    // knows - a picker that named it greyed out every score on the device.
    // Opening the file is where its kind gets decided, and it already says so
    // when the answer is no.
    const picker = /<input[^>]*id="score-file"[^>]*>/.exec(HTML)?.[0] ?? '';

    expect(picker).not.toBe('');
    expect(picker).not.toMatch(/accept=/);
  });

  it('lets a list fill the sheet it is the whole point of', () => {
    // The 190px cap belongs to the desk panel, where the list sits under
    // everything else. Left to apply in a sheet it made a scroll box five
    // rows tall in the middle of a screen with room for thirty - and no test
    // that runs in jsdom can see a height, so the rule is checked here.
    const inSheet = rules().find((rule) => rule.selector === '.sheet .takes__list');

    expect(inSheet?.body).toMatch(/max-height\s*:\s*none/);
    expect(inSheet?.body).toMatch(/overflow-y\s*:\s*auto/);
    // Shrinking rather than growing, so three scores stay three rows tall.
    expect(inSheet?.body).toMatch(/flex\s*:\s*0\s+1\s+auto/);
  });

  it('gives the sheets room on a screen that has room', () => {
    // The panel is sized for the tablet held upright; on a desk monitor the
    // same 520px is a small window in the middle of an empty screen.
    const roomy = rules().find((rule) =>
      rule.selector.startsWith('.sheet__panel:not('),
    );

    expect(roomy).toBeDefined();
    expect(roomy?.body).toMatch(/width\s*:\s*min\(7[0-9]{2}px/);
    // And the two panels that have their own sizes are left out of it: a
    // question with two buttons under it does not want to be 760px wide.
    expect(roomy?.selector).toContain('--narrow');
    expect(roomy?.selector).toContain('--wide');
  });

  it('puts nothing of its own along the foot of the score', () => {
    // The transport bar is fixed to the bottom of the window, so anything
    // inside the score pinned to its bottom edge ends up behind it. Both the
    // page-turn arrows and the day counter were put there once, and neither
    // could be found on the page.
    const inTheScore = rules().filter((rule) => /^\.score__[a-z-]+$/.test(rule.selector));

    expect(inTheScore.length).toBeGreaterThan(1);
    for (const rule of inTheScore) {
      if (/position\s*:\s*absolute/.test(rule.body)) {
        expect(rule.body, rule.selector).not.toMatch(/\bbottom\s*:/);
      }
    }
  });

  it('lets everything in a sheet scroll inside it', () => {
    // The panel has a height and hides what overflows, so a group of
    // controls taller than the panel is cut off with no way down. This was
    // the wide panel's rule alone until the metronome sheet outgrew itself.
    const inSheets = rules().find((rule) => rule.selector === '.sheet__panel .controls');

    expect(inSheets?.body).toMatch(/overflow-y\s*:\s*auto/);
    // Without this a grid item refuses to shrink and scrolls nothing.
    expect(inSheets?.body).toMatch(/min-height\s*:\s*0/);
  });

  it('covers every element the markup starts hidden', () => {
    // A list, so that adding a hidden element to the page cannot silently
    // rely on a guard that only some components have.
    const hiddenIds = [...HTML.matchAll(/id="([a-z-]+)"[^>]*\shidden/g)].map(
      (match) => match[1],
    );

    expect(hiddenIds.length).toBeGreaterThan(5);
    // One rule, matching by attribute, so the count does not matter.
    expect(rules().some((rule) => rule.selector === '[hidden]')).toBe(true);
  });
});

describe('nothing on this page pulls', () => {
  it('says so on the root, which is where the document scroller lives', () => {
    // On the body alone WebKit ignored it, and an exhausted scroller inside the
    // page still handed its gesture on: the whole page stretched and sprang
    // back, which on a tablet is the gesture that means "leave".
    const root = rules().find((rule) => rule.selector === 'html');

    expect(root?.body).toContain('overscroll-behavior: none');
  });

  it('keeps a finger on the drawing from moving the page', () => {
    // Every finger on it is the drawing's: one scrolls it and two zoom it, and
    // neither is handed on to the page.
    const roll = rules().find((rule) => rule.selector === '.roll');

    expect(roll?.body).toContain('touch-action: none');
  });
});

/**
 * An ink the MIDI viewer is painted in, as the stylesheet declares it: on
 * `.roll`, or on the stage it stands in and inherits from, where the strip of
 * pitches beside it shares it.
 */
function ink(name: string): string {
  for (const selector of ['.roll', '.roll-stage']) {
    const body = rules().find((rule) => rule.selector === selector)?.body ?? '';
    const found = new RegExp(`--roll-ink-${name}\\s*:\\s*([^;]+);`).exec(body)?.[1]?.trim();
    if (found !== undefined) {
      return found;
    }
  }
  return '';
}

describe('the inks the MIDI viewer is painted in', () => {
  it('declares every one the painter reads', () => {
    // One the painter asks for and the stylesheet does not have reads back as
    // nothing, and a canvas given nothing paints in black - on a dark ground,
    // a mark that is there and cannot be seen.
    for (const name of Object.values(INKS)) {
      expect(ink(name), name).not.toBe('');
    }
  });

  it('marks the strip of pitches in the inks the notes are drawn in, declared where both see them', () => {
    // The strip stands beside the drawing, not in it, so an ink declared on the
    // drawing alone never reached it, and a hand's notes were marked grey.
    const stage = rules().find((rule) => rule.selector === '.roll-stage')?.body ?? '';
    for (const name of ['right', 'left', 'chosen']) {
      expect(stage, name).toMatch(new RegExp(`--roll-ink-${name}\\s*:`));
      expect(rules().find((rule) => rule.selector === `.roll-pitch-map__mark--${name}`)?.body, name).toMatch(
        new RegExp(`background\\s*:\\s*var\\(--roll-ink-${name}\\)`),
      );
    }
    expect(HTML).toMatch(/<div class="roll-stage">[\s\S]*id="roll-body"[\s\S]*id="roll-pitch-map"/);
  });

  it('paints the waits and the rows through, so what is behind them shows', () => {
    // The whole point of laying the band under the rows: those rows are a dark
    // wash with the ground showing through, so the band comes out darker where
    // the black keys are. An opaque band would hide them and the effect with
    // them, and no test that reads the markup could tell.
    expect(ink('wait')).toContain('transparent');
    expect(ink('row')).toContain('transparent');
  });
});

describe('the zoom and the place of the MIDI viewer', () => {
  it('are set where they place something, and handed down to nothing else', () => {
    // Handed down, every step of a pinch was a new style for every key down
    // the drawing's side, which was most of what a zoom cost - and a scroll
    // sets the place on every frame.
    for (const name of ['--roll-second', '--roll-x', '--roll-y']) {
      const registered = rules().find((rule) => rule.selector === `@property ${name}`)?.body ?? '';
      expect(registered, name).toMatch(/inherits:\s*false/);
    }
  });
});

describe('the canvases the run is painted on', () => {
  it('fill their lanes, which stand still while the view moves', () => {
    const paint = rules().find((rule) => rule.selector === '.roll__paint')?.body ?? '';

    expect(paint).toMatch(/position:\s*absolute/);
    expect(paint).toMatch(/inset:\s*0/);
  });

  it('move the keys and the head by the place the view stands at', () => {
    const body = (selector: string): string =>
      rules().find((rule) => rule.selector === selector)?.body ?? '';

    expect(body('.roll__keys-strip')).toMatch(/translateY\(calc\(-1 \* var\(--roll-y\)\)\)/);
    expect(body('.roll__head')).toContain('- var(--roll-x)');
    expect(body('.roll__head-mark')).toContain('- var(--roll-x)');
  });

  it('are not blurred through by the sheet they stand in', () => {
    // A blur behind a sheet is worked out again over the whole screen on every
    // frame anything above it changes, which in the viewer is every frame of a
    // scroll. On his PC a quarter of those frames were dropped for it. His,
    // with it taken off: "тепер все просто літає".
    const blurring = rules().filter(
      (rule) =>
        /(^|[\s,>+~])\.sheet(?![\w-])/.test(rule.selector) &&
        /backdrop-filter\s*:\s*(?!none)/.test(rule.body),
    );

    expect(blurring.map((rule) => rule.selector)).toEqual([]);
  });
});

describe('the zoom the reader can reach', () => {
  it('lets its slider step as finely as a pinch answers', () => {
    // Two controls for one question, so they have to be able to land on the same
    // values. The slider used to step in twenties and the pinch was snapped to
    // match, which made the gesture jump in twenty-ninths of its whole range
    // under a moving hand.
    const zoom = /<input id="roll-zoom"[^>]*>/.exec(HTML)?.[0] ?? '';

    expect(zoom).toContain('step="1"');
  });
});

describe('the notes the music asked for', () => {
  it('keeps a rim on the capsule, whatever it is filled with', () => {
    // The fill is what makes it a capsule the press sits inside rather than two
    // edges to measure between, so it is heavy. The border has to stay heavier:
    // a capsule the same weight as its own rim has no rim, and where the press
    // fills it edge to edge there is then nothing to say where one ends and the
    // other begins - which is the one thing it is there to show.
    const percent = (said: string): number => Number(/--text-muted\) (\d+)%/.exec(said)?.[1] ?? '0');

    expect(percent(ink('ghost'))).toBeGreaterThan(0);
    expect(percent(ink('ghost-edge'))).toBeGreaterThan(percent(ink('ghost')));
  });
});

describe('how fine the grid reads', () => {
  it('draws what falls between the beats more faintly than a beat', () => {
    // It is the thing being measured *against* rather than the thing being
    // counted, and a grid of equals is a wash in which no beat can be found.
    // That it is dashed as well is the painter's to say: see its tests.
    const percent = (said: string): number => Number(/var\(--border\) (\d+)%/.exec(said)?.[1] ?? '0');

    expect(percent(ink('division'))).toBeGreaterThan(0);
    expect(percent(ink('division'))).toBeLessThan(percent(ink('line')));
    // Where an octave begins, across the rows: fainter than a beat, so a bar is read first.
    expect(percent(ink('octave'))).toBeGreaterThan(percent(ink('division')));
    expect(percent(ink('octave'))).toBeLessThan(percent(ink('line')));
  });
});

describe('who gets the pinch', () => {
  it('hands every finger to the drawing, which is what gives it the pinch', () => {
    // Left to the browser a pinch magnifies the whole document, which on a
    // tablet leaves the reader zoomed into a corner of an application with no
    // way back that they asked for.
    const roll = rules().find((rule) => rule.selector === '.roll');

    expect(roll?.body).toContain('touch-action: none');
  });
});

describe('the rows of the drawing and the pitch map beside them', () => {
  const body = (selector: string): string =>
    rules().find((rule) => rule.selector === selector)?.body ?? '';
  const declared = (of: string, name: string): string | undefined =>
    new RegExp(`(?:^|[\\s;])${name}\\s*:\\s*([^;]+);`).exec(of)?.[1]?.replace(/\s+/g, ' ').trim();

  it('never draws a row shorter than the room between the ruler and the pedal', () => {
    // His: "не робити можливим щоб вікно ставало менше за вертикальний
    // minimap". A pinch asks; the room shared among the rows is the floor.
    const row = declared(body('.roll'), '--roll-row') ?? '';

    expect(row).toMatch(/^max\(\s*var\(--roll-row-asked\)/);
    expect(row).toContain('100cqh - var(--roll-ruler) - var(--roll-pedal)');
    expect(row).toContain('/ var(--roll-rows');
    // Measured against the box the drawing fills, which only a container can
    // lend a length to.
    expect(declared(body('.roll-body'), 'container-type')).toBe('size');
  });

  it('stands the pitch map between the ruler and the pedal, where the rows are', () => {
    // His: "точне співпадіння actual позицій нот та їх висоти і позиції на
    // minimap". The map ran from the top of the ruler to the foot of the
    // pedal, so every mark sat above its row by a ruler at the top and below
    // it by a pedal lane at the bottom.
    const map = body('.roll-pitch-map');

    expect(declared(map, 'margin-top')).toBe('var(--roll-ruler)');
    expect(declared(map, 'margin-bottom')).toBe('calc(var(--roll-chords) + var(--roll-pedal))');
    // Named where both can read them: set on the drawing, the map beside it
    // would find nothing there.
    expect(declared(body('.roll-stage'), '--roll-ruler')).toBeDefined();
    expect(declared(body('.roll-stage'), '--roll-pedal')).toBeDefined();
    expect(declared(body('.roll'), '--roll-ruler')).toBeUndefined();
  });

  it('names the chord held and the chosen chord under the ruler of the drawing, side by side, out of the way of a touch', () => {
    const pills = body('.roll-chord-names');

    expect(pills).toMatch(/position\s*:\s*absolute/);
    expect(pills).toMatch(/top\s*:\s*calc\(var\(--roll-ruler\)/);
    expect(pills).toMatch(/pointer-events\s*:\s*none/);
    expect(pills).toMatch(/display\s*:\s*flex/);
  });

  it('lays the loops of the drums over the grid, touched only at the tab on each end, scrolled and zoomed as the head is', () => {
    expect(declared(body('.roll__loops'), 'pointer-events')).toBe('none');
    expect(declared(body('.roll__loop-end'), 'pointer-events')).toBe('auto');
    expect(declared(body('.roll__loop'), '--roll-x')).toBe('inherit');
    expect(declared(body('.roll__loop'), '--roll-second')).toBe('inherit');
    expect(declared(body('.roll__loop'), 'transform')).toBe('translateX(calc(var(--roll-second) * var(--roll-at, 0) - var(--roll-x)))');
    // The repeats veiled from where the first lap ends.
    // A share of the frame, which the frame's own width carries through a zoom; the border's 2px each side counted in.
    expect(declared(body('.roll__loop::after'), 'left')).toBe('calc(var(--roll-lap-share, 1) * (100% + 4px))');
    expect(declared(body('.roll__loop'), 'border')).toBe('2px solid var(--accent)');
  });

  it('widens the strip for the names of the drums while they are written, and gives the pedal no room then', () => {
    expect(Number.parseFloat(declared(body(".roll-stage[data-drums='true']"), '--roll-keys') ?? '0')).toBeGreaterThan(
      Number.parseFloat(declared(body('.roll-stage'), '--roll-keys') ?? '0'),
    );
    // Over the taller lane a sketch being edited has: more specific than it.
    expect(declared(body(".roll-stage[data-editing='true']"), '--roll-pedal')).not.toBe('0px');
    expect(declared(body(".roll-stage[data-editing='true'][data-drums='true']"), '--roll-pedal')).toBe('0px');
    expect(declared(body(".roll-stage[data-drums='true'] .roll__pedal"), 'border-top')).toBe('0');
    // The switch silencing them shows one picture at a time.
    const pictures = rules().find((each) => each.selector.includes(".roll-drums-heard[aria-pressed='false'] .roll-drums-heard__on"));
    expect(pictures?.selector).toContain(".roll-drums-heard[aria-pressed='true'] .roll-drums-heard__off");
    expect(declared(pictures?.body ?? '', 'display')).toBe('none');
  });

  it('gives the lane of chords room only while the chords are open, between the notes and the pedal', () => {
    expect(declared(body('.roll-stage'), '--roll-chords')).toBe('0px');
    expect(Number.parseFloat(declared(body(".roll-stage[data-chords='true']"), '--roll-chords') ?? '0')).toBeGreaterThanOrEqual(28);
    // A row of the drawing's grid of its own, the pedal's under it.
    expect(declared(body('.roll'), 'grid-template-rows')).toBe(
      'var(--roll-ruler) minmax(0, 1fr) var(--roll-chords) var(--roll-pedal)',
    );
    expect(declared(body('.roll__chords'), 'grid-row')).toBe('3');
    expect(declared(body('.roll__pedal'), 'grid-row')).toBe('4');
    expect(declared(body('.roll__chords'), 'overflow')).toBe('hidden');
    // And the rows share what is left once it has its room.
    expect(declared(body('.roll'), '--roll-row')).toContain('- var(--roll-chords)');
    // Edged only where it has a height, or a pixel of edge would stand there.
    expect(declared(body('.roll__chords'), 'border-top')).toBeUndefined();
    expect(declared(body(".roll-stage[data-chords='true'] .roll__chords"), 'border-top')).toBe('1px solid var(--border)');
    // Painted in the page's own colours: no verdict's.
    for (const ink of ['chord', 'chord-edge', 'chord-name']) {
      expect(declared(body('.roll'), `--roll-ink-${ink}`), ink).not.toMatch(/correct|wrong|pending|good|miss/);
    }
  });

  it('makes the pedal lane taller while a sketch is edited, for a finger to draw on', () => {
    const plain = Number.parseFloat(declared(body('.roll-stage'), '--roll-pedal') ?? '0');
    const editing = Number.parseFloat(declared(body(".roll-stage[data-editing='true']"), '--roll-pedal') ?? '0');

    expect(plain).toBe(16);
    expect(editing).toBeGreaterThanOrEqual(28);
  });
});

describe('the mark a frame wears', () => {
  // Every frame the one button walks through; the view writes these names on
  // the button and on each mark it clones from it.
  const FRAMES = ['wait', 'bar', 'note', 'flow', 'listen'];
  /** The rules that name `selector`, alone or in a group. */
  const naming = (selector: string): { body: string }[] =>
    rules().filter((rule) =>
      rule.selector
        .split(',')
        .map((part) => part.trim())
        .includes(selector),
    );
  const ground = (selector: string): string | undefined =>
    naming(selector)
      .map((rule) => /--mode-ground\s*:\s*([^;]+);/.exec(rule.body)?.[1]?.trim())
      .find((value) => value !== undefined);

  it.each(FRAMES)('gives the %s mark the colour of the button it was cloned from', (frame) => {
    // Wait's had none, so it wore the grey of no colour at all - in the
    // corner of the score, and on every reading played in it.
    const own = ground(`.frame__choice[data-frame='${frame}']`);

    expect(own).toBeDefined();
    expect(ground(`.score__mode--${frame}`)).toBe(own);
  });

  it.each(FRAMES)('draws the %s mark solid, as the button draws it', (frame) => {
    // A square's icon is a line and a frame's is a shape; drawn with the
    // squares' line, a shape is an outline of itself.
    const solid = naming(`.score__mode--${frame} svg`).some((rule) =>
      /fill\s*:\s*currentColor/.test(rule.body),
    );

    expect(solid).toBe(true);
  });
});

describe('what is drawn with the music under Verovio', () => {
  function bodyOf(selector: string): string {
    return rules()
      .filter((rule) => rule.selector.split(',').map((each) => each.trim()).includes(selector))
      .map((rule) => rule.body)
      .join(';');
  }

  it('lays our drawings over the page and under it, at its corner', () => {
    for (const ours of ['.score__over', '.score__under']) {
      expect(bodyOf(ours)).toMatch(/position:\s*absolute/);
      expect(bodyOf(ours)).toMatch(/left:\s*0/);
      expect(bodyOf(ours)).toMatch(/top:\s*0/);
    }
  });

  it('stands the one under the page behind the music, and still on the page', () => {
    // Behind, and no further: the page is a layer of its own, or the ruler
    // would fall behind the white of the frame and not be seen at all.
    expect(bodyOf('.score__under')).toMatch(/z-index:\s*-1/);
    expect(bodyOf('.score__page')).toMatch(/isolation:\s*isolate/);
  });
});

describe('the marker', () => {
  const body = (selector: string): string =>
    rules()
      .filter((rule) => rule.selector.split(',').map((each) => each.trim()).includes(selector))
      .map((rule) => rule.body)
      .join(';');

  it('is square, and fades away at either side, as OSMD’s did', () => {
    const marker = body('.score__cursor');
    expect(marker).not.toMatch(/border-radius/);
    expect(marker).toMatch(
      /background:\s*linear-gradient\(\s*to right,\s*transparent,\s*var\(--marker-wash\) 20%,\s*var\(--marker-wash\) 80%,\s*transparent\s*\)/,
    );
  });

  it('washes the reader’s blue, and the other hand’s fainter and grey', () => {
    expect(body('.score__cursor')).toMatch(/--marker-wash:\s*rgb\(59 130 246 \/ 45%\)/);
    expect(body('.score__cursor--other')).toMatch(/--marker-wash:\s*rgb\(148 163 184 \/ 28%\)/);
  });
});

describe('the four numbers of a reading', () => {
  const body = (selector: string): string =>
    rules()
      .filter((rule) => rule.selector.split(',').map((each) => each.trim()).includes(selector))
      .map((rule) => rule.body)
      .join(';');

  it('puts each behind a dot in the colour it is drawn on the page', () => {
    expect(body(".readings__count[data-kind='perfect']")).toContain('var(--correct)');
    expect(body(".readings__count[data-kind='good']")).toContain('var(--good)');
    expect(body(".readings__count[data-kind='wrong']")).toContain('var(--wrong)');
    // Missed as a ring of the red of a fault, as the page draws it broken:
    // nothing was pressed, and a filled red dot is a wrong key.
    expect(body(".readings__count[data-kind='missed']")).toMatch(/--count-dot\s*:\s*transparent/);
    expect(body(".readings__count[data-kind='missed']::before")).toMatch(/box-shadow\s*:\s*inset 0 0 0 [\d.]+px var\(--wrong\)/);
    expect(body('.readings__count::before')).toMatch(/background:\s*var\(--count-dot\)/);
  });

  it('draws a beat nobody tapped in the red of a fault, broken, never solid like a press', () => {
    const missed = body('.played--missed');
    expect(missed).toMatch(/stroke\s*:\s*var\(--mark-wrong\)/);
    expect(missed).toMatch(/stroke-dasharray\s*:\s*\d/);
    expect(body('.played--wrong')).not.toMatch(/stroke-dasharray/);
  });
});

describe('the strip of where the notes landed', () => {
  const body = (selector: string): string =>
    rules()
      .filter((rule) => rule.selector.split(',').map((each) => each.trim()).includes(selector))
      .map((rule) => rule.body)
      .join(';');

  it('marks each note in the colour it is drawn in on the page', () => {
    expect(body(".hit-bar__tick[data-tier='perfect']")).toContain('var(--correct)');
    expect(body(".hit-bar__tick[data-tier='good']")).toContain('var(--good)');
    // The page's own verdict colours, which are its paper's; the strip is
    // drawn in the dialogs' - the same verdicts, in the other part's theme.
    expect(body('.played--correct')).toContain('var(--mark-perfect)');
    expect(body('.played--loose')).toContain('var(--mark-good)');
  });

  it('colours a note played from past the edge by its verdict, not as a miss', () => {
    // A note a step late is Good and played: at the edge, and in Good's colour.
    const all = rules();
    const edge = all.findIndex((rule) => rule.selector === ".hit-bar__tick[data-beyond='true']");
    const good = all.findIndex((rule) => rule.selector === ".hit-bar__tick[data-tier='good']");
    expect(edge).toBeGreaterThanOrEqual(0);
    expect(good).toBeGreaterThan(edge);
  });

  it('lays the Perfect window behind the marks, across the whole strip', () => {
    expect(body('.hit-bar__perfect')).toMatch(/position:\s*absolute/);
    expect(body('.hit-bar__perfect')).toMatch(/top:\s*0/);
    expect(body('.hit-bar__perfect')).toMatch(/bottom:\s*0/);
  });
});

describe('the marker a reader keeps missing at', () => {
  it('reddens Verovio’s marker as it did OSMD’s, and never the other hand’s', () => {
    for (const level of ['1', '2', '3', '4']) {
      const reddened = rules().find((rule) =>
        rule.selector
          .split(',')
          .map((part) => part.trim())
          .includes(`.score__surface[data-trouble='${level}'] .score__cursor:not(.score__cursor--other)`),
      );
      expect(reddened?.body).toMatch(/filter\s*:\s*hue-rotate/);
    }
    expect(CSS).not.toMatch(/data-trouble[^{]*score__cursor--other(?!\))/);
  });
});

describe('the head on the ruler', () => {
  const body = (selector: string): string =>
    rules().find((rule) => rule.selector === selector)?.body ?? '';
  /** The `left` itself, and not the `margin-left` that centres the cap. */
  const left = (of: string): string | undefined =>
    /(?:^|[\s;])left\s*:\s*([^;]+);/.exec(of)?.[1]?.trim();
  const moved = (of: string): string | undefined =>
    /(?:^|[\s;])transform\s*:\s*([^;]+);/.exec(of)?.[1]?.trim();

  it('stands where the head does', () => {
    // Two things placed by one number cannot drift apart, however the view is
    // scrolled or zoomed; placed by two, they would need keeping in step.
    expect(moved(body('.roll__head'))).toContain('--roll-at');
    expect(moved(body('.roll__head-mark'))).toBe(moved(body('.roll__head')));
  });

  it('is moved rather than placed, on a layer of its own', () => {
    // `left` lays the grid out again on every frame of a playback; a move on
    // a layer of its own does not touch it.
    for (const mark of ['.roll__head', '.roll__head-mark']) {
      expect(left(body(mark)), mark).toBe('0');
      expect(body(mark), mark).toMatch(/will-change\s*:\s*transform/);
    }
  });

  it('is as pale as the head at rest, and as strong while it sounds', () => {
    const colour = (of: string): string | undefined => /background\s*:\s*([^;]+);/.exec(of)?.[1];

    expect(colour(body('.roll__head-mark'))).toBe(colour(body('.roll__head')));
    expect(colour(body('.roll--sounding .roll__head-mark'))).toBe(
      colour(body('.roll--sounding .roll__head')),
    );
  });
});

describe('a list of readings', () => {
  it('keeps each row its own height while the list itself gives way', () => {
    // The list is a column that shrinks to fit the sheet, and a row is one of
    // its items: left to itself a two-line row is squeezed instead of the
    // list scrolling, and the shelf arrives flattened. His: "readings список
    // скукожений по висоті".
    const row = rules().find((rule) => rule.selector === '.takes__list li.readings__row');

    expect(row?.body).toMatch(/flex:\s*none/);
    expect(row?.body).toMatch(/min-height:\s*min-content/);
  });

  it('lights the whole row under a finger, since the whole row is the button', () => {
    // The brightness the other lists put on their small buttons does nothing
    // to a transparent one, so the row answered a touch with nothing at all.
    const lit = rules().find(
      (rule) =>
        rule.selector ===
        '.takes__list button.readings__open:hover, .takes__list button.readings__open:focus-visible',
    );
    const pressed = rules().find(
      (rule) => rule.selector === '.takes__list button.readings__open:active',
    );

    expect(lit?.body).toContain('background:');
    // A tablet has no hover at all: the press is the whole of the answer.
    expect(pressed?.body).toContain('background:');
  });
});

describe('the letter a run is graded with', () => {
  it('has a colour of its own, in both themes', () => {
    // His: "літери A/B/C мали свій особистий колір".
    const light = rules().find((rule) => rule.selector === ':root');
    const dark = rules().find((rule) => rule.selector === ":root:not([data-theme]), :root[data-theme='system']");

    for (const letter of ['a', 'b', 'c', 'd', 'f']) {
      expect(light?.body).toContain(`--grade-${letter}:`);
      expect(dark?.body).toContain(`--grade-${letter}:`);
    }
  });

  it('wears it on the report and on a reading alike', () => {
    const worn = rules().filter((rule) => rule.selector.includes("[data-grade='C']"));

    expect(worn).toHaveLength(1);
    expect(worn[0]?.selector).toContain('.result__grade');
    expect(worn[0]?.selector).toContain('.pill--grade');
    expect(worn[0]?.body).toContain('var(--grade-c)');
  });
});

describe('a bar of what a whole is made of', () => {
  const body = (selector: string): string =>
    rules().find((rule) => rule.selector === selector)?.body ?? '';

  it('gives each part exactly its share of the bar, the smallest no wider', () => {
    // A sliver kept for every part drew a few kilobytes as wide as some
    // megabytes. Neither grown nor shrunk from the width it is given, and
    // with no gap, which would widen a part the bar cannot show.
    expect(body('.share-bar')).toMatch(/display\s*:\s*flex/);
    expect(body('.share-bar')).not.toMatch(/gap/);
    expect(body('.share-bar__part')).toMatch(/flex\s*:\s*none/);
    expect(body('.share-bar__part')).not.toMatch(/min-width/);
  });

  it('keeps the bar and its legend together when the group beside it grows', () => {
    // Stretched to the height of the drive's list of scores next door, the
    // grid shared the room out among its rows and pulled them apart.
    const storage = rules().filter((rule) => rule.selector === '.storage');
    expect(storage).toHaveLength(1);
    expect(storage[0]?.body).toMatch(/display\s*:\s*grid/);
    expect(storage[0]?.body).toMatch(/align-content\s*:\s*start/);
  });

  it('paints every part kept in a colour of its own', () => {
    const kinds = ['scores', 'readings', 'takes', 'sketches', 'sound', 'app', 'settings'];
    const inks = kinds.map((kind) => body(`[data-kind='${kind}']`).match(/--storage-ink\s*:\s*([^;]+);/)?.[1]);

    expect(inks.every((ink) => ink !== undefined)).toBe(true);
    expect(new Set(inks).size).toBe(kinds.length);
  });

  it('paints the room left grey, apart from anything kept', () => {
    expect(body("[data-kind='free']")).toMatch(/--storage-ink\s*:[^;]*var\(--text-muted\)/);
    expect(body("[data-kind='free']")).not.toBe(body("[data-kind='other']"));
  });
});

/**
 * The media query a rule stands inside, or nothing where it stands at the top
 * level - which the braces before it say, not the nearest @media.
 */
function inWhichMedia(at: number): string {
  const before = CSS.slice(0, at);
  const open = (before.match(/\{/g) ?? []).length - (before.match(/\}/g) ?? []).length;
  const opened = CSS.lastIndexOf('@media', at);
  return open === 0 || opened === -1 ? '' : CSS.slice(opened, CSS.indexOf('{', opened)).trim();
}

describe('searching the settings', () => {
  it('is a field like the others, and keeps the size iOS does not zoom on', () => {
    const field = rules().filter((rule) => rule.selector === '.settings-search input');
    const wide = field.find((rule) => inWhichMedia(rule.at) === '');

    expect(wide?.body).toMatch(/background\s*:\s*var\(--surface-strong\)/);
    expect(wide?.body).toMatch(/border\s*:\s*1px solid var\(--border\)/);
    expect(wide?.body).toMatch(/color\s*:\s*var\(--text\)/);
    // The shorthand would put the size back to the page's fifteen pixels.
    for (const rule of field) {
      expect(rule.body).not.toMatch(/(^|[\s;])font\s*:/);
      expect(rule.body).not.toMatch(/font-size/);
    }
  });

  it('is a row of its own under the title on a phone, leaving the title its room', () => {
    const phone = '@media (max-width: 620px)';
    const head = rules().find((rule) => rule.selector === '.sheet__head' && inWhichMedia(rule.at) === phone);
    const search = rules().find((rule) => rule.selector === '.settings-search' && inWhichMedia(rule.at) === phone);
    const field = rules().find(
      (rule) => rule.selector === '.settings-search input' && inWhichMedia(rule.at) === phone,
    );

    expect(head?.body).toMatch(/flex-wrap\s*:\s*wrap/);
    // After the title and the close button, and the whole width.
    expect(search?.body).toMatch(/order\s*:\s*1/);
    expect(search?.body).toMatch(/flex\s*:\s*1 0 100%/);
    expect(field?.body).toMatch(/width\s*:\s*auto/);
    expect(field?.body).toMatch(/flex\s*:\s*1 1 auto/);
    // The same width the rail turns into a row at.
    expect(rules().some((rule) => rule.selector === '.settings-sections' && inWhichMedia(rule.at) === phone)).toBe(
      true,
    );
  });

  it('shows in the metronome sheet in free play only the switch, the bar, the volume and what a tap does, and the bar nowhere else', () => {
    const rule = rules().find((each) => each.selector.includes('[data-in-free-play]'));
    expect(rule?.selector.split(',').map((each) => each.trim())).toEqual([
      "body[data-free-play='true'] #sheet-metronome .controls > :not([data-in-free-play])",
      "body:not([data-free-play='true']) #free-beats",
    ]);
    expect(rule?.body).toMatch(/display\s*:\s*none/);
    const sheet = /<div id="sheet-metronome"[\s\S]*?<details class="sheet__more" data-in-free-play>/.exec(HTML)?.[0] ?? '';
    const kept = [...sheet.matchAll(/<div ([^>]*)data-in-free-play>\s*<([a-z]+ [a-z]+="[^"]*")/g)].map(
      (match) => `${match[1] ?? ''}${match[2] ?? ''}`,
    );
    expect(kept).toEqual([
      'class="control-group" button id="metronome-on"',
      'id="free-beats" class="control-group free-beats" div class="free-beats__count"',
      'class="control-group" label for="metronome-volume"',
    ]);
  });

  it('leaves the beat just heard room to grow into inside the sheet that scrolls', () => {
    // The sheet's controls scroll and cut off what passes their edge: the
    // first dot, grown, lost its left side. Worked out from the rules
    // themselves, so a larger dot or ring asks for more room.
    const body = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';
    const dot = Number(/width\s*:\s*(\d+)px/.exec(body('.free-beats__dot'))?.[1]);
    const lit = body(".free-beats__dot[data-now='true']");
    const grows = Number(/scale\(([\d.]+)\)/.exec(lit)?.[1]);
    const ring = Number(/box-shadow\s*:\s*0 0 0 (\d+)px/.exec(lit)?.[1]);
    const room = Number(/padding\s*:\s*(\d+)px/.exec(body('.free-beats__dots'))?.[1]);

    expect(room).toBeGreaterThanOrEqual((dot * (grows - 1)) / 2 + ring);
  });

  it('puts the readings filters in a row of their own under the title on a phone', () => {
    // Three beside the title left it a few letters wide and pushed the close
    // button onto a line of its own.
    const phone = '@media (max-width: 620px)';
    const filters = rules().filter((rule) => rule.selector === '.sheet__filters');
    const narrow = filters.find((rule) => inWhichMedia(rule.at) === phone);
    const wide = filters.find((rule) => inWhichMedia(rule.at) === '');

    expect(HTML).toMatch(
      /<span class="sheet__filters">[\s\S]*id="readings-best"[\s\S]*id="readings-this-piece"[\s\S]*id="readings-through"[\s\S]*<\/span>\s*<button id="readings-close"/,
    );
    expect(wide?.body).toMatch(/display\s*:\s*flex/);
    expect(narrow?.body).toMatch(/order\s*:\s*1/);
    expect(narrow?.body).toMatch(/flex\s*:\s*1 0 100%/);
    expect(narrow?.body).toMatch(/flex-wrap\s*:\s*wrap/);
    expect(narrow?.at ?? 0).toBeGreaterThan(wide?.at ?? Infinity);
  });

  it('says which list a sheet shows in its title, the one shown in the weight of the heading', () => {
    const choice = rules().find((rule) => rule.selector === '.sheet__switch-choice');
    const chosen = rules().find((rule) => rule.selector === ".sheet__switch-choice[aria-pressed='true']");

    expect(HTML).toMatch(/<div class="sheet__title sheet__switch"[^>]*>\s*<button id="scores-show-scores"[\s\S]*?<button id="scores-show-sketches"/);
    expect(choice?.body).toMatch(/color\s*:\s*var\(--text-muted\)/);
    expect(choice?.body).toMatch(/background\s*:\s*none/);
    expect(chosen?.body).toMatch(/color\s*:\s*var\(--text\)/);
    expect(chosen?.body).toMatch(/font-weight\s*:\s*700/);
  });

  it('marks where the marker was put as the head is marked, moved with the drawing, in a fainter accent', () => {
    const place = rules().find((rule) => rule.selector === '.roll__place-mark')?.body ?? '';
    const head = rules().find((rule) => rule.selector === '.roll__head-mark')?.body ?? '';
    const moved = /transform\s*:\s*translateX\(calc\(var\(--roll-second\) \* var\(--roll-at, 0\) - var\(--roll-x\)\)\)/;

    expect(place).toMatch(moved);
    expect(head).toMatch(moved);
    expect(place).toMatch(/background\s*:\s*color-mix\(in srgb, var\(--accent\) 35%, transparent\)/);
  });

  it('marks how hard each chosen note is over the slider, the slider dimmed while none is chosen', () => {
    const body = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';

    expect(body('.roll-velocity__track')).toMatch(/position\s*:\s*relative/);
    expect(body('.roll-velocity__ticks')).toMatch(/position\s*:\s*absolute/);
    expect(body('.roll-velocity__ticks')).toMatch(/pointer-events\s*:\s*none/);
    expect(body('.roll-velocity__tick')).toMatch(/position\s*:\s*absolute/);
    expect(body(".roll-velocity[data-idle='true'] .roll-velocity__track")).toMatch(/opacity\s*:\s*0?\.\d+/);
    // The hand the chosen notes are in, pressed in the accent; all three
    // dimmed with none chosen, and silencing, Quantize and Humanize with them.
    expect(body(".roll-hands .button[aria-pressed='true']")).toMatch(/background\s*:\s*var\(--accent\)/);
    expect(body(".roll-mute[aria-pressed='true']")).toMatch(/background\s*:\s*var\(--accent\)/);
    expect(
      body(
        ".roll-hands[data-idle='true'], .roll-mute[data-idle='true'], .roll-quantize[data-idle='true'], .roll-humanize[data-idle='true'], .roll-arpeggio .button[data-idle='true']",
      ),
    ).toMatch(/opacity\s*:\s*0?\.\d+/);
    expect(body('.roll-mute, .roll-quantize, .roll-humanize')).toMatch(/flex\s*:\s*none/);
    // The ways to break a chord with them, together, at their own size.
    expect(body('.roll-arpeggio')).toMatch(/display\s*:\s*flex/);
    expect(body('.roll-arpeggio')).toMatch(/flex\s*:\s*none/);
    expect(HTML).toMatch(/id="roll-humanize"[\s\S]*?<span class="roll-arpeggio"[^>]*>\s*<button id="roll-arpeggio-up"/);
    // The key, the metre and the pace asked for from a beat, side by side,
    // and wrapping on a phone; the metre dimmed inside a bar.
    expect(body('.roll-mark__fields')).toMatch(/display\s*:\s*flex/);
    expect(body('.roll-mark__fields')).toMatch(/flex-wrap\s*:\s*wrap/);
    expect(body(".roll-mark__fields select[data-idle='true']")).toMatch(/opacity\s*:\s*0?\.\d+/);
    // The dynamic and how it is reached side by side, nothing between them;
    // the section after them, on a line of its own that its name fills.
    expect(HTML).toMatch(/<select id="roll-mark-dynamic"[^>]*><\/select>\s*<\/span>\s*<span class="roll-velocity__group">\s*<label[^>]*for="roll-mark-reached"/);
    expect(HTML).toMatch(/id="roll-mark-reached"[\s\S]*?<span class="roll-velocity__group roll-velocity__group--wide">\s*<label[^>]*for="roll-mark-section"/);
    expect(body('.roll-velocity__group--wide')).toMatch(/flex\s*:\s*1 1 14em/);
    expect(body('.roll-mark__section')).toMatch(/flex\s*:\s*1 1 auto/);
    expect(body('.roll-mark__section')).toMatch(/min-width\s*:\s*0/);
    // What a section of the exercises asks for wraps on a phone rather than running off it.
    expect(body('.solfege__asks')).toMatch(/flex-wrap\s*:\s*wrap/);
    expect(HTML).toMatch(/<button id="scores-show-sketches"[^>]*>Sketches<\/button>\s*<button id="scores-show-solfege"[^>]*>Solfege<\/button>/);
    // The sections are taller than the sheet, so they scroll inside it as the lists do.
    expect(body('.solfege')).toMatch(/overflow-y\s*:\s*auto/);
    expect(body('.solfege')).toMatch(/min-height\s*:\s*0/);
    expect(body('.solfege')).toMatch(/flex\s*:\s*0\s+1\s+auto/);
    // The intervals a round asks wrap too, and one chosen says so.
    expect(body('.solfege__chips')).toMatch(/flex-wrap\s*:\s*wrap/);
    expect(body(".solfege__chip[aria-pressed='true']")).toMatch(/border-color\s*:\s*var\(--accent\)/);
    expect(body(".solfege__asks .button[data-idle='true']")).toMatch(/opacity\s*:\s*0?\.\d+/);
    // An answer to be found by ear is off the page at once, never faded out where it could be glimpsed.
    expect(body('.note--concealed')).toMatch(/opacity\s*:\s*0\s*;/);
    expect(body('.note--concealed')).toMatch(/transition\s*:\s*none/);
    // And it outranks the dimming, written after it: one class each, so the later wins.
    expect(CSS.indexOf('\n.note--concealed {')).toBeGreaterThan(CSS.indexOf('\n.note--unplayed {'));
    // The answers of a naming exercise stand at the top of the page, the music moved down under them, and wrap.
    expect(body('.score__answers')).toMatch(/position\s*:\s*absolute/);
    expect(body('.score__answers')).toMatch(/max-height\s*:\s*var\(--answers-room\)/);
    expect(body('.score[data-asking] .score__surface')).toMatch(/padding-top\s*:\s*calc\(var\(--answers-from\) \+ var\(--answers-room\)\)/);
    // Music played back is told in a sentence, and keeps room for that and no more: less than a round of naming keeps.
    const roomOf = (selector: string): number =>
      Number(
        rules()
          .filter((rule) => rule.selector === selector)
          .map((rule) => /--answers-room\s*:\s*(\d+)px/.exec(rule.body)?.[1])
          .find((room) => room !== undefined) ?? NaN,
      );
    expect(roomOf(".score[data-asking='played-back']")).toBeLessThan(roomOf('.score'));
    // A rhythm keeps room for the button it is tapped on too, under the sentence; and the button takes no touch as a gesture.
    expect(roomOf(".score[data-asking='tapped-back']")).toBeGreaterThan(roomOf(".score[data-asking='played-back']") + 50);
    expect(body('.score__answers-tap')).toMatch(/touch-action\s*:\s*manipulation/);
    expect(body('.score__answers')).toMatch(/top\s*:\s*var\(--answers-from\)/);
    expect(body('.score__answers-row')).toMatch(/flex-wrap\s*:\s*wrap/);
    // The question, the run of right answers and the button that hears it again on one line, the two beside it never squeezed.
    expect(body('.score__answers-head')).toMatch(/display\s*:\s*flex/);
    expect(body('.score__answers-head .score__answers-asks')).toMatch(/flex\s*:\s*1/);
    // Wrapping, so a sentence beside two buttons on a phone keeps a line rather than a word.
    expect(body('.score__answers-head')).toMatch(/flex-wrap\s*:\s*wrap/);
    expect(body('.score__answers-head .score__answers-asks')).toMatch(/flex\s*:\s*1 1 10em/);
    // The marker grey while a bar is played to the reader, the other hand's grey.
    expect(body('.score[data-hearing] .score__cursor')).toMatch(/--marker-wash\s*:\s*rgb\(148 163 184 \/ 45%\)/);
    // What the middle of the page says stands over the strip, the corner and the page arrows, where a tall verdict reaches them.
    const layer = (selector: string): number => Number(/z-index\s*:\s*(\d+)/.exec(body(selector))?.[1] ?? NaN);
    expect(Math.min(...['.score__answers', '.score__corner', '.score__pages'].map((each) => layer('.score-card') - layer(each)))).toBeGreaterThan(0);
    expect(body('.score__answers-hear')).toMatch(/flex\s*:\s*none/);
    expect(body('.score__answers-streak')).toMatch(/flex\s*:\s*none/);
    expect(body('.score__answers-next')).toMatch(/flex\s*:\s*none/);
    // What was picked and not judged yet, quieter than the choices pressed above it.
    expect(body('.score__answers-given .solfege__chip:not([data-verdict])')).toMatch(/border-style\s*:\s*dashed/);
    // An answer judged in the verdict's colours, right or wrong.
    expect(body(".score__answers-row .solfege__chip[data-verdict='right']")).toMatch(/var\(--mark-perfect\)/);
    expect(body(".score__answers-row .solfege__chip[data-verdict='wrong']")).toMatch(/var\(--mark-wrong\)/);
    // Its buttons, four with a bar to put in, wrap on a phone rather than running off it.
    expect(body('.sheet__actions')).toMatch(/flex-wrap\s*:\s*wrap/);
    // On a small screen, the chords open in the editor take the room of the row under the drawing.
    const small = rules().find(
      (rule) => rule.selector === "#sheet-roll[data-chords='true'] .roll-velocity" && /max-height:\s*500px/.test(CSS.slice(Math.max(0, rule.at - 200), rule.at)),
    );
    expect(small?.body).toMatch(/display\s*:\s*none/);
    expect(body(".sheet__actions .button[data-idle='true']")).toMatch(/opacity\s*:\s*0?\.\d+/);
    // And the row wraps on a phone rather than running off it, each name with
    // what it names, the slider's group taking the room.
    expect(body('.roll-velocity')).toMatch(/flex-wrap\s*:\s*wrap/);
    expect(body('.roll-velocity__group')).toMatch(/flex\s*:\s*none/);
    expect(body('.roll-velocity__group--wide')).toMatch(/flex\s*:\s*1 1 14em/);
    expect(HTML).toMatch(
      /<span class="roll-velocity__group roll-velocity__group--wide">\s*<label[^>]*>Velocity<\/label>\s*(?:<!--[\s\S]*?-->\s*)?<button id="roll-velocity-as"[\s\S]*?<\/button>\s*<span id="roll-dynamics"[^>]*><\/span>\s*<span class="roll-velocity__track">/,
    );
  });

  it('switches between the slider and the marks in one small control, the face in use lit, the marks in the slider\'s room', () => {
    const body = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';
    // Its two faces one above the other, so the row keeps its width.
    expect(body('.roll-velocity__as')).toMatch(/flex-direction\s*:\s*column/);
    expect(body('.roll-velocity__as')).toMatch(/flex\s*:\s*none/);
    expect(body(".roll-velocity__as[aria-checked='false'] .roll-velocity__as-slider, .roll-velocity__as[aria-checked='true'] .roll-velocity__as-marks")).toMatch(
      /color\s*:\s*var\(--accent\)/,
    );
    expect(body(".roll-velocity__as[aria-checked='false'] .roll-velocity__as-marks, .roll-velocity__as[aria-checked='true'] .roll-velocity__as-slider")).toMatch(
      /opacity\s*:\s*0?\.\d+/,
    );
    // The marks give up their room first, as the slider does, and say which is struck.
    expect(body('.roll-dynamics')).toMatch(/min-width\s*:\s*0/);
    expect(body('.roll-dynamics .button')).toMatch(/min-width\s*:\s*0/);
    expect(body(".roll-dynamics .button[aria-pressed='true']")).toMatch(/background\s*:\s*var\(--accent\)/);
    expect(body(".roll-velocity[data-idle='true'] .roll-dynamics")).toMatch(/opacity\s*:\s*0?\.\d+/);
  });

  it('shows the mouse what it would take hold of on a sketch: a note or a press of the pedal, or either end of one', () => {
    // The drawing itself, which a box drawn on it takes the pointer to, and
    // not the grid inside it, whose shape would be lost for as long as it has
    // it. The keys beside it are pressed too, and take it from the drawing.
    const body = (selector: string): string => rules().find((rule) => rule.selector === selector)?.body ?? '';
    expect(body('.roll-body')).toMatch(/cursor\s*:\s*pointer/);
    expect(body('.roll__grid')).not.toMatch(/cursor/);
    expect(body('.roll__keys-strip')).not.toMatch(/cursor/);
    // The flags placed as the heads are, pressable where nothing else on the
    // ruler is, filled when chosen; their buttons under them.
    expect(body('.roll__marks')).toMatch(/pointer-events\s*:\s*none/);
    expect(body('.roll__mark')).toMatch(/transform\s*:\s*translateX\(calc\(var\(--roll-second\) \* var\(--roll-at, 0\) - var\(--roll-x\)\)\)/);
    expect(body('.roll__mark')).toMatch(/pointer-events\s*:\s*auto/);
    // Its tint a little see-through, for the ruler's ticks under it.
    expect(body('.roll__mark')).toMatch(/background\s*:\s*color-mix\(in srgb, color-mix\(in srgb, var\(--accent\) 16%, var\(--surface\)\) 72%, transparent\)/);
    expect(body(".roll__mark[aria-pressed='true']")).toMatch(/background\s*:\s*var\(--accent\)/);
    expect(body('.roll__mark-tools')).toMatch(/top\s*:\s*100%/);
    expect(body('.roll__mark-tools')).toMatch(/transform\s*:\s*translateX\(calc\(var\(--roll-second\) \* var\(--roll-at, 0\) - var\(--roll-x\)\)\)/);
    expect(body('.roll__mark-tools')).toMatch(/pointer-events\s*:\s*auto/);
    // Each of them, and the slice among them, takes the scroll and the zoom
    // from the box they are set on, which nothing hands down by itself.
    expect(body('.roll__mark, .roll__mark-tools, .roll__slice')).toMatch(/--roll-x\s*:\s*inherit/);
    expect(body('.roll__mark, .roll__mark-tools, .roll__slice')).toMatch(/--roll-second\s*:\s*inherit/);
    // The slice a band over the ruler from its moment, as wide as it lasts.
    expect(body('.roll__slice')).toMatch(/transform\s*:\s*translateX\(calc\(var\(--roll-second\) \* var\(--roll-at, 0\) - var\(--roll-x\)\)\)/);
    expect(body('.roll__slice')).toMatch(/width\s*:\s*calc\(var\(--roll-second\) \* var\(--roll-span, 0\)\)/);
    expect(body('.roll__slice')).toMatch(/position\s*:\s*absolute/);
    expect(body('.roll__slice')).toMatch(/top\s*:\s*0/);
    expect(body('.roll__slice')).toMatch(/bottom\s*:\s*0/);
    // The key of a chosen note outlined in the chosen note's ink.
    expect(body(".roll__key[data-chosen='true']")).toMatch(/box-shadow\s*:\s*inset 0 0 0 2px var\(--roll-ink-chosen\)/);
    // A key of the scale marked down its edge by an image, which neither the
    // chosen outline nor a black key's ground takes the place of.
    expect(body(".roll__key[data-in-scale='true']")).toMatch(/background-image\s*:\s*linear-gradient\(to right,[^;]*0 3px, transparent 3px\)/);
    expect(body(".roll__key[data-in-scale='true']")).not.toMatch(/box-shadow|background\s*:/);
    expect(rules().find((rule) => rule.selector === ".roll-body[data-grip='note']")?.body).toMatch(/cursor\s*:\s*grab/);
    expect(rules().find((rule) => rule.selector === ".roll-body[data-grip='start'], .roll-body[data-grip='end']")?.body).toMatch(
      /cursor\s*:\s*ew-resize/,
    );
  });

  it('gives the scores their means of finding and adding a row under the title at every width', () => {
    const rows = rules().find((rule) => rule.selector === '.sheet__row');
    const head = rules().find((rule) => rule.selector === '.sheet__head--two-rows');

    expect(HTML).toMatch(
      /<div class="sheet__head sheet__head--two-rows">[\s\S]*?<div id="scores-tools" class="sheet__row">[\s\S]*?id="scores-search"[\s\S]*?id="scores-clear"[^>]*>[^<]*<\/button>\s*<\/div>\s*<button id="scores-close"/,
    );
    expect(inWhichMedia(rows?.at ?? 0)).toBe('');
    expect(rows?.body).toMatch(/flex\s*:\s*1 0 100%/);
    expect(rows?.body).toMatch(/order\s*:\s*1/);
    expect(head?.body).toMatch(/flex-wrap\s*:\s*wrap/);
  });

  it("puts a drawing's buttons in a row of their own under the title short of a wide screen", () => {
    // Six beside the title on a phone, and a sketch's fourteen on a tablet
    // held upright, left it a few letters wide and pushed the close button
    // onto a line of its own; the close button stays by the title.
    const phone = '@media (max-width: 960px)';
    const tools = rules().filter((rule) => rule.selector === '.sheet__tools');
    const narrow = tools.find((rule) => inWhichMedia(rule.at) === phone);
    const wide = tools.find((rule) => inWhichMedia(rule.at) === '');

    expect(HTML).toMatch(
      /<div class="sheet__tools">[\s\S]*id="roll-play"[\s\S]*id="roll-delete"[\s\S]*id="roll-undo"[\s\S]*id="roll-redo"[\s\S]*id="roll-options"[\s\S]*<\/div>\s*<button id="roll-close"/,
    );
    expect(wide?.body).toMatch(/display\s*:\s*flex/);
    expect(narrow?.body).toMatch(/order\s*:\s*1/);
    expect(narrow?.body).toMatch(/flex\s*:\s*1 0 100%/);
    // A row of its own only if the head lets it go under the title there.
    const head = rules().find((rule) => rule.selector === '.sheet__head' && inWhichMedia(rule.at) === phone);
    expect(head?.body).toMatch(/flex-wrap\s*:\s*wrap/);
    // Eight of them in the row at 390 pixels with the selection tool and the
    // redo: thirty-six each, gaps of four; and on a narrower phone the last
    // goes to a line of its own rather than off the sheet.
    expect(narrow?.body).toMatch(/gap\s*:\s*4px/);
    expect(narrow?.body).toMatch(/flex-wrap\s*:\s*wrap/);
    expect(narrow?.at ?? 0).toBeGreaterThan(wide?.at ?? Infinity);
    const narrower = rules().find((rule) => rule.selector === '.sheet__tools .button');
    expect(inWhichMedia(narrower?.at ?? 0)).toBe(phone);
    expect(narrower?.body).toMatch(/padding-inline\s*:\s*8px/);
    expect(HTML).toMatch(/id="roll-edit"[\s\S]*id="roll-select"[\s\S]*id="roll-delete"/);
    // A tool in use is filled, as a hand chosen is.
    const pressed = rules().find((rule) => rule.selector === ".sheet__tools .button[aria-pressed='true']");
    expect(pressed?.body).toMatch(/background\s*:\s*var\(--accent\)/);
    // One there only while editing keeps its room, so the others stay put.
    const away = rules().find((rule) => rule.selector === ".sheet__tools [data-away='true']");
    expect(away?.body).toMatch(/visibility\s*:\s*hidden/);
    expect(away?.body).not.toMatch(/display/);
  });
});

describe('the two pills on a phone', () => {
  it('are one row that scrolls there, and no box of their own anywhere wider', () => {
    const held = rules().filter((rule) => rule.selector === '.focus-bar__opens');
    const wide = held.find((rule) => /display\s*:\s*contents/.test(rule.body));
    const narrow = held.find((rule) => /display\s*:\s*flex/.test(rule.body));

    expect(wide).toBeDefined();
    expect(inWhichMedia(wide?.at ?? 0)).not.toMatch(/max-width/);
    expect(inWhichMedia(narrow?.at ?? 0)).toBe('@media (max-width: 700px)');
    // Later than the box-less rule, or that one would win.
    expect(narrow?.at ?? 0).toBeGreaterThan(wide?.at ?? 0);
    expect(narrow?.body).toMatch(/overflow-x\s*:\s*auto/);
    expect(narrow?.body).not.toMatch(/flex-wrap\s*:\s*wrap/);
    // Whatever this row holds, it asks the bar for no width: the Keep button
    // appearing may not widen it and move Play.
    expect(narrow?.body).toMatch(/contain\s*:\s*inline-size/);
    expect(rules().find((rule) => rule.selector === '.focus-bar__opens > *')?.body).toMatch(
      /flex\s*:\s*none/,
    );
  });

  it('are given the width of the screen while they show, with the transport centred and every pill in view', () => {
    // Sized by its transport row the bar was 294px, or 182 in free play, and
    // the row cut off the eye and the takes.
    const phone = '@media (max-width: 700px)';
    const wide = rules().find(
      (rule) => rule.selector === "body:not([data-bare='true']) .focus-bar:not([data-playing='true'])",
    );
    expect(inWhichMedia(wide?.at ?? 0)).toBe(phone);
    expect(wide?.body).toMatch(/width\s*:\s*min\(calc\(100vw - 24px\),\s*420px\)/);
    // Centred, Play stays where the row's own width put it.
    const row = rules().find((rule) => rule.selector === '.focus-bar__row' && inWhichMedia(rule.at) === phone);
    expect(row?.body).toMatch(/justify-content\s*:\s*center/);
    // Seven of forty pixels fit 390 with the pencil, by a selector stronger
    // than the one giving every icon button its forty-eight.
    const pills = rules().find((rule) => rule.selector === '.focus-bar__opens .focus-bar__button--icon');
    expect(inWhichMedia(pills?.at ?? 0)).toBe(phone);
    expect(pills?.body).toMatch(/width\s*:\s*40px/);
    expect(rules().find((rule) => rule.selector === '.focus-bar__button--icon')?.body).toMatch(/width\s*:\s*48px/);
  });

  it('leave no empty row behind while a run is going or the page is bare', () => {
    const gone = rules().find(
      (rule) =>
        rule.selector ===
        ".focus-bar[data-playing='true'] .focus-bar__opens, body[data-bare='true'] .focus-bar__opens",
    );

    expect(gone?.body).toMatch(/display\s*:\s*none/);
  });
});

describe('the paper the music is printed on', () => {
  const body = (selector: string): string =>
    rules().find((rule) => rule.selector === selector)?.body ?? '';
  /** A token as the light theme sets it, and as the dark one does. */
  const token = (name: string): { light: string; dark: string } => {
    const dark = CSS.indexOf('@media (prefers-color-scheme: dark)');
    const read = (from: number): string =>
      new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(CSS.slice(from))?.[1]?.trim() ?? '';
    return { light: read(0), dark: dark === -1 ? '' : read(dark) };
  };

  it('is white with black ink by day, and dark with light ink at night', () => {
    expect(token('--paper')).toEqual({ light: '#ffffff', dark: '#1b1e24' });
    expect(token('--ink')).toEqual({ light: '#000000', dark: '#d5dae2' });
    // Each verdict a colour of its own on either paper.
    for (const verdict of ['--mark-perfect', '--mark-good', '--mark-wrong', '--mark-sounding', '--ink-muted']) {
      const { light, dark } = token(verdict);
      expect(light, verdict).toMatch(/^#[0-9a-f]{6}$/);
      expect(dark, verdict).toMatch(/^#[0-9a-f]{6}$/);
      expect(dark, verdict).not.toBe(light);
    }
  });

  it('marks Good in yellow, never a green beside Perfect, by day and at night', () => {
    // Two greens read as one: a run with two notes Good was seen as all
    // Perfect, and its grade taken for a fault.
    const hue = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number];
      const max = Math.max(r, g, b);
      const span = max - Math.min(r, g, b);
      const turn = max === r ? ((g - b) / span) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
      return Math.round(((turn * 60) + 360) % 360);
    };
    const yellow = (hex: string): boolean => hue(hex) >= 40 && hue(hex) <= 65;
    for (const [good, perfect] of [['--mark-good', '--mark-perfect'], ['--good', '--correct']] as const) {
      for (const theme of ['light', 'dark'] as const) {
        const [goodHex, perfectHex] = [token(good)[theme], token(perfect)[theme]];
        expect({ good, theme, yellow: yellow(goodHex), green: hue(perfectHex) >= 120 && hue(perfectHex) <= 160 }).toEqual({
          good,
          theme,
          yellow: true,
          green: true,
        });
      }
    }
    expect(yellow(token('--keys-good').light)).toBe(true);
    // And a sync that ended well is no verdict: green, not a Good.
    expect(body(".score__reading[data-sync-ended='synced']")).toContain('var(--correct)');
  });

  it('prints the page, its ground and its own words on that paper', () => {
    expect(body('.score')).toMatch(/background\s*:\s*var\(--paper\)/);
    expect(
      rules().some((rule) => rule.selector === '.app' && /background\s*:\s*var\(--paper\)/.test(rule.body)),
    ).toBe(true);
    expect(body('.page-preview__ground')).toMatch(/fill\s*:\s*var\(--paper\)/);
    expect(body('.page-label')).toMatch(/fill\s*:\s*var\(--ink-muted\)/);
    expect(body('.bar-position')).toMatch(/fill\s*:\s*var\(--ink\)/);
  });

  it("inks the engraver's drawing, over the black it writes on itself", () => {
    // Its strokes are the colour of the text and its fills the default black,
    // and the drawing inside each page says color="black" outright.
    expect(body('.score__surface')).toMatch(/(^|[^-])color\s*:\s*var\(--ink\)/);
    expect(body('.score__surface svg')).toMatch(/fill\s*:\s*currentcolor/);
    expect(body('.score__surface svg.definition-scale')).toMatch(/color\s*:\s*inherit/);
  });

  it('marks no verdict in a colour written for one paper only', () => {
    for (const selector of ['.played--correct', '.played--loose', '.played--wrong', '.played--sounding']) {
      expect(body(selector), selector).not.toMatch(/#[0-9a-f]{3,6}/);
    }
  });
});

describe('the theme the reader chose', () => {
  /** A rule's body with its spacing evened, so two copies compare as text. */
  const tokensOf = (selector: string): string =>
    rules()
      .find((rule) => rule.selector === selector && /--(bg|paper)\s*:/.test(rule.body))
      ?.body.replace(/\s+/g, ' ')
      .trim() ?? '';

  it('is the same dark interface whether the system asked for it or the reader did', () => {
    const bySystem = tokensOf(":root:not([data-theme]), :root[data-theme='system']");
    const byReader = tokensOf(":root[data-theme='dark'], :root[data-theme='light-dark-dialogs']");

    expect(bySystem).toContain('--surface');
    expect(bySystem).not.toContain('--paper');
    expect(byReader).toBe(bySystem);
  });

  it('is the same dark page whether the system asked for it or the reader did', () => {
    const bySystem = tokensOf(
      ":root:not([data-theme]):not([data-dark-system='light-dark-dialogs']), " +
        ":root[data-theme='system']:not([data-dark-system='light-dark-dialogs'])",
    );
    const byReader = tokensOf(":root[data-theme='dark']");

    expect(bySystem).toContain('--paper');
    expect(bySystem).not.toContain('--surface');
    expect(byReader).toBe(bySystem);
  });

  it("asks the system only where System is chosen, or nothing is yet", () => {
    // Inside the system's media query, and nowhere else.
    expect(CSS).toMatch(
      /@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme\]\),\s*:root\[data-theme='system'\] \{/,
    );
    const dark = CSS.indexOf('@media (prefers-color-scheme: dark)');
    const close = CSS.indexOf("\n}\n", dark);
    expect(CSS.slice(dark, close)).toContain(":root[data-theme='system']:not([data-dark-system='light-dark-dialogs'])");
  });

  it("gives the browser's own controls the interface's theme", () => {
    const scheme = (selector: string): string =>
      rules().find((rule) => rule.selector === selector && /color-scheme/.test(rule.body))?.body ?? '';

    expect(scheme(":root[data-theme='light']")).toMatch(/color-scheme\s*:\s*light\s*;/);
    expect(scheme(":root[data-theme='dark'], :root[data-theme='light-dark-dialogs']")).toMatch(
      /color-scheme\s*:\s*dark\s*;/,
    );
  });
});
