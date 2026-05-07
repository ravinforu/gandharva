import platform
import subprocess
from pathlib import Path

DAWS = {
    "Logic Pro": {
        "darwin": "/Applications/Logic Pro.app",
        "hint": "macOS only. Exports stems folder for manual import if direct launch fails.",
    },
    "GarageBand": {
        "darwin": "/Applications/GarageBand.app",
        "hint": "macOS only. Uses stem export folder workflow.",
    },
    "Ableton Live": {
        "darwin": "/Applications/Ableton Live 12 Suite.app",
        "windows": "C:/ProgramData/Microsoft/Windows/Start Menu/Programs/Ableton Live 12 Suite.lnk",
        "linux": "/usr/bin/ableton-live",
        "hint": "Direct project creation not guaranteed; stems are exported for import.",
    },
    "FL Studio": {
        "windows": "C:/Program Files/Image-Line/FL Studio 21/FL64.exe",
        "darwin": "/Applications/FL Studio 21.app",
        "hint": "Exports stems and opens target folder.",
    },
    "Reaper": {
        "darwin": "/Applications/REAPER.app",
        "windows": "C:/Program Files/REAPER (x64)/reaper.exe",
        "linux": "/usr/local/bin/reaper",
        "hint": "Exports stems for session import.",
    },
    "Cubase": {
        "darwin": "/Applications/Cubase 13.app",
        "windows": "C:/Program Files/Steinberg/Cubase 13/Cubase13.exe",
        "hint": "Exports stems for manual import.",
    },
    "BandLab": {
        "hint": "Typically web/deep-link workflow; local folder export provided.",
    },
    "Pro Tools": {
        "darwin": "/Applications/Pro Tools.app",
        "windows": "C:/Program Files/Avid/Pro Tools/ProTools.exe",
        "hint": "Exports stems for session import.",
    },
    "Studio One": {
        "darwin": "/Applications/Studio One 6.app",
        "windows": "C:/Program Files/PreSonus/Studio One 6/Studio One.exe",
        "hint": "Exports stems for session import.",
    },
}


def detect_daws() -> list[dict]:
    os_name = platform.system().lower()
    key = "windows" if os_name.startswith("win") else ("darwin" if os_name == "darwin" else "linux")
    detected: list[dict] = []
    for name, data in DAWS.items():
        candidate = data.get(key)
        installed = bool(candidate and Path(candidate).exists())
        detected.append({
            "name": name,
            "installed": installed,
            "launch_hint": data.get("hint", "No hint available."),
        })
    return detected


def open_in_daw_or_folder(daw_name: str, folder_path: str) -> str:
    folder = Path(folder_path)
    if not folder.exists():
        raise FileNotFoundError(f"Folder not found: {folder_path}")

    os_name = platform.system().lower()
    key = "windows" if os_name.startswith("win") else ("darwin" if os_name == "darwin" else "linux")

    daw = DAWS.get(daw_name)
    app_path = None if not daw else daw.get(key)

    if app_path and Path(app_path).exists():
        if key == "darwin":
            subprocess.Popen(["open", "-a", app_path, folder.as_posix()])
        elif key == "windows":
            subprocess.Popen([app_path, folder.as_posix()])
        else:
            subprocess.Popen([app_path, folder.as_posix()])
        return "launched_daw"

    if key == "darwin":
        subprocess.Popen(["open", folder.as_posix()])
    elif key == "windows":
        subprocess.Popen(["explorer", folder.as_posix()])
    else:
        subprocess.Popen(["xdg-open", folder.as_posix()])
    return "opened_folder"


# ── Per-DAW export templates ──────────────────────────────────────────────────

