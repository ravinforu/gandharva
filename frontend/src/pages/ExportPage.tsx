import { useState } from "react";
import { ProjectPicker } from "../components/ProjectPicker";
import { useProject } from "../context/ProjectContext";
import { exportProject } from "../services/api";

export function ExportPage() {
  const { selectedProjectId } = useProject();
  const [formats, setFormats] = useState<string[]>(["project", "zip"]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const allFormats = ["project", "wav", "flac", "mp3", "zip"];

  return (
    <section className="space-y-4">
      <div className="card">
        <h2 className="text-xl font-semibold">Export</h2>
        <p className="text-sm text-studio-muted">Export project artifacts and optional ZIP bundle for DAW handoff.</p>
      </div>

      <div className="card space-y-3">
        <ProjectPicker />

        <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {allFormats.map((fmt) => (
            <label key={fmt} className="text-sm">
              <input
                type="checkbox"
                checked={formats.includes(fmt)}
                onChange={(e) => {
                  if (e.target.checked) setFormats((prev) => Array.from(new Set([...prev, fmt])));
                  else setFormats((prev) => prev.filter((x) => x !== fmt));
                }}
              />{" "}
              {fmt.toUpperCase()}
            </label>
          ))}
        </div>

        <button
          className="rounded bg-studio-accent px-4 py-2 font-medium text-black"
          onClick={async () => {
            try {
              const res = await exportProject(selectedProjectId, formats, formats.includes("zip"));
              setMessage(`Exported: ${res.export_dir}${res.zip_path ? ` | ZIP: ${res.zip_path}` : ""}`);
              setError("");
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          Export Project
        </button>

        {message && <div className="rounded border border-emerald-700 bg-emerald-950/30 p-3 text-sm text-emerald-200">{message}</div>}
        {error && <div className="rounded border border-red-700 bg-red-950/30 p-3 text-sm text-red-200">{error}</div>}
      </div>
    </section>
  );
}
