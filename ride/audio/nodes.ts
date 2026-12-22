/** The three kinds of player: a loop that sleeps when silent, a place in space, and one-shots. */
import { RATE } from "./synth";

export class Bank {
  private m = new Map<string, AudioBuffer>();
  constructor(readonly ac: BaseAudioContext) {}
  put(name: string, data: Float32Array[]) {
    const b = this.ac.createBuffer(data.length, data[0].length, RATE);
    data.forEach((d, i) => b.copyToChannel(d as Float32Array<ArrayBuffer>, i));
    this.m.set(name, b);
  }
  /** a convolver takes only buffers at the context's own rate */
  putNative(name: string, data: Float32Array[]) {
    const sr = this.ac.sampleRate, n = Math.floor((data[0].length * sr) / RATE), b = this.ac.createBuffer(data.length, n, sr), k = Math.sqrt(RATE / sr);
    data.forEach((d, c) => {
      const o = b.getChannelData(c);
      for (let i = 0; i < n; i++) { const x = (i * RATE) / sr, j = Math.floor(x), a = d[j]; o[i] = (a + ((d[j + 1] ?? 0) - a) * (x - j)) * k; }
    });
    this.m.set(name, b);
  }
  get(name: string) { return this.m.get(name); }
  clear() { this.m.clear(); }
}

/** Glides an AudioParam to a target and stays quiet when nothing changed, so timelines stay short. */
export class Knob {
  private last: number;
  constructor(private p: AudioParam, private tau: number, v: number) { p.value = v; this.last = v; }
  set(v: number, t: number, tau = this.tau) {
    if (!Number.isFinite(v) || Math.abs(v - this.last) <= Math.abs(this.last) * 0.004 + 1e-5) return;
    this.last = v;
    this.p.setTargetAtTime(v, t, tau);
  }
}

export class Loop {
  private src: AudioBufferSourceNode | null = null;
  private rate: Knob | null = null;
  private vol: Knob; private cut: Knob | null = null;
  private g: GainNode; private f: BiquadFilterNode | null = null;
  private quiet = 0;
  constructor(private bank: Bank, readonly name: string, to: AudioNode, tau = 0.08, cut = 0) {
    const ac = bank.ac;
    this.g = ac.createGain();
    this.vol = new Knob(this.g.gain, tau, 0);
    if (cut) {
      this.f = ac.createBiquadFilter(); this.f.type = "lowpass"; this.f.Q.value = 0.5;
      this.cut = new Knob(this.f.frequency, 0.1, cut);
      this.g.connect(this.f).connect(to);
    } else this.g.connect(to);
  }
  set(gain: number, t: number, rate = 1, cut = 0) {
    if (gain > 0.0008) {
      this.quiet = 0;
      if (!this.src) {
        const b = this.bank.get(this.name);
        if (!b) return;
        const s = (this.src = this.bank.ac.createBufferSource());
        s.buffer = b; s.loop = true;
        s.connect(this.g);
        this.rate = new Knob(s.playbackRate, 0.05, rate);
        s.start(t, Math.random() * b.duration);
      }
    } else if (this.src) {
      gain = 0;
      this.quiet ||= t;
      if (t - this.quiet > 1.5) this.stop();
    }
    this.vol.set(gain, t);
    this.rate?.set(rate, t);
    if (cut) this.cut?.set(cut, t);
  }
  stop() {
    if (!this.src) return;
    this.src.stop(); this.src.disconnect();
    this.src = this.rate = null;
  }
  dispose() { this.stop(); this.g.disconnect(); this.f?.disconnect(); }
}

/** Somewhere in the world: gain, a low-pass that stands for walls in the way, and a panner. */
export class Spot {
  readonly in: GainNode;
  readonly pan: PannerNode;
  private f: BiquadFilterNode;
  private cut: Knob; private vol: Knob; private px: Knob; private py: Knob; private pz: Knob;
  x = 0; y = 0; z = 0;
  /** 0 clear … 1 behind a building; engine.ts eases it */
  blocked = 0;
  /** last time something sounds here */
  until = 0;
  constructor(ac: BaseAudioContext, to: AudioNode, hrtf: boolean, ref: number, rolloff: number) {
    this.in = ac.createGain();
    this.f = ac.createBiquadFilter(); this.f.type = "lowpass"; this.f.Q.value = 0.4;
    this.pan = ac.createPanner();
    this.pan.panningModel = hrtf ? "HRTF" : "equalpower";
    this.pan.distanceModel = "inverse"; this.pan.refDistance = ref; this.pan.rolloffFactor = rolloff;
    this.cut = new Knob(this.f.frequency, 0.12, 14_000);
    this.vol = new Knob(this.in.gain, 0.12, 1);
    this.px = new Knob(this.pan.positionX, 0.03, 0); this.py = new Knob(this.pan.positionY, 0.03, 0); this.pz = new Knob(this.pan.positionZ, 0.03, 0);
    this.in.connect(this.f).connect(this.pan).connect(to);
  }
  /** `jump` when the spot is silent and starts a new life elsewhere */
  at(x: number, y: number, z: number, t: number, jump = false) {
    this.x = x; this.y = y; this.z = z;
    const tau = jump ? 0.0005 : 0.03;
    this.px.set(x, t, tau); this.py.set(y, t, tau); this.pz.set(z, t, tau);
  }
  air(dist: number, t: number, ceiling = 14_000) {
    // air and foliage dull what is far; a corner dulls it more
    this.cut.set(Math.min(ceiling, 14_000 / (1 + dist / 45)) * (1 - 0.9 * this.blocked) + 120, t);
    this.vol.set(1 - 0.55 * this.blocked, t);
  }
  dispose() { this.in.disconnect(); this.f.disconnect(); this.pan.disconnect(); }
}