# Each entry defines the optimal export settings for a given DAW.
# Keys: sample_rate (Hz), bit_depth, format, notes, folder_structure
_DAW_EXPORT_TEMPLATES: dict[str, dict] = {
    "Logic Pro": {
        "sample_rate": 48000,
        "bit_depth": 24,
        "format": "wav",
        "folder_structure": "flat",
        "stem_naming": "{project}_{stem}.wav",
        "notes": (
            "Logic Pro works best with 48 kHz / 24-bit WAV files. "
            "Import stems via File → Import Audio File. "
            "Use 'flat' folder structure for easiest drag-and-drop into the Tracks panel."
        ),
    },
    "GarageBand": {
        "sample_rate": 44100,
        "bit_depth": 16,
        "format": "wav",
        "folder_structure": "flat",
        "stem_naming": "{project}_{stem}.wav",
        "notes": (
            "GarageBand supports 44.1 kHz / 16-bit WAV. "
            "Drag stems directly into a GarageBand project track."
        ),
    },
    "Ableton Live": {
        "sample_rate": 44100,
        "bit_depth": 24,
        "format": "wav",
        "folder_structure": "flat",
        "stem_naming": "{project}_{stem}.wav",
        "notes": (
            "Ableton Live uses 44.1 kHz / 24-bit WAV natively. "
            "Drop stems into an Ableton project folder; they will appear in the browser under 'Places'. "
            "Set warp mode to 'Complex' for pitched audio."
        ),
    },
    "FL Studio": {
        "sample_rate": 44100,
        "bit_depth": 24,
        "format": "wav",
        "folder_structure": "flat",
        "stem_naming": "{project}_{stem}.wav",
        "notes": (
            "FL Studio: 44.1 kHz / 24-bit WAV. "
            "Import via the FL Browser or drag into the Playlist. "
            "Enable 'Resample' in AudioClip properties if tempo mismatches."
        ),
    },
    "Reaper": {
        "sample_rate": 48000,
        "bit_depth": 32,
        "format": "wav",
        "folder_structure": "flat",
        "stem_naming": "{project}_{stem}.wav",
        "notes": (
            "Reaper is format-agnostic; 48 kHz / 32-bit float WAV gives maximum headroom. "
            "Drag stems into the timeline. "
            "Set Items to 'Loop Source' off to prevent looping artefacts."
        ),
    },
    "Cubase": {
        "sample_rate": 48000,
        "bit_depth": 24,
        "format": "wav",
        "folder_structure": "flat",
        "stem_naming": "{project}_{stem}.wav",
        "notes": (
            "Cubase: 48 kHz / 24-bit WAV recommended. "
            "Import via Pool (Ctrl+P) or drag into the arrangement window."
        ),
    },
    "Pro Tools": {
        "sample_rate": 48000,
        "bit_depth": 24,
        "format": "wav",
        "folder_structure": "flat",
        "stem_naming": "{project}_{stem}.wav",
        "notes": (
            "Pro Tools requires BWF/WAV files, 48 kHz / 24-bit. "
            "Import via Clip → Import Audio. "
            "Consolidate clips before export for best compatibility."
        ),
    },
    "Studio One": {
        "sample_rate": 48000,
        "bit_depth": 24,
        "format": "wav",
        "folder_structure": "flat",
        "stem_naming": "{project}_{stem}.wav",
        "notes": (
            "Studio One: 48 kHz / 24-bit WAV. "
            "Drag stems into the Song page track area or import via the Browser panel."
        ),
    },
    "BandLab": {
        "sample_rate": 44100,
        "bit_depth": 16,
        "format": "mp3",
        "folder_structure": "flat",
        "stem_naming": "{project}_{stem}.mp3",
        "notes": (
            "BandLab is browser/mobile-based; MP3 320 kbps at 44.1 kHz works well. "
            "Upload stems via the BandLab web interface."
        ),
    },
}

_DEFAULT_TEMPLATE: dict = {
    "sample_rate": 44100,
    "bit_depth": 24,
    "format": "wav",
    "folder_structure": "flat",
    "stem_naming": "{project}_{stem}.wav",
    "notes": "Standard 44.1 kHz / 24-bit WAV — compatible with most DAWs.",
}


def get_daw_export_template(daw_name: str) -> dict:
    """Return the recommended export settings for a given DAW name.

    Falls back to a sensible default if the DAW is not specifically configured.
    """
    template = dict(_DAW_EXPORT_TEMPLATES.get(daw_name, _DEFAULT_TEMPLATE))
    template["daw"] = daw_name
    return template


def list_daw_export_templates() -> list[dict]:
    """Return all configured DAW export templates."""
    result = []
    for daw_name, tmpl in _DAW_EXPORT_TEMPLATES.items():
        entry = dict(tmpl)
        entry["daw"] = daw_name
        result.append(entry)
    return result
