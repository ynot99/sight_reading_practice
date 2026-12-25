import type { PositionEvent } from '../application/session/SessionEvents.js';
import { timeTheStart } from '../shared/timeTheStart.js';
import type { AppView } from './AppView.js';

/**
 * What the page of the score asks of the view: the runtime, whose renderer
 * draws it, its elements, whether something is playing, and what a finished
 * run put in the middle of it.
 */
export type TheViewOfTheScorePage = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
  | 'plan'
  | 'reload'
  | 'result'
  | 'runtime'
  | 'solfege'
  | 'subscriptions'
  | 'todaysPractice'
  | 'transport'
>;

/**
 * The page of the score, and what stands over it: kept back until the look is
 * asked for; the count before a run and a plain sentence said in the middle;
 * whether it is listening for the first chord; the arrows that turn it; and
 * the page kept under the music, whoever is playing.
 *
 * Kept here is only whether the reader has been given this page to look at.
 */
export class PageOfTheScore {
  private readonly host: TheViewOfTheScorePage;
  /** Whether the reader has already been given this page. */
  hasLooked = false;

  constructor(host: TheViewOfTheScorePage) {
    this.host = host;
  }

  /**
   * Shows the top of the next page only while there is music moving.
   *
   * It exists to soften a page turn, and nothing is about to turn when
   * nothing is playing: what the reader has then is a page with the top of
   * the *next* one standing over the system they may well want to read
   * again - the one they have just played. Reported from the page: the run
   * stopped and the preview stayed hanging there.
   *
   * A held run and a held playback both count. The reader means to pick
   * them up, and the music will go on from where it is.
   */
  applyPreview(): void {
    this.host.todaysPractice.showToday();
    this.host.plan.showTheDrill();
    const controller = this.host.runtime.controller;
    const moving =
      this.host.transport.isPlaying || this.host.transport.isPreviewing || controller.isListening || controller.isListeningPaused;
    this.host.runtime.renderer.showNextPagePreview(controller.settings.pageTurns === 'preview' && moving);
  }

  /**
   * Says, in the start timings, when the browser has actually drawn the page.
   *
   * Everything the page does in answer to a start is timed as it is done, and
   * none of it is the browser laying the page out again or painting it - which
   * happens afterwards, where no line can see it. On a long score that can be
   * the largest part of the wait. Two frames, because the first is the one the
   * change is already in.
   */
  markWhenPainted(): void {
    const view = this.host.doc.defaultView;
    if (view === null || typeof view.requestAnimationFrame !== 'function') {
      return;
    }
    view.requestAnimationFrame(() => {
      view.requestAnimationFrame(() => {
        timeTheStart('page painted');
      });
    });
  }

  /**
   * Whether the page is listening for the chord that would begin a run.
   *
   * Its own method because two different things change the answer - a run
   * starting or ending, and the setting itself - and a mark that only follows
   * one of them is a mark that is wrong half the time.
   */
  showTheListening(): void {
    const waiting = this.host.runtime.controller.waitingForTheOpening;
    // Where the machine plays, the same place says the opposite: the frame
    // is Listen, and playing starts nothing. Still, so as not to say "live".
    const refused = this.host.runtime.controller.openingRefusedWhileTheMachinePlays;
    this.host.el.scoreListening.hidden = !waiting && !refused;
    if (refused) {
      this.host.el.scoreListening.dataset['refused'] = 'true';
      this.host.el.scoreListeningText.textContent = 'Listening';
      this.host.el.scoreListening.title = 'Listen is chosen: playing starts nothing.';
      return;
    }
    delete this.host.el.scoreListening.dataset['refused'];
    this.host.el.scoreListening.removeAttribute('title');
    if (!waiting) {
      return;
    }
    // And whether the device can answer at once. A browser will not start
    // audio outside a user gesture and a key on a piano is not one, so a page
    // nobody has touched will be a moment late with its first click however
    // early the reader plays - and the honest thing is to ask for the one tap
    // rather than to seem slow. It is asked once a session and never again.
    // Only where a run begun now would actually wait on the device. A frame
    // that keeps time waits for the pulse's first tick and a sleeping device
    // never gives one; a frame that waits for the reader, with no count and no
    // click, waits on nothing at all - and asking that reader for a tap is
    // asking for nothing.
    const awake =
      this.host.runtime.audio.awake() || !this.host.runtime.controller.needsTheAudioClock;
    this.host.el.scoreListening.dataset['awake'] = String(awake);
    this.host.el.scoreListeningText.textContent = awake ? 'Play to start' : 'Tap once, then play';
  }

  /**
   * Keeps the page back until the reader has actually asked for their look.
   *
   * Without this the look enforces nothing: the score sits on screen from the
   * moment it is generated, so the unlimited staring happens *before* Start
   * and the countdown only delays the beginning. Covering it is what makes
   * the number the whole time the reader gets with the music.
   */
  applyScoreCover(): void {
    const seconds = this.host.runtime.controller.settings.previewSeconds;
    const covered = seconds > 0 && !this.hasLooked;
    this.host.el.scoreCover.hidden = !covered;
    this.host.el.score.classList.toggle('is-covered', covered);
    this.host.el.scoreCoverText.textContent = covered
      ? `The music is face down. Press Start and you have ${seconds} second${seconds === 1 ? '' : 's'} with it before the run begins.`
      : '';
  }

