/*
 * Which hands a run asks for, as the page's switches turn them on and off
 * and as its keys are coloured by.
 */

/** Which stave is which hand, as the score numbers them. */
export const RIGHT_HAND_STAFF = 1;

export const LEFT_HAND_STAFF = 2;

/**
 * Which staves the run is asking for, as a set rather than as one answer.
 *
 * The setting holds one of three: both hands, or the number of the single
 * staff being read. Two switches need to know which of *them* are on, which
 * is the same fact said the other way round.
 */
export function handsPlaying(handStaff: number | null): number[] {
  return handStaff === null ? [RIGHT_HAND_STAFF, LEFT_HAND_STAFF] : [handStaff];
}

/**
 * The setting after one staff's switch has been pressed.
 *
 * Turning off the last hand still standing is read as "put them both back":
 * a run that asks for nothing is not a thing anyone means, and refusing the
 * press outright would leave a switch that sometimes does nothing with no
 * way of saying why.
 */
export function handsAfterToggling(handStaff: number | null, staffNumber: number): number | null {
  const playing = new Set(handsPlaying(handStaff));
  if (playing.has(staffNumber)) {
    playing.delete(staffNumber);
  } else {
    playing.add(staffNumber);
  }
  if (playing.size !== 1) {
    return null;
  }
  return [...playing][0] ?? null;
}

/**
 * The next answer to "which hand", cycling through all three.
 *
 * Both, then the left alone, then the right alone: one press narrows, and a
 * third gives the music back. A single button can carry that where three
 * would take a row the bar does not have.
 */
export function nextHand(current: number | null): number | null {
  if (current === null) {
    return LEFT_HAND_STAFF;
  }
  return current === LEFT_HAND_STAFF ? RIGHT_HAND_STAFF : null;
}
