// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { twoBarExercise } from '../support/fixtures.js';
import { createRig, element, tapOutside, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the page as a whole', () => {
  it('names no element of the shipped markup by an id another already has', () => {
    // A button of the Solfege list took the id of its section's heading, and
    // what was looked up by it was the heading: the button pressed did nothing.
    const ids = [...document.querySelectorAll('[id]')].map((each) => each.id);
    expect(ids.filter((id, at) => ids.indexOf(id) !== at)).toEqual([]);
  });

  it('finds every element it needs in the shipped markup', () => {
    expect(() => createRig()).not.toThrow();
  });

  it('loads and renders an exercise on start-up', async () => {
    const { view, renderer } = createRig();
    await view.initialize();

    expect(renderer.loadCount).toBe(1);
    // Which piece it is is printed in the corner of the page itself now,
    // beside the page number - see tests/infrastructure/page-label.
    expect(renderer.loadedXml).toContain('<work-title>');
  });

  it('tells the page which bars the reader has seen before', async () => {
    // A repeat is written out rather than jumped back to, so the numbers go
    // back on their own. Without the mark, a reader has no way of knowing
    // why - and the wiring from the score to the page had no test at all.
    const { view, runtime, renderer } = createRig();
    await view.initialize();

    const base = twoBarExercise({ title: 'With A Repeat' });
    const [treble, bass] = base.staves;
    if (treble === undefined || bass === undefined) {
      throw new Error('expected two staves');
    }
    await runtime.controller.openScore({
      ...base,
      // Bar one read twice: two, one again, two again.
      barLabels: [
        { number: 1, repeated: false },
        { number: 2, repeated: false },
        { number: 1, repeated: true },
        { number: 2, repeated: true },
      ],
      staves: [
        { ...treble, measures: [...treble.measures, ...treble.measures] },
        { ...bass, measures: [...bass.measures, ...bass.measures] },
      ],
    });

    expect(renderer.repeatedBars).toEqual([2, 3]);
  });

  it('is the page, rather than somewhere the reader goes', async () => {
    // It used to be a mode with a desk layout of toolbars and a side panel
    // underneath it. Two layouts meant every control had two homes and the
    // reader was only ever in one of them, so the desk is gone.
    const { view } = createRig();
    await view.initialize();

    expect(element('focus-bar').hidden).toBe(false);
    expect(document.querySelector('.toolbar')).toBeNull();
    expect(document.querySelector('.panel')).toBeNull();
    expect(document.querySelector('.app-header')).toBeNull();
  });

  it('raises the kept lists without leaving the stand', async () => {
    // Leaving fullscreen to look at a list and coming back is a re-engraving
    // each way, which on a long piece is most of a second twice over.
    const { view } = createRig();
    await view.initialize();
    expect(element('sheet-takes').hidden).toBe(true);

    element<HTMLButtonElement>('focus-takes').click();
    expect(element('sheet-takes').hidden).toBe(false);

    element<HTMLButtonElement>('takes-close').click();
    expect(element('sheet-takes').hidden).toBe(true);

    element<HTMLButtonElement>('focus-scores').click();
    expect(element('sheet-scores').hidden).toBe(false);
    // The dimmed area outside the panel is the way out a thumb finds
    // without aiming.
    tapOutside(element('sheet-scores'));
    expect(element('sheet-scores').hidden).toBe(true);
  });

  it('keeps the transport on one row and the settings underneath', async () => {
    const { view } = createRig();
    await view.initialize();

    // Icons small enough that the whole transport fits a single line; the
    // drawer is for what you change rather than what you press mid-run.
    const row = element('focus-play').parentElement;
    expect(row?.className).toContain('focus-bar__row');
    for (const id of ['focus-stop', 'focus-metronome', 'focus-repeat']) {
      expect(element(id).parentElement).toBe(row);
      // Named for a screen reader, since the label is a picture now.
      expect(element(id).getAttribute('aria-label')).toBeTruthy();
    }
    // Asking for a fresh exercise is not in here at all any more: it is
    // an answer to "what goes on the stand", so it stands with the scores
    // - and it closes that sheet behind itself, the way choosing one does.
    expect(element('scores-fresh').closest('#sheet-scores')).not.toBeNull();
    element<HTMLButtonElement>('focus-scores').click();
    expect(element('sheet-scores').hidden).toBe(false);

    element<HTMLButtonElement>('scores-fresh').click();

    expect(element('sheet-scores').hidden).toBe(true);
    expect(element('focus-hands').parentElement?.id).toBe('focus-drawer');
    expect(element('focus-zoom').closest('#focus-drawer')).not.toBeNull();
  });

  it('keeps what you open out of the row and drawer you press', async () => {
    // His: pills of their own beside the bar. The row and the drawer are
    // what a reader reaches for with their hands on the keys; these raise
    // a sheet over the page and are chosen between runs.
    const { view } = createRig();
    await view.initialize();
    const aside = element('focus-aside');

    // Standing, and not merely present: hidden, it is four things the
    // reader can no longer reach at all.
    expect(aside.hidden).toBe(false);
    for (const id of ['focus-scores', 'focus-modes', 'focus-readings', 'focus-settings']) {
      expect(aside.contains(element(id))).toBe(true);
    }
    // What was kept goes under the eye that reveals it, on the other side.
    expect(element('focus-record').contains(element('focus-takes'))).toBe(true);
    // Both held in one box, which on a phone is the row they share.
    expect(aside.parentElement).toBe(element('focus-opens'));
    expect(element('focus-record').parentElement).toBe(element('focus-opens'));
    for (const id of ['focus-scores', 'focus-takes', 'focus-settings', 'focus-readings']) {
      expect(element('focus-row').contains(element(id))).toBe(false);
      expect(element('focus-drawer').contains(element(id))).toBe(false);
      // Moved and still standing: a button carried somewhere the reader
      // cannot see it has been taken away rather than moved.
      expect(element(id).hidden).toBe(false);
    }
    // And what the modes sheet now owns is gone from the bar entirely.
    expect(document.getElementById('focus-wait')).toBeNull();
    expect(document.getElementById('focus-survival')).toBeNull();
  });

  it('detaches its listeners on dispose', async () => {
    const { view, runtime } = createRig();
    await view.initialize();

    view.dispose();
    element<HTMLButtonElement>('focus-play').click();

    expect(runtime.controller.session).toBeNull();
  });
});
