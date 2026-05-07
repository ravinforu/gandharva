import { useEffect, useRef, useState } from "react";
import { ProjectPicker } from "../components/ProjectPicker";
import { useProject } from "../context/ProjectContext";
import { cancelJob, getJobStatus, getMixAudioUrl, getMixFiles, getModelsRegistry, ingestUrl, startGenerateSong } from "../services/api";
import { JobStatus, MixFileInfo, ModelItem } from "../types/api";

export function CreatePage() {
  const { selectedProjectId } = useProject();
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<JobStatus | null>(null);
  const [error, setError] = useState("");
  const [generationModels, setGenerationModels] = useState<ModelItem[]>([]);
  const [url, setUrl] = useState("");
  const [urlMessage, setUrlMessage] = useState("");
  const [lastAction, setLastAction] = useState("generate");
  // Preview state
  const [mixFiles, setMixFiles] = useState<MixFileInfo[]>([]);
  const [selectedMix, setSelectedMix] = useState("");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [form, setForm] = useState({
    project_id: "",
    title: "",
    prompt: "Create a soulful Tamil melody based on Raga Charukesi with Adi Talam.",
    language: "Tamil",
    genre: "Cinematic",
    raga: "Charukesi",
    tala: "Adi Tala",
    tempo_bpm: 80,
    mood: "Devotional",
    duration_sec: 45,
    vocal_style: "Soft female vocal",
    instrumentation: "mridangam, flute, strings, ambient pads",
    lyrics: "",
    seed: 12345,
    model_id: "",
    compute_mode: "cpu" as "cpu" | "gpu",
    target_section: "",
    extend_by_sec: 8,
    conditioning_audio_path: "",
    stem_mode: true,
    stems: "lead_vocal, backing_vocals, drums_percussion, bass, mridangam, flute, strings, pads",
  });

  async function submitGeneration(action: "generate" | "regenerate" | "extend" | "variation") {
    try {
      const res = await startGenerateSong({
        project_id: selectedProjectId,
        action,
        title: form.title || undefined,
        prompt: form.prompt,
        language: form.language,
        genre: form.genre,
        raga: form.raga || undefined,
        tala: form.tala || undefined,
        tempo_bpm: form.tempo_bpm,
        mood: form.mood || undefined,
        duration_sec: form.duration_sec,
        vocal_style: form.vocal_style || undefined,
        instrumentation: form.instrumentation.split(",").map((x) => x.trim()).filter(Boolean),
        lyrics: form.lyrics || undefined,
        seed: form.seed,
        model_id: form.model_id || undefined,
        compute_mode: form.compute_mode,
        sections: [],
        target_section: form.target_section || undefined,
        extend_by_sec: form.extend_by_sec,
        conditioning_audio_path: action === "extend" && form.conditioning_audio_path ? form.conditioning_audio_path : undefined,
        stem_mode: form.stem_mode,
        stems: form.stems.split(",").map((x) => x.trim()).filter(Boolean),
      });
      setJobId(res.job_id);
      setLastAction(action);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    void getModelsRegistry()
      .then((reg) => {
        const models = reg.installed.filter((m) => m.type === "generation");
        setGenerationModels(models);
        if (!form.model_id && reg.selected.generation) {
          setForm((prev) => ({ ...prev, model_id: reg.selected.generation }));
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!jobId) return;
    const timer = window.setInterval(async () => {
      try {
        const state = await getJobStatus(jobId);
        setJob(state);
        if (["completed", "failed", "cancelled"].includes(state.status)) {
          setJobId(null);
          // Fetch mix files to enable preview
          if (state.status === "completed" && selectedProjectId) {
            getMixFiles(selectedProjectId)
              .then((files) => {
                setMixFiles(files);
                if (files.length > 0) setSelectedMix(files[files.length - 1].file_name);
              })
              .catch(() => undefined);
          }
        }
      } catch (e) {
        setError((e as Error).message);
        setJobId(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [jobId, selectedProjectId]);

  return (
    <section className="space-y-4">
      <div className="card space-y-3">
        <h2 className="text-xl font-semibold">Prompt to Song</h2>
        <p className="text-sm text-studio-muted">
          Local generation orchestration is active with job tracking and structured project artifacts. Full neural song synthesis adapters are pending.
        </p>

        <div className="mb-3">
          <label className="mb-1 block text-xs text-studio-muted">Project</label>
          <ProjectPicker />
          {!selectedProjectId && <p className="mt-1 text-xs text-amber-400">Select a project on the Dashboard first.</p>}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="text-sm">Title<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" /></label>
          <label className="text-sm md:col-span-2">Prompt<textarea value={form.prompt} onChange={(e) => setForm({ ...form, prompt: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" rows={3} /></label>
          <label className="text-sm">Language<input value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" /></label>
          <label className="text-sm">Genre<input value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" /></label>
          <label className="text-sm">Raga<input value={form.raga} onChange={(e) => setForm({ ...form, raga: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" /></label>
          <label className="text-sm">Tala<input value={form.tala} onChange={(e) => setForm({ ...form, tala: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" /></label>
          <label className="text-sm">Tempo (BPM)<input type="number" value={form.tempo_bpm} onChange={(e) => setForm({ ...form, tempo_bpm: Number(e.target.value) })} className="mt-1 w-full rounded bg-slate-900 p-2" /></label>
          <label className="text-sm">Duration (sec)<input type="number" value={form.duration_sec} onChange={(e) => setForm({ ...form, duration_sec: Number(e.target.value) })} className="mt-1 w-full rounded bg-slate-900 p-2" /></label>
          <label className="text-sm">Vocal Style<input value={form.vocal_style} onChange={(e) => setForm({ ...form, vocal_style: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" /></label>
          <label className="text-sm">Instrumentation<input value={form.instrumentation} onChange={(e) => setForm({ ...form, instrumentation: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" /></label>
          <label className="text-sm">Seed<input type="number" value={form.seed} onChange={(e) => setForm({ ...form, seed: Number(e.target.value) })} className="mt-1 w-full rounded bg-slate-900 p-2" /></label>
          <label className="text-sm">Model
            <select value={form.model_id} onChange={(e) => setForm({ ...form, model_id: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2">
              <option value="">Auto (selected default)</option>
              {generationModels.map((m) => (
                <option key={m.id} value={m.id}>{m.name} ({m.id})</option>
              ))}
            </select>
          </label>
          <label className="text-sm">Compute Mode
            <select value={form.compute_mode} onChange={(e) => setForm({ ...form, compute_mode: e.target.value as "cpu" | "gpu" })} className="mt-1 w-full rounded bg-slate-900 p-2">
              <option value="cpu">CPU</option>
              <option value="gpu">GPU</option>
            </select>
          </label>
          <label className="text-sm">Target Section
            <input value={form.target_section} onChange={(e) => setForm({ ...form, target_section: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" placeholder="intro / pallavi / charanam" />
          </label>
          <label className="text-sm">Extend By (sec)
            <input type="number" value={form.extend_by_sec} onChange={(e) => setForm({ ...form, extend_by_sec: Number(e.target.value) })} className="mt-1 w-full rounded bg-slate-900 p-2" />
          </label>
          <label className="text-sm">Conditioning Audio Path (for Extend)
            <input value={form.conditioning_audio_path} onChange={(e) => setForm({ ...form, conditioning_audio_path: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" placeholder="/path/to/source_audio.wav" />
          </label>
          <label className="text-sm md:col-span-2">
            <input type="checkbox" checked={form.stem_mode} onChange={(e) => setForm({ ...form, stem_mode: e.target.checked })} /> Stem-wise generation mode
          </label>
          <label className="text-sm md:col-span-2">Stem List (comma separated)
            <input value={form.stems} onChange={(e) => setForm({ ...form, stems: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" placeholder="lead_vocal, drums_percussion, bass" />
          </label>
          <label className="text-sm md:col-span-2">Lyrics<textarea value={form.lyrics} onChange={(e) => setForm({ ...form, lyrics: e.target.value })} className="mt-1 w-full rounded bg-slate-900 p-2" rows={3} /></label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            className="rounded bg-studio-accent px-4 py-2 font-medium text-black"
            onClick={async () => submitGeneration("generate")}
          >
            Generate
          </button>
          <button className="rounded border border-slate-600 px-4 py-2" onClick={async () => submitGeneration("regenerate")}>
            Regenerate Section
          </button>
          <button className="rounded border border-slate-600 px-4 py-2" onClick={async () => submitGeneration("extend")}>
            Extend
          </button>
          <button className="rounded border border-slate-600 px-4 py-2" onClick={async () => submitGeneration("variation")}>
            Variation
          </button>
          <button className="rounded border border-slate-600 px-4 py-2" disabled={!jobId} onClick={async () => jobId && cancelJob(jobId)}>
            Cancel
          </button>
        </div>

        {job && (
          <div className="rounded border border-slate-700 p-3 text-sm">
            <div className="flex items-center gap-3">
              <span
                className={`h-2.5 w-2.5 flex-shrink-0 rounded-full ${
                  job.status === "completed" ? "bg-green-500" :
                  job.status === "failed"    ? "bg-red-500"   :
                  job.status === "running"   ? "bg-yellow-400 animate-pulse" : "bg-slate-500"
                }`}
              />
              <span className="font-medium capitalize">{job.status}</span>
              <span className="text-studio-muted">— {lastAction}</span>
            </div>
            <p className="mt-1 text-xs text-studio-muted">{job.message}</p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full transition-all ${
                  job.status === "completed" ? "bg-green-500" :
                  job.status === "failed"    ? "bg-red-500"   : "bg-studio-accent2"
                }`}
                style={{ width: `${Math.round(job.progress * 100)}%` }}
              />
            </div>
            <div className="mt-1 text-xs text-studio-muted">Progress: {Math.round(job.progress * 100)}%</div>
            {job.result?.mix_path && (
              <p className="mt-2 text-xs text-studio-accent2">Mix: {job.result.mix_path}</p>
            )}
            {Array.isArray(job.result?.stems_generated) && (
              <p className="mt-1 text-xs text-studio-muted">
                Stems generated: {job.result?.stems_generated?.length ?? 0}
              </p>
            )}
          </div>
        )}

        {/* ── Audio Preview ─────────────────────────────────────────────── */}
        {mixFiles.length > 0 && selectedProjectId && (
          <div className="rounded border border-slate-700 bg-slate-900/60 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-white">Generated Mix Preview</p>
              {mixFiles.length > 1 && (
                <select
                  className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
                  value={selectedMix}
                  onChange={(e) => {
                    setSelectedMix(e.target.value);
                    if (audioRef.current) { audioRef.current.pause(); audioRef.current.src = ""; }
                  }}
                >
                  {mixFiles.map((f) => (
                    <option key={f.file_name} value={f.file_name}>{f.file_name}</option>
                  ))}
                </select>
              )}
            </div>
            {selectedMix && (
              <audio
                ref={audioRef}
                controls
                className="w-full"
                src={getMixAudioUrl(selectedProjectId, selectedMix)}
              />
            )}
            <p className="text-xs text-studio-muted">
              {mixFiles.length} file{mixFiles.length > 1 ? "s" : ""} in mix folder
            </p>
          </div>
        )}
      </div>

      <div className="card space-y-2">
        <h3 className="text-lg font-semibold">Compliant URL Ingestion</h3>
        <p className="text-sm text-studio-muted">Metadata-only URL intake. No hidden downloading or scraping.</p>
        <div className="flex gap-2">
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." className="w-full rounded bg-slate-900 p-2" />
          <button
            className="rounded border border-slate-600 px-4 py-2"
            onClick={async () => {
              try {
                const res = await ingestUrl(url, selectedProjectId || undefined);
                setUrlMessage(`${res.supported ? "Supported" : "Unverified"} host: ${res.host}. ${res.policy.note}`);
                setError("");
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Inspect URL
          </button>
        </div>
        {urlMessage && <div className="text-xs text-studio-muted">{urlMessage}</div>}
      </div>

      {error && <div className="card text-sm text-red-400">{error}</div>}
    </section>
  );
}
