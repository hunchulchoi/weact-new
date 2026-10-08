#!/usr/bin/env python3
"""Pin-fetch Deque axe-core axe.min.js from npm registry (primary).

Writes cache under artifacts/accessibility/axe-core-<ver>/ (gitignored).
Verifies tarball + axe.min.js sha256 against PROVENANCE.json.
No runtime CDN. No secrets printed.
"""
from __future__ import annotations

import hashlib
import io
import json
import pathlib
import sys
import tarfile
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[2]
PROVENANCE = pathlib.Path(__file__).resolve().parent / "PROVENANCE.json"
CACHE_ROOT = ROOT / "artifacts" / "accessibility"


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load_provenance() -> dict:
    return json.loads(PROVENANCE.read_text(encoding="utf-8"))


def cache_paths(version: str) -> tuple[pathlib.Path, pathlib.Path]:
    directory = CACHE_ROOT / f"axe-core-{version}"
    return directory, directory / "axe.min.js"


def ensure_axe(force: bool = False) -> pathlib.Path:
    meta = load_provenance()
    version = meta["version"]
    directory, axe_path = cache_paths(version)
    directory.mkdir(parents=True, exist_ok=True)

    if axe_path.is_file() and not force:
        digest = _sha256(axe_path.read_bytes())
        if digest == meta["axe_min_js_sha256"]:
            return axe_path
        axe_path.unlink()

    url = meta["tarball_url"]
    req = urllib.request.Request(url, headers={"User-Agent": "weact-a11y-pin/1.0"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        tarball = resp.read()
    tarball_digest = _sha256(tarball)
    if tarball_digest != meta["tarball_sha256"]:
        raise SystemExit(
            "axe tarball sha256 mismatch: got {} expected {}".format(
                tarball_digest, meta["tarball_sha256"]
            )
        )

    with tarfile.open(fileobj=io.BytesIO(tarball), mode="r:gz") as tf:
        member = tf.getmember(meta["member"])
        raw = tf.extractfile(member).read()
    axe_digest = _sha256(raw)
    if axe_digest != meta["axe_min_js_sha256"]:
        raise SystemExit(
            "axe.min.js sha256 mismatch: got {} expected {}".format(
                axe_digest, meta["axe_min_js_sha256"]
            )
        )
    axe_path.write_bytes(raw)
    (directory / "SOURCE.txt").write_text(
        "package={}\nversion={}\nurl={}\ntarball_sha256={}\naxe_min_sha256={}\n".format(
            meta["package"],
            version,
            url,
            tarball_digest,
            axe_digest,
        ),
        encoding="utf-8",
    )
    return axe_path


def main(argv: list[str]) -> int:
    force = "--force" in argv
    path = ensure_axe(force=force)
    print("axe_ready path={} sha256={}".format(path, _sha256(path.read_bytes())))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
