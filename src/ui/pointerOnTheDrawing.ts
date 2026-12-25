import type { AppView } from './AppView.js';

/**
 * What the pointer on the drawing asks of the view: the areas a press, a
 * drag, a tap or the menu is handed to - the slice on the ruler, the keys of
 * the strip, the flags, the chords, the drums' loops, the editing of notes
 * and moving the drawing - and the drawing's elements.
 */
export type TheViewUnderThePointer = Pick<
  AppView,
  | 'changesAtABeat'
  | 'chordsBeside'
  | 'drawing'
  | 'drawingShown'
  | 'drumLoops'
  | 'el'
  | 'keysOnTheStrip'
  | 'listen'
  | 'panned'
  | 'rollNavigation'
  | 'rollPlayback'
  | 'sketchEditing'
  | 'sliceOnTheRuler'
>;

/**
 * The pointer on the drawing: every press, drag, tap and right click on it,
 * each handed to the one area it is for - a flag, the slice on the ruler,
 * an end of a loop of drums, a key of the strip, the pedal, a note or a box
 * of them, the chords, or the drawing itself, moved or pinched - and the
 * fingers down on it counted, so a second one makes a pinch of whatever
 * the first was doing.
 *
 * Its own state is what the last press went down on and with, and the
 * fingers down; what each gesture does is its area's, and the view is
 * asked through `TheViewUnderThePointer`.
 */
export class PointerOnTheDrawing {
  private readonly host: TheViewUnderThePointer;
  /**
   * Every finger down on the drawing and where it is, whatever it is doing
   * there - holding a note, the pedal or a box as well as moving the drawing:
   * what a second finger needs to make a pinch of the first one's gesture.
   * The mouse and a pen are counted as a first finger.
   */
  private readonly fingersOnTheDrawing = new Map<number, { readonly x: number; readonly y: number }>();
  /**
   * What the last press on the drawing went down on, which is what its
   * click is on. Not the click's own target: the drawing takes the pointer
   * as it goes down, and Safari then sends the click to the drawing as a
   * whole - a tap on the ruler or the lane of chords arrived as a tap on the
   * grid, and over a note was taken for one on the note.
   */
  private pressedOn: EventTarget | null = null;
  /** What the last press on the drawing was made with, which is what its click was. */
  private pressedWith: string | null = null;

  constructor(host: TheViewUnderThePointer) {
    this.host = host;
  }

  /**
   * Counts a finger going down on the drawing in.
   *
   * A second finger is a pinch, whatever the first was doing: what it held -
   * a note, the pedal, a box - is let go of as it was, and it becomes one of
   * the two fingers of the pinch, from where it is now. Without that the
   * first finger kept its gesture and the second only moved the drawing, so
   * a pinch begun on a note, or with the selection tool, never zoomed.
   *
   * The first finger of a touch is the only one down - as the mouse or a pen
   * always is - so any other still counted was lifted where the drawing never
   * heard it, and is forgotten with what it held: kept, it would make every
   * later finger the second of a pinch, or leave a note held that no other
   * finger could then take hold of.
   */
  private countTheFingerIn(event: PointerEvent): void {
    for (const [pointerId, at] of this.fingersOnTheDrawing) {
      this.letGoOfWhatTheFingerHeld(pointerId, event);
      if (event.isPrimary) {
        this.host.rollNavigation.forgetTheFinger(pointerId);
      } else {
        this.host.rollNavigation.countAsAFinger(pointerId, at);
      }
    }
    if (event.isPrimary) {
      this.fingersOnTheDrawing.clear();
    }
    this.fingersOnTheDrawing.set(event.pointerId, { x: event.clientX, y: event.clientY });
  }

