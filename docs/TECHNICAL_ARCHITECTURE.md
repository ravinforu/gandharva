# Technical Architecture

## 1. High-Level Architecture

- Desktop shell: Tauri (Rust) for window lifecycle, filesystem-safe integration, and packaging.
- Frontend: React + TypeScript + Tailwind for studio UI.
- Local backend: FastAPI service for orchestration and audio/ML APIs.
- AI engine: modular Python adapters for generation, separation, analysis, and training.
- Audio engine: feature extraction, waveform, pitch/tempo/key estimators.
- DAW integration: OS-aware detection and launch/export helpers.

## 2. Frontend Architecture

- App shell with left navigation and workspace pages.
- Feature pages:
  - Dashboard
  - Create Song (placeholder generation workflow)
  - Analyze Song
  - AI Studio
  - Stem Mixer
  - Model Manager
  - DAW Export
  - Settings
  - Raga Explorer / Tala Explorer (initial static references)
- Services layer for API clients and typed DTOs.
- Local UI state (lightweight) and persistence of current project id.

## 3. Backend Architecture

- FastAPI with modular routers:
  - `POST /generate-song` (placeholder in MVP)
  - `POST /analyze-song`
  - `POST /separate-stems`
  - `POST /export-project`
  - `POST /open-in-daw`
  - `GET /models`
  - `POST /models/import`
  - `POST /models/select`
  - `GET /daws/detect`
  - project CRUD endpoints
- Services:
  - `project_service`
  - `analysis_service`
  - `stem_service`
  - `daw_service`
  - `model_service`

## 4. AI/Model Architecture

- Model manager tracks installed and available models in local registry.
- Adapter interface by capability:
  - `generation`
  - `analysis`
  - `separation`
  - `lyrics`
- Runtime chooses CPU/GPU based on capability probe.
- Future support for Carnatic/Hindustani fine-tuned checkpoints.

## 5. Audio Processing Architecture

- Input support: WAV/MP3/FLAC/AIFF via `librosa` and `soundfile`.
- Analysis pipeline (MVP):
  - waveform downsample points
  - tempo estimate
  - key approximation via chroma profile
  - pitch contour summary
- Separation pipeline (MVP):
  - try Demucs CLI if configured
  - fallback export strategy if model unavailable

## 6. DAW Integration Architecture

- Detect installed DAWs per OS through common install paths.
- Export stems + metadata into DAW-ready folder.
- Optional app launch/open folder behavior.
- Honest compatibility layer: no false native project creation claims.

## 7. Packaging Architecture

- Tauri builds:
  - macOS `.app` / DMG
  - Windows installer
  - Linux bundles (AppImage/deb/rpm depending toolchain)
- Backend included as local process requirement in MVP.
- Future: embedded Python/runtime bundling strategies per platform.

## 8. Data Flow

1. User action in React page.
2. Frontend calls local FastAPI endpoint.
3. Backend runs feature extraction/model inference.
4. Results written into project folder and returned.
5. UI updates timeline/analysis/export state.

## 9. Project Folder Structure

```text
project-name/
  project.json
  mix/
  stems/
  midi/
  lyrics/
  analysis/
  exports/
  assets/
```

## 10. Dataset Metadata Schema (future training)

- title
- composer
- artist
- raga
- tala
- genre
- language
- tempo
- instruments
- license
- source
- usage_rights
- notes
