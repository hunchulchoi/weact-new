#!/usr/bin/env python3
"""Prepare three factual, source-linked news entries; never copy article bodies.

Only observed Korean WEACT article URLs are fetched. This module has no DB,
storage, credential, or service integration. The default run performs three
bounded GETs with no redirect following and writes metadata plus observations.
"""
from __future__ import annotations

import argparse
import copy
from datetime import date, datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import time
from urllib.parse import parse_qsl, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

BOARDS = {18: ('thehome_read.php', 'adoption_updates'),
          16: ('act_read.php', 'rescue'), 7: ('news_read.php', 'notices')}
MAX_BYTES = 2 * 1024 * 1024
TITLE_CLASSES = {'board_view_title', 'board_title', 'bbs_view_title', 'bbs_title',
                 'read_title', 'view_title', 'board_view_subject', 'bbs_view_subject'}
DATE_CLASSES = {'board_view_date', 'bbs_view_date', 'read_date', 'view_date'}


def validate_url(url: str) -> tuple[int, int]:
    if not isinstance(url, str) or any(c.isspace() or ord(c) < 32 or ord(c) == 127 for c in url):
        raise ValueError('Invalid article URL characters')
    parts = urlsplit(url)
    if parts.scheme != 'https' or parts.netloc != 'weactkorea.org' or '#' in url or '\\' in url:
        raise ValueError('Article URL outside approved HTTPS host')
    pairs = parse_qsl(parts.query, keep_blank_values=True)
    query = dict(pairs)
    if (len(pairs) != 3 or len(query) != 3
            or set(query) != {'com_board_basic', 'com_board_id', 'com_board_idx'}
            or query['com_board_basic'] != 'read_form'
            or not re.fullmatch(r'[1-9][0-9]{0,8}', query['com_board_id'])
            or not re.fullmatch(r'[1-9][0-9]{0,8}', query['com_board_idx'])):
        raise ValueError('Invalid article board identity')
    board, index = int(query['com_board_id']), int(query['com_board_idx'])
    if board not in BOARDS or parts.path != '/base/board/' + BOARDS[board][0]:
        raise ValueError('Article URL is not the selected Korean board')
    return board, index


def select_records(records: list[dict]) -> list[dict]:
    selected = {}
    for record in records:
        if (not isinstance(record, dict) or record.get('source_system') != 'weact_public'
                or record.get('status') != 'ok' or record.get('page_kind') != 'content'):
            continue
        try:
            board, index = validate_url(record.get('source_url'))
        except ValueError:
            continue
        if record.get('source_key') != f'board:{board}:{index}':
            raise ValueError('Observation source key does not match article URL')
        if board not in selected or index > selected[board][0]:
            selected[board] = (index, record)
    if set(selected) != set(BOARDS):
        raise ValueError('Need one observed article from each selected Korean board')
    return [selected[board][1] for board in BOARDS]


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ValueError('Article redirects are not followed')


def decode_html(body: bytes, header_charset: str | None = None) -> str:
    match = re.search(br'charset\s*=\s*["\']?([a-zA-Z0-9_.-]+)', body[:8192], re.I)
    meta = match.group(1).decode('ascii') if match else None
    aliases = {'utf-8': 'utf-8', 'utf8': 'utf-8', 'euc-kr': 'cp949',
               'ks_c_5601-1987': 'cp949', 'ksc5601': 'cp949', 'cp949': 'cp949'}
    candidates = [aliases.get((name or '').lower()) for name in [meta, header_charset]]
    candidates += ['utf-8', 'cp949']
    for charset in dict.fromkeys(candidates):
        if charset is None:
            continue
        try:
            return body.decode(charset, errors='strict')
        except UnicodeDecodeError:
            continue
    raise ValueError('Article encoding cannot be decoded without data loss')


def fetch_html(url: str, *, opener=None, max_bytes: int = MAX_BYTES) -> str:
    validate_url(url)
    opener = opener or build_opener(ProxyHandler({}), NoRedirect())
    request = Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; WEACT-source-metadata/1.0)',
                                    'Accept': 'text/html', 'Accept-Language': 'ko-KR,ko;q=0.9'})
    with opener.open(request, timeout=25) as response:
        if response.geturl() != url or getattr(response, 'status', 200) != 200:
            raise ValueError('Article response changed source or returned an error')
        body = response.read(max_bytes + 1)
        charset = response.headers.get_content_charset() if hasattr(response.headers, 'get_content_charset') else None
    if len(body) > max_bytes:
        raise ValueError('Article HTML exceeds size limit')
    return decode_html(body, charset)


class Node:
    def __init__(self, tag, attrs=()):
        self.tag = tag
        self.attrs = dict(attrs)
        self.children = []

    def text(self):
        if self.tag in {'script', 'style', 'noscript'}:
            return ''
        return ' '.join(c.text() if isinstance(c, Node) else c for c in self.children)

    def nodes(self):
        yield self
        for child in self.children:
            if isinstance(child, Node):
                yield from child.nodes()


class ArticleParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node('document')
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        if tag in {'td', 'th'} and self.stack[-1].tag in {'td', 'th'}:
            self.stack.pop()
        node = Node(tag, attrs)
        self.stack[-1].children.append(node)
        if tag not in {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'}:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def clean_text(text):
    return re.sub(r'\s+', ' ', text.replace('\xa0', ' ')).strip()


def publication_date(text: str) -> str:
    match = re.match(r'^(\d{4})\s*(?:[./-]|년)\s*(\d{1,2})\s*(?:[./-]|월)\s*(\d{1,2})(?:일)?(?:\s|$)', text)
    if not match:
        raise ValueError('Explicit article date has an unsupported format')
    try:
        return date(*(int(value) for value in match.groups())).isoformat()
    except ValueError as exc:
        raise ValueError('Invalid explicit article date') from exc


def parse_article(html: str) -> dict:
    parser = ArticleParser()
    parser.feed(html)
    titles, dates = [], []
    for node in parser.root.nodes():
        classes = set(node.attrs.get('class', '').split())
        text = clean_text(node.text())
        # Legacy skins sometimes apply a title/date CSS class to the label cell.
        # Its neighboring value is extracted by the metadata-row rule below.
        if classes & TITLE_CLASSES and node.tag != 'tr' and text.rstrip(':：') not in {'제목', 'Title'}:
            titles.append((text, node.tag + '.' + sorted(classes & TITLE_CLASSES)[0]))
        if classes & DATE_CLASSES and text.rstrip(':：') not in {'작성일', '등록일', '날짜', 'Date'}:
            dates.append((text, node.tag + '.' + sorted(classes & DATE_CLASSES)[0]))
        if node.tag == 'tr':
            cells = [child for child in node.children if isinstance(child, Node) and child.tag in {'th', 'td'}]
            for index, cell in enumerate(cells[:-1]):
                label = clean_text(cell.text()).rstrip(':：')
                value = clean_text(cells[index + 1].text())
                if label in {'제목', 'Title'}:
                    titles.append((value, 'tr[제목] > td'))
                if label in {'작성일', '등록일', '날짜', 'Date'}:
                    dates.append((value, 'tr[' + label + '] > td'))
    unique_titles = dict(titles)
    if len(unique_titles) != 1:
        raise ValueError('Missing or ambiguous article title metadata')
    title, title_locator = next(iter(unique_titles.items()))
    if (not title or len(title) > 255 or title.upper() == 'WEACT'
            or '관찰 표본' in title or any(ord(c) < 32 or ord(c) == 127 for c in title)):
        raise ValueError('Article title is generic or invalid')
    dated = {publication_date(value): locator for value, locator in dates if value}
    if len(dated) > 1:
        raise ValueError('Ambiguous article publication date')
    parsed_date, date_locator = next(iter(dated.items())) if dated else (None, None)
    return {'title': title, 'publication_date': parsed_date,
            'title_locator': title_locator, 'date_locator': date_locator}


def prepare_news(records: list[dict], *, fetcher=None, delay_seconds=2.0) -> dict:
    selected = select_records(records)
    fetcher = fetcher or fetch_html
    prepared = []
    for record in selected:
        if delay_seconds:
            time.sleep(delay_seconds)
        metadata = parse_article(fetcher(record['source_url']))
        board, _ = validate_url(record['source_url'])
        title = metadata['title']
        prepared.append({'source_system': 'weact_public', 'source_key': record['source_key'],
                         'source_url': record['source_url'], 'category': BOARDS[board][1],
                         'kind': 'notice' if board == 7 else 'story', **metadata,
                         'summary': f'공식 위액트 사이트에서 {title} 소식을 확인할 수 있습니다.',
                         'body_text': '공식 위액트 사이트의 해당 소식을 안내합니다. 자세한 내용은 원문 링크에서 확인해 주세요.',
                         'metadata_checked_at': datetime.now(timezone.utc).isoformat(),
                         'raw_observation': copy.deepcopy(record)})
    return {'manifest_version': '1.0', 'metadata_only': True,
            'selection': 'Highest observed article index on each selected Korean board; not a site-wide latest-news claim.',
            'records': prepared}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', type=Path, default=Path('collection/records.jsonl'))
    parser.add_argument('--output', type=Path, default=Path('collection/prepared-news.json'))
    args = parser.parse_args()
    records = [json.loads(line) for line in args.input.read_text(encoding='utf-8').splitlines() if line.strip()]
    report = prepare_news(records)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps([{key: item[key] for key in ['source_key', 'title', 'publication_date', 'source_url']}
                      for item in report['records']], ensure_ascii=False))


if __name__ == '__main__':
    main()
