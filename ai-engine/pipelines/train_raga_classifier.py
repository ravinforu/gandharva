#!/usr/bin/env python3
"""Train a raga classifier from extracted features.

Usage:
    python train_raga_classifier.py --features features.npz --out-dir models/

Trains a sklearn gradient-boosted classifier (or falls back to random forest
if xgboost is absent) on the raga labels extracted by extract_features.py.

Output files written to --out-dir:
    raga_classifier.pkl      — serialised sklearn Pipeline
    raga_label_encoder.pkl   — serialised LabelEncoder
    raga_classifier_report.txt — per-class metrics

The trained classifier can be loaded and used in raga_tala_service.py as a
drop-in replacement for the cosine-similarity approach when a labelled dataset
is available.
"""

from __future__ import annotations

import argparse
import pickle
import sys
from pathlib import Path

import numpy as np


def _load_features(npz_path: Path) -> tuple[np.ndarray, np.ndarray]:
    data = np.load(npz_path, allow_pickle=True)
    X = data["X"].astype(np.float32)
    y_raw = data["y_raga"]
    # Filter out unlabelled samples
    mask = np.array([bool(label) for label in y_raw])
    if not mask.any():
        raise ValueError("No labelled raga samples found in the feature file.")
    return X[mask], y_raw[mask]


def train(features_path: Path, out_dir: Path) -> None:
    try:
        from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
        from sklearn.model_selection import StratifiedKFold, cross_val_score
        from sklearn.pipeline import Pipeline
        from sklearn.preprocessing import LabelEncoder, StandardScaler
        from sklearn.metrics import classification_report
    except ImportError:
        print("ERROR: scikit-learn is required. Install with: pip install scikit-learn", file=sys.stderr)
        sys.exit(1)

    print(f"Loading features from {features_path} …")
    X, y_raw = _load_features(features_path)

    le = LabelEncoder()
    y = le.fit_transform(y_raw)
    classes = le.classes_
    print(f"  {X.shape[0]} samples, {X.shape[1]} features, {len(classes)} raga classes")
    print(f"  Classes: {', '.join(classes)}")

    # Choose estimator: prefer GBT if sklearn version supports it well
    try:
        estimator = GradientBoostingClassifier(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.1,
            subsample=0.8,
            random_state=42,
        )
    except Exception:
        estimator = RandomForestClassifier(n_estimators=200, random_state=42, n_jobs=-1)

    pipe = Pipeline([
        ("scaler", StandardScaler()),
        ("clf",    estimator),
    ])

    # Cross-validation (graceful with small datasets)
    n_splits = min(5, min(np.bincount(y)))
    if n_splits >= 2:
        cv = StratifiedKFold(n_splits=n_splits, shuffle=True, random_state=42)
        scores = cross_val_score(pipe, X, y, cv=cv, scoring="accuracy")
        print(f"\n  {n_splits}-fold CV accuracy: {scores.mean():.3f} ± {scores.std():.3f}")
    else:
        print("  WARNING: too few samples per class for cross-validation; training on full set.")

    print("\nFitting final model …")
    pipe.fit(X, y)

    # Evaluation report on full training set (indicative only)
    y_pred = pipe.predict(X)
    report = classification_report(y, y_pred, target_names=classes, zero_division=0)
    print(report)

    out_dir.mkdir(parents=True, exist_ok=True)
    model_path = out_dir / "raga_classifier.pkl"
    le_path    = out_dir / "raga_label_encoder.pkl"
    report_path = out_dir / "raga_classifier_report.txt"

    with model_path.open("wb") as fh:
        pickle.dump(pipe, fh)
    with le_path.open("wb") as fh:
        pickle.dump(le, fh)
    report_path.write_text(report, encoding="utf-8")

    print(f"\nModel saved  → {model_path}")
    print(f"Encoder saved → {le_path}")
    print(f"Report saved  → {report_path}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Train Gandharva raga classifier.")
    parser.add_argument("--features", required=True, help="Path to features.npz from extract_features.py")
    parser.add_argument("--out-dir",  required=True, help="Directory to write model artefacts.")
    args = parser.parse_args()

    features_path = Path(args.features)
    if not features_path.exists():
        print(f"ERROR: features file not found: {features_path}", file=sys.stderr)
        return 1

    try:
        train(features_path, Path(args.out_dir))
    except Exception as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
