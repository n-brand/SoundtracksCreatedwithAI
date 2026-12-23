import { renderSynth } from './synth.js';

const $ = s => document.querySelector(s);
const audio = new Audio();
audio.preload = 'auto';

// ---------- Zustand ----------
const S = {
  songs: [], playlists: [], byId: {},
  view: 'home', viewArg: null, suche: '', genre: '',
  queue: [], idx: -1,
  shuffle: false, repeat: 'off', // off | all | one
  likes: new Set(JSON.parse(localStorage.getItem('sca.likes') || '[]')),
  cache: new Map(), // id -> { url, dauer }
  loadToken: 0
};
const saveLikes = () => localStorage.setItem('sca.likes', JSON.stringify([...S.likes]));
const aktuell = () => S.byId[S.queue[S.idx]];
const fmt = t => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const grad = f => `linear-gradient(135deg,${f[0]},${f[1]})`;
const coverStyle = o => o.cover ? `background-image:url('${esc(o.cover)}')` : `background:${grad(o.farben || ['#444', '#222'])}`;
const coverInner = o => o.cover ? '' : (o.emoji || '🎵');
const cover = (o, cls) => `<div class="cover ${cls}" style="${coverStyle(o)}">${coverInner(o)}</div>`;

function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 1800); }
const setP = (el, v, max) => el.style.setProperty('--p', (max ? v / max * 100 : 0) + '%');

// ---------- Laden ----------
async function init() {
  const d = await (await fetch('songs.json')).json();
  S.songs = d.songs; S.playlists = d.playlists || [];
  S.songs.forEach(s => S.byId[s.id] = s);
  audio.volume = +(localStorage.getItem('sca.vol') ?? 0.8);
  $('#pb-vol').value = audio.volume * 100; setP($('#pb-vol'), audio.volume, 1);
  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
}

// ---------- Ansichten ----------
function songRow(s, ctx, i) {
  const now = aktuell()?.id === s.id;
  return `<div class="row ${now ? 'now' : ''}" data-play="${s.id}" data-ctx="${ctx}">
    ${cover(s, 'md')}
    <div class="meta"><div class="t">${esc(s.titel)}</div><div class="s">${esc(s.kuenstler)} · ${esc(s.genre)}</div></div>
    <span class="d">${s.dauerAnzeige || ''}</span>
    <button data-like="${s.id}" class="${S.likes.has(s.id) ? 'liked' : ''}" aria-label="Gefällt mir">${S.likes.has(s.id) ? '♥' : '♡'}</button>
    <button data-addq="${s.id}" aria-label="Zur Warteschlange" title="Als Nächstes">⏭+</button>
  </div>`;
}
const plCard = p => `<button class="card" data-pl="${p.id}">${cover(p, '')}<b>${esc(p.titel)}</b><span>${esc(p.beschreibung || '')}</span></button>`;
const songCard = s => `<button class="card" data-play="${s.id}" data-ctx="all">${cover(s, '')}<b>${esc(s.titel)}</b><span>${esc(s.genre)}</span></button>`;

const FUSS = '<footer class="fuss"><a href="https://n-brand.github.io/portfolio/" target="_blank" rel="noopener">Erstellt von Nicolas Brand</a></footer>';

