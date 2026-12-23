#!/usr/bin/env python3
"""
Official CBSE CTET Question Paper & Final Answer Key Discovery + Downloader.

Crawls https://ctet.nic.in/archive/ and https://ctet.nic.in/previous-year-final-answer-key/
to catalog every official CBSE CTET question booklet and final answer key PDF,
and optionally downloads canonical sets into the gitignored `papers/ctet/` directory.

Usage:
  python3 scripts/fetch_ctet_papers.py --catalog
  python3 scripts/fetch_ctet_papers.py --download --cycles feb-2026,dec-2024,july-2024,january-2024
  python3 scripts/fetch_ctet_papers.py --download --cycles dec-2024 --all-sets
"""

from __future__ import annotations

import argparse
import html as html_lib
import json
import re
import sys
import zipfile
from pathlib import Path
from typing import Any

import requests

USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
ARCHIVE_URL = "https://ctet.nic.in/archive/"
ANSWER_KEY_URL = "https://ctet.nic.in/previous-year-final-answer-key/"
ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT_DIR / "papers" / "ctet"


def fetch_text(url: str, timeout: int = 30) -> str:
    resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=timeout)
    resp.raise_for_status()
    return resp.text


def extract_archive_cycles(archive_html: str) -> list[dict[str, str]]:
    """Extract (slug, title, url) for each Question Paper cycle page on ctet.nic.in/archive/."""
    pattern = re.compile(
        r'<a[^>]+href="(https://ctet\.nic\.in/question-paper-([^/"]+)/)"[^>]*>\s*([^<]+?)\s*</a>',
        re.IGNORECASE,
    )
    seen: set[str] = set()
    cycles: list[dict[str, str]] = []
    for match in pattern.finditer(archive_html):
        url, slug, title = match.group(1), match.group(2).strip(), html_lib.unescape(match.group(3)).strip()
        if slug in seen:
            continue
        seen.add(slug)
        cycles.append({"slug": slug, "title": title, "url": url})
    return cycles


def extract_row_content(page_html: str) -> str:
    """Slice out #row-content through </main> so nav/footer links are excluded."""
    start = page_html.find('id="row-content"')
    if start == -1:
        return page_html
    end = page_html.find("</main>", start)
    return page_html[start:end] if end != -1 else page_html[start:]


def normalize_drive_url(url: str) -> tuple[str, str | None]:
    """Return (direct_download_url, gdrive_file_id_or_None)."""
    m = re.search(r"drive\.google\.com/file/d/([a-zA-Z0-9_-]+)", url)
    if m:
        fid = m.group(1)
        return f"https://drive.google.com/uc?export=download&id={fid}", fid
    m2 = re.search(r"drive\.google\.com/open\?id=([a-zA-Z0-9_-]+)", url)
    if m2:
        fid = m2.group(1)
        return f"https://drive.google.com/uc?export=download&id={fid}", fid
    return url, None


def extract_cycle_papers(page_html: str) -> list[dict[str, Any]]:
    """Extract question paper links from a single cycle page."""
    body = extract_row_content(page_html)
    link_re = re.compile(r'<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', re.IGNORECASE | re.DOTALL)
    items: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for match in link_re.finditer(body):
        raw_url = html_lib.unescape(match.group(1)).strip()
        raw_label = re.sub(r"<[^>]+>", "", match.group(2))
        label = " ".join(html_lib.unescape(raw_label).split())
        if not raw_url.startswith("http"):
            continue
        if not any(tok in raw_url.lower() for tok in ("drive.google.com", ".pdf", ".zip", "s3waas.gov.in")):
            continue
        if raw_url in seen_urls:
            continue
        seen_urls.add(raw_url)
        download_url, gdrive_id = normalize_drive_url(raw_url)
        paper_code = infer_paper_code(label)
        items.append(
            {
                "label": label or raw_url.rsplit("/", 1)[-1],
                "paperCode": paper_code,
                "sourceUrl": raw_url,
                "downloadUrl": download_url,
                "gdriveId": gdrive_id,
            }
        )
    return items


def infer_paper_code(label: str) -> str:
    low = label.lower()
    if re.search(r"(?:^|[^a-z0-9])(paper[\s_-]*1|p[\s_-]*1|paper[\s_-]*i)(?:[^a-z0-9]|$)", low):
        return "PAPER_1"
    if re.search(r"(?:^|[^a-z0-9])(paper[\s_-]*2|p[\s_-]*2|paper[\s_-]*ii)(?:[^a-z0-9]|$)", low):
        return "PAPER_2"
    # Handle underscore-joined labels like paper1_set_H or p1_07Feb_Set-V.zip
    if re.search(r"(?:^|[^a-z0-9])(paper[\s_-]*1|p1)(?=[_\s.-]|$)", low):
        return "PAPER_1"
    if re.search(r"(?:^|[^a-z0-9])(paper[\s_-]*2|p2)(?=[_\s.-]|$)", low):
        return "PAPER_2"
    return "UNKNOWN"


