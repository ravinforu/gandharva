# Product Requirements Document (PRD)

## Vision

Gandharva is a local-first desktop AI music studio for creating, analyzing, and exporting music with strong support for Indian classical systems (Carnatic and Hindustani) and global genres.

## Target Users

- Music producers and independent artists
- Indian classical learners and composers
- Film/background score composers
- Audio engineers and remix artists
- ML/audio researchers building local music models

## Core Use Cases

1. Generate songs from prompts with structure, style, and musical constraints.
2. Analyze audio for raga/tala/tempo/key/instrumentation and sections.
3. Separate and export stems for downstream DAW production.
4. Manage local models (install, select, run, version, remove).
5. Save and reopen complete projects locally.
6. Export assets and handoff to DAWs.

## Functional Requirements

- Local desktop app on Windows/macOS/Linux
- Prompt-driven generation workflow with seed/model controls
- Music analysis pipeline for local files and compliant URL ingestion
- Stem separation and stem-wise export
- Waveform and timeline editing surface
- Mixer controls (volume/pan/mute/solo)
- DAW detection and export handoff
- Project persistence (`project.json` source of truth)
- Model manager with compatibility and license display
- Raga/Tala explorer learning panel

## Non-Functional Requirements

- Privacy-first local execution
- Modular architecture and replaceable model adapters
- CPU fallback with graceful warnings
- GPU acceleration when available
- Background jobs with cancellation and progress
- Clear logs and recoverable saves
- Packaging for Win/macOS/Linux installers

## Assumptions

- Users install Python runtime locally.
- Users may not have GPU; CPU mode must remain usable.
- DAW project file generation varies by vendor and is not universally open.

## Constraints

- No proprietary API lock-in for core features
- Legal dataset usage and clear license metadata
- No terms-violating stream scraping/downloading

## Risks

- High compute needs for full local generation
- Raga/tala modeling quality depends on curated data
- DAW interoperability differs significantly across products

## Risk Mitigations

- Phase delivery: analysis + stems + project workflow before full generation
- Model adapter design for iterative upgrades
- Conservative, truthful DAW integration (export folder first)
- Explicit legal/usage rights metadata in dataset and model registry
