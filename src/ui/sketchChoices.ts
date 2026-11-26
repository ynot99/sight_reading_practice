/*
 * What a sketch may be set to, offered alike by the drawer and by the sheet
 * of a beat: its paces, its metres and the dynamics of its notes.
 */
import type { DynamicLevel } from '../domain/model/Exercise.js';

/** The paces a sketch may be set to, in crotchets a minute: those a metronome offers. */
export const SLOWEST_SKETCH_BPM = 20;
export const FASTEST_SKETCH_BPM = 400;

/** The metres a sketch may be written in: the simple and compound ones a pianist meets. */
export const SKETCH_METRES = ['2/4', '3/4', '4/4', '5/4', '6/4', '2/2', '3/2', '3/8', '5/8', '6/8', '7/8', '9/8', '12/8'] as const;

/**
 * The marks a sketch's notes can be set to, quietest first: the six the
 * ladder's highest grades write, which are what a piano piece is mostly
 * marked in. Struck as the importer plays a score marked so.
 */
export const DYNAMICS_OFFERED: readonly DynamicLevel[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];
