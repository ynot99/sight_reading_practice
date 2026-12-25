// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ManualClock } from '../../src/infrastructure/testing/ManualClock.js';
import { WebMidiAdapter } from '../../src/infrastructure/midi/WebMidiAdapter.js';
import { createRig, element, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the keyboard connected', () => {
  it('holds the pedal indicator still, whatever the pedal does', async () => {
    const rig = createRig();
    await rig.view.initialize();
    const pill = element('pedal-status');
    // Present from the first paint, so the header's wrap is decided once. It
    // used to be revealed on the first press, which widened the cluster and
    // dropped it below the title in the middle of playing.
    expect(pill.hidden).toBe(false);
    const shape = (): string => `${pill.textContent}|${pill.className}|${pill.hidden}`;
    const before = shape();

    rig.midi.pedal(true);
    // While it is *held*, not merely after: a class swapped down and back
    // would look unchanged from the far side of the press.
    const held = shape();
    rig.midi.pedal(false);

    expect(held).toBe(before);
    expect(shape()).toBe(before);
  });

  it('shows the pedal even with the monitor turned off', async () => {
    // Reported from the page: the light never came on. It was being lit
    // inside the handler that sounds his notes, *after* the check for whether
    // to sound them - and a reader whose keyboard has its own sound turns
    // that off, which is the whole point of the setting. That the pedal was
    // heard is not part of hearing the notes.
    const rig = createRig();
    await rig.view.initialize();
    const monitor = element<HTMLInputElement>('audio-feedback');
    monitor.checked = false;
    monitor.dispatchEvent(new Event('change'));

    rig.midi.pedal(true);

    expect(element('pedal-status').dataset['down']).toBe('true');
    // The dampers of the instrument *we* sound are a different question, and
    // they rightly follow the monitor.
    expect(rig.sustain.sustained).toBe(false);
  });

  it('sends the sustain pedal to the instrument and shows it', async () => {
    const rig = createRig();
    await rig.view.initialize();

    rig.midi.pedal(true);

    expect(rig.sustain.sustained).toBe(true);
    expect(element('pedal-status').dataset['down']).toBe('true');
    expect(element('pedal-status').getAttribute('aria-label')).toContain('down');
    const held = element('pedal-status').textContent;

    rig.midi.pedal(false);

    expect(rig.sustain.sustained).toBe(false);
    expect(element('pedal-status').dataset['down']).toBe('false');
    // The label is the same either way. It used to gain a word while the
    // pedal was held, and the header wraps: every press dropped the row
    // beneath it, several times a minute.
    expect(element('pedal-status').textContent).toBe(held);
  });

  it('reports the MIDI connection state', async () => {
    const { view, midi } = createRig();
    await view.initialize();
    await midi.connect();

    expect(element('midi-status').textContent).toBe('MIDI: connected');
    expect(element<HTMLSelectElement>('midi-input').options.length).toBeGreaterThan(1);
  });

  it('explains a browser that has no Web MIDI at all', async () => {
    const { view } = createRig(new WebMidiAdapter(null, new ManualClock()));
    await view.initialize();
    await Promise.resolve();

    expect(element('midi-status').textContent).toBe('MIDI: unsupported browser');
    const hint = element('midi-hint');
    expect(hint.hidden).toBe(false);
    expect(hint.textContent).toContain('Web MIDI Browser');
  });

  it('keeps the hint out of the way when MIDI works', async () => {
    const { view, midi } = createRig();
    await view.initialize();
    await midi.connect();

    expect(element('midi-hint').hidden).toBe(true);
  });
});
