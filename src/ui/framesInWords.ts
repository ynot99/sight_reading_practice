import { WAIT_MODE_ID } from '../application/modes/WaitMode.js';
import { NOTE_MODE_ID } from '../application/modes/NoteMode.js';
import { BAR_MODE_ID } from '../application/modes/BarMode.js';
import { FREE_PLAY_MODE_ID } from '../application/modes/FreePlayFrame.js';
import { LISTEN_MODE_ID } from '../application/modes/ListenFrame.js';
import { FLOW_MODE_ID } from '../application/modes/FlowMode.js';

/*
 * The frames a run may be played in, as the page names and draws them: in
 * the sheet they are chosen in, and beside a reading played in one.
 */

/** And what it is drawn as, one path each, the way the transport icons are. */
export const FRAME_ICON: Readonly<Record<string, string>> = {
  // Movement, and the line it stops at.
  [BAR_MODE_ID]: 'M3 11h9V7l6 5-6 5v-4H3v-2z M20 4h2v16h-2z',
  // Movement, and the note it stops at.
  [NOTE_MODE_ID]: 'M2 11h9V7l6 5-6 5v-4H2v-2z M20.5 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  [WAIT_MODE_ID]:
    'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm1 3v5.3l3.6 2.1-1 1.7L11 13.5V7h2z',
  [FLOW_MODE_ID]: 'M12 3h2l4 16H6L10 3h2zm-1 3-2.6 11h7.2L13 6h-2z M6 15h12v2H6z',
  [LISTEN_MODE_ID]: 'M4 9v6h4l5 4V5L8 9H4zm12-.5a4.5 4.5 0 0 1 0 7v-2a2.5 2.5 0 0 0 0-3v-2z',
  // Notes rising off a row of keys.
  [FREE_PLAY_MODE_ID]: 'M3 16h18v5H3z M5 6h3v8H5z M10.5 3h3v11h-3z M16 8h3v6h-3z',
};

/** What the button is called while it stands for each of them. */
export const FRAME_NAME: Readonly<Record<string, string>> = {
  [BAR_MODE_ID]: 'Wait each bar',
  [NOTE_MODE_ID]: 'Wait each note',
  [WAIT_MODE_ID]: 'Wait for me',
  [FLOW_MODE_ID]: 'Flow in time',
  [LISTEN_MODE_ID]: 'Listen to it',
  [FREE_PLAY_MODE_ID]: 'Free play',
};

/**
 * The short name each frame goes by on the page.
 *
 * Not the id: this ends up in a class and in the corner's mark, where a dot
 * in the middle of `mode.listen` would be two class names rather than one.
 */
export const FRAME_SLUG: Readonly<Record<string, string>> = {
  [BAR_MODE_ID]: 'bar',
  [NOTE_MODE_ID]: 'note',
  [WAIT_MODE_ID]: 'wait',
  [FLOW_MODE_ID]: 'flow',
  [LISTEN_MODE_ID]: 'listen',
  [FREE_PLAY_MODE_ID]: 'free',
};
