import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useProject } from "../context/ProjectContext";
import {
  cancelJob,
  getMixAudioUrl,
  getMixFiles,
  getJobStatus,
  getProjectById,
  getProjectStems,
  startGenerateSong,
  updateProjectLyrics,
  updateProjectTimeline,
} from "../services/api";
import {
  GenerateSongPayload,
  JobStatus,
  MixFileInfo,
  ProjectDetail,
  StemFileInfo,
  TimelineSection,
} from "../types/api";

// ── Colour map for section blocks ──────────────────────────────────────────
const SECTION_BG: Record<string, string> = {
  intro:      "bg-slate-600",
  pallavi:    "bg-teal-700",
  anupallavi: "bg-cyan-700",
  charanam:   "bg-indigo-700",
  chorus:     "bg-violet-700",
  bridge:     "bg-amber-700",
  outro:      "bg-slate-600",
  extension:  "bg-emerald-700",
  variation:  "bg-pink-700",
};
const SECTION_RING: Record<string, string> = {
  intro:      "ring-slate-400",
  pallavi:    "ring-teal-400",
  anupallavi: "ring-cyan-400",
  charanam:   "ring-indigo-400",
  chorus:     "ring-violet-400",
  bridge:     "ring-amber-400",
  outro:      "ring-slate-400",
  extension:  "ring-emerald-400",
  variation:  "ring-pink-400",
};

const SECTION_OPTIONS = [
  "intro", "pallavi", "anupallavi", "charanam",
  "chorus", "bridge", "outro", "extension", "variation",
];

function sectionBg(name: string)   { return SECTION_BG[name]   ?? "bg-slate-700"; }
function sectionRing(name: string) { return SECTION_RING[name] ?? "ring-slate-400"; }

