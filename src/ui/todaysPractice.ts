import { TimeToday } from '../application/TimeToday.js';
import type { AppView } from './AppView.js';

/**
 * How often the time on the page is added up.
 *
 * Often enough that closing the tab loses only a few seconds, rarely enough
 * that it is nothing on a tablet's battery. Nothing is measured *by* this:
 * the gap between two readings of the clock is what is counted, so a slow
 * tick or a throttled one is still the right number of milliseconds.
 */
const TIME_TICK_MS = 5_000;

/** How many days the row of marks shows. */
const DAYS_IN_THE_ROW = 7;

/**
 * The most one tick may add, however long it has really been.
 *
 * A machine that went to sleep with the page open comes back with hours
 * between two readings of the clock, and none of them were practice. This is
 * the cheap half of noticing that nobody is there; the other half - a page on
 * screen that nobody is looking at - is a judgement worth making on its own.
 */
const TIME_TICK_CAP_MS = TIME_TICK_MS * 2;

/** How long a rest lasts, once the reader asks for one to be counted. */
const REST_LENGTH_MS = 3 * 60_000;

/** How long each of the rest's two notes sounds, and the gap between them. */
const CHIME_NOTE_MS = 900;

const CHIME_GAP_MS = 260;

/**
 * What to do with a rest, in his own words.
 *
 * Given in turn rather than at random, so the same one is not offered twice
 * running - a reminder that repeats itself is one that stops being read.
 */
const REST_TIPS: readonly string[] = [
  'Stand up and walk about for a minute.',
  'Shake your hands out, and let the wrists hang.',
  'Look at something far away for twenty seconds, and blink.',
  'Drink something.',
  'Rest your eyes instead: put the playback on and play along without reading.',
];

/**
 * A stretch of practice, in the words somebody would use for it.
 *
 * Minutes up to an hour and then hours and minutes: nobody says "94 minutes",
 * and the point of the number is to be taken in at a glance rather than read.
 */
