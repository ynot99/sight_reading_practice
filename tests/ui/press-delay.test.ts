// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { FLOW_MODE_ID } from '../../src/application/modes/FlowMode.js';
import { WaitMode } from '../../src/application/modes/WaitMode.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { isRealTendency, middle, spreadAround } from '../../src/ui/pressDelay.js';
import { mountRealMarkup, createRig, element, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('the delay of a press', () => {
  describe('the middle of a run, rather than its average', () => {
    it('ignores a handful of readings that were a second out', () => {
      // A run as it was measured: its opening presses stamped by a clock that
      // had not been set right yet, a whole second wrong.
      // Averaged with the rest they gave three hundred and seventy against a
      // truth of a hundred and twenty.
      const run = [1149, 1144, 1133, 1122, 128, 120, 119, 122, 104, 124, 153, 129, 122, 96, 109, 68];

      expect(Math.round(middle(run))).toBe(123);
      const average = run.reduce((sum, each) => sum + each, 0) / run.length;
      expect(Math.round(average)).toBe(371);
    });

    it('measures the scatter the same way, so a few wild ones cannot hide it', () => {
      const steady = [118, 120, 122, 119, 121, 123, 117, 120];
      const withWildOnes = [...steady, 1149, 1144];

      // A standard deviation would be hundreds here; this stays near the truth.
      expect(spreadAround(withWildOnes)).toBeLessThan(20);
      expect(isRealTendency(middle(withWildOnes), spreadAround(withWildOnes), 10)).toBe(true);
    });

    it('is the plain middle when nothing is wild', () => {
      expect(middle([1, 2, 3])).toBe(2);
      expect(middle([1, 2, 3, 4])).toBe(2.5);
      expect(middle([])).toBe(0);
    });
  });

  describe('telling a tendency from a scatter', () => {
    it('calls a steady offset real, however wide the presses were spread', () => {
      // The rule this replaces asked for the scatter to be smaller than the
      // average, which is far too strict for reading at sight: a tenth of a
      // second either side is a good performance, and it hid a real ninety
      // milliseconds of delay behind ordinary human unevenness.
      expect(isRealTendency(90, 95, 16)).toBe(true);
    });

    it('is surer of an average the more presses went into it', () => {
      // The whole reason a run is worth more than one press.
      expect(isRealTendency(30, 90, 4)).toBe(false);
      expect(isRealTendency(30, 90, 64)).toBe(true);
    });

    it('will not call nothing something', () => {
      expect(isRealTendency(2, 90, 32)).toBe(false);
      expect(isRealTendency(90, 95, 1)).toBe(false);
    });

    it('answers a run that was simply on time with a no', () => {
      expect(isRealTendency(0, 40, 32)).toBe(false);
    });
  });

  describe('measuring how long a press takes to arrive', () => {
    // Its own mount: this block sits outside the one the rest of the file
    // shares, and a rig with no page under it fails on the first element.
    it('loads a piece with nothing in it but the beat', async () => {
      // One note, on every beat, one hand: whatever is left between the click
      // and the press is the journey, because the reader has been given
      // nothing else to get wrong.
      const rig = createRig();
      await rig.view.initialize();

      element<HTMLButtonElement>('latency-test').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const exercise = rig.runtime.controller.currentExercise;
      expect(exercise?.title).toBe('Measuring the delay');
      expect(exercise?.staves).toHaveLength(1);
      const pitches = (exercise?.staves[0]?.measures ?? []).flatMap((measure) =>
        measure.entries.flatMap((entry) => (entry.kind === 'note' ? entry.pitches : [])),
      );
      expect(pitches).toHaveLength(16);
      expect(new Set(pitches.map((pitch) => pitch.toString()))).toEqual(new Set(['C4']));
    });

    it('sets what the measurement needs, and says that it did', async () => {
      // They are the reader's settings and they will find them changed.
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.controller.updateSettings({
        modeId: new WaitMode().id,
        clickOn: false,
        countInBars: 0,
      });

      element<HTMLButtonElement>('latency-test').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(rig.runtime.controller.settings.modeId).toBe(FLOW_MODE_ID);
      expect(rig.runtime.controller.settings.clickWhen).toBe('always');
      expect(rig.runtime.controller.settings.countInBars).toBeGreaterThan(0);
      expect(element('latency-description').textContent).toContain('every click');
    });

    it('offers what the calibration run measured, and applies it', async () => {
      // The reader's own path: press the test button, play the piece a little
      // behind the beat, and ask for the number back.
      const rig = createRig();
      await rig.view.initialize();
      // Repeat left on, which is a thing a reader does and a thing that used to
      // take the measurement away: the finished run was replaced by a fresh one
      // before they could press the button, and the button then did nothing.
      rig.runtime.controller.updateSettings({ repeatRange: true });
      element<HTMLButtonElement>('latency-test').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const session = rig.runtime.controller.start();
      expect(session).not.toBeNull();
      // One bar of count-in at 80 bpm, one tick to the beat.
      rig.metronome.advanceSubdivisions(4);

      for (let beat = 0; beat < 16; beat += 1) {
        rig.metronome.advanceSubdivisions(1);
        rig.clock.set(rig.clock.now() + 120);
        rig.midi.noteOn(60, rig.clock.now());
        rig.clock.set(rig.clock.now() - 120);
      }
      rig.metronome.advanceSubdivisions(2);

      expect(session?.status).toBe('completed');
      expect(session?.report?.timing.deviations.length).toBeGreaterThanOrEqual(8);
      await new Promise((resolve) => setTimeout(resolve, 0));
      const button = element<HTMLButtonElement>('latency-measure');
      expect(button.disabled).toBe(false);

      button.click();

      expect(rig.runtime.controller.settings.inputLatencyMs).toBe(120);
    });

    it('settles in one press, because what is measured is what is left over', async () => {
      // A run measures the residue after the delay already set, so the two add.
      // Replacing one with the other threw the answer away each time it was
      // found: pressing repeatedly went 0, 120, -100, 105, -90, 95, converging
      // by the reader's patience rather than by arithmetic.
      const rig = createRig();
      await rig.view.initialize();
      rig.runtime.controller.updateSettings({ inputLatencyMs: 80 });
      element<HTMLButtonElement>('latency-test').click();
      await new Promise((resolve) => setTimeout(resolve, 0));

      const session = rig.runtime.controller.start();
      rig.metronome.advanceSubdivisions(4);
      for (let beat = 0; beat < 16; beat += 1) {
        rig.metronome.advanceSubdivisions(1);
        // A hundred and twenty milliseconds late on the wall clock, of which
        // eighty is already being taken off, so forty is left over.
        rig.clock.set(rig.clock.now() + 120);
        rig.midi.noteOn(60, rig.clock.now());
        rig.clock.set(rig.clock.now() - 120);
      }
      rig.metronome.advanceSubdivisions(2);
      expect(session?.status).toBe('completed');
      expect(element('latency-measure').textContent).toContain('120 ms');

      element<HTMLButtonElement>('latency-measure').click();

      // The whole of it in one press, not the leftover in place of the whole.
      expect(rig.runtime.controller.settings.inputLatencyMs).toBe(120);
    });

    it('remembers the delay across a visit, which is the point of measuring it', async () => {
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      first.runtime.controller.updateSettings({ inputLatencyMs: 300 });
      await Promise.resolve();

      mountRealMarkup();
      const second = createRig(undefined, store);
      await second.view.initialize();

      expect(second.runtime.controller.settings.inputLatencyMs).toBe(300);
      expect(element<HTMLInputElement>('latency').value).toBe('300');
    });

    it('judges a press by the delay a previous visit measured', async () => {
      // The whole point of keeping it: the number is no use unless the run that
      // comes after the reload is the one it corrects.
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      const slider = element<HTMLInputElement>('latency');
      slider.value = '300';
      slider.dispatchEvent(new Event('input'));
      await new Promise((resolve) => setTimeout(resolve, 0));

      mountRealMarkup();
      const rig = createRig(undefined, store);
      await rig.view.initialize();
      rig.runtime.controller.updateSettings({ modeId: FLOW_MODE_ID, countInBars: 0 });
      const session = rig.runtime.controller.start();
      const judged: (number | null)[] = [];
      session?.events.on('noteJudged', (event) => judged.push(event.deviationMs));
      rig.metronome.advanceSubdivisions(1);
      const due = session?.currentStep?.expectedMidi ?? [];
      expect(due.length).toBeGreaterThan(0);

      // Played three hundred milliseconds after the beat, which is exactly how
      // long this reader's keyboard takes to be heard about.
      rig.clock.set(rig.clock.now() + 300);
      for (const midi of due) {
        rig.midi.noteOn(midi, rig.clock.now());
      }

      expect(rig.runtime.controller.settings.inputLatencyMs).toBe(300);
      // Judged as dead on the beat, which is where the key actually went down.
      expect(judged[0]).toBe(0);
    });

    it('holds a delay past the old ceiling, since a wireless link can cost that much', async () => {
      // Three hundred was the first ceiling and a reader measured exactly that,
      // which is what a ceiling looks like from underneath.
      const store = new InMemorySettingsStore();
      const first = createRig(undefined, store);
      await first.view.initialize();
      first.runtime.controller.updateSettings({ inputLatencyMs: 480 });
      await Promise.resolve();

      mountRealMarkup();
      const second = createRig(undefined, store);
      await second.view.initialize();

      expect(second.runtime.controller.settings.inputLatencyMs).toBe(480);
    });
  });
});
