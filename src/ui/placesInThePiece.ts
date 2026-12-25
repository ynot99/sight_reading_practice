import type { SavedPassage } from '../application/ports/IScoreStore.js';
import type { DrawnPassage, PassageEnd } from '../application/ports/IScoreRenderer.js';
import { measureCount } from '../domain/model/Exercise.js';
import type { AppView } from './AppView.js';

/** An empty box means "no limit", which is a choice and not a missing value. */
function barValue(input: HTMLInputElement): number | null {
  const parsed = Number.parseInt(input.value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * What choosing a part of a piece asks of the view: the runtime, whose
 * settings hold the part chosen, whether a run is going, and the controls said
 * again once the part has changed.
 */
export type TheViewOfThePlaces = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
  | 'paceAndSize'
  | 'replay'
  | 'runtime'
  | 'subscriptions'
  | 'syncControlsFromSettings'
  | 'transport'
>;

/**
 * The part of a piece practised, and the places marked out in it: the list
 * of places kept, each gone to at a press; the two bars typed, tapped on the
 * page or dragged to; the markers standing over them; and what is said about
 * the part chosen.
 *
 * The part itself is in the settings. Kept here are the bar the last hold put
 * the place on, and whether the markers are asked for.
 */
export class PlacesInThePiece {
  private readonly host: TheViewOfThePlaces;
  /** Whether the passage markers are on the page, which a tap turns over. */
  passageMarkersWanted = true;
  /**
   * The bar a hold last put the place on, or `null` for none.
   *
   * Kept here rather than asked of the controller, which answers with the
   * *step* a run begins at - and nought there means "no place of my own",
   * which is also the answer for a place put on the very first bar. The two
   * are the same number and different facts, and this gesture needs the
   * difference: it is what says whether the next hold opens a passage.
   */
  placedOnBar: number | null = null;

  constructor(host: TheViewOfThePlaces) {
    this.host = host;
  }

  /**
   * The stretches marked out in the piece on the stand.
   *
   * Only for a kept score: an exercise is generated afresh every time, so
   * "bars 5 to 8" of one says nothing about the next. Tapping a row sets the
   * passage exactly as typing the two numbers would, because that is what it
   * does - there is one passage, and this is a way of reaching it.
   */
  renderPassages(): void {
    const opened = this.host.runtime.controller.openedExercise;
    const saved = opened === null ? [] : this.host.runtime.scores.passagesOf(opened.title);
    this.host.el.passageSave.disabled = opened === null;
    this.host.el.passageEmpty.hidden = saved.length > 0;
    this.host.el.passageEmpty.textContent =
      opened === null
        ? 'Open one of your scores to mark places out in it.'
        : 'Nothing marked out yet. Choose a passage, name it, and it is kept with the score.';
    this.host.el.passageList.replaceChildren();

    const settings = this.host.runtime.controller.settings;
    for (const [at, passage] of saved.entries()) {
      const row = this.host.doc.createElement('li');

      // The whole name is the way in, rather than a word beside it: this is
      // reached for on a tablet with a hand that has just left the keys, and
      // the row is the target a thumb finds.
      const apply = this.host.doc.createElement('button');
      apply.type = 'button';
      apply.className = 'takes__name places__go';
      apply.textContent = `${passage.name} · bars ${passage.fromBar}-${passage.toBar}`;
      apply.title = `Practise bars ${passage.fromBar}-${passage.toBar}`;
      // Which of them the reader is in, said on the row itself. Without it
      // the list is a set of places with no answer to "where am I", and the
      // two numbers in the drawer are the only thing that knows.
      apply.setAttribute(
        'aria-pressed',
        String(settings.rangeFromBar === passage.fromBar && settings.rangeToBar === passage.toBar),
      );
      this.host.listen(apply, 'click', () => {
        this.goToThePlace(passage);
      });

      const remove = this.host.doc.createElement('button');
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = 'Forget this passage';
      remove.setAttribute('aria-label', `Forget ${passage.name}`);
      this.host.listen(remove, 'click', () => {
        void this.keepPassages(saved.filter((_, index) => index !== at));
      });

      row.append(apply, remove);
      this.host.el.passageList.append(row);
    }
  }

  /**
   * Takes the reader to a place they marked out, rather than only to the
   * settings that describe it.
   *
   * His: picking one should jump to where it begins. Setting the two bar
   * numbers leaves the page wherever it was, which on a long piece is
   * usually nowhere near - and a passage the reader cannot see is a passage
   * they have to go and find.
   *
   * Everything the way-back button in the drawer already does, for the same
   * reasons: a run in progress is a run of somewhere else, a place pointed
   * at belongs to the passage being left, and the brackets on the page have
   * to move with the numbers or they bracket the old stretch. And the sheet
   * closes, because the point of the tap was to be somewhere.
   */
  private goToThePlace(passage: SavedPassage): void {
    const controller = this.host.runtime.controller;
    const status = controller.session?.status;
    if (status === 'running' || status === 'counting-in' || status === 'paused') {
      controller.stop();
    }
    controller.updateSettings({ rangeFromBar: passage.fromBar, rangeToBar: passage.toBar });
    controller.beginAtTheStart();
    this.placedOnBar = null;
    controller.cursorToStart();
    this.showPassageMarkers();
    // Which redraws the list too, so the row that was tapped comes back
    // marked without this having to say so twice.
    this.host.syncControlsFromSettings();
    this.host.el.sheetPlaces.hidden = true;
  }

  /** Writes the list back to the score it belongs to, and redraws it. */
  private async keepPassages(passages: readonly SavedPassage[]): Promise<void> {
    const opened = this.host.runtime.controller.openedExercise;
    const kept = this.host.runtime.scores.list().find((score) => score.title === opened?.title);
    if (kept === undefined) {
      return;
    }
    await this.host.runtime.scores.keepPassages(kept.id, passages, Date.now());
    this.renderPassages();
  }

  /**
   * Takes the passage the markers were dragged around.
   *
   * The markers report bars of what is engraved, which is the whole piece:
   * a passage no longer cuts it down. So the bar a marker stands on is its
   * place in the playing, counted from one - never the number printed on it,
   * which a written-out repeat prints twice. A drag that reached past the
   * edge comes through as an index outside the engraving; the controller
   * clamps it to the piece, because nothing on the page can.
   */
  async choosePassageFrom(drawn: DrawnPassage): Promise<void> {
    const controller = this.host.runtime.controller;
    const before = controller.settings;
    const passage = controller.choosePassage(
      drawn.fromMeasureIndex + 1,
      drawn.toMeasureIndex + 1,
    );
    if (
      passage.fromBar === before.rangeFromBar &&
      passage.toBar === before.rangeToBar
    ) {
      // A tap on a marker, or a drag that came back where it started.
      this.showPassageMarkers();
      return;
    }
    // Nothing is re-engraved. A passage used to cut the music down, so
    // choosing one meant laying the piece out again; now it only says where
    // the run begins and ends, and the notes on the page are the same notes.
    // Engraving them again would blank the staves for a moment and put the
    // reader back on the first page - which is what dragging a marker on
    // page three felt like.
    this.host.syncControlsFromSettings();
  }

  /**
   * Puts the reader's place in the music, where the next run will begin.
   *
   * Refused while a run is going: the cursor is the run's own, and moving it
   * under the music would leave the page and the playing in different bars.
   */
  beginAt(measureIndex: number): void {
    const controller = this.host.runtime.controller;
    const status = controller.session?.status;
    if (status === 'running' || status === 'counting-in' || status === 'paused') {
      return;
    }
    const step = controller.beginAtBar(measureIndex);
    if (step === null) {
      return;
    }
    this.placedOnBar = measureIndex;
    this.showPassageMarkers();
  }

  /**
   * One gesture, and the page says what it will do next.
   *
   * Holding a finger on a bar fills in the next mark that is missing: the
   * place to start from, then the near end of the passage, then the far end.
   * With all three set it starts over.
   *
   * Which mark it is could have been said by *where* in the bar the finger
   * landed - near the bar line against the middle of it - and that is a
   * distinction a fingertip cannot reliably make: a bar is a couple of
   * centimetres and a fingertip is one, so a third of the misses would place
   * the wrong mark. Said by what is already on the page instead, the reader
   * never has to aim at anything smaller than a bar, and never has to count
   * how many times they have held: they look, and see which mark is missing.
   *
   * A double tap would have been the other way to say it, and it costs
   * either a quarter-second of waiting on *every* tap - including the grip
   * taps that nudge the passage a bar at a time, which are pressed in a row -
   * or a first tap that acts and is then undone.
   */
  placeNextMark(measureIndex: number): void {
    const controller = this.host.runtime.controller;
    const status = controller.session?.status;
    if (status === 'running' || status === 'counting-in' || status === 'paused' || controller.isAnsweredByName) {
      return;
    }
    const exercise = controller.currentExercise;
    if (exercise === null) {
      return;
    }
    const { rangeFromBar, rangeToBar } = controller.settings;
    // Where this bar comes in the playing, which is what a passage is made
    // of. The number printed on it says something else after a repeat, and
    // says it about two different bars.
    const bar = measureIndex + 1;
    const last = Math.max(1, measureCount(exercise));
    const flagged = this.placedOnBar;

    // Inside the passage, with a near end already standing: this is the far
    // end. Held on the near end's own bar it makes a passage of that one bar,
    // which is the quickest thing a reader wants; held further on it takes in
    // everything between.
    if (rangeFromBar !== null && bar >= rangeFromBar && bar <= (rangeToBar ?? last)) {
      this.narrowTo(rangeFromBar, bar);
      return;
    }
    // On the place the music starts from, and no passage yet: this is the
    // near end. The place has to be *here* rather than anywhere, so a reader
    // can see what the next hold will do by looking at the bar under their
    // finger.
    if (rangeFromBar === null && flagged === measureIndex) {
      this.narrowTo(bar, null);
      return;
    }
    // Anywhere else: a bar outside what is being practised is a reader
    // starting again somewhere new, so the passage goes and the place lands
    // here.
    if (rangeFromBar !== null || rangeToBar !== null) {
      controller.updateSettings({ rangeFromBar: null, rangeToBar: null });
    }
    this.beginAt(measureIndex);
  }

  /**
   * Shuts the passage onto the single bar one of its markers stands at.
   *
   * The fast way to say "this bar and no more", and it reads off the marker
   * the finger is on: the near one pulls the far one back to the end of its
   * own bar, the far one pulls the near one up to the start of its own.
   */
  closeOnto(end: PassageEnd): void {
    const controller = this.host.runtime.controller;
    if (this.host.transport.isPlaying) {
      return;
    }
    const exercise = controller.currentExercise;
    if (exercise === null) {
      return;
    }
    const last = Math.max(1, measureCount(exercise));
    const { rangeFromBar, rangeToBar } = controller.settings;
    const bar = end === 'from' ? (rangeFromBar ?? 1) : (rangeToBar ?? last);
    this.narrowTo(bar, bar);
  }

  /**
   * Puts the passage where a gesture asked for it.
   *
   * Nothing is said about it in words. The markers are drawn on the bars they
   * were just put on, which is the same answer given where the reader is
   * already looking - and given by the thing itself rather than by a sentence
   * about it.
   */
  private narrowTo(fromBar: number, toBar: number | null): void {
    this.host.runtime.controller.updateSettings({ rangeFromBar: fromBar, rangeToBar: toBar });
    this.passageMarkersWanted = true;
    this.host.syncControlsFromSettings();
  }

  /**
   * Stands the markers around the passage, inside the whole piece.
   *
   * The music is no longer cut down to a passage, so the markers stand where
   * a pencil would: somewhere in the middle of the page, with the rest of
   * the piece still around them. Dragging one is a plain drag in either
   * direction, because the bars on both sides are on the page to drag to.
   */
  showPassageMarkers(): void {
    const bars = this.host.runtime.controller.currentExercise;
    this.host.paceAndSize.showHandSwitches();
    // Music answered by name is not played, so it has no passage to play and
    // no hand to play it with: the drawer says neither, nor does the page.
    const named = this.host.runtime.controller.isAnsweredByName;
    this.host.el.focusPassage.hidden = named;
    this.host.el.focusHands.hidden = named;
    if (bars === null || !this.passageMarkersWanted || named) {
      this.host.runtime.renderer.hidePassage();
      this.host.runtime.renderer.showStart(null);
      return;
    }
    const controller = this.host.runtime.controller;
    const { rangeFromBar, rangeToBar } = controller.settings;
    const last = Math.max(0, measureCount(bars) - 1);
    this.host.runtime.renderer.showPassage({
      fromMeasureIndex: rangeFromBar === null ? 0 : Math.min(Math.max(rangeFromBar - 1, 0), last),
      toMeasureIndex: rangeToBar === null ? last : Math.min(Math.max(rangeToBar - 1, 0), last),
      repeating: controller.settings.repeatRange,
      movable: !this.host.transport.isPlaying,
    });
    // Only where the reader has actually moved it. A place at the beginning
    // of the passage is where a run starts anyway, and a mark saying so
    // would be furniture standing on top of the marker that already says it.
    const begins = controller.currentTimeline?.at(controller.beginsAt) ?? null;
    const atThePassageStart =
      begins === null || begins.measureIndex <= (rangeFromBar === null ? 0 : rangeFromBar - 1);
    this.host.runtime.renderer.showStart(
      controller.beginsAt > 0 && !atThePassageStart ? begins.measureIndex : null,
    );
  }

  /**
   * Says which bars are being read, in fullscreen, where nothing else does.
   *
   * A passage is cut out as an exercise in its own right, so by the time it
   * reaches the page there is nothing left in it that remembers a longer piece
   * exists. That is what makes everything downstream simple and it is also how
   * a reader ends up practising eight bars with no idea they are bars 20 to 27
   * - the page now prints their real numbers, and this says the same thing in
   * words that can be typed over.
   *
   * The mark on the handle is for when the drawer is shut, which is most of
   * the time: a narrowed piece should not look like a short one.
   */
  describePassageRange(): void {
    const { controller } = this.host.runtime;
    const { rangeFromBar, rangeToBar } = controller.settings;
    const total = controller.wholePieceBars;

    const { firstBar, lastBar } = controller.pieceBarRange;

    this.host.el.focusFrom.value = rangeFromBar === null ? '' : String(rangeFromBar);
    this.host.el.focusTo.value = rangeToBar === null ? '' : String(rangeToBar);
    // Places in the playing, counted from one. It was the number printed on
    // the page, which reads well until a piece repeats - and then there is no
    // arithmetic a reader can do in their head, because the printed number
    // names two bars and the boxes have to mean one.
    for (const box of [this.host.el.focusFrom, this.host.el.focusTo]) {
      box.min = String(firstBar);
      box.max = String(lastBar);
    }
    this.host.el.focusBars.value = `of ${total}`;

    const narrowed = rangeFromBar !== null || rangeToBar !== null;
    this.host.el.focusHandle.dataset['passage'] = String(narrowed);
    // Narrowed to something, and not in the middle of reading it: giving the
    // whole piece back mid-run would move what is being graded.
    this.host.el.focusWhole.disabled = !narrowed || this.host.transport.isPlaying;
  }

  /** Listens to the two bars typed, the whole piece, the repeat, and the sheet of places. */
  listen(): void {
    const { controller } = this.host.runtime;
    // One pair of boxes now, where there were two: the desk had its own and
    // the reader was only ever in one place.
    for (const [from, to] of [[this.host.el.focusFrom, this.host.el.focusTo]] as const) {
      for (const input of [from, to]) {
        this.host.listen(input, 'change', () => {
          controller.updateSettings({
            rangeFromBar: barValue(from),
            rangeToBar: barValue(to),
          });
          // No re-engraving: a passage says where the run begins and ends,
          // and the notes on the page are the same notes either way.
          this.host.syncControlsFromSettings();
        });
      }
    }

    this.host.listen(this.host.el.focusWhole, 'click', () => {
      controller.updateSettings({ rangeFromBar: null, rangeToBar: null });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.focusRepeat, 'click', () => {
      controller.updateSettings({ repeatRange: !controller.settings.repeatRange });
      this.host.syncControlsFromSettings();
    });

    this.host.listen(this.host.el.passageSave, 'click', () => {
      const opened = controller.openedExercise;
      if (opened === null) {
        return;
      }
      // Whatever is set now, with an open end meaning the end of the piece:
      // what is kept is the stretch the reader is looking at.
      const last = Math.max(1, measureCount(opened));
      const fromBar = controller.settings.rangeFromBar ?? 1;
      const toBar = controller.settings.rangeToBar ?? last;
      const name = this.host.el.passageName.value.trim();
      void this.keepPassages([
        ...this.host.runtime.scores.passagesOf(opened.title),
        // Named by its bars where the reader did not name it: a list of
        // "bars 17-24" is still a list they can read.
        { name: name === '' ? `Bars ${fromBar}-${toBar}` : name, fromBar, toBar },
      ]).then(() => {
        this.host.el.passageName.value = '';
      });
    });

    this.host.listen(this.host.el.placesClose, 'click', () => {
      this.host.el.sheetPlaces.hidden = true;
    });
  }

  /** Listens to the page itself: a marker dragged or held, a bar held, and a touch on the music. */
  listenToThePage(): void {
    this.host.subscriptions.push(
      // Dragging a marker is how a passage is chosen at the stand, where the
      // bar boxes are out of reach and reading their numbers off the page is
      // work in itself.
      this.host.runtime.renderer.onPassageDragged((passage) => {
        void this.choosePassageFrom(passage);
      }),
    );

    this.host.subscriptions.push(
      // Held on a bar: the reader is filling in the next mark that is
      // missing - where to start, then the two ends of the passage.
      // While a run is shown again it is the reader asking to see it from
      // there, not setting up the next one; and while the music is played,
      // or held, to hear it from there - at once, the playback going on.
      this.host.runtime.renderer.onBarHeld((measureIndex) => {
        if (this.host.replay.replayRoll !== null) {
          this.host.replay.replayFromBar(measureIndex);
          return;
        }
        if (this.host.runtime.controller.movePerformanceToBar(measureIndex)) {
          return;
        }
        this.placeNextMark(measureIndex);
      }),
    );

    this.host.subscriptions.push(
      this.host.runtime.renderer.onMarkerHeld((end) => {
        this.closeOnto(end);
      }),
    );

    this.host.subscriptions.push(
      // A touch on the music puts the markers away, and brings them back.
      // They are two lines across the staves and they are wanted only while
      // a passage is being chosen; the rest of the time they are furniture
      // standing in front of the notes.
      this.host.runtime.renderer.onScoreTapped(() => {
        this.passageMarkersWanted = !this.passageMarkersWanted;
        this.showPassageMarkers();
      }),
    );
  }
}
