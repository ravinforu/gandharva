from datetime import datetime
from typing import Any, List, Literal

from pydantic import BaseModel, Field


class CreateProjectRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)


class ProjectSummary(BaseModel):
    id: str
    name: str
    updated_at: datetime


class AnalyzeSongRequest(BaseModel):
    file_path: str
    project_id: str


class Candidate(BaseModel):
    name: str
    confidence: float


class SwaraEntry(BaseModel):
    swara: str
    note: str
    energy_pct: float


class SwaraDistribution(BaseModel):
    tonic: str
    swaras: List[SwaraEntry]
    active_swaras: List[str]


class ChordEvent(BaseModel):
    chord: str
    start_sec: float
    end_sec: float
    confidence: float


class MoodResult(BaseModel):
    moods: List[str]
    rasa: str
    spectral_centroid_hz: float
    rms_energy: float
    tempo_feel: str


class PitchContourPoint(BaseModel):
    time_sec: float
    hz: float | None = None
    note: str | None = None


class InstrumentDetection(BaseModel):
    instrument_hints: List[str] = []
    vocal_present: bool = False
    vocal_confidence: float = 0.0
    details: dict[str, Any] = {}


class AnalysisResult(BaseModel):
    tempo_bpm: float
    key_estimate: str
    pitch_hz_mean: float
    pitch_hz_std: float
    waveform_points: List[float]
    raga_candidates: List[Candidate]
    tala_candidates: List[Candidate]
    # Enhanced fields
    raga_detail: dict[str, Any] = {}
    swara_distribution: SwaraDistribution | None = None
    mood: MoodResult | None = None
    chord_events: List[ChordEvent] = []
    chord_progression: List[str] = []
    pitch_contour: List[PitchContourPoint] = []
    instrument_detection: InstrumentDetection | None = None


class SeparateStemsRequest(BaseModel):
    file_path: str
    project_id: str
    compute_mode: str | None = None  # 'cpu' | 'gpu'; None = use persisted setting
    model_name: str | None = None    # demucs model: htdemucs, htdemucs_6s, mdx_extra, …


class SeparateStemsResponse(BaseModel):
    stems_path: str


class DawInfo(BaseModel):
    name: str
    installed: bool
    launch_hint: str


class OpenInDawRequest(BaseModel):
    daw_name: str
    folder_path: str


class OpenInDawResponse(BaseModel):
    status: str


class JobCreateResponse(BaseModel):
    job_id: str
    status: str


class JobStatusResponse(BaseModel):
    id: str
    type: str
    status: Literal["queued", "running", "completed", "failed", "cancelled"]
    progress: float
    message: str
    created_at: datetime
    updated_at: datetime
    result: dict[str, Any] | None = None
    error: str | None = None


class ModelItem(BaseModel):
    id: str
    name: str
    type: Literal["generation", "analysis", "separation", "lyrics", "other"]
    version: str
    path: str
    size_mb: float
    license: str
    cpu_compatible: bool
    gpu_compatible: bool
    expected_performance: str


class ModelImportRequest(BaseModel):
    id: str
    name: str
    type: Literal["generation", "analysis", "separation", "lyrics", "other"] = "other"
    version: str = "1.0.0"
    path: str
    size_mb: float = 0
    license: str = "Unknown"
    cpu_compatible: bool = True
    gpu_compatible: bool = False
    expected_performance: str = "Unknown"


class ModelSelectRequest(BaseModel):
    purpose: Literal["generation", "analysis", "separation", "lyrics"]
    model_id: str


class ModelDeleteRequest(BaseModel):
    model_id: str


class ModelRegistryResponse(BaseModel):
    installed: list[ModelItem]
    selected: dict[str, str]


class GpuCapabilities(BaseModel):
    cuda: bool
    mps: bool
    nvidia_smi: bool
    vendor_hint: str


class HardwareCapabilitiesResponse(BaseModel):
    platform: str
    cpu_cores: int
    memory_gb: float | None = None
    gpu: GpuCapabilities
    recommended_mode: Literal["cpu", "gpu"]
    warnings: list[str]


class SongSection(BaseModel):
    name: str
    start: int
    end: int


class GenerateSongRequest(BaseModel):
    project_id: str
    action: Literal["generate", "regenerate", "extend", "variation"] = "generate"
    title: str | None = None
    prompt: str
    language: str = "instrumental"
    genre: str = "fusion"
    raga: str | None = None
    tala: str | None = None
    tempo_bpm: int | None = None
    mood: str | None = None
    duration_sec: int = 30
    vocal_style: str | None = None
    instrumentation: list[str] = []
    lyrics: str | None = None
    seed: int | None = None
    model_id: str | None = None
    compute_mode: Literal["cpu", "gpu"] = "cpu"
    sections: list[SongSection] = []
    target_section: str | None = None
    extend_by_sec: int = 8
    stem_mode: bool = False
    stems: list[str] = []
    # For "extend" action: absolute path to existing audio to continue from.
    conditioning_audio_path: str | None = None


class ExportProjectRequest(BaseModel):
    project_id: str
    formats: list[str] = ["project", "zip"]
    include_zip: bool = True


class DawImportRequest(BaseModel):
    file_path: str
    project_id: str | None = None  # if set, attach result to this project


class UrlIngestRequest(BaseModel):
    url: str
    project_id: str | None = None


class AnalyzeUrlRequest(BaseModel):
    url: str
    project_id: str


class AppSettings(BaseModel):
    telemetry_opt_in: bool
    preferred_compute_mode: Literal["cpu", "gpu"]
    model_path: str
    allow_network_for_metadata: bool
    privacy_notice_acknowledged: bool


class StemFileInfo(BaseModel):
    stem_id: str
    file_name: str
    path: str
    updated_at: datetime
    size_bytes: int


class MixerChannelSettings(BaseModel):
    volume_db: float = 0
    pan: float = 0
    mute: bool = False
    solo: bool = False


class MixerSettingsUpdateRequest(BaseModel):
    channels: dict[str, MixerChannelSettings]
    selected_stem_id: str | None = None


class StemExportRequest(BaseModel):
    # stem_ids: list of stem IDs to export; empty list means "export all"
    stem_ids: list[str] = []
    destination_folder: str


class StemExportResponse(BaseModel):
    exported: list[str]   # absolute paths of written files
    skipped: list[str]    # stem_ids that were not found / skipped
