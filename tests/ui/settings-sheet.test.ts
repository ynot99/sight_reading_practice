// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createRig, element, tapOutside, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the sheet of the settings', () => {
  it('sorts the settings into sections, losing no control on the way', async () => {
    // Forty-six controls in one scrolling column is a list nobody reads. The
    // sorting is the stylesheet's, so the guard is this: every control in
    // the sheet sits under something that names a pane, and every pane the
    // tabs offer has something in it. A control added and not sorted is
    // then a control nobody can reach, and this says so.
    const { view } = createRig();
    await view.initialize();
    const sheet = element('sheet-settings');
    const tabs = [...element('settings-sections').querySelectorAll('button[data-chooses]')];
    const panes = tabs.map((tab) => tab.getAttribute('data-chooses') ?? '');

    expect(panes.length).toBeGreaterThan(1);
    // A tab says which pane it chooses, which is not the claim to be one.
    // Saying `data-pane` cost it twice: the stylesheet's "show this pane"
    // reached the chosen tab and laid it out as a pane - the mark on one
    // line and the name under it - and the check below had the tab as its
    // own witness that a pane held anything at all.
    expect(element('settings-sections').querySelectorAll('[data-pane]')).toHaveLength(0);
    // Each one drawn as well as named: a rail of eight words is a list to
    // read, and a rail of eight marks is one to recognise.
    for (const tab of tabs) {
      expect(tab.querySelector('svg')).not.toBeNull();
      expect(tab.textContent?.trim()).not.toBe('');
    }
    for (const pane of panes) {
      // `~=`, because one box belongs to four panes at once.
      expect(sheet.querySelectorAll(`[data-pane~="${pane}"]`).length).toBeGreaterThan(0);
    }

    // And every box in the grid names a pane, or it is a cell in all of
    // them. The shared box of checkboxes named none, so Practice - whose own
    // group comes after it - began a third of the way in from the left, and
    // three other sections carried an empty column nobody could see.
    const grid = sheet.querySelector('.settings-body > .controls');
    const unnamed = [...(grid?.children ?? [])]
      .filter((child) => !child.hasAttribute('data-pane'))
      .map((child) => child.className);

    expect(unnamed).toEqual([]);

    // A box several panes share holds something for each it names, or it
    // is an empty cell holding a column open in the one it holds nothing for.
    const emptyFor = [...(grid?.children ?? [])].flatMap((child) => {
      const named = (child.getAttribute('data-pane') ?? '').trim().split(/\s+/);
      return named.length < 2
        ? []
        : named
            .filter((pane) => child.querySelector(`[data-pane~="${pane}"]`) === null)
            .map((pane) => `${child.className} / ${pane}`);
    });

    expect(emptyFor).toEqual([]);

    // The search stands in the sheet's head, over every pane and always in
    // view: the one control that belongs to no pane because it is for all.
    const orphans = [...sheet.querySelectorAll('input, select')]
      .filter(
        (control) =>
          control.closest('[data-pane]') === null && control.closest('.sheet__head') === null,
      )
      .map((control) => control.id);

    expect(orphans).toEqual([]);

    // And no control sits in a box belonging to another section. A box is
    // drawn only while its own section is the one showing, and it takes
    // whatever is inside it with it: the computer keyboard checkbox, marked
    // for the instrument section, sat in the practice one and so was drawn
    // on no tab at all.
    const shutAway = [...sheet.querySelectorAll<HTMLElement>('input, select')]
      .filter((control) => {
        const boxes: string[][] = [];
        for (let box = control.parentElement; box !== null && box !== sheet; box = box.parentElement) {
          const sections = box.getAttribute('data-pane');
          if (sections !== null) {
            boxes.push(sections.trim().split(/\s+/));
          }
        }
        const shared = boxes.reduce((left, right) => left.filter((name) => right.includes(name)), [
          ...(boxes[0] ?? []),
        ]);
        return boxes.length > 1 && shared.length === 0;
      })
      .map((control) => control.id);

    expect(shutAway).toEqual([]);
  });

  it('keeps each setting in the section its question belongs to, the most changed first', () => {
    // Page once held sixteen settings on four subjects - how the page is
    // drawn, what it does while the reader plays, the playback, and what
    // opens - and a reader looking for one read past the other fifteen.
    const sheet = element('sheet-settings');
    const tabs = [...element('settings-sections').querySelectorAll('button[data-chooses]')];
    const inPane = (pane: string): string[] =>
      [...sheet.querySelectorAll<HTMLElement>(`[data-pane~="${pane}"] input, [data-pane~="${pane}"] select`)]
        .filter((control) => control.id !== '' && control.getAttribute('type') !== 'file')
        .map((control) => control.id);

    expect(tabs.map((tab) => [tab.getAttribute('data-chooses'), tab.textContent?.trim()])).toEqual([
      ['instrument', 'Instrument'],
      ['appearance', 'Appearance'],
      ['reading', 'Reading'],
      ['judging', 'Judging'],
      ['sound', 'Sound & playback'],
      ['practice', 'Practice'],
      ['library', 'Library'],
      ['developers', 'For developers'],
    ]);
    expect(inPane('instrument')).toEqual(['midi-input', 'computer-keyboard', 'latency']);
    expect(inPane('appearance')).toEqual([
      'theme',
      'dark-system-theme',
      'zoom',
      'paged-score',
      'repeat-numbers',
      'page-turns',
      'rhythm-ruler',
      'ruler-strength',
      'ruler-cursor',
    ]);
    // The ruler's three questions in one box, read as one thing.
    const ruler = element('rhythm-ruler').closest('.control-group');
    expect(element('ruler-strength').closest('.control-group')).toBe(ruler);
    expect(element('ruler-cursor').closest('.control-group')).toBe(ruler);
    expect(inPane('reading')).toEqual(['show-played', 'read-ahead', 'preview', 'cursor-rest', 'dim-unplayed']);
    expect(inPane('judging')).toEqual([
      'tolerance',
      'playing-ahead',
      'pitch-class',
      'immediate-start',
      'hear-other-hand',
      'rushing-counts',
    ]);
    expect(inPane('sound')).toEqual([
      'instrument-volume',
      'sound-metronome-volume',
      'instrument-sound',
      'sample-loading',
      'audio-feedback',
      'cursor-listening',
      'show-playback-notes',
      'mark-listening',
    ]);
    expect(inPane('practice')).toEqual(['what-opens', 'rest-every-settings']);
    expect(inPane('library')).toEqual(['your-name', 'offer-to-sync']);
    expect(element('storage-legend').closest('[data-pane]')?.getAttribute('data-pane')).toBe('library');
    expect(inPane('developers')).toEqual(['trace-the-start']);

    // One pane to a group: a group in two had to hide half of itself in each.
    const shared = [...sheet.querySelectorAll('[data-pane]')]
      .map((group) => group.getAttribute('data-pane') ?? '')
      .filter((panes) => panes.trim().split(/\s+/).length > 1);
    expect(shared).toEqual([]);
  });

  it('draws every checkbox as a choice, never as the heading of a group', () => {
    // A label that is a group's own child is set as its heading, in
    // capitals; a checkbox's label stood there in Library and For
    // developers, and read as a title over nothing.
    const sheet = element('sheet-settings');
    const headings = [...sheet.querySelectorAll('input[type="checkbox"]')]
      .filter((box) => box.closest('.control-group--checks') === null)
      .map((box) => box.id);

    expect(sheet.querySelectorAll('input[type="checkbox"]').length).toBeGreaterThan(10);
    expect(headings).toEqual([]);
  });

  it('shows one section at a time, and says which', async () => {
    const { view } = createRig();
    await view.initialize();
    const panel = element('sheet-settings').querySelector('.sheet__panel');
    const tabs = [...element('settings-sections').querySelectorAll('button[data-chooses]')];
    const first = tabs[0];
    const second = tabs[1];

    expect(panel?.getAttribute('data-showing')).toBe(first?.getAttribute('data-chooses'));
    expect(first?.getAttribute('aria-pressed')).toBe('true');

    (second as HTMLButtonElement).click();

    expect(panel?.getAttribute('data-showing')).toBe(second?.getAttribute('data-chooses'));
    expect(first?.getAttribute('aria-pressed')).toBe('false');
    expect(second?.getAttribute('aria-pressed')).toBe('true');
  });

  describe('the settings sheet', () => {
    it('is shut until it is asked for, from either place', async () => {
      const { view } = createRig();
      await view.initialize();
      const sheet = element('sheet-settings');
      expect(sheet.hidden).toBe(true);

      element<HTMLButtonElement>('focus-settings').click();
      expect(sheet.hidden).toBe(false);

      element<HTMLButtonElement>('settings-close').click();
      expect(sheet.hidden).toBe(true);

      // And from the drawer, which is where the reader actually is.
      element<HTMLButtonElement>('focus-settings').click();
      expect(sheet.hidden).toBe(false);
    });

    it('opens onto what the settings actually are', async () => {
      // A run can have moved them: the ladder does, and so does opening a
      // score. A sheet showing the values it was built with would be lying.
      const { view, runtime } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ measures: 7 });

      element<HTMLButtonElement>('focus-settings').click();

      expect(element<HTMLInputElement>('measures-value').value).toBe('7');
    });

    it('shuts on a tap outside it', async () => {
      const { view } = createRig();
      await view.initialize();
      const sheet = element('sheet-settings');
      element<HTMLButtonElement>('focus-settings').click();

      tapOutside(sheet);

      expect(sheet.hidden).toBe(true);
    });
  });

  describe('searching the settings', () => {
    function search(words: string): void {
      const input = element<HTMLInputElement>('settings-search');
      input.value = words;
      input.dispatchEvent(new Event('input'));
    }

    function press(shiftKey = false): void {
      element('settings-search').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', shiftKey, bubbles: true }),
      );
    }

    const showing = (): string | undefined =>
      document.querySelector<HTMLElement>('#sheet-settings .sheet__panel')?.dataset['showing'];

    const count = (): string => element<HTMLOutputElement>('settings-search-count').value;

    it('goes to where the words are, opening the pane they are in', async () => {
      // His: search the settings and show where the words are. Usually in a
      // pane other than the one being looked at.
      const rig = createRig();
      await rig.view.initialize();
      expect(showing()).not.toBe('sound');

      search('piano samples');

      expect(count()).toBe('1 / 1');
      expect(showing()).toBe('sound');
    });

    it('goes on with Enter and back with Shift+Enter, round from the end', async () => {
      const rig = createRig();
      await rig.view.initialize();

      // Three or more, or a step back and a step on land in the same place.
      search('page');
      const total = Number(count().split(' / ')[1]);
      expect(total).toBeGreaterThan(2);

      press();
      expect(count()).toBe(`2 / ${String(total)}`);
      press(true);
      expect(count()).toBe(`1 / ${String(total)}`);
      press(true);
      expect(count()).toBe(`${String(total)} / ${String(total)}`);
    });

    it('says so where nothing matches, and nothing where nothing is typed', async () => {
      const rig = createRig();
      await rig.view.initialize();

      search('zzzz');
      expect(count()).toBe('None');

      search('');
      expect(count()).toBe('');
    });

    it('marks the findings, the one gone to more strongly, where the browser can', async () => {
      const highlights = new Map<string, { ranges: Range[] }>();
      const view = window as unknown as { CSS: unknown; Highlight: unknown };
      const hadCss = view.CSS;
      view.CSS = { highlights };
      view.Highlight = class {
        readonly ranges: Range[];
        constructor(...ranges: Range[]) {
          this.ranges = ranges;
        }
      };
      try {
        const rig = createRig();
        await rig.view.initialize();

        search('cursor');

        const total = Number(count().split(' / ')[1]);
        expect(total).toBeGreaterThan(1);
        expect(highlights.get('settings-found')?.ranges).toHaveLength(total);
        expect(highlights.get('settings-found-here')?.ranges[0]?.toString().toLowerCase()).toBe('cursor');
      } finally {
        view.CSS = hadCss;
      }
    });
  });
});
