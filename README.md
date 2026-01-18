# The voice (Next.js + Electron)

Desktop-App, die Spracheingaben aufnimmt, transkribiert und per OpenAI zu einem direkt nutzbaren Ergebnis anreichert (z.B. strukturierte Notiz, formatierter Text, Meeting-Notes oder E-Mail-Entwurf).

## Problem
Ideen/Notizen entstehen oft spontan. Tippen kostet Kontext und Zeit. **The voice** macht daraus: **Hotkey -> sprechen -> fertiger Output** (Copy/Paste/Export).

## Architektur (Pipeline)
1. **Electron (Desktop Runtime)**
   - Globaler Hotkey (Default `Ctrl/Cmd + Space`, Fallback `Ctrl/Cmd + Shift + Space`)
   - Tray-Icon (Show/Hide, Start/Stop, Quit)
2. **Next.js UI (Renderer)**
   - Aufnahme via `MediaRecorder` (Push-to-talk)
   - History + Suche, Export (MD/JSON/PDF)
3. **Next.js API Routes (localhost)**
   - `/api/transcribe`: OpenAI Audio Transcription (Default `whisper-1`)
   - `/api/enrich`: OpenAI LLM (Default `gpt-4o-mini`) -> JSON (`markdown` + optional `structured`)

## Setup (Dev)
Voraussetzungen:
- Node.js 18+ (empfohlen 20+)
- OpenAI API Key

```bash
npm install
copy .env.example .env
npm run dev
```

## Bedienung
- Global Hotkey: `Ctrl/Cmd + Space` (öffnet/fokussiert & toggelt Aufnahme)
- Push-to-talk: Fenster fokussieren und `Space` halten
- Export: Button `Export` -> `.md` / `.json` / `.pdf`

## Desktop-Installer bauen (Windows)
1) Dependencies installieren:
```bash
npm install
```

2) Standalone Build + Installer:
```bash
npm run dist
```

3) Installer ausführen:
- Output liegt in `dist/` (NSIS Setup `.exe`).

Wichtig:
- Nach der Installation ist **keine Lizenz** notwendig, um die App zu starten (30 Tage Testphase).
- Den OpenAI Key kannst du in der App unter **Settings -> OpenAI** setzen (wird lokal OS-geschützt gespeichert).

## Lizenz / Testphase
- Die App ist **30 Tage kostenlos** nutzbar (ab dem ersten Start).
- Danach wird ein **Lizenzschlüssel** benötigt (Eingabe unter **Settings -> Lizenzen**).
- Lizenzformat: `TV-<32HEX>-<CRC16>`
- Key erstellen (als Entwickler): `npm run license:generate`

## Copyright
Copyright (c) 2026 Sakhr Aljendi. All rights reserved.
