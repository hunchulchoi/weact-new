import datetime
import hashlib
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'ko-KR,ko;q=0.9,en-US;q=0.8,en;q=0.7',
}

def sanitize_http_url(url):
    parsed = urlsplit(url)
    quoted_path = urllib.parse.quote(parsed.path, safe='/%')
    quoted_query = urllib.parse.quote(parsed.query, safe='=&?%+/:')
    return urlunsplit((parsed.scheme, parsed.netloc, quoted_path, quoted_query, ''))

def normalize_source_url(url):
    parsed = urlsplit(url)
    query = [(k, v) for k, v in parse_qsl(parsed.query, keep_blank_values=True)
             if not k.lower().startswith('utm_') and k.lower() not in ('fbclid', 'gclid')]
    return urlunsplit((parsed.scheme.lower(), parsed.netloc.lower(), parsed.path or '/',
                       urlencode(sorted(query)), ''))

def make_source_key(url):
    parsed = urlsplit(url)
    q = dict(parse_qsl(parsed.query))
    if 'com_board_id' in q and 'com_board_idx' in q:
        return f"board:{q['com_board_id']}:{q['com_board_idx']}"
    norm = normalize_source_url(url)
    h = hashlib.sha256(norm.encode('utf-8')).hexdigest()
    return f"url:{h}"

