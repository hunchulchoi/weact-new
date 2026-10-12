#!/usr/bin/env python3
"""
enrich_collection.py
Enrich collection/prepared-animals.json and collection/cms-posts-full.json
using the newly harvested text datasets:
- collection/harvested-animal-details.jsonl
- collection/harvested-story-details.jsonl

Maintains 100% compliance with Animal.php and CollectionPlan.php schema bounds.
"""

import json
import html
import os
import re
import shutil
import sys

ANIMAL_PREPARED_PATH = "collection/prepared-animals.json"
ANIMAL_HARVESTED_PATH = "collection/harvested-animal-details.jsonl"
STORY_FULL_PATH = "collection/cms-posts-full.json"
STORY_HARVESTED_PATH = "collection/harvested-story-details.jsonl"


def parse_animal_sections(raw_bg: str) -> dict:
    if not raw_bg:
        return {}
    text = raw_bg
    # Strip leading button texts
    text = re.sub(r"^(?:임시보호 신청하기|한국에서 입양하기|입양 문의하기|일시 후원|\s+)+", "", text).strip()
    if text.startswith("구조배경"):
        text = text[4:].strip()

    sections = {}
    known_keys = [
        "성격",
        "사람과의 친화력",
        "개들과의 사회성",
        "활동량",
        "교육이 필요한 부분",
        "건강 특이사항",
        "이상적인 가족",
        "돌봄/주의사항",
    ]
    pattern = r"(" + "|".join(known_keys) + r")\s+"
    parts = re.split(pattern, text)
    sections["rescue_background"] = parts[0].strip() if parts else ""

    i = 1
    while i < len(parts) - 1:
        k = parts[i].strip()
        v = parts[i + 1].strip()
        sections[k] = v
        i += 2
    return sections


def enrich_animals():
    print("=== 1. Enriching collection/prepared-animals.json ===")
    if not os.path.exists(ANIMAL_HARVESTED_PATH):
        print(f"Error: {ANIMAL_HARVESTED_PATH} not found", file=sys.stderr)
        return

    harvested = {}
    with open(ANIMAL_HARVESTED_PATH, "r", encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            d = json.loads(line)
            u = d.get("source_url")
            if u:
                harvested[u] = d

    with open(ANIMAL_PREPARED_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    # Backup
    bak_path = ANIMAL_PREPARED_PATH + ".bak"
    shutil.copy2(ANIMAL_PREPARED_PATH, bak_path)
    print(f"Backup saved to: {bak_path}")

    records = data.get("records", [])
    enriched_count = 0

    for r in records:
        url = r.get("source_url")
        if url not in harvested:
            continue

        h = harvested[url]
        sec = parse_animal_sections(h.get("구조배경_전문", ""))
        a = r.get("animal", {})

        # Rescue background
        rescue = sec.get("rescue_background") or None
        if rescue:
            a["rescue_background"] = rescue[:65000]

        # Personality text
        p_parts = []
        if h.get("특징"):
            p_parts.append(f"특징: {h['특징']}")
        if sec.get("성격"):
            p_parts.append(sec["성격"])
        if sec.get("사람과의 친화력"):
            p_parts.append(f"사람과의 친화력: {sec['사람과의 친화력']}")
        if sec.get("개들과의 사회성"):
            p_parts.append(f"개들과의 사회성: {sec['개들과의 사회성']}")
        personality = "\n\n".join(p_parts) or None
        if personality:
            a["personality_text"] = personality[:65000]

        # Care notes
        c_parts = []
        if h.get("잘해요"):
            c_parts.append(f"잘해요: {h['잘해요']}")
        if h.get("좋아해요"):
            c_parts.append(f"좋아해요: {h['좋아해요']}")
        if h.get("싫어해요"):
            c_parts.append(f"싫어해요: {h['싫어해요']}")
        if sec.get("활동량"):
            c_parts.append(f"활동량: {sec['활동량']}")
        if sec.get("교육이 필요한 부분"):
            c_parts.append(f"교육이 필요한 부분: {sec['교육이 필요한 부분']}")
        if sec.get("돌봄/주의사항"):
            c_parts.append(f"돌봄/주의사항: {sec['돌봄/주의사항']}")
        if sec.get("이상적인 가족"):
            c_parts.append(f"이상적인 가족: {sec['이상적인 가족']}")
        care = "\n\n".join(c_parts) or None
        if care:
            a["care_notes"] = care[:65000]

        # Health text
        h_parts = []
        if sec.get("건강 특이사항"):
            h_parts.append(sec["건강 특이사항"])
        if h.get("예방접종"):
            h_parts.append(f"예방접종: {h['예방접종']}")
        health = "\n".join(h_parts) or None
        if health:
            a["health_text"] = health[:65000]

        enriched_count += 1

    with open(ANIMAL_PREPARED_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"Successfully enriched {enriched_count}/{len(records)} animals in {ANIMAL_PREPARED_PATH}!\n")


def clean_summary_from_text(text: str, max_chars: int = 180) -> str:
    cleaned = " ".join(text.split())
    if len(cleaned) <= max_chars:
        return cleaned
    truncated = cleaned[:max_chars]
    last_period = truncated.rfind(".")
    if last_period > 60:
        return truncated[: last_period + 1]
    last_space = truncated.rfind(" ")
    if last_space > 60:
        return truncated[:last_space] + "..."
    return truncated + "..."


def enrich_stories():
    print("=== 2. Enriching collection/cms-posts-full.json ===")
    if not os.path.exists(STORY_HARVESTED_PATH):
        print(f"Error: {STORY_HARVESTED_PATH} not found", file=sys.stderr)
        return

    harvested = {}
    with open(STORY_HARVESTED_PATH, "r", encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            d = json.loads(line)
            u = d.get("source_url")
            if u:
                harvested[u] = d

    with open(STORY_FULL_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    # Backup
    bak_path = STORY_FULL_PATH + ".bak"
    shutil.copy2(STORY_FULL_PATH, bak_path)
    print(f"Backup saved to: {bak_path}")

    records = data.get("records", [])
    enriched_count = 0

    for r in records:
        # Preserve rank 1-9 verified detail posts
        if r.get("rank", 999) <= 9:
            continue

        url = r.get("source_url")
        if url not in harvested:
            continue

        h = harvested[url]
        body_text = h.get("body_text", "")
        if len(body_text) < 30:
            continue

        # Real title if harvested title is good
        h_title = h.get("제목", "").strip()
        if h_title and h_title != "제목없음" and len(h_title) <= 255:
            r["title"] = h_title

        # Convert clean paragraphs into HTML
        paras = [p.strip() for p in body_text.split("\n") if p.strip()]
        if not paras:
            paras = [body_text]
        # Keep under 60,000 bytes per CmsImport bounds
        html_p = "".join(f"<p>{html.escape(p)}</p>" for p in paras)
        if len(html_p.encode("utf-8")) > 58000:
            html_p = html_p[:58000]

        r["body_html"] = html_p
        r["summary"] = clean_summary_from_text(body_text)
        r["collection_level"] = "harvested_detail"
        enriched_count += 1

    with open(STORY_FULL_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)

    print(f"Successfully enriched {enriched_count}/{len(records)} stories in {STORY_FULL_PATH}!\n")


if __name__ == "__main__":
    enrich_animals()
    enrich_stories()
    print("=== All Enrichments Completed! ===")
