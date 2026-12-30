// @vitest-environment jsdom
import type { CloudFile } from '../../src/application/ports/ICloudDrive.js';
import { SYNC_AFTER_QUIET_MS } from '../../src/application/DriveSync.js';
import { SKETCHES_FILE, SketchSync } from '../../src/application/SketchSync.js';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { SketchLibrary } from '../../src/application/SketchLibrary.js';
import type { MidiFileEvent } from '../../src/domain/midi/MidiFile.js';
import { InMemorySettingsStore } from '../../src/application/ports/ISettingsStore.js';
import { twoBarExercise } from '../support/fixtures.js';
import {
  createRig,
  element,
  editTheSketch,
  waitFor,
  confirmDeletion,
  confirmByTyping,
  onAFreshPage,
} from '../support/theView.js';

onAFreshPage();

describe('syncing with the drive', () => {
  describe('the library on Google Drive', () => {
    it('fetches what signing in needs when the library pane opens, not on the press', async () => {
      // Google's window opens only in answer to a press, and a press that has
      // to fetch Google's library first has lost the press by the time it asks.
      const rig = createRig();
      await rig.view.initialize();

      document.querySelector<HTMLButtonElement>('button[data-chooses="library"]')?.click();

      expect(rig.drive.prepared).toBe(1);
    });

    it('syncs from the button, and brings a score only the drive has when asked', async () => {
      // His: a new device connects the drive and takes the scores from it.
      const rig = createRig();
      await rig.view.initialize();
      await rig.drive.write('City of Tears.musicxml', '<score/>', null);
      await rig.drive.write(
        'library.json',
        JSON.stringify({
          version: 1,
          scores: [
            {
              id: 'score:City of Tears',
              title: 'City of Tears',
              bars: 8,
              savedAtMs: 1_000,
              openedAtMs: 1_000,
              markedAtMs: 2_000,
              passages: [],
              stars: 4,
              file: 'City of Tears.musicxml',
            },
          ],
        }),
        null,
      );

      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);

      const only = element<HTMLUListElement>('drive-only');
      expect(only.hidden).toBe(false);
      expect(only.textContent).toContain('City of Tears');
      expect(await rig.scoreStore.read('score:City of Tears')).toBeNull();

      only.querySelector<HTMLButtonElement>('button')?.click();
      await waitFor(() => only.hidden === true);

      expect((await rig.scoreStore.read('score:City of Tears'))?.stars).toBe(4);
    });

    it('says how hard each score only the drive has is, a hollow star where only its notes say', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const offeredScore = (title: string, marks: { stars?: number; howHardItLooks?: number }) => ({
        id: `score:${title}`,
        title,
        bars: 8,
        savedAtMs: 1_000,
        openedAtMs: 1_000,
        markedAtMs: 2_000,
        passages: [],
        file: `${title}.musicxml`,
        ...marks,
      });
      await rig.drive.write('Said.musicxml', '<score/>', null);
      await rig.drive.write('Looks.musicxml', '<score/>', null);
      await rig.drive.write('Unknown.musicxml', '<score/>', null);
      await rig.drive.write(
        'library.json',
        JSON.stringify({
          version: 1,
          scores: [
            offeredScore('Said', { stars: 4, howHardItLooks: 6.1 }),
            offeredScore('Looks', { howHardItLooks: 5.2 }),
            offeredScore('Unknown', {}),
          ],
        }),
        null,
      );

      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);

      const said = [...element('drive-only').querySelectorAll('li')].map((row) => row.textContent ?? '');
      expect(said.some((row) => row.includes('Said · 4★'))).toBe(true);
      expect(said.some((row) => row.includes('Looks · 5.2☆'))).toBe(true);
      expect(said.some((row) => row.includes('Unknown') && !row.includes('·'))).toBe(true);
    });

    describe('all the drive has, brought at once', () => {
      /** A drive with these scores and sketches, and a device begun again with nothing kept. */
      async function onAnEmptyDevice(titles: readonly string[], sketches: readonly string[]) {
        const rig = createRig();
        await rig.view.initialize();
        for (const title of titles) {
          await rig.drive.write(`${title}.musicxml`, `<score>${title}</score>`, null);
        }
        await rig.drive.write(
          'library.json',
          JSON.stringify({
            version: 1,
            scores: titles.map((title) => ({
              id: `score:${title}`,
              title,
              bars: 8,
              savedAtMs: 1_000,
              openedAtMs: 1_000,
              markedAtMs: 2_000,
              passages: [],
              file: `${title}.musicxml`,
            })),
          }),
          null,
        );
        const elsewhere = new SketchLibrary(new InMemorySettingsStore(), () => 1_000);
        for (const title of sketches) {
          elsewhere.begin({ events: [], beats: [] }, title, 1_000);
        }
        await new SketchSync({ drive: rig.drive, sketches: elsewhere }).sync(null);
        element<HTMLButtonElement>('drive-sync').click();
        await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
        return { ...rig, all: element<HTMLButtonElement>('drive-bring-all'), status: element('drive-status') };
      }

      it('brings every score and sketch on one press, saying how far it has got', async () => {
        const { all, status, runtime, scoreStore } = await onAnEmptyDevice(['One', 'Two', 'Three'], ['An idea', 'Another']);
        expect(all.textContent).toBe('Bring all here: 3 scores and 2 sketches');
        const said: string[] = [];
        const watching = new MutationObserver(() => said.push(status.textContent ?? ''));
        watching.observe(status, { childList: true });

        all.click();
        expect([all.disabled, element<HTMLButtonElement>('drive-sync').disabled]).toEqual([true, true]);
        await waitFor(() => status.textContent?.startsWith('Brought') === true);

        expect(status.textContent).toBe('Brought here 3 scores and 2 sketches.');
        expect((await scoreStore.list()).map((score) => score.title).sort()).toEqual(['One', 'Three', 'Two']);
        expect((await scoreStore.read('score:Two'))?.musicXml).toBe('<score>Two</score>');
        expect(runtime.sketches.list().map((sketch) => sketch.title).sort()).toEqual(['An idea', 'Another']);
        // The two sketches in one go, and then the scores one by one.
        expect(said).toEqual(expect.arrayContaining(['Bringing here… 2 of 5', 'Bringing here… 4 of 5']));
        expect([all.hidden, element('drive-only').hidden, all.disabled]).toEqual([true, true, false]);
      });

      it('is not there for one, which has a button of its own, nor for what is here already', async () => {
        const { all, runtime } = await onAnEmptyDevice(['One'], ['An idea']);
        expect(all.hidden).toBe(false);

        element('drive-only').querySelector<HTMLButtonElement>('button')?.click();
        await waitFor(() => element('drive-only').hidden === true);
        expect(runtime.scores.list()).toHaveLength(1);

        expect(all.hidden).toBe(true);
      });

      it('keeps what had come where the drive stops answering, and brings the rest on another press', async () => {
        const { all, status, drive, scoreStore } = await onAnEmptyDevice(['One', 'Two', 'Three'], []);
        const read = drive.read.bind(drive);
        const reading = vi.spyOn(drive, 'read').mockImplementation(async (id) => {
          const text = await read(id);
          if (text.includes('<score>Three')) {
            throw new Error('Google Drive could not be reached.');
          }
          return text;
        });

        all.click();
        await waitFor(() => status.textContent?.startsWith('Brought') === true);
        expect(status.textContent).toBe('Brought here 1 score. Not brought: 2 scores. Google Drive could not be reached.');
        expect((await scoreStore.list()).map((score) => score.title)).toEqual(['One']);
        expect([all.hidden, all.textContent]).toEqual([false, 'Bring all here: 2 scores']);

        reading.mockRestore();
        all.click();
        await waitFor(() => status.textContent === 'Brought here 2 scores.');
        expect(await scoreStore.list()).toHaveLength(3);
      });

      it('passes over a score whose document is gone from the drive, and says it did not come', async () => {
        const { all, status, drive, scoreStore } = await onAnEmptyDevice(['One', 'Two', 'Three'], []);
        // The first of them, so that what is passed over is not only the end.
        drive.files.delete('One.musicxml');

        all.click();
        await waitFor(() => status.textContent?.startsWith('Brought') === true);

        expect(status.textContent).toBe('Brought here 2 scores. Not brought: 1 score.');
        expect((await scoreStore.list()).map((score) => score.title).sort()).toEqual(['Three', 'Two']);
      });

      it('does not say that a score came which the browser would not keep', async () => {
        const { all, status, scoreStore } = await onAnEmptyDevice(['One', 'Two'], []);
        vi.spyOn(scoreStore, 'write').mockResolvedValue(undefined);

        all.click();
        await waitFor(() => status.textContent?.startsWith('Bringing') === false);

        expect(status.textContent).toBe('Nothing was brought here. Not brought: 2 scores.');
        expect(all.hidden).toBe(false);
      });
    });

    it('offers a score only the drive has by two icons, and takes it off the drive when the word is typed', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const offeredScore = (title: string, at: number) => ({
        id: `score:${title}`,
        title,
        bars: 8,
        savedAtMs: 1_000,
        openedAtMs: 1_000 + at,
        markedAtMs: 2_000,
        passages: [],
        file: `${title}.musicxml`,
      });
      await rig.drive.write('City of Tears.musicxml', '<score/>', null);
      await rig.drive.write('Clair de Lune.musicxml', '<score/>', null);
      await rig.drive.write(
        'library.json',
        JSON.stringify({ version: 1, scores: [offeredScore('City of Tears', 0), offeredScore('Clair de Lune', 1)] }),
        null,
      );
      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
      const only = element<HTMLUListElement>('drive-only');
      const rowOf = (title: string): HTMLLIElement | undefined =>
        [...only.querySelectorAll('li')].find((row) => row.textContent?.includes(title) === true);
      const buttonsOf = (title: string): HTMLButtonElement[] => [...(rowOf(title)?.querySelectorAll('button') ?? [])];

      // Two icons and no words, each saying what it does in its title and to a screen reader.
      expect(buttonsOf('City of Tears').map((button) => [button.title, button.getAttribute('aria-label'), button.textContent])).toEqual([
        ['Bring here', 'Bring City of Tears here', ''],
        ['Delete from the drive', 'Delete City of Tears from the drive', ''],
      ]);
      expect(buttonsOf('City of Tears').every((button) => button.querySelector('svg path') !== null)).toBe(true);

      // Asked for in words; cancelled, it stays.
      buttonsOf('City of Tears')[1]?.click();
      expect(element('confirm-text').textContent).toBe(
        'Delete City of Tears from the drive? A device that still has it will send it back at its next sync. Type DELETE to confirm.',
      );
      element<HTMLButtonElement>('confirm-no').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(rig.drive.files.has('City of Tears.musicxml')).toBe(true);
      // Typed, it goes: off the drive's list, its document into the bin, and off the list here.
      buttonsOf('City of Tears')[1]?.click();
      await confirmByTyping();
      await waitFor(() => rowOf('City of Tears') === undefined);
      expect(rig.drive.files.has('City of Tears.musicxml')).toBe(false);
      expect(rig.drive.files.get('library.json')?.content).not.toContain('City of Tears');
      expect(only.hidden).toBe(false);
      expect(await rig.scoreStore.read('score:City of Tears')).toBeNull();

      // Refused by the drive, it says so, and both can be pressed again.
      const write = rig.drive.write.bind(rig.drive);
      rig.drive.write = () => Promise.reject(new Error('The drive refused it.'));
      buttonsOf('Clair de Lune')[1]?.click();
      await confirmByTyping();
      await waitFor(() => element('drive-status').textContent === 'The drive refused it.');
      expect(buttonsOf('Clair de Lune').map((button) => button.disabled)).toEqual([false, false]);
      rig.drive.write = write;
      // The last gone, the list goes.
      buttonsOf('Clair de Lune')[1]?.click();
      await confirmByTyping();
      await waitFor(() => only.hidden === true);
    });

    it('offers from the button the sketches the drive has, brings one here when asked, and leaves the one open as it is where it has a change to undo', async () => {
      const rig = createRig();
      await rig.view.initialize();
      // Another device, on the same drive.
      const other = new SketchLibrary(new InMemorySettingsStore(), () => 1);
      const otherSync = new SketchSync({ drive: rig.drive, sketches: other });
      const played = [
        { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: 400, midi: 60 },
      ];
      const beats = [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 }));
      const theirs = other.begin({ events: played, beats }, 'From the iPad', 5);
      await otherSync.sync(null);
      const offered = element<HTMLUListElement>('drive-sketches');
      const said = element('drive-sketches-said');
      expect([offered.hidden, said.hidden]).toEqual([true, true]);

      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
      expect(element('drive-status').textContent).toContain('Sketches sent 0, brought here 0.');
      expect([offered.hidden, said.hidden]).toEqual([false, false]);
      expect(offered.textContent).toContain('From the iPad · 1 note');
      expect(rig.sketches.list()).toEqual([]);

      // Brought when asked, into the list of sketches open on the page.
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      offered.querySelector<HTMLButtonElement>('button')?.click();
      await waitFor(() => element('sketches-list').textContent?.includes('From the iPad') === true);
      // Still on the drive's list, now to be taken off this device.
      expect([offered.hidden, said.hidden]).toEqual([false, false]);
      expect(offered.querySelector('button')?.title).toBe('Take off this device');

      const sync = async (): Promise<void> => {
        element('drive-status').textContent = '';
        element<HTMLButtonElement>('drive-sync').click();
        await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
      };
      // Renamed and added to on the other device while it is open here, with
      // nothing changed in it here: taken, and drawn as it is now.
      other.rename(theirs.id, 'Renamed on the iPad');
      other.changeTheNotes(theirs.id, [
        ...played,
        { kind: 'noteOn' as const, atMs: 500, midi: 64, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: 900, midi: 64 },
      ]);
      await otherSync.sync(null);
      await editTheSketch();
      expect(rig.view.rollScene?.notes).toHaveLength(1);
      await sync();
      expect(element('drive-status').textContent).toContain('Sketches sent 0, brought here 1.');
      expect(rig.sketches.find(theirs.id)?.title).toBe('Renamed on the iPad');
      expect(rig.view.rollScene?.notes).toHaveLength(2);
      // With a change made in it here, and undone, which a redo is of: left as it is.
      element<HTMLButtonElement>('roll-mark').click();
      element<HTMLSelectElement>('roll-mark-dynamic').value = 'f';
      element<HTMLButtonElement>('roll-mark-yes').click();
      element<HTMLButtonElement>('roll-undo').click();
      other.rename(theirs.id, 'Renamed again');
      await otherSync.sync(null);
      await sync();
      expect(rig.sketches.find(theirs.id)?.title).toBe('Renamed on the iPad');
      // Shut, it is open no longer, and is taken - what was changed here kept among its versions.
      element<HTMLButtonElement>('roll-close').click();
      await sync();
      expect(rig.sketches.find(theirs.id)?.title).toBe('Renamed again');
      expect(rig.sketches.list()).toHaveLength(1);
      // Kept as the change here began; the same again before the drive's, it is not kept twice.
      expect(rig.sketchVersions.of(theirs.id).map((version) => version.sketch.title)).toContain('Renamed on the iPad');
    });

    it("refuses a change to the sketch open while the drive's is being taken underneath it, and draws the drive's after", async () => {
      const rig = createRig();
      await rig.view.initialize();
      const played = [
        { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: 400, midi: 60 },
      ];
      const beats = [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 }));
      const mine = rig.sketches.begin({ events: played, beats }, 'Both', 1);
      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
      // Added to on the other device.
      const other = new SketchLibrary(new InMemorySettingsStore(), () => 1);
      const otherSync = new SketchSync({ drive: rig.drive, sketches: other });
      await otherSync.bringHere(mine.id);
      other.changeTheNotes(mine.id, [
        ...played,
        { kind: 'noteOn' as const, atMs: 500, midi: 64, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: 900, midi: 64 },
      ]);
      await otherSync.sync(null);
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      // Another sketch begun here, for the sync to send - and held as it
      // writes the sketches, the drive's already taken here by then.
      rig.sketches.begin({ events: played, beats }, 'Only here', 1);
      let written: () => void = () => undefined;
      const write = rig.drive.write.bind(rig.drive);
      rig.drive.write = (name, content, replacing) =>
        name !== SKETCHES_FILE
          ? write(name, content, replacing)
          : new Promise((resolve) => {
              written = () => {
                rig.drive.write = write;
                resolve(write(name, content, replacing));
              };
            });
      element('drive-status').textContent = '';
      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => (rig.sketches.find(mine.id)?.noteCount ?? 0) === 2);
      expect(rig.view.rollScene?.notes).toHaveLength(1);
      // A change from the notes drawn, refused.
      element<HTMLButtonElement>('roll-mark').click();
      element<HTMLSelectElement>('roll-mark-dynamic').value = 'f';
      element<HTMLButtonElement>('roll-mark-yes').click();
      expect(rig.sketches.find(mine.id)?.noteCount).toBe(2);
      expect(rig.sketches.find(mine.id)?.events.some((event) => event.kind === 'dynamic')).toBe(false);
      written();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
      expect(rig.view.rollScene?.notes).toHaveLength(2);
      // And once it is over, changed as ever.
      element<HTMLButtonElement>('roll-mark').click();
      element<HTMLSelectElement>('roll-mark-dynamic').value = 'f';
      element<HTMLButtonElement>('roll-mark-yes').click();
      expect(rig.sketches.find(mine.id)?.events.some((event) => event.kind === 'dynamic')).toBe(true);
    });

    it('lists every sketch the drive has, to look at as it is there, and takes one off this device only where the drive has it as it is here', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const played = [
        { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: 400, midi: 60 },
      ];
      const beats = [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 }));
      const mine = rig.sketches.begin({ events: played, beats }, 'Mine', 4);
      const other = new SketchLibrary(new InMemorySettingsStore(), () => 1);
      other.begin(
        {
          events: [
            ...played,
            { kind: 'noteOn' as const, atMs: 500, midi: 64, velocity: 0.5 },
            { kind: 'drumOn' as const, atMs: 500, midi: 36, velocity: 0.5 },
            { kind: 'drumOff' as const, atMs: 600, midi: 36 },
            { kind: 'noteOff' as const, atMs: 900, midi: 64 },
          ],
          beats,
        },
        'Theirs',
        5,
      );
      await new SketchSync({ drive: rig.drive, sketches: other }).sync(null);
      const sync = async (): Promise<void> => {
        element('drive-status').textContent = '';
        element<HTMLButtonElement>('drive-sync').click();
        await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
      };
      await sync();
      const listed = element<HTMLUListElement>('drive-sketches');
      const rowOf = (title: string): HTMLLIElement | undefined =>
        [...listed.querySelectorAll('li')].find((row) => row.textContent?.includes(title) === true);
      const buttonsOf = (title: string): HTMLButtonElement[] => [...(rowOf(title)?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
      const idle = (title: string): boolean[] => buttonsOf(title).map((button) => button.dataset['idle'] === 'true');

      // Both, newest first: the one here to be taken off it, and not off the
      // drive, which this device would send it back to.
      expect([...listed.querySelectorAll('li')].map((row) => row.querySelector('span')?.textContent)).toEqual([
        'Theirs · 2 notes, 1 drum hit',
        'Mine · 1 note',
      ]);
      expect(buttonsOf('Theirs').map((button) => button.title)).toEqual([
        'Bring here',
        'Look at it as the drive has it',
        'Delete from the drive',
      ]);
      expect(idle('Theirs')).toEqual([false, false, false]);
      expect(buttonsOf('Mine')[0]?.title).toBe('Take off this device');
      expect(idle('Mine')).toEqual([false, false, true]);
      buttonsOf('Mine')[2]?.click();
      expect(element('drive-status').textContent).toBe(
        'This device has it too, and would send it back at the next sync: take it off this device first.',
      );
      expect(element('sheet-confirm').hidden).toBe(true);

      // Looked at as the drive has it, the settings stepping aside: not to be edited.
      element('sheet-settings').hidden = false;
      buttonsOf('Theirs')[1]?.click();
      expect([element('sheet-settings').hidden, element('sheet-roll').hidden]).toEqual([true, false]);
      expect(element('roll-title').textContent).toBe('Theirs');
      expect(rig.view.rollScene?.notes).toHaveLength(2);
      expect(element('roll-edit').dataset['idle']).toBe('true');
      expect(element('roll-edit').title).toBe('Edit the notes. Only a sketch kept here is edited: bring this one here first.');
      expect(rig.sketches.find(other.list()[0]?.id ?? '')).toBeNull();
      element<HTMLButtonElement>('roll-close').click();

      // Changed here since the drive had it: refused, asked when pressed.
      rig.sketches.rename(mine.id, 'Mine, renamed');
      buttonsOf('Mine')[0]?.click();
      expect(element('drive-status').textContent).toBe('Changed here since the last sync: sync first, or the change is lost.');
      expect(rig.sketches.find(mine.id)).not.toBeNull();
      expect(idle('Mine')[0]).toBe(true);
      // Synced, it goes from here, and stays on the drive's list, to bring back.
      await sync();
      expect(idle('Mine, renamed')).toEqual([false, false, true]);
      buttonsOf('Mine, renamed')[0]?.click();
      expect(rig.sketches.find(mine.id)).toBeNull();
      expect(buttonsOf('Mine, renamed').map((button) => button.title)).toEqual([
        'Bring here',
        'Look at it as the drive has it',
        'Delete from the drive',
      ]);
      expect(idle('Mine, renamed')).toEqual([false, false, false]);
    });

    it('takes a sketch offered off the drive when the word is typed, and says so where it cannot', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const other = new SketchLibrary(new InMemorySettingsStore(), () => 1);
      const played = [
        { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: 400, midi: 60 },
      ];
      const beats = [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 }));
      other.begin({ events: played, beats }, 'Unwanted', 5);
      other.begin({ events: played, beats }, 'Wanted', 4);
      await new SketchSync({ drive: rig.drive, sketches: other }).sync(null);
      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
      const offered = element<HTMLUListElement>('drive-sketches');
      const rowOf = (title: string): HTMLLIElement | undefined =>
        [...offered.querySelectorAll('li')].find((row) => row.textContent?.includes(title) === true);
      const removeOf = (title: string): HTMLButtonElement | null | undefined =>
        [...(rowOf(title)?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
          (button) => button.title === 'Delete from the drive',
        );
      const onTheDrive = async (): Promise<string[]> =>
        [...(await new SketchSync({ drive: rig.drive, sketches: new SketchLibrary(new InMemorySettingsStore(), () => 1) }).sync(null)).onTheDrive].map(
          ({ title }) => title,
        );

      // Asked for in words, and refused without them.
      removeOf('Unwanted')?.click();
      expect(element('confirm-text').textContent).toBe(
        'Delete Unwanted from the drive? A device that still has it will send it back at its next sync. Type DELETE to confirm.',
      );
      await confirmDeletion();
      expect(await onTheDrive()).toEqual(['Unwanted', 'Wanted']);
      // Cancelled, it stays.
      element<HTMLButtonElement>('confirm-no').click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(removeOf('Unwanted')?.disabled).toBe(false);
      expect(await onTheDrive()).toEqual(['Unwanted', 'Wanted']);
      removeOf('Unwanted')?.click();
      await confirmByTyping();
      await waitFor(() => rowOf('Unwanted') === undefined);
      expect(await onTheDrive()).toEqual(['Wanted']);
      expect(offered.hidden).toBe(false);
      // Refused by the drive, it says so and can be asked again.
      const write = rig.drive.write.bind(rig.drive);
      rig.drive.write = () => Promise.reject(new Error('The drive refused it.'));
      removeOf('Wanted')?.click();
      await confirmByTyping();
      await waitFor(() => element('drive-status').textContent === 'The drive refused it.');
      expect(removeOf('Wanted')?.disabled).toBe(false);
      expect(rowOf('Wanted')?.querySelector<HTMLButtonElement>('button')?.disabled).toBe(false);
      rig.drive.write = write;
      // The last gone, the list and its line go.
      removeOf('Wanted')?.click();
      await confirmByTyping();
      await waitFor(() => offered.hidden === true);
      expect(element('drive-sketches-said').hidden).toBe(true);
      expect(await onTheDrive()).toEqual([]);
      expect(rig.sketches.list()).toEqual([]);
    });

    it('says so where a sketch offered is no longer on the drive when it is asked for', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const other = new SketchLibrary(new InMemorySettingsStore(), () => 1);
      other.begin(
        {
          events: [
            { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: 400, midi: 60 },
          ],
          beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Fleeting',
        5,
      );
      await new SketchSync({ drive: rig.drive, sketches: other }).sync(null);
      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);

      await rig.drive.write('sketches.json', JSON.stringify({ version: 1, sketches: [] }), null);
      const bring = element('drive-sketches').querySelector<HTMLButtonElement>('button');
      bring?.click();
      await waitFor(() => element('drive-status').textContent === 'That sketch is no longer on the drive.');
      expect(bring?.disabled).toBe(false);
      expect(element('drive-sketches').hidden).toBe(false);
      expect(rig.sketches.list()).toEqual([]);
    });

    it("offers the drive's newer copy of a sketch as it is opened, to take it or keep this one, and asks nothing where syncing was not asked for", async () => {
      const rig = createRig();
      await rig.view.initialize();
      const other = new SketchLibrary(new InMemorySettingsStore(), () => 1);
      const otherSync = new SketchSync({ drive: rig.drive, sketches: other });
      const played = (count: number): MidiFileEvent[] =>
        Array.from({ length: count }, (_, at) => [
          { kind: 'noteOn' as const, atMs: at * 500, midi: 60 + at, velocity: 0.5 },
          { kind: 'noteOff' as const, atMs: at * 500 + 400, midi: 60 + at },
        ]).flat();
      const beats = [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 }));
      const idea = other.begin({ events: played(1), beats }, 'Idea', 6);
      await otherSync.sync(null);
      await rig.runtime.sketchSync.bringHere(idea.id);
      // Changed on the other device since.
      other.changeTheNotes(idea.id, played(3));
      await otherSync.sync(null);
      const open = async (): Promise<void> => {
        element<HTMLButtonElement>('focus-scores').click();
        element<HTMLButtonElement>('scores-show-sketches').click();
        await editTheSketch();
      };
      const offered = async (): Promise<boolean> => {
        await new Promise((done) => setTimeout(done, 0));
        await new Promise((done) => setTimeout(done, 0));
        return !element('sheet-offer').hidden;
      };

      // Syncing asked for and not signed in, which would ask for a window; or
      // signed in and syncing not asked for: the drive is not asked.
      for (const [signedIn, offerToSync] of [[false, true], [true, false]] as const) {
        rig.drive.signedIn = signedIn;
        rig.runtime.controller.updateSettings({ offerToSync });
        await open();
        expect(await offered(), `${String(signedIn)} ${String(offerToSync)}`).toBe(false);
        element<HTMLButtonElement>('roll-close').click();
      }
      rig.drive.signedIn = true;
      rig.runtime.controller.updateSettings({ offerToSync: true });

      // Nothing changed here: newer, and taken - this one among its versions, the drawing of the drive's.
      await open();
      expect(await offered()).toBe(true);
      expect(element('offer-text').textContent).toBe('The drive has a newer version of “Idea”, changed on another device.');
      element<HTMLButtonElement>('offer-take').click();
      expect(element('sheet-offer').hidden).toBe(true);
      expect(rig.sketches.find(idea.id)?.noteCount).toBe(3);
      expect(rig.view.rollScene?.notes).toHaveLength(3);
      expect(rig.sketchVersions.of(idea.id).map((version) => [version.why, version.sketch.noteCount])).toEqual([['drive', 1]]);
      element<HTMLButtonElement>('roll-close').click();
      // In step now: nothing to offer.
      await open();
      expect(await offered()).toBe(false);
      element<HTMLButtonElement>('roll-close').click();

      // Changed on both: kept here, the drive's among its versions, and this one to be sent.
      other.changeTheNotes(idea.id, played(4));
      await otherSync.sync(null);
      rig.sketches.rename(idea.id, 'Idea, here');
      await open();
      expect(await offered()).toBe(true);
      expect(element('offer-text').textContent).toBe('“Idea, here” was changed here and on another device.');
      element<HTMLButtonElement>('offer-keep').click();
      expect(rig.sketches.find(idea.id)?.noteCount).toBe(3);
      expect(rig.sketchVersions.of(idea.id)[0]?.why).toBe('passed over');
      expect(rig.sketchVersions.of(idea.id)[0]?.sketch.noteCount).toBe(4);
      expect(rig.sketches.forTheDrive()[0]?.unsent).toBe(true);
      element<HTMLButtonElement>('roll-close').click();

      // Not now, by Escape: both left as they are.
      other.changeTheNotes(idea.id, played(2));
      await otherSync.sync(null);
      await rig.runtime.sketchSync.sync(null);
      other.changeTheNotes(idea.id, played(5));
      await otherSync.sync(null);
      const before = rig.sketches.find(idea.id);
      await open();
      expect(await offered()).toBe(true);
      document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Escape' }));
      expect(element('sheet-offer').hidden).toBe(true);
      expect(rig.sketches.find(idea.id)).toEqual(before);
      element<HTMLButtonElement>('roll-close').click();

      // Another sketch opened before the drive answered: nothing offered over it.
      // Drums only, so neither is written down first and each opens at once.
      const kicks = (count: number): MidiFileEvent[] =>
        Array.from({ length: count }, (_, at) => [
          { kind: 'drumOn' as const, atMs: at * 500, midi: 36, velocity: 0.5 },
          { kind: 'drumOff' as const, atMs: at * 500 + 100, midi: 36 },
        ]).flat();
      const drums = other.begin({ events: kicks(1), beats }, 'Drums', 7);
      await otherSync.sync(null);
      await rig.runtime.sketchSync.bringHere(drums.id);
      other.changeTheNotes(drums.id, kicks(2));
      await otherSync.sync(null);
      rig.sketches.begin({ events: kicks(1), beats }, 'Mine', 8);
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      const editOf = (title: string): HTMLButtonElement | null =>
        element('sketches-list').querySelector<HTMLButtonElement>(`button[aria-label="Edit ${title}"]`);
      editOf('Drums')?.click();
      editOf('Mine')?.click();
      expect(await offered()).toBe(false);
      expect(rig.view.drawingShown.theOtherRollShowing?.what).toBe('Mine');

      // A drive that cannot be reached says nothing on the page, and its reason in the console.
      element<HTMLButtonElement>('roll-close').click();
      const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      onTestFinished(() => {
        said.mockRestore();
      });
      rig.drive.list = (): Promise<readonly CloudFile[]> => Promise.reject(new Error('offline'));
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      editOf('Drums')?.click();
      expect(await offered()).toBe(false);
      expect(said).toHaveBeenCalledWith('Could not ask the drive about the sketch opened.', expect.any(Error));
    });

    it('says where a sync kept the change made here to a sketch changed on two devices at once, and says nothing of it where there was none', async () => {
      const rig = createRig();
      await rig.view.initialize();
      const other = new SketchLibrary(new InMemorySettingsStore(), () => 1);
      const otherSync = new SketchSync({ drive: rig.drive, sketches: other });
      const played = [
        { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.5 },
        { kind: 'noteOff' as const, atMs: 400, midi: 60 },
      ];
      const beats = [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 }));
      const both = other.begin({ events: played, beats }, 'Both', 6);
      await otherSync.sync(null);
      await rig.runtime.sketchSync.bringHere(both.id);
      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
      expect(element('drive-status').textContent).not.toContain('two devices');

      other.rename(both.id, 'Both, there');
      await otherSync.sync(null);
      rig.sketches.rename(both.id, 'Both, here');
      element('drive-status').textContent = '';
      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);

      expect(element('drive-status').textContent).toContain(
        "Sketches sent 0, brought here 1; 1 changed on two devices at once: the drive's taken, this device's kept among its versions.",
      );
      // No second sketch in the list: this device's change is a version of the one.
      expect(rig.sketches.list().map((sketch) => sketch.title)).toEqual(['Both, there']);
      expect(rig.sketchVersions.of(both.id)[0]?.sketch.title).toBe('Both, here');
    });

    it('shows in the open drawer the chords a sync brought from another device', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.sketches.begin(
        {
          events: [
            { kind: 'noteOn' as const, atMs: 2_000, midi: 60, velocity: 0.5 },
            { kind: 'noteOff' as const, atMs: 2_400, midi: 60 },
          ],
          beats: [0, 500].map((atMs, beat) => ({ atMs, beat, beatsInBar: 4 })),
        },
        'Synced chords',
        1,
      );
      element<HTMLButtonElement>('focus-scores').click();
      element<HTMLButtonElement>('scores-show-sketches').click();
      await editTheSketch();
      element<HTMLButtonElement>('roll-chords-open').click();
      const names = (): string[] =>
        [...element('roll-chords-list').querySelectorAll('.roll-chords__chord--kept .roll-chords__name')].map(
          (name) => name.textContent ?? '',
        );
      expect(names()).toEqual([]);

      const other = new SketchLibrary(new InMemorySettingsStore(), () => 1);
      other.keepTheChord([57, 60, 64]);
      await new SketchSync({ drive: rig.drive, sketches: other }).sync(null);
      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
      expect(names()).toEqual(['Am']);
    });

    it('says what went wrong rather than nothing', async () => {
      const rig = createRig();
      await rig.view.initialize();
      rig.drive.connect = () => Promise.reject(new Error('Google could not be reached.'));

      element<HTMLButtonElement>('drive-sync').click();
      await waitFor(() => element('drive-status').textContent === 'Google could not be reached.');

      expect(element<HTMLButtonElement>('drive-sync').disabled).toBe(false);
    });

    it('offers a sign-in by code only where the build has the client for it', async () => {
      const without = createRig();
      await without.view.initialize();
      expect(element('drive-code').hidden).toBe(true);

      const rig = createRig();
      rig.drive.available = true;
      await rig.view.initialize();
      expect(element('drive-code').hidden).toBe(false);
    });

    it('shows the code while it waits, and syncs once it is entered', async () => {
      const rig = createRig();
      rig.drive.available = true;
      let entered = (): void => undefined;
      rig.drive.signInWithCode = (show) => {
        show({ code: 'ABCD-EFGH', url: 'https://www.google.com/device' });
        return new Promise<void>((done) => {
          entered = done;
        });
      };
      await rig.view.initialize();

      element<HTMLButtonElement>('drive-code').click();
      await waitFor(() => element('drive-status').textContent?.includes('ABCD-EFGH') === true);
      expect(element('drive-status').textContent).toContain('https://www.google.com/device');
      expect(element<HTMLButtonElement>('drive-code').disabled).toBe(true);

      entered();
      await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
      expect(element<HTMLButtonElement>('drive-code').disabled).toBe(false);
    });

    it('says why a sign-in by code did not happen, and syncs nothing', async () => {
      const rig = createRig();
      rig.drive.available = true;
      let connected = 0;
      rig.drive.connect = () => {
        connected += 1;
        return Promise.resolve();
      };
      rig.drive.signInWithCode = () => Promise.reject(new Error('The sign-in was refused on the other device.'));
      await rig.view.initialize();

      element<HTMLButtonElement>('drive-code').click();
      await waitFor(
        () => element('drive-status').textContent === 'The sign-in was refused on the other device.',
      );

      expect(connected).toBe(0);
      expect(element<HTMLButtonElement>('drive-code').disabled).toBe(false);
    });
  });

  describe('a Sync button by the clock', () => {
    it('stays away unless asked, whatever there is to send', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Clair de Lune' }), Date.now());

      rig.runtime.controller.updateSettings({ offerToSync: false });

      expect(element<HTMLButtonElement>('score-sync').hidden).toBe(true);
    });

    it('stands by the clock when asked and something is new, and goes once synced', async () => {
      // His: a button beside the clock when there is something to sync, and
      // only if he has turned it on.
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Clair de Lune' }), Date.now());

      rig.runtime.controller.updateSettings({ offerToSync: true });
      const button = element<HTMLButtonElement>('score-sync');
      expect(button.hidden).toBe(false);

      button.click();
      await waitFor(() => button.hidden === true);

      expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(true);
    });

    it('keeps the button up and says so when the sync fails', async () => {
      const rig = createRig();
      await rig.view.initialize();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Clair de Lune' }), Date.now());
      rig.runtime.controller.updateSettings({ offerToSync: true });
      rig.drive.connect = () => Promise.reject(new Error('Google could not be reached.'));

      element<HTMLButtonElement>('score-sync').click();
      await waitFor(() => element('score-sync-text').textContent === 'Sync failed');

      expect(element<HTMLButtonElement>('score-sync').hidden).toBe(false);
      expect(element<HTMLButtonElement>('score-sync').title).toBe('Google could not be reached.');
    });
  });

  describe('the Sync button pressing itself', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /** A rig signed in to its drive, with a score kept and the button asked for. */
    async function signedInWithAScoreToSend(): Promise<ReturnType<typeof createRig>> {
      const rig = createRig();
      rig.drive.signedIn = true;
      await rig.view.initialize();
      await rig.runtime.scores.keep(twoBarExercise({ title: 'Clair de Lune' }), Date.now());
      rig.runtime.controller.updateSettings({ offerToSync: true });
      return rig;
    }

    it('presses itself ten seconds after the last change', async () => {
      // His: "я хочу щоб ця кнопка сама натискалася 30 секунд".
      const rig = await signedInWithAScoreToSend();
      const button = element<HTMLButtonElement>('score-sync');
      expect(button.hidden).toBe(false);

      await vi.advanceTimersByTimeAsync(SYNC_AFTER_QUIET_MS - 1_000);
      expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(false);

      await vi.advanceTimersByTimeAsync(2_000);
      await vi.waitFor(() => {
        expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(true);
      });
      expect(button.hidden).toBe(true);
    });

    it('presses itself no more once the view has gone', async () => {
      const rig = await signedInWithAScoreToSend();
      expect(element<HTMLButtonElement>('score-sync').hidden).toBe(false);

      rig.view.dispose();
      await vi.advanceTimersByTimeAsync(SYNC_AFTER_QUIET_MS + 1_000);
      expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(false);
    });

    it('leaves how a sync ended on the button, and stands it no more, once the view has gone', async () => {
      const rig = await signedInWithAScoreToSend();
      const button = element<HTMLButtonElement>('score-sync');
      button.click();
      await vi.waitFor(() => {
        expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(true);
      });
      expect(button.dataset['syncEnded']).toBe('synced');

      rig.view.dispose();
      await vi.advanceTimersByTimeAsync(1_000);
      expect([button.hidden, button.dataset['syncEnded']]).toEqual([false, 'synced']);
    });

    it('syncs as the page opens and as it is come back to, where it can without a press, at most once a minute', async () => {
      const rig = createRig();
      // What another device left on the drive.
      const other = new SketchLibrary(new InMemorySettingsStore(), () => 1);
      other.begin(
        { events: [{ kind: 'noteOn', atMs: 0, midi: 60, velocity: 0.5 }, { kind: 'noteOff', atMs: 400, midi: 60 }], beats: [] },
        'From the iPad',
        5,
      );
      await new SketchSync({ drive: rig.drive, sketches: other }).sync(null);
      let listed = 0;
      const list = rig.drive.list.bind(rig.drive);
      rig.drive.list = () => {
        listed += 1;
        return list();
      };
      const seen = (state: DocumentVisibilityState): void => {
        Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      rig.drive.signedIn = true;
      rig.runtime.controller.updateSettings({ offerToSync: true });
      try {
        // Opened: synced with nothing changed here, and what the other device sent is offered.
        await rig.view.initialize();
        await vi.waitFor(() => {
          expect(element('drive-sketches').textContent).toContain('From the iPad');
        });
        const once = listed;
        expect(once).toBeGreaterThan(0);
        // Left and come back to within the minute: nothing; after it, again.
        seen('hidden');
        await vi.advanceTimersByTimeAsync(30_000);
        seen('visible');
        await vi.advanceTimersByTimeAsync(1_000);
        expect(listed).toBe(once);
        // Leaving after it is no coming back.
        await vi.advanceTimersByTimeAsync(30_000);
        seen('hidden');
        await vi.advanceTimersByTimeAsync(1_000);
        expect(listed).toBe(once);
        seen('visible');
        await vi.waitFor(() => {
          expect(listed).toBeGreaterThan(once);
        });
        // Not where Google would need a press to be asked.
        const twice = listed;
        rig.drive.signedIn = false;
        seen('hidden');
        await vi.advanceTimersByTimeAsync(61_000);
        seen('visible');
        await vi.advanceTimersByTimeAsync(1_000);
        expect(listed).toBe(twice);
        // Nor where syncing was not asked for.
        rig.drive.signedIn = true;
        rig.runtime.controller.updateSettings({ offerToSync: false });
        seen('hidden');
        await vi.advanceTimersByTimeAsync(61_000);
        seen('visible');
        await vi.advanceTimersByTimeAsync(1_000);
        expect(listed).toBe(twice);
      } finally {
        Reflect.deleteProperty(document, 'visibilityState');
      }
    });

    it('does not sync as the page opens without a press where Google would need one', async () => {
      const rig = createRig();
      let listed = 0;
      const list = rig.drive.list.bind(rig.drive);
      rig.drive.list = () => {
        listed += 1;
        return list();
      };
      rig.runtime.controller.updateSettings({ offerToSync: true });
      await rig.view.initialize();
      await vi.advanceTimersByTimeAsync(1_000);
      expect(listed).toBe(0);
    });

    it('waits for ten seconds of quiet, so a run of changes goes together', async () => {
      const rig = await signedInWithAScoreToSend();

      await vi.advanceTimersByTimeAsync(SYNC_AFTER_QUIET_MS - 3_000);
      rig.runtime.controller.updateSettings({ previewSeconds: 3 });
      await vi.advanceTimersByTimeAsync(SYNC_AFTER_QUIET_MS - 1_000);
      expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(false);

      await vi.advanceTimersByTimeAsync(2_000);
      await vi.waitFor(() => {
        expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(true);
      });
    });

    it('says it is syncing on the button while it does, and how far it has got', async () => {
      const rig = await signedInWithAScoreToSend();
      let answer: (files: readonly CloudFile[]) => void = () => undefined;
      const list = rig.drive.list.bind(rig.drive);
      rig.drive.list = () =>
        new Promise((resolve) => {
          answer = resolve;
        });
      let written: () => void = () => undefined;
      const write = rig.drive.write.bind(rig.drive);
      rig.drive.write = (name, content, replacing) =>
        new Promise((resolve) => {
          written = () => {
            rig.drive.write = write;
            resolve(write(name, content, replacing));
          };
        });

      await vi.advanceTimersByTimeAsync(SYNC_AFTER_QUIET_MS + 1_000);

      const button = element<HTMLButtonElement>('score-sync');
      expect(button.hidden).toBe(false);
      expect(element('score-sync-text').textContent).toBe('Syncing…');
      expect(button.dataset['sync']).toBe('syncing');
      // Before the drive has said what it holds, there is no knowing how much there is to do.
      expect(button.dataset['syncMeasured']).toBe('false');
      expect(button.style.getPropertyValue('--sync-share')).toBe('');
      expect(element('drive-status').textContent).toBe('Syncing…');

      // An empty folder: the score to send, the list written and the folder
      // listed again, and the settings, the sketches and the backup as much
      // as they can ask - one of fourteen answered.
      rig.drive.list = list;
      answer([]);
      await vi.waitFor(() => {
        expect(button.dataset['syncMeasured']).toBe('true');
      });
      expect(button.style.getPropertyValue('--sync-share')).toBe((1 / 14).toFixed(3));
      expect(element('drive-status').textContent).toBe('Syncing… 7%');

      written();
      await vi.waitFor(() => {
        expect(element('drive-status').textContent).toMatch(/^Synced\./);
      });
      // Done, the edge is the button's own again.
      expect(button.dataset['syncMeasured']).toBeUndefined();
      expect(button.style.getPropertyValue('--sync-share')).toBe('');
    });

    it('waits for a press, and says so, where Google would have to be asked', async () => {
      // Signing in opens Google's window, and a browser allows that only in
      // answer to a press. His: "якось помітити кнопку що auto sync не працює".
      const rig = await signedInWithAScoreToSend();
      rig.drive.signedIn = false;
      rig.runtime.controller.updateSettings({ previewSeconds: 3 });

      await vi.advanceTimersByTimeAsync(60_000);

      const button = element<HTMLButtonElement>('score-sync');
      expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(false);
      expect(button.hidden).toBe(false);
      expect(button.dataset['sync']).toBe('by-hand');
      expect(element('score-sync-text').textContent).toBe('Tap to sync');
    });

    it('does not try again on a change it failed on, and does on the next', async () => {
      const rig = await signedInWithAScoreToSend();
      let tries = 0;
      rig.drive.connect = () => {
        tries += 1;
        return Promise.reject(new Error('Google could not be reached.'));
      };

      await vi.advanceTimersByTimeAsync(SYNC_AFTER_QUIET_MS + 1_000);
      await vi.waitFor(() => {
        expect(element('score-sync-text').textContent).toBe('Sync failed');
      });
      expect(tries).toBe(1);
      expect(element<HTMLButtonElement>('score-sync').dataset['sync']).toBe('by-hand');

      await vi.advanceTimersByTimeAsync(120_000);
      expect(tries).toBe(1);

      rig.runtime.controller.updateSettings({ previewSeconds: 3 });
      await vi.advanceTimersByTimeAsync(SYNC_AFTER_QUIET_MS - 1_000);
      expect(tries).toBe(1);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(tries).toBe(2);
    });

    it('says on the button for a moment how a sync it stood for ended: synced and then gone, or failed and then waiting', async () => {
      const rig = await signedInWithAScoreToSend();
      const button = element<HTMLButtonElement>('score-sync');
      const shows = (): [boolean, string | undefined, string | undefined, string | null] => [
        button.hidden === true,
        button.dataset['sync'],
        button.dataset['syncEnded'],
        element('score-sync-text').textContent,
      ];

      button.click();
      await vi.waitFor(() => {
        expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(true);
      });
      expect(shows()).toEqual([false, 'synced', 'synced', 'Synced']);
      expect(button.title).toBe('Synced with Google Drive');
      await vi.advanceTimersByTimeAsync(1_000);
      expect(shows()).toEqual([true, 'on-its-own', undefined, 'Sync']);

      // Failed: red for the moment, then waiting on a press as before.
      rig.drive.connect = () => Promise.reject(new Error('Google could not be reached.'));
      rig.runtime.controller.updateSettings({ previewSeconds: 3 });
      expect(button.hidden).toBe(false);
      button.click();
      await vi.waitFor(() => {
        expect(element('score-sync-text').textContent).toBe('Sync failed');
      });
      expect(shows()).toEqual([false, 'by-hand', 'failed', 'Sync failed']);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(shows()).toEqual([false, 'by-hand', undefined, 'Sync failed']);
    });

    it('says nothing on the button of a sync it did not stand for', async () => {
      const rig = createRig();
      rig.drive.signedIn = true;
      await rig.view.initialize();
      // Turning the button on is itself a change to send: let it go first.
      rig.runtime.controller.updateSettings({ offerToSync: true });
      await vi.advanceTimersByTimeAsync(35_000);
      const button = element<HTMLButtonElement>('score-sync');
      expect(button.hidden).toBe(true);
      // Asked for in the settings, with nothing here to send.
      element<HTMLButtonElement>('drive-sync').click();
      await vi.waitFor(() => {
        expect(element('drive-status').textContent).toMatch(/^Synced\./);
      });
      expect([button.hidden, button.dataset['syncEnded']]).toEqual([true, undefined]);
    });

    it('does not press itself where the button was not asked for', async () => {
      const rig = await signedInWithAScoreToSend();
      rig.runtime.controller.updateSettings({ offerToSync: false });

      await vi.advanceTimersByTimeAsync(60_000);

      expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(false);
    });

    it('does not press itself in a run begun since it was set', async () => {
      // Set when the button stood by the clock, and due after a run has begun:
      // whether it may is asked when it goes off, not when it was set.
      const rig = await signedInWithAScoreToSend();
      await vi.advanceTimersByTimeAsync(2_000);
      // Any change the drive has not had, and not one that holds a run back.
      rig.runtime.controller.updateSettings({
        showRepeatNumbers: !rig.runtime.controller.settings.showRepeatNumbers,
      });
      await vi.advanceTimersByTimeAsync(SYNC_AFTER_QUIET_MS - 1_000);
      element<HTMLButtonElement>('focus-play').click();
      expect(rig.runtime.controller.session).not.toBeNull();

      await vi.advanceTimersByTimeAsync(2_000);

      expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(false);
    });

    it('waits for a run to end, and then presses', async () => {
      // The corner's rule: over the music is not where anything but the music
      // belongs, and a sync is work the run would share the device with.
      const rig = await signedInWithAScoreToSend();
      element<HTMLButtonElement>('focus-play').click();

      await vi.advanceTimersByTimeAsync(60_000);
      expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(false);

      element<HTMLButtonElement>('focus-stop').click();
      await vi.advanceTimersByTimeAsync(10_000);
      await vi.waitFor(() => {
        expect(rig.drive.files.has('Clair de Lune.musicxml')).toBe(true);
      });
    });
  });
});
