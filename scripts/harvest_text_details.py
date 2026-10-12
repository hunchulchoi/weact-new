#!/usr/bin/env python3
"""
harvest_text_details.py
Non-destructive, zero-image-download text collector for WEACT animals and stories.
- Only requests HTML text (~20KB per page).
- Zero image binary downloads (0 bytes).
- 1.0~1.1s friendly delay between requests to protect server bandwidth and CPU.
- Resumable: writes incrementally to JSONL and skips already-harvested URLs.
"""

import csv
import html as html_module
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
DELAY_SECONDS = 1.05

ANIMAL_OUT_PATH = "collection/harvested-animal-details.jsonl"
STORY_OUT_PATH = "collection/harvested-story-details.jsonl"


def fetch_html(url: str, max_retries: int = 2) -> tuple[int, str]:
    headers = {"User-Agent": USER_AGENT}
    req = urllib.request.Request(url, headers=headers)
    for attempt in range(max_retries + 1):
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                raw = resp.read()
                try:
                    text = raw.decode("cp949")
                except UnicodeDecodeError:
                    text = raw.decode("utf-8", errors="replace")
                return resp.status, text
        except urllib.error.HTTPError as e:
            if e.code in (429, 503, 509) and attempt < max_retries:
                time.sleep(5 * (attempt + 1))
                continue
            return e.code, ""
        except Exception as e:
            if attempt < max_retries:
                time.sleep(3)
                continue
            return 0, ""
    return 0, ""


