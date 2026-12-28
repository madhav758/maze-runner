/** Sound and vibration. Everything is synthesised, so there are no audio files to load. */

const PENTATONIC = [0, 2, 4, 7, 9];
const note = (step: number, base = 293.66) =>
  base * 2 ** ((PENTATONIC[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

const BUZZ = {
  tap: 8,
  stop: 6,
  bump: 22,
  key: [14, 40, 26],
  locked: [30, 50, 30],
  win: [20, 45, 20, 45, 70],
  star: 16,
} as const;

export const canVibrate = typeof navigator.vibrate === 'function' && matchMedia('(pointer: coarse)').matches;

export class Feedback {
  sound = true;
  vibration = true;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private echo!: GainNode;
  private step = 0;

  /** Browsers only allow audio after a tap or key press, so call this from one. */
  unlock(): void {
    try {
      if (!this.ctx) this.build();
      if (this.ctx!.state === 'suspended' && !document.hidden) void this.ctx!.resume();
    } catch {
      this.ctx = null;
    }
  }

  setSound(on: boolean): void {
    this.sound = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  hush(hidden: boolean): void {
    if (this.ctx) void (hidden ? this.ctx.suspend() : this.ctx.resume());
  }

  private build(): void {
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = this.sound ? 0.8 : 0;
    this.out.connect(ctx.destination);

    this.echo = ctx.createGain();
    this.echo.gain.value = 0.3;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.27;
    const back = ctx.createGain();
    back.gain.value = 0.38;
    this.echo.connect(delay).connect(back).connect(delay);
    delay.connect(this.out);

    // Wind: looped noise through a slowly moving filter.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) data[i] = (last = (last + (Math.random() * 2 - 1) * 0.02) / 1.02) * 3;
    const wind = ctx.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const sway = ctx.createOscillator();
    sway.frequency.value = 0.07;
    const swayDepth = ctx.createGain();
    swayDepth.gain.value = 220;
    sway.connect(swayDepth).connect(filter.frequency);
    const windGain = ctx.createGain();
    windGain.gain.value = 0.16;
    wind.connect(filter).connect(windGain).connect(this.out);
    wind.start();
    sway.start();

    setInterval(() => {
      if (!this.sound || ctx.state !== 'running') return;
      if (Math.random() < 0.5) this.cricket();
      if (Math.random() < 0.3) this.tone(note(Math.floor(Math.random() * 5), 146.83), 3.5, 0.035, 'sine', 0, 1.2);
    }, 1900);
  }

  private tone(freq: number, length: number, volume: number, type: OscillatorType = 'sine', at = 0, attack = 0.005, slide = 1): void {
    if (!this.ctx || !this.sound) return;
    const t = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide !== 1) osc.frequency.exponentialRampToValueAtTime(freq * slide, t + length);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(volume, t + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain);
    gain.connect(this.out);
    gain.connect(this.echo);
    osc.start(t);
    osc.stop(t + length + 0.05);
  }

  private cricket(): void {
    const pitch = 3900 + Math.random() * 500;
    for (let i = 0; i < 4; i++) this.tone(pitch, 0.045, 0.006, 'sine', i * 0.065, 0.01);
  }

  private bell(step: number, volume: number, at = 0, length = 0.9): void {
    this.tone(note(step), length, volume, 'sine', at);
    this.tone(note(step) * 2.01, length * 0.5, volume * 0.3, 'sine', at);
  }

  private buzz(name: keyof typeof BUZZ): void {
    if (!this.vibration || !canVibrate) return;
    const pattern = BUZZ[name];
    navigator.vibrate(typeof pattern === 'number' ? pattern : [...pattern]);
  }

  tap(): void {
    this.tone(520, 0.09, 0.12, 'triangle', 0, 0.002, 0.7);
    this.buzz('tap');
  }
  /** Each glide plays the next note of a wandering tune. */
  glide(): void {
    this.step += [1, 1, 2, -1, 1, -2][Math.floor(Math.random() * 6)];
    if (this.step > 9 || this.step < 0) this.step = 4;
    this.bell(this.step, 0.09, 0, 0.6);
  }
  stop(): void {
    this.tone(190, 0.06, 0.12, 'triangle', 0, 0.002, 0.6);
    this.buzz('stop');
  }
  bump(): void {
    this.tone(120, 0.16, 0.32, 'sine', 0, 0.003, 0.45);
    // A grumpy little mutter to go with the words.
    for (let i = 0; i < 3; i++) this.tone(330 + Math.random() * 130 - i * 45, 0.09, 0.05, 'square', 0.07 + i * 0.1, 0.01, 0.75);
    this.buzz('bump');
  }
  key(): void {
    [5, 7, 9, 12].forEach((s, i) => this.bell(s, 0.13, i * 0.07));
    this.buzz('key');
  }
  locked(): void {
    this.tone(196, 0.25, 0.16, 'triangle');
    this.tone(147, 0.4, 0.16, 'triangle', 0.13);
    this.buzz('locked');
  }
  win(): void {
    [0, 2, 4, 5, 7, 9, 10].forEach((s, i) => this.bell(s, 0.12, i * 0.075, 1.6));
    this.buzz('win');
  }
  star(index: number): void {
    this.bell(7 + index * 2, 0.16, 0, 1.1);
    this.buzz('star');
  }
}
