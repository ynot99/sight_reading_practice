import type { BackupOnTheDrive, CountedThing } from '../application/DeviceBackup.js';
import type { AppView } from './AppView.js';
import { anIconButton } from './dom.js';
import { BRING_HERE_ICON, TRASH_ICON } from './icons.js';
import { countOf, describeWhen } from './inWords.js';

/** What the list of the devices' backups asks of the view. */
export type TheViewOfTheDeviceBackups = Pick<AppView, 'backup' | 'doc' | 'el' | 'runtime' | 'sheets'>;

/** What came of a backup, in a sentence: "30 recordings, 210 readings and 4 sketches". */
function whatCame(device: string, came: readonly CountedThing[]): string {
  const said = came.filter(({ many }) => many > 0).map(({ many, thing, things }) => countOf(many, thing, things));
  const last = said.pop();
  if (last === undefined) {
    return `All that was kept on ${device} is here already.`;
  }
  return `Put back from ${device}: ${said.length === 0 ? last : `${said.join(', ')} and ${last}`}.`;
}

/**
 * The backups of the reader's devices, as the drive has them: which device,
 * and when it was last sent, each to put back here or to take off the drive.
 *
 * Sending them is not here, there being nothing to press for: it goes with a
 * sync. Its own state is the list the last sync gave.
 */
export class DeviceBackups {
  private readonly host: TheViewOfTheDeviceBackups;
  private onTheDrive: readonly BackupOnTheDrive[] = [];

  constructor(host: TheViewOfTheDeviceBackups) {
    this.host = host;
  }

  show(backups: readonly BackupOnTheDrive[]): void {
    this.onTheDrive = backups;
    const { driveDevices, driveDevicesSaid } = this.host.el;
    driveDevices.replaceChildren(...backups.map((backup) => this.rowOf(backup)));
    driveDevices.hidden = backups.length === 0;
    driveDevicesSaid.hidden = driveDevices.hidden;
  }

  private rowOf(backup: BackupOnTheDrive): HTMLLIElement {
    const { doc } = this.host;
    const row = doc.createElement('li');
    const title = doc.createElement('span');
    title.textContent = [
      backup.device,
      ...(backup.sentAtMs === null ? [] : [describeWhen(backup.sentAtMs, Date.now())]),
      ...(backup.ours ? ['this device'] : []),
    ].join(' · ');
    const putBack = anIconButton(
      doc,
      BRING_HERE_ICON,
      'Put back here. Adds what is missing here, and takes nothing away',
      `Put back here what was kept on ${backup.device}`,
    );
    const remove = anIconButton(doc, TRASH_ICON, 'Delete from the drive', `Delete the backup of ${backup.device} from the drive`);
    const ways = doc.createElement('span');
    ways.className = 'drive-only__ways';
    ways.append(putBack, remove);
    row.append(title, ways);

    const ask = async (done: () => Promise<void>, refused: string): Promise<void> => {
      putBack.disabled = true;
      remove.disabled = true;
      try {
        await done();
      } catch (error) {
        this.host.el.driveStatus.textContent = error instanceof Error ? error.message : refused;
      } finally {
        putBack.disabled = false;
        remove.disabled = false;
      }
    };
    putBack.addEventListener('click', () => {
      void ask(async () => {
        this.host.el.driveStatus.textContent = `Putting back what was kept on ${backup.device}…`;
        const came = await this.host.runtime.deviceBackup.putBack(backup);
        this.host.backup.showWhatWasPutBack();
        this.host.el.driveStatus.textContent = whatCame(backup.device, came);
      }, 'That backup could not be put back.');
    });
    remove.addEventListener('click', () => {
      void this.host.sheets
        .askToTypeIt(`Delete the backup of ${backup.device} from the drive? What only that device kept has no other copy.`)
        .then((yes) =>
          yes
            ? ask(async () => {
                await this.host.runtime.deviceBackup.deleteFromTheDrive(backup);
                this.show(this.onTheDrive.filter((each) => each.fileId !== backup.fileId));
              }, 'That backup could not be taken off the drive.')
            : undefined,
        );
    });
    return row;
  }
}
