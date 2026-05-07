import { useEffect, useState } from "react";
import { getHardwareCapabilities, getSettings, updateSettings } from "../services/api";
import { AppSettings, HardwareCapabilities } from "../types/api";

const API_BASE = "http://127.0.0.1:8765";

export function SettingsPage() {
  const [hardware, setHardware] = useState<HardwareCapabilities | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [preferredMode, setPreferredMode] = useState<"cpu" | "gpu">("cpu");
  const [error, setError] = useState("");
  const [diagnostics, setDiagnostics] = useState<Record<string, unknown> | null>(null);
  const [loadingDiag, setLoadingDiag] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("gandharva.preferredComputeMode");
    if (saved === "cpu" || saved === "gpu") {
      setPreferredMode(saved);
    }
    void getHardwareCapabilities()
      .then((h) => {
        setHardware(h);
        if (!saved) {
          setPreferredMode(h.recommended_mode);
        }
      })
      .catch((err) => setError((err as Error).message));

    void getSettings()
      .then((s) => {
        setSettings(s);
        setPreferredMode(s.preferred_compute_mode);
      })
      .catch((err) => setError((err as Error).message));
  }, []);

  return (
    <section className="space-y-4">
      <div className="card">
        <h2 className="text-xl font-semibold">Settings</h2>
        <p className="text-sm text-studio-muted">Configure compute mode, hardware awareness, privacy flags, and export defaults.</p>
      </div>

      <div className="card space-y-3">
        <h3 className="text-lg font-semibold">Compute Mode</h3>
        <div className="flex gap-2">
          <button
            className={`rounded px-4 py-2 ${preferredMode === "cpu" ? "bg-studio-accent text-black" : "border border-slate-600"}`}
            onClick={async () => {
              setPreferredMode("cpu");
              localStorage.setItem("gandharva.preferredComputeMode", "cpu");
              if (settings) {
                const updated = await updateSettings({ ...settings, preferred_compute_mode: "cpu" });
                setSettings(updated);
              }
            }}
          >
            CPU
          </button>
          <button
            className={`rounded px-4 py-2 ${preferredMode === "gpu" ? "bg-studio-accent2 text-black" : "border border-slate-600"}`}
            onClick={async () => {
              setPreferredMode("gpu");
              localStorage.setItem("gandharva.preferredComputeMode", "gpu");
              if (settings) {
                const updated = await updateSettings({ ...settings, preferred_compute_mode: "gpu" });
                setSettings(updated);
              }
            }}
          >
            GPU
          </button>
        </div>
        <p className="text-xs text-studio-muted">Selected mode is stored locally on this machine.</p>
      </div>

      {settings && (
        <div className="card space-y-3">
          <h3 className="text-lg font-semibold">Privacy Controls</h3>
          <label className="text-sm">
            <input
              type="checkbox"
              checked={settings.telemetry_opt_in}
              onChange={async (e) => {
                const updated = await updateSettings({ ...settings, telemetry_opt_in: e.target.checked });
                setSettings(updated);
              }}
            />{" "}
            Enable telemetry (opt-in)
          </label>
          <label className="text-sm">
            <input
              type="checkbox"
              checked={settings.allow_network_for_metadata}
              onChange={async (e) => {
                const updated = await updateSettings({ ...settings, allow_network_for_metadata: e.target.checked });
                setSettings(updated);
              }}
            />{" "}
            Allow network access for metadata-only URL inspection
          </label>
          <label className="text-sm">
            <input
              type="checkbox"
              checked={settings.privacy_notice_acknowledged}
              onChange={async (e) => {
                const updated = await updateSettings({ ...settings, privacy_notice_acknowledged: e.target.checked });
                setSettings(updated);
              }}
            />{" "}
            Privacy notice acknowledged
          </label>
        </div>
      )}

      {hardware && (
        <div className="card space-y-2">
          <h3 className="text-lg font-semibold">Hardware Capabilities</h3>
          <p>Platform: {hardware.platform}</p>
          <p>CPU Cores: {hardware.cpu_cores}</p>
          <p>Memory: {hardware.memory_gb ?? "Unknown"} GB</p>
          <p>GPU: CUDA={String(hardware.gpu.cuda)} | MPS={String(hardware.gpu.mps)} | Vendor={hardware.gpu.vendor_hint}</p>
          <p>Recommended Mode: {hardware.recommended_mode.toUpperCase()}</p>
          {hardware.warnings.length > 0 && (
            <div className="rounded border border-amber-600 bg-amber-950/30 p-3 text-sm text-amber-200">
              {hardware.warnings.map((w, idx) => (
                <div key={`${w}-${idx}`}>- {w}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {error && <div className="card text-sm text-red-400">{error}</div>}

      {/* ── Diagnostics ─────────────────────────────────────────────────── */}
      <div className="card space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Diagnostics</h3>
          <button
            className="rounded border border-slate-600 bg-slate-800 px-3 py-1.5 text-xs text-white hover:bg-slate-700 disabled:opacity-40"
            disabled={loadingDiag}
            onClick={async () => {
              setLoadingDiag(true);
              try {
                const res = await fetch(`${API_BASE}/diagnostics`);
                setDiagnostics(await res.json());
              } catch {
                setDiagnostics({ error: "Backend unreachable" });
              } finally {
                setLoadingDiag(false);
              }
            }}
          >
            {loadingDiag ? "Loading…" : "Run Diagnostics"}
          </button>
        </div>
        {diagnostics && (
          <div className="space-y-3">
            {/* Status + timestamp */}
            <div className="flex items-center gap-3 text-sm">
              <span
                className={`h-2.5 w-2.5 rounded-full ${(diagnostics as { error?: string }).error ? "bg-red-500" : "bg-green-500"}`}
              />
              <span className="text-white font-medium">
                {(diagnostics as { error?: string }).error ? "Unreachable" : "Backend OK"}
              </span>
              {(diagnostics as { timestamp?: string }).timestamp && (
                <span className="text-studio-muted text-xs">
                  {new Date((diagnostics as { timestamp: string }).timestamp).toLocaleTimeString()}
                </span>
              )}
            </div>

            {/* Paths */}
            {(diagnostics as { paths?: Record<string, string> }).paths && (
              <div className="text-xs space-y-1">
                {Object.entries((diagnostics as { paths: Record<string, string> }).paths).map(([k, v]) => (
                  <div key={k} className="flex gap-2">
                    <span className="w-20 flex-shrink-0 text-studio-muted capitalize">{k}</span>
                    <span className="font-mono text-white truncate">{v}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Optional libs */}
            {(diagnostics as { optional_libs?: Record<string, boolean> }).optional_libs && (
              <div>
                <p className="text-xs text-studio-muted mb-1">Python libraries</p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries((diagnostics as { optional_libs: Record<string, boolean> }).optional_libs).map(([lib, present]) => (
                    <span
                      key={lib}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-mono ${
                        present ? "bg-green-900/50 text-green-300 border border-green-800" : "bg-slate-800 text-slate-500 border border-slate-700"
                      }`}
                    >
                      {lib}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Platform + Python */}
            {(diagnostics as { platform?: string }).platform && (
              <p className="text-xs text-studio-muted">
                {(diagnostics as { platform: string }).platform} · Python {String((diagnostics as { python_version?: string }).python_version ?? "").split(" ")[0]}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
