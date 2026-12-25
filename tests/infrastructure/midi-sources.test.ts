import { describe, expect, it, onTestFinished, vi } from 'vitest';
import type { MidiEvent } from '../../src/application/ports/IMidiSource.js';
import { CompositeMidiSource, ONE_PRESS_MS } from '../../src/infrastructure/midi/CompositeMidiSource.js';
import {
  ComputerKeyboardMidiSource,
  type KeyboardEventLike,
  type KeyboardTarget,
} from '../../src/infrastructure/midi/ComputerKeyboardMidiSource.js';
import { isTypedInto } from '../../src/shared/typedInto.js';
import { ManualClock } from '../../src/infrastructure/testing/ManualClock.js';
import { ScreenKeysMidiSource } from '../../src/infrastructure/midi/ScreenKeysMidiSource.js';
import { MockMidiAdapter } from '../../src/infrastructure/testing/MockMidiAdapter.js';

type KeyListener = (event: KeyboardEventLike) => void;

class FakeKeyboardTarget implements KeyboardTarget {
  private readonly listeners = new Map<string, Set<KeyListener>>();

  addEventListener(type: 'keydown' | 'keyup', listener: KeyListener): void {
    const bucket = this.listeners.get(type) ?? new Set<KeyListener>();
    bucket.add(listener);
    this.listeners.set(type, bucket);
  }

  removeEventListener(type: 'keydown' | 'keyup', listener: KeyListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  get listenerCount(): number {
    return [...this.listeners.values()].reduce((total, bucket) => total + bucket.size, 0);
  }

  private dispatch(type: 'keydown' | 'keyup', event: KeyboardEventLike): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
  }

  press(code: string, overrides: Partial<KeyboardEventLike> = {}): void {
    this.dispatch('keydown', {
      code,
      repeat: false,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      preventDefault: () => undefined,
      ...overrides,
    });
  }

  release(code: string, overrides: Partial<KeyboardEventLike> = {}): void {
    this.dispatch('keyup', {
      code,
      repeat: false,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      preventDefault: () => undefined,
      ...overrides,
    });
  }
}

