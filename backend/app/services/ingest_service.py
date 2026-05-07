from __future__ import annotations

import re
import tempfile
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

# Hosts whose audio content is platform-licensed and must not be scraped.
_BLOCKED_HOSTS: frozenset[str] = frozenset({
    "youtube.com",
    "www.youtube.com",
    "youtu.be",
    "music.youtube.com",
    "soundcloud.com",
    "www.soundcloud.com",
    "bandcamp.com",
    "www.bandcamp.com",
    "open.spotify.com",
    "spotify.com",
    "tidal.com",
    "music.apple.com",
    "deezer.com",
    "www.deezer.com",
    "gaana.com",
    "www.gaana.com",
    "jiosaavn.com",
    "www.jiosaavn.com",
    "wynk.in",
})

# Audio file extensions considered "direct" audio (user-served files).
_AUDIO_EXTENSIONS: frozenset[str] = frozenset({
    ".wav", ".mp3", ".flac", ".ogg", ".aac", ".m4a", ".opus", ".weba",
})

# Max bytes to download (50 MB guard).
_MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024

_AUDIO_CONTENT_TYPES: frozenset[str] = frozenset({
    "audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp3",
    "audio/flac", "audio/ogg", "audio/aac", "audio/mp4",
    "audio/x-m4a", "audio/opus", "audio/webm",
})


def _is_direct_audio_url(url: str) -> bool:
    """Return True if the URL looks like a direct audio file the user owns."""
    parsed = urlparse(url)
    path_lower = parsed.path.lower()
    return any(path_lower.endswith(ext) for ext in _AUDIO_EXTENSIONS)


def _is_blocked_host(host: str) -> bool:
    return host in _BLOCKED_HOSTS


def inspect_url(url: str) -> dict:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("Only http/https URLs are supported.")
    host = (parsed.netloc or "").lower()
    blocked = _is_blocked_host(host)
    direct_audio = _is_direct_audio_url(url)
    download_allowed = not blocked and direct_audio

    if blocked:
        note = (
            "This host is a licensed streaming platform. "
            "Audio scraping is not permitted. Provide a local file for analysis."
        )
        next_steps = [
            "Use the metadata reference for your project.",
            "Upload or select a local audio file to run analysis.",
        ]
    elif direct_audio:
        note = (
            "Direct audio URL detected. You may analyse this file if you own the rights. "
            "Use POST /analyze-url with project_id to run the full analysis pipeline."
        )
        next_steps = [
            "Call POST /analyze-url to download and analyse this audio.",
            "Ensure you hold the rights to this file before proceeding.",
        ]
    else:
        note = (
            "URL does not point to a recognised direct audio file. "
            "Provide a direct .wav/.mp3/.flac/etc. URL or a local file."
        )
        next_steps = [
            "Check that the URL ends with a supported audio extension.",
            "Upload or select a local audio file to run analysis.",
        ]

    return {
        "url": url,
        "host": host,
        "supported": direct_audio and not blocked,
        "policy": {
            "download_allowed": download_allowed,
            "audio_scrape_allowed": False,
            "note": note,
        },
        "next_steps": next_steps,
    }


def download_audio_url(url: str, dest_dir: Path) -> Path:
    """Download a direct audio URL to *dest_dir* and return the local path.

    Raises ValueError if the host is blocked or URL is not a direct audio file.
    Raises RuntimeError if the server returns a non-audio Content-Type or the
    file exceeds the size limit.
    """
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError("Only http/https URLs are supported.")
    host = (parsed.netloc or "").lower()
    if _is_blocked_host(host):
        raise ValueError(f"Downloads from '{host}' are not permitted (platform-licensed content).")
    if not _is_direct_audio_url(url):
        raise ValueError("URL does not point to a recognised direct audio file extension.")

    # HEAD request to check content-type before downloading
    req_head = urllib.request.Request(url, method="HEAD")
    req_head.add_header("User-Agent", "Gandharva/0.1 (audio analysis, non-commercial)")
    try:
        with urllib.request.urlopen(req_head, timeout=10) as resp:
            ct = resp.headers.get("Content-Type", "").split(";")[0].strip().lower()
    except Exception as exc:
        raise RuntimeError(f"Could not reach URL: {exc}") from exc

    if ct and ct not in _AUDIO_CONTENT_TYPES and not ct.startswith("audio/"):
        raise RuntimeError(
            f"Server returned Content-Type '{ct}' — not recognised as audio. "
            "Only direct audio file URLs are supported."
        )

    # Derive a safe filename from the URL path
    url_filename = Path(parsed.path).name or "audio_download"
    # Strip query/fragments, keep extension
    safe_name = re.sub(r"[^\w.\-]", "_", url_filename)[:128]
    dest = dest_dir / safe_name
    dest_dir.mkdir(parents=True, exist_ok=True)

    # Stream download with size guard
    req_get = urllib.request.Request(url)
    req_get.add_header("User-Agent", "Gandharva/0.1 (audio analysis, non-commercial)")
    try:
        with urllib.request.urlopen(req_get, timeout=60) as resp:
            data = resp.read(_MAX_DOWNLOAD_BYTES + 1)
    except Exception as exc:
        raise RuntimeError(f"Download failed: {exc}") from exc

    if len(data) > _MAX_DOWNLOAD_BYTES:
        raise RuntimeError(
            f"File exceeds the {_MAX_DOWNLOAD_BYTES // (1024 * 1024)} MB download limit."
        )

    dest.write_bytes(data)
    return dest

