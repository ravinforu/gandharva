import {
  AnalysisResult,
  AppSettings,
  DawInfo,
  ExportResponse,
  GenerateSongPayload,
  HardwareCapabilities,
  JobResponse,
  JobStatus,
  MixFileInfo,
  ModelRegistry,
  MixerChannelSettings,
  ProjectDetail,
  ProjectSummary,
  StemExportResponse,
  StemFileInfo,
  TimelineSection,
  UrlIngestResponse,
  UrlPolicyResult,
} from "../types/api";

const API_BASE = "http://127.0.0.1:8765";

async function check<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export async function listProjects(): Promise<ProjectSummary[]> {
  return check<ProjectSummary[]>(await fetch(`${API_BASE}/projects`));
}

export async function createProject(name: string): Promise<ProjectSummary> {
  return check<ProjectSummary>(
    await fetch(`${API_BASE}/projects`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    })
  );
}

export async function getProjectById(projectId: string): Promise<ProjectDetail> {
  return check<ProjectDetail>(await fetch(`${API_BASE}/projects/${projectId}`));
}

export async function getProjectStems(projectId: string): Promise<StemFileInfo[]> {
  return check<StemFileInfo[]>(await fetch(`${API_BASE}/projects/${projectId}/stems`));
}

export async function updateProjectMixerSettings(
  projectId: string,
  channels: Record<string, MixerChannelSettings>,
  selectedStemId?: string
): Promise<ProjectDetail> {
  return check<ProjectDetail>(
    await fetch(`${API_BASE}/projects/${projectId}/mixer-settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channels, selected_stem_id: selectedStemId ?? null }),
    })
  );
}

export async function analyzeSong(filePath: string, projectId: string): Promise<AnalysisResult> {
  return check<AnalysisResult>(
    await fetch(`${API_BASE}/analyze-song`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_path: filePath, project_id: projectId }),
    })
  );
}

export async function separateStems(filePath: string, projectId: string): Promise<{ stems_path: string }> {
  return check<{ stems_path: string }>(
    await fetch(`${API_BASE}/separate-stems`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_path: filePath, project_id: projectId }),
    })
  );
}

export async function detectDaws(): Promise<DawInfo[]> {
  return check<DawInfo[]>(await fetch(`${API_BASE}/daws/detect`));
}

export async function openInDaw(dawName: string, folderPath: string): Promise<{ status: string }> {
  return check<{ status: string }>(
    await fetch(`${API_BASE}/open-in-daw`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ daw_name: dawName, folder_path: folderPath }),
    })
  );
}

export async function getDawExportTemplates(): Promise<import("../types/api").DawExportTemplate[]> {
  return check(await fetch(`${API_BASE}/daw/export-templates`));
}

export async function getDawExportTemplate(dawName: string): Promise<import("../types/api").DawExportTemplate> {
  return check(await fetch(`${API_BASE}/daw/export-templates/${encodeURIComponent(dawName)}`));
}

export async function startAnalyzeJob(filePath: string, projectId: string): Promise<JobResponse> {
  return check<JobResponse>(
    await fetch(`${API_BASE}/jobs/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_path: filePath, project_id: projectId }),
    })
  );
}

export async function startAnalyzeUrlJob(url: string, projectId: string): Promise<JobResponse> {
  return check<JobResponse>(
    await fetch(`${API_BASE}/jobs/analyze-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, project_id: projectId }),
    })
  );
}

export async function checkUrlPolicy(url: string): Promise<UrlPolicyResult> {
  return check<UrlPolicyResult>(
    await fetch(`${API_BASE}/ingest-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    })
  );
}

export async function startStemsJob(filePath: string, projectId: string, modelName?: string): Promise<JobResponse> {
  return check<JobResponse>(
    await fetch(`${API_BASE}/jobs/separate-stems`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ file_path: filePath, project_id: projectId, model_name: modelName }),
    })
  );
}

export async function getJobStatus(jobId: string): Promise<JobStatus> {
  return check<JobStatus>(await fetch(`${API_BASE}/jobs/${jobId}`));
}

