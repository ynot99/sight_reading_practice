// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DARK_SYSTEM_THEMES, THEMES } from '../../src/application/PracticeController.js';
import {
  DEFAULT_STORAGE_KEY,
  LocalStorageSettingsStore,
} from '../../src/infrastructure/storage/LocalStorageSettingsStore.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { INDEX_HTML, mountRealMarkup, createRig, element, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the colours of the page', () => {
  describe('the theme', () => {
    const root = document.documentElement;
    /** What the page says of the theme, on the root the stylesheet reads. */
    const said = (): { theme: string | undefined; darkSystem: string | undefined } => ({
      theme: root.dataset['theme'],
      darkSystem: root.dataset['darkSystem'],
    });
    const choose = (id: string, value: string): void => {
      const select = element<HTMLSelectElement>(id);
      select.value = value;
      select.dispatchEvent(new Event('change'));
    };

    /** The bar the system draws above an installed app, as the head holds it. */
    const bar = (): HTMLMetaElement => {
      const found = document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (found !== null) {
        return found;
      }
      const made = document.createElement('meta');
      made.name = 'theme-color';
      document.head.append(made);
      return made;
    };
    /**
     * A system whose theme is dark or light, as the page asks it; turning it
     * tells whoever listens for the change.
     */
    const aSystem = (dark: boolean): { turn: (toDark: boolean) => void } => {
      let isDark = dark;
      const listeners: (() => void)[] = [];
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        value: (query: string) => ({
          get matches() {
            return query === '(prefers-color-scheme: dark)' && isDark;
          },
          addEventListener: (_: string, listener: () => void) => {
            listeners.push(listener);
          },
          removeEventListener: () => {},
        }),
      });
      return {
        turn: (toDark) => {
          isDark = toDark;
          for (const listener of listeners) {
            listener();
          }
        },
      };
    };

    beforeEach(() => {
      delete root.dataset['theme'];
      delete root.dataset['darkSystem'];
      window.localStorage.clear();
      bar().content = '';
    });

    afterEach(() => {
      Reflect.deleteProperty(window, 'matchMedia');
    });

    it('colours the bar above an installed app light only where the interface is light', async () => {
      const coloured: string[] = [];
      for (const dark of [false, true]) {
        aSystem(dark);
        mountRealMarkup();
        const { view } = createRig();
        await view.initialize();
        for (const theme of THEMES) {
          choose('theme', theme);
          coloured.push(`${dark ? 'dark' : 'light'} system, ${theme}: ${bar().content}`);
        }
        view.dispose();
      }

      expect(coloured).toEqual([
        'light system, system: #ffffff',
        'light system, light: #ffffff',
        'light system, light-dark-dialogs: #14181f',
        'light system, dark: #14181f',
        'dark system, system: #14181f',
        'dark system, light: #ffffff',
        'dark system, light-dark-dialogs: #14181f',
        'dark system, dark: #14181f',
      ]);
      // A system turning dark at dusk takes the bar with it, while System is chosen.
      const system = aSystem(false);
      mountRealMarkup();
      const { view } = createRig();
      await view.initialize();
      choose('theme', 'system');
      expect(bar().content).toBe('#ffffff');
      system.turn(true);
      expect(bar().content).toBe('#14181f');
      // Dark in the file, until a theme is known: the head colours it before the page is drawn.
      expect(INDEX_HTML.indexOf('<meta name="theme-color" content="#14181f" />')).toBeGreaterThan(-1);
      expect(INDEX_HTML.indexOf('<meta name="theme-color"')).toBeLessThan(INDEX_HTML.indexOf('<script id="theme-before-paint">'));
    });

    it("offers four themes in the appearance settings, the system's first", async () => {
      const { view } = createRig();
      await view.initialize();
      const select = element<HTMLSelectElement>('theme');

      expect(select.closest('[data-pane~="appearance"]')).not.toBeNull();
      expect([...select.options].map((option) => option.value)).toEqual([...THEMES]);
      expect(THEMES).toEqual(['system', 'light', 'light-dark-dialogs', 'dark']);
      expect(select.value).toBe('system');
      expect(said()).toEqual({ theme: 'system', darkSystem: 'dark' });
    });

    it('says what System becomes while the system is dark, from the two with dark dialogs', async () => {
      const { view, runtime } = createRig();
      await view.initialize();
      const select = element<HTMLSelectElement>('dark-system-theme');

      expect(select.closest('[data-pane~="appearance"]')).not.toBeNull();
      expect([...select.options].map((option) => option.value)).toEqual(['dark', 'light-dark-dialogs']);
      // Named as the night, and saying underneath what decides it.
      expect(document.querySelector('label[for="dark-system-theme"]')?.textContent).toBe('Night theme');
      expect(select.closest('.control-group')?.querySelector('.hint')?.textContent).toContain('system is dark');

      choose('dark-system-theme', 'light-dark-dialogs');

      expect(runtime.controller.settings.darkSystemTheme).toBe('light-dark-dialogs');
      expect(said().darkSystem).toBe('light-dark-dialogs');
    });

    it('dims what System becomes while the theme is not System, and says why', async () => {
      const { view } = createRig();
      await view.initialize();
      const carrier = element('dark-system-theme').closest<HTMLElement>('.control-group');

      expect(carrier?.dataset['idle']).toBeUndefined();

      choose('theme', 'light');

      expect(carrier?.dataset['idle']).toBe('true');
      expect(carrier?.title).toContain('System');
      // Dimmed and not disabled: an answer may be given before it is used.
      expect(element<HTMLSelectElement>('dark-system-theme').disabled).toBe(false);

      choose('theme', 'system');
      expect(carrier?.dataset['idle']).toBeUndefined();
    });

    it('says each theme chosen on the root', async () => {
      const { view, runtime } = createRig();
      await view.initialize();

      for (const theme of THEMES) {
        choose('theme', theme);

        expect(runtime.controller.settings.theme).toBe(theme);
        expect(said().theme).toBe(theme);
      }
    });

    it('puts the theme chosen back when the page opens again', async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      choose('theme', 'light-dark-dialogs');
      choose('dark-system-theme', 'light-dark-dialogs');

      mountRealMarkup();
      delete root.dataset['theme'];
      delete root.dataset['darkSystem'];
      const second = createRig(undefined, store);
      await second.view.initialize();

      expect(said()).toEqual({ theme: 'light-dark-dialogs', darkSystem: 'light-dark-dialogs' });
      expect(element<HTMLSelectElement>('theme').value).toBe('light-dark-dialogs');
    });

    it('is said before the first paint exactly as the program says it, for every choice', async () => {
      // The script in the head copies the two choices from where the settings
      // are kept, before the program has read them. Run against what the
      // program itself wrote, it must leave the root as the program would.
      const script = /<script id="theme-before-paint">([\s\S]*?)<\/script>/.exec(INDEX_HTML)?.[1] ?? '';
      expect(script).not.toBe('');
      const runTheScript = new Function(script) as () => void;

      for (const systemIsDark of [false, true]) {
        aSystem(systemIsDark);
        mountRealMarkup();
        window.localStorage.clear();
        const store = new InMemorySettingsStore();
        const { view } = createRig(undefined, store);
        await view.initialize();
        for (const theme of THEMES) {
          for (const darkSystem of DARK_SYSTEM_THEMES) {
            choose('theme', theme);
            choose('dark-system-theme', darkSystem);
            const byTheProgram = { ...said(), bar: bar().content };
            // Kept where the browser keeps it, by the store the program uses there.
            new LocalStorageSettingsStore(window.localStorage, DEFAULT_STORAGE_KEY).write(store.read());

            delete root.dataset['theme'];
            delete root.dataset['darkSystem'];
            bar().content = '';
            runTheScript();

            expect({ ...said(), bar: bar().content }, `${theme} / ${darkSystem} / dark system ${systemIsDark}`).toEqual(byTheProgram);
          }
        }
        view.dispose();
      }
    });

    it('leaves the system its theme when nothing readable is kept', () => {
      const script = /<script id="theme-before-paint">([\s\S]*?)<\/script>/.exec(INDEX_HTML)?.[1] ?? '';
      const runTheScript = new Function(script) as () => void;

      for (const kept of [null, '{not json', JSON.stringify({ practice: { theme: 'sepia', darkSystemTheme: 'light' } })]) {
        window.localStorage.clear();
        if (kept !== null) {
          window.localStorage.setItem(DEFAULT_STORAGE_KEY, kept);
        }
        bar().content = '';
        runTheScript();

        expect(said(), String(kept)).toEqual({ theme: undefined, darkSystem: undefined });
        // And the bar as the system's theme has it, which here is light.
        expect(bar().content, String(kept)).toBe('#ffffff');
      }
    });
  });
});
