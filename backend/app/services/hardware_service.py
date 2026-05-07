from __future__ import annotations

import importlib.util
import os
import platform
import shutil
import subprocess
from typing import Any


def _detect_memory_gb() -> float | None:
    try:
        pages = os.sysconf("SC_PHYS_PAGES")
        page_size = os.sysconf("SC_PAGE_SIZE")
        return round((pages * page_size) / (1024**3), 2)
    except Exception:
        return None


def _detect_gpu() -> dict[str, Any]:
    gpu = {
        "cuda": False,
        "mps": False,
        "nvidia_smi": False,
        "vendor_hint": "unknown",
    }

    if shutil.which("nvidia-smi"):
        gpu["nvidia_smi"] = True
        gpu["vendor_hint"] = "nvidia"

    if importlib.util.find_spec("torch") is not None:
        try:
            import torch

            if torch.cuda.is_available():
                gpu["cuda"] = True
                gpu["vendor_hint"] = "nvidia"
            if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
                gpu["mps"] = True
                gpu["vendor_hint"] = "apple"
        except Exception:
            pass

    return gpu


def get_hardware_capabilities() -> dict[str, Any]:
    system = platform.system().lower()
    cpu_cores = os.cpu_count() or 1
    memory_gb = _detect_memory_gb()
    gpu = _detect_gpu()

    warnings: list[str] = []
    if cpu_cores < 8:
        warnings.append("CPU has fewer than 8 logical cores; generation/separation may be slow.")
    if memory_gb is not None and memory_gb < 16:
        warnings.append("System RAM below 16 GB; large models may require smaller batch sizes.")
    if not gpu["cuda"] and not gpu["mps"]:
        warnings.append("No accelerated GPU backend detected. App will run in CPU mode.")

    recommended_mode = "gpu" if (gpu["cuda"] or gpu["mps"]) else "cpu"

    return {
        "platform": system,
        "cpu_cores": cpu_cores,
        "memory_gb": memory_gb,
        "gpu": gpu,
        "recommended_mode": recommended_mode,
        "warnings": warnings,
    }


def resolve_device(compute_mode: str) -> str:
    """Return the best torch/demucs device string for the requested compute mode.

    Returns 'cuda', 'mps', or 'cpu'.  Falls back to 'cpu' gracefully when the
    requested GPU backend is not available at runtime.
    """
    if compute_mode != "gpu":
        return "cpu"

    if importlib.util.find_spec("torch") is not None:
        try:
            import torch

            if torch.cuda.is_available():
                return "cuda"
            if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
                return "mps"
        except Exception:
            pass

    return "cpu"
