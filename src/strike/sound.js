// Alla ljud skapas i koden, så inga ljudfiler behövs.
// Ett skott byggs av flera lager: smällen, kroppen, dunsen, mekaniken och ekot mellan husen.
export function createSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return { setVolume() {}, shot() {}, swing() {}, blast() {}, step() {}, reload() {}, hit() {}, beep() {}, boom() {}, resume() {}, close() {} };

  const ctx = new Audio();
  const master = ctx.createGain(), limiter = ctx.createDynamicsCompressor();
  master.gain.value = 0.35;
  limiter.threshold.value = -10;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.18;
  master.connect(limiter).connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  noise.getChannelData(0).forEach((_, i, data) => { data[i] = Math.random() * 2 - 1; });

  // Eko: ett kort, avklingande brus som allt kan skickas genom.
  const echo = ctx.createConvolver();
  const tail = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.3), ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = tail.getChannelData(channel);
    let smooth = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate;
      smooth += (Math.random() * 2 - 1 - smooth) * 0.35;
      // två studsar mot väggar och sedan en svans
      const slap = (t > 0.055 && t < 0.07) || (t > 0.13 && t < 0.142) ? 2.5 : 1;
      data[i] = smooth * Math.exp(-t * 4.2) * slap;
    }
  }
  echo.buffer = tail;
  echo.connect(master);

  // En utgång med riktning, avstånd (dovare långt bort) och eko.
  function output(pan, distance, wet) {
    const input = ctx.createGain(), muffle = ctx.createBiquadFilter(), side = ctx.createStereoPanner(), send = ctx.createGain();
    input.gain.value = 3.2 / (1 + distance / 11);
    muffle.type = 'lowpass';
    muffle.frequency.value = Math.max(900, 18000 / (1 + distance / 7));
    side.pan.value = Math.max(-1, Math.min(1, pan));
    send.gain.value = wet * (1 + Math.min(2, distance / 15));
    input.connect(muffle).connect(side).connect(master);
    side.connect(send).connect(echo);
    return input;
  }

  function envelope(to, volume, length, delay, attack = 0.001) {
    const gain = ctx.createGain(), start = ctx.currentTime + delay;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(Math.max(0.0001, volume), start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + length);
    gain.connect(to);
    return [gain, start];
  }

  // Filtrerat brus.
  function hiss(to, type, frequency, volume, length, delay = 0, q = 0.8, attack = 0.001) {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    const [gain, start] = envelope(to, volume, length, delay, attack);
    source.buffer = noise;
    source.playbackRate.value = 0.92 + Math.random() * 0.16; // inget skott låter exakt likadant
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter).connect(gain);
    source.start(start, Math.random(), length + attack + 0.02);
  }

  function tone(to, volume, length, from, end = from, delay = 0, type = 'sine') {
    const source = ctx.createOscillator();
    const [gain, start] = envelope(to, volume, length, delay);
    source.type = type;
    source.frequency.setValueAtTime(from, start);
    source.frequency.exponentialRampToValueAtTime(end, start + length);
    source.connect(gain);
    source.start(start);
    source.stop(start + length + 0.02);
  }

  const click = (to, frequency, volume, delay) => {
    hiss(to, 'bandpass', frequency, volume, 0.025, delay, 3);
    tone(to, volume * 0.25, 0.03, frequency * 0.6, frequency * 0.4, delay, 'square');
  };

  // [smäll, kropp Hz, kropp s, duns Hz, duns, eko]
  const GUNS = {
    pistol: [0.8, 1500, 0.11, 170, 0.7, 0.22], magnum: [1.1, 900, 0.22, 110, 1.2, 0.4], compact: [0.7, 2100, 0.07, 190, 0.5, 0.15],
    smg: [0.75, 1700, 0.09, 160, 0.6, 0.18], shotgun: [1.0, 650, 0.3, 80, 1.4, 0.45], lmg: [0.9, 1000, 0.14, 105, 1.0, 0.3],
    carbine: [0.95, 1250, 0.13, 135, 0.85, 0.3], rifle: [1.1, 1000, 0.16, 120, 1.05, 0.35], silenced: [0.25, 750, 0.09, 120, 0.35, 0.05],
    scout: [1.1, 1300, 0.24, 120, 0.9, 0.55], sniper: [1.3, 700, 0.42, 70, 1.6, 0.75]
  };

  return {
    setVolume(value) { master.gain.value = value * 0.6; },
    shot(weapon, distance = 0, pan = 0) {
      const [crack, body, length, low, thump, wet] = GUNS[weapon] ?? GUNS.pistol;
      const out = output(pan, distance, wet);
      hiss(out, 'highpass', weapon === 'silenced' ? 2500 : 3800, crack, 0.018);
      hiss(out, 'bandpass', body, crack * 1.5, length, 0, 0.6);
      hiss(out, 'lowpass', body * 0.6, crack * 0.8, length * 2.2, 0.008);
      tone(out, thump, length * 0.9, low * 1.6, low * 0.35);
      if (distance < 6) {
        click(out, 2600, 0.16, 0.055); // slutstycket
        if (weapon === 'shotgun' || weapon === 'scout' || weapon === 'sniper') { click(out, 1300, 0.3, 0.38); click(out, 1900, 0.3, 0.52); }
      }
    },
    step(distance = 0, pan = 0) {
      const out = output(pan, distance * 1.6, 0.06);
      hiss(out, 'lowpass', 420 + Math.random() * 160, 1.1, 0.07, 0, 0.8, 0.006); // hälen
      hiss(out, 'bandpass', 2400 + Math.random() * 900, 0.16, 0.09, 0.02, 0.7, 0.008); // grus
    },
    swing(distance = 0, pan = 0) {
      const out = output(pan, distance * 2, 0.05);
      hiss(out, 'bandpass', 2600, 0.5, 0.11, 0, 1.6, 0.06);
    },
    blast(type, distance = 0, pan = 0) {
      const out = output(pan, distance * 0.5, type === 'he' ? 0.9 : 0.3);
      if (type === 'he') {
        hiss(out, 'highpass', 2000, 1.2, 0.05);
        hiss(out, 'lowpass', 500, 2.2, 1.1);
        tone(out, 1.8, 0.8, 130, 28);
        hiss(out, 'bandpass', 1500, 0.25, 0.9, 0.2); // grus som regnar ner
      } else if (type === 'flash') {
        hiss(out, 'highpass', 1800, 1.4, 0.18);
        tone(out, 0.12, 1.6, 3600, 3300);
      } else {
        hiss(out, 'lowpass', 1200, 0.3, 0.2);
        hiss(out, 'bandpass', 2200, 0.35, 1.8, 0.05, 0.5, 0.2); // fräsandet
      }
    },
    reload() {
      const out = output(0, 0, 0.05);
      click(out, 2100, 0.45, 0.05);
      hiss(out, 'bandpass', 700, 0.3, 0.1, 0.14);
      click(out, 1100, 0.6, 0.55); // magasinet i
      click(out, 2800, 0.4, 0.9);
      click(out, 1700, 0.55, 1.0); // mantlar
    },
    hit(head) {
      const out = output(0, 0, 0);
      if (head) { tone(out, 0.3, 0.14, 2900, 2500, 0, 'triangle'); tone(out, 0.18, 0.2, 4200, 3900); }
      else hiss(out, 'lowpass', 900, 0.6, 0.06);
    },
    beep() { tone(output(0, 0, 0.1), 0.22, 0.08, 1900, 1900, 0, 'square'); },
    boom() {
      const out = output(0, 0, 1);
      hiss(out, 'lowpass', 420, 2.4, 1.6);
      tone(out, 1.3, 1.5, 90, 22);
    },
    resume() { ctx.resume(); },
    close() { ctx.close(); }
  };
}
