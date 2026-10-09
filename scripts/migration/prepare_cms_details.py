#!/usr/bin/env python3
"""Freeze source-linked CMS material into offline, bounded import snapshots.

This script validates collected metadata and image references; it does not fetch
sources, verify photograph bytes, or promote a template into a factual narrative.
"""
import argparse
import copy
import datetime
import hashlib
import html
import json
import os
import pathlib
import re
import shutil
import tempfile
import urllib.parse


BOARDS = {
    '16': ('story', '/base/board/act_read.php'),
    '18': ('story', '/base/board/thehome_read.php'),
    '7': ('notice', '/base/board/news_read.php'),
    '8': ('report', '/default/board/donateHistory_read.php'),
    '19': ('story', '/base/board/press_read.php'),
}
DATE = re.compile(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})\Z')
MEDIA = re.compile(r'/base/component/board/board_([0-9]+)/u_image/([0-9]+)/([^/]+)\.(jpg|jpeg|png|webp)\Z', re.I)
SENSITIVE = re.compile(
    r'(?<!\d)(?:\d{3,6}-\d{2,8}-\d{3,8}|\d{10,})(?!\d)'
    r'|(?<!\d)0(?:2|[1-9]\d)[ -]?\d{3,4}[ -]?\d{4}(?!\d)'
    r'|(?:연락처|전화번호|휴대폰|계좌|입금|송금|후원자명|주소\s*[:：]|소재지\s*[:：]|거주지\s*[:：])'
)


def _records(payload, *, empty=True):
    values = payload.get('records') if isinstance(payload, dict) else payload
    if not isinstance(values, list) or (not empty and not values) or any(not isinstance(r, dict) for r in values):
        raise ValueError('Expected collected CMS records')
    return values


def _official_url(value):
    if not isinstance(value, str) or '%' in value or '\\' in value or any(ord(c) <= 32 or ord(c) == 127 for c in value):
        raise ValueError('Invalid official source URL')
    url = urllib.parse.urlsplit(value)
    if url.scheme != 'https' or url.netloc != 'weactkorea.org' or url.fragment or '/..' in url.path:
        raise ValueError('Invalid official source URL')
    return url


def source_identity(value):
    """Canonical board/id, independent of safe query parameter order."""
    url = _official_url(value)
    pairs = urllib.parse.parse_qsl(url.query, keep_blank_values=True, strict_parsing=True)
    query = dict(pairs)
    if len(pairs) != 3 or set(query) != {'com_board_basic', 'com_board_idx', 'com_board_id'} or query['com_board_basic'] != 'read_form':
        raise ValueError('Ambiguous source identity')
    if not all(re.fullmatch(r'[1-9][0-9]*', query[key]) for key in ('com_board_id', 'com_board_idx')):
        raise ValueError('Invalid source identity')
    board = query['com_board_id']
    if board not in BOARDS or url.path != BOARDS[board][1]:
        raise ValueError('Unsupported source board route')
    return board, query['com_board_idx']


def _index(payload):
    result = {}
    for record in _records(payload):
        identity = source_identity(record.get('source_url'))
        if identity in result:
            raise ValueError('Duplicate reference source identity')
        result[identity] = record
    return result


def _date(value):
    if not isinstance(value, str) or not DATE.fullmatch(value):
        raise ValueError('Expected strict RFC3339 source date')
    if value[-6:-5] in ('+', '-'):
        hour, minute = int(value[-5:-3]), int(value[-2:])
        if hour > 14 or minute > 59 or (hour == 14 and minute):
            raise ValueError('Invalid source date offset')
    if int(value[11:13]) > 23 or int(value[14:16]) > 59 or int(value[17:19]) > 59:
        raise ValueError('Invalid source time')
    try:
        return datetime.datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError as error:
        raise ValueError('Invalid real source date') from error


def _validate(record, identity, full):
    for key in ('title', 'kind', 'summary', 'body_html', 'observed_at'):
        if not isinstance(record.get(key), str):
            raise ValueError('Missing CMS source fields')
    if not record['title'].strip() or len(record['title']) > 255 or len(record['summary']) > 2000 or len(record['body_html'].encode('utf-8')) > 60000:
        raise ValueError('CMS source field size exceeded')
    if record.get('collection_level') != 'verified_detail' or record['kind'] != BOARDS[identity[0]][0]:
        raise ValueError('Invalid collected detail kind or level')
    if not isinstance(record.get('media_urls'), list):
        raise ValueError('Expected media reference list')
    if identity not in full or any(record[key] != full[identity].get(key) for key in ('title', 'kind')):
        raise ValueError('Collected detail differs from full source identity')
    observed = _date(record['observed_at'])
    if record.get('published_at') is not None and _date(record['published_at']) > observed:
        raise ValueError('Publication after source observation')


