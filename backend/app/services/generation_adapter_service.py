from __future__ import annotations

import importlib.util
import logging
import math
import struct
import wave
from pathlib import Path
from typing import Any, Callable

from app.services.hardware_service import resolve_device

logger = logging.getLogger(__name__)


def write_silent_wav(path: Path, duration_sec: int, sr: int = 44100) -> None:
    frames = duration_sec * sr
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(path.as_posix(), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        silence_frame = struct.pack("<hh", 0, 0)
        for _ in range(frames):
            wf.writeframesraw(silence_frame)


def _resolve_musicgen_name(model_id: str) -> str:
    mapping = {
        "musicgen-small-local":   "facebook/musicgen-small",
        "musicgen-medium-local":  "facebook/musicgen-medium",
        "musicgen-large-local":   "facebook/musicgen-large",
        "musicgen-melody-local":  "facebook/musicgen-melody",
        "musicgen-stereo-small":  "facebook/musicgen-stereo-small",
        "musicgen-stereo-medium": "facebook/musicgen-stereo-medium",
    }
    return mapping.get(model_id, "facebook/musicgen-small")


def _load_conditioning_audio(
    audio_path: str,
    sr: int,
    device_str: str,
) -> "torch.Tensor":  # type: ignore[name-defined]
    """Load a WAV/MP3 file as a mono float tensor on *device_str* at *sr* Hz."""
    import torch
    import torchaudio

    waveform, orig_sr = torchaudio.load(audio_path)
    # Mix down to mono and resample to model sample rate
    if waveform.shape[0] > 1:
        waveform = waveform.mean(dim=0, keepdim=True)
    if orig_sr != sr:
        resampler = torchaudio.transforms.Resample(orig_freq=orig_sr, new_freq=sr)
        waveform = resampler(waveform)
    # MusicGen expects (batch, channels, time) — add batch dim
    return waveform.unsqueeze(0).to(device_str)


def _run_musicgen(
    prompt: str,
    duration_sec: int,
    output_path: Path,
    model_id: str,
    compute_mode: str,
    progress: Callable[[float, str], None],
    cancel_event: Any,
    action: str = "generate",
    conditioning_audio_path: str | None = None,
) -> dict[str, Any]:
    if importlib.util.find_spec("audiocraft") is None or importlib.util.find_spec("torch") is None:
        raise RuntimeError("audiocraft/torch not installed")

    import numpy as np
    import torch
    import soundfile as sf
    from audiocraft.models import MusicGen

    # MusicGen supports a maximum of 30 s per inference call.
    MAX_CHUNK = 30

    device = resolve_device(compute_mode)
    model_name = _resolve_musicgen_name(model_id)
    progress(0.35, f"loading {model_name} on {device}")
    if cancel_event.is_set():
        raise RuntimeError("cancelled")

    model = MusicGen.get_pretrained(model_name, device=device)
    sr = model.sample_rate

    if action == "extend" and conditioning_audio_path:
        # Use generate_continuation to extend an existing audio clip.
        progress(0.50, "loading conditioning audio for extension")
        cond_tensor = _load_conditioning_audio(conditioning_audio_path, sr, device)
        chunk = min(duration_sec, MAX_CHUNK)
        model.set_generation_params(duration=chunk)
        progress(0.65, "running continuation inference")
        if cancel_event.is_set():
            raise RuntimeError("cancelled")
        wav = model.generate_continuation(
            prompt=cond_tensor,
            prompt_sample_rate=sr,
            descriptions=[prompt],
        )
        chunks = [wav[0].detach().cpu()]
    else:
        # Split long durations into MAX_CHUNK-second segments and concatenate.
        remaining = duration_sec
        chunks: list = []
        chunk_idx = 0
        while remaining > 0:
            if cancel_event.is_set():
                raise RuntimeError("cancelled")
            chunk = min(remaining, MAX_CHUNK)
            model.set_generation_params(duration=chunk)
            chunk_progress = 0.65 + 0.20 * (chunk_idx / max(1, math.ceil(duration_sec / MAX_CHUNK)))
            progress(chunk_progress, f"generating segment {chunk_idx + 1} ({chunk}s)")
            wav = model.generate([prompt])
            chunks.append(wav[0].detach().cpu())
            remaining -= chunk
            chunk_idx += 1

    progress(0.88, "encoding audio")
    # Concatenate all chunks along the time axis (dim=1: channels x time)
    audio_tensor = torch.cat(chunks, dim=-1)  # shape: (channels, time)
    audio = audio_tensor.numpy().T            # shape: (time, channels)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(output_path.as_posix(), audio, sr)

    progress(0.95, "generated waveform written")
    return {
        "status": "generated",
        "adapter": "musicgen",
        "sample_rate": sr,
        "device": device,
        "model_name": model_name,
        "action": action,
    }


def generate_with_adapter(
    prompt: str,
    duration_sec: int,
    output_path: Path,
    model_id: str,
    compute_mode: str,
    progress: Callable[[float, str], None],
    cancel_event: Any,
    action: str = "generate",
    conditioning_audio_path: str | None = None,
) -> dict[str, Any]:
    if model_id.startswith("musicgen"):
        try:
            return _run_musicgen(
                prompt, duration_sec, output_path, model_id, compute_mode,
                progress, cancel_event, action, conditioning_audio_path,
            )
        except Exception as ex:
            logger.exception("MusicGen generation failed: %s", ex)
            write_silent_wav(output_path, duration_sec)
            return {
                "status": "fallback",
                "adapter": "silent",
                "reason": f"musicgen_failed: {ex}",
            }

    write_silent_wav(output_path, duration_sec)
    return {
        "status": "fallback",
        "adapter": "silent",
        "reason": f"unsupported_model_id: {model_id}",
    }


