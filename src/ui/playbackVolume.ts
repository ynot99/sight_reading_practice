import type { AppView } from './AppView.js';

/** How much of the sound the speaker on the button draws. */
type HowLoudItIs = 'silent' | 'quiet' | 'loud';

/** What the speaker draws for a loudness: struck through, one wave, or two. */
export function howLoudItIs(volume: number): HowLoudItIs {
  if (volume <= 0) {
    return 'silent';
  }
  return volume < 0.5 ? 'quiet' : 'loud';
}

/**
 * What the loudness of the playback asks of the view: the runtime, whose
 * playback it sets, and its elements.
 */
export type TheViewOfThePlaybackVolume = Pick<AppView, 'doc' | 'el' | 'listen' | 'runtime'>;

/**
 * How loud the piece played to the reader is, asked in the strip it is played
 * from: a speaker, and over it the slider, there while a pointer rests on the
 * speaker or once it is pressed.
 *
 * Set apart from the notes' own loudness, which it is a share of. The settings
 * are out of reach while the piece plays, and turned down there for the sake
 * of something else being heard, the reader's own keys stayed down with it
 * when they next sat to play.
 */
export class PlaybackVolume {
  private readonly host: TheViewOfThePlaybackVolume;

  constructor(host: TheViewOfThePlaybackVolume) {
    this.host = host;
  }

  /** Draws the loudness kept on this device, and sets the playback to it. */
  showTheKept(): void {
    this.set(this.host.runtime.settings.currentAudio.playbackVolume);
  }

  /** Listens to the speaker, to its slider, and to a press anywhere else, which puts the slider away. */
  listen(): void {
    const { listenVolume, listenVolumeButton, playbackVolume } = this.host.el;

    this.host.listen(listenVolumeButton, 'click', () => {
      this.open(listenVolume.dataset['open'] !== 'true');
    });

    this.host.listen(this.host.doc, 'pointerdown', (event) => {
      if (!(event.target instanceof Node && listenVolume.contains(event.target))) {
        this.open(false);
      }
    });

    this.host.listen(playbackVolume, 'input', () => {
      const volume = Number.parseInt(playbackVolume.value, 10) / 100;
      this.set(volume);
      this.host.runtime.settings.saveAudio({
        ...this.host.runtime.settings.currentAudio,
        playbackVolume: volume,
      });
    });
  }

  private open(open: boolean): void {
    this.host.el.listenVolume.dataset['open'] = String(open);
    this.host.el.listenVolumeButton.setAttribute('aria-expanded', String(open));
  }

  private set(volume: number): void {
    const { listenVolumeButton, playbackVolume, playbackVolumeValue } = this.host.el;
    const percent = String(Math.round(volume * 100));
    playbackVolume.value = percent;
    playbackVolumeValue.value = `${percent}%`;
    listenVolumeButton.dataset['loud'] = howLoudItIs(volume);
    const said = `Playback volume: ${percent}% of the note sound`;
    listenVolumeButton.title = said;
    listenVolumeButton.setAttribute('aria-label', said);
    this.host.runtime.playbackVolume.setVolume(volume);
  }
}
