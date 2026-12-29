import { describe, expect, it } from 'vitest';
import type { RollViewport } from '../../src/ui/rollPainter.js';
import { paintTheVoice } from '../../src/ui/voicePainter.js';
import { surface } from '../support/recordingCanvas.js';

const VIEW: RollViewport = { scrolledPx: 0, scrolledDownPx: 0, pxPerSecond: 100, rowPx: 10 };

describe('a voice painted over the drawing', () => {
  it('is a line where it goes, in the middle of the rows it is on, broken where the voice is and where it leaps', () => {
    const { surface: canvas, recorder: painted } = surface(400, 200);
    // A tenth of a second in: on the fourth row and sliding to the fifth, a breath, then a leap of an octave.
    paintTheVoice(canvas, { fromMs: 100, rows: [4, 4.5, null, 5, 17, 17] }, VIEW, 'voice');

    expect(painted.lines).toEqual([
      { ink: 'voice', fromX: 10, fromY: 45, toX: 11, toY: 50 },
      { ink: 'voice', fromX: 14, fromY: 175, toX: 15, toY: 175 },
    ]);
  });

  it('is painted only where the screen is, and moves with it', () => {
    const { surface: canvas, recorder: painted } = surface(100, 200);
    const rows = Array.from({ length: 1_000 }, () => 6);
    paintTheVoice(canvas, { fromMs: 0, rows }, { ...VIEW, scrolledPx: 500, scrolledDownPx: 20 }, 'voice');

    expect(painted.lines[0]).toEqual({ ink: 'voice', fromX: 0, fromY: 45, toX: 1, toY: 45 });
    expect(painted.lines.length).toBeGreaterThanOrEqual(100);
    expect(painted.lines.length).toBeLessThan(105);
  });
});
