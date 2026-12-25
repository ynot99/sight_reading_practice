import { sizeOf, theStorageAccount } from './storageReport.js';
import { drawTheShareBar } from './shareBar.js';
import { findAll, wordsIn, type Found } from './settingsSearch.js';
import type { AppView } from './AppView.js';

/**
 * What the sheet of the settings asks of the view: the runtime, its elements,
 * and the document its panes are found in.
 */
export type TheViewOfTheSettings = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
  | 'runtime'
  | 'sheets'
>;

/**
 * The sheet of the settings: its panes, one in front of the reader at a time;
 * the search over all of them, each finding gone to in the pane it is in; and
 * how much of the device what is kept takes, weighed as its pane is opened.
 *
 * What each setting does is its own area's. Kept here is only what was
 * searched for, and which finding is gone to.
 */
export class SettingsSheet {
  private readonly host: TheViewOfTheSettings;
  /** Where the words searched for in the settings were found, and which one is gone to. */
  private found: readonly Found[] = [];
  private foundAt = -1;
  /** Whether what is kept is being weighed for the Library pane, which takes a moment. */
  private weighing = false;

  constructor(host: TheViewOfTheSettings) {
    this.host = host;
  }

  /**
   * Binds the sections of the settings sheet.
   *
   * The panel carries which one is showing and the stylesheet does the rest,
   * so this is only "which question is being answered" - and the tabs read
   * their own answer off the markup rather than from a list kept here, which
   * would be a second copy of the sections to keep in step.
   *
   * A tab says which pane it *chooses*, which is not the same claim as being
   * one. They used to say `data-pane`, the word a group of controls uses of
   * itself, and so the stylesheet's "show this pane" caught the tab of the
   * chosen section and laid it out as a pane: its mark on one line and its
   * name below. One attribute cannot answer two questions.
   */
  private bindTheSections(): void {
    const tabs = [...this.host.el.settingsSections.querySelectorAll('button[data-chooses]')];
    for (const tab of tabs) {
      if (tab instanceof HTMLElement) {
        this.host.listen(tab, 'click', () => {
          this.showTheSettingsPane(tab.dataset['chooses'] ?? '');
        });
      }
    }
    this.showTheSettingsPane(tabs[0]?.getAttribute('data-chooses') ?? '');
    this.bindTheSettingsSearch();

    // One panel and two doors to it. A second set of the same controls would
    // be two editors of one setting, disagreeing the moment one is wired up
    // wrong - so this opens the panel the pill opens. Over the settings, not
    // instead of them: closing the metronome goes back to where it was opened.
    this.host.listen(this.host.el.settingsMetronome, 'click', () => {
      this.host.sheets.showTheSheet(this.host.el.sheetMetronome);
    });
  }

  /** Puts one pane of the settings in front of the reader, whichever way it was asked for. */
  private showTheSettingsPane(pane: string): void {
    const panel = this.host.el.sheetSettings.querySelector('.sheet__panel');
    if (panel instanceof HTMLElement) {
      panel.dataset['showing'] = pane;
    }
    for (const tab of this.host.el.settingsSections.querySelectorAll('button[data-chooses]')) {
      tab.setAttribute('aria-pressed', String(tab.getAttribute('data-chooses') === pane));
    }
    // Signing in to the drive opens Google's window, which a browser allows
    // only in answer to a press - so what it needs is fetched when the pane
    // with the button is opened, not when it is pressed.
    if (pane === 'library') {
      this.host.runtime.cloudDrive.prepare();
      // Weighed when it is looked at, which is when the question is asked.
      void this.showWhatIsKept();
    }
  }

