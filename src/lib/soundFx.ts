class ShowSoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainVal = 0.12,
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playJoin() {
    this.tone(523.25, 0.12, 'sine', 0.1, 0);
    this.tone(659.25, 0.16, 'sine', 0.1, 0.07);
  }

  playQuestionStart() {
    this.tone(440, 0.12, 'triangle', 0.11, 0);
    this.tone(554.37, 0.12, 'triangle', 0.11, 0.09);
    this.tone(659.25, 0.22, 'triangle', 0.13, 0.18);
  }

  playLockIn() {
    this.tone(783.99, 0.09, 'sine', 0.09, 0);
  }

  playBuzzer() {
    this.tone(185, 0.28, 'sawtooth', 0.14, 0);
    this.tone(138.59, 0.34, 'square', 0.08, 0.05);
  }

  playTick() {
    this.tone(880, 0.045, 'sine', 0.05, 0);
  }

  playRevealCorrect() {
    this.tone(523.25, 0.14, 'triangle', 0.12, 0);
    this.tone(659.25, 0.14, 'triangle', 0.12, 0.09);
    this.tone(783.99, 0.16, 'triangle', 0.12, 0.18);
    this.tone(1046.5, 0.35, 'triangle', 0.14, 0.27);
  }

  playRevealWrong() {
    this.tone(246.94, 0.18, 'sawtooth', 0.09, 0);
    this.tone(196.0, 0.32, 'sawtooth', 0.09, 0.14);
  }
}

export const soundFx = new ShowSoundEngine();
