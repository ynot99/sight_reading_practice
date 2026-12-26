import type { AppRuntime } from '../composition/createApp.js';
import { midiToLabel } from '../domain/model/Pitch.js';
import type { ScorePageState } from '../application/ports/IScoreRenderer.js';
import { measureCount } from '../domain/model/Exercise.js';
import { readBackup } from '../application/Backup.js';
import { thePlaybackTimingsText } from '../shared/playbackTimings.js';
import type { AppView } from './AppView.js';

/** Written out rather than escaped inline, where it has been mangled before. */
const NEWLINE = String.fromCharCode(10);

/** How the score is cut into pages, and what it was cut against. */
function describePages(state: ScorePageState, wanted: boolean): string {
  if (!wanted) {
    return `off (window ${state.windowPx} px, score ${state.contentPx} px)`;
  }
  return (
    `${state.at + 1} of ${state.count}` +
    `   window ${state.windowPx} px   score ${state.contentPx} px`
  );
}

/** Which bars are on the page, and which of them the run will play. */
function describeBarRange(controller: AppRuntime['controller']): string {
  const exercise = controller.currentExercise;
  const { firstBar, lastBar } = controller.pieceBarRange;
  if (exercise === null) {
    return 'none';
  }
  const bars = measureCount(exercise);
  const printedFrom = exercise.firstBarNumber;
  return (
    `page ${printedFrom}-${printedFrom + bars - 1} (piece ${firstBar}-${lastBar})` +
    `   passage: ${controller.settings.rangeFromBar ?? '-'}..${controller.settings.rangeToBar ?? '-'}` +
    `   steps: ${controller.beginsAt}..`
  );
}

/** Named the same way as a backup, so a pair of them stay together. */
function judgingFileName(savedAtMs: number): string {
  return backupFileName(savedAtMs).replace(/^sight-reading-/, 'judging-').replace(/\.json$/, '.txt');
}

/** Named by the day it was taken, so two of them sort themselves. */
function backupFileName(savedAtMs: number): string {
  const at = new Date(savedAtMs);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return (
    `sight-reading-${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}` +
    `-${pad(at.getHours())}${pad(at.getMinutes())}.json`
  );
}

/**
 * What carrying everything off the device asks of the view: the runtime, whose
 * stores are read and written, its elements, and the lists drawn again once a
 * backup has been read back in.
 */
export type TheViewOfTheBackup = Pick<
  AppView,
  | 'doc'
  | 'el'
  | 'listen'
  | 'runtime'
  | 'scoreShelf'
  | 'sketchesList'
  | 'syncControlsFromSettings'
  | 'takesSheet'
>;

/**
 * Everything on this device carried off it and back: a backup saved to a file
 * and read back in; and, for whoever looks for a fault, what was decided about
 * each press and how long the last visit's playback took to start, copied or
 * saved.
 *
 * Nothing is kept here.
 */
export class BackupAndLogs {
  private readonly host: TheViewOfTheBackup;

  constructor(host: TheViewOfTheBackup) {
    this.host = host;
  }

  /**
   * The timings the last visit kept, where it kept any.
   *
   * What a page closed by the browser leaves behind: the last stage in the
   * list is the last thing it lived to reach. His: "яж крашусь" - there is no
   * console to copy from a page that is gone.
   */
  showTheLastTimings(): void {
    const lines = this.host.runtime.trail.lastKept();
    this.host.el.timingTrail.hidden = lines.length === 0;
    this.host.el.timingTrailLines.textContent = lines.join('\n');
  }

