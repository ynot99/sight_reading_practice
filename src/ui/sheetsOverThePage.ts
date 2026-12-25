import type { AppView } from './AppView.js';

/**
 * What has to be typed before a whole shelf is emptied.
 *
 * English, like the rest of the interface, and read without regard to case
 * so that a tablet capitalising it is not an argument.
 */
const PURGE_WORD = 'DELETE';

/**
 * What the sheets ask of the view: the page they stand over, and its elements.
 */
export type TheViewOfTheSheets = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
>;

/**
 * The sheets that stand over the page, whatever is in them: one put up over the
 * others, how deep each stands written on it; the innermost shut, or shut by a
 * press beside it; and the one question asked over all of them, before
 * something cannot be undone.
 *
 * Which are open is asked of the page each time; nothing is kept here.
 */
export class SheetsOverThePage {
  private readonly host: TheViewOfTheSheets;

  constructor(host: TheViewOfTheSheets) {
    this.host = host;
  }

  /**
   * Shuts the innermost thing open, and says whether there was one.
   *
   * Asked of the page, and shut by the sheet's *own* closing control, for two
   * reasons that are really one. A list of sheets kept here is a list to forget
   * the next sheet from - this was such a list, and it had five of the eleven
   * on it, so Escape did nothing over the picture of a run, over a rename, over
   * the places, the modes or the readings. And hiding a sheet is not the same
   * as shutting it: several have something to put away first - a drawing to
   * stop playing, a question whose answer somebody is still waiting on - and a
   * list that hides them would leave exactly that behind. Pressing the control
   * the reader would have pressed does whatever that sheet already does.
   *
   * A sheet laid over another goes first, which is the whole of what "innermost"
   * means here. His: "чи можеш діалогам додати shortcut esc щоб зачиняти їх?".
   */
  shutTheInnermostSheet(): boolean {
    const shuts = this.theDeepestSheet()?.querySelector<HTMLElement>('[data-shuts]') ?? null;
    if (shuts === null) {
      return false;
    }
    shuts.click();
    return true;
  }

  /**
   * Whether anything is standing over the page.
   *
   * Asked of the page rather than of a list kept here, because a list of them
   * is a thing to forget to add the next sheet to - and the one that got
   * forgotten would be the one whose keys went through to the music.
   */
  aSheetIsOpen(): boolean {
    return this.host.doc.querySelector('.sheet:not([hidden])') !== null;
  }

  /**
   * Whether the picture of a run is the thing the reader is looking at.
   *
   * Open, and with nothing standing over it: its own options sheet, a
   * confirmation and a rename all lay themselves over the top, and while one of
   * those is up the keys are its own. Asked of the page for the same reason the
   * question above it is - a list kept here is a list to forget a sheet from.
   */
  thePictureIsInFront(): boolean {
    return this.theDeepestSheet() === this.host.el.sheetRoll;
  }

  /**
   * Puts a sheet up, over whatever is up already.
   *
   * How deep it stands is written on the sheet as it opens, because the page
   * is what gets asked afterwards: which sheet a press of Escape belongs to
   * is "whichever is deepest", and the stylesheet raises it by the same
   * number. A list kept in here instead would be a list to forget the next
   * sheet from, which is the fault `shutTheInnermostSheet` was written to
   * stop - and a sheet is deep because of what the reader opened it from,
   * which is not something the markup can know.
   */
  showTheSheet(sheet: HTMLElement): void {
    if (sheet.hidden) {
      sheet.dataset['over'] = String(
        this.host.doc.querySelectorAll('.sheet:not([hidden])').length + 1,
      );
    }
    sheet.hidden = false;
  }

  /** The sheet nearest the reader: the last one opened over the rest. */
  private theDeepestSheet(): HTMLElement | null {
    let deepest: HTMLElement | null = null;
    let over = 0;
    for (const sheet of this.host.doc.querySelectorAll<HTMLElement>('.sheet:not([hidden])')) {
      // Equal depth goes to the later one, which is the one drawn on top.
      const its = Number(sheet.dataset['over'] ?? '1');
      if (its >= over) {
        over = its;
        deepest = sheet;
      }
    }
    return deepest;
  }

  /**
   * Asks before something cannot be undone.
   *
   * Every one of these lists is on a tablet, where the delete sits a few
   * millimetres from the thing it deletes and there is no undo behind it.
   * Answered in the page rather than by `window.confirm`, which is
   * unimplemented in the environment the UI tests run in - and a deletion no
   * test can take is the wrong one to leave untested.
   */
  askToDelete(question: string): Promise<boolean> {
    return this.ask(question, null);
  }