def parse_animal_html(url: str, html: str) -> dict:
    clean = re.sub(r"<script[^>]*>.*?</script>", "", html, flags=re.S | re.I)
    clean = re.sub(r"<style[^>]*>.*?</style>", "", clean, flags=re.S | re.I)

    fields = {"source_url": url, "harvested_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}

    # Standard two-column table rows
    trs = re.findall(r"<tr[^>]*>(.*?)</tr>", clean, re.S | re.I)
    for tr in trs:
        m = re.search(r"<t[hd][^>]*>(.*?)</t[hd]>\s*<t[hd][^>]*>(.*?)</t[hd]>", tr, re.S | re.I)
        if m:
            k = " ".join(re.sub(r"<[^>]+>", " ", m.group(1)).split())
            v = " ".join(re.sub(r"<[^>]+>", " ", m.group(2)).split())
            if k and v:
                fields[k] = v
        else:
            text_row = " ".join(re.sub(r"<[^>]+>", " ", tr).split())
            if "구조배경" in text_row and "구조배경_전문" not in fields:
                fields["구조배경_전문"] = text_row

    # Full post area body text and raw HTML
    body_m = re.search(r"<(?:td|div)[^>]*id=[\'\"]?post_area[\'\"]?[^>]*>(.*?)</(?:td|div)>", clean, re.S | re.I)
    if body_m:
        raw_body = body_m.group(1).strip()
        fields["body_html"] = raw_body
        fields["body_text"] = " ".join(re.sub(r"<[^>]+>", " ", raw_body).split())

    return fields


def parse_story_html(url: str, html: str) -> dict:
    clean = re.sub(r"<script[^>]*>.*?</script>", "", html, flags=re.S | re.I)
    clean = re.sub(r"<style[^>]*>.*?</style>", "", clean, flags=re.S | re.I)

    fields = {"source_url": url, "harvested_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}

    # Extract metadata from table rows
    trs = re.findall(r"<tr[^>]*>(.*?)</tr>", clean, re.S | re.I)
    for tr in trs:
        m = re.search(r"<t[hd][^>]*>(.*?)</t[hd]>\s*<t[hd][^>]*>(.*?)</t[hd]>", tr, re.S | re.I)
        if m:
            k = " ".join(re.sub(r"<[^>]+>", " ", m.group(1)).split())
            v = " ".join(re.sub(r"<[^>]+>", " ", m.group(2)).split())
            if k in ("제목", "일자", "카테고리", "작성자", "조회수"):
                fields[k] = v

    # Fallback title if not in two-column row
    if "제목" not in fields:
        title_m = re.search(r"<(?:td|span|div)[^>]*class=[\'\"][^\'\"]*title[^\'\"]*[\'\"][^>]*>(.*?)</(?:td|span|div)>", clean, re.S | re.I)
        if title_m:
            fields["제목"] = " ".join(re.sub(r"<[^>]+>", " ", title_m.group(1)).split())

    # Full post area body text and raw HTML
    body_m = re.search(r"<(?:td|div)[^>]*id=[\'\"]?post_area[\'\"]?[^>]*>(.*?)</(?:td|div)>", clean, re.S | re.I)
    if body_m:
        raw_body = body_m.group(1).strip()
        fields["body_html"] = raw_body
        breaks = re.sub(r"<(?:br\b[^>]*|/(?:p|div|li|h[1-6]|blockquote))>", "\n", raw_body, flags=re.I)
        lines = [" ".join(html_module.unescape(re.sub(r"<[^>]+>", " ", line)).split()) for line in breaks.splitlines()]
        fields["body_text"] = "\n".join(line for line in lines if line)

    return fields


def load_existing_urls(path: str) -> set[str]:
    urls = set()
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    data = json.loads(line)
                    if "source_url" in data:
                        urls.add(data["source_url"])
                except Exception:
                    pass
    return urls


def main():
    print("=== WEACT Pure Text Harvesting Pipeline Started ===")
    print(f"Safety Mode: Zero image binary downloads | Rate limit: {DELAY_SECONDS}s per request")

    # Load targets
    animal_urls = []
    content_urls = []
    with open("collection/url-inventory.csv", "r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            kind = row.get("page_kind")
            url = row.get("source_url")
            if kind == "animal" and url:
                animal_urls.append(url)
            elif kind == "content" and url:
                content_urls.append(url)

    # De-duplicate while preserving order
    animal_urls = list(dict.fromkeys(animal_urls))
    content_urls = list(dict.fromkeys(content_urls))

    print(f"Target Animals: {len(animal_urls)} URLs")
    print(f"Target Contents: {len(content_urls)} URLs")

    # 1. Harvest Animals
    existing_animals = load_existing_urls(ANIMAL_OUT_PATH)
    print(f"Existing harvested animals: {len(existing_animals)}")
    with open(ANIMAL_OUT_PATH, "a", encoding="utf-8") as out_f:
        for i, url in enumerate(animal_urls, 1):
            if url in existing_animals:
                continue
            status, html = fetch_html(url)
            if status == 200:
                record = parse_animal_html(url, html)
                name = record.get("이름", "알수없음")
                body_len = len(record.get("body_text", ""))
                out_f.write(json.dumps(record, ensure_ascii=False) + "\n")
                out_f.flush()
                print(f"[Animal {i}/{len(animal_urls)}] {name} - {len(html)} bytes (body {body_len} chars) - OK")
            else:
                print(f"[Animal {i}/{len(animal_urls)}] Failed status {status} - {url}", file=sys.stderr)
            time.sleep(DELAY_SECONDS)

    print("\n--- Animal text harvesting completed ---\n")

    # 2. Harvest Stories/Contents
    existing_stories = load_existing_urls(STORY_OUT_PATH)
    print(f"Existing harvested contents: {len(existing_stories)}")
    with open(STORY_OUT_PATH, "a", encoding="utf-8") as out_f:
        for i, url in enumerate(content_urls, 1):
            if url in existing_stories:
                continue
            status, html = fetch_html(url)
            if status == 200:
                record = parse_story_html(url, html)
                title = record.get("제목", "제목없음")[:25]
                body_len = len(record.get("body_text", ""))
                out_f.write(json.dumps(record, ensure_ascii=False) + "\n")
                out_f.flush()
                print(f"[Story {i}/{len(content_urls)}] {title}... - {len(html)} bytes (body {body_len} chars) - OK")
            else:
                print(f"[Story {i}/{len(content_urls)}] Failed status {status} - {url}", file=sys.stderr)
            time.sleep(DELAY_SECONDS)

    print("\n=== All text harvesting completed successfully! ===")


if __name__ == "__main__":
    main()