  /**
   * Carries everything off this device, and back onto another one.
   *
   * The reason it exists: installing this page to a Home Screen gives it a
   * store of its own, separate from the tab it was installed from, and a
   * reader who had been practising in the tab opened the app to find their
   * levels, scores and takes gone. Not lost - somewhere the new window cannot
   * reach. Nothing in a browser bridges that; a file does.
   */
  bindBackup(): void {
    this.host.listen(this.host.el.saveBackup, 'click', () => {
      void this.saveBackup();
    });

    this.host.listen(this.host.el.openBackup, 'click', () => {
      this.host.el.backupFile.click();
    });

    this.host.listen(this.host.el.backupFile, 'change', () => {
      void this.restoreBackup();
    });

    this.host.listen(this.host.el.saveJudging, 'click', () => {
      const text = this.judgingLogText();
      this.host.runtime.files.save(judgingFileName(Date.now()), new TextEncoder().encode(text), 'text/plain');
      this.host.el.backupDescription.textContent = this.judgingWrote('Wrote');
    });

    this.host.listen(this.host.el.copyJudging, 'click', () => {
      void this.copyJudgingLog();
    });

    this.host.listen(this.host.el.saveTimings, 'click', () => {
      this.host.runtime.files.save(
        `playback-timings-${new Date(Date.now()).toISOString().replace(/[:.]/g, '-')}.txt`,
        new TextEncoder().encode(this.playbackTimingsText()),
        'text/plain',
      );
      this.host.el.backupDescription.textContent = 'Wrote the playback timings.';
    });

    this.host.listen(this.host.el.copyTimings, 'click', () => {
      void this.copyThePlaybackTimings();
    });
  }

  /** The playback's timings, under what the page can say of the device. */
  private playbackTimingsText(): string {
    const view = this.host.doc.defaultView;
    const device = [
      view?.navigator?.userAgent ?? 'an unknown browser',
      `${String(view?.innerWidth ?? 0)}x${String(view?.innerHeight ?? 0)} at ${String(view?.devicePixelRatio ?? 1)}x`,
      `falling notes ${this.host.runtime.controller.settings.keysShown === 'falling-notes' ? 'on' : 'off'}`,
    ].join('; ');
    return thePlaybackTimingsText(device);
  }

  /** To the clipboard, as the judging log goes, and saying so where it is refused. */
  private async copyThePlaybackTimings(): Promise<void> {
    const clipboard = this.host.doc.defaultView?.navigator?.clipboard;
    if (clipboard === undefined) {
      this.host.el.backupDescription.textContent =
        'This browser will not let a page write to the clipboard. Save it as a file instead.';
      return;
    }
    try {
      await clipboard.writeText(this.playbackTimingsText());
      this.host.el.backupDescription.textContent = 'Copied the playback timings.';
    } catch {
      this.host.el.backupDescription.textContent = 'The clipboard was refused. Save it as a file instead.';
    }
  }

  /**
   * Straight to the clipboard, which is the short way to hand it over.
   *
   * Saving a file and finding it again is several steps on a tablet, and the
   * thing being handed over is a few dozen lines of text. The file is still
   * there for a log too long to paste, or for a browser that will not give a
   * page the clipboard - and one that refuses says so rather than appearing
   * to have worked.
   */
  private async copyJudgingLog(): Promise<void> {
    const clipboard = this.host.doc.defaultView?.navigator?.clipboard;
    if (clipboard === undefined) {
      this.host.el.backupDescription.textContent =
        'This browser will not let a page write to the clipboard. Save it as a file instead.';
      return;
    }
    try {
      await clipboard.writeText(this.judgingLogText());
      this.host.el.backupDescription.textContent = this.judgingWrote('Copied');
    } catch {
      this.host.el.backupDescription.textContent =
        'The clipboard was refused. Save it as a file instead.';
    }
  }

  private judgingWrote(verb: string): string {
    const count = this.host.runtime.controller.judgingLog.length;
    return `${verb} ${count} press${count === 1 ? '' : 'es'}, and the settings that judged them.`;
  }

