import { useEffect, useMemo, useState } from "react";
import { createProject, getProjectById } from "../services/api";
import { useProject } from "../context/ProjectContext";
import { ProjectDetail } from "../types/api";

const ALL = "all";

export function DashboardPage() {
  const { projects, selectedProjectId, setSelectedProjectId, refreshProjects } = useProject();
  const [selectedProject, setSelectedProject] = useState<ProjectDetail | null>(null);
  const [lastRefreshAt, setLastRefreshAt] = useState<Date | null>(null);
  const [typeFilter, setTypeFilter] = useState(ALL);
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [name, setName] = useState("New Gandharva Project");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedProjectId) {
      setSelectedProject(null);
      return;
    }

    let active = true;

    const refresh = async () => {
      try {
        const p = await getProjectById(selectedProjectId);
        if (!active) return;
        setSelectedProject(p);
        setLastRefreshAt(new Date());
        setError(null);
      } catch (err) {
        if (!active) return;
        setError((err as Error).message);
      }
    };

    void refresh();
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void refresh();
    }, 2500);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [selectedProjectId]);

  const filteredHistory = useMemo(() => {
    const history = selectedProject?.job_history ?? [];
    return history
      .filter((entry) => (typeFilter === ALL ? true : entry.type === typeFilter))
      .filter((entry) => (statusFilter === ALL ? true : entry.status === statusFilter))
      .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
  }, [selectedProject, typeFilter, statusFilter]);

  const availableTypes = useMemo(() => {
    const values = new Set((selectedProject?.job_history ?? []).map((entry) => entry.type));
    return [ALL, ...Array.from(values)];
  }, [selectedProject]);

  const availableStatuses = [ALL, "queued", "running", "completed", "failed", "cancelled"];

  function copyId(id: string) {
    void navigator.clipboard.writeText(id);
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  }

  return (
    <section className="space-y-4">
      <div className="card">
        <h2 className="text-xl font-semibold">Dashboard</h2>
        <p className="text-sm text-studio-muted">Create, open, and manage local projects.</p>
        <div className="mt-4 flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2"
          />
          <button
            onClick={async () => {
              try {
                const created = await createProject(name);
                await refreshProjects();
                setSelectedProjectId(created.id);
                setError(null);
              } catch (err) {
                setError((err as Error).message);
              }
            }}
            className="whitespace-nowrap rounded-md bg-studio-accent px-4 py-2 font-medium text-black"
          >
            Create Project
          </button>
        </div>
        {error && <p className="mt-2 text-sm text-red-400">{error}</p>}
      </div>

      <div className="card">
        <h3 className="mb-3 text-lg font-semibold">Projects</h3>
        {projects.length === 0 && <p className="text-sm text-studio-muted">No projects yet. Create one above.</p>}
        <ul className="space-y-2">
          {projects.map((p) => (
            <li
              key={p.id}
              className={`cursor-pointer rounded border p-3 transition ${selectedProjectId === p.id ? "border-studio-accent bg-studio-accent/10" : "border-slate-700 hover:border-slate-500"}`}
              onClick={() => setSelectedProjectId(p.id)}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{p.name}</span>
                <span
                  className={`rounded border px-2 py-0.5 text-xs transition ${
                    selectedProjectId === p.id ? "border-studio-accent text-studio-accent" : "border-slate-600 text-studio-muted"
                  }`}
                >
                  {selectedProjectId === p.id ? "Active" : "Select"}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="font-mono text-xs text-studio-muted">{p.id}</span>
                <button
                  onClick={(e) => { e.stopPropagation(); copyId(p.id); }}
                  className="rounded border border-slate-700 px-1.5 py-0.5 text-xs text-studio-muted hover:text-white"
                >
                  {copied === p.id ? "Copied!" : "Copy ID"}
                </button>
              </div>
              <div className="mt-1 text-xs text-studio-muted">Updated: {new Date(p.updated_at).toLocaleString()}</div>
            </li>
          ))}
        </ul>
      </div>

      {selectedProjectId && (
        <div className="rounded border border-studio-accent/30 bg-studio-accent/5 px-4 py-2 text-sm">
          <span className="text-studio-muted">Active project: </span>
          <span className="font-medium text-studio-accent">{projects.find((p) => p.id === selectedProjectId)?.name}</span>
          <span className="ml-2 font-mono text-xs text-studio-muted">{selectedProjectId}</span>
          <button onClick={() => copyId(selectedProjectId)} className="ml-2 text-xs text-studio-muted underline hover:text-white">
            {copied === selectedProjectId ? "Copied!" : "copy"}
          </button>
        </div>
      )}

      <div className="card space-y-3">
        <h3 className="text-lg font-semibold">Project Activity</h3>
        {!selectedProject && <p className="text-sm text-studio-muted">Select a project to view job history.</p>}
        {selectedProject && (
          <>
            <div className="text-sm text-studio-muted">
              Viewing: <span className="text-studio-text">{selectedProject.name}</span>
            </div>
            <div className="text-xs text-studio-muted">
              Auto-refresh: every 2.5s{lastRefreshAt ? ` | Last updated: ${lastRefreshAt.toLocaleTimeString()}` : ""}
            </div>
            <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
              <label className="text-xs text-studio-muted">
                Filter by job type
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-studio-text"
                >
                  {availableTypes.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-studio-muted">
                Filter by status
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-studio-text"
                >
                  {availableStatuses.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="space-y-2">
              {filteredHistory.length === 0 && <p className="text-sm text-studio-muted">No matching job activity yet.</p>}
              {filteredHistory.map((entry) => (
                <div key={`${entry.job_id}-${entry.updated_at}`} className="rounded border border-slate-700 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium">{entry.type}</span>
                    <span
                      className={`rounded px-2 py-1 text-xs ${
                        entry.status === "completed"
                          ? "bg-emerald-900/50 text-emerald-300"
                          : entry.status === "failed"
                            ? "bg-red-900/50 text-red-300"
                            : entry.status === "cancelled"
                              ? "bg-amber-900/50 text-amber-300"
                              : "bg-slate-800 text-slate-200"
                      }`}
                    >
                      {entry.status}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-studio-muted">Job: {entry.job_id}</div>
                  <div className="mt-1 text-xs text-studio-muted">Message: {entry.message}</div>
                  <div className="mt-1 text-xs text-studio-muted">Progress: {Math.round(entry.progress * 100)}%</div>
                  <div className="mt-1 text-xs text-studio-muted">Updated: {new Date(entry.updated_at).toLocaleString()}</div>
                  {entry.error && <div className="mt-2 text-xs text-red-300">Error: {entry.error}</div>}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
