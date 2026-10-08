#!/usr/bin/env python3
"""Deterministic synthetic fixture generator (WK158999-4).

Stdlib only. No .env, real DB, S3, or collection/ photos.
Re-running must rewrite identical bytes.

43/112 means selected-tab vs other-tab DOM card counts from historical
list observation — NOT publication_status published vs private.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import pathlib
import struct
import uuid
import zlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "fixtures"
IMAGES = FIXTURES / "images"
SAMPLES = FIXTURES / "samples"

NS = uuid.UUID("6ba7b810-9dad-11d1-80b4-00c04fd430c8")
GENERATION_ORIGIN = "scripts/fixtures/generate.py pattern PNG (stdlib zlib/struct)"
SCHEMA_VERSION = "1.0"
FIXTURE_ORIGIN = "synthetic"

ANIMAL_COUNT = 155
IMAGE_COUNT = 139
INITIAL_ACTIVE_COUNT = 43  # selected tab (available) DOM cards
INACTIVE_COUNT = ANIMAL_COUNT - INITIAL_ACTIVE_COUNT  # other tabs combined
SAMPLE_COUNT = 25

SPECIES = ("dog", "cat", "rabbit", "goat")
SEXES = ("male", "female", "unknown")
INACTIVE_TABS = ("preparing", "adopted", "honorary")
TAB_STATUS = {
    # fixture_tab → (adoption_status, application_status)
    "available": ("available", "open"),
    "preparing": ("available", "under_review"),
    "adopted": ("adopted", "closed"),
    # synthetic test choice only — not inferred from real honorary board state
    "honorary": ("available", "closed"),
}


def stable_json(obj) -> bytes:
    text = json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    return text.encode("utf-8")


def write_bytes(path: pathlib.Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def png_chunk(tag: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(tag + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)


def make_pattern_png(index: int, width: int = 32, height: int = 32) -> bytes:
    """Unique RGB pattern PNG; content depends only on index."""
    rows = []
    for y in range(height):
        row = bytearray([0])  # filter None
        for x in range(width):
            r = (index * 17 + x * 3 + y * 5) % 256
            g = (index * 29 + x * 7 + y * 11) % 256
            b = (index * 43 + x * 13 + y * 19) % 256
            if (x + y + index) % 8 == 0:
                r, g, b = 255 - r, 255 - g, 255 - b
            row.extend((r, g, b))
        rows.append(bytes(row))
    raw = b"".join(rows)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", zlib.compress(raw, 9))
        + png_chunk(b"IEND", b"")
    )


def animal_uuid(i: int) -> str:
    return str(uuid.uuid5(NS, f"weact-synthetic-animal-{i:03d}"))


def media_uuid(i: int) -> str:
    return str(uuid.uuid5(NS, f"weact-synthetic-media-{i:03d}"))


def canonicalize_birth_date(birth_date: str | None, precision: str) -> str | None:
    """Align calendar day with birth_precision.

    month → YYYY-MM-01, year → YYYY-01-01, exact/estimated keep day,
    unknown requires null date.
    """
    if precision == "unknown":
        if birth_date is not None:
            raise ValueError("unknown precision requires null birth_date")
        return None
    if birth_date is None:
        raise ValueError(f"{precision} precision requires birth_date")
    year, month, _day = birth_date.split("-")
    if precision == "month":
        return f"{year}-{month}-01"
    if precision == "year":
        return f"{year}-01-01"
    if precision in ("exact", "estimated"):
        return birth_date
    raise ValueError(f"unsupported birth_precision: {precision}")


def build_images() -> list[dict]:
    entries = []
    if IMAGES.exists():
        for stale in IMAGES.glob("*.png"):
            stale.unlink()
    IMAGES.mkdir(parents=True, exist_ok=True)

    for i in range(IMAGE_COUNT):
        filename = f"synthetic-{i:03d}.png"
        data = make_pattern_png(i)
        path = IMAGES / filename
        write_bytes(path, data)
        digest = hashlib.sha256(data).hexdigest()
        entries.append(
            {
                "public_id": media_uuid(i),
                "filename": filename,
                "relative_path": f"images/{filename}",
                "mime_type": "image/png",
                "byte_size": len(data),
                "width_px": 32,
                "height_px": 32,
                "sha256": digest,
                "rights_status": "self_created",
                "generation_origin": GENERATION_ORIGIN,
                "original_key": f"fixtures/synthetic/{filename}",
            }
        )
    return entries


def tab_for(i: int) -> tuple[str, bool]:
    """Return (fixture_tab, initial_active).

    initial_active mirrors historical selected-tab DOM count (available=43).
    Remaining cards are inactive-tab DOM cards across preparing/adopted/honorary.
    """
    if i < INITIAL_ACTIVE_COUNT:
        return "available", True
    return INACTIVE_TABS[(i - INITIAL_ACTIVE_COUNT) % len(INACTIVE_TABS)], False


def birth_fields(i: int) -> dict:
    if i % 11 == 0:
        return {
            "birth_date": canonicalize_birth_date(None, "unknown"),
            "birth_precision": "unknown",
            "age_observed_months": None,
            "age_observed_on": None,
        }
    if i % 7 == 0:
        return {
            "birth_date": canonicalize_birth_date(None, "unknown"),
            "birth_precision": "unknown",
            "age_observed_months": 12 + (i % 60),
            "age_observed_on": "2026-01-15",
        }
    prec = ("exact", "month", "year", "estimated")[i % 4]
    year = 2018 + (i % 7)
    month = (i % 9) + 1
    raw = f"{year}-{month:02d}-15"
    return {
        "birth_date": canonicalize_birth_date(raw, prec),
        "birth_precision": prec,
        "age_observed_months": None,
        "age_observed_on": None,
    }


def weight_fields(i: int) -> dict:
    if i % 9 == 0:
        return {"weight_kg": None, "weight_measured_on": None}
    kg = round(2.5 + (i % 40) * 0.35, 3)
    return {"weight_kg": f"{kg:.3f}", "weight_measured_on": "2026-03-01"}


def build_animals(image_ids: list[str]) -> list[dict]:
    animals = []
    for i in range(ANIMAL_COUNT):
        fixture_tab, initial_active = tab_for(i)
        adoption, application = TAB_STATUS[fixture_tab]
        media_index = i % IMAGE_COUNT
        animal = {
            "public_id": animal_uuid(i),
            "slug": f"synthetic-animal-{i:03d}",
            "name": f"합성-{i:03d}",
            "species_code": SPECIES[i % len(SPECIES)],
            "sex": SEXES[i % len(SEXES)],
            **birth_fields(i),
            **weight_fields(i),
            "health_text": None if i % 13 == 0 else f"합성 건강 메모 {i:03d}",
            "personality_text": f"합성 성격 {i:03d}",
            "care_notes": None,
            "rescue_background": "synthetic rescue background",
            "rescue_date": None if i % 10 == 0 else "2024-06-01",
            "rescue_location": "synthetic-location",
            "rescue_project": "synthetic-project",
            # general cards: always public + in_care; hide/death only in edge-cases
            "protection_status": "in_care",
            "adoption_status": adoption,
            "application_status": application,
            "publication_status": "published",
            # domain schema 1.5: honorary tab ↔ is_hall_of_fame (independent of axes)
            "is_hall_of_fame": fixture_tab == "honorary",
            "adoption_application_url": (
                "https://example.org/synthetic-adopt"
                if fixture_tab == "available"
                else None
            ),
            "foster_application_url": None,
            "media_public_ids": [image_ids[media_index]],
            # synthetic list-structure meta (not domain columns)
            "fixture_tab": fixture_tab,
            "initial_active": initial_active,
        }
        animals.append(animal)
    return animals


def build_edge_cases() -> dict:
    def base(tag: str, **overrides):
        animal = {
            "public_id": str(uuid.uuid5(NS, f"weact-synthetic-edge-{tag}")),
            "slug": f"synthetic-edge-{tag}",
            "name": f"합성-edge-{tag}",
            "species_code": "dog",
            "sex": "unknown",
            "birth_date": canonicalize_birth_date("2020-06-15", "year"),
            "birth_precision": "year",
            "age_observed_months": None,
            "age_observed_on": None,
            "weight_kg": "5.000",
            "weight_measured_on": "2026-01-01",
            "protection_status": "in_care",
            "adoption_status": "available",
            "application_status": "closed",
            "publication_status": "draft",
            "media_public_ids": [],
        }
        animal.update(overrides)
        if "birth_date" in overrides or "birth_precision" in overrides:
            animal["birth_date"] = canonicalize_birth_date(
                animal["birth_date"], animal["birth_precision"]
            )
        return animal

    cases = [
        {
            "kind": "error",
            "issues": ["synthetic parse error: missing required name on source row"],
            "animal": base("error", name="", publication_status="draft"),
        },
        {
            "kind": "deceased",
            "issues": [],
            "animal": base(
                "deceased",
                protection_status="deceased",
                publication_status="hidden",
                adoption_status="adopted",
                application_status="closed",
            ),
        },
        {
            "kind": "hidden",
            "issues": [],
            "animal": base("hidden", publication_status="hidden"),
        },
        {
            "kind": "unknown_dates",
            "issues": [],
            "animal": base(
                "unknown-dates",
                birth_date=None,
                birth_precision="unknown",
                age_observed_months=None,
                age_observed_on=None,
            ),
        },
        {
            "kind": "unknown_weight",
            "issues": [],
            "animal": base(
                "unknown-weight",
                weight_kg=None,
                weight_measured_on=None,
            ),
        },
        {
            "kind": "month_precision",
            "issues": [],
            "animal": base(
                "month-precision",
                birth_date=canonicalize_birth_date("2019-02-15", "month"),
                birth_precision="month",
            ),
        },
    ]
    return {
        "schema_version": SCHEMA_VERSION,
        "fixture_origin": FIXTURE_ORIGIN,
        "note": (
            "Real hide/death/error/unknown cases only. "
            "Not the 112 inactive-tab DOM cards from list observation."
        ),
        "cases": cases,
    }


def build_baseline() -> dict:
    return {
        "kind": "historical_observation",
        "observation_label": "pre-migration public site page-size / list structure notes",
        "recorded_for": "WK158999-4 acceptance baseline",
        "disclaimer": (
            "Historical observation of a previous public site session. "
            "43/112 are selected-tab vs other-tab DOM card counts on the public "
            "adoption list — not publication_status published vs private. "
            "Not a synthetic fixture dump. Not equal to live animal population "
            "or migration volume. Distinct from fixtures/animals.json."
        ),
        "observed_page_sizes_mb": {
            "main": 1.35,
            "list": 14.36,
            "detail_pucci": 0.80,
            "detail_dante": 2.69,
        },
        "observed_structure": {
            "unique_images": 139,
            "tags_or_cards": 155,
            "selected_tab_cards": 43,
            "other_tab_cards": 112,
        },
        "notes": [
            "Sizes are approximate MB readings from prior observation.",
            "Synthetic fixtures reproduce 155 cards with fixture_tab + "
            "initial_active=43 / inactive=112; all general cards stay "
            "publication_status=published and protection_status=in_care.",
        ],
    }


def build_mapping() -> dict:
    return {
        "schema_version": SCHEMA_VERSION,
        "units": {"weight": "kg", "age": "months", "datetime": "UTC"},
        "animals": {
            "public_id": "animals.public_id",
            "slug": "animals.slug",
            "name": "animals.name",
            "species_code": "species.code → animals.species_id",
            "sex": "animals.sex",
            "birth_date": "animals.birth_date (month→YYYY-MM-01, year→YYYY-01-01)",
            "birth_precision": "animals.birth_precision",
            "age_observed_months": "animals.age_observed_months",
            "age_observed_on": "animals.age_observed_on",
            "weight_kg": "animals.weight_kg",
            "weight_measured_on": "animals.weight_measured_on",
            "protection_status": "animals.protection_status",
            "adoption_status": "animals.adoption_status",
            "application_status": "animals.application_status",
            "publication_status": "animals.publication_status",
            "is_hall_of_fame": "animals.is_hall_of_fame (schema 1.5 strict boolean)",
            "media_public_ids": "animal_media → media_assets.public_id",
        },
        "optional_future_defaults": {
            "neuter_status": "neutered|intact|scheduled|unknown — omit; app default",
            "breed_label": "omit; app default",
            "size_label": "omit; app default",
        },
        "synthetic_meta": {
            "fixture_tab": "available|preparing|adopted|honorary (list structure only)",
            "initial_active": (
                "true = selected-tab DOM card (historical available tab count 43); "
                "false = other-tab DOM card (112). Not publication_status."
            ),
            "is_hall_of_fame": (
                "true only for fixture_tab=honorary (37). Independent of "
                "adoption/protection; honorary uses available+closed as synthetic choice."
            ),
        },
        "media_assets": {
            "public_id": "media_assets.public_id",
            "sha256": "media_assets.original_sha256",
            "mime_type": "media_assets.mime_type",
            "byte_size": "media_assets.byte_size",
            "width_px": "media_assets.width_px",
            "height_px": "media_assets.height_px",
            "rights_status": "media_assets.rights_status (= self_created)",
            "original_key": "media_assets.original_key",
            "generation_origin": "media_assets.rights_evidence / source note",
        },
        "constraints_checked": [
            "general fixtures: publication_status=published && protection_status=in_care",
            "deceased/hidden only in edge-cases.json",
            "honorary 37 ⇒ is_hall_of_fame=true; others false",
            "honorary synthetic axes: adoption=available application=closed (not real board inference)",
            "birth_date NULL ⇔ birth_precision unknown",
            "month ⇒ day=01; year ⇒ MM-DD=01-01",
            "age_observed_months NULL ⇔ age_observed_on NULL",
            "weight_kg NULL or > 0",
        ],
    }


def build_samples(animals: list[dict]) -> tuple[dict, list[dict], list[str]]:
    chosen = animals[:SAMPLE_COUNT]
    records = []
    csv_rows = []
    urls = []
    for i, animal in enumerate(chosen):
        weight_label = None if animal["weight_kg"] is None else f"{animal['weight_kg']} kg"
        source_url = f"https://example.org/synthetic/animals/{animal['slug']}"
        record = {
            "schema_version": SCHEMA_VERSION,
            "source_system": "synthetic_fixture",
            "source_key": f"synthetic:animal:{i:03d}",
            "source_url": source_url,
            "page_kind": "animal",
            "title": animal["name"],
            "status": "ok",
            "fields": {
                "raw_name": animal["name"],
                "species_label": animal["species_code"],
                "sex_label": animal["sex"],
                "birth_label": animal["birth_date"],
                "weight_label": weight_label,
            },
            "mapped": {
                "public_id": animal["public_id"],
                "weight_kg": animal["weight_kg"],
                "weight_unit": "kg",
                "protection_status": animal["protection_status"],
                "adoption_status": animal["adoption_status"],
                "application_status": animal["application_status"],
                "publication_status": animal["publication_status"],
                "is_hall_of_fame": animal["is_hall_of_fame"],
                "fixture_tab": animal["fixture_tab"],
                "initial_active": animal["initial_active"],
            },
            "issues": ["synthetic sample; not a live crawl record"],
        }
        records.append(record)
        csv_rows.append(
            {
                "public_id": animal["public_id"],
                "slug": animal["slug"],
                "name": animal["name"],
                "species_code": animal["species_code"],
                "weight_kg": animal["weight_kg"] or "",
                "weight_unit": "kg",
                "publication_status": animal["publication_status"],
                "is_hall_of_fame": "true" if animal["is_hall_of_fame"] else "false",
                "fixture_tab": animal["fixture_tab"],
                "initial_active": "true" if animal["initial_active"] else "false",
                "source_url": source_url,
            }
        )
        urls.append(source_url)
    sample_json = {
        "schema_version": SCHEMA_VERSION,
        "fixture_origin": FIXTURE_ORIGIN,
        "note": "20–30 synthetic migration sample rows. Not production import.",
        "records": records,
    }
    return sample_json, csv_rows, urls


def write_csv(path: pathlib.Path, rows: list[dict]) -> None:
    fieldnames = [
        "public_id",
        "slug",
        "name",
        "species_code",
        "weight_kg",
        "weight_unit",
        "publication_status",
        "is_hall_of_fame",
        "fixture_tab",
        "initial_active",
        "source_url",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=fieldnames, lineterminator="\n")
    writer.writeheader()
    for row in rows:
        writer.writerow(row)
    write_bytes(path, buf.getvalue().encode("utf-8"))


def main() -> int:
    FIXTURES.mkdir(parents=True, exist_ok=True)
    SAMPLES.mkdir(parents=True, exist_ok=True)

    images = build_images()
    image_ids = [e["public_id"] for e in images]
    animals = build_animals(image_ids)

    by_tab = {}
    for animal in animals:
        by_tab[animal["fixture_tab"]] = by_tab.get(animal["fixture_tab"], 0) + 1

    honorary_count = by_tab.get("honorary", 0)
    animals_doc = {
        "schema_version": SCHEMA_VERSION,
        "fixture_origin": FIXTURE_ORIGIN,
        "domain_schema_compat": "1.5",
        "note": (
            "Synthetic cards for seed/tests. "
            "155/43/112 mirrors historical list tab DOM structure via "
            "fixture_tab + initial_active — not publication_status split. "
            "is_hall_of_fame marks honorary tab only (37). "
            "Does not claim live inventory size."
        ),
        "counts": {
            "animals": len(animals),
            "initial_active": INITIAL_ACTIVE_COUNT,
            "inactive": INACTIVE_COUNT,
            "unique_images": IMAGE_COUNT,
            "honorary": honorary_count,
            "by_tab": by_tab,
        },
        "animals": animals,
    }

    manifest = {
        "schema_version": SCHEMA_VERSION,
        "fixture_origin": FIXTURE_ORIGIN,
        "domain_schema_compat": "1.5",
        "generation_origin": GENERATION_ORIGIN,
        "generator": "scripts/fixtures/generate.py",
        "fixture_tabs": sorted(TAB_STATUS.keys()),
        "counts": {
            "animals": ANIMAL_COUNT,
            "images": IMAGE_COUNT,
            "initial_active": INITIAL_ACTIVE_COUNT,
            "inactive": INACTIVE_COUNT,
            "honorary": honorary_count,
            "by_tab": by_tab,
        },
        "interpretation": {
            "initial_active_inactive": (
                "selected-tab vs other-tab DOM card counts on public list; "
                "NOT publication_status published vs private"
            ),
            "general_cards": "publication_status=published AND protection_status=in_care",
            "is_hall_of_fame": (
                "strict boolean; true only for honorary fixture_tab (37). "
                "API tab=honorary filters this flag; other tabs exclude it. "
                "Honorary synthetic axes are available+closed (test choice)."
            ),
            "hide_death": "fixtures/edge-cases.json only",
        },
        "rights": {
            "default_rights_status": "self_created",
            "client_photos_rehosted": False,
            "collection_binaries_used": False,
        },
        "images": images,
        "animal_public_ids": [a["public_id"] for a in animals],
    }

    sample_json, csv_rows, urls = build_samples(animals)

    write_bytes(FIXTURES / "animals.json", stable_json(animals_doc))
    write_bytes(FIXTURES / "manifest.json", stable_json(manifest))
    write_bytes(FIXTURES / "baseline.json", stable_json(build_baseline()))
    write_bytes(FIXTURES / "edge-cases.json", stable_json(build_edge_cases()))
    write_bytes(FIXTURES / "schema-mapping.json", stable_json(build_mapping()))
    write_bytes(SAMPLES / "migration-sample.json", stable_json(sample_json))
    write_csv(SAMPLES / "migration-sample.csv", csv_rows)
    urls_text = "# synthetic migration URL sample (not live crawl)\n" + "\n".join(urls) + "\n"
    write_bytes(SAMPLES / "migration-urls.txt", urls_text.encode("utf-8"))

    print(
        f"wrote {ANIMAL_COUNT} animals, {IMAGE_COUNT} png, "
        f"initial_active={INITIAL_ACTIVE_COUNT} inactive={INACTIVE_COUNT} "
        f"by_tab={by_tab}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
