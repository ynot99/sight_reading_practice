// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { MusicXmlSerializer } from '../../src/domain/notation/MusicXmlSerializer.js';
import { twoBarExercise } from '../support/fixtures.js';
import { createRig, element, onAFreshPage } from '../support/theView.js';

onAFreshPage();

describe('what is put on the stand', () => {
  it('opens a MusicXML file and logs what it lost', async () => {
    // The warnings are worth keeping - several faults here were found through
    // one - and not worth a line across the music, so they go to the console.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { view, runtime } = createRig();
    await view.initialize();

    const xml = new MusicXmlSerializer().serialize(twoBarExercise({ title: 'Borrowed' }));
    const input = element<HTMLInputElement>('score-file');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [{ arrayBuffer: () => Promise.resolve(new TextEncoder().encode(xml).buffer) }],
    });
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runtime.controller.openedExercise?.title).toBe('Borrowed');
    // Nothing was lost from this one, so nothing was said about it either.
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
  });

  it('prints a file it opens once, for the library and the engraver both', async () => {
    // His Alkan closed the iPad's tab while it opened: printing it twice was
    // eleven million characters more at the moment the page was fullest.
    const { view, runtime } = createRig();
    await view.initialize();
    const xml = new MusicXmlSerializer().serialize(twoBarExercise({ title: 'Borrowed' }));
    const printing = vi.spyOn(MusicXmlSerializer.prototype, 'serialize');
    const input = element<HTMLInputElement>('score-file');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [{ arrayBuffer: () => Promise.resolve(new TextEncoder().encode(xml).buffer) }],
    });

    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runtime.controller.openedExercise?.title).toBe('Borrowed');
    const plain = printing.mock.calls.filter(
      ([exercise, how]) => exercise.title === 'Borrowed' && how?.evenBars !== true,
    );
    expect(plain).toHaveLength(1);
    printing.mockRestore();
  });

  it('adds an armful of files without opening any of them', async () => {
    // His: a multi import that imports and opens nothing. Adding a shelf of
    // arrangements is a different act from picking up a piece - opening each
    // in turn engraves every one of them, which on thirty files is minutes
    // of waiting for pages nobody asked to see.
    const { view, runtime } = createRig();
    await view.initialize();
    const serializer = new MusicXmlSerializer();
    const asFile = (title: string) => ({
      name: `${title}.musicxml`,
      arrayBuffer: () =>
        Promise.resolve(
          new TextEncoder().encode(serializer.serialize(twoBarExercise({ title }))).buffer,
        ),
    });

    const input = element<HTMLInputElement>('score-file');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [asFile('First'), asFile('Second'), asFile('Third')],
    });
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runtime.scores.list().map((score) => score.title).sort()).toEqual([
      'First',
      'Second',
      'Third',
    ]);
    // Nothing on the stand: choosing three files is not choosing a piece.
    expect(runtime.controller.openedExercise).toBeNull();
    expect(element('scores-added').hidden).toBe(false);
    expect(element('scores-added').textContent).toContain('3');
  });

  it('keeps going past a file it cannot read, and names it', async () => {
    // One bad file in a shelf of thirty must not cost the other twenty-nine,
    // and the reader has no other way to tell which one was refused.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { view, runtime } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    const serializer = new MusicXmlSerializer();
    const good = (title: string) => ({
      name: `${title}.musicxml`,
      arrayBuffer: () =>
        Promise.resolve(
          new TextEncoder().encode(serializer.serialize(twoBarExercise({ title }))).buffer,
        ),
    });

    const input = element<HTMLInputElement>('score-file');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [
        good('Fine'),
        { name: 'broken.mxl', arrayBuffer: () => Promise.resolve(new TextEncoder().encode('<nope/>').buffer) },
        good('Also fine'),
      ],
    });
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runtime.scores.list().map((score) => score.title).sort()).toEqual(['Also fine', 'Fine']);
    expect(element('scores-added').textContent).toContain('broken.mxl');
    // And says why, not only which. This line used to stop at the names, so a
    // shelf that had run out of room looked exactly like a file that was not
    // music - and the reader was left with "could not open" and nothing to do
    // about it. His: "насправді я не знаю в чому проблема".
    expect(element('scores-added').textContent?.replace('broken.mxl', '')).toMatch(/[a-z]{4}/);
    expect(element('scores-added').textContent).not.toBe('Added 2. Could not open broken.mxl.');
    // And the sheet stays up, unlike the single-file case: the reader is
    // adding a shelf, and the list they are watching is the answer.
    expect(element('sheet-scores').hidden).toBe(false);
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it('puts the passage boxes back when a file replaces what was on the stand', async () => {
    const { view, runtime } = createRig();
    await view.initialize();

    const from = element<HTMLInputElement>('focus-from');
    from.value = '2';
    from.dispatchEvent(new Event('change'));
    await Promise.resolve();
    await Promise.resolve();
    expect(runtime.controller.settings.rangeFromBar).toBe(2);

    const xml = new MusicXmlSerializer().serialize(twoBarExercise({ title: 'Borrowed' }));
    const input = element<HTMLInputElement>('score-file');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [{ arrayBuffer: () => Promise.resolve(new TextEncoder().encode(xml).buffer) }],
    });
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    // The setting and the box are one thing seen twice: a box still reading
    // "2" over music that is not narrowed is the page telling the reader
    // something untrue about what Start will play.
    expect(runtime.controller.settings.rangeFromBar).toBeNull();
    expect(from.value).toBe('');
  });

  it('gets out of its own way when a file will not open', async () => {
    // Reported from the tablet: a file that fails to import says nothing at
    // all. It did say something - in the middle of the page, where every
    // other failure is said - and the library sheet the file was chosen from
    // stands over exactly that. So the reader was left looking at a list that
    // had not changed.
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { view } = createRig();
    await view.initialize();
    element<HTMLButtonElement>('focus-scores').click();
    expect(element('sheet-scores').hidden).toBe(false);

    const input = element<HTMLInputElement>('score-file');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [
        {
          name: 'bad-apple.mxl',
          arrayBuffer: () => Promise.resolve(new TextEncoder().encode('<not-a-score/>').buffer),
        },
      ],
    });
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(element('sheet-scores').hidden).toBe(true);
    expect(element('score-verdict').hidden).toBe(false);
    // And it says which file, since a reader adding several at once has no
    // other way to tell which of them was refused.
    expect(element('result').textContent).toContain('bad-apple.mxl');
    expect(logged).toHaveBeenCalled();
  });

  it('explains a file it cannot read instead of going quiet', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { view, runtime } = createRig();
    await view.initialize();

    const input = element<HTMLInputElement>('score-file');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [
        {
          arrayBuffer: () =>
            Promise.resolve(new TextEncoder().encode('<shopping><item>milk</item></shopping>').buffer),
        },
      ],
    });
    input.dispatchEvent(new Event('change'));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(runtime.controller.openedExercise).toBeNull();
    // Said in the middle of the page, over the music: the one place a reader
    // is certain to be looking, and where every other failure is said.
    expect(element('score-verdict').hidden).toBe(false);
    expect(element('result').textContent).toContain('Could not open');
    // And somewhere it can be copied from. The notice says one sentence,
    // which is what a reader needs mid-practice - but it cannot be selected
    // on a tablet and carries no stack, so a fault worth reporting had to be
    // read off the screen by hand.
    expect(logged).toHaveBeenCalled();
  });
});
