#!/usr/bin/env python3
"""Prepare canonical collected WEACT animals for staging import.

Reads collection/records.jsonl, filters and dedupes the canonical animal
records across boards 11, 20, 21, and 13 (155 expected), and maps factual
observations into Weact Animal entities conforming to CollectionPlan.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, timezone
import json
from pathlib import Path
import re
import urllib.parse
import uuid

COLLECTION_NAMESPACE = uuid.uuid5(uuid.NAMESPACE_DNS, "weactkorea.org")
CANONICAL_BOARDS = {"11", "20", "21", "13"}
DEFAULT_RECORDS_PATH = Path("collection/records.jsonl")
DEFAULT_OUTPUT_PATH = Path("collection/prepared-animals.json")
MAX_OBSERVED_DATE = date(2026, 10, 9)
# Explicit canine labels observed in the collected snapshot. An arbitrary
# nonempty biological label is not evidence that the animal is a dog.
CANINE_LABELS = frozenset({
    "개", "강아지", "믹스", "믹스견", "진도믹스", "진도 믹스", "테리어믹스",
    "말티즈", "푸들", "포메라니안", "비숑", "리트리버", "잉글리시 쉽독",
    "웰시코기", "골든 리트리버", "이탈리안 그레이하운드", "흰색비숑",
    "말티푸", "몰키", "카바숑", "말티숑", "말티츄", "폼스키", "포메",
    "비숑프리제", "비글",
})


def parse_birth_date(birth_label: str | None, notes: list[str] | None = None) -> tuple[str | None, str]:
    """Parse Korean birth date label into ISO date and Weact birth precision.

    Invalid calendar dates or future dates map strictly to null / 'unknown'.
    """
    if not birth_label or not isinstance(birth_label, str):
        return None, "unknown"
    label = birth_label.strip()
    m = re.search(r"(?:(\d{4})\s*년)?\s*(?:(\d{1,2})\s*월)?\s*(?:(\d{1,2})\s*일)?", label)
    if not m:
        return None, "unknown"
    y_str, mth_str, d_str = m.group(1), m.group(2), m.group(3)
    if not y_str:
        return None, "unknown"

    y = int(y_str)
    if y < 1900 or y > 2026:
        if notes is not None:
            notes.append(f"Invalid birth year {y}; mapped to null / 'unknown'")
        return None, "unknown"

    if mth_str:
        mth = int(mth_str)
        if not 1 <= mth <= 12:
            if notes is not None:
                notes.append(f"Invalid calendar date {y}-{mth:02d} in birth_label; mapped to null / 'unknown'")
            return None, "unknown"
        if 1 <= mth <= 12:
            if d_str:
                d = int(d_str)
                try:
                    d_obj = date(y, mth, d)
                    if d_obj > MAX_OBSERVED_DATE:
                        if notes is not None:
                            notes.append(f"Future birth date {d_obj}; mapped to null / 'unknown'")
                        return None, "unknown"
                    return f"{y:04d}-{mth:02d}-{d:02d}", "exact"
                except ValueError:
                    if notes is not None:
                        notes.append(f"Invalid calendar date {y}-{mth:02d}-{d:02d} in birth_label; mapped to null / 'unknown'")
                    return None, "unknown"
            # Month precision
            m_obj = date(y, mth, 1)
            if m_obj > MAX_OBSERVED_DATE:
                return None, "unknown"
            return f"{y:04d}-{mth:02d}-01", "month"

    # Year precision
    y_obj = date(y, 1, 1)
    if y_obj > MAX_OBSERVED_DATE:
        return None, "unknown"
    return f"{y:04d}-01-01", "year"


def parse_weight_and_size(weight_label: str | None) -> tuple[float | None, str | None]:
    """Extract weight in kg and size category label from raw weight label."""
    if not weight_label or not isinstance(weight_label, str):
        return None, None
    label = weight_label.strip()
    if label in ("", "-"):
        return None, None
    m_kg = re.search(r"([0-9]+(?:\.[0-9]+)?)\s*kg", label, re.I)
    weight_kg = round(float(m_kg.group(1)), 3) if m_kg else None
    m_size = re.search(r"^([^(（]+)", label)
    size_label = None
    if m_size:
        raw_size = m_size.group(1).strip()
        if not re.match(r"^[0-9.]+\s*kg?$", raw_size, re.I):
            size_label = raw_size if raw_size else None
    return weight_kg, size_label


def parse_neuter_status(neuter_label: str | None) -> str:
    """Map Korean neuter status label to Weact neuter_status enum.

    Negative prefixes like '미완료' must be checked before '완료' substring.
    """
    if not neuter_label or not isinstance(neuter_label, str):
        return "unknown"
    label = neuter_label.strip()
    # Check negative/intact indicators first to avoid false positive on '완료'
    if "미완료" in label or "중성화X" in label or label.endswith("X"):
        return "intact"
    elif "예정" in label:
        return "scheduled"
    elif any(k in label for k in ["완료", "완"]):
        return "neutered"
    return "unknown"


def map_species_and_breed(species_label: str | None, weight_label: str | None) -> tuple[str, str | None, list[str]]:
    """Determine species_code and breed_label with audit notes.

    Preserves biological classifications from species_label or weight_label.
    Unsupported biological labels map to 'unknown' rather than invented dog breeds.
    Never invents '믹스' for missing breed label.
    """
    sl = (species_label or "").strip()
    wl = (weight_label or "").strip()
    notes = []

    if sl == "토끼" or wl == "토끼":
        notes.append("Explicit species 'rabbit'")
        return "rabbit", None, notes
    if sl == "고양이" or "묘" in wl:
        notes.append("Explicit species 'cat'")
        return "cat", None, notes
    if sl == "흑염소" or "염소" in wl:
        notes.append("Explicit species 'goat'")
        return "goat", None, notes

    # Dog: explicitly labeled breed/mix
    if sl in CANINE_LABELS:
        notes.append(f"Mapped breed label '{sl}' to species 'dog'")
        return "dog", sl, notes

    if sl:
        notes.append(f"Unsupported species label '{sl}'; mapped to 'unknown' with null breed_label")
        return "unknown", None, notes

    if re.search(r"(?:^|[^가-힣])(?:소형견|중형견|대형견|견|개|강아지)(?=$|[^가-힣])", wl):
        notes.append("Explicit species 'dog' from weight label")
        return "dog", None, notes

    # Neither label has evidence
    notes.append("Species unrecorded in source; mapped to 'unknown' with null breed_label")
    return "unknown", None, notes


def extract_gallery_urls(media_items: list[dict], notes: list[str]) -> list[str]:
    """Extract and sanitize unique adopt photo URLs, discarding UI assets.

    Normalizes duplicate slashes inside /base/img/adopt/ directory.
    """
    gallery = []
    seen = set()
    photo_pattern = re.compile(r"^/base/img/adopt/[^/\\\x00-\x1f]+\.(?:jpg|jpeg|png|webp)$", re.I)

    for item in media_items:
        raw_url = item.get("source_url")
        if not raw_url or not isinstance(raw_url, str):
            continue
        p = urllib.parse.urlsplit(raw_url)
        if p.scheme != "https" or p.netloc != "weactkorea.org":
            continue
        if "/base/img/adopt/" not in p.path:
            continue

        # Normalize redundant slashes in path (e.g. /base/img/adopt//Matthew_01.jpg)
        normalized_path = re.sub(r"/+", "/", p.path)
        if normalized_path != p.path:
            notes.append(f"Normalized redundant slash in photo path: {p.path}")

        path_decoded = urllib.parse.unquote(normalized_path)
        if not photo_pattern.match(path_decoded):
            continue

        clean_url = urllib.parse.urlunsplit((p.scheme, p.netloc, normalized_path, "", ""))
        if clean_url not in seen:
            seen.add(clean_url)
            gallery.append(clean_url)

    return gallery


def prepare_animal_record(raw_record: dict) -> dict:
    """Map a single collected record to Weact animal schema and observation structure."""
    flds = raw_record.get("fields", {})
    source_url = raw_record.get("source_url", "")
    source_key = raw_record.get("source_key", "")
    fetched_at = raw_record.get("fetched_at", "")

    m = re.match(r"^board:(11|20|21|13):([1-9][0-9]*)$", source_key)
    if not m:
        raise ValueError(f"Unsupported source key format: {source_key}")
    board_id, idx = m.group(1), m.group(2)

    slug = f"board-{board_id}-{idx}"
    public_id = str(uuid.uuid5(COLLECTION_NAMESPACE, slug))
    name = flds.get("raw_name", "").strip()

    notes = [
        "Missing source observation for protection_status; defaulted to in_care"
    ]

    species_code, breed_label, species_notes = map_species_and_breed(
        flds.get("species_label"), flds.get("weight_label")
    )
    notes.extend(species_notes)

    sex_raw = (flds.get("sex_label") or "").strip()
    sex = "male" if sex_raw == "남자" else ("female" if sex_raw == "여자" else "unknown")

    neuter_status = parse_neuter_status(flds.get("neuter_label"))
    birth_date, birth_precision = parse_birth_date(flds.get("birth_label"), notes)
    weight_kg, size_label = parse_weight_and_size(flds.get("weight_label"))

    rescue_loc = flds.get("rescue_location")
    if rescue_loc and isinstance(rescue_loc, str):
        rescue_loc = rescue_loc.strip()[:255] or None
    else:
        rescue_loc = None

    # State axes by board contract
    is_hall_of_fame = (board_id == "21")
    adoption_app_url = None

    if board_id == "11":
        adoption_status = "available"
        raw_app_url = flds.get("adoption_application_url")
        if raw_app_url and isinstance(raw_app_url, str) and raw_app_url.startswith("https://"):
            application_status = "open"
            adoption_app_url = raw_app_url.strip()
        else:
            application_status = "closed"
            adoption_app_url = None
    elif board_id == "20":
        adoption_status = "available"
        application_status = "closed"
    elif board_id == "13":
        adoption_status = "adopted"
        application_status = "closed"
    elif board_id == "21":
        adoption_status = "available"
        application_status = "closed"
    else:
        raise ValueError(f"Unknown board id: {board_id}")

    foster_app_url = flds.get("foster_application_url")
    if foster_app_url and isinstance(foster_app_url, str) and foster_app_url.startswith("https://"):
        foster_app_url = foster_app_url.strip()
    else:
        foster_app_url = None

    gallery_urls = extract_gallery_urls(raw_record.get("media", []), notes)

    animal_projection = {
        "public_id": public_id,
        "slug": slug,
        "name": name,
        "species_code": species_code,
        "breed_label": breed_label,
        "size_label": size_label,
        "sex": sex,
        "neuter_status": neuter_status,
        "birth_date": birth_date,
        "birth_precision": birth_precision,
        "age_observed_months": None,
        "age_observed_on": None,
        "weight_kg": weight_kg,
        "weight_measured_on": None,
        "health_text": None,
        "personality_text": None,
        "care_notes": None,
        "rescue_background": None,
        "rescue_date": None,
        "rescue_location": rescue_loc,
        "rescue_project": None,
        "protection_status": "in_care",
        "adoption_status": adoption_status,
        "application_status": application_status,
        "publication_status": "published",
        "is_hall_of_fame": is_hall_of_fame,
        "adoption_application_url": adoption_app_url,
        "foster_application_url": foster_app_url,
    }

    try:
        dt = datetime.fromisoformat(fetched_at.replace("Z", "+00:00"))
        observed_at_str = dt.astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S.%f")
    except Exception:
        observed_at_str = fetched_at

    return {
        "source_system": "weact_public",
        "source_key": source_key,
        "source_url": source_url,
        "observed_at": observed_at_str,
        "animal": animal_projection,
        "observation": raw_record,
        "gallery_urls": gallery_urls,
        "mapping_notes": sorted(set(notes)),
    }


def prepare_collection(records_path: Path, output_path: Path) -> dict:
    """Read records.jsonl, dedupe canonical animal records, and write prepared document."""
    if not records_path.is_file():
        raise FileNotFoundError(f"Source records file not found: {records_path}")

    seen_keys = set()
    prepared_records = []
    latest_fetched_at = "1970-01-01T00:00:00Z"

    with open(records_path, "r", encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            rec = json.loads(line)
            if rec.get("page_kind") != "animal":
                continue

            # Must have animal name observation; excludes empty shell pages 193/235
            flds = rec.get("fields") or {}
            raw_name = flds.get("raw_name")
            if not raw_name or not isinstance(raw_name, str) or not raw_name.strip():
                continue

            source_key = rec.get("source_key", "")
            m = re.match(r"^board:(11|20|21|13):([1-9][0-9]*)$", source_key)
            if not m:
                continue

            if source_key in seen_keys:
                continue
            seen_keys.add(source_key)

            fetched_at = rec.get("fetched_at", "")
            if fetched_at > latest_fetched_at:
                latest_fetched_at = fetched_at

            prepared = prepare_animal_record(rec)
            prepared_records.append(prepared)

    # Sort records deterministically by board and index
    def sort_key(r: dict) -> tuple[int, int]:
        m = re.match(r"^board:(\d+):(\d+)$", r["source_key"])
        if m:
            return int(m.group(1)), int(m.group(2))
        return 0, 0

    prepared_records.sort(key=sort_key)

    document = {
        "schema_version": "1.0",
        "fixture_origin": "collected",
        # Use latest observation fetched_at as stable snapshot timestamp for deterministic SHA
        "generated_at": latest_fetched_at,
        "total_records": len(prepared_records),
        "records": prepared_records,
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(document, f, indent=2, ensure_ascii=False)
        f.write("\n")

    return document


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare WEACT collection records for import")
    parser.add_argument("--records", type=Path, default=DEFAULT_RECORDS_PATH, help="Path to collection records.jsonl")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT_PATH, help="Output path for prepared JSON")
    args = parser.parse_args()

    doc = prepare_collection(args.records, args.output)
    total = doc["total_records"]
    print(f"Prepared {total} canonical animals -> {args.output}")


if __name__ == "__main__":
    main()