  /** Lets go, as it was, of what a finger held on the drawing: a note, the pedal, a box or a key of the strip. */
  private letGoOfWhatTheFingerHeld(pointerId: number, event: PointerEvent): void {
    if (this.host.keysOnTheStrip.keyHeldOnTheStrip?.pointerId === pointerId) {
      this.host.keysOnTheStrip.letGoOfTheKeyOnTheStrip();
    } else if (this.host.sketchEditing.rollDrag?.pointerId === pointerId) {
      this.host.sketchEditing.letGoOfTheHeldKey(null);
    } else if (this.host.sketchEditing.rollPedalDrag?.pointerId === pointerId) {
      this.host.sketchEditing.letGoOfThePedal(event, false);
    } else if (this.host.sketchEditing.rollBoxDrawn?.pointerId === pointerId) {
      this.host.sketchEditing.chooseWhatTheBoxHolds(event, false);
    }
  }

  /**
   * Listens to the pointer on the drawing: a tap, a right click, a press
   * going down, and the pointer moving and lifted. Each is a different
   * event, so the order they are listened to in decides nothing.
   */
  listenToTheDrawing(): void {
    this.listenToTheTaps();
    this.listenToTheMenu();
    this.listenToThePresses();
    this.listenToThePointerMovingAndLifted();
  }

  /** Listens to a tap on the drawing, which is asked of where its press went down. */
  private listenToTheTaps(): void {
    this.host.listen(this.host.el.rollBody, 'click', (event) => {
      // Asked of where the press went down, where there was one; a key's
      // click, with none, is on its own target.
      const on = this.pressedOn ?? event.target;
      const pressedWith = this.pressedWith;
      this.pressedOn = null;
      if (this.host.rollNavigation.pinched || this.host.panned) {
        return;
      }
      // The end of a loop pulled, which is not a tap on the drums under it.
      if (on instanceof Element && on.closest('.roll__loop-end') !== null) {
        return;
      }
      // A slice laid by a press held on the ruler, which is not a tap there.
      if (this.host.sliceOnTheRuler.sliceLaidByThePress) {
        this.host.sliceOnTheRuler.sliceLaidByThePress = false;
        return;
      }
      // A flag pressed was answered as it went down; one clicked by the keys
      // is a click with no press before it.
      if (on instanceof Element && on.closest('.roll__marks') !== null) {
        if ((event as MouseEvent).detail === 0) {
          this.host.changesAtABeat.answerTheFlags(event);
        }
        return;
      }
      // Anywhere else, a flag chosen is let go of.
      this.host.changesAtABeat.chooseTheMark(null);
      // The ruler places the marker whatever the drawing is for: editing, the
      // notes under it answer a tap, and the marker still has to be put
      // somewhere to listen from.
      const onTheRuler = on instanceof Element && on.closest('.roll__ruler') !== null;
      const onTheChords = on instanceof Element && on.closest('.roll__chords') !== null;
      const mouse = event as MouseEvent;
      if (onTheRuler && (mouse.ctrlKey || mouse.metaKey || mouse.altKey)) {
        this.host.sliceOnTheRuler.sliceByAClick(mouse);
        return;
      }
      // Two on the ruler of a sketch being edited ask about the beat there,
      // as the flag's button asks about the one the marker is on - which
      // the first of them put there.
      if (onTheRuler && this.host.sketchEditing.isASecondTap(mouse, null) && this.host.drawingShown.theOtherRollShowing?.sketch?.editing === true) {
        this.host.changesAtABeat.askForAChangeAtTheHead();
        return;
      }
      if (onTheChords && this.host.chordsBeside.chooseTheChordTapped(event)) {
        return;
      }
      // The lane of chords is not the notes: a tap there puts the marker, as
      // the ruler's does.
      if (!onTheRuler && !onTheChords && this.host.drawingShown.theOtherRollShowing?.sketch?.editing === true) {
        this.host.sketchEditing.chooseTheKeyTapped(event, pressedWith);
        return;
      }
      this.host.rollPlayback.putTheHeadWhereItWasTapped(event);
    });
  }