def extract_answer_keys(keys_html: str) -> list[dict[str, Any]]:
    """Extract all official final answer key PDF entries from ctet.nic.in/previous-year-final-answer-key/."""
    row_re = re.compile(r"<tr[^>]*>(.*?)</tr>", re.IGNORECASE | re.DOTALL)
    link_re = re.compile(r'<a[^>]+href="(https://[^"]+\.pdf)"[^>]*>(.*?)</a>', re.IGNORECASE | re.DOTALL)
    year_re = re.compile(r"<td[^>]*>\s*(20\d{2})\s*</td>", re.IGNORECASE)

    keys: list[dict[str, Any]] = []
    seen: set[str] = set()
    for row_match in row_re.finditer(keys_html):
        row = row_match.group(1)
        m_link = link_re.search(row)
        if not m_link:
            continue
        url = html_lib.unescape(m_link.group(1)).strip()
        if url in seen:
            continue
        seen.add(url)
        title = " ".join(html_lib.unescape(re.sub(r"<[^>]+>", "", m_link.group(2))).split())
        m_year = year_re.search(row)
        year = int(m_year.group(1)) if m_year else None
        keys.append(
            {
                "title": title,
                "year": year,
                "paperCode": infer_paper_code(title),
                "url": url,
            }
        )
    return keys


def match_answer_keys_for_cycle(slug: str, answer_keys: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Match official answer keys to a cycle slug like 'dec-2024', 'feb-2026', 'august-2023'."""
    parts = slug.lower().split("-")
    if len(parts) < 2:
        return []
    month_token = parts[0][:3]  # feb, dec, jul, jan, aug
    year_full = parts[-1]       # 2026, 2024, 2023
    year_short = year_full[-2:] # 26, 24, 23

    matched: list[dict[str, Any]] = []
    for key in answer_keys:
        t = key["title"].lower()
        year_ok = (str(key.get("year") or "") == year_full) or (year_full in t) or (f"{month_token}{year_short}" in t)
        month_ok = month_token in t
        if year_ok and month_ok:
            matched.append(key)
    return matched


def build_catalog(limit_cycles: list[str] | None = None) -> dict[str, Any]:
    archive_html = fetch_text(ARCHIVE_URL)
    keys_html = fetch_text(ANSWER_KEY_URL)

    cycles = extract_archive_cycles(archive_html)
    answer_keys = extract_answer_keys(keys_html)

    enriched: list[dict[str, Any]] = []
    for cycle in cycles:
        if limit_cycles and cycle["slug"] not in limit_cycles:
            continue
        try:
            page_html = fetch_text(cycle["url"])
            papers = extract_cycle_papers(page_html)
        except Exception as exc:
            papers = []
            cycle["error"] = str(exc)

        enriched.append(
            {
                **cycle,
                "papers": papers,
                "answerKeys": match_answer_keys_for_cycle(cycle["slug"], answer_keys),
            }
        )

    return {
        "source": ARCHIVE_URL,
        "answerKeysSource": ANSWER_KEY_URL,
        "totalCycles": len(enriched),
        "totalAnswerKeys": len(answer_keys),
        "cycles": enriched,
        "allAnswerKeys": answer_keys,
    }


def select_canonical_papers(papers: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    CBSE publishes 4 shuffled sets (e.g. Set H, I, J, K) of the exact same 150 questions per shift.
    Pick 1 canonical set per (paperCode, shift/date bucket) to avoid downloading 4x duplicates.
    """
    selected: list[dict[str, Any]] = []
    seen_buckets: set[str] = set()
    for p in papers:
        label = re.sub(r"\.(pdf|zip)$", "", p["label"], flags=re.IGNORECASE)
        # Strip trailing set letter/code (e.g. "_set_H", "_Set-V", "Set A", "-M") to form shift bucket
        bucket = re.sub(r"[\s_-]*set[\s_-]*[a-z0-9]+$", "", label, flags=re.IGNORECASE).strip().lower()
        if not bucket:
            bucket = p["paperCode"]
        if bucket in seen_buckets:
            continue
        seen_buckets.add(bucket)
        selected.append(p)
    return selected


def safe_filename(name: str, default_ext: str = ".pdf") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "_", name).strip("_")
    if not cleaned.lower().endswith((".pdf", ".zip")):
        cleaned += default_ext
    return cleaned


