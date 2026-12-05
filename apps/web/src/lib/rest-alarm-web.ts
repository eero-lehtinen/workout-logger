import type { AlarmRest, RestAlarm, RestAlarmHost } from "./rest-alarm.ts";
import beepUrl from "./rest-beep.wav?url";

const RESUME_TIMEOUT_MS = 3000;

/**
 * The in-page alarm: a timeout, then Web Audio and vibration. Browsers
 * throttle or freeze hidden pages, so the alert can be late; a hidden page
 * whose audio is stopped alerts when it becomes visible again.
 */
export class WebRestAlarm implements RestAlarm {
  #host: RestAlarmHost | undefined;
  #endsAt: number | null = null;
  #timeout: ReturnType<typeof setTimeout> | undefined;
  #audio: AudioContext | undefined;
  #sound: Promise<AudioBuffer | undefined> | undefined;
  #volume = 1;
  /** Counts arms and disarms, to drop an alert that one of them outdated. */
  #changes = 0;

  connect(host: RestAlarmHost, rest: AlarmRest | null) {
    this.#host = host;
    if (rest && !rest.finished) {
      this.#endsAt = rest.endsAt;
      this.#schedule();
    }
    // A hidden page's timeout can fire late; recheck on return.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.#schedule();
    });
  }

  arm(endsAt: number, volume?: number) {
    if (volume !== undefined) this.#volume = volume;
    this.#changes++;
    this.#unlockAudio();
    this.#endsAt = endsAt;
    this.#schedule();
  }

  disarm() {
    clearTimeout(this.#timeout);
    this.#endsAt = null;
    this.#changes++;
  }

  #schedule() {
    clearTimeout(this.#timeout);
    if (this.#endsAt === null) return;
    const delay = this.#endsAt - Date.now();
    if (delay <= 0) this.#due();
    else this.#timeout = setTimeout(() => this.#due(), delay);
  }

  #due() {
    // iOS stops a hidden page's audio, and it can't be resumed until the
    // page is back. The rest stays armed, and the return alerts.
    if (
      document.visibilityState === "hidden" &&
      this.#audio?.state !== "running"
    )
      return;
    this.#finish();
  }

  preview(volume: number) {
    this.#unlockAudio();
    // The context starts suspended; the beep needs it running.
    void this.#audio?.resume().then(() => this.#beep(volume));
  }

  #finish() {
    this.#endsAt = null;
    navigator.vibrate?.([250, 120, 250, 120, 400]);
    const changes = this.#changes;
    void this.#beep(this.#volume, () => changes === this.#changes);
    this.#host?.finished();
  }

  /** Browsers only let audio start from a user gesture. */
  #unlockAudio() {
    try {
      this.#audio ??= new AudioContext();
      void this.#audio.resume();
    } catch {
      this.#audio = undefined;
      return;
    }
    this.#sound ??= this.#loadSound(this.#audio);
  }

  async #loadSound(audio: AudioContext): Promise<AudioBuffer | undefined> {
    try {
      const response = await fetch(beepUrl);
      return await audio.decodeAudioData(await response.arrayBuffer());
    } catch {
      // Retried on the next arm or preview.
      this.#sound = undefined;
      return undefined;
    }
  }

  /**
   * The same sound as the Android app's, scaled like its player volume.
   * `wanted` is asked last, after the waits for the sound and the context.
   */
  async #beep(volume: number, wanted: () => boolean = () => true) {
    const audio = this.#audio;
    const sound = await this.#sound;
    if (!audio || !sound) return;
    // iOS stops the context while the page is in the background and leaves
    // it stopped. A context that still needs a gesture never resolves.
    if (audio.state !== "running") {
      await Promise.race([
        audio.resume().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, RESUME_TIMEOUT_MS)),
      ]);
    }
    if (audio.state !== "running" || !wanted()) return;
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    source.buffer = sound;
    gain.gain.value = volume;
    source.connect(gain).connect(audio.destination);
    source.start();
  }
}
