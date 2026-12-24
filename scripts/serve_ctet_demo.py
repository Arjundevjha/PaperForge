#!/usr/bin/env python3
"""
Local Interactive Demo Server for CBSE CTET Ingestion Preview.

Serves `papers/ctet/` (including `demo.html` and 2x DPI PNG crops) on localhost
and provides a local `POST /api/explain` endpoint powered by Groq so you can
test round-based practice + detailed AI explanations locally BEFORE uploading
anything to Supabase Storage or ingesting into the live database.

Usage:
  python3 scripts/serve_ctet_demo.py --port 8765
"""

from __future__ import annotations

import argparse
import functools
import http.server
import json
import os
import re
import socketserver
import sys
from pathlib import Path
from typing import Any

import requests

ROOT_DIR = Path(__file__).resolve().parent.parent
CTET_DIR = ROOT_DIR / "papers" / "ctet"
CACHE_PATH = CTET_DIR / "ai_explanations_cache.json"
ENV_LOCAL = ROOT_DIR / ".env.local"
GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = os.environ.get("GROQ_MODEL", "openai/gpt-oss-120b")


def load_groq_key() -> str:
    if os.environ.get("GROQ_API_KEY"):
        return os.environ["GROQ_API_KEY"].strip().strip('"').strip("'")
    if ENV_LOCAL.exists():
        for line in ENV_LOCAL.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if line.startswith("GROQ_API_KEY="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return ""


def load_cache() -> dict[str, Any]:
    if CACHE_PATH.exists():
        try:
            return json.loads(CACHE_PATH.read_text(encoding="utf-8"))
        except Exception:
            return {}
    return {}


def save_cache(cache: dict[str, Any]) -> None:
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    CACHE_PATH.write_text(json.dumps(cache, indent=2, ensure_ascii=False), encoding="utf-8")


def normalize_spacing(text: str) -> str:
    """Fix common spacing glitches and unbalanced $ delimiters in LLM explanations."""
    if not text:
        return ""
    text = text.replace("\r\n", "\n").replace("\u202f", " ").replace("\u00a0", " ").strip()
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = re.sub(r"[ \t]+([,.;:?!])", r"\1", text)
    text = re.sub(r"[ \t]{2,}", " ", text)
    # Guard against unbalanced single $ delimiters so KaTeX never swallows prose
    cleaned_lines: list[str] = []
    for line in text.split("\n"):
        no_double = line.replace("$$", "")
        if no_double.count("$") % 2 == 1:
            # Close dangling math expression before the first semicolon/comma/period or strip last $
            idx = line.rfind("$")
            if idx != -1:
                tail = line[idx + 1 :]
                m_end = re.search(r"([,;.]|\s+[a-zA-Z]{2,})", tail)
                if m_end and m_end.start() > 0:
                    line = line[: idx + 1 + m_end.start()] + "$" + tail[m_end.start() :]
                else:
                    line = line[:idx] + line[idx + 1 :]
        cleaned_lines.append(line)
    return "\n".join(cleaned_lines)


def generate_ai_explanation(payload: dict[str, Any], api_key: str) -> dict[str, Any]:
    qid = str(payload.get("id") or "")
    cache = load_cache()
    if qid and qid in cache:
        return {**cache[qid], "cached": True}

    if not api_key:
        return {
            "summary": "GROQ_API_KEY is not configured in .env.local.",
            "steps": [],
            "whyOthersWrong": [],
            "takeaway": payload.get("fallbackExplanation") or "",
            "cached": False,
        }

    key_to_num = {"A": "1", "B": "2", "C": "3", "D": "4"}
    correct_key = str(payload.get("correctOption") or "A")
    correct_num = key_to_num.get(correct_key, correct_key)
    chosen_key = payload.get("chosenOption")
    chosen_num = key_to_num.get(str(chosen_key), "") if chosen_key else ""

    options = payload.get("options") or []
    options_text = "\n".join(
        f"({key_to_num.get(o.get('key', ''), o.get('key', ''))}) {o.get('text', '')}"
        for o in options
    )

    system_prompt = (
        "You are an expert CBSE CTET exam coach (Child Development & Pedagogy, Mathematics, "
        "EVS, Science, Social Studies, and English Pedagogy). "
        "Explain the official CBSE answer clearly, concisely, and accurately.\n"
        "Formatting rules (STRICT):\n"
        "- Return ONLY valid JSON matching this schema:\n"
        '  {"summary": string, "steps": string[], "whyOthersWrong": string[], "takeaway": string}\n'
        "- Use clean, properly spaced English sentences. No weird spaces before punctuation.\n"
        "- For any math expressions, fractions, powers, equations, or symbols, use standard LaTeX "
        "wrapped in single $...$ (inline) or $$...$$ (display), e.g., $2x + 3x + 4x = 9x$, $\\frac{3}{4}$, $27^3$.\n"
        "- Always refer to options as Option (1), Option (2), Option (3), Option (4) matching CBSE.\n"
        "- Keep `summary` to 1-2 crisp sentences stating why the official option is correct.\n"
        "- Keep `steps` to 2-4 concise bullet steps (especially worked steps for Math/Science or theory references for CDP).\n"
        "- Keep `whyOthersWrong` to 1 short line per distractor option.\n"
        "- Keep `takeaway` to 1 memorable exam tip."
    )

    user_prompt = (
        f"Exam: {payload.get('sourceCitation', 'CBSE CTET')}\n"
        f"Subject / Topic: {payload.get('subjectLabel', '')} — {payload.get('topic', '')}\n"
        f"Question:\n{payload.get('stem', '')}\n\n"
        f"Options:\n{options_text}\n\n"
        f"Official CBSE Final Answer Key: Option ({correct_num})\n"
        + (f"Candidate selected: Option ({chosen_num})\n" if chosen_num else "")
        + "\nGenerate the structured JSON explanation now."
    )

    resp = requests.post(
        GROQ_URL,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json={
            "model": GROQ_MODEL,
            "temperature": 0.2,
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": "ctet_explanation",
                    "strict": True,
                    "schema": {
                        "type": "object",
                        "properties": {
                            "summary": {"type": "string"},
                            "steps": {"type": "array", "items": {"type": "string"}},
                            "whyOthersWrong": {"type": "array", "items": {"type": "string"}},
                            "takeaway": {"type": "string"},
                        },
                        "required": ["summary", "steps", "whyOthersWrong", "takeaway"],
                        "additionalProperties": False,
                    },
                },
            },
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        },
        timeout=35,
    )
    resp.raise_for_status()
    content = resp.json()["choices"][0]["message"]["content"]
    parsed = json.loads(content)

    result = {
        "summary": normalize_spacing(str(parsed.get("summary") or "")),
        "steps": [normalize_spacing(str(s)) for s in (parsed.get("steps") or []) if str(s).strip()],
        "whyOthersWrong": [
            normalize_spacing(str(w)) for w in (parsed.get("whyOthersWrong") or []) if str(w).strip()
        ],
        "takeaway": normalize_spacing(str(parsed.get("takeaway") or "")),
    }

    if qid:
        cache[qid] = result
        save_cache(cache)

    return {**result, "cached": False}


