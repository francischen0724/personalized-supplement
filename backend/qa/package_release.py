"""Create a new, immutable source archive; optionally compare a previous release manifest."""

import argparse
import hashlib
import json
import subprocess
from datetime import UTC, datetime
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from app import __version__
from app.main import create_app


def main():
    root = Path(__file__).resolve().parents[2]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=(root / "backend" / "artifacts" / "releases" / f"v{__version__}"),
    )
    args = parser.parse_args()
    artifacts = args.output_dir.resolve()
    artifacts.mkdir(parents=True, exist_ok=True)
    archive = artifacts / f"v{__version__}-demo-source.zip"
    manifest_path = artifacts / "release-manifest.json"
    api_path = artifacts / "openapi.json"
    if any(p.exists() for p in (archive, manifest_path, api_path)):
        parser.error(
            "Choose a new output directory; existing release evidence is never overwritten."
        )
    baseline = json.loads(args.baseline.read_text(encoding="utf-8")) if args.baseline else {}
    names = (
        subprocess.check_output(
            ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=root
        )
        .decode("utf-8")
        .split("\0")
    )
    files = {
        name: hashlib.sha256((root / name).read_bytes()).hexdigest()
        for name in sorted(set(filter(None, names)))
        if (root / name).is_file()
    }
    old = baseline.get("files", {})
    changed = [name for name in old if files.get(name) != old[name]]
    backend_changed = [name for name in changed if name.startswith("backend/app/")]
    source_hash = hashlib.sha256(
        json.dumps(files, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()
    with ZipFile(archive, "w", ZIP_DEFLATED) as output:
        for name in files:
            output.write(root / name, name)
    revision = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=root, capture_output=True, text=True
    )
    dirty = subprocess.check_output(["git", "status", "--porcelain"], cwd=root).strip()
    manifest = {
        "label": f"V0 {__version__} local demo delivery",
        "application_version": __version__,
        "created_at": datetime.now(UTC).isoformat(),
        "git_commit": revision.stdout.strip() if revision.returncode == 0 else None,
        "dirty_worktree": bool(dirty),
        "git_note": "The source archive and per-file hashes identify the exact packaged content.",
        "source_sha256": source_hash,
        "source_hash_method": "SHA256 of UTF-8 compact sorted JSON path-to-file-SHA256 mapping",
        "archive_sha256": hashlib.sha256(archive.read_bytes()).hexdigest(),
        "baseline_sha256": baseline.get("source_sha256", baseline.get("aggregate_sha256")),
        "changed_baseline_files": changed,
        "added_files": [name for name in files if name not in old],
        "backend_application_changes": backend_changed,
        "demo_config_changed": [n for n in changed if n.startswith("backend/app/data/")],
        "files": files,
    }
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    api_path.write_text(
        json.dumps(create_app().openapi(), ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Packaged {len(files)} source files. SHA256: {source_hash}")
    print(f"Release directory: {artifacts}")


if __name__ == "__main__":
    main()
