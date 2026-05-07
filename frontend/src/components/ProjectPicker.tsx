import { useProject } from "../context/ProjectContext";

interface Props {
  /** Additional className for the wrapper div */
  className?: string;
}

/**
 * A reusable project selector dropdown.
 * Reads + writes the global ProjectContext.
 * Shows project name in the option list and keeps the UUID in state.
 */
export function ProjectPicker({ className = "" }: Props) {
  const { projects, selectedProjectId, setSelectedProjectId, refreshProjects } = useProject();

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <select
        value={selectedProjectId}
        onChange={(e) => setSelectedProjectId(e.target.value)}
        className="flex-1 rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-studio-text"
      >
        <option value="">— Select project —</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <button
        title="Refresh project list"
        onClick={() => void refreshProjects()}
        className="rounded border border-slate-700 px-2 py-2 text-xs text-studio-muted hover:text-white"
      >
        ↺
      </button>
      {selectedProjectId && (
        <button
          title="Copy project ID"
          onClick={() => void navigator.clipboard.writeText(selectedProjectId)}
          className="rounded border border-slate-700 px-2 py-2 text-xs text-studio-muted hover:text-white"
        >
          ID
        </button>
      )}
    </div>
  );
}
