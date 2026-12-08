#!/usr/bin/env python3
"""Bump the plugin version in manifest.json and package.json."""
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PLUGIN = ROOT / "com.ulanzi.YouTubeFlow.ulanziPlugin"
MANIFEST = PLUGIN / "manifest.json"
PACKAGE = PLUGIN / "package.json"

KINDS = {"major", "minor", "patch"}


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in KINDS:
        raise SystemExit("usage: bump-version.py major|minor|patch")

    kind = sys.argv[1]
    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    package = json.loads(PACKAGE.read_text(encoding="utf-8"))

    parts = [int(part) for part in manifest["Version"].split(".")]

    if kind == "major":
        parts = [parts[0] + 1, 0, 0]
    elif kind == "minor":
        parts = [parts[0], parts[1] + 1, 0]
    else:
        parts = [parts[0], parts[1], parts[2] + 1]

    version = ".".join(str(part) for part in parts)
    manifest["Version"] = version
    package["version"] = version

    MANIFEST.write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    PACKAGE.write_text(
        json.dumps(package, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )

    print(version)


if __name__ == "__main__":
    main()
