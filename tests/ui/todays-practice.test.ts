// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createRig, element, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('how long today has had, and the rest it asks for', () => {
  it('can be found and turned off before it has ever spoken', async () => {
    // Reported: he could not find the setting. It was only in the card,
    // and the card is only on the page once a rest has fallen due - so for
    // the first half hour there was nowhere to find it at all.
    const { view, runtime } = createRig();
    await view.initialize();
    const inSettings = element<HTMLSelectElement>('rest-every-settings');
    expect(inSettings.options.length).toBeGreaterThan(1);
    expect(inSettings.value).toBe(String(runtime.controller.settings.restEveryMinutes));

    inSettings.value = '0';
    inSettings.dispatchEvent(new Event('change'));

    expect(runtime.controller.settings.restEveryMinutes).toBe(0);
    // The two chairs are one value, so the card's own follows.
    expect(element<HTMLSelectElement>('rest-every').value).toBe('0');
  });

  it('offers a rest, and counts one down when it is taken', async () => {
    // His own idea. The card appears in the middle of the page, where
    // everything the page has to say is said, and the only thing it insists
    // on is being easy to put off.
    vi.useFakeTimers();
    try {
      const { view, runtime, midi } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ restEveryMinutes: 30 });
      expect(element('score-rest').hidden).toBe(true);

      // A note a minute: the timer counts the gaps between notes, and
      // anything shorter than a break is time at the keyboard.
      for (let at = 0; at <= 31 * 60_000; at += 60_000) {
        midi.noteOn(60, at);
      }

      expect(element('score-rest').hidden).toBe(false);
      expect(element('score-card').hidden).toBe(false);
      // Said the moment it fell due, which is at the half hour itself.
      expect(element('rest-heading').textContent).toContain('30 minutes');
      expect(element('rest-tip').textContent).not.toBe('');

      element<HTMLButtonElement>('rest-take').click();

      // The clock starts again at once - the rest has begun - and the ring
      // is what says how much of it is left.
      expect(runtime.controller.rests.sittingMs).toBe(0);
      expect(element('rest-ring').hasAttribute('hidden')).toBe(false);
      expect(element<HTMLButtonElement>('rest-take').hidden).toBe(true);

      vi.advanceTimersByTime(3 * 60_000 + 500);

      expect(element('score-rest').hidden).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lets go of the two notes that say a rest is over', async () => {
    // His report: with the recordings not downloaded the fallback tone
    // sounds, and "як почне грати - так і не завершиться". A synthesised
    // note is held until it is released - which is right for a key - and
    // the chime pressed two keys and released neither. A recording runs
    // out on its own, which is why only a reader without them heard it.
    vi.useFakeTimers();
    try {
      const { view, runtime, midi, instrument } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ restEveryMinutes: 30 });
      for (let at = 0; at <= 31 * 60_000; at += 60_000) {
        midi.noteOn(60, at);
      }
      element<HTMLButtonElement>('rest-take').click();

      vi.advanceTimersByTime(3 * 60_000 + 500);

      for (const note of [76, 83]) {
        const struck = instrument.played.find((sounded) => sounded.midi === note);
        const released = instrument.stopped.find((sounded) => sounded.midi === note);
        expect(struck, `note ${note} sounded`).toBeDefined();
        expect(released, `note ${note} released`).toBeDefined();
        // Both ends handed over at once, so there is no second timer to be
        // lost - or to outlive the view - with the note still sounding.
        expect(released?.atMs ?? 0).toBeGreaterThan(struck?.atMs ?? 0);
      }
      // Two notes, one after the other: that is what makes it a chime and
      // not a beep.
      const [first, second] = [76, 83].map(
        (note) => instrument.played.find((sounded) => sounded.midi === note)?.atMs ?? 0,
      );
      expect(second).toBeGreaterThan(first ?? 0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ends a rest without its chime when the music starts', async () => {
    // Back at the keys before the ring ran out: the card stood over the
    // music being read, and the chime sounded in the middle of it.
    vi.useFakeTimers();
    try {
      const { view, runtime, midi, instrument } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ restEveryMinutes: 30 });
      for (let at = 0; at <= 31 * 60_000; at += 60_000) {
        midi.noteOn(60, at);
      }
      element<HTMLButtonElement>('rest-take').click();

      element<HTMLButtonElement>('focus-play').click();

      expect(element('score-rest').hidden).toBe(true);
      element<HTMLButtonElement>('focus-stop').click();
      vi.advanceTimersByTime(3 * 60_000 + 500);
      expect(instrument.played.filter((sounded) => sounded.midi === 83)).toEqual([]);
      expect(element('score-rest').hidden).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('takes playing as "not now" to a rest only offered, and puts it off', async () => {
    vi.useFakeTimers();
    try {
      const { view, runtime, midi } = createRig();
      await view.initialize();
      runtime.controller.updateSettings({ restEveryMinutes: 30 });
      for (let at = 0; at <= 31 * 60_000; at += 60_000) {
        midi.noteOn(60, at);
      }
      expect(element('score-rest').hidden).toBe(false);

      element<HTMLButtonElement>('focus-play').click();

      expect(element('score-rest').hidden).toBe(true);
      // Put off, not left owed: an owed rest stops a repeat coming round.
      expect(runtime.controller.rests.isOwed).toBe(false);
      // Nor taken: the time at the keys is still counted.
      expect(runtime.controller.rests.sittingMs).toBeGreaterThan(30 * 60_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it('puts it off by the number on the button that was pressed', async () => {
    // His: "later" is not one answer but a length, so the card says three
    // of them. The number on the button is what the reader is choosing, and
    // it has to be what they get.
    const { view, runtime, midi } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ restEveryMinutes: 30 });
    const said: number[] = [];
    runtime.controller.events.on('restDue', ({ sittingMs }) => {
      said.push(sittingMs);
    });
    for (let at = 0; at <= 31 * 60_000; at += 60_000) {
      midi.noteOn(60, at);
    }
    expect(said).toHaveLength(1);

    element<HTMLButtonElement>('rest-snooze-1').click();

    expect(element('score-rest').hidden).toBe(true);
    midi.noteOn(60, 31.5 * 60_000);
    expect(said).toHaveLength(1);
    midi.noteOn(60, 32.5 * 60_000);
    expect(said).toHaveLength(2);
  });

  it('lets the reader put it off without losing the hour they have played', async () => {
    const { view, runtime, midi } = createRig();
    await view.initialize();
    runtime.controller.updateSettings({ restEveryMinutes: 30 });
    for (let at = 0; at <= 31 * 60_000; at += 60_000) {
      midi.noteOn(60, at);
    }

    element<HTMLButtonElement>('rest-later').click();

    expect(element('score-rest').hidden).toBe(true);
    expect(runtime.controller.rests.sittingMs).toBeGreaterThanOrEqual(30 * 60_000);
  });

  describe('how long today has had', () => {
    it('counts the time the page is in front of the reader', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 8, 6, 10, 0, 0));
      try {
        const rig = createRig();
        await rig.view.initialize();

        await vi.advanceTimersByTimeAsync(60_000);

        // Wall clock, and only while the page is on screen: this is the
        // question "have I practised today", not the one the rest reminder
        // asks about hands.
        expect(rig.runtime.timeToday.msOn(Date.now())).toBeGreaterThanOrEqual(55_000);
        expect(element('score-today').hidden).toBe(false);
        expect(element('score-today').textContent).toContain('1 min');
      } finally {
        vi.useRealTimers();
      }
    });

    it('shows the week, and the run of days, beside it', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 8, 6, 10, 0, 0));
      try {
        const rig = createRig();
        // Two days already behind him, so today makes three.
        rig.runtime.timeToday.add(new Date(2026, 8, 4, 10).getTime(), 20 * 60_000);
        rig.runtime.timeToday.add(new Date(2026, 8, 5, 10).getTime(), 20 * 60_000);
        await rig.view.initialize();

        await vi.advanceTimersByTimeAsync(70_000);

        expect(element('score-today').textContent).toContain('3 days in a row');
        const marks = element('score-week').querySelectorAll('span');
        expect(marks).toHaveLength(7);
        // The gaps say as much as the days: nothing before the fourth.
        expect(
          [...marks].map((mark) => mark.classList.contains('score__week-day--played')),
        ).toEqual([false, false, false, false, true, true, true]);
        expect([...marks].at(-1)?.classList.contains('score__week-day--today')).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it('says nothing about a run of one day', async () => {
      // Everybody who has ever opened this has a day, and a number that can
      // only say "1" says nothing at all.
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 8, 6, 10, 0, 0));
      try {
        const rig = createRig();
        await rig.view.initialize();

        await vi.advanceTimersByTimeAsync(70_000);

        expect(element('score-today').textContent).toContain('1 min');
        expect(element('score-today').textContent).not.toContain('in a row');
      } finally {
        vi.useRealTimers();
      }
    });

    it('stops while the page is away, and starts again on the way back', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 8, 6, 10, 0, 0));
      const visibility = vi.spyOn(document, 'visibilityState', 'get');
      try {
        const rig = createRig();
        await rig.view.initialize();
        await vi.advanceTimersByTimeAsync(30_000);
        const counted = rig.runtime.timeToday.msOn(Date.now());

        visibility.mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(10 * 60_000);

        // Ten minutes in another app is not ten minutes of practice.
        expect(rig.runtime.timeToday.msOn(Date.now())).toBeLessThanOrEqual(counted + 1_000);

        visibility.mockReturnValue('visible');
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(60_000);

        expect(rig.runtime.timeToday.msOn(Date.now())).toBeGreaterThan(counted + 50_000);
      } finally {
        visibility.mockRestore();
        vi.useRealTimers();
      }
    });

    it('does not count a machine that went to sleep with the page open', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 8, 6, 10, 0, 0));
      try {
        const rig = createRig();
        await rig.view.initialize();

        // One tick, but three hours between two readings of the clock.
        vi.setSystemTime(new Date(2026, 8, 6, 13, 0, 0));
        await vi.advanceTimersByTimeAsync(5_000);

        expect(rig.runtime.timeToday.msOn(Date.now())).toBeLessThan(60_000);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
