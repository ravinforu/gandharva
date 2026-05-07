import { useEffect, useState } from "react";
import { detectDaws, getDawExportTemplate, openInDaw } from "../services/api";
import { DawExportTemplate, DawInfo } from "../types/api";

export function DawPage() {
  const [daws, setDaws] = useState<DawInfo[]>([]);
  const [folderPath, setFolderPath] = useState("");
  const [message, setMessage] = useState("");
  const [selectedDaw, setSelectedDaw] = useState("");
  const [template, setTemplate] = useState<DawExportTemplate | null>(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);

  useEffect(() => {
    void detectDaws().then(setDaws).catch((err) => setMessage((err as Error).message));
  }, []);

  async function loadTemplate(dawName: string) {
    setLoadingTemplate(true);
    try {
      const t = await getDawExportTemplate(dawName);
      setTemplate(t);
    } catch {
      setTemplate(null);
    } finally {
      setLoadingTemplate(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="card">
        <h2 className="text-xl font-semibold">DAW Integration</h2>
        <p className="text-sm text-studio-muted">Buttons are enabled only for detected DAWs.</p>
        <input
          value={folderPath}
          onChange={(e) => setFolderPath(e.target.value)}
          placeholder="Exported stems folder path"
          className="mt-3 w-full rounded bg-slate-900 p-2"
        />
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {daws.map((daw) => (
          <button
            key={daw.name}
            disabled={!daw.installed}
            className={`card text-left disabled:opacity-40 ${selectedDaw === daw.name ? "ring-1 ring-studio-accent2" : ""}`}
            onClick={async () => {
              const res = await openInDaw(daw.name, folderPath);
              setMessage(`${daw.name}: ${res.status}`);
            }}
            onMouseEnter={() => {
              if (selectedDaw !== daw.name) {
                setSelectedDaw(daw.name);
                void loadTemplate(daw.name);
              }
            }}
          >
            <div className="font-semibold">Open in {daw.name}</div>
            <div className="text-sm text-studio-muted">{daw.installed ? "Detected" : "Not Installed"}</div>
            <div className="mt-1 text-xs text-studio-muted">{daw.launch_hint}</div>
          </button>
        ))}
      </div>

      {/* Export Template Panel */}
      <div className="card space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-widest text-studio-muted">
            Export Template
          </h3>
          <select
            className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
            value={selectedDaw}
            onChange={(e) => {
              setSelectedDaw(e.target.value);
              if (e.target.value) void loadTemplate(e.target.value);
              else setTemplate(null);
            }}
          >
            <option value="">— select DAW —</option>
            {daws.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
          </select>
        </div>

        {loadingTemplate && <p className="text-xs text-studio-muted">Loading…</p>}

        {template && !loadingTemplate && (
          <div className="space-y-2 rounded border border-slate-700 bg-slate-900/60 p-3 text-sm">
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
              <div className="text-studio-muted">Sample Rate</div>
              <div className="font-mono text-white">{template.sample_rate.toLocaleString()} Hz</div>
              <div className="text-studio-muted">Bit Depth</div>
              <div className="font-mono text-white">{template.bit_depth}-bit</div>
              <div className="text-studio-muted">Format</div>
              <div className="font-mono text-white uppercase">{template.format}</div>
              <div className="text-studio-muted">Stem Naming</div>
              <div className="font-mono text-white">{template.stem_naming}</div>
            </div>
            <p className="text-xs text-studio-muted leading-relaxed border-t border-slate-700 pt-2">
              {template.notes}
            </p>
          </div>
        )}

        {!selectedDaw && !loadingTemplate && (
          <p className="text-xs text-studio-muted">Hover a DAW card or select from the dropdown to see its recommended export settings.</p>
        )}
      </div>

      {message && <div className="card text-sm text-studio-accent2">{message}</div>}
    </section>
  );
}
