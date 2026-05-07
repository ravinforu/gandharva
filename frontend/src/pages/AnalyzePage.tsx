import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TimelineWaveform } from "../components/TimelineWaveform";
import { ProjectPicker } from "../components/ProjectPicker";
import { useProject } from "../context/ProjectContext";
import { cancelJob, checkUrlPolicy, getJobStatus, startAnalyzeJob, startAnalyzeUrlJob, startStemsJob } from "../services/api";
import { AnalysisResult, ChordEvent, PitchContourPoint, UrlPolicyResult } from "../types/api";

export function AnalyzePage() {
  const { selectedProjectId } = useProject();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [filePath, setFilePath] = useState("");
  const [audioSrc, setAudioSrc] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [stemsPath, setStemsPath] = useState("");
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobType, setJobType] = useState<"analysis" | "stems" | null>(null);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState("");
  const [durationSec, setDurationSec] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [demucsModel, setDemucsModel] = useState("htdemucs");

  // URL analysis tab state
  const [inputMode, setInputMode] = useState<"file" | "url">("file");
  const [urlInput, setUrlInput] = useState("");
  const [urlPolicy, setUrlPolicy] = useState<UrlPolicyResult | null>(null);
  const [urlPolicyChecking, setUrlPolicyChecking] = useState(false);

  useEffect(() => {
    if (!jobId) return;
    const timer = window.setInterval(async () => {
      try {
        const status = await getJobStatus(jobId);
        setProgress(status.progress);
        setStatusText(`${status.status}: ${status.message}`);
        if (status.status === "completed") {
          if (jobType === "analysis" && status.result) {
            setResult(status.result as AnalysisResult);
          }
          if (jobType === "stems" && status.result?.stems_path) {
            setStemsPath(status.result.stems_path);
          }
          setJobId(null);
          setJobType(null);
        }
        if (status.status === "failed" || status.status === "cancelled") {
          setError(status.error ?? status.message);
          setJobId(null);
          setJobType(null);
        }
      } catch (err) {
        setError((err as Error).message);
        setJobId(null);
        setJobType(null);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [jobId, jobType]);

  const audioFileUrl = useMemo(() => {
    if (!audioSrc) return "";
    if (audioSrc.startsWith("file://")) return audioSrc;
    if (audioSrc.startsWith("/")) return `file://${audioSrc}`;
    return audioSrc;
  }, [audioSrc]);

  return (
    <section className="space-y-4">
      <div className="card space-y-3">
        <h2 className="text-xl font-semibold">Analyze Song</h2>
        <div>
          <label className="mb-1 block text-xs text-studio-muted">Project</label>
          <ProjectPicker />
          {!selectedProjectId && <p className="mt-1 text-xs text-amber-400">Select a project on the Dashboard first.</p>}
        </div>

        {/* Mode tabs */}
        <div className="flex gap-1 rounded bg-slate-900 p-1 w-fit">
          <button
            className={`rounded px-4 py-1.5 text-sm font-medium transition-colors ${inputMode === "file" ? "bg-studio-accent text-black" : "text-studio-muted hover:text-white"}`}
            onClick={() => setInputMode("file")}
          >
            File
          </button>
          <button
            className={`rounded px-4 py-1.5 text-sm font-medium transition-colors ${inputMode === "url" ? "bg-studio-accent text-black" : "text-studio-muted hover:text-white"}`}
            onClick={() => setInputMode("url")}
          >
            URL
          </button>
        </div>

        {inputMode === "file" ? (
          <>
            <input
              value={filePath}
              onChange={(e) => setFilePath(e.target.value)}
              className="w-full rounded bg-slate-900 p-2"
              placeholder="Absolute audio file path"
            />
            <input
              type="file"
              accept="audio/*"
              className="w-full text-sm"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const nativePath: string | undefined = (file as any).path;
                if (nativePath) {
                  setFilePath(nativePath);
                  setAudioSrc(nativePath);
                } else {
                  const url = URL.createObjectURL(file);
                  setAudioSrc(url);
                }
              }}
            />
          </>
        ) : (
          <div className="space-y-2">
            <div className="flex gap-2">
              <input
                value={urlInput}
                onChange={(e) => { setUrlInput(e.target.value); setUrlPolicy(null); }}
                className="flex-1 rounded bg-slate-900 p-2 text-sm"
                placeholder="https://example.com/song.mp3"
              />
              <button
                className="rounded border border-slate-600 px-3 py-2 text-sm"
                disabled={urlPolicyChecking || !urlInput.trim()}
                onClick={async () => {
                  if (!urlInput.trim()) return;
                  setUrlPolicyChecking(true);
                  setUrlPolicy(null);
                  try {
                    const policy = await checkUrlPolicy(urlInput.trim());
                    setUrlPolicy(policy);
                  } catch (err) {
                    setError((err as Error).message);
                  } finally {
                    setUrlPolicyChecking(false);
                  }
                }}
              >
                {urlPolicyChecking ? "Checking…" : "Check URL"}
              </button>
            </div>
            {urlPolicy && (
              <div className={`rounded border p-3 text-sm ${urlPolicy.policy.download_allowed ? "border-green-700 bg-green-950/40 text-green-300" : "border-yellow-700 bg-yellow-950/40 text-yellow-300"}`}>
                <div className="font-medium mb-1">
                  {urlPolicy.policy.download_allowed ? "✓ Direct audio URL — ready to analyse" : "⚠ Analysis not available for this URL"}
                </div>
                <div className="text-xs opacity-80">{urlPolicy.policy.note}</div>
                {urlPolicy.next_steps.length > 0 && (
                  <ul className="mt-2 list-disc pl-4 text-xs opacity-70">
                    {urlPolicy.next_steps.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {audioFileUrl && inputMode === "file" && (
          <audio
            ref={audioRef}
            controls
            className="w-full"
            onTimeUpdate={(e) => setCurrentTimeSec((e.currentTarget as HTMLAudioElement).currentTime)}
            onLoadedMetadata={(e) => setDurationSec((e.currentTarget as HTMLAudioElement).duration || 0)}
          >
            <source src={audioFileUrl} />
          </audio>
        )}
        {result && durationSec > 0 && (
          <div className="space-y-2 rounded border border-slate-700 p-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="text-sm">
                Zoom
                <input
                  className="ml-2 align-middle"
                  type="range"
                  min={1}
                  max={12}
                  step={1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                />
              </label>
              <button className="rounded border border-slate-600 px-3 py-1 text-xs" onClick={() => setSelection(null)}>
                Clear Selection
              </button>
              <div className="text-xs text-studio-muted">
                Cursor: {currentTimeSec.toFixed(2)}s / {durationSec.toFixed(2)}s
              </div>
            </div>
            <TimelineWaveform
              points={result.waveform_points}
              durationSec={durationSec}
              currentTimeSec={currentTimeSec}
              zoom={zoom}
              selection={selection}
              onSelectionChange={setSelection}
              onSeek={(timeSec) => {
                setCurrentTimeSec(timeSec);
                const audio = audioRef.current;
                if (audio) {
                  audio.currentTime = timeSec;
                }
              }}
            />
            <div className="text-xs text-studio-muted">
              Selection: {selection ? `${selection.start.toFixed(2)}s - ${selection.end.toFixed(2)}s` : "None"}
            </div>
          </div>
        )}
        <div className="flex gap-2 flex-wrap">
          {inputMode === "file" ? (
            <>
              <button
                className="rounded bg-studio-accent px-4 py-2 font-medium text-black"
                onClick={async () => {
                  try {
                    const job = await startAnalyzeJob(filePath, selectedProjectId);
                    setJobId(job.job_id);
                    setJobType("analysis");
                    setProgress(0);
                    setStatusText("queued");
                    setError(null);
                  } catch (err) {
                    setError((err as Error).message);
                  }
                }}
              >
                Run Analysis
              </button>
              <div className="flex items-center gap-2">
                <select
                  value={demucsModel}
                  onChange={(e) => setDemucsModel(e.target.value)}
                  className="rounded bg-slate-900 px-2 py-2 text-sm border border-slate-700"
                >
                  <option value="htdemucs">htdemucs (default)</option>
                  <option value="htdemucs_ft">htdemucs_ft (fine-tuned)</option>
                  <option value="htdemucs_6s">htdemucs_6s (6 stems)</option>
                  <option value="mdx_extra">mdx_extra</option>
                  <option value="mdx_extra_q">mdx_extra_q (quantized)</option>
                </select>
                <button
                  className="rounded border border-slate-600 px-4 py-2"
                  onClick={async () => {
                    try {
                      const job = await startStemsJob(filePath, selectedProjectId, demucsModel);
                      setJobId(job.job_id);
                      setJobType("stems");
                      setProgress(0);
                      setStatusText("queued");
                      setError(null);
                    } catch (err) {
                      setError((err as Error).message);
                    }
                  }}
                >
                  Separate Stems
                </button>
              </div>
            </>
          ) : (
            <button
              className="rounded bg-studio-accent px-4 py-2 font-medium text-black disabled:opacity-40"
              disabled={!urlInput.trim() || !urlPolicy?.policy.download_allowed || !!jobId}
              onClick={async () => {
                if (!urlInput.trim() || !selectedProjectId) {
                  setError("Select a project and provide a valid direct audio URL.");
                  return;
                }
                try {
                  const job = await startAnalyzeUrlJob(urlInput.trim(), selectedProjectId);
                  setJobId(job.job_id);
                  setJobType("analysis");
                  setProgress(0);
                  setStatusText("queued");
                  setError(null);
                  setResult(null);
                } catch (err) {
                  setError((err as Error).message);
                }
              }}
            >
              Analyse URL
            </button>
          )}
          <button
            disabled={!jobId}
            className="rounded border border-red-500 px-4 py-2 text-red-300 disabled:opacity-40"
            onClick={async () => {
              if (!jobId) return;
              await cancelJob(jobId);
            }}
          >
            Cancel Job
          </button>
        </div>
        {(jobId || statusText) && (
          <div className="rounded border border-slate-700 p-3 text-sm">
            <div>Status: {statusText || "idle"}</div>
            <div className="mt-2 h-2 w-full rounded bg-slate-800">
              <div className="h-2 rounded bg-studio-accent2" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <div className="mt-1 text-xs text-studio-muted">Progress: {Math.round(progress * 100)}%</div>
          </div>
        )}
        {error && <p className="text-red-400">{error}</p>}
      </div>

      {result && (
        <div className="space-y-4">
          {/* ── Key metrics bar ─────────────────────────────────────────── */}
          <div className="card grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
            <Metric label="Tempo" value={`${result.tempo_bpm.toFixed(1)} BPM`} />
            <Metric label="Key" value={result.key_estimate} accent />
            <Metric label="Pitch Mean" value={`${result.pitch_hz_mean.toFixed(1)} Hz`} />
            <Metric label="Pitch σ" value={`${result.pitch_hz_std.toFixed(1)} Hz`} />
            {result.mood && <Metric label="Tempo Feel" value={result.mood.tempo_feel} />}
            {result.swara_distribution && (
              <Metric label="Tonic" value={result.swara_distribution.tonic} accent />
            )}
          </div>

          {/* ── Raga & Tala candidates ───────────────────────────────────── */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="card space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">Raga Candidates</h3>
              {result.raga_candidates.map((r) => (
                <CandidateBar key={r.name} name={r.name} confidence={r.confidence} color="teal" />
              ))}
            </div>
            <div className="card space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">Tala Candidates</h3>
              {result.tala_candidates.map((t) => (
                <CandidateBar key={t.name} name={t.name} confidence={t.confidence} color="amber" />
              ))}
            </div>
          </div>

          {/* ── Top Raga detail ──────────────────────────────────────────── */}
          {result.raga_detail && Object.keys(result.raga_detail).length > 0 && (
            <div className="card space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">
                Raga Detail — {result.raga_candidates[0]?.name}
              </h3>
              <div className="grid grid-cols-1 gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
                {Boolean(result.raga_detail.system) && (
                  <DetailRow label="System" value={String(result.raga_detail.system)} />
                )}
                {Boolean(result.raga_detail.arohanam) && (
                  <DetailRow label="Arohanam" value={String(result.raga_detail.arohanam)} mono />
                )}
                {Boolean(result.raga_detail.avarohanam) && (
                  <DetailRow label="Avarohanam" value={String(result.raga_detail.avarohanam)} mono />
                )}
                {Boolean(result.raga_detail.western_equivalent) && (
                  <DetailRow label="Western Equiv." value={String(result.raga_detail.western_equivalent)} />
                )}
                {Boolean(result.raga_detail.time_of_day) && (
                  <DetailRow label="Time of Day" value={String(result.raga_detail.time_of_day)} />
                )}
                {Array.isArray(result.raga_detail.mood) && (
                  <DetailRow label="Characteristic Mood" value={(result.raga_detail.mood as string[]).join(", ")} />
                )}
              </div>
            </div>
          )}

          {/* ── Mood / Rasa ──────────────────────────────────────────────── */}
          {result.mood && (
            <div className="card space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">Mood &amp; Rasa</h3>
              <div className="flex flex-wrap gap-2">
                {result.mood.moods.map((m) => (
                  <span key={m} className="rounded-full border border-slate-600 bg-slate-800 px-3 py-1 text-xs text-white capitalize">
                    {m}
                  </span>
                ))}
              </div>
              {result.mood.rasa && (
                <p className="text-sm">
                  <span className="text-studio-muted">Rasa: </span>
                  <span className="font-medium text-studio-accent2">{result.mood.rasa}</span>
                </p>
              )}
            </div>
          )}

          {/* ── Swara Distribution ───────────────────────────────────────── */}
          {result.swara_distribution && result.swara_distribution.swaras.length > 0 && (
            <div className="card space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">
                  Swara Distribution
                </h3>
                <span className="text-xs text-studio-muted">
                  Active: {result.swara_distribution.active_swaras.join(" · ")}
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1 sm:grid-cols-12">
                {result.swara_distribution.swaras.map((s) => {
                  const active = result.swara_distribution!.active_swaras.includes(s.swara);
                  return (
                    <div key={s.swara} className="flex flex-col items-center gap-0.5">
                      <div
                        className={`w-full rounded-sm transition-all ${active ? "bg-studio-accent2" : "bg-slate-700"}`}
                        style={{ height: `${Math.max(4, s.energy_pct * 1.8)}px` }}
                        title={`${s.swara} (${s.note}) — ${s.energy_pct.toFixed(1)}%`}
                      />
                      <span className={`text-[10px] truncate ${active ? "text-studio-accent2" : "text-slate-600"}`}>
                        {s.swara.split("/")[0]}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── Pitch Contour ────────────────────────────────────────────── */}
          {result.pitch_contour && result.pitch_contour.length > 0 && (
            <div className="card">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-widest text-studio-muted">Pitch Contour (F0)</h3>
              <PitchContourCanvas contour={result.pitch_contour} />
            </div>
          )}

          {/* ── Chord Progression ────────────────────────────────────────── */}
          {result.chord_progression && result.chord_progression.length > 0 && (
            <div className="card space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">Chord Progression</h3>
              <div className="flex flex-wrap gap-2">
                {result.chord_progression.map((chord, i) => (
                  <span
                    key={`${chord}-${i}`}
                    className="rounded border border-slate-600 bg-slate-800 px-3 py-1.5 font-mono text-sm text-white"
                  >
                    {chord}
                  </span>
                ))}
              </div>
              {result.chord_events && result.chord_events.length > 0 && (
                <ChordTimeline events={result.chord_events} totalSec={durationSec || (result.chord_events[result.chord_events.length - 1]?.end_sec ?? 30)} />
              )}
            </div>
          )}

          {/* ── Instruments & Vocals ─────────────────────────────────────── */}
          {result.instrument_detection && (
            <div className="card space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">
                Instruments &amp; Vocals
              </h3>
              <div className="flex flex-wrap gap-2">
                {result.instrument_detection.instrument_hints.length > 0
                  ? result.instrument_detection.instrument_hints.map((hint) => (
                      <span
                        key={hint}
                        className="rounded-full border border-studio-accent2/40 bg-studio-accent2/10 px-3 py-1 text-xs text-studio-accent2"
                      >
                        {hint}
                      </span>
                    ))
                  : <span className="text-xs text-studio-muted">No prominent instruments detected</span>
                }
              </div>
              <div className="flex items-center gap-4 text-sm">
                <span className="text-studio-muted">Vocal presence:</span>
                <span className={result.instrument_detection.vocal_present ? "font-semibold text-studio-accent2" : "text-studio-muted"}>
                  {result.instrument_detection.vocal_present ? "Detected" : "Not detected"}
                </span>
                <span className="text-xs text-studio-muted">
                  confidence {Math.round(result.instrument_detection.vocal_confidence * 100)}%
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {stemsPath && <div className="card text-sm text-studio-accent2">Stem export path: {stemsPath}</div>}
    </section>
  );
}

// ── Helper sub-components ────────────────────────────────────────────────────

function Metric({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-studio-muted">{label}</p>
      <p className={`text-sm font-semibold ${accent ? "text-studio-accent2" : "text-white"}`}>{value}</p>
    </div>
  );
}

function CandidateBar({ name, confidence, color }: { name: string; confidence: number; color: "teal" | "amber" }) {
  const pct = Math.round(confidence * 100);
  const barColor = color === "teal" ? "bg-teal-500" : "bg-amber-500";
  return (
    <div className="space-y-0.5">
      <div className="flex justify-between text-xs">
        <span className="text-white">{name}</span>
        <span className="text-studio-muted">{pct}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function DetailRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-studio-muted">{label}</span>
      <span className={`text-sm text-white ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}

function PitchContourCanvas({ contour }: { contour: PitchContourPoint[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const validPts = contour.filter((p) => p.hz != null && p.hz > 0);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || validPts.length === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.offsetWidth;
    const H = canvas.offsetHeight;
    canvas.width  = W * dpr;
    canvas.height = H * dpr;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const minHz  = Math.min(...validPts.map((p) => p.hz!));
    const maxHz  = Math.max(...validPts.map((p) => p.hz!));
    const minT   = contour[0].time_sec;
    const maxT   = contour[contour.length - 1].time_sec;
    const rangeHz = maxHz - minHz || 1;
    const rangeT  = maxT - minT   || 1;

    ctx.strokeStyle = "#19c6a3";
    ctx.lineWidth   = 1.5;
    ctx.beginPath();
    let first = true;
    for (const p of contour) {
      if (!p.hz || p.hz <= 0) { first = true; continue; }
      const x = ((p.time_sec - minT) / rangeT) * W;
      const y = H - ((p.hz - minHz) / rangeHz) * H * 0.85 - H * 0.05;
      if (first) { ctx.moveTo(x, y); first = false; }
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Axis labels
    ctx.fillStyle = "#8fa3b8";
    ctx.font = "10px monospace";
    ctx.fillText(`${Math.round(minHz)} Hz`, 4, H - 4);
    ctx.fillText(`${Math.round(maxHz)} Hz`, 4, 12);
  }, [contour, validPts]);

  useEffect(() => {
    draw();
  }, [draw]);

  if (validPts.length === 0) {
    return <p className="text-sm text-studio-muted">No pitched content detected.</p>;
  }

  return (
    <canvas
      ref={canvasRef}
      className="h-28 w-full rounded bg-slate-900"
      style={{ display: "block" }}
    />
  );
}

function ChordTimeline({ events, totalSec }: { events: ChordEvent[]; totalSec: number }) {
  const PALETTE = [
    "bg-violet-700", "bg-teal-700", "bg-amber-700", "bg-indigo-700",
    "bg-pink-700", "bg-cyan-700", "bg-emerald-700", "bg-orange-700",
  ];
  const unique = [...new Set(events.map((e) => e.chord))];
  const colorMap = Object.fromEntries(unique.map((c, i) => [c, PALETTE[i % PALETTE.length]]));

  return (
    <div className="relative h-10 overflow-hidden rounded bg-slate-900">
      {events.slice(0, 64).map((ev, i) => (
        <div
          key={i}
          className={`absolute inset-y-0.5 flex items-center justify-center overflow-hidden rounded text-[10px] font-semibold text-white ${colorMap[ev.chord]}`}
          style={{
            left:  `${(ev.start_sec / totalSec) * 100}%`,
            width: `${Math.max(((ev.end_sec - ev.start_sec) / totalSec) * 100, 0.5)}%`,
          }}
          title={`${ev.chord}  ${ev.start_sec.toFixed(1)}s – ${ev.end_sec.toFixed(1)}s  (${Math.round(ev.confidence * 100)}%)`}
        >
          <span className="truncate px-0.5">{ev.chord}</span>
        </div>
      ))}
    </div>
  );
}