function render() {
  const m = $('#main'); const v = S.view;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('active', b.dataset.view === (v === 'playlist' ? 'library' : v)));
  if (v === 'home') {
    const genres = [...new Set(S.songs.map(s => s.genre))];
    m.innerHTML = `<h2 class="sec-title">Playlists für dich</h2><div class="cards">${S.playlists.map(plCard).join('')}</div>
      <h2 class="sec-title">Neu erstellt</h2><div class="cards">${S.songs.map(songCard).join('')}</div>
      <h2 class="sec-title">Genres</h2><div class="chips">${genres.map(g => `<button class="chip" data-genre="${esc(g)}">${esc(g)}</button>`).join('')}</div>
      <h2 class="sec-title">Alle Songs</h2>${S.songs.map(s => songRow(s, 'all')).join('')}`;
  } else if (v === 'search') {
    const q = S.suche.toLowerCase();
    const genres = [...new Set(S.songs.map(s => s.genre))];
    const res = S.songs.filter(s => (!S.genre || s.genre === S.genre) && (!q || (s.titel + ' ' + s.kuenstler + ' ' + s.genre).toLowerCase().includes(q)));
    m.innerHTML = `<input id="q2" type="search" placeholder="Songs, Genres suchen" value="${esc(S.suche)}" style="width:100%;margin:10px 0;background:var(--bg3);border:1px solid #ffffff1a;border-radius:24px;padding:10px 16px;outline:0">
      <div class="chips">${genres.map(g => `<button class="chip ${S.genre === g ? 'on' : ''}" data-genre="${esc(g)}">${esc(g)}</button>`).join('')}</div>
      <div id="res">${res.length ? res.map(s => songRow(s, 'search')).join('') : '<p class="leer">Nichts gefunden.</p>'}</div>`;
    const q2 = $('#q2'); q2.focus(); q2.setSelectionRange(q2.value.length, q2.value.length);
  } else if (v === 'library') {
    const fav = S.songs.filter(s => S.likes.has(s.id));
    m.innerHTML = `<h2 class="sec-title">Favoriten</h2>${fav.length ? `<div class="btns"><button class="pill" data-playlist="fav">▶ Alle abspielen</button></div>` + fav.map(s => songRow(s, 'fav')).join('') : '<p class="leer">Noch keine Favoriten. Tippe auf ♡ bei einem Song.</p>'}
      <h2 class="sec-title">Playlists</h2><div class="cards">${S.playlists.map(plCard).join('')}</div>`;
  } else if (v === 'playlist') {
    const p = S.playlists.find(x => x.id === S.viewArg); const list = p.songs.map(id => S.byId[id]).filter(Boolean);
    m.innerHTML = `<div class="head">${cover(p, '')}<div><p>Playlist</p><h1>${esc(p.titel)}</h1><p>${esc(p.beschreibung || '')} · ${list.length} Songs</p>
      <div class="btns"><button class="pill" data-playlist="${p.id}">▶ Abspielen</button><button class="pill ghost" data-playlist="${p.id}" data-shuffle="1">🔀 Zufall</button></div></div></div>
      ${list.map(s => songRow(s, 'pl:' + p.id)).join('')}`;
  }
  m.insertAdjacentHTML('beforeend', FUSS);
}
function go(view, arg) { S.view = view; S.viewArg = arg || null; render(); $('#main').scrollTop = 0; }

// Liste (Kontext) -> Song-IDs
function ctxList(ctx) {
  if (ctx === 'fav') return S.songs.filter(s => S.likes.has(s.id)).map(s => s.id);
  if (ctx?.startsWith('pl:')) return S.playlists.find(p => p.id === ctx.slice(3)).songs;
  if (ctx === 'search') { const q = S.suche.toLowerCase(); return S.songs.filter(s => (!S.genre || s.genre === S.genre) && (!q || (s.titel + ' ' + s.kuenstler + ' ' + s.genre).toLowerCase().includes(q))).map(s => s.id); }
  return S.songs.map(s => s.id);
}

// ---------- Wiedergabe ----------
async function ladeAudio(song) {
  if (song.src) return { url: song.src };
  if (S.cache.has(song.id)) return S.cache.get(song.id);
  const r = await renderSynth(song.synth); S.cache.set(song.id, r); return r;
}
async function spiele(i) {
  if (i < 0 || i >= S.queue.length) return;
  S.idx = i; const song = aktuell(); const token = ++S.loadToken;
  uiSong(); $('#app').classList.remove('no-player'); $('#playerbar').hidden = false;
  const r = await ladeAudio(song);
  if (token !== S.loadToken) return; // inzwischen anderer Song gewählt
  audio.src = r.url;
  try { await audio.play(); } catch (e) { toast('Tippe auf Play, um zu starten'); }
  mediaSession();
}
function starte(ids, start, shuffle) {
  S.queue = [...ids];
  if (shuffle) { S.shuffle = true; S.queue.sort(() => Math.random() - .5); start = 0; }
  spiele(start);
}
function weiter(auto) {
  if (auto && S.repeat === 'one') { audio.currentTime = 0; audio.play(); return; }
  if (S.idx + 1 < S.queue.length) return spiele(S.idx + 1);
  if (S.repeat === 'all' || (S.shuffle && !auto)) return spiele(0);
  if (!auto) return spiele(0);
  audio.pause(); uiPlay();
}
function zurueck() { if (audio.currentTime > 3) { audio.currentTime = 0; return; } spiele(S.idx > 0 ? S.idx - 1 : S.queue.length - 1); }
const toggle = () => { if (!S.queue.length) return starte(S.songs.map(s => s.id), 0); audio.paused ? audio.play() : audio.pause(); };

