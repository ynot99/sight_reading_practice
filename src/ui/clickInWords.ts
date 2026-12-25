import type { ChosenClickWhen, ClickPattern } from '../application/ports/IMetronome.js';

/*
 * What the click may be set to, as the page names it: in the lists it is
 * chosen from, and on the button that says what it is set to.
 */

export const CLICK_LABELS: Readonly<Record<ClickPattern, string>> = {
  downbeat: 'First beat of the bar',
  pulse: 'Every beat',
  division: 'Every half beat',
  subdivision: 'Every quarter beat',
  notes: 'The notes',
};

export const CLICK_WHEN_LABELS: Readonly<Record<ChosenClickWhen, string>> = {
  always: 'All the way through',
  'with-my-bars': 'With me, bar by bar',
  'with-me': 'With me, beat by beat',
  'count-in-only': 'Only the count-in',
  'cycle-1': '1 bar on, 1 off',
  'cycle-2': '2 bars on, 2 off',
  'cycle-4': '4 bars on, 4 off',
};
