import csv
import datetime
import json
import os
import sys
import time

from collector import (
    fetch_url,
    make_source_key,
    parse_animal_record,
    parse_generic_record
)

TARGETS = [
    # 1. Main landing & seed
    {
        "url": "https://weactkorea.org/default/",
        "kind": "home",
        "discovered_from": "seed",
        "notes": "메인 홈페이지"
    },
    {
        "url": "https://weactkorea.org/default/adopt/dogs.php",
        "kind": "list",
        "discovered_from": "seed",
        "notes": "입양 목록 및 4개 탭(입양가능/입양준비중/입양완료/명예의전당) 복합 뷰"
    },
    # 2. Animals from adoptable (board_id 11)
    {
        "url": "https://weactkorea.org/base/adopt/adoptable.php?com_board_basic=read_form&com_board_idx=596&com_board_id=11",
        "kind": "animal",
        "discovered_from": "seed",
        "notes": "입양가능 개체 표본 (푸치)"
    },
    {
        "url": "https://weactkorea.org/base/adopt/adoptable.php?com_board_basic=read_form&com_board_idx=256&com_board_id=11",
        "kind": "animal",
        "discovered_from": "seed",
        "notes": "입양가능 개체 표본 (단테)"
    },
    {
        "url": "https://weactkorea.org/base/adopt/adoptable.php?com_board_basic=read_form&com_board_idx=766&com_board_id=11",
        "kind": "animal",
        "discovered_from": "dogs.php",
        "notes": "입양가능 최신 개체 표본"
    },
    {
        "url": "https://weactkorea.org/base/adopt/adoptable.php?com_board_basic=read_form&com_board_idx=765&com_board_id=11",
        "kind": "animal",
        "discovered_from": "dogs.php",
        "notes": "입양가능 개체 표본"
    },
    # 3. Animals from prepare (board_id 20)
    {
        "url": "https://weactkorea.org/base/adopt/prepare.php?com_board_basic=read_form&com_board_idx=784&com_board_id=20",
        "kind": "animal",
        "discovered_from": "dogs.php",
        "notes": "입양준비중 개체 표본 (지기)"
    },
    {
        "url": "https://weactkorea.org/base/adopt/prepare.php?com_board_basic=read_form&com_board_idx=783&com_board_id=20",
        "kind": "animal",
        "discovered_from": "dogs.php",
        "notes": "입양준비중 개체 표본 (하치)"
    },
    # 4. Animals from adopted (board_id 13)
    {
        "url": "https://weactkorea.org/base/adopt/adopted.php?com_board_basic=read_form&com_board_idx=623&com_board_id=13",
        "kind": "animal",
        "discovered_from": "dogs.php",
        "notes": "입양완료 개체 표본 (산들)"
    },
    {
        "url": "https://weactkorea.org/base/adopt/adopted.php?com_board_basic=read_form&com_board_idx=622&com_board_id=13",
        "kind": "animal",
        "discovered_from": "dogs.php",
        "notes": "입양완료 개체 표본 (뽀뽀)"
    },
    {
        "url": "https://weactkorea.org/base/adopt/adopted.php?com_board_basic=read_form&com_board_idx=621&com_board_id=13",
        "kind": "animal",
        "discovered_from": "dogs.php",
        "notes": "입양완료 개체 표본 (로미오)"
    },
    # 5. Animals from hall of fame (board_id 21)
    {
        "url": "https://weactkorea.org/base/adopt/hof.php?com_board_basic=read_form&com_board_idx=25&com_board_id=21",
        "kind": "animal",
        "discovered_from": "dogs.php",
        "notes": "명예의 전당 개체 표본 (튼튼)"
    },
    {
        "url": "https://weactkorea.org/base/adopt/hof.php?com_board_basic=read_form&com_board_idx=24&com_board_id=21",
        "kind": "animal",
        "discovered_from": "dogs.php",
        "notes": "명예의 전당 개체 표본 (기적)"
    },
    # 6. Representative menu & policy pages
    {
        "url": "https://weactkorea.org/default/weact.php",
        "kind": "page",
        "discovered_from": "navigation",
        "notes": "위액트 소개 대표 페이지"
    },
    {
        "url": "https://weactkorea.org/default/donate.php",
        "kind": "page",
        "discovered_from": "navigation",
        "notes": "후원 안내 대표 페이지"
    },
    {
        "url": "https://weactkorea.org/default/act.php",
        "kind": "page",
        "discovered_from": "navigation",
        "notes": "참여/봉사 대표 페이지"
    },
    {
        "url": "https://weactkorea.org/default/board/contact.php",
        "kind": "page",
        "discovered_from": "navigation",
        "notes": "문의 대표 페이지"
    },
    {
        "url": "https://weactkorea.org/default/information/provision.php",
        "kind": "page",
        "discovered_from": "footer",
        "notes": "이용약관 대표 페이지"
    },
    {
        "url": "https://weactkorea.org/default/information/privacy.php",
        "kind": "page",
        "discovered_from": "footer",
        "notes": "개인정보 처리방침 대표 페이지"
    },
    # 7. News & Reviews lists
    {
        "url": "https://weactkorea.org/default/board/thehome.php",
        "kind": "list",
        "discovered_from": "navigation",
        "notes": "소식/입양후기 목록 대표 페이지 (com_board_id=18)"
    },
    {
        "url": "https://weactkorea.org/default/board/act.php",
        "kind": "list",
        "discovered_from": "thehome.php tab",
        "notes": "구조 소식 목록 대표 페이지 (com_board_id=16)"
    },
    {
        "url": "https://weactkorea.org/default/board/news.php",
        "kind": "list",
        "discovered_from": "thehome.php tab",
        "notes": "공지사항 목록 대표 페이지 (com_board_id=7)"
    },
    # 8. Content / Stories details
    {
        "url": "https://weactkorea.org/base/board/thehome_read.php?com_board_basic=read_form&com_board_idx=413&com_board_id=18",
        "kind": "content",
        "discovered_from": "thehome.php",
        "notes": "소식/근황 상세 표본 (녹스네 소식)"
    },
    {
        "url": "https://weactkorea.org/base/board/thehome_read.php?com_board_basic=read_form&com_board_idx=367&com_board_id=18",
        "kind": "content",
        "discovered_from": "thehome.php",
        "notes": "입양후기 상세 표본 (밤톨, 설기 입양 후기)"
    },
    {
        "url": "https://weactkorea.org/base/board/thehome_read.php?com_board_basic=read_form&com_board_idx=341&com_board_id=18",
        "kind": "content",
        "discovered_from": "thehome.php",
        "notes": "비반려견(염소) 소식 상세 표본"
    },
    {
        "url": "https://weactkorea.org/base/board/act_read.php?com_board_basic=read_form&com_board_idx=420&com_board_id=16",
        "kind": "content",
        "discovered_from": "act.php",
        "notes": "구조소식 상세 표본 (마포구 불법 신종 펫숍)"
    },
    {
        "url": "https://weactkorea.org/base/board/news_read.php?com_board_basic=read_form&com_board_idx=63&com_board_id=7",
        "kind": "content",
        "discovered_from": "news.php",
        "notes": "공지사항 상세 표본 (위액트마켓 공지)"
    }
]

