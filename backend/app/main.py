import json
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from app.core.config import PROJECTS_DIR
from app.models.schemas import (
    AnalyzeSongRequest,
    AnalysisResult,
    AnalyzeUrlRequest,
    AppSettings,
    CreateProjectRequest,
    DawImportRequest,
    DawInfo,
    ExportProjectRequest,
    GenerateSongRequest,
    HardwareCapabilitiesResponse,
    JobCreateResponse,
    JobStatusResponse,
    ModelDeleteRequest,
    ModelImportRequest,
    MixerSettingsUpdateRequest,
    ModelRegistryResponse,
    StemExportRequest,
    StemExportResponse,
    ModelSelectRequest,
    OpenInDawRequest,
    OpenInDawResponse,
    ProjectSummary,
    SeparateStemsRequest,
    SeparateStemsResponse,
    StemFileInfo,
    UrlIngestRequest,
)
from app.services.analysis_service import analyze_audio, analyze_audio_with_progress
from app.services.daw_service import detect_daws, get_daw_export_template, list_daw_export_templates, open_in_daw_or_folder
from app.services.daw_import_service import import_daw_project
from app.services.export_service import export_project_bundle
from app.services.generation_service import generate_song_plan
from app.services.ingest_service import download_audio_url, inspect_url
from app.services.job_service import job_store
from app.services.hardware_service import get_hardware_capabilities
from app.services.model_service import get_registry, get_model_history, import_model, remove_model, select_model
from app.services.project_service import (
    append_job_history,
    create_project,
    get_project,
    list_projects,
    list_stem_files,
    update_mixer_settings,
    update_project,
)
from app.services.settings_service import get_settings, update_settings
from app.services.stem_service import DEMUCS_MODELS, separate_stems, separate_stems_with_progress

app = FastAPI(title="Gandharva Local Engine", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "timestamp": datetime.now(timezone.utc).isoformat()}


@app.get("/diagnostics")
def diagnostics() -> dict:
    """Detailed backend diagnostics: platform, versions, paths, and service health."""
    import importlib
    import platform
    import sys

    from app.core.config import MODELS_DIR, PROJECTS_DIR, ROOT_DIR
    from app.services.hardware_service import get_hardware_capabilities
    from app.services.settings_service import get_settings

    # Library availability probes
    optional_libs: dict[str, bool] = {}
    for lib in ["librosa", "numpy", "scipy", "torch", "torchaudio", "demucs", "audiocraft"]:
        optional_libs[lib] = importlib.util.find_spec(lib) is not None

    # Project count
    try:
        project_count = sum(1 for p in PROJECTS_DIR.iterdir() if p.is_dir())
    except Exception:
        project_count = -1

    try:
        hw = get_hardware_capabilities()
    except Exception:
        hw = {}

    try:
        settings = get_settings()
    except Exception:
        settings = {}

    return {
        "status":           "ok",
        "timestamp":        datetime.now(timezone.utc).isoformat(),
        "python_version":   sys.version,
        "platform":         platform.platform(),
        "paths": {
            "root":     ROOT_DIR.as_posix(),
            "models":   MODELS_DIR.as_posix(),
            "projects": PROJECTS_DIR.as_posix(),
        },
        "project_count":    project_count,
        "optional_libs":    optional_libs,
        "hardware":         hw,
        "settings":         settings,
    }


@app.get("/projects", response_model=list[ProjectSummary])
def get_projects() -> list[dict]:
    return list_projects()


@app.post("/projects", response_model=ProjectSummary)
def post_projects(payload: CreateProjectRequest) -> dict:
    return create_project(payload.name)


@app.get("/projects/{project_id}")
def get_project_by_id(project_id: str) -> dict:
    try:
        return get_project(project_id)
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex


@app.put("/projects/{project_id}")
def put_project_by_id(project_id: str, changes: dict) -> dict:
    try:
        return update_project(project_id, changes)
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex


