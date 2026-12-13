// Alla ljud skapas i koden, så inga ljudfiler behövs.
export function createSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return { setVolume() {}, shot() {}, step() {}, reload() {}, hit() {}, beep() {}, boom() {}, toss() {}, knife() {}, resume() {}, close() {} };

  const ctx = new Audio();
  const master = ctx.createGain();
  master.gain.value = 0.35;
  master.connect(ctx.destination);
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  noise.getChannelData(0).forEach((_, i, data) => { data[i] = Math.random() * 2 - 1; });

  function envelope(volume, length, delay) {
    const gain = ctx.createGain(), start = ctx.currentTime + delay;
    gain.gain.setValueAtTime(Math.max(0.0001, volume), start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    gain.connect(master);
    return [gain, start];
  }

  // Filtrerat brus: smällar, steg och klick.
  function burst(volume, length, frequency, pan = 0, delay = 0) {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), side = ctx.createStereoPanner();
    const [gain, start] = envelope(volume, length, delay);
    source.buffer = noise;
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    side.pan.value = pan;
    source.connect(filter).connect(side).connect(gain);
    source.start(start, Math.random() * 0.4, length);
  }

  function tone(volume, length, from, to = from, delay = 0) {
    const source = ctx.createOscillator();
    const [gain, start] = envelope(volume, length, delay);
    source.frequency.setValueAtTime(from, start);
    source.frequency.exponentialRampToValueAtTime(to, start + length);
    source.connect(gain);
    source.start(start);
    source.stop(start + length);
  }

  return {
    setVolume(value) { master.gain.value = value * 0.6; },
    shot(weapon, distance = 0, pan = 0) {
      const volume = 1 / (1 + distance / 8);
      const [length, frequency, bass] = { pistol: [0.16, 3200, 180], smg: [0.11, 4000, 210], rifle: [0.22, 2600, 140], sniper: [0.55, 1900, 90] }[weapon];
      burst(volume, length, frequency, pan);
      burst(volume * 0.25, length * 3, 700, pan, 0.03); // eko
      if (distance < 10) tone(volume * 0.8, length, bass, 40);
    },
    step() { burst(0.12, 0.07, 500); },
    reload() { burst(0.25, 0.05, 2500); burst(0.3, 0.06, 1800, 0, 0.45); burst(0.35, 0.05, 3000, 0, 0.9); },
    hit(head) { tone(0.25, 0.08, head ? 1800 : 900); },
    beep() { tone(0.2, 0.09, 1200); },
    boom() { burst(1.4, 1.6, 500); tone(1.2, 1.2, 100, 25); },
    toss() { burst(0.35, 0.12, 1800); tone(0.16, 0.12, 420, 180); },
    knife() { burst(0.22, 0.1, 2600); },
    resume() { ctx.resume(); },
    close() { ctx.close(); }
  };
}
