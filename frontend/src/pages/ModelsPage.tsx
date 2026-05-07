import { useEffect, useState } from "react";
import { getHardwareCapabilities, getModelHistory, getModelsRegistry, importModel, removeModel, selectModel } from "../services/api";
import { HardwareCapabilities, ModelChangelogEntry, ModelRegistry } from "../types/api";

export function ModelsPage() {
  const [registry, setRegistry] = useState<ModelRegistry>({ installed: [], selected: {} });
  const [hardware, setHardware] = useState<HardwareCapabilities | null>(null);
  const [error, setError] = useState("");
  const [historyMap, setHistoryMap] = useState<Record<string, ModelChangelogEntry[]>>({});
  const [expandedHistory, setExpandedHistory] = useState<string | null>(null);
  const [form, setForm] = useState({
    id: "custom-analysis-v1",
    name: "Custom Analysis Model",
    type: "analysis" as "generation" | "analysis" | "separation" | "lyrics" | "other",
    version: "1.0.0",
    path: "/absolute/path/to/model",
    size_mb: 256,
    license: "Apache-2.0",
    cpu_compatible: true,
    gpu_compatible: true,
    expected_performance: "Good on mid-range GPU",
  });

  async function load() {
    try {
      setRegistry(await getModelsRegistry());
      setError("");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  useEffect(() => {
    void load();
    void getHardwareCapabilities().then(setHardware).catch(() => undefined);
  }, []);

  return (
    <section className="space-y-4">
      <div className="card">
        <h2 className="text-xl font-semibold">Model Manager</h2>
        <p className="text-sm text-studio-muted">Local registry supports install/import, select defaults, remove, and license metadata display.</p>
        {hardware && (
          <p className="mt-2 text-xs text-studio-muted">
            Hardware mode: {hardware.recommended_mode.toUpperCase()} | CUDA={String(hardware.gpu.cuda)} | MPS={String(hardware.gpu.mps)}
          </p>
        )}
      </div>

      <div className="card space-y-3">
        <h3 className="text-lg font-semibold">Import Model</h3>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          <input className="rounded bg-slate-900 p-2" value={form.id} onChange={(e) => setForm({ ...form, id: e.target.value })} placeholder="Model ID" />
          <input className="rounded bg-slate-900 p-2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" />
          <select className="rounded bg-slate-900 p-2" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as typeof form.type })}>
            <option value="analysis">analysis</option>
            <option value="generation">generation</option>
            <option value="separation">separation</option>
            <option value="lyrics">lyrics</option>
            <option value="other">other</option>
          </select>
          <input className="rounded bg-slate-900 p-2" value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} placeholder="Version" />
          <input className="rounded bg-slate-900 p-2 md:col-span-2" value={form.path} onChange={(e) => setForm({ ...form, path: e.target.value })} placeholder="Path" />
          <input className="rounded bg-slate-900 p-2" type="number" value={form.size_mb} onChange={(e) => setForm({ ...form, size_mb: Number(e.target.value) })} placeholder="Size MB" />
          <input className="rounded bg-slate-900 p-2" value={form.license} onChange={(e) => setForm({ ...form, license: e.target.value })} placeholder="License" />
          <input className="rounded bg-slate-900 p-2 md:col-span-2" value={form.expected_performance} onChange={(e) => setForm({ ...form, expected_performance: e.target.value })} placeholder="Expected performance" />
        </div>
        <div className="flex gap-3 text-sm">
          <label><input type="checkbox" checked={form.cpu_compatible} onChange={(e) => setForm({ ...form, cpu_compatible: e.target.checked })} /> CPU compatible</label>
          <label><input type="checkbox" checked={form.gpu_compatible} onChange={(e) => setForm({ ...form, gpu_compatible: e.target.checked })} /> GPU compatible</label>
        </div>
        <button
          className="rounded bg-studio-accent px-4 py-2 font-medium text-black"
          onClick={async () => {
            try {
              setRegistry(await importModel(form));
              setError("");
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          Import / Update Model
        </button>
      </div>

      <div className="card space-y-3">
        <h3 className="text-lg font-semibold">Installed Models</h3>
        <div className="space-y-2">
          {registry.installed.map((m) => (
            <div key={m.id} className="rounded border border-slate-700 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold">{m.name}</div>
                  <div className="text-xs text-studio-muted">{m.id} | {m.type} | v{m.version}</div>
                  {m.installed_at && (
                    <div className="text-xs text-slate-500">
                      Installed {new Date(m.installed_at).toLocaleDateString()}
                      {m.updated_at && m.updated_at !== m.installed_at && (
                        <> · Updated {new Date(m.updated_at).toLocaleDateString()}</>
                      )}
                    </div>
                  )}
                </div>
                <button className="rounded border border-red-500 px-3 py-1 text-xs text-red-300" onClick={async () => setRegistry(await removeModel(m.id))}>Remove</button>
              </div>
              <div className="text-sm">License: {m.license} | Size: {m.size_mb} MB</div>
              <div className="text-sm text-studio-muted">{m.expected_performance}</div>
              {hardware && !hardware.gpu.cuda && !hardware.gpu.mps && !m.cpu_compatible && (
                <div className="rounded border border-amber-600 bg-amber-950/30 p-2 text-xs text-amber-200">
                  This model is not CPU compatible and no accelerated GPU backend is detected.
                </div>
              )}
              {hardware && hardware.gpu.cuda === false && hardware.gpu.mps === false && m.gpu_compatible && (
                <div className="rounded border border-slate-600 bg-slate-900/50 p-2 text-xs text-studio-muted">
                  GPU acceleration unavailable on this machine; this model may run slower than expected.
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {(["generation", "analysis", "separation", "lyrics"] as const).map((purpose) => (
                  <button
                    key={purpose}
                    className={`rounded px-2 py-1 text-xs ${registry.selected[purpose] === m.id ? "bg-studio-accent2 text-black" : "border border-slate-600"}`}
                    onClick={async () => setRegistry(await selectModel(purpose, m.id))}
                  >
                    Set as {purpose}
                  </button>
                ))}
                <button
                  className="rounded border border-slate-600 px-2 py-1 text-xs hover:border-slate-400"
                  onClick={async () => {
                    if (expandedHistory === m.id) { setExpandedHistory(null); return; }
                    if (!historyMap[m.id]) {
                      const h = await getModelHistory(m.id).catch(() => []);
                      setHistoryMap((prev) => ({ ...prev, [m.id]: h }));
                    }
                    setExpandedHistory(m.id);
                  }}
                >
                  {expandedHistory === m.id ? "Hide history" : "Version history"}
                </button>
              </div>
              {expandedHistory === m.id && (
                <div className="rounded border border-slate-700 bg-slate-900 p-2 space-y-1">
                  {(historyMap[m.id] ?? m.changelog ?? []).length === 0
                    ? <p className="text-xs text-studio-muted">No version history recorded.</p>
                    : (historyMap[m.id] ?? m.changelog ?? []).map((entry, i) => (
                      <div key={i} className="flex items-center gap-3 text-xs">
                        <span className="font-mono text-white">v{entry.version}</span>
                        <span className="text-studio-muted">{new Date(entry.updated_at).toLocaleString()}</span>
                        <span className="text-slate-400">{entry.notes}</span>
                      </div>
                    ))
                  }
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {error && <div className="card text-sm text-red-400">{error}</div>}
    </section>
  );
}
