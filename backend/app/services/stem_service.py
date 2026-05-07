import shutil
import subprocess
import threading
from pathlib import Path
from typing import Callable

from app.services.hardware_service import resolve_device
from app.services.settings_service import get_settings

# Demucs model catalogue exposed to callers.
DEMUCS_MODELS: list[dict] = [
    {"id": "htdemucs",    "stems": 4, "description": "Hybrid Transformer 4-stem (default)"},
    {"id": "htdemucs_ft", "stems": 4, "description": "Hybrid Transformer 4-stem fine-tuned"},
    {"id": "htdemucs_6s", "stems": 6, "description": "Hybrid Transformer 6-stem (adds guitar & piano)"},
    {"id": "mdx_extra",   "stems": 4, "description": "MDX-Net extra quality"},
    {"id": "mdx_extra_q", "stems": 4, "description": "MDX-Net extra quality (quantized, smaller RAM)"},
]

_DEFAULT_MODEL = "htdemucs"


def _demucs_cmd(source: Path, target_dir: Path, device: str, model_name: str) -> list[str]:
    return [
        "python3", "-m", "demucs.separate",
        "--name", model_name,
        "--device", device,
        "-o", target_dir.as_posix(),
        source.as_posix(),
    ]


def _collect_demucs_stems(target_dir: Path, source: Path, model_name: str) -> list[Path]:
    """Return paths of stems written by Demucs under target_dir.

    Demucs outputs to: target_dir/{model_name}/{source.stem}/{stem}.wav
    """
    stem_subdir = target_dir / model_name / source.stem
    if not stem_subdir.exists():
        return []
    return sorted(stem_subdir.glob("*.wav"))


def _flatten_stems(target_dir: Path, source: Path, model_name: str) -> None:
    """Copy Demucs nested stem files into target_dir root as {source_stem}_{stem}.wav.

    This ensures the project stem serving endpoint can locate them at a predictable
    flat path, e.g. ``stems/mysong_vocals.wav``.
    """
    stem_files = _collect_demucs_stems(target_dir, source, model_name)
    for stem_file in stem_files:
        dest_name = f"{source.stem}_{stem_file.name}"
        dest = target_dir / dest_name
        if not dest.exists():
            shutil.copy2(stem_file, dest)


def separate_stems(
    file_path: str,
    target_dir: Path,
    compute_mode: str | None = None,
    model_name: str | None = None,
) -> Path:
    source = Path(file_path)
    if not source.exists():
        raise FileNotFoundError(f"Audio not found: {file_path}")

    target_dir.mkdir(parents=True, exist_ok=True)

    mode = compute_mode or get_settings().get("preferred_compute_mode", "cpu")
    device = resolve_device(mode)
    model = model_name or _DEFAULT_MODEL

    try:
        subprocess.run(
            _demucs_cmd(source, target_dir, device, model),
            check=True,
            capture_output=True,
            text=True,
        )
        _flatten_stems(target_dir, source, model)
    except Exception:
        # Fallback: keep source as mix reference if Demucs is unavailable.
        fallback_mix = target_dir / f"{source.stem}_mix_reference{source.suffix}"
        shutil.copy2(source, fallback_mix)

    return target_dir


def separate_stems_with_progress(
    file_path: str,
    target_dir: Path,
    progress: Callable[[float, str], None],
    cancel_event: threading.Event,
    compute_mode: str | None = None,
    model_name: str | None = None,
) -> Path:
    source = Path(file_path)
    if not source.exists():
        raise FileNotFoundError(f"Audio not found: {file_path}")

    target_dir.mkdir(parents=True, exist_ok=True)

    mode = compute_mode or get_settings().get("preferred_compute_mode", "cpu")
    device = resolve_device(mode)
    model = model_name or _DEFAULT_MODEL

    progress(0.1, f"preparing stem separation (model={model}, device={device})")
    if cancel_event.is_set():
        raise RuntimeError("cancelled")

    try:
        progress(0.25, f"running demucs {model} on {device}")
        proc = subprocess.Popen(
            _demucs_cmd(source, target_dir, device, model),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )

        while proc.poll() is None:
            if cancel_event.is_set():
                proc.terminate()
                raise RuntimeError("cancelled")
        if proc.returncode != 0:
            stderr_out = proc.stderr.read() if proc.stderr else ""
            raise RuntimeError(f"demucs exited with code {proc.returncode}: {stderr_out[:300]}")

        progress(0.85, "flattening stem files")
        _flatten_stems(target_dir, source, model)
        progress(0.95, "stem files ready")
    except Exception:
        # Fallback: keep source as mix reference if Demucs is unavailable.
        fallback_mix = target_dir / f"{source.stem}_mix_reference{source.suffix}"
        shutil.copy2(source, fallback_mix)
        progress(0.95, "fallback stem reference exported")

    progress(1.0, "stem separation complete")
    return target_dir