@app.get("/projects/{project_id}/stems", response_model=list[StemFileInfo])
def get_project_stems(project_id: str) -> list[dict]:
    try:
        return list_stem_files(project_id)
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex


@app.post("/projects/{project_id}/stems/export", response_model=StemExportResponse)
def export_stems(project_id: str, payload: StemExportRequest) -> dict:
    """Copy selected stems to a user-specified destination folder."""
    try:
        stem_files = list_stem_files(project_id)
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex

    dest = Path(payload.destination_folder).expanduser().resolve()
    try:
        dest.mkdir(parents=True, exist_ok=True)
    except OSError as ex:
        raise HTTPException(status_code=400, detail=f"Cannot create destination folder: {ex}") from ex

    # Build lookup: stem_id -> StemFileInfo
    stem_map = {s["stem_id"]: s for s in stem_files}
    ids_to_export = payload.stem_ids if payload.stem_ids else list(stem_map.keys())

    exported: list[str] = []
    skipped: list[str] = []

    import shutil
    for stem_id in ids_to_export:
        info = stem_map.get(stem_id)
        if not info:
            skipped.append(stem_id)
            continue
        src = Path(info["path"])
        if not src.exists():
            skipped.append(stem_id)
            continue
        dst_file = dest / src.name
        # Avoid overwriting with a counter suffix
        counter = 1
        while dst_file.exists():
            dst_file = dest / f"{src.stem}_{counter}{src.suffix}"
            counter += 1
        shutil.copy2(src, dst_file)
        exported.append(str(dst_file))

    return {"exported": exported, "skipped": skipped}


@app.get("/projects/{project_id}/stems/{filename}")
def get_stem_audio(project_id: str, filename: str) -> FileResponse:
    stem_dir = (PROJECTS_DIR / project_id / "stems").resolve()
    candidate = (stem_dir / filename).resolve()
    # Guard against path traversal
    if not str(candidate).startswith(str(stem_dir) + "/"):
        raise HTTPException(status_code=400, detail="Invalid filename")
    if not candidate.exists():
        raise HTTPException(status_code=404, detail="Stem file not found")
    media_type = "audio/wav" if filename.lower().endswith(".wav") else "audio/mpeg"
    return FileResponse(str(candidate), media_type=media_type)


@app.get("/projects/{project_id}/mix")
def get_mix_files(project_id: str) -> list[dict]:
    """List audio files in the project mix/ directory."""
    mix_dir = (PROJECTS_DIR / project_id / "mix").resolve()
    if not mix_dir.exists():
        return []
    audio_exts = {".wav", ".mp3", ".flac", ".aiff", ".ogg"}
    files = []
    for f in sorted(mix_dir.iterdir()):
        if f.is_file() and f.suffix.lower() in audio_exts:
            stat = f.stat()
            files.append({
                "file_name": f.name,
                "path": f.as_posix(),
                "size_bytes": stat.st_size,
                "updated_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
            })
    return files


@app.get("/projects/{project_id}/mix/{filename}")
def get_mix_audio(project_id: str, filename: str) -> FileResponse:
    """Serve a mix audio file for playback."""
    mix_dir = (PROJECTS_DIR / project_id / "mix").resolve()
    candidate = (mix_dir / filename).resolve()
    # Guard against path traversal
    if not str(candidate).startswith(str(mix_dir) + "/"):
        raise HTTPException(status_code=400, detail="Invalid filename")
    if not candidate.exists():
        raise HTTPException(status_code=404, detail="Mix file not found")
    suffix = candidate.suffix.lower()
    media_types = {".wav": "audio/wav", ".mp3": "audio/mpeg", ".flac": "audio/flac", ".ogg": "audio/ogg"}
    media_type = media_types.get(suffix, "audio/wav")
    return FileResponse(str(candidate), media_type=media_type)


@app.put("/projects/{project_id}/mixer-settings")
def put_project_mixer_settings(project_id: str, payload: MixerSettingsUpdateRequest) -> dict:
    try:
        return update_mixer_settings(project_id, payload.channels, payload.selected_stem_id)
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex


