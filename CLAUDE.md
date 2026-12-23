# Soundtracks Created with AI

Kleine installierbare PWA im Stil von YouTube Music für AI-generierte Songs. Reines HTML/CSS/JS (ES-Module), kein Framework, kein Build.

## Aufbau
- `index.html`, `style.css`, `js/app.js` (UI, Queue, Likes, Media Session), `js/synth.js` (Platzhalter-Ton per Web Audio -> WAV-Blob)
- `songs.json`: alle Songs und Playlists. Ohne `src` wird der Ton aus `synth` erzeugt; echte Songs: `"src": "audio/xyz.mp3"` (und optional `"cover"`).
- `js/klavier.js`: Klavierklang und Notenlisten für mehrstimmige Stücke (Eintrag mit `synth.stimmen` in `songs.json`; Notenformat steht oben in der Datei, `|` prüft die Taktlänge)
- `manifest.webmanifest`, `sw.js` (Netz zuerst, offline aus dem Cache; bei Dateiänderungen `CACHE` in sw.js hochzählen), `icons/` (erzeugt mit `node tools/make-icons.js`)
- `tools/serve.js`: lokaler Server `node tools/serve.js 8123` (Service Worker braucht localhost/https)
- `docs/URHEBERRECHT.md`: Einschätzung zu fremder Musik (kein Rechtsrat)

## Regeln
- Keine urheberrechtlich geschützten Aufnahmen/Melodien ins Repo (auch keine AI-Nachbauten, z. B. "Back in Black"). Nur eigene, CC0/CC-BY oder lizenzierte Musik, siehe docs/URHEBERRECHT.md.
- Likes/Lautstärke liegen in localStorage (`sca.likes`, `sca.vol`).
- Git-Regeln: siehe C:\Source\CLAUDE.md (committen ja, nie selbst pushen).