def download_file(url: str, dest: Path, gdrive_id: str | None = None) -> tuple[bool, str, Path]:
    dest.parent.mkdir(parents=True, exist_ok=True)
    # Check both exact dest and .zip variant if already cached
    for candidate_path in (dest, dest.with_suffix(".zip")):
        if candidate_path.exists() and candidate_path.stat().st_size > 1024:
            header = candidate_path.read_bytes()[:5]
            if header.startswith((b"%PDF-", b"PK\x03\x04")):
                return True, f"cached ({candidate_path.stat().st_size // 1024} KB)", candidate_path

    # Handle Google Drive virus-scan confirmation for large PDFs/ZIPs if needed
    urls_to_try = [url]
    if gdrive_id:
        urls_to_try.append(f"https://drive.usercontent.google.com/download?id={gdrive_id}&export=download&confirm=t")

    last_err = ""
    for candidate_url in urls_to_try:
        try:
            resp = requests.get(
                candidate_url,
                headers={"User-Agent": USER_AGENT},
                timeout=90,
                allow_redirects=True,
            )
            resp.raise_for_status()
            data = resp.content
            if data.startswith(b"%PDF-"):
                final_dest = dest.with_suffix(".pdf")
                final_dest.write_bytes(data)
                return True, f"downloaded PDF ({len(data) // 1024} KB)", final_dest
            if data.startswith(b"PK\x03\x04"):
                final_dest = dest.with_suffix(".zip")
                final_dest.write_bytes(data)
                extract_dir = final_dest.parent / final_dest.stem
                extract_dir.mkdir(parents=True, exist_ok=True)
                with zipfile.ZipFile(final_dest, "r") as zf:
                    zf.extractall(extract_dir)
                    pdf_count = sum(1 for n in zf.namelist() if n.lower().endswith(".pdf"))
                return True, f"downloaded ZIP ({len(data) // 1024} KB, extracted {pdf_count} PDFs)", final_dest
            last_err = f"non-PDF/ZIP response ({len(data)} bytes, starts with {data[:30]!r})"
        except Exception as exc:
            last_err = str(exc)

    return False, f"FAILED: {last_err}", dest


def main() -> int:
    parser = argparse.ArgumentParser(description="Discover and download official CBSE CTET papers & answer keys.")
    parser.add_argument("--catalog", action="store_true", help="Fetch and save catalog to papers/ctet/catalog.json")
    parser.add_argument("--download", action="store_true", help="Download PDFs for selected cycles")
    parser.add_argument("--cycles", type=str, default="", help="Comma-separated cycle slugs (e.g. feb-2026,dec-2024)")
    parser.add_argument("--all-sets", action="store_true", help="Download all shuffled booklet sets instead of 1 canonical set per shift")
    args = parser.parse_args()

    cycle_filter = [c.strip() for c in args.cycles.split(",") if c.strip()] or None

    if not args.catalog and not args.download:
        args.catalog = True

    catalog = build_catalog(limit_cycles=cycle_filter)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    catalog_path = OUT_DIR / "catalog.json"
    if not cycle_filter or not catalog_path.exists():
        catalog_path.write_text(json.dumps(catalog, indent=2), encoding="utf-8")

    print(f"Cataloged {catalog['totalCycles']} cycles and {catalog['totalAnswerKeys']} official answer keys -> {catalog_path}")
    for c in catalog["cycles"]:
        p1 = sum(1 for p in c["papers"] if p["paperCode"] == "PAPER_1")
        p2 = sum(1 for p in c["papers"] if p["paperCode"] == "PAPER_2")
        other = len(c["papers"]) - p1 - p2
        print(
            f"  - {c['slug']:16s} | {c['title']:28s} | Papers: {len(c['papers']):2d} (P1={p1}, P2={p2}, other={other}) | Answer Keys: {len(c['answerKeys'])}"
        )

    if args.download:
        for c in catalog["cycles"]:
            cycle_dir = OUT_DIR / c["slug"]
            papers_to_get = c["papers"] if args.all_sets else select_canonical_papers(c["papers"])
            print(f"\nDownloading cycle: {c['slug']} ({len(papers_to_get)} paper(s), {len(c['answerKeys'])} answer key(s))")
            for p in papers_to_get:
                dest = cycle_dir / "questions" / safe_filename(p["label"])
                ok, msg, final_dest = download_file(p["downloadUrl"], dest, gdrive_id=p.get("gdriveId"))
                print(f"  [QP ] {p['label']:32s} -> {final_dest.name}: {msg}")
            for k in c["answerKeys"]:
                dest = cycle_dir / "answer_keys" / safe_filename(k["title"])
                ok, msg, final_dest = download_file(k["url"], dest)
                print(f"  [KEY] {k['title']:32s} -> {final_dest.name}: {msg}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
