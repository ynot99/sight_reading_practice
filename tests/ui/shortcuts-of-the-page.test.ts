// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { MIDI } from '../support/fixtures.js';
import {
  mountRealMarkup,
  createRig,
  tapTheDrawing,
  element,
  headAt,
  tapOutside,
  onAFreshPage,
} from '../support/theView.js';

onAFreshPage();

describe('the keys that drive the page', () => {
  describe('the escape key', () => {
    function pressEscape(): void {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
    }

    it('gives every sheet one control that shuts it, and only one', () => {
      // The rule that stops the next sheet being forgotten. Escape used to work
      // off a list kept in the view, and the list had five of the eleven on it.
      mountRealMarkup();
      const sheets = [...document.querySelectorAll('.sheet')];

      expect(sheets.length).toBeGreaterThan(8);
      for (const sheet of sheets) {
        expect(sheet.querySelectorAll('[data-shuts]'), sheet.id).toHaveLength(1);
      }
    });

    it('shuts every sheet with that control, and so with Escape', async () => {
      // Escape and a tap outside both press the control, so a control that
      // nothing listens to leaves all three ways out dead at once - the
      // exercise sheet's was, the day it was added.
      const { view } = createRig();
      await view.initialize();
      // A confirmation, a rename and a rating are each a question, and their
      // controls are wired by the question while it waits for an answer:
      // opened without one, there is nothing for them to answer.
      const QUESTIONS = ['sheet-confirm', 'sheet-rename', 'sheet-stars'];
      const sheets = [...document.querySelectorAll<HTMLElement>('.sheet')].filter(
        (sheet) => !QUESTIONS.includes(sheet.id),
      );

      expect(sheets.length).toBeGreaterThan(8);
      const left: string[] = [];
      for (const sheet of sheets) {
        sheet.hidden = false;
        pressEscape();
        if (!sheet.hidden) left.push(sheet.id);
        sheet.hidden = true;
      }
      expect(left).toEqual([]);
    });

    it('shuts on a tap outside its panel, every sheet there is', async () => {
      // Asked of the page, as Escape is. Wired sheet by sheet it was a list,
      // and the modes, the picture of a run and then a single reading were each
      // the one it had missed. His last: "Reading діалог неможливо зачинити
      // якщо натиснути мишкою поза діалог".
      // By pressing the sheet's own control, which does whatever shutting that
      // sheet means - that each one does is the escape key's tests' to say.
      const { view } = createRig();
      await view.initialize();
      const sheets = [...document.querySelectorAll<HTMLElement>('.sheet')];

      expect(sheets.length).toBeGreaterThan(8);
      for (const sheet of sheets) {
        let pressed = 0;
        sheet.querySelector('[data-shuts]')?.addEventListener('click', () => {
          pressed += 1;
        });
        tapOutside(sheet);
        expect(pressed, sheet.id).toBe(1);
      }
    });

    it('shuts a reading on a tap outside it, and leaves the list it came from', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      runtime.history.record('score:A', { atMs: Date.now(), overall: 0.8, grade: 'B', completed: true });
      element<HTMLButtonElement>('focus-readings').click();
      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
      expect(element('sheet-reading').hidden).toBe(false);

      tapOutside(element('sheet-reading'));

      expect(element('sheet-reading').hidden).toBe(true);
      expect(element('sheet-readings').hidden).toBe(false);
    });

    it('stays open when a drag begun inside its panel ends outside it', async () => {
      // Selecting the name being typed, and letting go past the panel's edge:
      // the click lands on the sheet, and is no way out.
      const { view } = createRig();
      await view.initialize();
      const sheet = element('sheet-settings');
      element<HTMLButtonElement>('focus-settings').click();

      sheet.querySelector('.sheet__panel')?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      sheet.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      expect(sheet.hidden).toBe(false);
    });

    it('shuts the picture of a run, which no list ever had on it', async () => {
      // His: "чи можеш діалогам додати shortcut esc щоб зачиняти їх?".
      const { view, runtime, midi } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-play').click();
      const step = runtime.controller.session?.currentStep;
      midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
      element<HTMLButtonElement>('focus-stop').click();
      element<HTMLButtonElement>('run-roll-open').click();
      expect(element('sheet-roll').hidden).toBe(false);

      pressEscape();

      expect(element('sheet-roll').hidden).toBe(true);
    });

    it('shuts it the way the sheet shuts, not by hiding it', async () => {
      // Several have something to put away first, and a list that hid them
      // would leave exactly that behind - here, a drawing still playing.
      const { view, runtime, midi } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-play').click();
      const step = runtime.controller.session?.currentStep;
      midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
      element<HTMLButtonElement>('focus-stop').click();
      element<HTMLButtonElement>('run-roll-open').click();
      element<HTMLButtonElement>('roll-play').click();
      expect(runtime.takePlayer.playing).not.toBeNull();

      pressEscape();

      expect(runtime.takePlayer.playing).toBeNull();
    });

    it('unwinds a reading and its picture one at a time, shutting nothing by itself', async () => {
      // His: "був order відчинянь readings -> reading -> MIDI viewer та ніякий
      // діалог не зачинявся поки я сам їх не зачиню".
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.history.record('score:A', {
        atMs: Date.now(),
        overall: 0.8,
        grade: 'B',
        completed: true,
        roll: {
          presses: [
            {
              midi: 60,
              downAtMs: 0,
              upAtMs: 300,
              velocity: 0.5,
              verdict: null,
              stepIndex: null,
              deviationMs: null,
            },
          ],
          beats: [],
          pedal: [],
          rushes: [],
          truncated: false,
        },
      });

      element<HTMLButtonElement>('focus-readings').click();
      element('readings-list').querySelector('button')?.dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
      element<HTMLButtonElement>('reading-roll').click();

      // All three standing, each over the one it was opened from.
      expect(element('sheet-readings').hidden).toBe(false);
      expect(element('sheet-reading').hidden).toBe(false);
      expect(element('sheet-roll').hidden).toBe(false);
      expect(Number(element('sheet-roll').dataset['over'])).toBeGreaterThan(
        Number(element('sheet-reading').dataset['over']),
      );
      expect(Number(element('sheet-reading').dataset['over'])).toBeGreaterThan(
        Number(element('sheet-readings').dataset['over']),
      );

      pressEscape();
      expect(element('sheet-roll').hidden).toBe(true);
      expect(element('sheet-reading').hidden).toBe(false);

      pressEscape();
      expect(element('sheet-reading').hidden).toBe(true);
      expect(element('sheet-readings').hidden).toBe(false);

      pressEscape();
      expect(element('sheet-readings').hidden).toBe(true);
    });

    it('takes the sheet laid over another before the one underneath', async () => {
      const { view, runtime, midi } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-play').click();
      const step = runtime.controller.session?.currentStep;
      midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
      element<HTMLButtonElement>('focus-stop').click();
      element<HTMLButtonElement>('run-roll-open').click();
      element<HTMLButtonElement>('roll-options').click();
      expect(element('sheet-roll-options').hidden).toBe(false);

      pressEscape();

      expect(element('sheet-roll-options').hidden).toBe(true);
      // And the picture is still there, which is what the reader went back to.
      expect(element('sheet-roll').hidden).toBe(false);
    });

    it('leaves the page alone when there is no sheet to shut', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-play').click();

      expect(() => pressEscape()).not.toThrow();
      // It is not a second Stop: a run behind nothing is a run in progress.
      expect(runtime.controller.session?.status).toBe('running');
    });
  });

  it('leaves the space bar to whatever is standing over the page', async () => {
    // He pressed space over the picture of a run expecting the picture to
    // play, and started a *run* behind it - with the sheet still hanging
    // there over music that had begun without him. His: "прибрати пробіл
    // shortcut щоб почати гру коли відчинені діалоги".
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    const before = runtime.controller.session?.status;

    document.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }),
    );

    expect(element('sheet-roll').hidden).toBe(false);
    expect(runtime.controller.session?.status).toBe(before);
    // It belongs to the drawing instead, which has a transport of its own.
    expect(runtime.takePlayer.playing).not.toBeNull();

    document.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }),
    );

    expect(runtime.takePlayer.playing).toBeNull();
  });

  it('leaves the space bar to a sheet standing over the picture', async () => {
    // The options sheet, a confirmation and a rename all lay themselves over
    // the top, and while one is up the keys are its own.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-play').click();
    const step = runtime.controller.session?.currentStep;
    midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
    element<HTMLButtonElement>('focus-stop').click();
    element<HTMLButtonElement>('run-roll-open').click();
    element<HTMLButtonElement>('roll-options').click();

    document.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }),
    );

    expect(runtime.takePlayer.playing).toBeNull();
  });

  it('gives the space bar back once the page is clear', async () => {
    // The rule is about what is in front of the reader, not about the key:
    // with nothing over the page it starts a run as it always has.
    const { view, runtime } = createRig();
    await view.initialize();
    expect(runtime.controller.session).toBeNull();

    document.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }),
    );

    expect(runtime.controller.session).not.toBeNull();
  });

  describe('the arrow keys', () => {
    function pressArrow(key: 'ArrowLeft' | 'ArrowRight', target: Element = document.body): boolean {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    }

    it('turns the pages at a desk, where there is no swipe', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.renderer.pageCount = 3;

      expect(pressArrow('ArrowRight')).toBe(true);
      expect(rig.renderer.pages.at).toBe(1);

      pressArrow('ArrowRight');
      pressArrow('ArrowLeft');
      expect(rig.renderer.pages.at).toBe(1);
    });

    it('leaves the arrows alone when there are no pages to turn', async () => {
      // A scrolling score still scrolls with them, which is what a reader
      // who never asked for pages expects them to do.
      const rig = createRig();
      await rig.view.initialize();
      const box = element<HTMLInputElement>('paged-score');
      box.checked = false;
      box.dispatchEvent(new Event('change'));
      rig.renderer.pageCount = 3;

      pressArrow('ArrowRight');

      expect(rig.renderer.isPaged).toBe(false);
      expect(rig.renderer.pages.count).toBe(0);
      expect(rig.renderer.pages.at).toBe(0);
    });

    it('leaves them to a control that has the focus', async () => {
      // An arrow belongs to a slider or a select entirely.
      const rig = createRig();
      await rig.view.initialize();
      rig.renderer.pageCount = 3;
      const tempo = element<HTMLInputElement>('tempo');
      tempo.focus();

      expect(pressArrow('ArrowRight', tempo)).toBe(false);
      expect(rig.renderer.pages.at).toBe(0);
    });
  });

  describe('the space bar', () => {
    function pressSpace(target: Element = document.body): boolean {
      const event = new KeyboardEvent('keydown', {
        code: 'Space',
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    }

    it('starts, pauses and resumes a run', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      pressSpace();
      expect(runtime.controller.session?.status).toBe('running');

      pressSpace();
      expect(runtime.controller.session?.status).toBe('paused');

      pressSpace();
      expect(runtime.controller.session?.status).toBe('running');
    });

    it('stops the page scrolling away underneath', async () => {
      const { view } = createRig();
      await view.initialize();

      // The browser's own use of space is what made this necessary.
      expect(pressSpace()).toBe(true);
    });

    it('leaves the controls alone while one of them has focus', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      const box = element<HTMLInputElement>('measures-value');
      box.focus();
      const prevented = pressSpace(box);

      expect(prevented).toBe(false);
      expect(runtime.controller.session).toBeNull();
    });

    it('leaves a button the keyboard reached to do its own job', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      // Reached by Tab, after a press somewhere else.
      const button = element<HTMLButtonElement>('focus-bare');
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true }));
      button.focus();
      expect(pressSpace(button)).toBe(false);

      // Space on a button is how a button is pressed; it must not also start.
      expect(runtime.controller.session).toBeNull();
      expect(document.activeElement).toBe(button);
    });

    it('takes the space bar from a control the pointer pressed, which keeps the focus without asking for it', async () => {
      const { view, runtime, renderer } = createRig();
      await view.initialize();
      /** Pressed by the pointer: the browser leaves the focus on it. */
      const pressedByThePointer = (control: HTMLElement): void => {
        control.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        control.focus();
      };

      // The run starts, and pauses at the next, the focus let go of each time.
      for (const [id, status] of [
        ['focus-bare', 'running'],
        ['metronome-on', 'paused'],
      ] as const) {
        const button = element<HTMLButtonElement>(id);
        pressedByThePointer(button);
        expect(pressSpace(button), id).toBe(true);
        expect(document.activeElement, id).not.toBe(button);
        expect(runtime.controller.session?.status, id).toBe(status);
      }
      // A box ticked and a list chosen from, the same.
      const ticked = document.querySelector<HTMLInputElement>('input[type="checkbox"]');
      const list = document.querySelector<HTMLSelectElement>('select');
      for (const control of [ticked, list]) {
        if (control === null) {
          throw new Error('expected the control');
        }
        pressedByThePointer(control);
        expect(pressSpace(control), control.id).toBe(true);
        expect(document.activeElement, control.id).not.toBe(control);
      }
      // A field typed into never, however its focus came.
      const typed = element<HTMLInputElement>('measures-value');
      pressedByThePointer(typed);
      expect(pressSpace(typed)).toBe(false);
      expect(document.activeElement).toBe(typed);

      // Only the space bar: the arrows are left to a slider the pointer
      // dragged, which they move, and turn no page.
      renderer.pageCount = 3;
      const slider = element<HTMLInputElement>('tempo');
      pressedByThePointer(slider);
      const arrow = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
      slider.dispatchEvent(arrow);
      expect(arrow.defaultPrevented).toBe(false);
      expect(renderer.pages.at).toBe(0);
      expect(document.activeElement).toBe(slider);
    });

    function pressHeldSpace(target: Element = document.body): boolean {
      const event = new KeyboardEvent('keydown', {
        code: 'Space',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    }

    it('never starts a run when it is held down', async () => {
      // Held, it is the square button beside the round one, and the square one
      // has never started anything.
      const { view, runtime } = createRig();
      await view.initialize();

      pressHeldSpace();

      expect(runtime.controller.session).toBeNull();
    });

    it('stops a run that is going, when it is held down', async () => {
      // His: "ctrl+space шорткат для нот щоб зупиняти гру коли гра у прогресі".
      //
      // Stopping and rewinding both end a run, so the place is what tells them
      // apart: a reader who set one and played from it is stopping, not asking
      // to be sent back to bar one.
      const rig = createRig();
      await rig.view.initialize();
      rig.renderer.holdBar(2);
      const from = rig.runtime.controller.beginsAt;
      expect(from).toBeGreaterThan(0);
      pressSpace();
      expect(rig.runtime.controller.session?.status).toBe('running');
      rig.midi.noteOn(MIDI.C4, rig.clock.now());

      expect(pressHeldSpace()).toBe(true);

      expect(element<HTMLButtonElement>('focus-stop').disabled).toBe(true);
      expect(element('score-verdict').hidden).toBe(false);
      expect(rig.runtime.controller.beginsAt).toBe(from);
    });

    it('takes the place back to the top when there is nothing to stop', async () => {
      // One key for "put me back": the two are never both on offer, so a reader
      // reaching for the keyboard mid-run does not have to pick. His: "та
      // rewind коли гра не у прогресі".
      const rig = createRig();
      await rig.view.initialize();
      rig.renderer.holdBar(2);
      expect(rig.runtime.controller.beginsAt).toBeGreaterThan(0);

      pressHeldSpace();

      expect(rig.runtime.controller.beginsAt).toBe(0);
      expect(rig.renderer.cursor.position).toBe(0);
    });

    it('leaves a held alt to whatever the browser does with it', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      const event = new KeyboardEvent('keydown', {
        code: 'Space',
        altKey: true,
        bubbles: true,
        cancelable: true,
      });
      document.body.dispatchEvent(event);

      expect(runtime.controller.session).toBeNull();
      expect(event.defaultPrevented).toBe(false);
    });

    it('stops the picture of a run rather than holding it', async () => {
      // The same pair over the drawing: the plain key plays and holds, the held
      // one is that sheet's own Stop. His: "у MIDI viewer це має бути stop
      // кнопка".
      const { view, runtime, midi, clock } = createRig();
      await view.initialize();
      element<HTMLButtonElement>('focus-play').click();
      const step = runtime.controller.session?.currentStep;
      midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
      element<HTMLButtonElement>('focus-stop').click();
      element<HTMLButtonElement>('run-roll-open').click();
      pressSpace();
      clock.advance(300);
      expect(runtime.takePlayer.positionMs).toBeGreaterThan(0);

      pressHeldSpace();

      expect(runtime.takePlayer.playing).toBeNull();
      // Back at the beginning, which is the whole difference from holding it:
      // Stop has nothing left to do and says so.
      expect(element<HTMLButtonElement>('roll-stop').dataset['idle']).toBe('true');

      // With the marker put further on, as the square button does: back to the
      // marker first, and pressed again, to the beginning with the marker.
      const drawn = element('roll-body');
      // Exactly where tapped, rather than on the nearest beat of so short a run.
      element<HTMLInputElement>('roll-snap').checked = false;
      tapTheDrawing({ pointerType: 'mouse', button: 0, clientX: 0.2 * Number(element<HTMLInputElement>('roll-zoom').value), clientY: 5 });
      const marker = headAt(drawn);
      expect(Number(marker)).toBeGreaterThan(0);
      pressSpace();
      clock.advance(300);
      pressHeldSpace();
      expect(runtime.takePlayer.playing).toBeNull();
      expect(headAt(drawn)).toBe(marker);
      expect(element<HTMLButtonElement>('roll-stop').dataset['idle']).toBeUndefined();
      pressHeldSpace();
      expect(headAt(drawn)).toBe('0.000');
      expect(element<HTMLButtonElement>('roll-stop').dataset['idle']).toBe('true');
    });

    it('agrees with the pill about what play means', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      element<HTMLButtonElement>('focus-play').click();
      expect(runtime.controller.session?.status).toBe('running');

      pressSpace();
      expect(runtime.controller.session?.status).toBe('paused');
      expect(element('focus-play').getAttribute('aria-label')).toBe('Resume');
    });

    it('lets go when the view does', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      view.dispose();
      pressSpace();

      expect(runtime.controller.session).toBeNull();
    });
  });
});