function fmt(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

// ── Component ───────────────────────────────────────────────────────────────
export function StudioPage() {
  const navigate = useNavigate();
  const { projects, selectedProjectId, setSelectedProjectId, refreshProjects } = useProject();

  // project details
  const [project, setProject]                 = useState<ProjectDetail | null>(null);
  const [stems, setStems]                     = useState<StemFileInfo[]>([]);
  const [mixFiles, setMixFiles]               = useState<MixFileInfo[]>([]);

  // timeline
  const [timeline, setTimeline]               = useState<TimelineSection[]>([]);
  const [selectedSection, setSelectedSection] = useState<string | null>(null);
  const [addSectionName, setAddSectionName]   = useState("chorus");
  const [addMenuOpen, setAddMenuOpen]         = useState(false);

  // lyrics
  const [lyrics, setLyrics]       = useState("");
  const [lyricsSaved, setLyricsSaved] = useState(false);

  // generation
  const [quickPrompt, setQuickPrompt]   = useState("");
  const [genAction, setGenAction]       = useState<GenerateSongPayload["action"]>("generate");
  const [computeMode, setComputeMode]   = useState<"cpu" | "gpu">("cpu");
  const [jobId, setJobId]               = useState<string | null>(null);
  const [jobStatus, setJobStatus]       = useState<JobStatus | null>(null);
  const [generating, setGenerating]     = useState(false);

  // playback
  const [selectedMix, setSelectedMix]   = useState("");
  const [currentTime, setCurrentTime]   = useState(0);
  const [playing, setPlaying]           = useState(false);
  const audioRef                        = useRef<HTMLAudioElement | null>(null);

  // UI
  const [error, setError]     = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const totalDuration = timeline.length > 0
    ? Math.max(...timeline.map((s) => s.end), 1)
    : 30;

  // ── Bootstrap ──────────────────────────────────────────────────────────
  useEffect(() => {
    void refreshProjects();
  }, []);

  // ── Load project ───────────────────────────────────────────────────────
  const loadProject = useCallback(async (id: string) => {
    setLoading(true);
    setError("");
    setSelectedSection(null);
    try {
      const [proj, stemList, mixes] = await Promise.all([
        getProjectById(id),
        getProjectStems(id),
        getMixFiles(id),
      ]);
      setProject(proj);
      setTimeline(proj.timeline ?? []);
      setLyrics(proj.lyrics ?? "");
      setStems(stemList);
      setMixFiles(mixes);
      if (mixes.length > 0) setSelectedMix(mixes[mixes.length - 1].file_name);
      setQuickPrompt(proj.prompt ?? "");
    } catch {
      setError("Failed to load project");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedProjectId) loadProject(selectedProjectId);
  }, [selectedProjectId, loadProject]);

  // ── Job polling ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!jobId || !generating) return;
    const iv = setInterval(async () => {
      try {
        const s = await getJobStatus(jobId);
        setJobStatus(s);
        if (s.status === "completed" || s.status === "failed" || s.status === "cancelled") {
          setGenerating(false);
          clearInterval(iv);
          if (s.status === "completed" && selectedProjectId) loadProject(selectedProjectId);
          if (s.status === "failed") setError(s.error ?? "Generation failed");
        }
      } catch { /* keep polling */ }
    }, 1500);
    return () => clearInterval(iv);
  }, [jobId, generating, selectedProjectId, loadProject]);

  // ── Cleanup audio on unmount ───────────────────────────────────────────
  useEffect(() => {
    return () => {
      if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ""; }
    };
  }, []);

  // ── Playback helpers ───────────────────────────────────────────────────
  function ensureAudio(): HTMLAudioElement {
    if (!audioRef.current) {
      const el = new Audio();
      el.addEventListener("timeupdate", () => setCurrentTime(el.currentTime));
      el.addEventListener("ended",      () => { setPlaying(false); setCurrentTime(0); });
      audioRef.current = el;
    }
    return audioRef.current;
  }

  function togglePlay() {
    if (!selectedProjectId || !selectedMix) return;
    const el = ensureAudio();
    const url = getMixAudioUrl(selectedProjectId, selectedMix);
    if (!el.src || !el.src.endsWith(encodeURIComponent(selectedMix))) {
      el.src = url;
      el.load();
    }
    if (playing) {
      el.pause(); setPlaying(false);
    } else {
      el.play().catch(() => setError("Cannot play audio — check backend is running"));
      setPlaying(true);
    }
  }

  function stopPlayback() {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current.currentTime = 0; }
    setPlaying(false); setCurrentTime(0);
  }

  function seekTimeline(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct  = (e.clientX - rect.left) / rect.width;
    const sec  = Math.max(0, Math.min(pct * totalDuration, totalDuration));
    if (audioRef.current) audioRef.current.currentTime = sec;
    setCurrentTime(sec);
  }

  function switchMix(fileName: string) {
    stopPlayback();
    if (audioRef.current) { audioRef.current.src = ""; }
    setSelectedMix(fileName);
  }

  // ── Timeline helpers ───────────────────────────────────────────────────
  function sectionStyle(s: TimelineSection): React.CSSProperties {
    return {
      left:  `${(s.start / totalDuration) * 100}%`,
      width: `${Math.max(((s.end - s.start) / totalDuration) * 100, 1)}%`,
    };
  }

  async function persistTimeline(newTl: TimelineSection[]) {
    setTimeline(newTl);
    if (!selectedProjectId) return;
    try {
      await updateProjectTimeline(selectedProjectId, newTl);
    } catch {
      setError("Failed to save timeline");
    }
  }

  function addSection() {
    if (timeline.some((s) => s.name === addSectionName)) {
      setError(`Section "${addSectionName}" already exists`);
      setAddMenuOpen(false);
      return;
    }
    const lastEnd = timeline.length > 0 ? Math.max(...timeline.map((s) => s.end)) : 0;
    persistTimeline([...timeline, { name: addSectionName, start: lastEnd, end: lastEnd + 8 }]);
    setAddMenuOpen(false);
  }

  function removeSection(name: string) {
    persistTimeline(timeline.filter((s) => s.name !== name));
    if (selectedSection === name) setSelectedSection(null);
  }

  // ── Lyrics ─────────────────────────────────────────────────────────────
  async function saveLyrics() {
    if (!selectedProjectId) return;
    try {
      await updateProjectLyrics(selectedProjectId, lyrics);
      setLyricsSaved(true);
      setTimeout(() => setLyricsSaved(false), 2000);
    } catch {
      setError("Failed to save lyrics");
    }
  }

  // ── Generation ─────────────────────────────────────────────────────────
  async function handleGenerate(action: GenerateSongPayload["action"], targetSection?: string) {
    if (!selectedProjectId || !project) return;
    setError(""); setGenerating(true); setJobStatus(null);
    try {
      const payload: GenerateSongPayload = {
        project_id:    selectedProjectId,
        action,
        prompt:        quickPrompt || project.prompt || "Generate music",
        language:      (project.generation_settings?.language as string) ?? "English",
        genre:         project.selected_genre || "classical",
        raga:          project.selected_raga  || undefined,
        tala:          project.selected_tala  || undefined,
        duration_sec:  totalDuration,
        instrumentation: [],
        compute_mode:  computeMode,
        sections:      timeline,
        target_section: targetSection ?? selectedSection ?? undefined,
        extend_by_sec: 8,
        stem_mode:     false,
        stems:         [],
      };
      const resp = await startGenerateSong(payload);
      setJobId(resp.job_id);
      setMessage(`Job ${resp.job_id.slice(0, 8)}… queued`);
    } catch (e: unknown) {
      setGenerating(false);
      setError(e instanceof Error ? e.message : "Failed to start generation");
    }
  }

  async function handleCancel() {
    if (!jobId) return;
    try { await cancelJob(jobId); setGenerating(false); setMessage("Cancelled"); }
    catch { setError("Failed to cancel job"); }
  }

  // ── Ruler labels ───────────────────────────────────────────────────────
  const rulerTicks = Array.from({ length: 7 }, (_, i) =>
    Math.round((i / 6) * totalDuration)
  );

  // ── Render ─────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">

      {/* ── Header ─────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-white">AI Studio</h1>
        <div className="flex items-center gap-3">
          <select
            className="rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
            value={selectedProjectId}
            onChange={(e) => { setSelectedProjectId(e.target.value); setError(""); }}
          >
            <option value="">— select project —</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          {loading && <span className="text-xs text-studio-muted">loading…</span>}
        </div>
      </div>

      {error && (
        <div className="rounded bg-red-900/30 px-3 py-2 text-sm text-red-300">{error}</div>
      )}

      {!selectedProjectId && (
        <div className="card flex flex-col items-center justify-center py-20 text-center">
          <p className="text-2xl mb-2">🎵</p>
          <p className="text-lg font-medium text-white">Select a project to open in AI Studio</p>
          <p className="text-sm text-studio-muted mt-1">
            Create a project first from the{" "}
            <button className="text-studio-accent2 underline" onClick={() => navigate("/create")}>
              Create page
            </button>.
          </p>
        </div>
      )}

      {selectedProjectId && project && (
        <>
          {/* ── Song metadata bar ───────────────────────────────────────── */}
          <div className="card flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <MetaPill label="Project" value={project.name} />
            {project.selected_genre && <MetaPill label="Genre"  value={project.selected_genre} />}
            {project.selected_raga  && <MetaPill label="Raga"   value={project.selected_raga}  accent />}
            {project.selected_tala  && <MetaPill label="Tala"   value={project.selected_tala}  accent />}
            {project.analysis_result?.tempo_bpm && (
              <MetaPill label="BPM" value={String(Math.round(project.analysis_result.tempo_bpm))} />
            )}
            {project.analysis_result?.key_estimate && (
              <MetaPill label="Key" value={project.analysis_result.key_estimate} />
            )}
            <MetaPill label="Duration" value={fmt(totalDuration)} />
            <MetaPill label="Sections" value={String(timeline.length)} />
            <MetaPill label="Stems"    value={String(stems.length)} />
          </div>

          {/* ── Arrangement / Timeline ──────────────────────────────────── */}
          <div className="card space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">
                Arrangement
              </h2>
              {/* Add Section menu */}
              <div className="relative">
                <button
                  className="rounded border border-slate-600 bg-slate-800 px-3 py-1 text-xs text-white hover:bg-slate-700"
                  onClick={() => setAddMenuOpen((v) => !v)}
                >
                  + Section
                </button>
                {addMenuOpen && (
                  <div className="absolute right-0 top-full z-20 mt-1 w-44 rounded-lg border border-slate-700 bg-slate-900 p-3 shadow-2xl space-y-2">
                    <select
                      className="w-full rounded border border-slate-700 bg-slate-800 px-2 py-1.5 text-xs text-white"
                      value={addSectionName}
                      onChange={(e) => setAddSectionName(e.target.value)}
                    >
                      {SECTION_OPTIONS.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <button
                      className="w-full rounded bg-studio-accent2 px-3 py-1.5 text-xs font-semibold text-black hover:opacity-90"
                      onClick={addSection}
                    >
                      Add
                    </button>
                  </div>
                )}
              </div>
            </div>

            {timeline.length === 0 ? (
              <div className="flex h-16 items-center justify-center rounded bg-slate-800 text-sm text-studio-muted">
                No sections — generate a song or add sections manually.
              </div>
            ) : (
              <>
                {/* Ruler */}
                <div className="relative h-5 select-none text-xs text-studio-muted">
                  {rulerTicks.map((sec) => (
                    <span
                      key={sec}
                      className="absolute -translate-x-1/2"
                      style={{ left: `${(sec / totalDuration) * 100}%` }}
                    >
                      {fmt(sec)}
                    </span>
                  ))}
                </div>

                {/* Section blocks + playhead */}
                <div
                  className="relative h-14 cursor-pointer overflow-hidden rounded bg-slate-900"
                  onClick={seekTimeline}
                >
                  {timeline.map((section) => (
                    <div
                      key={section.name}
                      title={`${section.name}  ${fmt(section.start)} – ${fmt(section.end)}`}
                      className={[
                        "absolute inset-y-0.5 flex cursor-pointer items-center justify-center overflow-hidden rounded px-1",
                        "text-xs font-semibold text-white transition-all select-none",
                        sectionBg(section.name),
                        selectedSection === section.name
                          ? `ring-2 ${sectionRing(section.name)}`
                          : "opacity-80 hover:opacity-100",
                      ].join(" ")}
                      style={sectionStyle(section)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSection(section.name === selectedSection ? null : section.name);
                      }}
                    >
                      <span className="truncate">{section.name}</span>
                    </div>
                  ))}
                  {/* Playhead */}
                  <div
                    className="pointer-events-none absolute inset-y-0 z-10 w-px bg-white/70"
                    style={{ left: `${(currentTime / totalDuration) * 100}%` }}
                  />
                </div>
              </>
            )}

            {/* Section controls */}
            {selectedSection && (
              <div className="flex flex-wrap items-center gap-3 border-t border-slate-800 pt-3">
                {(() => {
                  const s = timeline.find((t) => t.name === selectedSection);
                  return s ? (
                    <span className="text-sm text-white">
                      <span className="text-studio-muted">Selected: </span>
                      <strong>{selectedSection}</strong>
                      <span className="ml-2 text-xs text-studio-muted">
                        {fmt(s.start)} – {fmt(s.end)}&nbsp;({fmt(s.end - s.start)})
                      </span>
                    </span>
                  ) : null;
                })()}
                <button
                  className="rounded bg-studio-accent2 px-3 py-1 text-xs font-semibold text-black hover:opacity-90 disabled:opacity-40"
                  disabled={generating}
                  onClick={() => handleGenerate("regenerate", selectedSection)}
                >
                  ↺ Regenerate Section
                </button>
                <button
                  className="rounded border border-red-800 px-3 py-1 text-xs text-red-400 hover:border-red-600 hover:text-red-300"
                  onClick={() => removeSection(selectedSection!)}
                >
                  ✕ Remove
                </button>
              </div>
            )}
          </div>

          {/* ── Stems panel ─────────────────────────────────────────────── */}
          <div className="card">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">
                Stems
              </h2>
              <button
                className="rounded border border-slate-600 bg-slate-800 px-3 py-1 text-xs text-white hover:bg-slate-700"
                onClick={() => navigate("/mixer")}
              >
                → Open in Mixer
              </button>
            </div>
            {stems.length === 0 ? (
              <p className="text-sm text-studio-muted">
                No stems yet. Generate with stem mode enabled, or separate stems on the Analyze page.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {stems.map((stem) => (
                  <div
                    key={stem.stem_id}
                    className="flex items-center gap-2 rounded-full border border-slate-700 bg-slate-800 px-3 py-1 text-xs"
                  >
                    <span className="h-2 w-2 flex-shrink-0 rounded-full bg-studio-accent2" />
                    <span className="text-white">
                      {stem.file_name.replace(/\.[^/.]+$/, "")}
                    </span>
                    <span className="text-studio-muted">
                      {(stem.size_bytes / 1024 / 1024).toFixed(1)} MB
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Transport ───────────────────────────────────────────────── */}
          <div className="card">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <button
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-studio-accent2 text-sm font-bold text-black hover:opacity-90 disabled:opacity-40"
                  title={playing ? "Pause" : "Play"}
                  disabled={!selectedMix}
                  onClick={togglePlay}
                >
                  {playing ? "⏸" : "▶"}
                </button>
                <button
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-600 bg-slate-800 text-sm text-white hover:bg-slate-700 disabled:opacity-40"
                  title="Stop"
                  disabled={!selectedMix}
                  onClick={stopPlayback}
                >
                  ■
                </button>
              </div>
              <span className="font-mono text-sm text-white">
                {fmt(currentTime)}
                <span className="text-studio-muted"> / {fmt(totalDuration)}</span>
              </span>

              {/* Scrubber */}
              {selectedMix && (
                <div className="flex flex-1 items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={totalDuration}
                    step={0.1}
                    value={currentTime}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setCurrentTime(v);
                      if (audioRef.current) audioRef.current.currentTime = v;
                    }}
                    className="h-1 flex-1 accent-teal-400"
                  />
                </div>
              )}

              {/* Mix selector */}
              {mixFiles.length > 0 ? (
                <select
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
                  value={selectedMix}
                  onChange={(e) => switchMix(e.target.value)}
                >
                  {mixFiles.map((f) => (
                    <option key={f.file_name} value={f.file_name}>{f.file_name}</option>
                  ))}
                </select>
              ) : (
                <span className="text-xs italic text-studio-muted">
                  No mix file — generate a song to create one
                </span>
              )}
            </div>
          </div>

          {/* ── Lyrics + Quick Generate ──────────────────────────────────── */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">

            {/* Lyrics */}
            <div className="card flex flex-col gap-3">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">
                Lyrics
              </h2>
              <textarea
                className="h-52 w-full flex-1 resize-none rounded border border-slate-700 bg-slate-900 p-3 font-mono text-xs text-white placeholder-slate-600 focus:border-slate-500 focus:outline-none"
                value={lyrics}
                onChange={(e) => { setLyrics(e.target.value); setLyricsSaved(false); }}
                placeholder={"[pallavi]\n...\n\n[charanam]\n..."}
              />
              <button
                className="self-start rounded border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs text-white hover:bg-slate-700"
                onClick={saveLyrics}
              >
                {lyricsSaved ? "✓ Saved" : "💾 Save Lyrics"}
              </button>
            </div>

            {/* Quick Generate */}
            <div className="card flex flex-col gap-3">
              <h2 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">
                Quick Generate
              </h2>
              <textarea
                className="h-24 w-full resize-none rounded border border-slate-700 bg-slate-900 p-3 text-sm text-white placeholder-slate-600 focus:border-slate-500 focus:outline-none"
                value={quickPrompt}
                onChange={(e) => setQuickPrompt(e.target.value)}
                placeholder="Describe what to generate…"
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-studio-muted">Action</label>
                  <select
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                    value={genAction}
                    onChange={(e) => setGenAction(e.target.value as GenerateSongPayload["action"])}
                  >
                    <option value="generate">Generate</option>
                    <option value="regenerate">Regenerate</option>
                    <option value="extend">Extend</option>
                    <option value="variation">Variation</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-studio-muted">Compute</label>
                  <select
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                    value={computeMode}
                    onChange={(e) => setComputeMode(e.target.value as "cpu" | "gpu")}
                  >
                    <option value="cpu">CPU</option>
                    <option value="gpu">GPU</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  className="flex-1 rounded bg-studio-accent px-4 py-2 text-sm font-semibold text-black hover:opacity-90 disabled:opacity-40"
                  disabled={generating || !quickPrompt.trim()}
                  onClick={() => handleGenerate(genAction)}
                >
                  {generating ? "Generating…" : "▶ Generate"}
                </button>
                {generating && (
                  <button
                    className="rounded border border-slate-600 bg-slate-800 px-3 py-2 text-sm text-white hover:bg-slate-700"
                    onClick={handleCancel}
                  >
                    ■
                  </button>
                )}
              </div>

              {/* Progress bar */}
              {jobStatus && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs text-studio-muted">
                    <span className="truncate">{jobStatus.message || jobStatus.status}</span>
                    <span>{Math.round((jobStatus.progress ?? 0) * 100)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={[
                        "h-full rounded-full transition-all duration-300",
                        jobStatus.status === "failed"    ? "bg-red-500"   :
                        jobStatus.status === "completed" ? "bg-green-500" : "bg-studio-accent2",
                      ].join(" ")}
                      style={{ width: `${Math.round((jobStatus.progress ?? 0) * 100)}%` }}
                    />
                  </div>
                  {jobStatus.status === "completed" && (
                    <p className="text-xs text-green-400">✓ Complete — project refreshed</p>
                  )}
                  {jobStatus.status === "failed" && (
                    <p className="text-xs text-red-400">✗ {jobStatus.error}</p>
                  )}
                </div>
              )}

              {message && !generating && !jobStatus && (
                <p className="text-xs text-studio-muted">{message}</p>
              )}
            </div>
          </div>

          {/* ── Recent Job History ───────────────────────────────────────── */}
          {project.job_history && project.job_history.length > 0 && (
            <div className="card">
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-studio-muted">
                Recent Jobs
              </h2>
              <div className="space-y-1">
                {[...project.job_history].reverse().slice(0, 6).map((entry) => (
                  <div
                    key={`${entry.job_id}-${entry.updated_at}`}
                    className="flex items-center gap-3 rounded border border-slate-800 bg-slate-900/60 px-3 py-1.5 text-xs"
                  >
                    <span
                      className={[
                        "h-2 w-2 flex-shrink-0 rounded-full",
                        entry.status === "completed" ? "bg-green-500"  :
                        entry.status === "failed"    ? "bg-red-500"    :
                        entry.status === "running"   ? "bg-yellow-400 animate-pulse" :
                        "bg-slate-500",
                      ].join(" ")}
                    />
                    <span className="font-mono text-studio-muted">{entry.job_id.slice(0, 8)}</span>
                    <span className="text-white">{entry.type}</span>
                    <span
                      className={[
                        "capitalize",
                        entry.status === "completed" ? "text-green-400" :
                        entry.status === "failed"    ? "text-red-400"   : "text-studio-muted",
                      ].join(" ")}
                    >
                      {entry.status}
                    </span>
                    {entry.message && (
                      <span className="ml-1 truncate text-studio-muted">{entry.message}</span>
                    )}
                    <span className="ml-auto text-studio-muted">
                      {new Date(entry.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Small helper component ───────────────────────────────────────────────────
function MetaPill({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className="text-xs text-studio-muted">{label}</span>
      <span className={`text-sm font-medium ${accent ? "text-studio-accent2" : "text-white"}`}>
        {value}
      </span>
    </div>
  );
}