  /**
   * Searches the settings as the reader types, and goes from one finding to
   * the next.
   *
   * Every pane is searched and the one a finding is in is opened to show it,
   * because what cannot be found is usually in a pane not being looked at.
   * The words are marked where the browser can mark text without touching the
   * page - which leaves every label and checkbox exactly as it was - and
   * where it cannot, going to them still opens the pane and brings them into
   * view.
   */
  private bindTheSettingsSearch(): void {
    this.host.listen(this.host.el.settingsSearch, 'input', () => {
      this.searchTheSettings();
    });
    this.host.listen(this.host.el.settingsSearch, 'keydown', (event) => {
      if ((event as KeyboardEvent).key !== 'Enter') {
        return;
      }
      event.preventDefault();
      this.goToFinding((event as KeyboardEvent).shiftKey ? -1 : 1);
    });
    this.host.listen(this.host.el.settingsSearchNext, 'click', () => {
      this.goToFinding(1);
    });
    this.host.listen(this.host.el.settingsSearchPrevious, 'click', () => {
      this.goToFinding(-1);
    });
  }

  private searchTheSettings(): void {
    const controls = this.host.el.sheetSettings.querySelector('.controls');
    this.found = controls === null ? [] : findAll(wordsIn(controls), this.host.el.settingsSearch.value);
    this.foundAt = -1;
    this.goToFinding(1);
  }

  /** The next finding, or the one before, round from the end to the start. */
  private goToFinding(step: 1 | -1): void {
    const count = this.found.length;
    this.foundAt = count === 0 ? -1 : (this.foundAt + step + count) % count;
    const here = this.found[this.foundAt];
    this.host.el.settingsSearchCount.value =
      count === 0
        ? this.host.el.settingsSearch.value.trim() === ''
          ? ''
          : 'None'
        : `${String(this.foundAt + 1)} / ${String(count)}`;
    this.markTheFindings(here);
    if (here === undefined) {
      return;
    }
    const where = here.node.parentElement;
    const pane = where?.closest<HTMLElement>('[data-pane]')?.dataset['pane']?.split(/\s+/)[0];
    if (pane !== undefined) {
      this.showTheSettingsPane(pane);
    }
    where?.scrollIntoView?.({ block: 'center' });
  }

  /** Marks every finding, and the one gone to more strongly - where the browser can. */
  private markTheFindings(here: Found | undefined): void {
    const view = this.host.doc.defaultView as
      | (Window & {
          CSS?: { highlights?: Map<string, unknown> };
          Highlight?: new (...ranges: Range[]) => unknown;
        })
      | null;
    const highlights = view?.CSS?.highlights;
    const Highlight = view?.Highlight;
    if (highlights === undefined || Highlight === undefined) {
      return;
    }
    const range = (found: Found): Range => {
      const made = this.host.doc.createRange();
      made.setStart(found.node, found.start);
      made.setEnd(found.node, found.end);
      return made;
    };
    highlights.set('settings-found', new Highlight(...this.found.map(range)));
    if (here === undefined) {
      highlights.delete('settings-found-here');
      return;
    }
    highlights.set('settings-found-here', new Highlight(range(here)));
  }

  /**
   * Weighs what the device keeps for the trainer, and draws it as a bar of
   * its parts and the room left, with a legend under it.
   *
   * Asked when the pane is opened, not watched: whether there is room, what
   * is taking it and whether it will be kept is the question, and it is the
   * reader's to ask. Weighing reads the offline copy back, some tens of
   * megabytes, so a second opening while one is going waits for it.
   */
  private async showWhatIsKept(): Promise<void> {
    if (this.weighing) {
      return;
    }
    this.weighing = true;
    this.host.el.storageTotal.textContent = 'Weighing…';
    try {
      const account = theStorageAccount(await this.host.runtime.storage.read());
      this.host.el.storageTotal.textContent = account.total;
      drawTheShareBar(
        this.host.el.storageBar,
        this.host.el.storageLegend,
        account.pieces.map((piece) => ({
          kind: piece.kind,
          name: piece.name,
          amount: piece.bytes,
          said:
            piece.count === null ? sizeOf(piece.bytes) : `${sizeOf(piece.bytes)} · ${String(piece.count)}`,
        })),
      );
      this.host.el.storageKept.textContent = account.kept;
      this.host.el.storageSmall.textContent = account.small;
    } finally {
      this.weighing = false;
    }
  }

  /** Listens to its panes, its search, and to being shut. */
  listen(): void {
    this.bindTheSections();

    this.host.listen(this.host.el.settingsClose, 'click', () => {
      this.host.el.sheetSettings.hidden = true;
    });
  }
}
