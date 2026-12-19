import { loadMuted } from './identity';

export class Voice {
  private ctx?: AudioContext;
  private stream?: MediaStream;
  private next = new Map<string, number>();
  private state = 'Off';
  private listeners = new Set<() => void>();
  constructor(private send: (type: string, value: boolean | Uint8Array) => void) {}
  get = () => this.state;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  };
  private update(value: string) {
    this.state = value;
    this.listeners.forEach(fn => fn());
  }
  private hide = () => { if (document.hidden) this.stop(); };
  stop = () => {
    document.removeEventListener('visibilitychange', this.hide);
    const ctx = this.ctx;
    this.ctx = undefined;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = undefined;
    this.next.clear();
    void ctx?.close();
    if (this.state === 'Live' || this.state === 'Muted') this.send('voice', false);
    this.update('Off');
  };
  toggle = () => {
    const track = this.stream?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    this.update(track.enabled ? 'Live' : 'Muted');
  };
  start = async () => {
    if (this.ctx || document.hidden) return;
    this.update('Connecting');
    let ctx: AudioContext | undefined;
    try {
      ctx = this.ctx = new AudioContext();
      document.addEventListener('visibilitychange', this.hide);
      await ctx.resume();
      await ctx.audioWorklet.addModule('/mic.js');
      if (this.ctx !== ctx) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 }
      });
      if (this.ctx !== ctx || document.hidden) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }
      this.stream = stream;
      stream.getAudioTracks()[0].onended = this.stop;
      const mic = new AudioWorkletNode(ctx, 'table-mic');
      mic.port.onmessage = e => {
        if (this.ctx === ctx && this.state === 'Live' && !document.hidden) this.send('audio', e.data);
      };
      ctx.createMediaStreamSource(stream).connect(mic).connect(ctx.destination);
      this.send('voice', true);
      this.update('Live');
    } catch {
      if (this.ctx !== ctx) return;
      this.stop();
      this.update('Voice unavailable. Check microphone access and try again.');
    }
  };
  play(from: string, data: Uint8Array) {
    const ctx = this.ctx;
    if (!ctx || !this.stream || data.length !== 1280 || loadMuted().includes(from)) return;
    const time = Math.max(this.next.get(from) ?? 0, ctx.currentTime + .02);
    if (time > ctx.currentTime + .24) return;
    const samples = new Int16Array(new Uint8Array(data).buffer);
    const buffer = ctx.createBuffer(1, samples.length, 16000);
    const channel = buffer.getChannelData(0);
    samples.forEach((sample, i) => channel[i] = sample / 32768);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(time);
    this.next.set(from, time + buffer.duration);
  }
}
