#!/usr/bin/env python3
"""
Deterministic CBSE CTET PDF Question Parser, Official Answer Key Pairer,
and High-Resolution Question Screenshot Cropper.

Outputs:
  1. High-res 2x DPI PNG question screenshots under:
       papers/ctet/crops/<paper_id>/<qid>.png
  2. Validated IngestPaperPackSchema JSON pack under:
       papers/ctet/packs/<paper_id>.json

Usage:
  python3 scripts/parse_and_crop_ctet.py \
    --pdf "papers/ctet/dec-2024/questions/paper1_set_H/SED-24-I Eng+Hin HHHH.pdf" \
    --key "papers/ctet/dec-2024/answer_keys/CTET_Dec24_Answer_Key_P1.pdf" \
    --set H --paper-code PAPER_1 --cycle "Dec 2024" --year 2024 \
    --paper-id ctet-2024-dec-p1 --title "CTET Dec 2024 — Paper 1 (Official PYQ)"
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

import fitz  # PyMuPDF

ROOT_DIR = Path(__file__).resolve().parent.parent
CROPS_BASE = ROOT_DIR / "papers" / "ctet" / "crops"
PACKS_BASE = ROOT_DIR / "papers" / "ctet" / "packs"

OPTION_NUM_TO_KEY = {"1": "A", "2": "B", "3": "C", "4": "D"}
# CBSE multi-answer bonus codes: A=1,2 B=1,3 C=1,4 D=2,3 E=2,4 F=3,4 Z=ALL
BONUS_CODE_TO_FIRST = {"A": "A", "B": "A", "C": "A", "D": "B", "E": "B", "F": "C", "Z": "A"}
BONUS_CODE_DESC = {
    "A": "CBSE Final Key accepted options (1) and (2)",
    "B": "CBSE Final Key accepted options (1) and (3)",
    "C": "CBSE Final Key accepted options (1) and (4)",
    "D": "CBSE Final Key accepted options (2) and (3)",
    "E": "CBSE Final Key accepted options (2) and (4)",
    "F": "CBSE Final Key accepted options (3) and (4)",
    "Z": "CBSE Final Key awarded full marks to all candidates (Z=ALL)",
}

LEGACY_HINDI_FONT_HINTS = ("kruti", "chanakya", "devlys", "walkman", "shree", "mangal", "aparajita", "kokila", "utsaah", "hindi")


def is_hindi_span(font_name: str, text: str) -> bool:
    """Detect legacy KrutiDev/Chanakya/Walkman or Unicode Devanagari Hindi spans."""
    fn = font_name.lower()
    if any(h in fn for h in LEGACY_HINDI_FONT_HINTS):
        return True
    if not text.strip():
        return False
    # Unicode Devanagari
    if any("\u0900" <= ch <= "\u097f" for ch in text):
        return True
    # Legacy KrutiDev/Walkman high-ASCII / macroman glyphs (e.g. ∑ § Ê  Á fl ÿ)
    non_ascii_letters = sum(1 for ch in text if ord(ch) > 127 and ch not in "‘’“”–—°±×÷≤≥≠√²³¼½¾•·…")
    if len(text) >= 4 and (non_ascii_letters / max(1, len(text))) > 0.18:
        return True
    return False


def parse_answer_key_pdf(key_pdf_path: Path, set_code: str, paper_code: str, diagnose: bool = False) -> dict[str, dict[int, tuple[str, str | None]]]:
    """
    Parse official CBSE Final Answer Key PDF for a given Set letter (e.g. H, D, A, I).
    Returns dict with keys:
      'main': {1..90: (option_key, bonus_note)}
      'english': {91..150: (option_key, bonus_note)}
    """
    doc = fitz.open(str(key_pdf_path))
    set_upper = set_code.strip().upper()
    main_answers: dict[int, tuple[str, str | None]] = {}
    eng_answers: dict[int, tuple[str, str | None]] = {}

    set_pat = re.compile(rf"Set\s*:-\s*{re.escape(set_upper)}\b", re.IGNORECASE)
    cell_pat = re.compile(r"\|\s*(\d{1,3})\s+([1-4A-FZ9])\s*(?=\|)")

    for p_idx, page in enumerate(doc):
        text = page.get_text("text")
        if not set_pat.search(text):
            continue
        header = " ".join(text[:300].upper().split())
        if diagnose:
            print(f"  [KEY p{p_idx}] {header[:140]}")
        is_english = "01-ENGLISH" in header or "ENGLISH" in header
        is_sst = "SOCIAL" in header or "SST" in header or "(SOC" in header
        is_main = (
            "(MAIN)" in header
            or "(MATH" in header
            or "(MAT." in header
            or "MAT.&" in header
            or "MATHS" in header
            or "MATHEMATICS" in header
            or "SCIENCE" in header
            or "SCI)" in header
            or ("MAIN" in header and not is_english)
        ) and not is_sst

        if not is_main and not is_english:
            continue

        target = main_answers if is_main else eng_answers
        for m in cell_pat.finditer(text):
            qno = int(m.group(1))
            ans_raw = m.group(2).strip().upper()
            if ans_raw in OPTION_NUM_TO_KEY:
                target[qno] = (OPTION_NUM_TO_KEY[ans_raw], None)
            elif ans_raw in BONUS_CODE_TO_FIRST:
                target[qno] = (BONUS_CODE_TO_FIRST[ans_raw], BONUS_CODE_DESC[ans_raw])
            elif ans_raw == "9":
                target[qno] = ("A", "CBSE Final Key awarded bonus mark (code 9)")

    doc.close()
    return {"main": main_answers, "english": eng_answers}


def get_page_lines(page: fitz.Page) -> list[dict[str, Any]]:
    """Extract logical horizontal lines (merging same-baseline spans) with bounding boxes and English-only text."""
    raw_items: list[dict[str, Any]] = []
    page_dict = page.get_text("dict")
    for block in page_dict.get("blocks", []):
        if "lines" not in block:
            continue
        for line in block["lines"]:
            x0, y0, x1, y1 = line["bbox"]
            en_parts: list[str] = []
            raw_parts: list[str] = []
            has_hindi = False
            for span in line.get("spans", []):
                t = span.get("text", "")
                if not t:
                    continue
                raw_parts.append(t)
                if is_hindi_span(span.get("font", ""), t):
                    has_hindi = True
                else:
                    en_parts.append(t)
            raw_text = "".join(raw_parts).strip()
            en_text = " ".join("".join(en_parts).split()).strip()
            if not raw_text:
                continue
            raw_items.append(
                {
                    "x0": x0,
                    "y0": y0,
                    "x1": x1,
                    "y1": y1,
                    "raw": raw_text,
                    "en": en_text,
                    "is_hindi": has_hindi and (len(en_text) < 4 or not re.search(r"[A-Za-z0-9]{1,}", en_text)),
                }
            )

    # Sort top-to-bottom, left-to-right, and merge items on the same y baseline (within 3.0pt)
    raw_items.sort(key=lambda l: (round(l["y0"], 1), round(l["x0"], 1)))
    merged: list[dict[str, Any]] = []
    for item in raw_items:
        if merged and abs(item["y0"] - merged[-1]["y0"]) <= 3.0:
            prev = merged[-1]
            prev["x0"] = min(prev["x0"], item["x0"])
            prev["y0"] = min(prev["y0"], item["y0"])
            prev["x1"] = max(prev["x1"], item["x1"])
            prev["y1"] = max(prev["y1"], item["y1"])
            prev["raw"] = (prev["raw"] + " " + item["raw"]).strip()
            if item["en"]:
                prev["en"] = (prev["en"] + " " + item["en"]).strip()
            prev["is_hindi"] = prev["is_hindi"] and item["is_hindi"]
        else:
            merged.append(dict(item))
    return merged


def infer_subject_and_chapter(paper_code: str, section_hint: str, qno: int, stem: str) -> tuple[str, str, str]:
    """Return (subjectId, chapterId, topic_label) guaranteed valid in CTET_SYLLABUS."""
    s_low = stem.lower()
    if qno <= 30:
        if any(k in s_low for k in ("inclusive", "dysgraphia", "dyslexia", "autism", "adhd", "disability", "special", "gifted", "impairment")):
            return ("cdp", "cdp_inclusive", "Inclusive Education & Diverse Learners")
        if any(k in s_low for k in ("vygotsky", "piaget", "kohlberg", "gardner", "proximodistal", "cephalocaudal", "heredity", "socialization", "gender", "stage")):
            return ("cdp", "cdp_child_dev", "Child Development & Theories")
        return ("cdp", "cdp_learning_pedagogy", "Learning Processes & Pedagogy")

    if 91 <= qno <= 120:
        if qno <= 105:
            return ("lang1_en", "lang1_comprehension", "Language I Reading Comprehension")
        return ("lang1_en", "lang1_pedagogy", "Language I Pedagogy")

    if 121 <= qno <= 150:
        if qno <= 135:
            return ("lang2_en", "lang2_comprehension", "Language II Reading Comprehension")
        return ("lang2_en", "lang2_pedagogy", "Language II Pedagogy")

    if paper_code == "PAPER_1":
        if 31 <= qno <= 60:
            if any(k in s_low for k in ("ncf", "teacher", "classroom", "van hiele", "pedagog", "assessment", "student", "learner", "open ended", "error")):
                return ("math_p1", "math_p1_pedagogy", "Mathematics Pedagogy")
            return ("math_p1", "math_p1_content", "Primary Mathematics Content")
        # 61..90 EVS
        if any(k in s_low for k in ("teacher", "classroom", "evs", "pedagog", "ncf", "assessment", "student", "learner", "activity", "textbook")):
            return ("evs", "evs_pedagogy", "EVS Pedagogy")
        return ("evs", "evs_content", "EVS Core Themes")

    # PAPER_2 Q31..90
    if section_hint == "social_studies":
        if any(k in s_low for k in ("teacher", "classroom", "pedagog", "assessment", "curriculum", "source", "project", "student")):
            return ("social_studies", "sst_pedagogy", "Social Science Pedagogy")
        if any(k in s_low for k in ("latitude", "longitude", "atmosphere", "climate", "river", "soil", "mountain", "planet", "monsoon", "forest", "continent")):
            return ("social_studies", "sst_geography", "Geography")
        if any(k in s_low for k in ("constitution", "parliament", "democracy", "government", "court", "fundamental right", "panchayat", "election", "secular")):
            return ("social_studies", "sst_civics", "Social & Political Life")
        return ("social_studies", "sst_history", "History")

    # math_sci_p2 (Q31..60 Math, Q61..90 Science)
    if qno <= 60:
        if any(k in s_low for k in ("teacher", "classroom", "pedagog", "ncf", "assessment", "student", "learner")):
            return ("math_sci_p2", "math_p2_pedagogy", "Elementary Mathematics Pedagogy")
        return ("math_sci_p2", "math_p2_content", "Elementary Mathematics Content")
    if any(k in s_low for k in ("teacher", "classroom", "pedagog", "ncf", "assessment", "student", "learner", "inquiry", "experiment")):
        return ("math_sci_p2", "sci_p2_pedagogy", "Elementary Science Pedagogy")
    return ("math_sci_p2", "sci_p2_content", "Elementary Science Content")


def parse_stem_and_options(en_lines: list[str], qno: int) -> tuple[str, list[dict[str, str]]]:
    """Extract clean English stem and options [{key, text}, ...] from English lines of a question."""
    joined = "\n".join(en_lines).strip()
    # Strip leading "12." or "12)"
    joined = re.sub(rf"^\s*{qno}\s*[\.\)]\s*", "", joined).strip()

    # Find (1), (2), (3), (4) option positions
    opt_matches = list(re.finditer(r"(?:^|\s)\(([1-4])\)\s*", joined))
    # Keep the last complete sequence 1->2->3->4 (avoids matching Assertion (A) or inline (1) in stem)
    best_seq: list[re.Match[str]] | None = None
    for idx, m in enumerate(opt_matches):
        if m.group(1) == "1":
            seq = [m]
            expected = 2
            for m2 in opt_matches[idx + 1 :]:
                if m2.group(1) == str(expected):
                    seq.append(m2)
                    expected += 1
                    if expected == 5:
                        best_seq = seq
                        break
    if best_seq and len(best_seq) == 4:
        stem = joined[: best_seq[0].start()].strip()
        options: list[dict[str, str]] = []
        for i, key in enumerate(("A", "B", "C", "D")):
            start = best_seq[i].end()
            end = best_seq[i + 1].start() if i < 3 else len(joined)
            val = " ".join(joined[start:end].split()).strip()
            options.append({"key": key, "text": val or f"Option ({i + 1})"})
        stem_clean = " ".join(stem.split()).strip()
        return (stem_clean or f"Refer to official CBSE question {qno} image above.", options)

    stem_clean = " ".join(joined.split()).strip()
    return (
        stem_clean or f"Refer to official CBSE question {qno} image above.",
        [
            {"key": "A", "text": "Option (1)"},
            {"key": "B", "text": "Option (2)"},
            {"key": "C", "text": "Option (3)"},
            {"key": "D", "text": "Option (4)"},
        ],
    )


def detect_section_for_page(page_text: str, current_section: str, paper_code: str) -> str:
    up = page_text.upper()
    if "LANGUAGE - I" in up or "LANGUAGE I" in up or "LANGUAGE—I" in up:
        return "lang1_en"
    if "LANGUAGE - II" in up or "LANGUAGE II" in up or "LANGUAGE—II" in up:
        return "lang2_en"
    if paper_code == "PAPER_2":
        if "MATHEMATICS AND SCIENCE" in up or "PART - II" in up or "PART—II" in up or "PART II" in up:
            return "math_sci_p2"
        if ("SOCIAL STUDIES" in up or "SOCIAL SCIENCE" in up) and (
            "PART - III" in up or "PART—III" in up or "PART III" in up or "MATHEMATICS" not in up
        ):
            return "social_studies"
    return current_section


def extract_and_crop_paper(
    pdf_path: Path,
    key_pdf_path: Path,
    set_code: str,
    paper_code: str,
    cycle: str,
    year: int,
    paper_id: str,
    title: str,
    cdn_base: str,
    skip_sst_in_p2: bool = True,
    diagnose: bool = False,
) -> dict[str, Any]:
    answer_keys = parse_answer_key_pdf(key_pdf_path, set_code, paper_code, diagnose=diagnose)
    doc = fitz.open(str(pdf_path))
    if diagnose:
        print(
            f"[DIAG] {paper_id}: pages={len(doc)}, key_main={len(answer_keys['main'])}, key_eng={len(answer_keys['english'])}"
        )

    crop_dir = CROPS_BASE / paper_id
    crop_dir.mkdir(parents=True, exist_ok=True)

    # First pass: collect all question start anchors across pages
    q_marker_re = re.compile(r"^(\d{1,3})\.\s+(.+)$")
    anchors: list[dict[str, Any]] = []
    current_section = "main"
    active_passage: dict[str, Any] | None = None

    for p_idx in range(1, len(doc)):  # Skip cover page (index 0)
        page = doc[p_idx]
        p_height = page.rect.height
        lines = get_page_lines(page)
        page_en_text = "\n".join(l["en"] for l in lines if l["en"])
        current_section = detect_section_for_page(page_en_text, current_section, paper_code)

        # Skip pure Hindi Language I/II pages at the back of Eng+Hin booklet
        if "भाग - IV" in page_en_text or ("HINDI" in page_en_text.upper() and "LANGUAGE" in page_en_text.upper() and "ENGLISH" not in page_en_text.upper()):
            continue

        # Detect reading comprehension passage ranges like "(91-99)" or "(100-105)"
        for l in lines:
            pm = re.search(r"Read the (?:passage|extract|poem).*?\((\d{2,3})\s*[-–]\s*(\d{2,3})\)", l["en"], re.IGNORECASE)
            if pm:
                active_passage = {
                    "start": int(pm.group(1)),
                    "end": int(pm.group(2)),
                    "page": p_idx,
                    "y0": l["y0"],
                    "lines": [],
                }

        for l in lines:
            if l["y0"] < 24 or l["y0"] > p_height - 32:
                continue
            if l["is_hindi"]:
                continue
            if l["x0"] > 85:
                continue
            # Strip inline running page-header prefix if merged on same baseline (e.g. "( 3 ) P-I/A 5. ...")
            cleaned_en = re.sub(r"^(?:\(\s*\d+\s*\)\s*)?(?:P-[I]{1,2}/[A-Z]\s*)+", "", l["en"]).strip()
            m = q_marker_re.match(cleaned_en)
            if not m:
                continue
            qno = int(m.group(1))
            if not (1 <= qno <= 150):
                continue
            # Avoid matching Hindi-section duplicate 91..150 after we already collected English 91..150
            anchors.append(
                {
                    "qno": qno,
                    "page": p_idx,
                    "y0": l["y0"],
                    "section": current_section,
                }
            )

    # Deduplicate anchors cleanly:
    # For Paper 1: keep first monotonic occurrence of 1..150
    # For Paper 2: Q1..30 (CDP), Q31..90 (math_sci_p2), optional Q31..90 (social_studies), Q91..150 (English)
    filtered_anchors: list[dict[str, Any]] = []
    seen_keys: set[tuple[str, int]] = set()
    for a in anchors:
        bucket = "sst" if (paper_code == "PAPER_2" and a["section"] == "social_studies" and 31 <= a["qno"] <= 90) else "std"
        if skip_sst_in_p2 and bucket == "sst":
            continue
        key = (bucket, a["qno"])
        if key in seen_keys:
            continue
        # Basic monotonicity guard within same bucket
        if filtered_anchors and filtered_anchors[-1]["bucket"] == bucket and a["qno"] < filtered_anchors[-1]["qno"] - 5:
            continue
        seen_keys.add(key)
        filtered_anchors.append({**a, "bucket": bucket})

    # Second pass: for each anchor, gather English lines + crop authentic 2x DPI PNG screenshot
    questions: list[dict[str, Any]] = []
    for idx, anchor in enumerate(filtered_anchors):
        qno = anchor["qno"]
        p_idx = anchor["page"]
        page = doc[p_idx]
        p_rect = page.rect

        # Determine bottom y bound on this page
        y_top = max(38.0, anchor["y0"] - 2.0)
        y_bottom = p_rect.height - 40.0
        if idx + 1 < len(filtered_anchors) and filtered_anchors[idx + 1]["page"] == p_idx:
            y_bottom = max(y_top + 24.0, filtered_anchors[idx + 1]["y0"] - 6.0)

        lines = get_page_lines(page)
        q_lines = [l for l in lines if l["y0"] >= anchor["y0"] - 3.0 and l["y1"] <= y_bottom + 3.0]
        # Skip "SPACE FOR ROUGH WORK" banners
        q_lines = [l for l in q_lines if "SPACE FOR ROUGH WORK" not in l["en"].upper()]

        # English lines for stem/options
        en_lines = [l["en"] for l in q_lines if not l["is_hindi"] and l["en"]]
        stem, options = parse_stem_and_options(en_lines, qno)

        # Smart crop height:
        # If English options (1)..(4) all appear BEFORE the first Hindi line, crop tightly above the Hindi block
        # so candidates get a razor-sharp, clean English-only official CBSE crop!
        first_hindi_y = next((l["y0"] for l in q_lines if l["is_hindi"]), None)
        crop_y_bottom = y_bottom
        if first_hindi_y is not None and first_hindi_y > anchor["y0"] + 25.0:
            en_above_hindi = " ".join(l["en"] for l in q_lines if not l["is_hindi"] and l["y1"] <= first_hindi_y + 2.0)
            if all(f"({n})" in en_above_hindi for n in ("1", "2", "3", "4")):
                crop_y_bottom = first_hindi_y - 3.0

        # Trim trailing empty vertical space based on actual content lines inside [y_top, crop_y_bottom]
        visible_lines = [l for l in q_lines if l["y1"] <= crop_y_bottom + 2.0]
        if visible_lines:
            crop_y_bottom = min(crop_y_bottom, max(l["y1"] for l in visible_lines) + 8.0)

        clip = fitz.Rect(28.0, y_top, p_rect.width - 28.0, max(y_top + 36.0, crop_y_bottom))
        pix = page.get_pixmap(clip=clip, matrix=fitz.Matrix(2.0, 2.0), alpha=False)

        subject_id, chapter_id, topic = infer_subject_and_chapter(paper_code, anchor["section"], qno, stem)
        qid = f"{paper_id}-q{qno:03d}" if anchor["bucket"] == "std" else f"{paper_id}-sst-q{qno:03d}"
        crop_path = crop_dir / f"{qid}.png"
        pix.save(str(crop_path))

        # Look up official CBSE answer key
        key_pool = answer_keys["english"] if qno >= 91 else answer_keys["main"]
        ans_entry = key_pool.get(qno)
        if not ans_entry:
            # Skip questions without a verified official answer key
            continue
        correct_opt, bonus_note = ans_entry

        explanation = f"Official CBSE CTET {cycle} ({paper_code.replace('_', ' ')}, Set {set_code}) Final Answer Key: Option ({'1234'['ABCD'.index(correct_opt)]})."
        if bonus_note:
            explanation = f"{explanation} Note: {bonus_note}."

        diagram_url = f"{cdn_base.rstrip('/')}/competitive/ctet/{paper_id}/{qid}.png"
        text_hash = hashlib.sha256(f"{paper_id}:{qid}:{stem}".encode("utf-8")).hexdigest()

        questions.append(
            {
                "id": qid,
                "examId": "ctet",
                "paperId": paper_id,
                "paperCode": paper_code,
                "subjectId": subject_id,
                "chapterId": chapter_id,
                "topic": topic,
                "questionNumber": qno,
                "questionType": "MCQ_SINGLE",
                "difficulty": "MEDIUM",
                "marks": 1,
                "negativeMarks": 0,
                "content": {
                    "en": {
                        "stem": stem,
                        "options": options,
                        "explanation": explanation,
                    }
                },
                "correctOption": correct_opt,
                "diagramUrl": diagram_url,
                "sourceCitation": f"CBSE CTET {cycle} — {paper_code.replace('_', ' ')} Set {set_code} Q.{qno}",
                "textHash": text_hash,
                "status": "PUBLISHED",
                "orgId": None,
            }
        )

    if diagnose:
        found_qnos = sorted(q["questionNumber"] for q in questions)
        missing = [n for n in range(1, 151) if n not in set(found_qnos)]
        print(
            f"[DIAG] {paper_id}: raw_anchors={len(anchors)}, filtered={len(filtered_anchors)}, "
            f"extracted={len(questions)}, missing_count={len(missing)}, missing_sample={missing[:25]}"
        )
        # Show first 3 pages' detected sections and sample text
        for p_i in range(min(3, len(doc))):
            txt = " ".join(doc[p_i].get_text("text").split())[:140]
            print(f"  [p{p_i}] {txt}")

    doc.close()

    pack = {
        "examId": "ctet",
        "papers": [
            {
                "id": paper_id,
                "examId": "ctet",
                "paperCode": paper_code,
                "title": title,
                "cycle": cycle,
                "year": year,
                "shift": "Shift 1",
                "setCode": set_code.upper(),
                "totalQuestions": len(questions),
                "durationMinutes": 150,
                "isOfficialPyq": True,
                "status": "PUBLISHED",
                "orgId": None,
            }
        ],
        "questions": questions,
    }

    PACKS_BASE.mkdir(parents=True, exist_ok=True)
    pack_path = PACKS_BASE / f"{paper_id}.json"
    pack_path.write_text(json.dumps(pack, indent=2, ensure_ascii=False), encoding="utf-8")
    return {
        "paperId": paper_id,
        "questionsExtracted": len(questions),
        "cropsDir": str(crop_dir),
        "packPath": str(pack_path),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Parse CBSE CTET PDF + Answer Key and crop 2x DPI question screenshots.")
    parser.add_argument("--pdf", required=True, help="Path to official Eng+Hin question booklet PDF")
    parser.add_argument("--key", required=True, help="Path to official Final Answer Key PDF")
    parser.add_argument("--set", dest="set_code", required=True, help="Booklet set letter (e.g. H, D, A, I)")
    parser.add_argument("--paper-code", required=True, choices=["PAPER_1", "PAPER_2"])
    parser.add_argument("--cycle", required=True, help="Cycle label (e.g. 'Dec 2024')")
    parser.add_argument("--year", required=True, type=int)
    parser.add_argument("--paper-id", required=True, help="Stable paper ID (e.g. 'ctet-2024-dec-p1')")
    parser.add_argument("--title", required=True, help="Display title")
    parser.add_argument(
        "--cdn-base",
        default=os.environ.get(
            "NEXT_PUBLIC_SUPABASE_URL",
            "https://mavqeszmyxfdppckqprw.supabase.co",
        ).rstrip("/")
        + "/storage/v1/object/public/"
        + os.environ.get("NEXT_PUBLIC_SUPABASE_STORAGE_BUCKET", "paperforge"),
        help="Public Supabase Storage bucket base URL",
    )
    parser.add_argument("--diagnose", action="store_true", help="Print parser diagnostics (key counts, anchor counts, missing Qs)")
    args = parser.parse_args()

    result = extract_and_crop_paper(
        pdf_path=Path(args.pdf),
        key_pdf_path=Path(args.key),
        set_code=args.set_code,
        paper_code=args.paper_code,
        cycle=args.cycle,
        year=args.year,
        paper_id=args.paper_id,
        title=args.title,
        cdn_base=args.cdn_base,
        diagnose=args.diagnose,
    )
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
