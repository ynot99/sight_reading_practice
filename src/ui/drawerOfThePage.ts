import type { AppView } from './AppView.js';

/** How far the handle must travel before a drag is a drag and not a tap. */
const DRAWER_DRAG_PX = 24;

/**
 * What the drawer asks of the view: the page, and its elements.
 */
export type TheViewOfTheDrawer = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
>;

/**
 * The drawer under the transport row, opened by its handle or dragged; and the
 * whole of the interface taken away, leaving the music and the way back.
 *
 * Whether it is open is written on the page; nothing is kept here.
 */
export class DrawerOfThePage {
  private readonly host: TheViewOfTheDrawer;

  constructor(host: TheViewOfTheDrawer) {
    this.host = host;
  }

  /**
   * Takes the interface away, leaving the music and the way back.
   *
   * The drawer and every sheet go with it: a panel left standing would be
   * the one thing on screen, which is the opposite of what was asked for.
   */
  private showOnlyThePage(bare: boolean): void {
    // On the page rather than on the bar. What goes is not the bar's own
    // business: the day's clock stands over the music from the other side of
    // the layout, and one flag the whole page can see is what lets the
    // stylesheet say so without the view listing everything twice.
    this.host.doc.body.dataset['bare'] = String(bare);
    this.host.el.focusBare.setAttribute('aria-pressed', String(bare));
    if (bare) {
      this.setDrawerOpen(false);
      for (const sheet of this.host.doc.querySelectorAll('.sheet')) {
        if (sheet instanceof HTMLElement) {
          sheet.hidden = true;
        }
      }
    }
  }

  get isDrawerOpen(): boolean {
    return this.host.el.focusBar.dataset['open'] === 'true';
  }

  /**
   * Opens or closes the drawer under the transport row.
   *
   * The bar holds one line of what is used *during* a run - play, where you
   * are, how fast - and everything reached for between runs waits underneath.
   * That is what keeps it to a single row on a tablet held upright, where it
   * used to wrap onto two.
   */
  setDrawerOpen(open: boolean): void {
    this.host.el.focusBar.dataset['open'] = String(open);
    this.host.el.focusHandle.setAttribute('aria-expanded', String(open));
  }

  /**
   * A drag on the handle, in pixels, negative being upwards.
   *
   * Taken as a number rather than as events so the rule - far enough up opens
   * it, far enough down closes it, a small movement is a tap - can be read
   * and tested without a pointer.
   */
  handleDragged(deltaY: number): void {
    if (Math.abs(deltaY) < DRAWER_DRAG_PX) {
      return;
    }
    this.setDrawerOpen(deltaY < 0);
  }

  private bindDrawerDrag(): void {
    let from: number | null = null;
    const start = (event: PointerEvent): void => {
      from = event.clientY;
    };
    const end = (event: PointerEvent): void => {
      if (from !== null) {
        this.handleDragged(event.clientY - from);
      }
      from = null;
    };
    this.host.listen(this.host.el.focusHandle, 'pointerdown', start as (event: Event) => void);
    this.host.listen(this.host.el.focusHandle, 'pointerup', end as (event: Event) => void);
    this.host.listen(this.host.el.focusHandle, 'pointercancel', () => {
      from = null;
    });
  }

  /** Listens to the handle, pressed or dragged, and to the button that leaves only the page. */
  listen(): void {
    this.host.listen(this.host.el.focusBare, 'click', () => {
      this.showOnlyThePage(this.host.doc.body.dataset['bare'] !== 'true');
    });

    this.host.listen(this.host.el.focusHandle, 'click', () => {
      this.setDrawerOpen(!this.isDrawerOpen);
    });

    this.bindDrawerDrag();
  }
}
