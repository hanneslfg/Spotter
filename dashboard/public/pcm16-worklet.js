// AudioWorklet: mono mic input → 16 kHz PCM16 chunks of 200 ms (CONTRACTS.md §1 "audio").
// Runs at the AudioContext's native rate and decimates by averaging, so it works on
// browsers that ignore AudioContext({ sampleRate: 16000 }).

class Pcm16Downsampler extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.target = opts.targetRate || 16000;
    this.ratio = sampleRate / this.target; // `sampleRate` is a global in the worklet scope
    this.chunk = Math.round(this.target * ((opts.chunkMs || 200) / 1000));
    this.buf = new Int16Array(this.chunk);
    this.len = 0;
    this.pos = 0;
    this.acc = 0;
    this.accN = 0;
    this.sumSq = 0;
  }

  process(inputs) {
    const input = inputs[0];
    const ch = input && input[0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.acc += ch[i];
      this.accN += 1;
      this.pos += 1;
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio;
        const v = this.accN ? this.acc / this.accN : 0;
        this.acc = 0;
        this.accN = 0;
        const s = v < -1 ? -1 : v > 1 ? 1 : v;
        this.sumSq += s * s;
        this.buf[this.len++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this.len === this.chunk) {
          const rms = Math.sqrt(this.sumSq / this.chunk);
          this.port.postMessage({ pcm: this.buf.buffer, rms }, [this.buf.buffer]);
          this.buf = new Int16Array(this.chunk);
          this.len = 0;
          this.sumSq = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor("pcm16-downsampler", Pcm16Downsampler);
