# Gandharva

Local-first AI music creation and analysis desktop studio focused on Carnatic, Hindustani, and global genres.

## What this repository contains

- `docs/PRD.md`: Product Requirements Document
- `docs/TECHNICAL_ARCHITECTURE.md`: Technical architecture and data flow
- `docs/IMPLEMENTATION_PLAN.md`: Phase-wise implementation plan
- `frontend/`: React + TypeScript + Tailwind UI
- `backend/`: FastAPI local AI/audio orchestration engine
- `src-tauri/`: Tauri desktop shell (Rust)
- `ai-engine/`: Model and training pipeline placeholders
- `audio-engine/`: Audio feature extraction and processing adapters
- `daw-integration/`: DAW detection and export helpers
- `models/`: Local model storage (ignored in git)
- `projects/`: Local project storage (ignored in git)
- `packaging/`: Cross-platform packaging helpers

## Local-first principles

- Core functionality is local and offline-capable after model installation.
- No hidden uploads, telemetry is opt-in.
- Source code and generated assets remain user-controlled.

## Quick start (MVP)

### 1) Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8765
```

### 2) Frontend

```bash
cd frontend
npm install
npm run dev
```

### 3) Desktop shell (Tauri)

In a separate terminal from repository root:

```bash
npm install
npm run tauri:dev
```

This starts the Tauri shell and attempts to start the local Python backend.

## MVP features currently implemented

- Create/open/save project metadata (`project.json`) under `projects/`
- Import audio and run basic analysis (tempo, key estimate, pitch contour summary)
- Display waveform overview points in UI
- Stem separation endpoint with Demucs integration when available
- Stem export bundle in project folder
- DAW detection by operating system
- Open exported folder / launch DAW where possible
- Local generation orchestration with optional MusicGen adapter support (falls back gracefully if dependencies are missing)

## Optional: enable real local MusicGen generation

Inside backend virtualenv, install optional generation dependencies:

```bash
pip install torch audiocraft
```

Notes:

- If these packages are not installed, generation still works in fallback mode by creating structured local artifacts.
- CPU mode is supported; GPU/MPS acceleration is used automatically when available and selected.

## Notes

- Full Suno-level local generation is intentionally not faked in MVP.
- Advanced Carnatic/Hindustani generation and model fine-tuning are planned in later phases.