@app.post("/generate-song")
def generate_song(payload: GenerateSongRequest) -> dict:
    def on_complete(job) -> None:
        append_job_history(
            payload.project_id,
            {
                "job_id": job.id,
                "type": job.type,
                "status": job.status,
                "message": job.message,
                "progress": job.progress,
                "created_at": job.created_at.isoformat(),
                "updated_at": job.updated_at.isoformat(),
                "error": job.error,
            },
        )

    def run(progress, cancel_event) -> dict:
        result = generate_song_plan(payload.model_dump(), progress, cancel_event)
        project = get_project(payload.project_id)
        timeline = result.get("sections", [])
        update_project(
            payload.project_id,
            {
                "prompt": payload.prompt,
                "lyrics": payload.lyrics or project.get("lyrics", ""),
                "selected_raga": payload.raga or "",
                "selected_tala": payload.tala or "",
                "selected_genre": payload.genre,
                "model_used": payload.model_id or "",
                "generation_settings": payload.model_dump(),
                "timeline": timeline,
            },
        )
        return result

    job = job_store.create("generate-song", run, on_complete=on_complete)
    append_job_history(
        payload.project_id,
        {
            "job_id": job.id,
            "type": job.type,
            "status": job.status,
            "message": "submitted",
            "progress": 0.0,
            "created_at": job.created_at.isoformat(),
            "updated_at": job.updated_at.isoformat(),
            "error": None,
        },
    )
    return {
        "job_id": job.id,
        "status": job.status,
    }


