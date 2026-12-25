import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { createRig, element, headAt } from './theView.js';

/**
 * Lends the drawing's grid a size, because jsdom lays nothing out.
 *
 * The grid is the view onto the run, and every number the maps are drawn
 * from follows from it, from the run and from the zoom.
 */
export function lendTheDrawingASize(view: { readonly wide: number; readonly tall: number }): () => void {
  const sizes: Record<string, (node: HTMLElement) => number> = {
    clientWidth: (node) => (node.classList.contains('roll__grid') ? view.wide : 0),
    clientHeight: (node) => (node.classList.contains('roll__grid') ? view.tall : 0),
  };
  const giveBack: (() => void)[] = [];
  for (const [name, size] of Object.entries(sizes)) {
    const had = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get(this: HTMLElement) {
        return size(this);
      },
    });
    giveBack.push(() => {
      if (had === undefined) {
        delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
        return;
      }
      Object.defineProperty(HTMLElement.prototype, name, had);
    });
  }
  return () => {
    for (const undo of giveBack) {
      undo();
    }
  };
}

/** Turns a wheel over the drawing, as a trackpad does, either way. */
export function wheel(deltaX: number, deltaY = 0): void {
  element('roll-body').dispatchEvent(
    new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaX, deltaY }),
  );
}

/** Opens the picture of a run with one note in it. */
export async function openThePictureOfARun(): Promise<ReturnType<typeof createRig>> {
  const rig = createRig();
  await rig.view.initialize();
  element<HTMLButtonElement>('focus-play').click();
  const step = rig.runtime.controller.session?.currentStep;
  rig.midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
  element<HTMLButtonElement>('focus-stop').click();
  element<HTMLButtonElement>('run-roll-open').click();
  return rig;
}

export const aFrame = async (): Promise<void> =>
  new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => done()));

  });

/** How tall the rows were last asked to be, in pixels. */
export function theRowsAsked(): string {
  const drawn = element('roll-body').firstElementChild;
  return drawn instanceof HTMLElement ? drawn.style.getPropertyValue('--roll-row-asked') : '';
}

/** How far along the run the view stands, as the head is told it once the frame has come. */
export function scrolledAlong(): number {
  const head = element('roll-body').querySelector<HTMLElement>('.roll__head');
  return Number.parseFloat(head?.style.getPropertyValue('--roll-x') ?? '0');
}

/**
 * A finger on the drawing, at a moment of the test's own where it says one.
 * How fast a finger was going is read off the events' own moments, and a
 * test that waited on the wall clock between them measured how busy the
 * machine was: under load a twelve-millisecond wait outlasted the hundred
 * milliseconds a throw is measured over, and the throw read as still.
 */
export function finger(type: string, clientX: number, pointerType = 'touch', atMs?: number): void {
  const event = new PointerEvent(type, { bubbles: true, pointerId: 7, pointerType, clientX, clientY: 50 });
  if (atMs !== undefined) {
    Object.defineProperty(event, 'timeStamp', { value: atMs });
  }
  element('roll-body').dispatchEvent(event);
}

// The metres offered for a sketch, simple and compound.
export const SKETCH_METRE_CHOICES = ['2/4', '3/4', '4/4', '5/4', '6/4', '2/2', '3/2', '3/8', '5/8', '6/8', '7/8', '9/8', '12/8'];

/**
 * Lends the drawing a width, a place for its head and a scroller that
 * remembers what it was set to. jsdom lays nothing out, and where the
 * scroller stands is the whole of what this mode does.
 */
export function lendTheDrawingAScroller(): {
  readonly scrolledTo: () => number;
  readonly headPx: () => number;
  readonly giveBack: () => void;
} {

  const had = ['clientWidth', 'clientHeight'].map(
    (name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const,
  );
  // A view of 360 along and 200 down - and none at all on a hidden sheet,
  // as a browser lays it out.
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('roll__grid') && this.closest('[hidden]') === null ? 360 : 0;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return this.classList.contains('roll__grid') ? 200 : 0;
    },
  });
  const drawn = (): HTMLElement | null => element('roll-body').querySelector<HTMLElement>('.roll');
  return {
    // Where the view stands, as the head is told it.
    scrolledTo: () =>
      Number.parseFloat(
        drawn()?.querySelector<HTMLElement>('.roll__head')?.style.getPropertyValue('--roll-x') ?? '0',
      ),
    headPx: () => Number(headAt(drawn())) * Number(element<HTMLInputElement>('roll-zoom').value),
    giveBack: () => {
      for (const [name, descriptor] of had) {
        if (descriptor === undefined) {
          delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
          continue;
        }
        Object.defineProperty(HTMLElement.prototype, name, descriptor);
      }
    },
  };
}

/**
 * A run played to a pulse long enough to scroll along, with the picture of
 * it open, drawn at six hundred to the second, and the head put down a
 * thousand pixels in: somewhere a playback can be followed to.
 */
export async function aLongRunWithTheHeadFarIn(): Promise<ReturnType<typeof createRig>> {
  const rig = createRig();
  await rig.view.initialize();
  rig.runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
  element<HTMLButtonElement>('focus-play').click();
  const step = rig.runtime.controller.session?.currentStep;
  rig.midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
  rig.metronome.advanceSubdivisions(48);
  element<HTMLButtonElement>('focus-stop').click();
  element<HTMLButtonElement>('run-roll-open').click();
  putTheHeadFarIn();
  return rig;
}

export function putTheHeadFarIn(): void {
  // Exactly where it is put, and not on the nearest beat.
  const snap = element<HTMLInputElement>('roll-snap');
  snap.checked = false;
  snap.dispatchEvent(new Event('change', { bubbles: true }));
  const zoom = element<HTMLInputElement>('roll-zoom');
  zoom.value = '600';
  zoom.dispatchEvent(new Event('input', { bubbles: true }));
  const grid = element('roll-body').querySelector<HTMLElement>('.roll__grid');
  if (grid === null) {
    throw new Error('expected a grid to tap');
  }
  grid.getBoundingClientRect = () => new DOMRect(0, 0, 360, 200);
  grid.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 1000 }));
}

export const aFrameOf = async (): Promise<void> =>
  new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => done()));

  });

/** A run with something in it, with the picture of it open. */
export async function aRunToLookAt(): Promise<ReturnType<typeof createRig>> {
  const rig = createRig();
  await rig.view.initialize();
  element<HTMLButtonElement>('focus-play').click();
  const step = rig.runtime.controller.session?.currentStep;
  rig.midi.noteOn(step?.expectedMidi[0] ?? 60, 0);
  rig.metronome.advanceSubdivisions(8);
  element<HTMLButtonElement>('focus-stop').click();
  element<HTMLButtonElement>('run-roll-open').click();
  return rig;
}