describe('whether a key was typed into something', () => {
  it('counts what takes text', () => {
    expect(isTypedInto({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(isTypedInto({ tagName: 'INPUT', type: 'number' })).toBe(true);
    expect(isTypedInto({ tagName: 'INPUT', type: 'search' })).toBe(true);
    expect(isTypedInto({ tagName: 'TEXTAREA' })).toBe(true);
    // A letter jumps to an option, which is close enough to typing.
    expect(isTypedInto({ tagName: 'SELECT' })).toBe(true);
    expect(isTypedInto({ tagName: 'DIV', isContentEditable: true })).toBe(true);
  });

  it('does not count what a letter means nothing to', () => {
    // Each of these keeps the focus after a click, and counting them would
    // leave the keyboard dead until the reader thought to click elsewhere.
    expect(isTypedInto({ tagName: 'BUTTON' })).toBe(false);
    expect(isTypedInto({ tagName: 'INPUT', type: 'checkbox' })).toBe(false);
    expect(isTypedInto({ tagName: 'INPUT', type: 'radio' })).toBe(false);
    expect(isTypedInto({ tagName: 'INPUT', type: 'range' })).toBe(false);
    expect(isTypedInto({ tagName: 'DIV' })).toBe(false);
    expect(isTypedInto(null)).toBe(false);
    expect(isTypedInto(undefined)).toBe(false);
  });

  it('treats an input type it has never heard of as one that takes text', () => {
    // The list is of what to let through, that way round on purpose: an
    // unknown box should swallow a note rather than a name.
    expect(isTypedInto({ tagName: 'INPUT', type: 'something-new' })).toBe(true);
    expect(isTypedInto({ tagName: 'INPUT' })).toBe(true);
  });

  it('is not troubled by a type shouted at it', () => {
    expect(isTypedInto({ tagName: 'INPUT', type: 'CHECKBOX' })).toBe(false);
  });
});

describe('ComputerKeyboardMidiSource', () => {
  function setup(): {
    target: FakeKeyboardTarget;
    source: ComputerKeyboardMidiSource;
    clock: ManualClock;
    events: MidiEvent[];
  } {
    const target = new FakeKeyboardTarget();
    const clock = new ManualClock(100);
    const source = new ComputerKeyboardMidiSource(target, clock);
    const events: MidiEvent[] = [];
    source.subscribe((event) => events.push(event));
    return { target, source, clock, events };
  }

  it('maps the keyboard onto MIDI notes once enabled', () => {
    const { target, source, events } = setup();
    source.enable();

    target.press('KeyZ');
    target.press('KeyX');

    expect(events).toEqual([
      { type: 'noteon', midi: 48, velocity: 0.7, timestampMs: 100, sourceId: 'computer-keyboard' },
      { type: 'noteon', midi: 50, velocity: 0.7, timestampMs: 100, sourceId: 'computer-keyboard' },
    ]);
  });

  it('stamps a key with when it moved, not with when it was heard', () => {
    // Heard 300 ms after the key went down - the page creating its audio
    // device in the same keydown, before this hears of it - and the press
    // and its letting go both put back to the moment of the key.
    const { target, source, clock, events } = setup();
    source.enable();
    clock.set(5_000);
    const page = vi.spyOn(performance, 'now').mockReturnValue(60_000);
    onTestFinished(() => page.mockRestore());

    target.press('KeyZ', { timeStamp: 60_000 - 300 });
    target.release('KeyZ', { timeStamp: 60_000 - 120 });

    expect(events.map((event) => event.timestampMs)).toEqual([4_700, 4_880]);
  });

  it('stamps a key when it is heard where its event says no moment of the page', () => {
    // None, nought, or one on another timeline - ahead of the page's own, as
    // a stamp in milliseconds since 1970 is.
    const { target, source, clock, events } = setup();
    source.enable();
    clock.set(5_000);
    const page = vi.spyOn(performance, 'now').mockReturnValue(60_000);
    onTestFinished(() => page.mockRestore());

    target.press('KeyZ');
    target.press('KeyX', { timeStamp: 0 });
    target.press('KeyC', { timeStamp: Date.now() });
    expect(events.map((event) => event.timestampMs)).toEqual([5_000, 5_000, 5_000]);
  });

  it('emits nothing before being enabled', () => {
    const { target, events } = setup();
    target.press('KeyZ');
    expect(events).toEqual([]);
  });

  it('suppresses auto-repeat and modifier combinations', () => {
    const { target, source, events } = setup();
    source.enable();

    target.press('KeyZ', { repeat: true });
    target.press('KeyX', { ctrlKey: true });
    target.press('KeyC', { metaKey: true });

    expect(events).toEqual([]);
  });

  it('ignores keys that are not part of the layout', () => {
    const { target, source, events } = setup();
    source.enable();
    target.press('Escape');
    expect(events).toEqual([]);
  });

  it('emits a note off when the key is released, and only then', () => {
    const { target, source, clock, events } = setup();
    source.enable();

    target.press('KeyZ');
    target.press('KeyZ');
    clock.set(400);
    target.release('KeyZ');
    target.release('KeyZ');

    expect(events).toHaveLength(2);
    expect(events[1]).toEqual({
      type: 'noteoff',
      midi: 48,
      timestampMs: 400,
      sourceId: 'computer-keyboard',
    });
  });

  it('plays nothing while the reader is typing, and swallows nothing either', () => {
    // Nearly every letter and digit here is a note, and the ones it takes it
    // takes with `preventDefault` - so a name typed into a box came out as a
    // tune with most of its characters missing. His: "щоб клавіатура не грала
    // піаніно коли я щось вводжу в input? Бо піаніно перехоплює event".
    const { target, source, events } = setup();
    source.enable();
    let swallowed = 0;

    target.press('KeyZ', {
      target: { tagName: 'INPUT', type: 'text' },
      preventDefault: () => {
        swallowed += 1;
      },
    });

    expect(events).toEqual([]);
    expect(swallowed).toBe(0);
  });

  it('goes on playing with a button or a tick box holding the focus', () => {
    // The question the space bar asks counts a focused button, because space
    // presses buttons. This one must not, or the keyboard would go dead the
    // moment Start was pressed with a mouse and the focus stayed on it.
    const { target, source, events } = setup();
    source.enable();

    target.press('KeyZ', { target: { tagName: 'BUTTON' } });
    target.press('KeyX', { target: { tagName: 'INPUT', type: 'checkbox' } });

    expect(events.map((event) => ('midi' in event ? event.midi : null))).toEqual([48, 50]);
  });

  it('lets a note go wherever the reader has got to since pressing it', () => {
    // Begun on the page and released after a box was clicked. Asked about the
    // focus on the way up as well, this note would never be released at all.
    const { target, source, events } = setup();
    source.enable();
    target.press('KeyZ');

    target.release('KeyZ', { target: { tagName: 'INPUT', type: 'text' } });

    expect(events.map((event) => event.type)).toEqual(['noteon', 'noteoff']);
  });

  it('honours a custom base octave', () => {
    const target = new FakeKeyboardTarget();
    const source = new ComputerKeyboardMidiSource(target, new ManualClock(), { baseMidi: 60 });
    const events: MidiEvent[] = [];
    source.subscribe((event) => events.push(event));
    source.enable();

    target.press('KeyZ');
    const first = events[0];
    expect(first !== undefined && 'midi' in first ? first.midi : null).toBe(60);
  });

  it('detaches its listeners when disabled', () => {
    const { target, source, events } = setup();
    source.enable();
    expect(target.listenerCount).toBe(2);
    expect(source.isEnabled).toBe(true);

    source.disable();
    expect(target.listenerCount).toBe(0);
    target.press('KeyZ');
    expect(events).toEqual([]);

    // Enabling twice must not attach duplicate listeners.
    source.enable();
    source.enable();
    expect(target.listenerCount).toBe(2);
  });

  describe('as pads', () => {
    function withPads(inUse = true): ReturnType<typeof setup> & {
      struck: [number, number, number][];
      letGo: [number, number][];
      use: (now: boolean) => void;
    } {
      const rig = setup();
      const struck: [number, number, number][] = [];
      const letGo: [number, number][] = [];
      let using = inUse;
      rig.source.strikeThePadsWith({
        inUse: () => using,
        strike: (pad, velocity, atMs) => struck.push([pad, velocity, atMs]),
        letGo: (pad, atMs) => letGo.push([pad, atMs]),
      });
      rig.source.enable();
      return {
        ...rig,
        struck,
        letGo,
        use: (now) => {
          using = now;
        },
      };
    }

    it('strikes a pad by each letter of the top row and the bottom one, the two rows the same pads', () => {
      const { target, struck, events, clock } = withPads();
      clock.set(250);
      let swallowed = 0;
      const top = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO'];
      const bottom = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period'];
      for (const code of [...top, ...bottom]) {
        target.press(code, {
          preventDefault: () => {
            swallowed += 1;
          },
        });
      }

      expect(struck).toEqual([...top, ...bottom].map((_, index) => [index % 9, 0.7, 250]));
      // Taken by the pads, the keys are no notes and nothing else's.
      expect(swallowed).toBe(18);
      expect(events).toEqual([]);
    });

    it('strikes nothing, and says no note, by a key that is no pad - a digit sharp among them', () => {
      const { target, struck, events } = withPads();

      target.press('Digit2');
      target.press('KeyP');

      expect([struck, events]).toEqual([[], []]);
    });

    it('strikes none while typing, by a held key repeating, or with a modifier', () => {
      const { target, struck } = withPads();

      target.press('KeyQ', { target: { tagName: 'INPUT', type: 'text' } });
      target.press('KeyQ', { repeat: true });
      target.press('KeyQ', { ctrlKey: true });

      expect(struck).toEqual([]);
    });

    it('says notes again while the pads are not in use, and lets go as a note a key pressed as one', () => {
      const { target, struck, events, use } = withPads(false);

      target.press('KeyZ');
      use(true);
      target.release('KeyZ');
      target.press('KeyX');
      use(false);
      target.release('KeyX');

      expect(events.map((event) => [event.type, 'midi' in event ? event.midi : null])).toEqual([
        ['noteon', 48],
        ['noteoff', 48],
      ]);
      expect(struck.map(([pad]) => pad)).toEqual([1]);
    });

    it('lets a pad go as its key comes up, once, to what struck it whatever the keys are now', () => {
      const { target, source, struck, letGo, events, clock, use } = withPads();
      target.press('KeyQ');
      target.press('KeyQ');
      clock.set(400);
      target.release('KeyQ');
      target.release('KeyQ');
      target.press('KeyW');
      use(false);
      clock.set(600);
      target.release('KeyW');
      // Down as the pads are taken away or given to another, let go of on what struck it.
      use(true);
      target.press('KeyE');
      source.strikeThePadsWith(null);
      target.release('KeyE');
      const others: number[] = [];
      source.strikeThePadsWith({ inUse: () => true, strike: () => undefined, letGo: (pad) => others.push(pad) });
      target.release('KeyR');
      source.strikeThePadsWith({
        inUse: () => true,
        strike: (pad, velocity, atMs) => struck.push([pad, velocity, atMs]),
        letGo: (pad, atMs) => letGo.push([pad, atMs]),
      });
      target.press('KeyR');
      source.strikeThePadsWith({ inUse: () => true, strike: () => undefined, letGo: (pad) => others.push(pad) });
      target.release('KeyR');

      expect(struck.map(([pad]) => pad)).toEqual([0, 1, 2, 3]);
      expect(letGo).toEqual([
        [0, 400],
        [1, 600],
        [2, 600],
        [3, 600],
      ]);
      expect(others).toEqual([]);
      expect(events).toEqual([]);
    });

    it('forgets the pads down when it is switched off, so a key is a pad again once it is back', () => {
      const { target, source, struck } = withPads();
      target.press('KeyQ');
      source.disable();
      source.enable();
      target.press('KeyQ');

      expect(struck.map(([pad]) => pad)).toEqual([0, 0]);
    });

    it('gives the keys back to the notes when the pads are taken away', () => {
      const { target, source, struck, events } = withPads();
      source.strikeThePadsWith(null);

      target.press('KeyZ');

      expect(struck).toEqual([]);
      expect(events.map((event) => event.type)).toEqual(['noteon']);
    });
  });
});

describe('ScreenKeysMidiSource', () => {
  it('sounds a key touched on the screen, at the moment it is touched, and lets it go once', () => {
    const clock = new ManualClock(500);
    const keys = new ScreenKeysMidiSource(clock);
    const heard: MidiEvent[] = [];
    keys.subscribe((event) => heard.push(event));

    keys.press(60);
    // A second finger on a key already down is the same press.
    keys.press(60);
    clock.advance(250);
    keys.release(60);
    // And a key never pressed has nothing to let go of.
    keys.release(60);
    keys.release(62);

    expect(heard).toEqual([
      { type: 'noteon', midi: 60, velocity: 0.7, timestampMs: 500, sourceId: 'screen-keys' },
      { type: 'noteoff', midi: 60, timestampMs: 750, sourceId: 'screen-keys' },
    ]);
  });

  it('lets every key still down go at once', () => {
    const keys = new ScreenKeysMidiSource(new ManualClock());
    const heard: MidiEvent[] = [];
    keys.subscribe((event) => heard.push(event));
    keys.press(60);
    keys.press(64);
    keys.release(60);

    keys.releaseAll();
    keys.releaseAll();

    expect(heard.map((event) => [event.type, 'midi' in event ? event.midi : null])).toEqual([
      ['noteon', 60],
      ['noteon', 64],
      ['noteoff', 60],
      ['noteoff', 64],
    ]);
  });
});

describe('CompositeMidiSource', () => {
  it('merges the streams of every source', () => {
    const first = new MockMidiAdapter({ sourceId: 'first' });
    const second = new MockMidiAdapter({ sourceId: 'second' });
    const composite = new CompositeMidiSource([first, second]);
    const events: MidiEvent[] = [];

    const unsubscribe = composite.subscribe((event) => events.push(event));
    first.noteOn(60, 1);
    second.noteOn(62, 2);

    expect(events.map((event) => event.sourceId)).toEqual(['first', 'second']);

    unsubscribe();
    first.noteOn(64, 3);
    expect(events).toHaveLength(2);
  });
});

describe('one press arriving by two ways', () => {
  function twoWays(): { first: MockMidiAdapter; second: MockMidiAdapter; heard: MidiEvent[] } {
    const first = new MockMidiAdapter({ sourceId: 'keyboard' });
    const second = new MockMidiAdapter({ sourceId: 'the same keyboard' });
    const heard: MidiEvent[] = [];
    new CompositeMidiSource([first, second]).subscribe((event) => heard.push(event));
    return { first, second, heard };
  }

  it('is heard once', () => {
    // A keyboard connected twice over, or listed as two inputs: a second
    // strike counts as an extra note, and this is not one.
    const { first, second, heard } = twoWays();

    first.noteOn(60, 1000);
    second.noteOn(60, 1012);
    // One of the two ways can be tens of milliseconds behind the other.
    first.noteOn(64, 2000);
    second.noteOn(64, 2045);

    expect(heard.filter((event) => event.type === 'noteon')).toHaveLength(2);
  });

  it('still lets a key struck again be heard, once it could have risen', () => {
    const { first, heard } = twoWays();

    first.noteOn(60, 1000);
    first.noteOff(60, 1030);
    first.noteOn(60, 1000 + ONE_PRESS_MS);
    // Sixteenths repeated on one key at 250 to the minute, faster than
    // anyone repeats a key, are sixty milliseconds apart.
    first.noteOff(60, 1080);
    first.noteOn(60, 1000 + ONE_PRESS_MS + 60);

    expect(heard.filter((event) => event.type === 'noteon')).toHaveLength(3);
  });

  it('hears every key of a chord struck together', () => {
    const { first, heard } = twoWays();

    first.noteOn(60, 1000);
    first.noteOn(64, 1000);
    first.noteOn(67, 1001);

    expect(heard.map((event) => (event.type === 'noteon' ? event.midi : null))).toEqual([60, 64, 67]);
  });
});

describe('MockMidiAdapter', () => {
  it('timestamps events from the injected clock', () => {
    const clock = new ManualClock(1000);
    const adapter = new MockMidiAdapter({ clock });
    const events: MidiEvent[] = [];
    adapter.subscribe((event) => events.push(event));

    adapter.noteOn(60);
    clock.advance(250);
    adapter.noteOff(60);

    expect(events.map((event) => event.timestampMs)).toEqual([1000, 1250]);
    expect(adapter.emitted).toHaveLength(2);
  });

  it('spreads a chord over the requested interval', () => {
    const adapter = new MockMidiAdapter();
    const events: MidiEvent[] = [];
    adapter.subscribe((event) => events.push(event));

    adapter.playChord([60, 64, 67], 100, 15);

    expect(events.map((event) => event.timestampMs)).toEqual([100, 115, 130]);
    expect(events.every((event) => event.type === 'noteon')).toBe(true);
  });

  it('plays and releases a single note at one instant', () => {
    const adapter = new MockMidiAdapter();
    const events: MidiEvent[] = [];
    adapter.subscribe((event) => events.push(event));

    adapter.play(60, 42);
    adapter.releaseChord([60], 60);

    expect(events.map((event) => `${event.type}@${event.timestampMs}`)).toEqual([
      'noteon@42',
      'noteoff@42',
      'noteoff@60',
    ]);
  });

  it('implements the connection and directory ports', async () => {
    const adapter = new MockMidiAdapter();
    const onInputs = vi.fn();
    adapter.onInputsChanged(onInputs);

    expect(await adapter.connect()).toBe('connected');
    expect(adapter.inputs()).toHaveLength(1);

    adapter.selectInput('mock-1');
    expect(adapter.selectedInputId).toBe('mock-1');

    adapter.setInputs([]);
    expect(onInputs).toHaveBeenCalledWith([]);

    await adapter.disconnect();
    expect(adapter.status).toBe('idle');
  });
});
