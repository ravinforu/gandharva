export type ProjectSummary = {
  id: string;
  name: string;
  updated_at: string;
};

export type ProjectJobHistoryEntry = {
  job_id: string;
  type: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  message: string;
  progress: number;
  created_at: string;
  updated_at: string;
  error: string | null;
};

export type TimelineSection = {
  name: string;
  start: number;
  end: number;
  regenerated_at?: string;
};

export type MixFileInfo = {
  file_name: string;
  path: string;
  size_bytes: number;
  updated_at: string;
};

export type ProjectDetail = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  prompt: string;
  lyrics: string;
  selected_raga: string;
  selected_tala: string;
  selected_genre: string;
  model_used: string;
  generation_settings: Record<string, unknown>;
  timeline: TimelineSection[];
  analysis_result: AnalysisResult | null;
  export_history: unknown[];
  job_history: ProjectJobHistoryEntry[];
  mixer_settings: {
    channels?: Record<string, MixerChannelSettings>;
    selected_stem_id?: string;
    updated_at?: string;
  };
};

export type StemFileInfo = {
  stem_id: string;
  file_name: string;
  path: string;
  updated_at: string;
  size_bytes: number;
};

export type MixerChannelSettings = {
  volume_db: number;
  pan: number;
  mute: boolean;
  solo: boolean;
};

export type SwaraEntry = {
  swara: string;
  note: string;
  energy_pct: number;
};

export type SwaraDistribution = {
  tonic: string;
  swaras: SwaraEntry[];
  active_swaras: string[];
};

export type ChordEvent = {
  chord: string;
  start_sec: number;
  end_sec: number;
  confidence: number;
};

export type MoodResult = {
  moods: string[];
  rasa: string;
  spectral_centroid_hz: number;
  rms_energy: number;
  tempo_feel: string;
};

export type PitchContourPoint = {
  time_sec: number;
  hz: number | null;
  note: string | null;
};

export type InstrumentDetection = {
  instrument_hints: string[];
  vocal_present: boolean;
  vocal_confidence: number;
  details: Record<string, number>;
};

export type AnalysisResult = {
  tempo_bpm: number;
  key_estimate: string;
  pitch_hz_mean: number;
  pitch_hz_std: number;
  waveform_points: number[];
  raga_candidates: Array<{ name: string; confidence: number }>;
  tala_candidates: Array<{ name: string; confidence: number }>;
  // Enhanced fields
  raga_detail: Record<string, unknown>;
  swara_distribution: SwaraDistribution | null;
  mood: MoodResult | null;
  chord_events: ChordEvent[];
  chord_progression: string[];
  pitch_contour: PitchContourPoint[];
  instrument_detection: InstrumentDetection | null;
};

export type DawInfo = {
  name: string;
  installed: boolean;
  launch_hint: string;
};

export type DawExportTemplate = {
  daw: string;
  sample_rate: number;
  bit_depth: number;
  format: string;
  folder_structure: string;
  stem_naming: string;
  notes: string;
};

export type JobResponse = {
  job_id: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
};

export type JobStatus = {
  id: string;
  type: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  progress: number;
  message: string;
  created_at: string;
  updated_at: string;
  result?: { stems_path?: string; mix_path?: string; stems_generated?: string[] } & Partial<AnalysisResult>;
  error?: string;
};

export type ModelChangelogEntry = {
  version: string;
  updated_at: string;
  notes: string;
};

export type ModelItem = {
  id: string;
  name: string;
  type: "generation" | "analysis" | "separation" | "lyrics" | "other";
  version: string;
  path: string;
  size_mb: number;
  license: string;
  cpu_compatible: boolean;
  gpu_compatible: boolean;
  expected_performance: string;
  installed_at?: string;
  updated_at?: string;
  changelog?: ModelChangelogEntry[];
};

export type ModelRegistry = {
  installed: ModelItem[];
  selected: Record<string, string>;
};

export type HardwareCapabilities = {
  platform: string;
  cpu_cores: number;
  memory_gb: number | null;
  gpu: {
    cuda: boolean;
    mps: boolean;
    nvidia_smi: boolean;
    vendor_hint: string;
  };
  recommended_mode: "cpu" | "gpu";
  warnings: string[];
};

export type GenerateSongPayload = {
  project_id: string;
  action: "generate" | "regenerate" | "extend" | "variation";
  title?: string;
  prompt: string;
  language: string;
  genre: string;
  raga?: string;
  tala?: string;
  tempo_bpm?: number;
  mood?: string;
  duration_sec: number;
  vocal_style?: string;
  instrumentation: string[];
  lyrics?: string;
  seed?: number;
  model_id?: string;
  compute_mode: "cpu" | "gpu";
  sections: Array<{ name: string; start: number; end: number }>;
  target_section?: string;
  extend_by_sec: number;
  conditioning_audio_path?: string;
  stem_mode: boolean;
  stems: string[];
};

export type ExportResponse = {
  export_dir: string;
  zip_path: string | null;
  warnings: string[];
  manifest: string;
};

export type UrlIngestResponse = {
  url: string;
  host: string;
  supported: boolean;
  policy: {
    download_allowed: boolean;
    audio_scrape_allowed: boolean;
    note: string;
  };
  next_steps: string[];
};

export type UrlPolicyResult = {
  url: string;
  host: string;
  supported: boolean;
  policy: {
    download_allowed: boolean;
    audio_scrape_allowed: boolean;
    note: string;
  };
  next_steps: string[];
};

export type StemExportResponse = {
  exported: string[];
  skipped: string[];
};

export type AppSettings = {
  telemetry_opt_in: boolean;
  preferred_compute_mode: "cpu" | "gpu";
  model_path: string;
  allow_network_for_metadata: boolean;
  privacy_notice_acknowledged: boolean;
};
