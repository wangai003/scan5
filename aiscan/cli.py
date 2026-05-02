from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from aiscan.config import load_plugins_from_config
from aiscan.engine import Scanner
from aiscan.models import ScanResult, Severity
from aiscan.targets import load_targets


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="scan5",
        description="AI security scanner for prompt injection, data exposure, key leaks, and unsafe output handling.",
    )
    parser.add_argument("paths", nargs="*", help="File or directory paths to scan")
    parser.add_argument("--text", help="Inline text to scan")
    parser.add_argument("--stdin", action="store_true", help="Read additional content from standard input")
    parser.add_argument(
        "--config",
        help="Path to JSON config with plugin settings and rule overrides",
    )
    parser.add_argument(
        "--format",
        choices=["json", "table"],
        default="table",
        help="Output format",
    )
    parser.add_argument(
        "--fail-on",
        choices=["low", "medium", "high", "critical", "none"],
        default="high",
        help="Exit with code 1 when findings at or above this severity are present",
    )
    parser.add_argument(
        "--scan-binary",
        action="store_true",
        help="Include binary files by decoding them with utf-8 replacement",
    )
    return parser


def _max_severity(results: tuple[ScanResult, ...]) -> Severity | None:
    current: Severity | None = None
    for result in results:
        for finding in result.findings:
            if current is None or finding.severity > current:
                current = finding.severity
    return current


def _render_table(results: tuple[ScanResult, ...]) -> str:
    lines: list[str] = []
    total = 0
    for result in results:
        lines.append(f"Target: {result.target.source}")
        if not result.findings:
            lines.append("  No findings")
            continue
        for finding in result.findings:
            total += 1
            lines.append(
                "  "
                + f"[{finding.severity.as_str().upper()}] "
                + f"{finding.plugin_id}:{finding.rule_id} "
                + f"{finding.message} "
                + f"(offset={finding.start}-{finding.end})"
            )
    lines.append(f"Total findings: {total}")
    return "\n".join(lines)


def _render_json(results: tuple[ScanResult, ...]) -> str:
    payload = {
        "results": [result.to_dict() for result in results],
    }
    return json.dumps(payload, indent=2, sort_keys=True)


def _determine_exit_code(results: tuple[ScanResult, ...], threshold: str) -> int:
    if threshold == "none":
        return 0
    max_found = _max_severity(results)
    if max_found is None:
        return 0
    return 1 if max_found >= Severity.from_str(threshold) else 0


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    stdin_text = ""
    if args.stdin:
        stdin_text = sys.stdin.read()

    config_path = Path(args.config) if args.config else None

    try:
        plugins = load_plugins_from_config(config_path)
        scanner = Scanner(plugins=plugins)
        targets = load_targets(
            paths=args.paths,
            inline_text=args.text,
            from_stdin=args.stdin,
            stdin_text=stdin_text,
            scan_binary=args.scan_binary,
        )
        if not targets:
            raise ValueError("No scan targets provided. Supply paths, --text, or --stdin.")

        results = scanner.scan_targets(targets)
    except ValueError as exc:
        print(f"Configuration error: {exc}", file=sys.stderr)
        return 2

    if args.format == "json":
        print(_render_json(results))
    else:
        print(_render_table(results))

    return _determine_exit_code(results, args.fail_on)