def _is_template(record):
    title = record['title']
    texts = {
        f'공식 위액트 {title} 구조 및 활동 기록입니다. 자세한 내용은 공식 링크를 참조해 주세요.',
        f'공식 위액트 {title} 활동 기록입니다. 자세한 내용은 공식 링크를 참조해 주세요.',
        '원문 본문이 현장 사진 및 보도 이미지 중심으로 구성된 자료입니다.',
    }
    body = record['body_html']
    return record['summary'] in texts and re.fullmatch(r'<p>[^<]*</p>', body) is not None and html.unescape(body[3:-4]) == record['summary']


def _media(record, identity, audit):
    result = []
    seen = set()
    for item in record['media_urls']:
        if not isinstance(item, dict):
            raise ValueError('Expected structured media reference')
        value = item.get('url')
        try:
            url = _official_url(value)
            match = MEDIA.fullmatch(url.path)
            valid = not url.query and match is not None and match.groups()[:2] == identity
            if valid:
                valid = not re.search(r'(?:video-thumb|(?:^|[_-])(?:icon|arrow)(?:[_-]|\.)|(?:^|[_-])(?:download|write|list)\.)', match[3], re.I)
        except ValueError:
            valid = False
        if not valid:
            audit['media_filtered'] += 1
            continue
        if value in seen:
            audit['media_duplicates'] += 1
            continue
        seen.add(value)
        alt = item.get('alt')
        if not isinstance(alt, str) or not alt.strip() or len(alt) > 2000 or '<' in alt or '>' in alt:
            alt = record['title'] + ' 관련 사진'
        result.append({'url': value, 'alt': alt})
    return result


def _short(text, limit, *, mark_partial=False):
    text = text.strip()
    partial = mark_partial and text and not re.search(r'[.!?。！？][\"\'”’]?$', text)
    if len(text) > limit or (partial and len(text) > limit - 2):
        prefix = text[:limit - 2]
        sentences = list(re.finditer(r'[.!?。！？](?=\s|$)', prefix))
        if sentences:
            prefix = prefix[:sentences[-1].end()]
        elif re.search(r'\s', prefix):
            prefix = prefix[:max(m.start() for m in re.finditer(r'\s', prefix))]
        return prefix.rstrip() + ' …'
    if partial:
        return text + ' …'
    return text


def _enriched(record, enriched, neutral, audit):
    for key in ('source_url', 'title', 'kind', 'observed_at', 'published_at'):
        if enriched.get(key) != record.get(key):
            raise ValueError('Enrichment provenance differs from collected detail')
    if enriched.get('collection_level') != 'verified_detail' or not isinstance(enriched.get('summary'), str) or not isinstance(enriched.get('body_html'), str):
        raise ValueError('Invalid source excerpt fields')
    body = enriched['body_html']
    if len(enriched['summary']) > 2000 or len(body.encode('utf-8')) > 60000 or not re.fullmatch(r'(?:<p>[^<]*</p>)+', body):
        raise ValueError('Source excerpt requires safe text-only paragraphs')
    if _is_template(enriched):
        audit['collector_guidance_omitted'] += 1
        return neutral
    paragraphs = [html.unescape(p).strip() for p in re.findall(r'<p>([^<]*)</p>', body)]
    first = next((p for p in paragraphs if p), '')
    summary = enriched['summary'].strip()
    if not first or not summary or any(ord(c) < 32 and c not in '\n\r\t' for c in first + summary):
        raise ValueError('Missing safe source excerpt text')
    if re.search(r'<\s*(?:meta|script|style|iframe|html|head)\b|__name\s*=|nate-note', first + summary, re.I):
        audit['scraper_artifacts_omitted'] += 1
        return neutral
    omitted = bool(SENSITIVE.search(first) or SENSITIVE.search(summary))
    if omitted:
        audit['sensitive_excerpts_omitted'] += 1
        neutral['body_html'] += '<p>연락처·계좌·주소 등 민감한 안내는 생략했습니다.</p>'
        return neutral
    audit['source_excerpts'] += 1
    excerpt = _short(first, 300, mark_partial=True)
    neutral.update(content_quality='source_excerpt', summary=_short(summary, 220, mark_partial=True),
                   body_html='<p>' + html.escape(excerpt) + '</p><p>[원문 일부 발췌] 전체 내용은 원문에서 확인해 주세요.</p>')
    return neutral