  /**
   * Writes down what was decided about each press, for someone to read.
   *
   * Every fault in the judging has been invisible from outside it: a mark in
   * the wrong colour, in the wrong place, or missing altogether all look the
   * same on a page - like nothing happening. Guessing from a description of
   * that costs more than writing the decisions down, so they are written
   * down, and the settings that shaped them go at the top because half of
   * these questions have turned out to be a setting.
   */
  private judgingLogText(): string {
    const { controller } = this.host.runtime;
    const settings = controller.settings;
    const report = controller.lastReport;
    const lines = [
      `exercise: ${controller.currentExercise?.title ?? 'none'}`,
      // What the page should be printing over the staves. A passage is cut
      // out and engraved on its own, so "which bar is this" has an answer
      // that no longer matches its position, and every fault in that answer
      // looks the same from outside - like a page that started counting at
      // one.
      `bars: ${describeBarRange(controller)}`,
      `pages: ${describePages(this.host.runtime.renderer.pages, settings.pagedScore)}`,
      `mode: ${settings.modeId}   tempo: ${controller.tempoBpm} bpm (${controller.tempoPercent}%)`,
      `input delay: ${settings.inputLatencyMs} ms   chord window: ${settings.matchToleranceMs} ms`,
      `marks: ${settings.playedNotes}   hand: ${settings.handStaff ?? 'both'}   count-in: ${settings.countInBars}`,
      `click: ${settings.clickOn ? '' : 'off, '}${settings.clickPattern} / ${settings.clickWhen}`,
      report === undefined || report === null
        ? 'last run: none'
        : `last run: mean ${Math.round(report.timing.meanDeviationMs)} ms, spread ${Math.round(report.timing.deviationSpreadMs)} ms, over ${report.timing.deviations.length} presses`,
      '',
      'note      verdict     step  onset  deviation  offset  drawn',
    ];
    for (const press of controller.judgingLog) {
      lines.push(
        [
          midiToLabel(press.midi).padEnd(9),
          press.verdict.padEnd(11),
          String(press.stepIndex).padStart(4),
          String(press.onsetTicks).padStart(6),
          (press.deviationMs === null ? '-' : `${Math.round(press.deviationMs)}`).padStart(10),
          press.offset.toFixed(2).padStart(7),
          press.drawn ? '  yes' : `  no (${press.why})`,
        ].join(' '),
      );
    }

    return lines.join(NEWLINE) + NEWLINE;
  }

  private async saveBackup(): Promise<void> {
    try {
      const document = await this.host.runtime.backup.create();
      const bytes = new TextEncoder().encode(JSON.stringify(document));
      this.host.runtime.files.save(backupFileName(document.savedAtMs), bytes, 'application/json');
      this.host.el.backupDescription.textContent =
        `Saved: ${document.scores.length} score${document.scores.length === 1 ? '' : 's'}, ` +
        'and everything this device remembers.';
    } catch (error) {
      this.host.el.backupDescription.textContent =
        error instanceof Error ? `Could not save a backup. ${error.message}` : 'Could not save a backup.';
    }
  }

  /** Puts the page into what the stores now hold, a backup having been put back into them. */
  showWhatWasPutBack(): void {
    const restored = this.host.runtime.settings.load();
    this.host.runtime.controller.updateSettings(restored.practice);
    this.host.syncControlsFromSettings();
    this.host.takesSheet.renderTakes();
    this.host.scoreShelf.renderScores();
    this.host.sketchesList.renderSketches();
  }

  /**
   * Reads a backup back in, and puts the page into what it says.
   *
   * Everything is reloaded from its store rather than the page being thrown
   * away and reopened: the reader chose a file, and answering that by
   * restarting the application would look like something had gone wrong.
   */
  private async restoreBackup(): Promise<void> {
    const file = this.host.el.backupFile.files?.[0];
    // Cleared first, so choosing the same file twice is two restores.
    this.host.el.backupFile.value = '';
    if (file === undefined) {
      return;
    }

    try {
      const document = readBackup(JSON.parse(await file.text()));
      const summary = await this.host.runtime.backup.restore(document);

      this.showWhatWasPutBack();

      const already =
        summary.scoresAlreadyHere === 0
          ? ''
          : ` ${summary.scoresAlreadyHere} were already here and were left alone.`;
      this.host.el.backupDescription.textContent =
        `Restored ${summary.stores} kept things and ${summary.scoresAdded} score${summary.scoresAdded === 1 ? '' : 's'}.${already}`;
    } catch (error) {
      this.host.el.backupDescription.textContent =
        error instanceof Error ? `Could not restore that file. ${error.message}` : 'Could not restore that file.';
    }
  }
}
