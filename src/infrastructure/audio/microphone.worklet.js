/*
 * Runs on the audio thread, where every sample of a microphone passes, and
 * hands them to the page in pieces, each with the moment of its first.
 *
 * Its text is loaded, not its address: see `WebMicrophone`.
 */

/** Enough for a piece every fiftieth of a second: a line drawn by them moves, and the page is not asked for more. */
const A_PIECE = 1024;

registerProcessor(
  'microphone',
  class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.piece = new Float32Array(A_PIECE);
      this.many = 0;
      this.at = 0;
      this.done = false;
      this.port.onmessage = () => {
        this.done = true;
      };
    }

    process([input]) {
      for (const sample of input[0] ?? []) {
        if (this.many === 0) {
          this.at = currentTime;
        }
        this.piece[this.many] = sample;
        this.many += 1;
        if (this.many === A_PIECE) {
          this.port.postMessage({ samples: this.piece.slice(), at: this.at });
          this.many = 0;
        }
      }
      // Asked for no longer, it is let go of; otherwise the browser would run it for ever.
      return !this.done;
    }
  },
);
