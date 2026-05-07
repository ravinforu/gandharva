import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { listProjects } from "../services/api";
import { ProjectSummary } from "../types/api";

interface ProjectContextValue {
  projects: ProjectSummary[];
  selectedProjectId: string;
  selectedProjectName: string;
  setSelectedProjectId: (id: string) => void;
  refreshProjects: () => Promise<void>;
}

const ProjectContext = createContext<ProjectContextValue>({
  projects: [],
  selectedProjectId: "",
  selectedProjectName: "",
  setSelectedProjectId: () => undefined,
  refreshProjects: async () => undefined,
});

export function ProjectProvider({ children }: { children: React.ReactNode }) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");

  const refreshProjects = useCallback(async () => {
    try {
      const list = await listProjects();
      setProjects(list);
      // Auto-select first project if nothing selected yet
      setSelectedProjectId((prev) => {
        if (!prev && list.length > 0) return list[0].id;
        return prev;
      });
    } catch {
      // network not ready yet – ignore
    }
  }, []);

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  const selectedProjectName =
    projects.find((p) => p.id === selectedProjectId)?.name ?? "";

  return (
    <ProjectContext.Provider
      value={{ projects, selectedProjectId, selectedProjectName, setSelectedProjectId, refreshProjects }}
    >
      {children}
    </ProjectContext.Provider>
  );
}

export function useProject() {
  return useContext(ProjectContext);
}