  /** Listens to a right click on the drawing. */
  private listenToTheMenu(): void {
    // The menu a right click opens is taken on a note being edited: there it
    // takes the note out, as the trash would.
    this.host.listen(this.host.el.rollBody, 'contextmenu', (event) => {
      if (this.host.drawing.isOnTheChords(event)) {
        return;
      }
      // And on a press of the pedal, the press.
      if (this.host.drawingShown.theOtherRollShowing?.sketch?.editing === true && this.host.drawing.isOnThePedal(event)) {
        const at = this.host.drawing.theMomentUnder((event as MouseEvent).clientX);
        const press = at === null ? null : this.host.sketchEditing.thePedalPressAt(at);
        if (press !== null) {
          event.preventDefault();
          this.host.sketchEditing.letGoOfThePedalPress(press);
        }
        return;
      }
      const key = this.host.drawingShown.theOtherRollShowing?.sketch?.editing === true ? this.host.drawing.theKeyUnder(event as MouseEvent) : null;
      if (key !== null) {
        event.preventDefault();
        this.host.sketchEditing.deleteTheKey(key);
      }
    });
  }

  /** Listens to a press going down on the drawing, which is handed to the first area that takes it. */
  private listenToThePresses(): void {
    this.host.listen(this.host.el.rollBody, 'pointerdown', (event) => {
      this.pressedOn = event.target;
      this.pressedWith = event.pointerType;
      this.host.rollNavigation.aPressBegins();
      this.countTheFingerIn(event);
      // The middle button moves the drawing wherever it goes down; the right
      // one is the menu's, which a note being edited answers.
      const middle = event.pointerType === 'mouse' && event.button === 1;
      if (event.pointerType === 'mouse' && event.button === 2) {
        return;
      }
      // With the selection tool, Shift is the hand: a button held with it
      // moves the drawing from wherever it goes down, as the middle one
      // does, and the notes chosen stay chosen. Ctrl is what adds to them.
      const hand = event.shiftKey && this.host.sketchEditing.theSelectionToolIsHeld();
      const moves = middle || hand;
      // A flag is answered as it is pressed, before the drawing takes the
      // pointer for a drag - which would then take the click as well.
      if (event.button === 0 && this.host.changesAtABeat.answerTheFlags(event)) {
        event.preventDefault();
        return;
      }
      this.host.sliceOnTheRuler.sliceLaidByThePress = false;
      this.host.drawing.followThePointerPastTheDrawing(event);
      if (event.button === 0 && this.host.drawing.isOnTheRuler(event) && this.host.sliceOnTheRuler.takeHoldOfAnEndOfTheSlice(event)) {
        event.preventDefault();
        return;
      }
      if (event.button === 0 && this.host.drawing.isOnTheRuler(event)) {
        this.host.sliceOnTheRuler.watchForASliceHold(event);
      }
      // The end of a loop of drums, pulled to repeat it.
      if (event.button === 0 && this.host.drumLoops.takeHoldOfAnEnd(event)) {
        event.preventDefault();
        return;
      }
      if (
        !moves &&
        this.host.rollNavigation.fingersDown === 0 &&
        (this.host.keysOnTheStrip.holdTheKeyOnTheStrip(event) ||
          this.host.sketchEditing.takeHoldOfThePedal(event) ||
          // A note is read off where the pointer is, which over the lane of
          // chords is a row under the edge of the grid: nothing there is a note.
          (!this.host.drawing.isOnTheChords(event) && (this.host.sketchEditing.cutTheKeyUnder(event) || this.host.sketchEditing.takeHoldOfAKey(event) || this.host.sketchEditing.beginABox(event))))
      ) {
        return;
      }
      if (middle) {
        // Or the browser starts scrolling the page by it.
        event.preventDefault();
      }
      if (!hand) {
        this.host.sketchEditing.holdTheRowPressed(event);
      }
      // One finger, or a pen, moves the drawing, and so does a mouse over a
      // sketch being edited without the selection tool, as over any editor's
      // empty space; listening, a mouse points at it, as it always has. A
      // second finger makes a pan a pinch.
      const editingWithThePencil =
        this.host.drawingShown.theOtherRollShowing?.sketch?.editing === true && this.host.drawingShown.theOtherRollShowing.sketch.tool === 'pencil';
      this.host.rollNavigation.fingerDown(event, event.pointerType !== 'mouse' || moves || editingWithThePencil);
    });
  }

