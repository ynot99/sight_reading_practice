// @vitest-environment jsdom
import { timeTheStart } from '../../src/shared/timeTheStart.js';
import { describe, expect, it, vi } from 'vitest';
import { beginThePlaybackTimings } from '../../src/shared/playbackTimings.js';
import { theLatestPlayback } from '../support/playbackTimings.js';
import { twoBarExercise } from '../support/fixtures.js';
import { createRig, element, pressListen, waitFor, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('what is kept on the device and carried off it', () => {
  it('keeps how a playback kept time, its beats and frames, and copies it for the reader to hand over', async () => {
    let now = 1_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const frames = new Map<number, FrameRequestCallback>();
    let asked = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      asked += 1;
      frames.set(asked, callback);
      return asked;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      frames.delete(id);
    });
    const runTheFrames = (): void => {
      const due = [...frames.values()];
      frames.clear();
      for (const frame of due) {
        frame(0);
      }
    };
    const written: string[] = [];
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string): Promise<void> => {
          written.push(text);
          return Promise.resolve();
        },
      },
    });
    try {
      const { view, runtime, metronome, files } = createRig();
      await view.initialize();
      await runtime.controller.openScore(twoBarExercise({ tempoBpm: 60 }));
      await pressListen(runtime.controller);
      // The pulse here is a stand-in that does not begin them, so they are begun as the real one does.
      beginThePlaybackTimings();
      metronome.advanceSubdivisions(1);
      runTheFrames();
      now = 1_020;
      runTheFrames();
      // Held for four seconds, and played on: no stall between.
      runtime.controller.pauseListening();
      runTheFrames();
      now = 5_000;
      element<HTMLButtonElement>('focus-play').click();
      runTheFrames();
      now = 5_016;
      runTheFrames();

      element<HTMLButtonElement>('copy-timings').click();
      await Promise.resolve();
      const lines = (written[0] ?? '').split('\n');
      expect(lines[0]).toBe('How the last playbacks kept time, the latest first');
      expect(lines[1]).toContain(navigator.userAgent);
      expect(lines[1]).toContain('falling notes on');
      const { rows } = theLatestPlayback(written[0] ?? '');
      // Seconds nought and four: a beat acted on in the first, and the frames' longest gaps.
      expect(rows.map((row) => [row[0], row[11]])).toEqual([
        ['0', '20'],
        ['4', '16'],
      ]);
      expect(Number(rows[0]?.[8])).toBeGreaterThan(0);
      expect(element('backup-description').textContent).toBe('Copied the playback timings.');

      // And as a file, the same text.
      element<HTMLButtonElement>('save-timings').click();
      const saved = files.saved.at(-1);
      expect(saved?.fileName).toMatch(/^playback-timings-.*\.txt$/);
      expect(new TextDecoder().decode(saved?.bytes)).toBe(written[0]);
      expect(element('backup-description').textContent).toBe('Wrote the playback timings.');
    } finally {
      Reflect.deleteProperty(window.navigator, 'clipboard');
      vi.restoreAllMocks();
    }
  });

  describe('the section for developers', () => {
    it('turns the start timings on from the settings, and keeps them on', async () => {
      // His: "може їх лишити при опції з settings у розділі for developers".
      const lines: string[] = [];
      const logged = vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
        lines.push(String(line));
      });
      try {
        const { view, runtime } = createRig();
        await view.initialize();

        const box = element<HTMLInputElement>('trace-the-start');
        expect(box.checked).toBe(false);
        box.checked = true;
        box.dispatchEvent(new Event('change', { bubbles: true }));

        expect(runtime.controller.settings.traceTheStart).toBe(true);
        expect(lines.some((line) => line.startsWith('[timing] on'))).toBe(true);

        // And a run started now is timed: the switch reached the instrument,
        // not only the setting.
        element<HTMLButtonElement>('focus-play').click();
        expect(lines.some((line) => line.includes('run asked for'))).toBe(true);
      } finally {
        logged.mockRestore();
      }
    });

    it('says nothing in the console to a reader who never asked', async () => {
      const lines: string[] = [];
      const logged = vi.spyOn(console, 'log').mockImplementation((line: unknown) => {
        lines.push(String(line));
      });
      try {
        const { view } = createRig();
        await view.initialize();

        element<HTMLButtonElement>('focus-play').click();

        expect(lines.filter((line) => line.startsWith('[timing]'))).toEqual([]);
      } finally {
        logged.mockRestore();
      }
    });
  });

  describe('what the device keeps', () => {
    it('weighs what is kept when its pane is opened, and not before', async () => {
      // Settings -> Storage. His, of iOS: a bar of what is kept, and a legend
      // under it. Whether there is room and what is taking it is a question the
      // reader asks; the page does not ask it for them.
      const { view } = createRig();
      await view.initialize();
      const legend = element<HTMLUListElement>('storage-legend');
      element<HTMLButtonElement>('focus-settings').click();
      expect(legend.children).toHaveLength(0);

      document.querySelector<HTMLButtonElement>('button[data-chooses="library"]')?.click();
      await waitFor(() => legend.children.length > 0);

      expect(element('storage-total').textContent).toBe('42.0 MB / 100 GB');
      // Biggest first, the rest of the total as a part of its own, and the
      // room left closing the bar.
      expect([...legend.querySelectorAll('li')].map((item) => item.textContent)).toEqual([
        'Piano sound20.0 MB',
        'Scores12.0 MB · 98',
        'Other10.0 MB',
        'Free100.0 GB',
      ]);
      const bar = [...element('storage-bar').children] as HTMLElement[];
      expect(bar.map((part) => part.dataset['kind'])).toEqual(['sound', 'scores', 'other', 'free']);
      expect(parseFloat(bar[0]?.style.width ?? '')).toBeCloseTo((20 / (100 * 1024)) * 100, 6);
      expect(element('storage-kept').textContent).toContain('Home Screen');
    });
  });

  describe('the timings the last visit kept', () => {
    it('shows them for developers the next time the page opens', async () => {
      // The last line is the last stage the page lived to reach.
      const rig = createRig();
      rig.trail.kept = ['[timing] +   0 ms   score asked for', '[timing] + 900 ms   engraver: file read'];

      await rig.view.initialize();

      expect(element('timing-trail').hidden).toBe(false);
      expect(element('timing-trail-lines').textContent).toBe(
        '[timing] +   0 ms   score asked for\n[timing] + 900 ms   engraver: file read',
      );
    });

    it('shows nothing where nothing was kept', async () => {
      const rig = createRig();
      await rig.view.initialize();

      expect(element('timing-trail').hidden).toBe(true);
    });

    it('keeps the timings while they are asked for, and not otherwise', async () => {
      const rig = createRig();
      await rig.view.initialize();
      vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const box = element<HTMLInputElement>('trace-the-start');
      const tick = (on: boolean): void => {
        box.checked = on;
        box.dispatchEvent(new Event('change', { bubbles: true }));
      };
      try {
        timeTheStart('score asked for');
        expect(rig.trail.kept).toEqual([]);

        tick(true);
        timeTheStart('score asked for');
        expect(rig.trail.kept.at(-1) ?? '').toContain('score asked for');

        tick(false);
        rig.trail.kept = [];
        timeTheStart('score asked for');
        expect(rig.trail.kept).toEqual([]);
      } finally {
        tick(false);
        vi.restoreAllMocks();
      }
    });
  });
});
