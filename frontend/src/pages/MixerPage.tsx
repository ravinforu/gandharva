import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ProjectPicker } from "../components/ProjectPicker";
import { useProject } from "../context/ProjectContext";
import { TimelineWaveform } from "../components/TimelineWaveform";
import { exportStems, getProjectById, getProjectStems, updateProjectLyrics, updateProjectMixerSettings } from "../services/api";
import { MixerChannelSettings, StemFileInfo } from "../types/api";

const API_BASE = "http://localhost:8765";

type Selection = { start: number; end: number } | null;

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function sampleWaveform(channelData: Float32Array, pointsCount = 2000): number[] {
  const step = Math.max(1, Math.floor(channelData.length / pointsCount));
  const points: number[] = [];
  for (let i = 0; i < channelData.length; i += step) {
    points.push(channelData[i]);
    if (points.length >= pointsCount) break;
  }
  return points;
}

function stemAudioUrl(projectId: string, fileName: string): string {
  return `${API_BASE}/projects/${encodeURIComponent(projectId)}/stems/${encodeURIComponent(fileName)}`;
}

export function MixerPage() {
  const { selectedProjectId: projectId } = useProject();
  const [stems, setStems] = useState<StemFileInfo[]>([]);
  const [channels, setChannels] = useState<Record<string, MixerChannelSettings>>({});
  const [selectedStemId, setSelectedStemId] = useState("");
  const [points, setPoints] = useState<number[]>([]);
  const [durationSec, setDurationSec] = useState(0);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [selection, setSelection] = useState<Selection>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [exportFolder, setExportFolder] = useState("");
  const [exportStemIds, setExportStemIds] = useState<Set<string>>(new Set());
  const [exportPanelOpen, setExportPanelOpen] = useState(false);

  // ── Web Audio graph refs ───────────────────────────────────────────────────
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodesRef = useRef<Record<string, GainNode>>({});
  const panNodesRef = useRef<Record<string, StereoPannerNode>>({});
  const sourceNodesRef = useRef<Record<string, AudioBufferSourceNode>>({});
  const audioBuffersRef = useRef<Record<string, AudioBuffer>>({});
  const playStartCtxTimeRef = useRef(0);
  const playOffsetRef = useRef(0);
  const playingRef = useRef(false);
  const naturalEndedRef = useRef(false);
  const rafRef = useRef<number>(0);
  const durationSecRef = useRef(0);
  const channelsRef = useRef<Record<string, MixerChannelSettings>>({});
  const stemsRef = useRef<StemFileInfo[]>([]);

  useEffect(() => { channelsRef.current = channels; }, [channels]);
  useEffect(() => { stemsRef.current = stems; }, [stems]);
  useEffect(() => { durationSecRef.current = durationSec; }, [durationSec]);

  // ── Gain / pan helpers ────────────────────────────────────────────────────
  function effectiveGain(stemId: string, ch: Record<string, MixerChannelSettings>): number {
    const c = ch[stemId];
    if (!c) return 1;
    const anySolo = Object.values(ch).some((x) => x.solo);
    if (c.mute) return 0;
    if (anySolo && !c.solo) return 0;
    return dbToLinear(c.volume_db);
  }

  const applyAllGains = useCallback((ch: Record<string, MixerChannelSettings>) => {
    for (const stemId of Object.keys(gainNodesRef.current)) {
      gainNodesRef.current[stemId].gain.value = effectiveGain(stemId, ch);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyAllPans = useCallback((ch: Record<string, MixerChannelSettings>) => {
    for (const stemId of Object.keys(panNodesRef.current)) {
      const c = ch[stemId];
      if (c) panNodesRef.current[stemId].pan.value = c.pan / 100;
    }
  }, []);

  // Live-update audio nodes whenever channels state changes
  useEffect(() => {
    channelsRef.current = channels;
    applyAllGains(channels);
    applyAllPans(channels);
  }, [channels, applyAllGains, applyAllPans]);

  // ── Transport helpers ─────────────────────────────────────────────────────
  function stopAllSources() {
    for (const src of Object.values(sourceNodesRef.current)) {
      try { src.stop(); } catch { /* already stopped */ }
      try { src.disconnect(); } catch { /* already disconnected */ }
    }
    sourceNodesRef.current = {};
  }

  const startRAF = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    function tick() {
      if (!playingRef.current || !audioCtxRef.current) return;
      const t = playOffsetRef.current + (audioCtxRef.current.currentTime - playStartCtxTimeRef.current);
      setCurrentTimeSec(Math.min(t, durationSecRef.current));
      rafRef.current = requestAnimationFrame(tick);
    }
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  function startPlayback(offsetSec: number) {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    stopAllSources();
    naturalEndedRef.current = false;

    const startAt = ctx.currentTime + 0.02;
    playStartCtxTimeRef.current = startAt;
    playOffsetRef.current = offsetSec;

    const stemIds = stemsRef.current.map((s) => s.stem_id);
    let startedCount = 0;

    for (const stemId of stemIds) {
      const buf = audioBuffersRef.current[stemId];
      if (!buf) continue;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(gainNodesRef.current[stemId] ?? ctx.destination);
      src.start(startAt, offsetSec);
      sourceNodesRef.current[stemId] = src;
      startedCount++;
    }

    // Detect natural playback end via last stem
    const lastId = stemIds[stemIds.length - 1];
    const lastSrc = sourceNodesRef.current[lastId];
    if (lastSrc) {
      lastSrc.onended = () => {
        if (playingRef.current && !naturalEndedRef.current) {
          naturalEndedRef.current = true;
          playingRef.current = false;
          setPlaying(false);
          playOffsetRef.current = 0;
          setCurrentTimeSec(0);
          cancelAnimationFrame(rafRef.current);
        }
      };
    }

    if (startedCount > 0) {
      playingRef.current = true;
      setPlaying(true);
      startRAF();
    }
  }

  function pausePlayback() {
    if (!playingRef.current || !audioCtxRef.current) return;
    const elapsed = audioCtxRef.current.currentTime - playStartCtxTimeRef.current;
    playOffsetRef.current = playOffsetRef.current + elapsed;
    stopAllSources();
    playingRef.current = false;
    setPlaying(false);
    cancelAnimationFrame(rafRef.current);
  }

  function stopPlayback() {
    stopAllSources();
    playingRef.current = false;
    playOffsetRef.current = 0;
    setPlaying(false);
    setCurrentTimeSec(0);
    cancelAnimationFrame(rafRef.current);
  }

  function seekTo(timeSec: number) {
    const wasPlaying = playingRef.current;
    if (wasPlaying) {
      stopAllSources();
      playingRef.current = false;
      cancelAnimationFrame(rafRef.current);
    }
    playOffsetRef.current = timeSec;
    setCurrentTimeSec(timeSec);
    if (wasPlaying) startPlayback(timeSec);
  }

  // ── Build audio graph ─────────────────────────────────────────────────────
  async function buildAudioGraph(
    loadedStems: StemFileInfo[],
    loadedBuffers: Record<string, AudioBuffer>,
    initialChannels: Record<string, MixerChannelSettings>,
  ) {
    if (audioCtxRef.current) {
      stopAllSources();
      try { await audioCtxRef.current.close(); } catch { /* ignore */ }
    }
    playingRef.current = false;
    playOffsetRef.current = 0;
    setPlaying(false);
    setCurrentTimeSec(0);
    cancelAnimationFrame(rafRef.current);

    const ctx = new AudioContext();
    audioCtxRef.current = ctx;
    gainNodesRef.current = {};
    panNodesRef.current = {};
    audioBuffersRef.current = loadedBuffers;

    for (const stem of loadedStems) {
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner();
      gain.connect(pan);
      pan.connect(ctx.destination);
      gainNodesRef.current[stem.stem_id] = gain;
      panNodesRef.current[stem.stem_id] = pan;
    }

    applyAllGains(initialChannels);
    applyAllPans(initialChannels);
  }

  // ── Load project stems ────────────────────────────────────────────────────
  async function loadProjectStems() {
    if (!projectId) return;
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const [stemFiles, project] = await Promise.all([
        getProjectStems(projectId),
        getProjectById(projectId),
      ]);
      setStems(stemFiles);
      stemsRef.current = stemFiles;

      const existing = project.mixer_settings?.channels ?? {};
      const initialChannels: Record<string, MixerChannelSettings> = {};
      for (const stem of stemFiles) {
        initialChannels[stem.stem_id] = existing[stem.stem_id] ?? {
          volume_db: 0, pan: 0, mute: false, solo: false,
        };
      }
      setChannels(initialChannels);
      channelsRef.current = initialChannels;
      setExportStemIds(new Set(stemFiles.map((s) => s.stem_id)));

      const preferred = project.mixer_settings?.selected_stem_id;
      const firstStem = stemFiles[0];
      const resolvedId =
        (preferred && stemFiles.some((s) => s.stem_id === preferred) ? preferred : firstStem?.stem_id) || "";
      setSelectedStemId(resolvedId);

      const loadedBuffers: Record<string, AudioBuffer> = {};
      let maxDuration = 0;
      let selectedPoints: number[] = [];

      await Promise.all(
        stemFiles.map(async (stem) => {
          try {
            const res = await fetch(stemAudioUrl(projectId, stem.file_name));
            const arrayBuffer = await res.arrayBuffer();
            const tmpCtx = new AudioContext();
            const buf = await tmpCtx.decodeAudioData(arrayBuffer);
            await tmpCtx.close();
            loadedBuffers[stem.stem_id] = buf;
            if (buf.duration > maxDuration) maxDuration = buf.duration;
            if (stem.stem_id === resolvedId) {
              selectedPoints = sampleWaveform(buf.getChannelData(0));
            }
          } catch {
            // stem unreadable — skip
          }
        }),
      );

      setDurationSec(maxDuration);
      durationSecRef.current = maxDuration;
      setPoints(selectedPoints);

      await buildAudioGraph(stemFiles, loadedBuffers, initialChannels);
      setMessage(`${stemFiles.length} stems loaded into mixer bus.`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  // ── Channel strip control ─────────────────────────────────────────────────
  function updateChannel(stemId: string, patch: Partial<MixerChannelSettings>) {
    setChannels((prev) => ({ ...prev, [stemId]: { ...prev[stemId], ...patch } }));
    // Audio node update handled by channels useEffect
  }

  function selectStem(stemId: string) {
    setSelectedStemId(stemId);
    const buf = audioBuffersRef.current[stemId];
    if (buf) {
      setPoints(sampleWaveform(buf.getChannelData(0)));
      setDurationSec(buf.duration);
      durationSecRef.current = buf.duration;
    }
  }

  async function runStemExport() {
    try {
      if (!projectId) throw new Error("Project ID required.");
      if (!exportFolder.trim()) throw new Error("Destination folder is required.");
      const ids = exportStemIds.size > 0 ? [...exportStemIds] : [];
      const result = await exportStems(projectId, ids, exportFolder.trim());
      const msg = `Exported ${result.exported.length} stem(s)${result.skipped.length > 0 ? ` (${result.skipped.length} skipped)` : ""} → ${exportFolder}`;
      setMessage(msg);
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function saveMixerSettings() {
    try {
      if (!projectId) throw new Error("Project ID required.");
      await updateProjectMixerSettings(projectId, channels, selectedStemId || undefined);
      setMessage("Mixer settings saved.");
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  // ── Cleanup ───────────────────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      stopAllSources();
      audioCtxRef.current?.close().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Derived ───────────────────────────────────────────────────────────────
  const selectionText = useMemo(() => {
    if (!selection) return "None";
    return `${selection.start.toFixed(2)}s – ${selection.end.toFixed(2)}s`;
  }, [selection]);

  const anySolo = Object.values(channels).some((c) => c.solo);

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <section className="space-y-4">
      <div className="card">
        <h2 className="text-xl font-semibold">Stem Mixer</h2>
        <p className="text-sm text-studio-muted">
          Real-time Web Audio mixer bus — volume, pan, mute, and solo applied live across all stems
          simultaneously with synchronized transport.
        </p>
      </div>

      <div className="card space-y-3">
        {/* Project loader bar */}
        <div className="flex flex-wrap gap-2">
          <ProjectPicker className="min-w-64" />
          <button
            className="rounded bg-studio-accent px-4 py-2 font-medium text-black disabled:opacity-50"
            onClick={() => void loadProjectStems()}
            disabled={loading}
          >
            {loading ? "Loading…" : "Load Stems"}
          </button>
          <button
            className="rounded border border-slate-600 px-4 py-2 disabled:opacity-40"
            disabled={stems.length === 0}
            onClick={() => void saveMixerSettings()}
          >
            Save Settings
          </button>
        </div>

        {/* Channel strips */}
        {stems.length > 0 && (
          <div className="space-y-2 rounded border border-slate-700 p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Channel Strips</span>
              <span className="text-xs text-studio-muted">{stems.length} stems in bus</span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {stems.map((stem) => {
                const ch = channels[stem.stem_id] ?? { volume_db: 0, pan: 0, mute: false, solo: false };
                const silenced = ch.mute || (anySolo && !ch.solo);
                return (
                  <div
                    key={stem.stem_id}
                    className={`rounded border p-3 transition-opacity ${
                      selectedStemId === stem.stem_id ? "border-studio-accent" : "border-slate-700"
                    } ${silenced ? "opacity-40" : ""}`}
                  >
                    <button
                      className="mb-2 w-full truncate text-left text-sm font-semibold hover:text-studio-accent"
                      title={stem.file_name}
                      onClick={() => selectStem(stem.stem_id)}
                    >
                      {stem.file_name}
                    </button>

                    <label className="block text-xs text-studio-muted">
                      Vol {ch.volume_db >= 0 ? "+" : ""}
                      {ch.volume_db.toFixed(1)} dB
                      <input
                        type="range"
                        min={-24}
                        max={6}
                        step={0.5}
                        value={ch.volume_db}
                        onChange={(e) =>
                          updateChannel(stem.stem_id, { volume_db: Number(e.target.value) })
                        }
                        className="mt-1 w-full accent-studio-accent"
                      />
                    </label>

                    <label className="block text-xs text-studio-muted">
                      Pan{" "}
                      {ch.pan > 0 ? `R${ch.pan}` : ch.pan < 0 ? `L${Math.abs(ch.pan)}` : "C"}
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        step={1}
                        value={ch.pan}
                        onChange={(e) =>
                          updateChannel(stem.stem_id, { pan: Number(e.target.value) })
                        }
                        className="mt-1 w-full accent-studio-accent"
                      />
                    </label>

                    <div className="mt-2 flex gap-2">
                      <button
                        className={`flex-1 rounded px-2 py-1 text-xs font-bold ${
                          ch.mute
                            ? "bg-red-800 text-red-100"
                            : "border border-slate-600 hover:border-red-500"
                        }`}
                        onClick={() => updateChannel(stem.stem_id, { mute: !ch.mute })}
                      >
                        M
                      </button>
                      <button
                        className={`flex-1 rounded px-2 py-1 text-xs font-bold ${
                          ch.solo
                            ? "bg-amber-600 text-black"
                            : "border border-slate-600 hover:border-amber-500"
                        }`}
                        onClick={() => updateChannel(stem.stem_id, { solo: !ch.solo })}
                      >
                        S
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Export panel */}
        {stems.length > 0 && (
          <div className="rounded border border-slate-700">
            <button
              className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium hover:bg-slate-800"
              onClick={() => setExportPanelOpen((o) => !o)}
            >
              <span>Export Stems to Folder</span>
              <span className="text-studio-muted">{exportPanelOpen ? "▲" : "▼"}</span>
            </button>
            {exportPanelOpen && (
              <div className="space-y-3 border-t border-slate-700 p-3">
                {/* Stem checkboxes */}
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs text-studio-muted">
                    <span>Select stems to export</span>
                    <div className="flex gap-2">
                      <button
                        className="underline hover:no-underline"
                        onClick={() => setExportStemIds(new Set(stems.map((s) => s.stem_id)))}
                      >
                        All
                      </button>
                      <button
                        className="underline hover:no-underline"
                        onClick={() => setExportStemIds(new Set())}
                      >
                        None
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1 md:grid-cols-3 lg:grid-cols-4">
                    {stems.map((stem) => (
                      <label
                        key={stem.stem_id}
                        className="flex cursor-pointer items-center gap-1 truncate rounded border border-slate-700 px-2 py-1 text-xs hover:border-slate-500"
                        title={stem.file_name}
                      >
                        <input
                          type="checkbox"
                          checked={exportStemIds.has(stem.stem_id)}
                          onChange={(e) => {
                            setExportStemIds((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(stem.stem_id);
                              else next.delete(stem.stem_id);
                              return next;
                            });
                          }}
                          className="accent-studio-accent"
                        />
                        <span className="truncate">{stem.file_name}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Destination + export button */}
                <div className="flex flex-wrap gap-2">
                  <input
                    value={exportFolder}
                    onChange={(e) => setExportFolder(e.target.value)}
                    placeholder="Destination folder path  (e.g. ~/Desktop/my-mix)"
                    className="flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm"
                  />
                  <button
                    className="rounded bg-studio-accent px-4 py-2 font-medium text-black disabled:opacity-40"
                    disabled={exportStemIds.size === 0 || !exportFolder.trim()}
                    onClick={() => void runStemExport()}
                  >
                    Export {exportStemIds.size > 0 ? `${exportStemIds.size} stem${exportStemIds.size > 1 ? "s" : ""}` : ""}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Transport */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="rounded bg-studio-accent px-4 py-2 font-medium text-black disabled:opacity-40"
            disabled={stems.length === 0}
            onClick={() => {
              if (playing) pausePlayback();
              else startPlayback(playOffsetRef.current);
            }}
          >
            {playing ? "⏸ Pause" : "▶ Play"}
          </button>
          <button
            className="rounded border border-slate-600 px-4 py-2 disabled:opacity-40"
            disabled={stems.length === 0}
            onClick={stopPlayback}
          >
            ⏹ Stop
          </button>
          <span className="text-sm tabular-nums text-studio-muted">
            {currentTimeSec.toFixed(2)}s / {durationSec.toFixed(2)}s
          </span>
          <label className="ml-auto flex items-center gap-2 text-sm text-studio-muted">
            Zoom
            <input
              type="range"
              min={1}
              max={12}
              step={1}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="w-24"
            />
            {zoom}×
          </label>
          <button
            className="rounded border border-slate-600 px-3 py-2 text-sm"
            onClick={() => setSelection(null)}
          >
            Clear Sel.
          </button>
        </div>

        {/* Waveform shows selected stem */}
        <TimelineWaveform
          points={points}
          durationSec={durationSec}
          currentTimeSec={currentTimeSec}
          zoom={zoom}
          selection={selection}
          onSelectionChange={setSelection}
          onSeek={seekTo}
        />

        {stems.length > 0 && (
          <div className="flex justify-between text-xs text-studio-muted">
            <span>
              Waveform:{" "}
              {stems.find((s) => s.stem_id === selectedStemId)?.file_name ?? "—"}
            </span>
            <span>Selection: {selectionText}</span>
          </div>
        )}
      </div>

      {message && <div className="card text-sm text-studio-accent2">{message}</div>}
      {error && <div className="card text-sm text-red-400">{error}</div>}
      <LyricsPanel projectId={projectId} />
    </section>
  );
}

// ── Lyrics Panel ─────────────────────────────────────────────────────────────

function LyricsPanel({ projectId }: { projectId: string }) {
  const [lyrics, setLyrics]     = useState("");
  const [loaded, setLoaded]     = useState(false);
  const [saved, setSaved]       = useState(false);
  const [error, setError]       = useState("");
  const prevProjectId           = useRef("");

  useEffect(() => {
    if (!projectId || projectId === prevProjectId.current) return;
    prevProjectId.current = projectId;
    setLoaded(false); setSaved(false); setError("");
    import("../services/api").then(({ getProjectById }) =>
      getProjectById(projectId)
        .then((p) => { setLyrics(p.lyrics ?? ""); setLoaded(true); })
        .catch(() => setError("Could not load lyrics"))
    );
  }, [projectId]);

  if (!projectId) return null;

  async function save() {
    try {
      await updateProjectLyrics(projectId, lyrics);
      setSaved(true); setError("");
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setError("Failed to save lyrics");
    }
  }

  return (
    <div className="card space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">
          Lyrics
        </h3>
        {!loaded && <span className="text-xs text-studio-muted">loading…</span>}
      </div>
      <textarea
        className="h-52 w-full resize-none rounded border border-slate-700 bg-slate-900 p-3 font-mono text-xs text-white placeholder-slate-600 focus:border-slate-500 focus:outline-none"
        value={lyrics}
        onChange={(e) => { setLyrics(e.target.value); setSaved(false); }}
        placeholder={"[pallavi]\n...\n\n[charanam]\n..."}
        disabled={!loaded}
      />
      <div className="flex items-center gap-3">
        <button
          className="rounded border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs text-white hover:bg-slate-700 disabled:opacity-40"
          disabled={!loaded}
          onClick={() => void save()}
        >
          {saved ? "✓ Saved" : "💾 Save Lyrics"}
        </button>
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>
    </div>
  );
}
