// Klavier: spielt Notenlisten mit mehreren Stimmen. Reines JS ohne Web Audio, laeuft auch in Node.
// Stueck: { bpm (Viertel), takt (Sechzehntel pro Takt), auftakt, rit, stimmen: [{ noten, vol, pedal }] }
// Noten:  "E5" = Sechzehntel, "A4/4" = Viertel, "C4+E4/8" = Akkord, "-/2" = Pause, "A4/t" = Sechzehnteltriole (2/3), "|" = Taktstrich
// pedal:  Toene klingen bis zum naechsten Vielfachen dieser Sechzehntel-Zahl weiter (Haltepedal)
// rit:    die letzten n Sechzehntel werden allmaehlich langsamer
const STUFEN = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function midi(name) {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) throw new Error('Unbekannte Note: ' + name);
  return 12 * (+m[3] + 1) + STUFEN[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

// Text -> { noten: [{ pos, len, midi }], ende }; prueft an jedem Taktstrich die Taktlaenge
export function lies(text, takt, auftakt = 0) {
  let pos = 0, nr = 0; const noten = [];
  for (const tok of text.trim().split(/\s+/)) {
    if (tok === '|') {
      nr++;
      if ((pos - auftakt) % takt) throw new Error(`Takt ${nr} hat die falsche Laenge (Position ${pos})`);
      continue;
    }
    const [n, l] = tok.split('/'), len = l === 't' ? 2 / 3 : l ? +l : 1;
    if (n !== '-') for (const x of n.split('+')) noten.push({ pos, len, midi: midi(x) });
    pos = Math.round((pos + len) * 6) / 6; // Triolen ohne Rundungsfehler
  }
  return { noten, ende: pos };
}

// Ein Klavierton: leicht verstimmte Obertoene, hohe verklingen schneller, dazu ein kurzer Anschlag
function klavierton(m, sr) {
  const f = 440 * 2 ** ((m - 69) / 12), n = Math.floor(sr * 4.5), out = new Float32Array(n);
  const abkling = 0.45 * 2 ** ((m - 60) / 18);
  for (let k = 1; k <= 12; k++) {
    const fk = f * k * Math.sqrt(1 + 0.0004 * k * k);
    if (fk > sr * 0.42) break;
    const w = 2 * Math.PI * fk / sr, c = 2 * Math.cos(w), amp = Math.exp(-0.38 * (k - 1)) * (k === 7 ? 0.3 : 1);
    const d1 = Math.exp(-abkling * (1 + 0.45 * k) * 2.2 / sr), d2 = Math.exp(-abkling * (0.6 + 0.3 * k) / sr);
    let a = 0, b = Math.sin(w), e1 = amp * 0.6, e2 = amp * 0.4;
    for (let i = 0; i < n; i++) { out[i] += a * (e1 + e2); const x = c * b - a; a = b; b = x; e1 *= d1; e2 *= d2; }
  }
  let r = 1, tief = 0; // fester Startwert: klingt bei jedem Rendern gleich
  for (let i = 0; i < sr * 0.03; i++) { r = (r * 16807) % 2147483647; tief += 0.25 * ((r / 1073741823 - 1) - tief); out[i] += tief * 0.25 * Math.exp(-i / (sr * 0.006)); }
  const an = sr * 0.003;
  for (let i = 0; i < an; i++) out[i] *= i / an;
  return out;
}

// Kleiner Raumhall (vier Kammfilter, zwei Allpaesse)
function hall(x, sr, anteil) {
  const nass = new Float32Array(x.length);
  for (const ms of [29.7, 37.1, 41.1, 43.7]) {
    const d = Math.floor(sr * ms / 1000), y = new Float32Array(x.length); let t = 0;
    for (let i = 0; i < x.length; i++) { const v = i >= d ? y[i - d] : 0; t += 0.6 * (v - t); y[i] = x[i] + 0.8 * t; nass[i] += v * 0.25; }
  }
  let ein = nass;
  for (const ms of [5, 1.7]) {
    const d = Math.floor(sr * ms / 1000), y = new Float32Array(x.length);
    for (let i = 0; i < x.length; i++) y[i] = -0.7 * ein[i] + (i >= d ? ein[i - d] + 0.7 * y[i - d] : 0);
    ein = y;
  }
  for (let i = 0; i < x.length; i++) x[i] += anteil * ein[i];
}

export function renderKlavier(s, sr) {
  const u = 15 / s.bpm, auftakt = s.auftakt || 0, rit = s.rit || 0;
  const stimmen = s.stimmen.map(st => ({ ...st, ...lies(st.noten, s.takt, auftakt) }));
  const ende = Math.max(...stimmen.map(st => st.ende));
  const zeit = p => u * p + (rit && p > ende - rit ? u * 0.7 * (p - ende + rit) ** 2 / (2 * rit) : 0);
  const out = new Float32Array(Math.ceil((zeit(ende) + 2.5) * sr)), toene = new Map();
  for (const st of stimmen) for (const no of st.noten) {
    if (!toene.has(no.midi)) toene.set(no.midi, klavierton(no.midi, sr));
    const ton = toene.get(no.midi), imTakt = (((no.pos - auftakt) % s.takt) + s.takt) % s.takt;
    let bis = no.pos + no.len;
    if (st.pedal) bis = Math.max(bis, auftakt + (Math.floor((no.pos - auftakt) / st.pedal) + 1) * st.pedal);
    const start = Math.floor(zeit(no.pos) * sr), halt = Math.floor((zeit(bis) - zeit(no.pos)) * sr);
    const vol = (st.vol ?? 0.8) * (imTakt === 0 ? 1.12 : 1), aus = Math.exp(-1 / (sr * 0.09));
    let g = vol;
    for (let i = 0; i < ton.length && start + i < out.length; i++) {
      if (i > halt) { g *= aus; if (g < 0.0005) break; }
      out[start + i] += ton[i] * g;
    }
  }
  hall(out, sr, 0.35);
  let max = 0; for (const v of out) max = Math.max(max, Math.abs(v));
  const blende = sr * 0.5;
  for (let i = 0; i < out.length; i++) out[i] *= 0.85 / (max || 1) * Math.min(1, (out.length - i) / blende);
  return out;
}