  /**
   * Asks for everything to go, or a sketch, and makes the reader say so in
   * words.
   *
   * A row is one score and a mis-tap on it costs a file that is still on the
   * disk. The shelf is the whole library, and on a tablet it is a thumb's
   * width from the row above it - so this one is not a button that can be
   * pressed by accident at all. Typed rather than held down or pressed
   * twice: it is the only sort of confirmation that cannot be given without
   * having read the question. A sketch is asked for the same way: it is
   * music written by hand that is kept nowhere else, and gone it cannot be
   * put back.
   */
  askToTypeIt(question: string): Promise<boolean> {
    return this.ask(`${question} Type ${PURGE_WORD} to confirm.`, PURGE_WORD);
  }

  /**
   * One question, asked the same way everywhere.
   *
   * `window.confirm` is the alternative and it is not usable here: it is
   * unimplemented in the environment the UI tests run in, so every deletion
   * would be a path no test could take.
   */
  ask(question: string, typed: string | null, yes = 'Delete'): Promise<boolean> {
    this.host.el.confirmText.textContent = question;
    // Said each time, since the same sheet asks about more than deleting.
    this.host.el.confirmYes.textContent = yes;
    this.host.el.confirmTyped.value = '';
    this.host.el.confirmTyped.hidden = typed === null;
    // Refused until the word is there, rather than refusing afterwards: the
    // button says what the state of the question is, and there is nothing to
    // report about an answer nobody has given yet.
    this.host.el.confirmYes.disabled = typed !== null;
    this.showTheSheet(this.host.el.sheetConfirm);
    if (typed !== null) {
      this.host.el.confirmTyped.focus();
    }

    return new Promise<boolean>((resolve) => {
      const answer = (yes: boolean): void => {
        this.host.el.sheetConfirm.hidden = true;
        this.host.el.confirmYes.disabled = false;
        this.host.el.confirmTyped.hidden = true;
        this.host.el.confirmYes.removeEventListener('click', onYes);
        this.host.el.confirmNo.removeEventListener('click', onNo);
        this.host.el.confirmTyped.removeEventListener('input', onTyped);
        this.host.el.confirmTyped.removeEventListener('keydown', onKey);
        this.host.el.sheetConfirm.removeEventListener('click', onOutside);
        resolve(yes);
      };
      const said = (): boolean =>
        typed === null || this.host.el.confirmTyped.value.trim().toLowerCase() === typed.toLowerCase();
      const onYes = (): void => {
        if (said()) {
          answer(true);
        }
      };
      const onNo = (): void => answer(false);
      const onTyped = (): void => {
        this.host.el.confirmYes.disabled = !said();
      };
      // Enter only; Escape is the page's. See the rename above.
      const onKey = (event: KeyboardEvent): void => {
        if (event.key === 'Enter') {
          onYes();
        }
      };
      const onOutside = (event: Event): void => {
        if (event.target === this.host.el.sheetConfirm) {
          answer(false);
        }
      };

      this.host.el.confirmYes.addEventListener('click', onYes);
      this.host.el.confirmNo.addEventListener('click', onNo);
      this.host.el.confirmTyped.addEventListener('input', onTyped);
      this.host.el.confirmTyped.addEventListener('keydown', onKey);
      this.host.el.sheetConfirm.addEventListener('click', onOutside);
    });
  }

  /** Shuts a sheet by a press beside it, begun there as well as ended. */
  listen(): void {
    // The dimmed area outside a panel is a way out that a thumb finds without
    // aiming; the × is for anyone who does aim. Asked of the page and shut by
    // the sheet's own control, as Escape is - see `shutTheInnermostSheet`.
    // Wired sheet by sheet it was a list, and the modes, the picture of a run
    // and a single reading were each in turn the one it had missed. His last:
    // "Reading діалог неможливо зачинити якщо натиснути мишкою поза діалог".
    //
    // Pressed there as well as let go there: a drag begun in the panel -
    // selecting a name being typed - that ends outside it lands its click on
    // the sheet as well, and is no way out.
    //
    // Each sheet the page has listens for itself, rather than the page
    // listening on their behalf: Safari on the iPad may make no click at all
    // of a tap on something that nothing listens to.
    let pressedOn: EventTarget | null = null;

    this.host.listen(this.host.doc, 'pointerdown', (event) => {
      pressedOn = event.target;
    });

    for (const sheet of this.host.doc.querySelectorAll<HTMLElement>('.sheet')) {
      this.host.listen(sheet, 'click', (event) => {
        if (event.target === sheet && pressedOn === sheet) {
          sheet.querySelector<HTMLElement>('[data-shuts]')?.click();
        }
      });
    }
  }
}