def main():
    print(f"Starting harvest of {len(TARGETS)} targets (concurrency=1, delay=2.1s)...")
    records = []
    url_inventory_rows = []
    media_inventory_rows = []

    success_count = 0
    blocked_count = 0
    error_count = 0

    for i, target in enumerate(TARGETS, 1):
        url = target["url"]
        kind = target["kind"]
        discovered_from = target["discovered_from"]
        notes = target["notes"]
        
        print(f"[{i}/{len(TARGETS)}] Fetching {url} ...")
        fetched_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
        status_code, html = fetch_url(url)
        print(f"    Status: {status_code}, length: {len(html)}")

        if status_code == 200:
            success_count += 1
            rec_status = "ok"
        elif status_code == 403:
            blocked_count += 1
            rec_status = "blocked"
        else:
            error_count += 1
            rec_status = "missing" if status_code == 404 else "error"

        if kind == "animal":
            rec = parse_animal_record(url, status_code, html, fetched_at)
        else:
            rec = parse_generic_record(url, kind, status_code, html, fetched_at, heading_hint=notes)
        
        records.append(rec)

        # Inventory rows
        url_inventory_rows.append({
            "source_key": rec["source_key"],
            "source_url": rec["source_url"],
            "page_kind": rec["page_kind"],
            "status": rec["status"],
            "discovered_from": discovered_from,
            "notes": notes
        })

        for m in rec["media"]:
            media_inventory_rows.append({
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

        # Sleep >= 2 seconds
        if i < len(TARGETS):
            time.sleep(2.1)

    # Write records.jsonl
    jsonl_path = "collection/records.jsonl"
    with open(jsonl_path, "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"Wrote {len(records)} records to {jsonl_path}")

    # Write url-inventory.csv
    url_csv_path = "collection/url-inventory.csv"
    with open(url_csv_path, "w", encoding="utf-8", newline="") as f:
        fieldnames = ["source_key", "source_url", "page_kind", "status", "discovered_from", "notes"]
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(url_inventory_rows)
    print(f"Wrote {len(url_inventory_rows)} rows to {url_csv_path}")

    # Write media-inventory.csv
    media_csv_path = "collection/media-inventory.csv"
    with open(media_csv_path, "w", encoding="utf-8", newline="") as f:
        fieldnames = ["source_key", "source_url", "kind", "position", "alt", "width_px", "height_px", "byte_size", "mime_type", "rights_status"]
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(media_inventory_rows)
    print(f"Wrote {len(media_inventory_rows)} rows to {media_csv_path}")

    print(f"Finished: success={success_count}, blocked={blocked_count}, error={error_count}")

if __name__ == "__main__":
    main()