  /** Listens to a pointer moving over the drawing and lifted from it, which carries on, and ends, whatever its press began. */
  private listenToThePointerMovingAndLifted(): void {
    this.host.listen(this.host.el.rollBody, 'pointermove', (event) => {
      if (this.fingersOnTheDrawing.has(event.pointerId)) {
        this.fingersOnTheDrawing.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }
      if (this.host.sliceOnTheRuler.dragTheSlice(event) || this.host.sliceOnTheRuler.dragAnEndOfTheSlice(event) || this.host.drumLoops.dragAnEnd(event)) {
        return;
      }
      if (this.host.keysOnTheStrip.keyHeldOnTheStrip?.pointerId === event.pointerId) {
        this.host.keysOnTheStrip.slideAlongTheStrip(event);
        return;
      }
      if (this.host.sketchEditing.rollPedalDrag?.pointerId === event.pointerId) {
        this.host.sketchEditing.dragThePedal(event);
        return;
      }
      if (this.host.sketchEditing.rollDrag?.pointerId === event.pointerId) {
        this.host.sketchEditing.dragTheHeldKey(event);
        return;
      }
      if (this.host.sketchEditing.rollBoxDrawn?.pointerId === event.pointerId) {
        this.host.sketchEditing.drawTheBox(event);
        return;
      }
      if (event.pointerType === 'mouse' && this.host.sketchEditing.rollDrag === null && !this.host.rollNavigation.isAFinger(event.pointerId)) {
        this.host.sketchEditing.showTheGrip(event);
      }
      if (!this.host.rollNavigation.fingerMoved(event)) {
        return;
      }
      // A press that moves the drawing was not on a key.
      if (this.host.panned) {
        this.host.sketchEditing.letGoOfTheRowHeld();
      }
    });
    for (const ending of ['pointerup', 'pointercancel', 'pointerleave'] as const) {
      this.host.listen(this.host.el.rollBody, ending, (event) => {
        this.fingersOnTheDrawing.delete(event.pointerId);
        if (this.host.sliceOnTheRuler.letGoOfTheSliceHold(event) || this.host.sliceOnTheRuler.letGoOfAnEndOfTheSlice(event) || this.host.drumLoops.letGoOfAnEnd(event, ending === 'pointerup')) {
          return;
        }
        if (this.host.keysOnTheStrip.keyHeldOnTheStrip?.pointerId === event.pointerId) {
          this.host.keysOnTheStrip.letGoOfTheKeyOnTheStrip();
          return;
        }
        if (this.host.sketchEditing.rollPedalDrag?.pointerId === event.pointerId) {
          this.host.sketchEditing.letGoOfThePedal(event, ending === 'pointerup');
          return;
        }
        if (this.host.sketchEditing.rollDrag?.pointerId === event.pointerId) {
          this.host.sketchEditing.letGoOfTheHeldKey(ending === 'pointerup' ? event : null);
          return;
        }
        if (this.host.sketchEditing.rollBoxDrawn?.pointerId === event.pointerId) {
          this.host.sketchEditing.chooseWhatTheBoxHolds(event, ending === 'pointerup');
          return;
        }
        if (this.host.sketchEditing.rowHeld?.pointerId === event.pointerId) {
          this.host.sketchEditing.letGoOfTheRowHeld();
        }
        this.host.rollNavigation.fingerUp(event, ending === 'pointerup');
      });
    }
  }
}
