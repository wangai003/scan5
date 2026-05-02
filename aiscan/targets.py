from __future__ import annotations

from pathlib import Path

from aiscan.models import ScanTarget


def _is_binary(data: bytes) -> bool:
    return b"\x00" in data


def load_targets(
    paths: list[str],
    inline_text: str | None,
    from_stdin: bool,
    stdin_text: str,
    scan_binary: bool,
) -> tuple[ScanTarget, ...]:
    targets: list[ScanTarget] = []

    if inline_text is not None:
        targets.append(ScanTarget(source="<inline>", content=inline_text))

    if from_stdin:
        targets.append(ScanTarget(source="<stdin>", content=stdin_text))

    file_paths: list[Path] = []
    for raw in paths:
        path = Path(raw)
        if not path.exists():
            raise ValueError(f"Path does not exist: {raw}")
        if path.is_file():
            file_paths.append(path)
            continue
        if path.is_dir():
            file_paths.extend(sorted(item for item in path.rglob("*") if item.is_file()))
            continue
        raise ValueError(f"Unsupported path type: {raw}")

    file_paths = sorted(set(file_paths))
    for file_path in file_paths:
        raw_data = file_path.read_bytes()
        if _is_binary(raw_data) and not scan_binary:
            continue
        text = raw_data.decode("utf-8", errors="replace")
        targets.append(ScanTarget(source=str(file_path), content=text))

    # Keep deterministic ordering regardless of input order.
    targets.sort(key=lambda item: item.source)
    return tuple(targets)