function uiSong() {
  const s = aktuell(); if (!s) return;
  $('#pb-title').textContent = $('#full-title').textContent = s.titel;
  $('#pb-artist').textContent = $('#full-artist').textContent = s.kuenstler + ' · ' + s.genre;
  for (const id of ['#pb-cover', '#full-cover']) { const c = $(id); c.style.cssText = coverStyle(s); c.textContent = coverInner(s); }
  $('#full-bg').style.background = s.cover ? `url('${s.cover}') center/cover` : grad(s.farben);
  const R=document.documentElement.style; R.setProperty('--c1',s.farben[0]); R.setProperty('--c2',s.farben[1]);
  uiLike(); uiPlay(); document.title = s.titel + ' · AI Soundtracks';
  if (S.view !== 'search') { const sc = $('#main').scrollTop; render(); $('#main').scrollTop = sc; } else document.querySelectorAll('.row').forEach(r => r.classList.toggle('now', r.dataset.play === s.id));
  renderQueue();
}
function uiPlay() {
  const t = audio.paused ? '▶' : '⏸';
  $('#pb-play').textContent = $('#f-play').textContent = t;
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
}
function uiLike() {
  const s = aktuell(); if (!s) return; const on = S.likes.has(s.id);
  for (const id of ['#pb-like', '#full-like']) { const b = $(id); b.textContent = on ? '♥' : '♡'; b.classList.toggle('liked', on); }
}
function like(id) {
  S.likes.has(id) ? S.likes.delete(id) : S.likes.add(id); saveLikes(); uiLike();
  toast(S.likes.has(id) ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt');
  if (S.view !== 'search' || true) { const sc = $('#main').scrollTop; render(); $('#main').scrollTop = sc; }
}
function zurWarteschlange(id) {
  if (!S.queue.length) { starte([id], 0); return; }
  S.queue.splice(S.idx + 1, 0, id); renderQueue(); toast('Als Nächstes in der Warteschlange');
}
function renderQueue() {
  $('#q-list').innerHTML = S.queue.length ? S.queue.map((id, i) => { const s = S.byId[id];
    return `<div class="row ${i === S.idx ? 'now' : ''}" data-qi="${i}">${cover(s, 'md')}<div class="meta"><div class="t">${esc(s.titel)}</div><div class="s">${esc(s.kuenstler)}</div></div>
    ${i !== S.idx ? `<button data-qrm="${i}" aria-label="Entfernen">✕</button>` : ''}</div>`; }).join('') : '<p class="leer">Warteschlange ist leer.</p>';
}

// ---------- Media Session (Sperrbildschirm) ----------
function artwork(s) {
  if (s.cover) return [{ src: new URL(s.cover, location.href).href }];
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 256, 256); g.addColorStop(0, s.farben[0]); g.addColorStop(1, s.farben[1]);
  x.fillStyle = g; x.fillRect(0, 0, 256, 256); x.font = '130px serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(s.emoji || '🎵', 128, 138);
  return [{ src: c.toDataURL('image/png'), sizes: '256x256', type: 'image/png' }];
}
function mediaSession() {
  if (!('mediaSession' in navigator)) return; const s = aktuell();
  navigator.mediaSession.metadata = new MediaMetadata({ title: s.titel, artist: s.kuenstler, album: s.genre, artwork: artwork(s) });
  const h = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch { } };
  h('play', () => audio.play()); h('pause', () => audio.pause());
  h('previoustrack', zurueck); h('nexttrack', () => weiter(false));
  h('seekto', e => { audio.currentTime = e.seekTime; });
  h('seekbackward', () => { audio.currentTime -= 10; }); h('seekforward', () => { audio.currentTime += 10; });
}
function posState() {
  if ('mediaSession' in navigator && isFinite(audio.duration)) try { navigator.mediaSession.setPositionState({ duration: audio.duration, position: audio.currentTime, playbackRate: 1 }); } catch { }
}

// ---------- Audio-Events ----------
audio.addEventListener('play', uiPlay); audio.addEventListener('pause', uiPlay);
audio.addEventListener('ended', () => weiter(true));
audio.addEventListener('loadedmetadata', () => {
  const d = fmt(audio.duration); $('#pb-dur').textContent = $('#full-dur').textContent = d;
  const s = aktuell(); if (s && !s.dauerAnzeige) { s.dauerAnzeige = d; }
  posState();
});
let seeking = false;
audio.addEventListener('timeupdate', () => {
  const d = audio.duration || 0, t = audio.currentTime;
  $('#pb-cur').textContent = $('#full-cur').textContent = fmt(t);
  if (!seeking) for (const id of ['#pb-seek', '#full-seek']) { const e = $(id); e.value = d ? t / d * 1000 : 0; setP(e, e.value, 1000); }
});
audio.addEventListener('error', () => { if (audio.src) toast('Song konnte nicht geladen werden'); });