def prepare(payload, full, seed, *, enrichment=None):
    """Return normalized records and aggregate audit; never mutate inputs."""
    records = _records(payload, empty=False)
    full_index, seed_index = _index(full), _index(seed)
    enrichment_index = _index(enrichment) if enrichment is not None else {}
    audit = {'records_observed': len(records), 'records_prepared': 0, 'duplicate_records': 0,
             'seed_preserved': 0, 'media_filtered': 0, 'media_duplicates': 0,
             'media_retained': 0, 'records_without_media': 0, 'unknown_publication_dates': 0,
             'source_excerpts': 0, 'sensitive_excerpts_omitted': 0,
             'collector_guidance_omitted': 0, 'scraper_artifacts_omitted': 0}
    output = []
    seen = {}
    for record in records:
        identity = source_identity(record.get('source_url'))
        _validate(record, identity, full_index)
        comparable = copy.deepcopy(record)
        comparable.pop('source_url', None)
        if identity in seen:
            if comparable != seen[identity]:
                raise ValueError('Conflicting duplicate detail identity')
            audit['duplicate_records'] += 1
            continue
        seen[identity] = comparable
        if identity in seed_index:
            audit['seed_preserved'] += 1
            continue
        if not _is_template(record) and identity not in enrichment_index:
            raise ValueError('Non-template narrative requires separate validated enrichment')
        media = _media(record, identity, audit)
        message = f'위액트 공식 게시글 「{record["title"]}」' + ('의 사진 자료입니다.' if media else '입니다.') + ' 자세한 내용은 원문에서 확인해 주세요.'
        normalized = {key: record.get(key) for key in ('collection_level', 'source_url', 'title', 'kind', 'published_at', 'observed_at')}
        normalized.update(summary=message, body_html='<p>' + html.escape(message) + '</p>',
                          media_urls=media, content_quality='source_linked_summary')
        if identity in enrichment_index:
            normalized = _enriched(record, enrichment_index[identity], normalized, audit)
        output.append(normalized)
        audit['media_retained'] += len(media)
        audit['records_without_media'] += int(not media)
        audit['unknown_publication_dates'] += int(record.get('published_at') is None)
    audit['records_prepared'] = len(output)
    if set(enrichment_index) - set(seen):
        raise ValueError('Enrichment has no matching collected detail')
    return {'records': output, 'audit': audit}


def _bytes(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + '\n').encode('utf-8')


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', default='collection/cms-posts-details-next.json')
    parser.add_argument('--full', default='collection/cms-posts-full.json')
    parser.add_argument('--seed', default='collection/cms-posts.json')
    parser.add_argument('--enrichment', help='Optional separately collected text-only source excerpts')
    parser.add_argument('--output', default='collection/cms-details-applied')
    args = parser.parse_args(argv)
    destination = pathlib.Path(args.output)
    if destination.exists():
        raise ValueError('Immutable snapshot destination already exists')
    # Read each active source once; every validation and hash uses those bytes.
    frozen = {key: pathlib.Path(getattr(args, key)).read_bytes() for key in ('input', 'full', 'seed')}
    if args.enrichment:
        frozen['enrichment'] = pathlib.Path(args.enrichment).read_bytes()
    result = prepare(*(json.loads(frozen[key]) for key in ('input', 'full', 'seed')),
                     enrichment=json.loads(frozen['enrichment']) if args.enrichment else None)
    manifest = {'input_sha256': {key: hashlib.sha256(raw).hexdigest() for key, raw in frozen.items()},
                'audit': result['audit'], 'batch_size': 40, 'batches': []}
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = pathlib.Path(tempfile.mkdtemp(prefix='.' + destination.name + '-', dir=destination.parent))
    try:
        for offset in range(0, len(result['records']), 40):
            filename = f'batch-{offset // 40 + 1:03}.json'
            data = _bytes({'records': result['records'][offset:offset + 40]})
            (temporary / filename).write_bytes(data)
            manifest['batches'].append({'file': filename, 'records': min(40, len(result['records']) - offset),
                                        'sha256': hashlib.sha256(data).hexdigest()})
        (temporary / 'manifest.json').write_bytes(_bytes(manifest))
        if destination.exists():
            raise ValueError('Immutable snapshot destination already exists')
        os.rename(temporary, destination)
    finally:
        if temporary.exists():
            shutil.rmtree(temporary)
    print(json.dumps(manifest['audit'], sort_keys=True))
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except (ValueError, OSError, UnicodeError):
        raise SystemExit('CMS snapshot preparation failed; input or destination is invalid')
