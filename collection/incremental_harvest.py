import csv
import datetime
import json
import os
import sys
import time
from urllib.parse import parse_qsl, urlsplit

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from collector import (
    fetch_url,
    make_source_key,
    normalize_source_url,
    parse_animal_record,
    parse_generic_record
)

JSONL_PATH = "collection/records.jsonl"
URL_CSV_PATH = "collection/url-inventory.csv"
MEDIA_CSV_PATH = "collection/media-inventory.csv"

def load_existing():
    existing_urls = set()
    existing_keys = set()
    if os.path.exists(JSONL_PATH):
        with open(JSONL_PATH, "r", encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    r = json.loads(line)
                    existing_urls.add(normalize_source_url(r["source_url"]))
                    existing_keys.add(r["source_key"])
    return existing_urls, existing_keys

def get_candidate_urls(existing_urls, existing_keys):
    candidates = []
    seen = set()

    if os.path.exists(JSONL_PATH):
        with open(JSONL_PATH, "r", encoding="utf-8") as f:
            for line in f:
                if not line.strip():
                    continue
                r = json.loads(line)
                for link in r.get("links", []):
                    u = link["url"]
                    if not u.startswith("https://weactkorea.org"):
                        continue
                    norm = normalize_source_url(u)
                    skey = make_source_key(u)
                    if norm in existing_urls or skey in existing_keys or norm in seen:
                        continue
                    seen.add(norm)

                    q = dict(parse_qsl(urlsplit(u).query))
                    board_id = q.get("com_board_id")
                    kind = link["kind"]

                    # Priority:
                    # 1: adoptable (board 11)
                    # 2: prepare (board 20)
                    # 3: hof (board 21)
                    # 4: adopted (board 13)
                    # 5: news (board 7)
                    # 6: act (board 16)
                    # 7: thehome (board 18)
                    priority = 99
                    if kind == "animal":
                        if board_id == "11":
                            priority = 1
                        elif board_id == "20":
                            priority = 2
                        elif board_id == "21":
                            priority = 3
                        elif board_id == "13":
                            priority = 4
                    elif kind == "content":
                        if board_id == "7":
                            priority = 5
                        elif board_id == "16":
                            priority = 6
                        elif board_id == "18":
                            priority = 7
                        elif board_id == "19":
                            priority = 8
                        elif board_id == "8":
                            priority = 9
                        elif board_id == "9":
                            priority = 10
                    elif board_id == "19":
                        priority = 8
                    elif board_id == "8":
                        priority = 9
                    elif board_id == "9":
                        priority = 10

                    candidates.append({
                        "priority": priority,
                        "url": u,
                        "kind": kind,
                        "board_id": board_id,
                        "label": link.get("label"),
                        "discovered_from": r["source_url"]
                    })

    candidates.sort(key=lambda x: (x["priority"], x["url"]))
    return candidates

def harvest_batch(limit=70, delay=2.1):
    existing_urls, existing_keys = load_existing()
    candidates = get_candidate_urls(existing_urls, existing_keys)

    print(f"Total pending candidates discovered: {len(candidates)}")
    to_fetch = candidates[:limit]
    print(f"Fetching batch of {len(to_fetch)} items (limit={limit}, delay={delay}s, NO HTML caching)...")

    new_records = []
    success = 0
    blocked = 0
    failed = 0

    for i, item in enumerate(to_fetch, 1):
        url = item["url"]
        kind = item["kind"]
        norm = normalize_source_url(url)
        skey = make_source_key(url)

        if norm in existing_urls or skey in existing_keys:
            continue

        print(f"[{i}/{len(to_fetch)}] (P{item['priority']}) {url}")
        fetched_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
        status_code, html = fetch_url(url)
        print(f"    Status: {status_code}, len: {len(html)}")

        if status_code == 200:
            success += 1
        elif status_code == 403:
            blocked += 1
        else:
            failed += 1

        if kind == "animal":
            rec = parse_animal_record(url, status_code, html, fetched_at)
        else:
            rec = parse_generic_record(url, kind, status_code, html, fetched_at, heading_hint=item.get("label"))

        new_records.append(rec)
        existing_urls.add(norm)
        existing_keys.add(skey)

        # Append immediately to records.jsonl
        with open(JSONL_PATH, "a", encoding="utf-8") as f:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")

        # Append to url-inventory.csv
        with open(URL_CSV_PATH, "a", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=["source_key", "source_url", "page_kind", "status", "discovered_from", "notes"])
            writer.writerow({
                "source_key": rec["source_key"],
                "source_url": rec["source_url"],
                "page_kind": rec["page_kind"],
                "status": rec["status"],
                "discovered_from": item["discovered_from"],
                "notes": f"Batch P{item['priority']} ({item.get('label') or ''})"
            })

        # Append to media-inventory.csv
        if rec["media"]:
            with open(MEDIA_CSV_PATH, "a", encoding="utf-8", newline="") as f:
                writer = csv.DictWriter(f, fieldnames=["source_key", "source_url", "kind", "position", "alt", "width_px", "height_px", "byte_size", "mime_type", "rights_status"])
                for m in rec["media"]:
                    writer.writerow({
                        "source_key": rec["source_key"],
                        "source_url": m["source_url"],
                        "kind": m["kind"],
                        "position": m["position"],
                        "alt": m["alt"] or "",
                        "width_px": m["width_px"] or "",
                        "height_px": m["height_px"] or "",
                        "byte_size": m["byte_size"] or "",
                        "mime_type": m["mime_type"] or "",
                        "rights_status": m["rights_status"]
                    })

        if i < len(to_fetch):
            time.sleep(delay)

    print(f"\nBatch completed: {len(new_records)} items added (success={success}, blocked={blocked}, failed={failed}).")
    return len(new_records)

if __name__ == "__main__":
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 70
    harvest_batch(limit=limit)
