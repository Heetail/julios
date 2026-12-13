// Alla ljud skapas i koden, så inga ljudfiler behövs.
export function createSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return { setVolume() {}, shot() {}, swing() {}, blast() {}, step() {}, reload() {}, hit() {}, beep() {}, boom() {}, resume() {}, close() {} };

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
      const volume = 1 / (1 + distance / 8) * (weapon === 'silenced' ? 0.35 : 1);
      const [length, frequency, bass] = {
        pistol: [0.16, 3200, 180], magnum: [0.3, 2400, 110], compact: [0.09, 4500, 240], smg: [0.11, 4000, 210], shotgun: [0.4, 1700, 80], lmg: [0.2, 2200, 110],
        carbine: [0.18, 3000, 160], rifle: [0.22, 2600, 140], silenced: [0.12, 1400, 120], scout: [0.4, 2400, 120], sniper: [0.55, 1900, 90]
      }[weapon] ?? [0.16, 3000, 160];
      burst(volume, length, frequency, pan);
      burst(volume * 0.25, length * 3, 700, pan, 0.03); // eko
      if (distance < 10) tone(volume * 0.8, length, bass, 40);
    },
    step() { burst(0.12, 0.07, 500); },
    swing(distance = 0, pan = 0) { burst(0.35 / (1 + distance / 4), 0.14, 5000, pan); },
    blast(type, distance = 0, pan = 0) {
      const volume = 1 / (1 + distance / 14);
      if (type === 'he') { burst(volume * 1.4, 1.1, 600, pan); tone(volume, 0.7, 120, 30); }
      else if (type === 'flash') { burst(volume * 1.2, 0.3, 6000, pan); tone(volume * 0.15, 1.2, 3400, 3200); }
      else burst(volume * 0.6, 2, 900, pan);
    },
    reload() { burst(0.25, 0.05, 2500); burst(0.3, 0.06, 1800, 0, 0.45); burst(0.35, 0.05, 3000, 0, 0.9); },
    hit(head) { tone(0.25, 0.08, head ? 1800 : 900); },
    beep() { tone(0.2, 0.09, 1200); },
    boom() { burst(1.4, 1.6, 500); tone(1.2, 1.2, 100, 25); },
    resume() { ctx.resume(); },
    close() { ctx.close(); }
  };
}