@app.post("/analyze-song", response_model=AnalysisResult)
def post_analyze_song(payload: AnalyzeSongRequest) -> dict:
    try:
        result = analyze_audio(payload.file_path)
        update_project(payload.project_id, {"analysis_result": result})
        analysis_dir = PROJECTS_DIR / payload.project_id / "analysis"
        analysis_dir.mkdir(parents=True, exist_ok=True)
        ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        (analysis_dir / f"analysis_{ts}.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
        return result
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex
    except Exception as ex:
        raise HTTPException(status_code=400, detail=f"analysis_failed: {ex}") from ex


@app.get("/demucs-models")
def get_demucs_models() -> list[dict]:
    """Return the list of available Demucs separation models."""
    return DEMUCS_MODELS


@app.post("/separate-stems", response_model=SeparateStemsResponse)
def post_separate_stems(payload: SeparateStemsRequest) -> dict:
    try:
        stems_dir = PROJECTS_DIR / payload.project_id / "stems"
        final_dir = separate_stems(payload.file_path, stems_dir, payload.compute_mode, payload.model_name)
        return {"stems_path": final_dir.as_posix()}
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex
    except Exception as ex:
        raise HTTPException(status_code=400, detail=f"stem_separation_failed: {ex}") from ex


@app.post("/export-project")
def export_project(payload: ExportProjectRequest) -> dict:
    try:
        result = export_project_bundle(payload.project_id, payload.formats, payload.include_zip)
        project = get_project(payload.project_id)
        history = project.get("export_history", [])
        history.append(result)
        update_project(payload.project_id, {"export_history": history})
        return result
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex


@app.post("/ingest-url")
def ingest_url(payload: UrlIngestRequest) -> dict:
    try:
        result = inspect_url(payload.url)
        if payload.project_id:
            project = get_project(payload.project_id)
            refs = project.get("source_urls", [])
            refs.append(result)
            update_project(payload.project_id, {"source_urls": refs})
        return result
    except ValueError as ex:
        raise HTTPException(status_code=400, detail=str(ex)) from ex


@app.post("/jobs/analyze-url", response_model=JobCreateResponse)
def start_analyze_url_job(payload: AnalyzeUrlRequest) -> dict:
    """Download a direct audio URL (user-owned files only) then run full analysis."""
    # Policy check before queueing — fail fast for blocked hosts.
    try:
        policy = inspect_url(payload.url)
    except ValueError as ex:
        raise HTTPException(status_code=400, detail=str(ex)) from ex
    if not policy["policy"]["download_allowed"]:
        raise HTTPException(
            status_code=403,
            detail=policy["policy"]["note"],
        )

    def on_complete(job) -> None:
        append_job_history(
            payload.project_id,
            {
                "job_id": job.id,
                "type": job.type,
                "status": job.status,
                "message": job.message,
                "progress": job.progress,
                "created_at": job.created_at.isoformat(),
                "updated_at": job.updated_at.isoformat(),
                "error": job.error,
            },
        )

    def run(progress, cancel_event) -> dict:
        progress(0.05, "checking policy")
        if cancel_event.is_set():
            raise RuntimeError("cancelled")

        download_dir = PROJECTS_DIR / payload.project_id / "analysis" / "url_downloads"
        progress(0.15, "downloading audio")
        local_path = download_audio_url(payload.url, download_dir)

        if cancel_event.is_set():
            raise RuntimeError("cancelled")

        from app.services.analysis_service import analyze_audio_with_progress
        result = analyze_audio_with_progress(local_path.as_posix(), progress, cancel_event)

        # Persist to project
        update_project(payload.project_id, {"analysis_result": result})
        analysis_dir = PROJECTS_DIR / payload.project_id / "analysis"
        analysis_dir.mkdir(parents=True, exist_ok=True)
        ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        import json as _json
        (analysis_dir / f"analysis_url_{ts}.json").write_text(_json.dumps(result, indent=2), encoding="utf-8")
        return result

    try:
        job = job_store.create("analyze-url", run, on_complete=on_complete)
        append_job_history(
            payload.project_id,
            {
                "job_id": job.id,
                "type": job.type,
                "status": job.status,
                "message": job.message,
                "progress": job.progress,
                "created_at": job.created_at.isoformat(),
                "updated_at": job.updated_at.isoformat(),
                "error": job.error,
            },
        )
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex

    return {"job_id": job.id, "status": job.status}


@app.get("/settings", response_model=AppSettings)
def get_app_settings() -> dict:
    return get_settings()


@app.put("/settings", response_model=AppSettings)
def put_app_settings(payload: AppSettings) -> dict:
    return update_settings(payload.model_dump())


@app.get("/models")
def get_models() -> dict:
    return get_registry()


@app.post("/models/import", response_model=ModelRegistryResponse)
def import_model_endpoint(payload: ModelImportRequest) -> dict:
    return import_model(payload.model_dump())


@app.post("/models/select", response_model=ModelRegistryResponse)
def select_model_endpoint(payload: ModelSelectRequest) -> dict:
    try:
        return select_model(payload.purpose, payload.model_id)
    except ValueError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex


@app.post("/models/remove", response_model=ModelRegistryResponse)
def remove_model_endpoint(payload: ModelDeleteRequest) -> dict:
    return remove_model(payload.model_id)


@app.get("/models/{model_id}/history")
def get_model_history_endpoint(model_id: str) -> list:
    return get_model_history(model_id)


@app.post("/jobs/analyze", response_model=JobCreateResponse)
def post_job_analyze(payload: AnalyzeSongRequest) -> dict:
    def on_complete(job) -> None:
        append_job_history(
            payload.project_id,
            {
                "job_id": job.id,
                "type": job.type,
                "status": job.status,
                "message": job.message,
                "progress": job.progress,
                "created_at": job.created_at.isoformat(),
                "updated_at": job.updated_at.isoformat(),
                "error": job.error,
            },
        )

    def run(progress, cancel_event) -> dict:
        result = analyze_audio_with_progress(payload.file_path, progress, cancel_event)
        update_project(payload.project_id, {"analysis_result": result})
        analysis_dir = PROJECTS_DIR / payload.project_id / "analysis"
        analysis_dir.mkdir(parents=True, exist_ok=True)
        ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        (analysis_dir / f"analysis_{ts}.json").write_text(json.dumps(result, indent=2), encoding="utf-8")
        return result

    job = job_store.create("analyze-song", run, on_complete=on_complete)
    append_job_history(
        payload.project_id,
        {
            "job_id": job.id,
            "type": job.type,
            "status": job.status,
            "message": "submitted",
            "progress": 0.0,
            "created_at": job.created_at.isoformat(),
            "updated_at": job.updated_at.isoformat(),
            "error": None,
        },
    )
    return {"job_id": job.id, "status": job.status}


@app.post("/jobs/separate-stems", response_model=JobCreateResponse)
def post_job_stems(payload: SeparateStemsRequest) -> dict:
    def on_complete(job) -> None:
        append_job_history(
            payload.project_id,
            {
                "job_id": job.id,
                "type": job.type,
                "status": job.status,
                "message": job.message,
                "progress": job.progress,
                "created_at": job.created_at.isoformat(),
                "updated_at": job.updated_at.isoformat(),
                "error": job.error,
            },
        )

    def run(progress, cancel_event) -> dict:
        stems_dir = PROJECTS_DIR / payload.project_id / "stems"
        final_dir = separate_stems_with_progress(payload.file_path, stems_dir, progress, cancel_event, payload.compute_mode, payload.model_name)
        return {"stems_path": final_dir.as_posix()}

    job = job_store.create("separate-stems", run, on_complete=on_complete)
    append_job_history(
        payload.project_id,
        {
            "job_id": job.id,
            "type": job.type,
            "status": job.status,
            "message": "submitted",
            "progress": 0.0,
            "created_at": job.created_at.isoformat(),
            "updated_at": job.updated_at.isoformat(),
            "error": None,
        },
    )
    return {"job_id": job.id, "status": job.status}


@app.get("/jobs/{job_id}", response_model=JobStatusResponse)
def get_job_status(job_id: str) -> dict:
    job = job_store.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {
        "id": job.id,
        "type": job.type,
        "status": job.status,
        "progress": job.progress,
        "message": job.message,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
        "result": job.result,
        "error": job.error,
    }


@app.post("/jobs/{job_id}/cancel", response_model=JobStatusResponse)
def cancel_job(job_id: str) -> dict:
    job = job_store.cancel(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return {
        "id": job.id,
        "type": job.type,
        "status": job.status,
        "progress": job.progress,
        "message": job.message,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
        "result": job.result,
        "error": job.error,
    }


@app.get("/daws/detect", response_model=list[DawInfo])
def get_daws_detect() -> list[dict]:
    return detect_daws()


@app.post("/daws/import-project")
def post_daw_import_project(payload: DawImportRequest) -> dict:
    """Parse a DAW project file (.als / .rpp / .logicx) and return track/clip data."""
    try:
        result = import_daw_project(payload.file_path)
        if payload.project_id:
            update_project(payload.project_id, {"daw_import": result})
        return result
    except ValueError as ex:
        raise HTTPException(status_code=400, detail=str(ex)) from ex
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex


@app.get("/hardware/capabilities", response_model=HardwareCapabilitiesResponse)
def get_hardware() -> dict:
    return get_hardware_capabilities()


@app.post("/open-in-daw", response_model=OpenInDawResponse)
def post_open_in_daw(payload: OpenInDawRequest) -> dict:
    try:
        status = open_in_daw_or_folder(payload.daw_name, payload.folder_path)
        return {"status": status}
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex)) from ex
    except Exception as ex:
        raise HTTPException(status_code=400, detail=f"open_in_daw_failed: {ex}") from ex


@app.get("/daw/export-templates")
def get_all_daw_templates() -> list:
    return list_daw_export_templates()


@app.get("/daw/export-templates/{daw_name}")
def get_daw_template(daw_name: str) -> dict:
    return get_daw_export_template(daw_name)


@app.post("/projects/{project_id}/export")
def export_project_v2(project_id: str) -> dict:
    project_path = Path(PROJECTS_DIR / project_id)
    if not project_path.exists():
        raise HTTPException(status_code=404, detail="Project not found")
    return {"status": "ok", "export_path": project_path.as_posix()}