function describeSitting(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  // Seconds under the first minute, so that a page just opened says what it
  // is counting instead of appearing out of nowhere a minute later.
  if (minutes < 1) {
    return `${Math.floor(ms / 1_000)} s`;
  }
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/**
 * What counting the day asks of the view: the runtime, which counts, its
 * elements, whether a run is going, and the drive told when the day has had
 * more.
 */
export type TheViewOfToday = Pick<
  AppView,
  | 'doc'
  | 'driveSyncing'
  | 'el'
  | 'listen'
  | 'runtime'
  | 'scorePage'
  | 'subscriptions'
  | 'syncControlsFromSettings'
  | 'transport'
>;

/**
 * How long today has had, and the rest it asks for: the time counted while the
 * page is on screen, said beside the week's seven marks where nothing is
 * running; and the reminder to stand up, put off, skipped or taken, with a
 * ring that thins away and a chime at its end.
 *
 * Kept here are the stretch being counted and the two timers, both let go of
 * as the view goes: see `letGo`.
 */
export class TodaysPractice {
  private readonly host: TheViewOfToday;
  private restTimer: ReturnType<typeof setTimeout> | null = null;
  /** The week as it was last drawn, so seven marks are not redrawn for nothing. */
  private weekShown: string | null = null;
  private timeTick: ReturnType<typeof setInterval> | null = null;
  /** When the stretch being counted began, or `null` while the page is away. */
  private timeCountedAtMs: number | null = null;
  /** Which tip to give next, so the same one is not given twice running. */
  private restTipAt = 0;

  constructor(host: TheViewOfToday) {
    this.host = host;
  }

  /**
   * Puts the reminder up, with one thing to do about it.
   *
   * The tips are his own: stand up, shake the hands out, look at something
   * far off, drink something - and one that is still practice, because a
   * break from *reading* is worth having on its own.
   */
  showTheRest(sittingMs: number): void {
    const minutes = Math.round(sittingMs / 60_000);
    this.host.el.restHeading.textContent =
      minutes >= 1 ? `You have been playing for ${minutes} minutes` : 'Time for a rest';
    this.host.el.restTip.textContent = REST_TIPS[this.restTipAt % REST_TIPS.length] ?? '';
    this.restTipAt += 1;
    this.host.el.restRing.setAttribute('hidden', '');
    this.host.el.restLeft.hidden = true;
    this.host.el.restTake.hidden = false;
    this.host.el.restLater.hidden = false;
    this.host.el.restSnooze.hidden = false;
    this.host.el.scoreRest.hidden = false;
    this.host.scorePage.syncCard();
  }

  /**
   * Counts the rest down, and says so when it is over.
   *
   * The ring is the whole of it - a border that thins away by itself, to be
   * glanced at from across the room with no number to read. The sound at the
   * end is what lets the reader stop watching it, which is rather the point
   * of a rest.
   */
  private takeTheRest(): void {
    this.host.runtime.controller.rests.taken();
    this.host.el.restTake.hidden = true;
    this.host.el.restLater.hidden = true;
    this.host.el.restSnooze.hidden = true;
    this.host.el.restRing.removeAttribute('hidden');
    this.host.el.restLeft.hidden = false;
    this.host.el.restLeft.value = `${Math.round(REST_LENGTH_MS / 60_000)} minutes`;
    // Restarted rather than merely set: an animation whose duration changes
    // does not begin again on its own.
    this.host.el.restRingArc.style.animation = 'none';
    void this.host.el.restRingArc.getBoundingClientRect();
    this.host.el.restRingArc.style.animation = `rest-ring-empties ${REST_LENGTH_MS}ms linear forwards`;
    if (this.restTimer !== null) {
      clearTimeout(this.restTimer);
    }
    this.restTimer = setTimeout(() => {
      this.restTimer = null;
      this.hideTheRest();
      this.chime();
    }, REST_LENGTH_MS);
  }

  /**
   * Two notes, so the reader can look away and still be told.
   *
   * Both ends of both notes are scheduled here, the way a playback schedules
   * every note it sounds. `play` is a key going down and `stop` is it coming
   * up: a note nobody releases is held, and the synthesised tone holds it for
   * ever. With the recordings decoded the buffer runs out on its own, which is
   * why the missing release went unnoticed until a reader who had not
   * downloaded them heard the fallback tone ring on past the rest, with
   * nothing left that would ever end it. Scheduling both ends also leaves no
   * timer to outlive the view.
   */
  private chime(): void {
    const at = this.host.runtime.clock.now();
    this.soundTheChime(76, 0.5, at);
    this.soundTheChime(83, 0.45, at + CHIME_GAP_MS);
  }

  private soundTheChime(midi: number, velocity: number, atMs: number): void {
    this.host.runtime.pitchPlayer.play(midi, velocity, atMs);
    this.host.runtime.pitchPlayer.stop(midi, atMs + CHIME_NOTE_MS);
  }

  /**
   * Ends the rest without a sound when the music starts.
   *
   * A reader who starts playing during a rest has come back to the keys
   * before the ring ran out. A chime in the middle of the music would only
   * report a rest that is already over. If the rest was offered and not yet
   * answered, starting to play means "not now", so it is put off and asked
   * again a few minutes later, as a snooze would. Left up, either card would
   * stand over the music being read.
   */
  putTheRestAwayForTheMusic(): void {
    if (this.host.el.scoreRest.hidden) {
      return;
    }
    if (this.restTimer === null) {
      this.host.runtime.controller.rests.putOff();
    } else {
      clearTimeout(this.restTimer);
      this.restTimer = null;
    }
    this.hideTheRest();
  }

  private hideTheRest(): void {
    this.host.el.scoreRest.hidden = true;
    this.host.el.restRing.setAttribute('hidden', '');
    this.host.el.restLeft.hidden = true;
    this.host.scorePage.syncCard();
  }

  /**
   * Counts the time this has been open, while it is actually on screen.
   *
   * Wall clock and not `IClock`: that one counts from an arbitrary zero for
   * measuring music, and "today" is a question about the calendar. The gap
   * between two readings is what is added, so a tick that came late - a
   * throttled tab, a busy machine - still contributes what it should.
   *
   * Stopped when the page goes away rather than counted and discarded later:
   * a tablet suspends timers when the reader leaves, so the stretch that
   * matters is the one ending at the moment they left.
   */
  countTheTime(): void {
    const tick = (): void => {
      const now = Date.now();
      const since = this.timeCountedAtMs;
      this.timeCountedAtMs = now;
      if (since === null || this.host.doc.visibilityState === 'hidden') {
        return;
      }
      this.host.runtime.timeToday.add(now, Math.min(now - since, TIME_TICK_CAP_MS));
      this.showToday();
    };

    this.timeCountedAtMs = this.host.doc.visibilityState === 'hidden' ? null : Date.now();
    this.timeTick = setInterval(tick, TIME_TICK_MS);

    const onVisibility = (): void => {
      // Both ways: the last stretch before leaving is counted, and coming
      // back starts a new one rather than swallowing the time away.
      tick();
      this.timeCountedAtMs = this.host.doc.visibilityState === 'hidden' ? null : Date.now();
      this.showToday();
    };
    this.host.doc.addEventListener('visibilitychange', onVisibility);
    this.host.subscriptions.push(() => {
      this.host.doc.removeEventListener('visibilitychange', onVisibility);
    });
    this.showToday();
  }

  /**
   * Says how long today has had, where nothing is running.
   *
   * Kept off the page during a run: what it is for is the moment between
   * runs, and a number over the music while it is being read is furniture.
   * Silent under a minute, since "0 min" is a reproach rather than a fact.
   */
  showToday(): void {
    const now = Date.now();
    const time = this.host.runtime.timeToday;
    const ms = time.msOn(now);
    const idle = !this.host.transport.isPlaying && !this.host.runtime.controller.isListening;
    this.host.el.scoreToday.hidden = ms <= 0 || !idle;
    this.host.driveSyncing.offerToSync();
    // A run of one day is not a run: everybody who has ever opened this has
    // a day, and a number that cannot say anything but "1" says nothing.
    const streak = time.streakEndingOn(now);
    this.host.el.scoreTodayText.value =
      streak > 1
        ? `Today ${describeSitting(ms)} · ${streak} days in a row`
        : `Today ${describeSitting(ms)}`;
    this.showTheWeek(time.lastDays(now, DAYS_IN_THE_ROW));
  }

  /**
   * The week, as seven marks.
   *
   * Redrawn only when it has actually changed: this runs on every tick of the
   * counter, and replacing seven elements every five seconds for the sake of
   * a day that turns over at midnight is work for nothing.
   */
  private showTheWeek(days: readonly { readonly day: string; readonly ms: number }[]): void {
    const shape = days.map((each) => (TimeToday.counts(each.ms) ? '1' : '0')).join('');
    if (shape === this.weekShown) {
      return;
    }
    this.weekShown = shape;
    this.host.el.scoreWeek.replaceChildren();
    for (const [at, each] of days.entries()) {
      const mark = this.host.doc.createElement('span');
      mark.className = 'score__week-day';
      if (TimeToday.counts(each.ms)) {
        mark.classList.add('score__week-day--played');
      }
      if (at === days.length - 1) {
        mark.classList.add('score__week-day--today');
      }
      this.host.el.scoreWeek.append(mark);
    }
    const played = days.filter((each) => TimeToday.counts(each.ms)).length;
    this.host.el.scoreWeek.setAttribute(
      'aria-label',
      `${played} of the last ${days.length} days practised`,
    );
  }

  /** Lets go of the counting and of the rest being counted down, as the view goes. */
  letGo(): void {
    if (this.restTimer !== null) {
      clearTimeout(this.restTimer);
      this.restTimer = null;
    }
    if (this.timeTick !== null) {
      clearInterval(this.timeTick);
      this.timeTick = null;
    }
  }

  /** Listens to the reminder: taken, skipped, put off, and how often it comes. */
  listen(): void {
    const { controller } = this.host.runtime;
    this.host.listen(this.host.el.restTake, 'click', () => {
      this.takeTheRest();
    });

    this.host.listen(this.host.el.restLater, 'click', () => {
      controller.rests.skipped();
      this.hideTheRest();
    });

    // One handler for the three, because they are one answer with a number
    // on it. The number is on the button, where the reader can see what they
    // are choosing rather than being told afterwards.
    for (const button of this.host.el.restSnooze.querySelectorAll('button')) {
      this.host.listen(button, 'click', () => {
        const minutes = Number(button.dataset['minutes'] ?? '0');
        controller.rests.putOff(Math.max(0, minutes) * 60_000);
        this.hideTheRest();
      });
    }

    for (const select of [this.host.el.restEvery, this.host.el.restEverySettings]) {
      this.host.listen(select, 'change', () => {
        const minutes = Number(select.value);
        controller.updateSettings({ restEveryMinutes: minutes });
        this.host.syncControlsFromSettings();
        // Turned off while the card is up, the card has nothing left to say.
        if (minutes === 0) {
          controller.rests.taken();
          this.hideTheRest();
        }
      });
    }
  }
}
