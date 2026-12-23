// Platzhalter-Ton: rendert aus der "synth"-Beschreibung einer Song-Eintrags
// per OfflineAudioContext eine WAV-Datei (Blob-URL). So laeuft alles ueber ein
// normales <audio>-Element (Seek, Lautstaerke, Media Session funktionieren gleich).
import { renderKlavier } from './klavier.js';

const SKALEN = {
  dur: [0, 2, 4, 5, 7, 9, 11],
  moll: [0, 2, 3, 5, 7, 8, 10],
  dorisch: [0, 2, 3, 5, 7, 9, 10],
  pentatonisch: [0, 2, 4, 7, 9],
  pentamoll: [0, 3, 5, 7, 10]
};
const SR = 22050;
const ZIEL_SEKUNDEN = 32;

const midiHz = m => 440 * Math.pow(2, (m - 69) / 12);
function grad(skala, d) { // Skalenstufe -> Halbtoene (auch ueber Oktaven)
  const s = SKALEN[skala] || SKALEN.dur;
  return s[((d % s.length) + s.length) % s.length] + 12 * Math.floor(d / s.length);
}

function wavBlob(d) { // d: Float32Array, mono
  const n = d.length, v = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
  return new Blob([v], { type: 'audio/wav' });
}

export async function renderSynth(s) {
  if (s.stimmen) { // Klavierstueck mit Notenlisten
    const d = renderKlavier(s, SR);
    return { url: URL.createObjectURL(wavBlob(d)), dauer: d.length / SR };
  }
  const beat = 60 / s.bpm, takt = beat * 4;
  const takte = Math.max(4, Math.round(ZIEL_SEKUNDEN / takt / 4) * 4); // Vielfaches von 4
  const dauer = takte * takt;
  const ctx = new OfflineAudioContext(1, Math.ceil(dauer * SR), SR);
  const master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);

  const ton = (typ, hz, t0, len, vol, a = 0.01) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = typ; o.frequency.value = hz;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + len + 0.05);
  };
  // Rauschen fuer Hi-Hat
  const rausch = ctx.createBuffer(1, SR, SR), rd = rausch.getChannelData(0);
  for (let i = 0; i < rd.length; i++) rd[i] = Math.random() * 2 - 1;

  // Rock-Modus: verzerrte Power-Chords (Riff aus s.riff, 16 Achtel = 2 Takte) + Rock-Beat
  const kurve = new Float32Array(256).map((_, i) => Math.tanh(((i / 128) - 1) * 6));
  const amp = ctx.createWaveShaper(); amp.curve = kurve; const ag = ctx.createGain(); ag.gain.value = 0.35;
  amp.connect(ag); ag.connect(master);
  const gitarre = (hz, t0, len) => [1, 1.4983, 2].forEach(r => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = hz * r;
    g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.5, t0 + 0.005); g.gain.setValueAtTime(0.5, t0 + len * 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
    o.connect(g); g.connect(amp); o.start(t0); o.stop(t0 + len + 0.05);
  });
  const snare = tb => { const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = rausch; f.type = 'bandpass'; f.frequency.value = 1800; g.gain.setValueAtTime(0.5, tb); g.gain.exponentialRampToValueAtTime(0.001, tb + 0.16);
    n.connect(f); f.connect(g); g.connect(master); n.start(tb); n.stop(tb + 0.2); };
  const kick = tb => { const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(140, tb); o.frequency.exponentialRampToValueAtTime(40, tb + 0.12);
    g.gain.setValueAtTime(0.9, tb); g.gain.exponentialRampToValueAtTime(0.001, tb + 0.2); o.connect(g); g.connect(master); o.start(tb); o.stop(tb + 0.25); };
  if (s.riff) {
    for (let b = 0; b < takte; b++) {
      const t = b * takt;
      for (let st = 0; st < 8; st++) { const d = s.riff[(b % 2) * 8 + st];
        if (d >= 0) gitarre(midiHz(s.root + grad(s.skala, d)), t + st * beat / 2, beat * 0.48); }
      ton('sine', midiHz(s.root - 12 + grad(s.skala, s.riff[(b % 2) * 8] >= 0 ? s.riff[(b % 2) * 8] : 0)), t, takt * 0.95, 0.35, 0.02);
      for (let i = 0; i < 4; i++) { const tb = t + i * beat; if (i % 2 === 0) kick(tb); else snare(tb);
        for (const off of [0, 0.5]) { const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); n.buffer = rausch; f.type = 'highpass'; f.frequency.value = 7000;
          const th = tb + off * beat; g.gain.setValueAtTime(0.06, th); g.gain.exponentialRampToValueAtTime(0.001, th + 0.05); n.connect(f); f.connect(g); g.connect(master); n.start(th); n.stop(th + 0.06); } }
    }
    const buf = await ctx.startRendering();
    return { url: URL.createObjectURL(wavBlob(buf.getChannelData(0))), dauer };
  }

  for (let b = 0; b < takte; b++) {
    const t = b * takt, akk = s.akkorde[b % s.akkorde.length];
    // Bass (Grundton, eine Oktave tiefer) + Akkordflaeche
    ton('sine', midiHz(s.root - 12 + grad(s.skala, akk)), t, takt * 0.95, 0.5, 0.02);
    [0, 2, 4].forEach(k => ton('triangle', midiHz(s.root + grad(s.skala, akk + k)), t, takt * 0.98, 0.07, 0.15));
    // Melodie in Achteln (16 Schritte = 2 Takte)
    for (let st = 0; st < 8; st++) {
      const d = s.melodie[((b % 2) * 8 + st) % s.melodie.length];
      if (d >= 0) ton(s.wave, midiHz(s.root + 12 + grad(s.skala, d)), t + st * beat / 2, beat * 0.45, 0.16);
    }
    if (s.drums) for (let i = 0; i < 4; i++) {
      const tb = t + i * beat;
      if (i % 2 === 0) { // Kick: Sinus mit fallender Tonhoehe
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.setValueAtTime(140, tb); o.frequency.exponentialRampToValueAtTime(40, tb + 0.12);
        g.gain.setValueAtTime(0.9, tb); g.gain.exponentialRampToValueAtTime(0.001, tb + 0.2);
        o.connect(g); g.connect(master); o.start(tb); o.stop(tb + 0.25);
      }
      for (const off of [0, 0.5]) { // Hi-Hat auf jedem Achtel
        const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        n.buffer = rausch; f.type = 'highpass'; f.frequency.value = 7000;
        const th = tb + off * beat;
        g.gain.setValueAtTime(off ? 0.05 : 0.09, th); g.gain.exponentialRampToValueAtTime(0.001, th + 0.05);
        n.connect(f); f.connect(g); g.connect(master); n.start(th); n.stop(th + 0.06);
      }
    }
  }
  const buf = await ctx.startRendering();
  return { url: URL.createObjectURL(wavBlob(buf.getChannelData(0))), dauer };
}