class DemoHandler(http.server.SimpleHTTPRequestHandler):
    api_key: str = ""

    def do_GET(self) -> None:
        if self.path in ("/", "/index.html"):
            self.path = "/demo.html"
        super().do_GET()

    def do_POST(self) -> None:
        if self.path != "/api/explain":
            self.send_error(404, "Not Found")
            return

        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length > 0 else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8"))
            result = generate_ai_explanation(payload, self.api_key)
            body = json.dumps({"ok": True, "explanation": result}, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception as exc:
            body = json.dumps({"ok": False, "error": str(exc)}).encode("utf-8")
            self.send_response(500)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    def log_message(self, format: str, *args: Any) -> None:
        # Keep terminal logs concise
        sys.stderr.write(f"[demo] {self.address_string()} - {format % args}\n")


class ReusableTCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True


def main() -> int:
    parser = argparse.ArgumentParser(description="Serve local CTET demo with AI explanations.")
    parser.add_argument("--port", type=int, default=8765, help="Local port (default 8765)")
    args = parser.parse_args()

    api_key = load_groq_key()
    DemoHandler.api_key = api_key
    handler = functools.partial(DemoHandler, directory=str(CTET_DIR))

    with ReusableTCPServer(("127.0.0.1", args.port), handler) as httpd:
        print(f"PaperForge Local CTET Demo -> http://127.0.0.1:{args.port}/demo.html")
        print(f"AI Explanations (Groq): {'ENABLED' if api_key else 'DISABLED (no GROQ_API_KEY)'}")
        print("Zero Supabase Storage uploads / zero DB writes. Press Ctrl+C to stop.")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped local demo server.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