  /**
   * The number in the middle of the page, or `null` to take it away.
   *
   * Both countdowns come through here - the look before a run and the count
   * the metronome beats in - because they are the same thing to a reader:
   * how long until they have to play. Said in two places they would be two
   * mechanisms, and the pill said them in the corner of an eye that is on
   * the music.
   */
  showCount(count: number | null): void {
    this.host.el.scoreCount.textContent = count === null ? '' : String(count);
    this.host.el.scoreCount.hidden = count === null;
    this.syncCard();
  }

  /**
   * The card is only there when it has something in it.
   *
   * Empty it would still be a transparent sheet over the whole score, and
   * although it lets touches through, `hidden` is the honest way to say a
   * thing is not on the page - and the one every test can read.
   */
  syncCard(): void {
    this.host.el.scoreCard.hidden =
      this.host.el.scoreCount.hidden &&
      this.host.el.scoreVerdict.hidden &&
      this.host.el.scoreEngraving.hidden &&
      this.host.el.scoreRest.hidden;
  }

  /**
   * Keeps the page under the music, whoever is playing it.
   *
   * It used to say the place in words as well - "bar 12 · beat 2.5" - in the
   * pill and again in the panel. On music of any density that line changes
   * several times a second and its width changes with it, so what it
   * actually produced was a smear too unstable to read a number out of. The
   * cursor is already on the note and the bar numbers are already printed:
   * the reader has the answer in front of them, more precisely than a line
   * of text could give it.
   */
  followMusic({ measureIndex }: PositionEvent): void {
    // Turned once, when the music has actually left the page, rather than
    // scrolled a little on every beat. That is what a page turn is for: the
    // reader looks at one thing until it is finished with.
    this.host.runtime.renderer.showMeasure(measureIndex);
  }

  /**
   * The arrows, where the reader has said they will turn the pages.
   *
   * Only with a score read as pages and more than one of them: two arrows
   * over a single page would be furniture that never did anything. The
   * numbers are there because a reader who turns pages by hand is the one
   * person who needs to know which page they are on.
   */
  showThePages(): void {
    const pages = this.host.runtime.renderer.pages;
    const wanted = this.host.runtime.controller.settings.pageTurns === 'manual' && pages.count > 1;
    this.host.el.scorePages.hidden = !wanted;
    if (!wanted) {
      return;
    }
    this.host.el.scorePageAt.value = `${pages.at + 1} / ${pages.count}`;
    this.host.el.scorePageBack.disabled = pages.at <= 0;
    this.host.el.scorePageOn.disabled = pages.at >= pages.count - 1;
  }

  /**
   * Puts a plain sentence where the verdict goes.
   *
   * Which is where a failure has to be said, because the panel it used to be
   * written into is not on the page in fullscreen at all - so the reader
   * whose import failed was told nothing whatsoever, on the layout they
   * actually practise in.
   */
  sayInTheMiddle(message: string): void {
    this.host.el.result.replaceChildren(this.host.doc.createTextNode(message));
    this.host.el.drill.hidden = true;
    this.host.el.verdictFresh.hidden = true;
    this.host.result.showVerdict(true);
  }

  /** Listens to the arrows that turn it, and to what is pressed on it. */
  listen(): void {
    this.host.listen(this.host.el.verdictFresh, 'click', () => {
      if (this.host.solfege.anotherRound !== null) {
        void this.host.solfege.openAnotherRound();
        return;
      }
      void this.host.reload(true);
    });

    this.host.listen(this.host.el.scorePageBack, 'click', () => {
      this.host.runtime.renderer.turnPages(-1);
      this.showThePages();
    });

    this.host.listen(this.host.el.scorePageOn, 'click', () => {
      this.host.runtime.renderer.turnPages(1);
      this.showThePages();
    });

    // The hint is the thing to press. A browser will only start audio inside a
    // gesture it believes in, and the page cannot manufacture one - so rather
    // than ask the reader to tap somewhere and hope, it asks them to tap the
    // words that are asking.
    this.host.listen(this.host.el.scoreListening, 'click', () => {
      this.host.runtime.audio.wake();
    });
    this.host.subscriptions.push(
      // However the page was turned - the music, the arrows, the arrow keys,
      // a bar chosen by hand - the numbers under the score have to agree
      // with it, and so does which arrow is left to press.
      this.host.runtime.renderer.onPagesChanged(() => {
        this.showThePages();
      }),
    );

    // And the words stop asking the moment the device is awake, however it was
    // woken: a tap anywhere does it, and nothing else on the page changes to
    // say so.
    this.host.subscriptions.push(
      this.host.runtime.audio.onChange(() => {
        this.showTheListening();
      }),
    );
  }
}
