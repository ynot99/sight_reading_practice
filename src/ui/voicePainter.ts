import { VOICE_FRAME_MS } from '../domain/singing/VoiceFollower.js';
import type { RollViewport, Surface } from './rollPainter.js';

/**
 * A voice as it goes over the drawing: from a moment of it on, the row it is
 * at every `VOICE_FRAME_MS` - a part of one, since a voice slides between the
 * keys - and `null` where it is silent.
 */
export interface VoiceShown {
  readonly fromMs: number;
  readonly rows: readonly (number | null)[];
}

/** How wide the line is, in pixels, and how many rows between two moments of it are a leap and not a slide. */
const LINE_PX = 2;
const A_LEAP = 3;

/**
 * Paints a voice over the part of the grid a canvas covers, on what
 * `paintTheGrid` has just painted there: one line, broken where the voice
 * is, and where it leaps - drawn through a leap, it would be over notes
 * nobody sang.
 */
export function paintTheVoice(surface: Surface, voice: VoiceShown, view: RollViewport, ink: string): void {
  const paint = surface.getContext('2d');
  if (paint === null) {
    return;
  }
  const perMs = view.pxPerSecond / 1000;
  const x = (at: number): number => (voice.fromMs + at * VOICE_FRAME_MS) * perMs - view.scrolledPx;
  const first = Math.max(0, Math.floor((view.scrolledPx / perMs - voice.fromMs) / VOICE_FRAME_MS));
  const last = Math.min(voice.rows.length, Math.ceil(((view.scrolledPx + surface.clientWidth) / perMs - voice.fromMs) / VOICE_FRAME_MS) + 1);
  paint.strokeStyle = ink;
  paint.lineWidth = LINE_PX;
  paint.lineJoin = 'round';
  paint.beginPath();
  let before: number | null = null;
  for (let at = first; at < last; at += 1) {
    const row = voice.rows[at] ?? null;
    if (row !== null) {
      const y = (row + 0.5) * view.rowPx - view.scrolledDownPx;
      if (before === null || Math.abs(row - before) > A_LEAP) {
        paint.moveTo(x(at), y);
      } else {
        paint.lineTo(x(at), y);
      }
    }
    before = row;
  }
  paint.stroke();
}