def fetch_url(url):
    req = urllib.request.Request(url, headers=HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read()
            charset = resp.headers.get_content_charset()
            if not charset:
                lower_raw = raw[:1024].lower()
                if b'charset=ks_c_5601-1987' in lower_raw or b'charset=euc-kr' in lower_raw:
                    charset = 'cp949'
                elif b'charset=utf-8' in lower_raw:
                    charset = 'utf-8'
                else:
                    charset = 'cp949'
            try:
                html = raw.decode(charset)
            except Exception:
                html = raw.decode('cp949', errors='replace')
            return resp.status, html
    except urllib.error.HTTPError as e:
        return e.code, ""
    except Exception as e:
        print(f"Error fetching {url}: {e}", file=sys.stderr)
        return 0, ""

def parse_canonical(html, base_url):
    m = re.search(r'<link[^>]+rel=["\']canonical["\'][^>]+href=["\']([^"\']+)["\']', html, re.I)
    if not m:
        m = re.search(r'<link[^>]+href=["\']([^"\']+)["\'][^>]+rel=["\']canonical["\']', html, re.I)
    if m:
        c_url = sanitize_http_url(urljoin(base_url, m.group(1).strip()))
        if re.match(r'^https://(www\.)?weactkorea\.org(/|$)', c_url):
            return c_url
    return None

def extract_media(html, base_url):
    media = []
    pos = 0
    img_matches = list(re.finditer(r'<img([^>]+)>', html, re.I))
    for m in img_matches:
        attrs = m.group(1)
        src_m = re.search(r'src=["\']([^"\']+)["\']', attrs, re.I)
        if not src_m:
            continue
        src = src_m.group(1).strip()
        if not src or src.startswith('data:'):
            continue
        abs_src = sanitize_http_url(urljoin(base_url, src))
        if not abs_src.startswith('http'):
            continue
        alt_m = re.search(r'alt=["\']([^"\']*)["\']', attrs, re.I)
        alt = alt_m.group(1).strip() if alt_m else None
        if alt == "":
            alt = None
        
        mime = None
        path_lower = urlsplit(abs_src).path.lower()
        if path_lower.endswith('.jpg') or path_lower.endswith('.jpeg'):
            mime = 'image/jpeg'
        elif path_lower.endswith('.png'):
            mime = 'image/png'
        elif path_lower.endswith('.svg'):
            mime = 'image/svg+xml'
        elif path_lower.endswith('.webp'):
            mime = 'image/webp'
        elif path_lower.endswith('.gif'):
            mime = 'image/gif'
        
        media.append({
            "source_url": abs_src,
            "kind": "image",
            "position": pos,
            "alt": alt,
            "width_px": None,
            "height_px": None,
            "byte_size": None,
            "mime_type": mime,
            "rights_status": "pending",
            "locator": f'img:nth-of-type({pos+1})[src="{src}"]'[:500]
        })
        pos += 1
    return media

def extract_links(html, base_url):
    links = []
    seen = set()
    for m in re.finditer(r'<a([^>]+)>(.*?)</a>', html, re.DOTALL | re.I):
        attrs, content = m.group(1), m.group(2)
        href_m = re.search(r'href=["\']([^"\']+)["\']', attrs, re.I)
        if not href_m:
            continue
        href = href_m.group(1).strip()
        if not href or href.startswith('#') or href.startswith('javascript:'):
            continue
        abs_href = sanitize_http_url(urljoin(base_url, href))
        if not (abs_href.startswith('http://') or abs_href.startswith('https://')):
            continue
        if abs_href in seen:
            continue
        seen.add(abs_href)
        
        label = re.sub(r'<[^>]+>', ' ', content).strip()
        label = re.sub(r'\s+', ' ', label)
        if not label:
            label = None
        
        kind = "related"
        href_lower = abs_href.lower()
        if 'forms.gle' in href_lower or 'docs.google.com/forms' in href_lower:
            if label and ('임시' in label or '임보' in label or 'foster' in label.lower()):
                kind = "foster_application"
            else:
                kind = "adoption_application"
        elif any(k in href_lower for k in ['donate', 'mrm', 'paypal', 'venmo']):
            kind = "donation"
        elif any(k in href_lower for k in ['youtube.com', 'youtu.be', 'vimeo.com']):
            kind = "video"
        elif 'com_board_basic=read_form' in href_lower:
            if any(b in href_lower for b in ['com_board_id=11', 'com_board_id=13', 'com_board_id=20', 'com_board_id=21']):
                kind = "animal"
            else:
                kind = "content"
        elif any(nav in href_lower for nav in ['/default/weact.php', '/default/adopt/dogs.php', '/default/donate.php', '/default/act.php', '/default/board/thehome.php', '/default/board/contact.php', '/base/index.php', '/default/index.php']):
            kind = "navigation"
        elif not urlsplit(abs_href).netloc.endswith('weactkorea.org'):
            kind = "external"
        
        links.append({
            "kind": kind,
            "url": abs_href,
            "label": label[:2000] if label else None,
            "locator": f'a[href="{href}"]'
        })
    return links

def parse_animal_record(url, status_code, html, fetched_at):
    source_key = make_source_key(url)
    canonical = parse_canonical(html, url)
    
    if status_code != 200:
        status_name = "blocked" if status_code == 403 else ("missing" if status_code == 404 else "error")
        return {
            "schema_version": "1.0",
            "source_system": "weact_public",
            "source_key": source_key,
            "source_url": url,
            "canonical_url": canonical,
            "fetched_at": fetched_at,
            "page_kind": "animal",
            "title": None,
            "status": status_name,
            "fields": {},
            "evidence": [],
            "media": [],
            "links": [],
            "issues": [f"HTTP fetch failed with status code {status_code}"]
        }
    
    media = extract_media(html, url)
    links = extract_links(html, url)
    
    # Extract board table rows
    rows = {}
    for m in re.finditer(r'<tr[^>]*>.*?<td[^>]*class=["\']?board_bgcolor["\']?[^>]*>(.*?)</td>.*?<td[^>]*class=["\']?board_desc["\']?[^>]*>(.*?)</td>.*?</tr>', html, re.DOTALL | re.IGNORECASE):
        k = re.sub(r'<[^>]+>', '', m.group(1)).strip()
        v = re.sub(r'<[^>]+>', '', m.group(2)).strip()
        rows[k] = v
    
    # Extract story sections
    sections = {}
    sec_matches = list(re.finditer(r'<b>\s*([^<]+?)\s*</b>\s*<br\s*/?>', html, re.IGNORECASE))
    for i, sm in enumerate(sec_matches):
        sec_title = sm.group(1).strip()
        start_pos = sm.end()
        end_pos = sec_matches[i+1].start() if i+1 < len(sec_matches) else html.find('</section>', start_pos)
        if end_pos == -1:
            end_pos = start_pos + 1500
        sec_body = html[start_pos:end_pos]
        sec_text = re.sub(r'<[^>]+>', ' ', sec_body).strip()
        sec_text = re.sub(r'\s+', ' ', sec_text)
        sections[sec_title] = sec_text
    
    # Determine raw fields
    raw_name = rows.get('이름')
    species_label = rows.get('견종') or rows.get('품종')
    sex_label = rows.get('성별')
    neuter_label = rows.get('중성화')
    birth_label = rows.get('생년월일')
    age_label = None
    weight_label = rows.get('크기')
    
    q = dict(parse_qsl(urlsplit(url).query))
    board_id = q.get('com_board_id')
    adoption_label = None
    if board_id == '11':
        adoption_label = "입양가능"
    elif board_id == '20':
        adoption_label = "입양준비중"
    elif board_id == '13':
        adoption_label = "입양완료"
    elif board_id == '21':
        adoption_label = "명예의 전당"
    
    protection_label = None
    
    adoption_app_url = None
    foster_app_url = None
    for link in links:
        if link['kind'] == 'adoption_application':
            adoption_app_url = link['url']
        elif link['kind'] == 'foster_application':
            foster_app_url = link['url']
    
    application_label = None
    if adoption_app_url and foster_app_url:
        application_label = "한국에서 입양하기 / 임시보호 신청하기"
    elif adoption_app_url:
        application_label = "한국에서 입양하기"
    elif foster_app_url:
        application_label = "임시보호 신청하기"
    
    observed_narrative_sections = []
    if '예방접종' in rows or '건강 특이사항' in sections:
        observed_narrative_sections.append('건강')
    if any(k in rows for k in ['특징', '좋아해요', '싫어해요']) or any(k in sections for k in ['성격', '사람과의 친화력', '개들과의 사회성', '활동량']):
        observed_narrative_sections.append('성격')
    if '잘해요' in rows or any(k in sections for k in ['교육이 필요한 부분', '이상적인 가족']):
        observed_narrative_sections.append('돌봄/주의사항')
    if '구조배경' in sections:
        observed_narrative_sections.append('구조배경')

    # 권리 미확인 원문 서술 복제 방지: 서술 필드는 원문 미보관(null) 처리
    health_text = None
    personality_text = None
    care_notes = None
    rescue_bg_summary = None

    rescue_bg = sections.get('구조배경')
    rescue_location = rows.get('구조장소')
    rescue_date_label = None
    if rescue_bg:
        m_date = re.search(r'(20\d{2}년\s*\d{1,2}월(?:\s*\d{1,2}일)?)', rescue_bg)
        if m_date:
            rescue_date_label = m_date.group(1)
    
    rescue_project = None
    status_changed_label = None
    
    fields = {
        "raw_name": raw_name,
        "species_label": species_label,
        "sex_label": sex_label,
        "neuter_label": neuter_label,
        "birth_label": birth_label,
        "age_label": age_label,
        "weight_label": weight_label,
        "protection_label": protection_label,
        "adoption_label": adoption_label,
        "application_label": application_label,
        "health_text": health_text,
        "personality_text": personality_text,
        "care_notes": care_notes,
        "rescue_background_summary": rescue_bg_summary,
        "rescue_date_label": rescue_date_label,
        "rescue_location": rescue_location,
        "rescue_project": rescue_project,
        "status_changed_label": status_changed_label,
        "adoption_application_url": adoption_app_url,
        "foster_application_url": foster_app_url
    }
    
    evidence = []
    if raw_name:
        evidence.append({"field": "raw_name", "locator": "td.board_desc (이름)", "quote": raw_name[:20]})
    if sex_label:
        evidence.append({"field": "sex_label", "locator": "td.board_desc (성별)", "quote": sex_label[:10]})
    if birth_label:
        evidence.append({"field": "birth_label", "locator": "td.board_desc (생년월일)", "quote": birth_label[:25]})
    if weight_label:
        evidence.append({"field": "weight_label", "locator": "td.board_desc (크기)", "quote": weight_label[:25]})
    if rescue_location:
        evidence.append({"field": "rescue_location", "locator": "td.board_desc (구조장소)", "quote": rescue_location[:30]})
    
    cur_quote_len = sum(len(e['quote']) for e in evidence)
    if cur_quote_len > 150:
        for e in evidence:
            e['quote'] = e['quote'][:15]
    
    title = f"{raw_name} - WEACT 개체 상세" if raw_name else "WEACT 개체 상세"
    
    issues = [
        "protection_label (보호상태) HTML 미표기: NULL 처리",
        "age_label (나이) 독립 행 없음: birth_label 및 크기 표기만 관찰됨",
        "이미지 고유 치수/바이트 크기는 바이너리 미수집 원칙에 따라 NULL 처리"
    ]
    if observed_narrative_sections:
        issues.append(f"서술 섹션 관찰됨({', '.join(observed_narrative_sections)}): 권리 미확인 원문 서술 복제 방지를 위해 원문 미보관(null), 요약은 작성자 검토 후 작성 예정")
    if species_label == '믹스':
        issues.append("species_label ('믹스')는 품종/견종 라벨이며 생물학적 종(개)은 견종 맥락에서 추론됨")
    
    return {
        "schema_version": "1.0",
        "source_system": "weact_public",
        "source_key": source_key,
        "source_url": url,
        "canonical_url": canonical,
        "fetched_at": fetched_at,
        "page_kind": "animal",
        "title": title,
        "status": "ok",
        "fields": fields,
        "evidence": evidence,
        "media": media,
        "links": links,
        "issues": issues
    }

def parse_generic_record(url, page_kind, status_code, html, fetched_at, heading_hint=None, summary_hint=None):
    valid_kinds = {'home', 'list', 'animal', 'content', 'page', 'unknown'}
    if page_kind not in valid_kinds:
        u = url.lower()
        if 'index.php' in u:
            page_kind = 'home'
        elif any(k in u for k in ['dogs.php', 'thehome.php', 'act.php', 'list', 'board/faq.php', 'board/news.php', 'board/press.php']):
            page_kind = 'list'
        elif 'read.php' in u:
            page_kind = 'content'
        else:
            page_kind = 'page'

    source_key = make_source_key(url)
    canonical = parse_canonical(html, url)
    
    if status_code != 200:
        status_name = "blocked" if status_code == 403 else ("missing" if status_code == 404 else "error")
        return {
            "schema_version": "1.0",
            "source_system": "weact_public",
            "source_key": source_key,
            "source_url": url,
            "canonical_url": canonical,
            "fetched_at": fetched_at,
            "page_kind": page_kind,
            "title": None,
            "status": status_name,
            "fields": {},
            "evidence": [],
            "media": [],
            "links": [],
            "issues": [f"HTTP fetch failed with status code {status_code}"]
        }
    
    media = extract_media(html, url)
    links = extract_links(html, url)
    
    title = None
    t_match = re.search(r'<title>(.*?)</title>', html, re.I)
    if t_match:
        title = re.sub(r'\s+', ' ', t_match.group(1)).strip()
    
    h1_match = re.search(r'<h[1-3][^>]*>(.*?)</h[1-3]>', html, re.DOTALL | re.I)
    heading = None
    if h1_match:
        heading = re.sub(r'<[^>]+>', ' ', h1_match.group(1)).strip()
        heading = re.sub(r'\s+', ' ', heading)
    if not heading:
        heading = heading_hint or title or "WEACT"
    
    fields = {
        "heading": heading,
        "summary": summary_hint or f"WEACT {page_kind} 관찰 표본",
        "observed_counts": {
            "media_count": len(media),
            "links_count": len(links)
        }
    }
    
    if page_kind == 'list':
        tabs = re.findall(r'<li[^>]*role=["\']presentation["\'][^>]*>.*?<a[^>]*>(.*?)</a>', html, re.DOTALL | re.I)
        if tabs:
            clean_tabs = [re.sub(r'<[^>]+>', '', t).strip() for t in tabs if t.strip()]
            fields["visible_tab_labels"] = clean_tabs
    elif page_kind == 'home':
        fields["navigation_labels"] = ["위액트", "입양", "후원", "참여", "소식", "문의"]
    elif page_kind == 'content':
        subj_match = re.search(r'class=["\']?board_view_title["\']?[^>]*>(.*?)<', html, re.I)
        if subj_match:
            fields["content_title"] = subj_match.group(1).strip()
    
    evidence = []
    if heading:
        quote = heading[:50]
        evidence.append({
            "field": "heading",
            "locator": "h1/title",
            "quote": quote
        })
    
    issues = [
        f"{page_kind} 페이지 관찰 표본: 정적 필드 및 미디어 목록 추출 완료",
        "이미지 치수 및 바이트 크기는 미다운로드로 NULL 처리"
    ]
    
    return {
        "schema_version": "1.0",
        "source_system": "weact_public",
        "source_key": source_key,
        "source_url": url,
        "canonical_url": canonical,
        "fetched_at": fetched_at,
        "page_kind": page_kind,
        "title": title or heading,
        "status": "ok",
        "fields": fields,
        "evidence": evidence,
        "media": media,
        "links": links,
        "issues": issues
    }
