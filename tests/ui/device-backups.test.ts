// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKUP_WITHIN_MS } from '../../src/application/DriveSync.js';
import { confirmByTyping, createRig, element, onAFreshPage, waitFor, type Rig } from '../support/theView.js';

onAFreshPage();

const PLAYED = {
  events: [
    { kind: 'noteOn' as const, atMs: 0, midi: 60, velocity: 0.7 },
    { kind: 'noteOff' as const, atMs: 300, midi: 60 },
  ],
  beats: [],
  durationMs: 300,
  noteCount: 1,
};

/** A backup on the drive, of a device that had made these recordings. */
async function backedUp(rig: Rig, device: string, word: string, ...recorded: number[]): Promise<void> {
  const elsewhere = createRig();
  for (const atMs of recorded) {
    elsewhere.runtime.takes.keepTake(PLAYED, atMs);
  }
  await rig.drive.write(
    `Backup of ${device} (${word}).json`,
    JSON.stringify(elsewhere.runtime.backup.shelves()),
    null,
  );
}

async function sync(): Promise<void> {
  element<HTMLButtonElement>('drive-sync').click();
  await waitFor(() => element('drive-status').textContent?.startsWith('Synced') === true);
}

const rows = (): string[] => [...element('drive-devices').querySelectorAll('li')].map((row) => row.textContent ?? '');

describe('the backups of the reader’s devices', () => {
  it('lists none before there is one, and this device’s own once it has something to keep', async () => {
    const rig = createRig();
    await rig.view.initialize();
    await sync();
    expect([element('drive-devices').hidden, element('drive-devices-said').hidden]).toEqual([true, true]);

    rig.runtime.takes.keepTake(PLAYED, 1_000);
    await sync();

    expect([element('drive-devices').hidden, element('drive-devices-said').hidden]).toEqual([false, false]);
    expect(rows()).toEqual(['iPad · today · this device']);
  });

  it('puts back what a device had, beside what is here, and says what came', async () => {
    const rig = createRig();
    await rig.view.initialize();
    await backedUp(rig, 'iPad', 'old1', 1_000, 2_000);
    rig.runtime.takes.keepTake(PLAYED, 3_000);
    await sync();
    const old = [...element('drive-devices').querySelectorAll('li')].find((row) => !(row.textContent ?? '').includes('this device'));

    old?.querySelector<HTMLButtonElement>('button')?.click();
    await waitFor(() => element('drive-status').textContent?.startsWith('Put back from') === true);

    expect(element('drive-status').textContent).toBe('Put back from iPad: 2 recordings.');
    expect(rig.runtime.takes.list().map((take) => take.savedAtMs).sort()).toEqual([1_000, 2_000, 3_000]);
    // And they are on the page, not only in the store.
    expect(element('takes-list').querySelectorAll('li').length).toBeGreaterThanOrEqual(3);

    old?.querySelector<HTMLButtonElement>('button')?.click();
    await waitFor(() => element('drive-status').textContent?.startsWith('All that') === true);
    expect(element('drive-status').textContent).toBe('All that was kept on iPad is here already.');
  });

  it('says why a backup could not be put back, and lets it be tried again', async () => {
    const rig = createRig();
    await rig.view.initialize();
    await rig.drive.write('Backup of iPad (old1).json', '{"kind":"something else"}', null);
    await sync();
    const [putBack] = element('drive-devices').querySelectorAll('button');

    putBack?.click();
    await waitFor(() => element('drive-status').textContent?.startsWith('Putting') === false);

    expect(element('drive-status').textContent).toBe('That file is not a backup of this application.');
    expect(putBack?.disabled).toBe(false);
  });

  it('takes one off the drive once the word is typed', async () => {
    const rig = createRig();
    await rig.view.initialize();
    await backedUp(rig, 'Windows', 'old1', 1_000);
    await sync();
    const [, remove] = element('drive-devices').querySelectorAll('button');

    remove?.click();
    expect([...rig.drive.files.keys()]).toContain('Backup of Windows (old1).json');
    await confirmByTyping();
    await waitFor(() => element('drive-devices').hidden === true);

    expect([...rig.drive.files.keys()]).not.toContain('Backup of Windows (old1).json');
  });

  describe('sent by itself', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const sent = (rig: Rig): boolean => [...rig.drive.files.keys()].some((name) => name.startsWith('Backup of iPad'));

    async function signedIn(): Promise<Rig> {
      const rig = createRig();
      rig.drive.signedIn = true;
      await rig.view.initialize();
      rig.runtime.controller.updateSettings({ offerToSync: true });
      await vi.advanceTimersByTimeAsync(60_000);
      return rig;
    }

    it('goes some minutes after a recording is made, with no button standing for it', async () => {
      const rig = await signedIn();
      expect(sent(rig)).toBe(false);

      rig.runtime.takes.keepTake(PLAYED, Date.now());
      rig.view.driveSyncing.offerToSync();
      expect(element('score-sync').hidden).toBe(true);
      await vi.advanceTimersByTimeAsync(BACKUP_WITHIN_MS - 1_000);
      expect(sent(rig)).toBe(false);

      await vi.advanceTimersByTimeAsync(2_000);
      expect(sent(rig)).toBe(true);
    });

    it('waits where Google would have to be asked, and where syncing by itself was not asked for', async () => {
      for (const forbid of [
        (rig: Rig) => {
          rig.drive.signedIn = false;
        },
        (rig: Rig) => {
          rig.runtime.controller.updateSettings({ offerToSync: false });
        },
      ]) {
        const rig = await signedIn();
        forbid(rig);
        rig.runtime.takes.keepTake(PLAYED, Date.now());
        rig.view.driveSyncing.offerToSync();

        await vi.advanceTimersByTimeAsync(BACKUP_WITHIN_MS + 60_000);

        expect(sent(rig)).toBe(false);
        rig.view.dispose();
      }
    });
  });
});