// ---------- Eingaben ----------
for (const id of ['#pb-seek', '#full-seek']) {
  const e = $(id);
  e.addEventListener('input', () => { seeking = true; setP(e, e.value, 1000); });
  e.addEventListener('change', () => { if (audio.duration) audio.currentTime = e.value / 1000 * audio.duration; seeking = false; });
}
const vol = $('#pb-vol');
vol.addEventListener('input', () => { audio.volume = vol.value / 100; audio.muted = false; setP(vol, vol.value, 100); localStorage.setItem('sca.vol', audio.volume); $('#pb-mute').textContent = audio.volume ? '🔊' : '🔇'; });
$('#pb-mute').onclick = () => { audio.muted = !audio.muted; $('#pb-mute').textContent = audio.muted ? '🔇' : '🔊'; };
for (const id of ['#pb-play', '#f-play']) $(id).onclick = toggle;
for (const id of ['#pb-next', '#f-next']) $(id).onclick = () => weiter(false);
for (const id of ['#pb-prev', '#f-prev']) $(id).onclick = zurueck;
for (const id of ['#pb-like', '#full-like']) $(id).onclick = () => aktuell() && like(aktuell().id);
$('#pb-open').onclick = () => { $('#full').hidden = false; };
$('#full-close').onclick = () => { $('#full').hidden = true; };
for (const id of ['#pb-queue', '#full-queue']) $(id).onclick = () => { renderQueue(); $('#queue').hidden = !$('#queue').hidden; };
$('#q-close').onclick = () => { $('#queue').hidden = true; };
$('#f-shuffle').onclick = e => {
  S.shuffle = !S.shuffle; e.currentTarget.classList.toggle('on', S.shuffle);
  if (S.shuffle && S.queue.length) { const cur = S.queue[S.idx]; const rest = S.queue.filter((_, i) => i !== S.idx).sort(() => Math.random() - .5); S.queue = [cur, ...rest]; S.idx = 0; renderQueue(); }
  toast(S.shuffle ? 'Zufallswiedergabe an' : 'Zufallswiedergabe aus');
};
$('#f-repeat').onclick = e => {
  S.repeat = { off: 'all', all: 'one', one: 'off' }[S.repeat];
  e.currentTarget.textContent = S.repeat === 'one' ? '🔂' : '🔁'; e.currentTarget.classList.toggle('on', S.repeat !== 'off');
  toast({ off: 'Wiederholen aus', all: 'Alle wiederholen', one: 'Song wiederholen' }[S.repeat]);
};
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => go(b.dataset.view));
$('#q').addEventListener('input', e => { S.suche = e.target.value; if (S.view !== 'search') { S.view = 'search'; render(); $('#q').focus(); } else { render(); $('#q').focus(); } });

// Klicks in der Hauptansicht und in der Warteschlange (Delegation)
document.addEventListener('click', e => {
  const t = e.target.closest('[data-like],[data-addq],[data-play],[data-pl],[data-playlist],[data-genre],[data-qi],[data-qrm]'); if (!t) return;
  const d = t.dataset;
  if (d.like) return like(d.like);
  if (d.addq) return zurWarteschlange(d.addq);
  if (d.qrm !== undefined) { const i = +d.qrm; S.queue.splice(i, 1); if (i < S.idx) S.idx--; return renderQueue(); }
  if (d.qi !== undefined) return spiele(+d.qi);
  if (d.play) { const ids = ctxList(d.ctx); return starte(ids, ids.indexOf(d.play)); }
  if (d.pl) return go('playlist', d.pl);
  if (d.playlist) { const ids = d.playlist === 'fav' ? ctxList('fav') : S.playlists.find(p => p.id === d.playlist).songs; return starte(ids, 0, !!d.shuffle); }
  if (d.genre) { S.genre = S.genre === d.genre ? '' : d.genre; S.view = 'search'; return render(); }
});
document.addEventListener('input', e => { if (e.target.id === 'q2') { S.suche = e.target.value; const keep = e.target; const res = $('#res'); const ids = ctxList('search'); res.innerHTML = ids.length ? ids.map(i => songRow(S.byId[i], 'search')).join('') : '<p class="leer">Nichts gefunden.</p>'; $('#q').value = S.suche; } });
// Tastatur: Leertaste = Play/Pause (nicht beim Tippen)
document.addEventListener('keydown', e => { if (e.code === 'Space' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); toggle(); } });
// iOS/Safari: Audio-Element beim ersten Tippen "entsperren"
addEventListener('pointerdown', () => { if (!audio.src) { audio.src = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA='; audio.play().catch(() => { }); audio.pause(); audio.removeAttribute('src'); } }, { once: true });

init();
