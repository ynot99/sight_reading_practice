import { isFormControl } from './dom.js';
import type { AppView } from './AppView.js';

/**
 * Whether a control is one pressed rather than typed into: a button, a box
 * ticked, a slider dragged, a list chosen from. Pressed by the pointer, the
 * browser leaves the focus on it all the same. A field typed into is never
 * given up so: a key there is text, however the focus came.
 */
function pressedRatherThanTyped(element: Element | null): element is HTMLElement {
  if (element === null) {
    return false;
  }
  const tag = element.tagName;
  const type = tag === 'INPUT' ? (element.getAttribute('type') ?? 'text') : '';
  return tag === 'BUTTON' || tag === 'SELECT' || ['checkbox', 'radio', 'range'].includes(type);
}

/**
 * What the shortcuts ask of the view: the page they are pressed on, what
 * stands over it, and whatever each key starts, stops or turns.
 */
export type TheViewOfTheShortcuts = Pick<
  AppView,
  | 'doc'
  | 'listening'
  | 'rollPlayback'
  | 'runtime'
  | 'sheets'
  | 'subscriptions'
  | 'transport'
>;

/**
 * The keys of the computer keyboard that drive the page: the space bar for
 * whatever is in front - the run, the piece listened to, the drawing - and the
 * arrows that turn its pages; stepping aside for a control that has a use of
 * its own for the key.
 *
 * Kept here is only whether the control with the focus was given it by a
 * press.
 */
export class ShortcutsOfThePage {
  private readonly host: TheViewOfTheShortcuts;
  /**
   * Whether the control with the focus was given it by a pointer pressing
   * it, rather than reached by the keyboard: see `bindSpaceBar`.
   */
  private focusCameByThePointer = false;

  constructor(host: TheViewOfTheShortcuts) {
    this.host = host;
  }

  /**
   * The space bar starts and pauses, and the arrows turn the pages.
   *
   * Ignored while a control has focus - space is how a button is pressed and
   * how a checkbox is ticked, a number box needs it even less disturbed, and
   * the arrows belong to a slider or a select entirely - unless the pointer
   * put the focus there. At a desk there is no swipe, so without this a score
   * read as pages could only be turned with a mouse held down and dragged
   * across it.
   *
   * Space held down with the command key is the other half of the pair a
   * transport is: the plain key is the one that goes and stops going, and
   * the held one is the square button beside it. In front of the
   * music that is Stop where something is going and Rewind where nothing is -
   * one key for "put me back", because the two are never both on offer and a
   * reader reaching for the keyboard mid-run does not want to pick. Over the
   * picture of a run it is that sheet's own Stop. His: "ctrl+space шорткат для
   * нот щоб зупиняти гру коли гра у прогресі, та rewind коли гра не у
   * прогресі, та у MIDI viewer це має бути stop кнопка".
   */
  private bindSpaceBar(): void {
    const handler = (event: KeyboardEvent): void => {
      if (event.altKey) {
        return;
      }
      // Either key, as everywhere else here that takes a held gesture: which
      // of the two is the command key is the platform's business.
      const held = event.metaKey || event.ctrlKey;
      const focused = this.host.doc.activeElement;
      if (event.code === 'Space' && this.focusCameByThePointer && pressedRatherThanTyped(focused)) {
        // Pressed by the pointer, it keeps the focus, and the browser would
        // press it again at the space bar - which was meant for the music.
        focused.blur();
      } else if (isFormControl(focused)) {
        return;
      }
      // Nor while a sheet stands over the page. These keys belong to whatever
      // is in front of the reader, and a sheet is in front of everything: he
      // pressed space over the picture of a run expecting the picture to play,
      // and started a *run* behind it - with the sheet still hanging there over
      // music that had begun without him. His: "прибрати пробіл shortcut щоб
      // почати гру коли відчинені діалоги". The arrows go with it, for the same
      // reason: turning a page behind a dialog is the same fault.
      if (this.host.sheets.aSheetIsOpen()) {
        // Except over the picture of a run, which has something of its own to
        // start and stop. The rule is the same one either way - the key belongs
        // to whatever is in front of the reader - and in front of them here is a
        // drawing with a transport on it. His: "я думав запустити playback по
        // space".
        if (event.code === 'Space' && this.host.sheets.thePictureIsInFront()) {
          event.preventDefault();
          if (held) {
            // The sheet's square button: back to the marker first, where
            // there is anywhere to go back to, and from there to the beginning.
            this.host.rollPlayback.goBackInTheRoll();
          } else if (event.shiftKey) {
            this.host.rollPlayback.goBackToTheMarker();
          } else {
            this.host.rollPlayback.togglePlayingTheRoll();
          }
        }
        return;
      }
      if (held) {
        // Nothing else is spoken for while a key is held, so the arrows below
        // stay the browser's and only space is taken.
        if (event.code === 'Space') {
          event.preventDefault();
          if (this.host.listening.anythingToStop) {
            this.host.transport.stopEverything();
          } else {
            this.host.transport.rewindToTheStart();
          }
        }
        return;
      }
      const turn = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (turn !== 0) {
        // Only where there are pages to turn. Left alone otherwise, so the
        // arrows go on doing whatever the browser does with them.
        if (this.host.runtime.renderer.pages.count > 1) {
          event.preventDefault();
          this.host.runtime.renderer.turnPages(turn);
        }
        return;
      }
      if (event.code !== 'Space') {
        return;
      }
      event.preventDefault();
      this.host.transport.togglePlayback();
    };

    this.host.doc.addEventListener('keydown', handler);
    this.host.subscriptions.push(() => {
      this.host.doc.removeEventListener('keydown', handler);
    });

    // How the focus came, as it comes: by a pointer pressed last, or by a
    // key. The browser's own word for it, a visible focus, is no use here -
    // it turns visible at the very key that asks, before anyone hears it.
    let thePointerLast = false;
    const pointed = (): void => {
      thePointerLast = true;
    };
    const keyed = (): void => {
      thePointerLast = false;
    };
    const focusCame = (): void => {
      this.focusCameByThePointer = thePointerLast;
    };
    this.host.doc.addEventListener('pointerdown', pointed, true);
    this.host.doc.addEventListener('keydown', keyed, true);
    this.host.doc.addEventListener('focusin', focusCame, true);
    this.host.subscriptions.push(() => {
      this.host.doc.removeEventListener('pointerdown', pointed, true);
      this.host.doc.removeEventListener('keydown', keyed, true);
      this.host.doc.removeEventListener('focusin', focusCame, true);
    });
  }

  /** Listens to the keys that drive the page. */
  listen(): void {
    this.bindSpaceBar();
  }
}
