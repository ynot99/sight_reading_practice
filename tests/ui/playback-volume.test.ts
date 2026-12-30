// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { howLoudItIs } from '../../src/ui/playbackVolume.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { createRig, element, mountRealMarkup, onAFreshPage, pressListen } from '../support/theView.js';

onAFreshPage();

const slideTo = (percent: number): void => {
  const slider = element<HTMLInputElement>('playback-volume');
  slider.value = String(percent);
  slider.dispatchEvent(new Event('input', { bubbles: true }));
};

const pressOn = (id: string): void => {
  element(id).dispatchEvent(new Event('pointerdown', { bubbles: true }));
};

describe('how loud a playback is', () => {
  it('turns the piece down as it plays, and leaves the notes and the click as loud as they were', async () => {
    const rig = createRig();
    await rig.view.initialize();
    const notes = rig.instrumentVolume.volume;
    const click = rig.metronomeVolume.volume;
    expect(rig.playbackVolume.volume).toBe(1);
    await pressListen(rig.runtime.controller);

    slideTo(20);

    expect(rig.playbackVolume.volume).toBeCloseTo(0.2, 10);
    expect(rig.instrumentVolume.volume).toBe(notes);
    expect(rig.metronomeVolume.volume).toBe(click);
    expect(rig.runtime.controller.isListening).toBe(true);
    // Said where it is set, and on the speaker while the slider is away.
    expect(element<HTMLOutputElement>('playback-volume-value').value).toBe('20%');
    expect(element('listen-volume-button').title).toBe('Playback volume: 20% of the note sound');
    expect(element('listen-volume-button').getAttribute('aria-label')).toBe('Playback volume: 20% of the note sound');
  });

  it('keeps it on this device for the next visit, the notes moved in between and all', async () => {
    const store = new InMemorySettingsStore();
    const first = createRig(undefined, store);
    await first.view.initialize();
    slideTo(35);
    const notes = element<HTMLInputElement>('instrument-volume');
    notes.value = '80';
    notes.dispatchEvent(new Event('input'));

    mountRealMarkup();
    const second = createRig(undefined, store);
    await second.view.initialize();

    expect(element<HTMLInputElement>('playback-volume').value).toBe('35');
    expect(second.playbackVolume.volume).toBeCloseTo(0.35, 10);
    expect(second.instrumentVolume.volume).toBeCloseTo(0.8, 10);
  });

  it('opens its slider by a press of the speaker, and puts it away by another or by a press elsewhere', async () => {
    const rig = createRig();
    await rig.view.initialize();
    await pressListen(rig.runtime.controller);
    const speaker = element<HTMLButtonElement>('listen-volume-button');
    const open = (): readonly [string | undefined, string | null] => [
      element('listen-volume').dataset['open'],
      speaker.getAttribute('aria-expanded'),
    ];
    expect(open()).toEqual(['false', 'false']);

    speaker.click();
    expect(open()).toEqual(['true', 'true']);
    // The slider pressed is what it was opened for.
    pressOn('playback-volume');
    expect(open()).toEqual(['true', 'true']);
    speaker.click();
    expect(open()).toEqual(['false', 'false']);

    speaker.click();
    pressOn('listen-scrub');
    expect(open()).toEqual(['false', 'false']);
  });

  it('draws the speaker struck through at nothing, with one wave below half and two from there', async () => {
    const drawn = Array.from({ length: 21 }, (_, step) => howLoudItIs((step * 5) / 100));
    expect(drawn).toEqual([
      'silent',
      ...Array.from({ length: 9 }, () => 'quiet'),
      ...Array.from({ length: 11 }, () => 'loud'),
    ]);

    const rig = createRig();
    await rig.view.initialize();
    for (const [percent, loud] of [
      [0, 'silent'],
      [45, 'quiet'],
      [50, 'loud'],
    ] as const) {
      slideTo(percent);
      expect(element('listen-volume-button').dataset['loud']).toBe(loud);
    }
  });
});
