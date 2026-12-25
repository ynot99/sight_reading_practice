// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createRig, element, waitFor, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the drawer, the pace and the size of the notes', () => {
  it('leaves nothing but the page, and one way back', async () => {
    // His: sometimes he wants to look at the music with nothing standing
    // over it. The row empties the way it does mid-run and by the same
    // rule - what stays is named - so the way out is the one thing left.
    const { view } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    expect(element('sheet-scores').hidden).toBe(false);

    element<HTMLButtonElement>('focus-bare').click();

    expect(document.body.dataset['bare']).toBe('true');
    expect(element('focus-bare').getAttribute('aria-pressed')).toBe('true');
    // A panel left standing would be the one thing on screen, which is the
    // opposite of what was asked for.
    expect(element('sheet-scores').hidden).toBe(true);
    expect(element('focus-bar').dataset['open']).not.toBe('true');

    element<HTMLButtonElement>('focus-bare').click();

    expect(document.body.dataset['bare']).toBe('false');
  });

  it('cycles which hand through all three answers from one button', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    const hands = element<HTMLButtonElement>('focus-hands');
    const dimmed = (id: string): string => element(id).dataset['reading'] ?? '';

    expect(runtime.controller.settings.handStaff).toBeNull();
    expect(dimmed('focus-hand-left')).toBe('true');
    expect(dimmed('focus-hand-right')).toBe('true');

    hands.click();
    expect(runtime.controller.settings.handStaff).toBe(2);
    // The hand that is not being read fades, so the control shows its own
    // state rather than naming it.
    expect(dimmed('focus-hand-right')).toBe('false');
    expect(hands.getAttribute('aria-label')).toContain('Left');

    hands.click();
    expect(runtime.controller.settings.handStaff).toBe(1);
    expect(dimmed('focus-hand-left')).toBe('false');

    hands.click();
    expect(runtime.controller.settings.handStaff).toBeNull();
  });

  it('sizes the notes from the drawer', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    const before = runtime.controller.settings.zoom;

    element<HTMLButtonElement>('focus-bigger').click();

    expect(runtime.controller.settings.zoom).toBeGreaterThan(before);
    expect(element('focus-zoom').textContent).toBe(
      `${Math.round(runtime.controller.settings.zoom * 100)}%`,
    );
    // The desk slider is the same value seen another way.
    expect(element<HTMLInputElement>('zoom').value).toBe(
      String(Math.round(runtime.controller.settings.zoom * 100)),
    );
  });

  it('opens and closes the drawer from its handle', async () => {
    const { view } = createRig();
    await view.initialize();

    expect(element('focus-bar').dataset['open']).toBe('false');
    expect(element('focus-handle').getAttribute('aria-expanded')).toBe('false');

    element<HTMLButtonElement>('focus-handle').click();

    expect(element('focus-bar').dataset['open']).toBe('true');
    expect(element('focus-handle').getAttribute('aria-expanded')).toBe('true');

    element<HTMLButtonElement>('focus-handle').click();
    expect(element('focus-bar').dataset['open']).toBe('false');
  });

  it('opens on a drag up and closes on a drag down', async () => {
    const { view } = createRig();
    await view.initialize();

    view.drawer.handleDragged(-60);
    expect(view.drawer.isDrawerOpen).toBe(true);

    view.drawer.handleDragged(60);
    expect(view.drawer.isDrawerOpen).toBe(false);
  });

  it('treats a small movement as a tap, not a drag', async () => {
    const { view } = createRig();
    await view.initialize();
    view.drawer.setDrawerOpen(true);

    // A thumb never lands perfectly still; a few pixels must not decide
    // the opposite of what the tap meant.
    view.drawer.handleDragged(-4);
    view.drawer.handleDragged(4);

    expect(view.drawer.isDrawerOpen).toBe(true);
  });

  it('says which of the three the one button is', async () => {
    const { view } = createRig();
    await view.initialize();
    const icon = (): string => element('focus-play-icon').getAttribute('d') ?? '';

    expect(element('focus-play').getAttribute('aria-label')).toBe('Start');
    const idle = icon();

    element<HTMLButtonElement>('focus-play').click();

    // An icon for the eye and a name for everything else; one button for
    // all three states, as a transport has.
    expect(element('focus-play').getAttribute('aria-label')).toBe('Pause');
    expect(icon()).not.toBe(idle);
  });

  it('changes the pace without leaving the stand', async () => {
    const { view, runtime } = createRig();
    await view.initialize();
    expect(element('focus-tempo').textContent).toBe('100%');

    element<HTMLButtonElement>('focus-slower').click();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runtime.controller.tempoPercent).toBe(95);
    expect(element('focus-tempo').textContent).toBe('95%');
    // The desk slider is the same value seen another way, so it follows.
    expect(element<HTMLInputElement>('tempo').value).toBe(
      String(runtime.controller.tempoBpm),
    );
  });

  it('re-engraves once the pressing stops, not on every press', async () => {
    const { view, renderer } = createRig();
    await view.initialize();
    const before = renderer.loadCount;

    for (let press = 0; press < 4; press += 1) {
      element<HTMLButtonElement>('focus-faster').click();
    }

    // Re-engraving a long piece is most of a second, and doing it under
    // every press swallowed the next one. The reading is immediate; the
    // page is not, and that is the whole point.
    expect(element('focus-tempo').textContent).toBe('120%');
    expect(renderer.loadCount).toBe(before);

    // Waited for rather than slept through: a fixed pause is a race with
    // whatever else the machine is doing, and it is the machine that
    // decides how long these four presses took.
    await waitFor(() => renderer.loadCount > before);

    // The mark is printed on the page; leaving it saying 88 while the run
    // goes at 92 is a page that lies about itself. Once, not four times.
    expect(renderer.loadCount).toBe(before + 1);
  });
});
