#!/usr/bin/env python3
"""
HIVE Knowledge Lookup
Searches incidents, squad memory, CLAUDE.md lessons (section 9) and docs/PLAN.md files for relevant context.
Run before sensitive operations: deploy, DNS, database changes, integrations.

Usage:
  python hive/_core/lookup.py "deploy vercel"
  python hive/_core/lookup.py "auth" --source incidents
  python hive/_core/lookup.py "database" --source licoes --since 2026-01-01
  python hive/_core/lookup.py "webhook" --json --top 5
"""

import argparse
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).parent.parent


def rel(path: Path) -> str:
    base = REPO_ROOT.parent  # raiz do projeto (hive/ fica dentro dela)
    try:
        return str(path.relative_to(base))
    except ValueError:
        return str(path)


def search_files(directories: list[Path], keywords: list[str], since: str | None = None) -> list[dict]:
    results = []
    since_dt = None
    if since:
        try:
            since_dt = datetime.fromisoformat(since).replace(tzinfo=timezone.utc)
        except ValueError:
            print(f"Warning: invalid --since date '{since}', ignoring", file=sys.stderr)

    for directory in directories:
        if not directory.exists():
            continue
        paths = [directory] if directory.is_file() else directory.rglob("*.md")
        for path in paths:
            try:
                content = path.read_text(encoding="utf-8", errors="replace")
            except Exception:
                continue

            if since_dt:
                mtime = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc)
                if mtime < since_dt:
                    continue

            content_lower = content.lower()
            matched_keywords = [kw for kw in keywords if kw.lower() in content_lower]
            if not matched_keywords:
                continue

            # Extract first meaningful excerpt (up to 300 chars around first match)
            first_kw = matched_keywords[0].lower()
            idx = content_lower.find(first_kw)
            start = max(0, idx - 100)
            end = min(len(content), idx + 200)
            excerpt = content[start:end].strip().replace("\n", " ")

            results.append({
                "file": rel(path),
                "matched": matched_keywords,
                "excerpt": excerpt,
                "modified": datetime.fromtimestamp(path.stat().st_mtime).strftime("%Y-%m-%d"),
            })

    # Sort by modification date descending
    results.sort(key=lambda x: x["modified"], reverse=True)
    return results


def get_directories(source: str | None) -> list[Path]:
    squads_root = REPO_ROOT / "squads"
    project = REPO_ROOT.parent
    squad_mem = (
        [squads_root / sq / "memory"
         for sq in os.listdir(squads_root)
         if (squads_root / sq / "memory").exists()]
        if squads_root.exists() else []
    )
    all_sources = {
        "incidents": [REPO_ROOT / "incidents"],
        "memory": squad_mem,
        "licoes": [project / "CLAUDE.md", project / "docs" / "licoes-aprendidas-completo.md", project / "hive" / "squads"],
        "plano": [project / "docs" / "PLAN.md"],
    }
    if source and source in all_sources:
        return all_sources[source]
    # All sources
    dirs = []
    for d_list in all_sources.values():
        dirs.extend(d_list)
    return dirs


def main():
    parser = argparse.ArgumentParser(description="HIVE Knowledge Lookup")
    parser.add_argument("query", help="Search keywords (space-separated)")
    parser.add_argument("--source", choices=["incidents", "memory", "licoes", "plano"],
                        help="Limit search to one source")
    parser.add_argument("--since", help="Only files modified after this date (YYYY-MM-DD)")
    parser.add_argument("--top", type=int, default=10, help="Max results to show (default: 10)")
    parser.add_argument("--json", action="store_true", dest="json_out", help="Output as JSON")
    args = parser.parse_args()

    keywords = args.query.split()
    directories = get_directories(args.source)
    results = search_files(directories, keywords, args.since)
    results = results[: args.top]

    if args.json_out:
        print(json.dumps(results, indent=2, ensure_ascii=False))
        return

    if not results:
        print(f"No results for: {args.query}")
        return

    print(f"\nResults for '{args.query}' ({len(results)} found):\n")
    for r in results:
        print(f"  [{r['modified']}] {r['file']}")
        print(f"  Matched: {', '.join(r['matched'])}")
        print(f"  ...{r['excerpt']}...")
        print()


if __name__ == "__main__":
    main()
