from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[3]
PROJECTS_DIR = ROOT_DIR / "projects"
MODELS_DIR = ROOT_DIR / "models"

PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
MODELS_DIR.mkdir(parents=True, exist_ok=True)
