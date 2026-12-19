// Average the device samples into 40 ms frames at 16 kHz, mono signed PCM.
class TableMic extends AudioWorkletProcessor {
  frame = new Int16Array(640);
  offset = 0;
  phase = 0;
  sum = 0;
  count = 0;
  process(inputs) {
    for (const value of inputs[0]?.[0] ?? []) {
      this.sum += value;
      this.count++;
      this.phase += 16000;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      this.frame[this.offset++] = Math.max(-1, Math.min(1, this.sum / this.count)) * 32767;
      this.sum = this.count = 0;
      if (this.offset === 640) {
        this.port.postMessage(new Uint8Array(this.frame.buffer));
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('table-mic', TableMic);