export async function cancelJob(jobId: string): Promise<JobStatus> {
  return check<JobStatus>(
    await fetch(`${API_BASE}/jobs/${jobId}/cancel`, {
      method: "POST",
    })
  );
}

export async function getModelsRegistry(): Promise<ModelRegistry> {
  return check<ModelRegistry>(await fetch(`${API_BASE}/models`));
}

export async function importModel(payload: {
  id: string;
  name: string;
  type: "generation" | "analysis" | "separation" | "lyrics" | "other";
  version: string;
  path: string;
  size_mb: number;
  license: string;
  cpu_compatible: boolean;
  gpu_compatible: boolean;
  expected_performance: string;
}): Promise<ModelRegistry> {
  return check<ModelRegistry>(
    await fetch(`${API_BASE}/models/import`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function selectModel(purpose: "generation" | "analysis" | "separation" | "lyrics", modelId: string): Promise<ModelRegistry> {
  return check<ModelRegistry>(
    await fetch(`${API_BASE}/models/select`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ purpose, model_id: modelId }),
    })
  );
}

export async function removeModel(modelId: string): Promise<ModelRegistry> {
  return check<ModelRegistry>(
    await fetch(`${API_BASE}/models/remove`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model_id: modelId }),
    })
  );
}

export async function getModelHistory(modelId: string): Promise<import("../types/api").ModelChangelogEntry[]> {
  return check(await fetch(`${API_BASE}/models/${encodeURIComponent(modelId)}/history`));
}

export async function getHardwareCapabilities(): Promise<HardwareCapabilities> {
  return check<HardwareCapabilities>(await fetch(`${API_BASE}/hardware/capabilities`));
}

export async function startGenerateSong(payload: GenerateSongPayload): Promise<JobResponse> {
  return check<JobResponse>(
    await fetch(`${API_BASE}/generate-song`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

export async function exportProject(projectId: string, formats: string[], includeZip: boolean): Promise<ExportResponse> {
  return check<ExportResponse>(
    await fetch(`${API_BASE}/export-project`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project_id: projectId, formats, include_zip: includeZip }),
    })
  );
}

export async function ingestUrl(url: string, projectId?: string): Promise<UrlIngestResponse> {
  return check<UrlIngestResponse>(
    await fetch(`${API_BASE}/ingest-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, project_id: projectId }),
    })
  );
}

export async function getSettings(): Promise<AppSettings> {
  return check<AppSettings>(await fetch(`${API_BASE}/settings`));
}

export async function updateSettings(settings: AppSettings): Promise<AppSettings> {
  return check<AppSettings>(
    await fetch(`${API_BASE}/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    })
  );
}

export async function exportStems(
  projectId: string,
  stemIds: string[],
  destinationFolder: string
): Promise<StemExportResponse> {
  return check<StemExportResponse>(
    await fetch(`${API_BASE}/projects/${encodeURIComponent(projectId)}/stems/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stem_ids: stemIds, destination_folder: destinationFolder }),
    })
  );
}

export async function updateProject(
  projectId: string,
  changes: Record<string, unknown>
): Promise<ProjectDetail> {
  return check<ProjectDetail>(
    await fetch(`${API_BASE}/projects/${encodeURIComponent(projectId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(changes),
    })
  );
}

export async function updateProjectTimeline(
  projectId: string,
  timeline: TimelineSection[]
): Promise<ProjectDetail> {
  return updateProject(projectId, { timeline });
}

export async function updateProjectLyrics(
  projectId: string,
  lyrics: string
): Promise<ProjectDetail> {
  return updateProject(projectId, { lyrics });
}

export async function getMixFiles(projectId: string): Promise<MixFileInfo[]> {
  return check<MixFileInfo[]>(
    await fetch(`${API_BASE}/projects/${encodeURIComponent(projectId)}/mix`)
  );
}

export function getMixAudioUrl(projectId: string, fileName: string): string {
  return `${API_BASE}/projects/${encodeURIComponent(projectId)}/mix/${encodeURIComponent(fileName)}`;
}
