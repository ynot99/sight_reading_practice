import { DARK_SYSTEM_THEMES, THEMES, type DarkSystemTheme, type Theme } from '../application/PracticeController.js';
import type { AppView } from './AppView.js';

/**
 * The bar the system draws above the app once it is installed, light and
 * dark: the page's own ground in each, so the bar and the page read as one.
 */
const SYSTEM_BAR_LIGHT = '#ffffff';

const SYSTEM_BAR_DARK = '#14181f';

/**
 * What the colours of the page ask of the view: the runtime, whose settings
 * they are, and what is painted on a canvas - the drawing and the falling
 * notes - which keeps the colours it was painted in.
 */
export type TheViewOfTheColours = Pick<
  AppView,
  | 'askWhereTheViewIs'
  | 'doc'
  | 'el'
  | 'fallingLane'
  | 'listen'
  | 'rollInks'
  | 'runtime'
  | 'subscriptions'
  | 'syncControlsFromSettings'
>;

/**
 * The colours the page is in: the theme chosen, the bar the system draws above
 * the app coloured to match, and whatever is painted on a canvas painted again
 * as they change, or as the screen does.
 */
export class ColoursOfThePage {
  private readonly host: TheViewOfTheColours;

  constructor(host: TheViewOfTheColours) {
    this.host = host;
  }

  /**
   * Paints the drawing again when the room it has changes, or its colours do.
   *
   * A canvas is as many pixels as it was made, and stretches rather than grows
   * when the sheet around it does; and it is painted in the colours of the
   * moment it was painted, which a tablet turning dark at dusk changes under
   * it.
   */
  private repaintTheRollWhenTheScreenChanges(): void {
    const view = this.host.doc.defaultView;
    if (view === null) {
      return;
    }
    if (typeof view.ResizeObserver === 'function') {
      const watch = new view.ResizeObserver(() => {
        this.host.askWhereTheViewIs();
      });
      watch.observe(this.host.el.rollBody);
      this.host.subscriptions.push(() => {
        watch.disconnect();
      });
    }
    if (typeof view.matchMedia === 'function') {
      const dark = view.matchMedia('(prefers-color-scheme: dark)');
      const repaint = (): void => {
        this.paintInTheColoursNow();
        this.colourTheSystemBar();
      };
      dark.addEventListener('change', repaint);
      this.host.subscriptions.push(() => {
        dark.removeEventListener('change', repaint);
      });
    }
  }

  /**
   * Colours the bar the system draws above the app once it is installed.
   *
   * The one colour the stylesheet cannot reach: the system reads it from the
   * page's `theme-color`, never from anything painted. Light only where the
   * interface is - chosen outright, or System while the system is light -
   * and dark wherever the dialogs are, a white page under them included:
   * the bar stands with the bars and dialogs, not over the music.
   */
  colourTheSystemBar(): void {
    const bar = this.host.doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (bar === null) {
      return;
    }
    const view = this.host.doc.defaultView;
    const systemIsDark = typeof view?.matchMedia === 'function' && view.matchMedia('(prefers-color-scheme: dark)').matches;
    const { theme } = this.host.runtime.controller.settings;
    bar.content = theme === 'light' || (theme === 'system' && !systemIsDark) ? SYSTEM_BAR_LIGHT : SYSTEM_BAR_DARK;
  }

  /**
   * Paints what is painted on a canvas again, in the colours the page is in
   * now: a canvas keeps the colours of the moment it was painted, and the
   * theme has changed under it.
   */
  private paintInTheColoursNow(): void {
    this.host.rollInks = null;
    this.host.fallingLane.forgetTheInks();
    this.host.askWhereTheViewIs();
  }

  /** Listens to the theme, and watches the screen for what changes the colours by itself. */
  listen(): void {
    const { controller } = this.host.runtime;
    this.host.listen(this.host.el.theme, 'change', () => {
      const theme = this.host.el.theme.value as Theme;
      controller.updateSettings({ theme: THEMES.includes(theme) ? theme : 'system' });
      this.host.syncControlsFromSettings();
      this.paintInTheColoursNow();
    });

    this.host.listen(this.host.el.darkSystemTheme, 'change', () => {
      const theme = this.host.el.darkSystemTheme.value as DarkSystemTheme;
      controller.updateSettings({
        darkSystemTheme: DARK_SYSTEM_THEMES.includes(theme) ? theme : 'dark',
      });
      this.host.syncControlsFromSettings();
      this.paintInTheColoursNow();
    });

    this.repaintTheRollWhenTheScreenChanges();
  }
}
