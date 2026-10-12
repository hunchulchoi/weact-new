#!/usr/bin/env python3
"""Preflight a reviewed WordPress identity export against an offline CMS collection.

This tool has no database, WordPress, or object-store client. On success stdout
contains two JSON lines: a small validation report followed by the exact v1
batch object accepted by PostgresLegacyContentCatalog.import().
"""
import argparse
import datetime
import math
import json
import pathlib
import re
import sys
import urllib.parse
import uuid


MAX_FILE_BYTES = 32 * 1024 * 1024
MAX_RECORDS = 10000
BOARDS = {
    '16': ('/base/board/act_read.php', 'story', 'rescue'),
    '18': ('/base/board/thehome_read.php', 'story', 'animal_updates'),
    '19': ('/base/board/press_read.php', 'story', 'press'),
    '7': ('/base/board/news_read.php', 'notice', 'notice'),
    '8': ('/default/board/donateHistory_read.php', 'report', 'report'),
}
UUID = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\Z')
DATE = re.compile(r'(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)\Z')
STATUS = {
    'publish': 'published', 'published': 'published', 'draft': 'draft',
    'private': 'private', 'pending': 'pending', 'future': 'future',
    'trash': 'archived', 'archived': 'archived', 'hidden': 'hidden',
}
RIGHTS = {'authorized', 'self_created'}
MEDIA_RIGHTS = RIGHTS | {'pending', 'rejected'}
IGNORED_COLLECTION_MEDIA_PATHS = {
    '/base/img/component/board/board_18/list.gif',
    '/base/img/component/board/board_16/output_default_img.gif',
    '/base/img/component/board/board_8/download.gif',
}
IDENTITY_FIELDS = {
    'public_id', 'post_id', 'source_url', 'source_title', 'slug', 'source_status',
    'rights_status', 'modified_at', 'media_references',
}
AGY_IDENTITY_FIELDS = {
    'post_id', 'post_type', 'post_status', 'slug', 'source_title', 'modified_at',
    'public_id', 'source_url', 'source_published_at', 'category', 'kind',
    'rights_status', 'media_references',
}
MINIMAL_IDENTITY_FIELDS = {'source_url', 'source_title'}


def _pairs_no_duplicates(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate JSON object key')
        result[key] = value
    return result


def _read_json(path):
    path = pathlib.Path(path)
    if path.is_symlink() or not path.is_file():
        raise ValueError('Input must be a regular offline JSON file')
    raw = path.read_bytes()
    if not raw or len(raw) > MAX_FILE_BYTES:
        raise ValueError('Input file size is out of bounds')
    try:
        return json.loads(raw.decode('utf-8'), object_pairs_hook=_pairs_no_duplicates)
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ValueError('Input must be strict UTF-8 JSON') from error


def _records(value, name):
    if not isinstance(value, dict) or set(value) != {'records'}:
        raise ValueError(f'{name} must contain only a records array')
    records = value['records']
    if not isinstance(records, list) or not records or len(records) > MAX_RECORDS:
        raise ValueError(f'{name} record count is out of bounds')
    if any(not isinstance(item, dict) for item in records):
        raise ValueError(f'{name} records must be objects')
    return records


def _date(value, *, nullable=False):
    if nullable and value is None:
        return
    if not isinstance(value, str) or not DATE.fullmatch(value):
        raise ValueError('Invalid source date')
    try:
        datetime.datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError as error:
        raise ValueError('Invalid source date') from error


def _agy_date(value, *, nullable=False):
    if isinstance(value, list):
        if len(value) > 1:
            raise ValueError('Agy date fields must contain at most one value')
        value = value[0] if value else None
    if nullable and value in (None, ''):
        return None
    if isinstance(value, str) and re.fullmatch(r'\d{4}-\d\d-\d\d \d\d:\d\d:\d\d', value):
        value = value.replace(' ', 'T') + 'Z'
    _date(value, nullable=nullable)
    return value


def source_identity(value):
    if not isinstance(value, str) or '%' in value or '\\' in value or any(ord(char) <= 32 or ord(char) == 127 for char in value):
        raise ValueError('Invalid canonical source URL')
    try:
        url = urllib.parse.urlsplit(value)
        pairs = urllib.parse.parse_qsl(url.query, keep_blank_values=True, strict_parsing=True)
    except ValueError as error:
        raise ValueError('Invalid canonical source URL') from error
    query = dict(pairs)
    if (url.scheme != 'https' or url.netloc != 'weactkorea.org' or url.fragment or url.username or url.password
            or len(pairs) != 3 or set(query) != {'com_board_basic', 'com_board_idx', 'com_board_id'}
            or query['com_board_basic'] != 'read_form'):
        raise ValueError('Invalid canonical source URL')
    board, idx = query['com_board_id'], query['com_board_idx']
    if board not in BOARDS or url.path != BOARDS[board][0] or not re.fullmatch(r'[1-9][0-9]*', idx):
        raise ValueError('Unsupported source identity')
    expected = f'https://weactkorea.org{url.path}?com_board_basic=read_form&com_board_idx={idx}&com_board_id={board}'
    if value != expected:
        raise ValueError('Source URL is not canonical')
    return board, idx


def native_content_public_id(source_url):
    """Derive a stable UUIDv5 for collected source records without a legacy UUID."""
    source_identity(source_url)
    return str(uuid.uuid5(uuid.NAMESPACE_URL, source_url))


def _pending_media_references(value):
    if value is None:
        return []
    if not isinstance(value, list) or len(value) > 2000:
        raise ValueError('Invalid collected media URL list')
    result = []
    for item in value:
        if not isinstance(item, dict) or set(item) - {'url', 'alt'} or 'url' not in item:
            raise ValueError('Invalid collected media URL')
        raw = item['url']
        try:
            parsed = urllib.parse.urlsplit(raw)
        except (TypeError, ValueError) as error:
            raise ValueError('Invalid collected media URL') from error
        if parsed.scheme == 'https' and parsed.netloc == 'weactkorea.org' and parsed.path in IGNORED_COLLECTION_MEDIA_PATHS and not parsed.query and not parsed.fragment:
            # These are shared board UI placeholders/icons, not article photos.
            continue
        if (not isinstance(raw, str) or parsed.scheme != 'https' or parsed.netloc != 'weactkorea.org'
                or parsed.query or parsed.fragment or parsed.username or parsed.password
                or len(raw.encode('utf-8')) > 2048 or any(ord(char) <= 32 or ord(char) == 127 for char in raw)
                or parsed.geturl() != raw
                or not re.fullmatch(r'/base/component/board/board_(?:16|18|19|7|8)/u_image/[1-9][0-9]*/[^/\\%]+', parsed.path)):
            raise ValueError('Invalid collected media URL')
        alt = _safe_text(item.get('alt', ''), 'media alt text', 2000, empty=True)
        result.append({'source_url': raw, 'alt_text': alt, 'rights_status': 'pending'})
    return result


def _index(records, name):
    indexed = {}
    for item in records:
        identity = source_identity(item.get('source_url'))
        if identity in indexed:
            raise ValueError(f'Duplicate {name} source identity')
        indexed[identity] = item
    return indexed


def _normalized_identities(payload):
    if not isinstance(payload, dict) or set(payload) != {'version', 'records'} or payload['version'] != 1:
        raise ValueError('Unsupported identity export version')
    records = payload['records']
    if not isinstance(records, list) or not records or len(records) > MAX_RECORDS:
        raise ValueError('Identity record count is out of bounds')
    normalized, ignored_non_content = [], 0
    for item in records:
        if not isinstance(item, dict):
            raise ValueError('Identity records must be objects')
        fields = set(item)
        if fields == AGY_IDENTITY_FIELDS:
            if item['post_type'] == 'weact_page':
                ignored_non_content += 1
                continue
            if item['post_type'] != 'weact_story':
                raise ValueError('Unsupported Agy identity post type')
            post_id = item['post_id']
            if isinstance(post_id, str) and re.fullmatch(r'[1-9][0-9]*', post_id):
                post_id = int(post_id)
            if type(post_id) is not int or post_id < 1 or post_id > 9223372036854775807:
                raise ValueError('Invalid Agy WordPress post ID')
            _safe_text(item['source_title'], 'source title', 1200, empty=True)
            # Agy rights_status describes media review, not article publication.
            # Keep collected article media pending until an exact manifest exists.
            row = {
                'public_id': item['public_id'], 'post_id': post_id,
                'source_url': item['source_url'], 'source_title': item['source_title'],
                'slug': item['slug'], 'source_status': item['post_status'],
                'rights_status': 'unverified', 'modified_at': _agy_date(item['modified_at']),
                'media_references': [], 'source_published_at': _agy_date(item['source_published_at'], nullable=True),
            }
            normalized.append(row)
        elif fields in (IDENTITY_FIELDS, MINIMAL_IDENTITY_FIELDS):
            normalized.append(item)
        else:
            raise ValueError('Identity record fields do not match the supported export contract')
    return normalized, ignored_non_content


def audit(identity_payload, collection_payload):
    """Report UUID/source coverage without producing an importable batch."""
    identity_records, ignored_non_content = _normalized_identities(identity_payload)
    collection_records = _records(collection_payload, 'Prepared collection')
    identities = _index(identity_records, 'identity export')
    collection = _index(collection_records, 'prepared collection')
    exact_titles = 0
    for key in identities.keys() & collection.keys():
        source_title = identities[key].get('source_title')
        collection_title = collection[key].get('title')
        if not isinstance(source_title, str) or not isinstance(collection_title, str):
            raise ValueError('Source titles must be text')
        _safe_text(source_title, 'source title', 1200, empty=True)
        _safe_text(collection_title, 'collection title', 1200, empty=True)
        if source_title == collection_title:
            exact_titles += 1
    order = lambda key: (int(key[0]), int(key[1]))
    return {
        'type': 'mapping_audit',
        'identity_records': len(identity_records),
        'ignored_non_content_identity_records': ignored_non_content,
        'collection_records': len(collection_records),
        'matched_records': len(identities.keys() & collection.keys()),
        'exact_title_matches': exact_titles,
        'title_drift_records': len(identities.keys() & collection.keys()) - exact_titles,
        'identity_without_collection': [
            {'board': board, 'idx': idx} for board, idx in sorted(identities.keys() - collection.keys(), key=order)
        ],
        'collection_without_identity': [
            {'board': board, 'idx': idx} for board, idx in sorted(collection.keys() - identities.keys(), key=order)
        ],
    }


def _safe_text(value, field, maximum, *, empty=False):
    try:
        byte_length = len(value.encode('utf-8')) if isinstance(value, str) else -1
    except UnicodeEncodeError as error:
        raise ValueError(f'Invalid {field}') from error
    if not isinstance(value, str) or byte_length > maximum or byte_length < 0 or (not empty and not value.strip()):
        raise ValueError(f'Invalid {field}')
    if any(ord(char) < 32 and char not in '\n\r\t' for char in value) or '\x7f' in value:
        raise ValueError(f'Invalid {field}')
    return value


def _media_key(value):
    try:
        byte_length = len(value.encode('utf-8')) if isinstance(value, str) else -1
    except UnicodeEncodeError as error:
        raise ValueError('Invalid media object key') from error
    if not isinstance(value, str) or not value or byte_length < 0 or byte_length > 2048:
        raise ValueError('Missing or invalid media object key')
    if any(ord(char) < 32 or ord(char) == 127 for char in value):
        raise ValueError('Invalid media object key')


def _validate_media(media):
    if not isinstance(media, list) or len(media) > 2000:
        raise ValueError('Invalid media reference list')
    for reference in media:
        if not isinstance(reference, dict) or reference.get('rights_status') not in MEDIA_RIGHTS:
            raise ValueError('Invalid media rights status')
        keys = []
        for name in ('original_key', 'object_key', 'key'):
            if name in reference:
                _media_key(reference[name])
                keys.append(reference[name])
        variants = reference.get('variants')
        if variants is not None:
            if not isinstance(variants, dict) or not variants:
                raise ValueError('Invalid media variants')
            for key in variants.values():
                _media_key(key)
                keys.append(key)
        if not keys:
            raise ValueError('Media reference has no object keys')
        # Reject unvalidated object-key shaped values nested anywhere else too.
        def visit(value, name=''):
            if isinstance(value, dict):
                for nested_name, nested in value.items():
                    if nested_name.endswith('_key') or nested_name == 'objectKey':
                        _media_key(nested)
                    else:
                        visit(nested, nested_name)
            elif isinstance(value, list):
                for nested in value:
                    visit(nested, name)
        visit(reference)
    def safe_json(value, depth=0):
        if depth > 24:
            raise ValueError('Media manifest nesting exceeds limit')
        if value is None or isinstance(value, bool):
            return
        if isinstance(value, str):
            _safe_text(value, 'media manifest string', 1024 * 1024, empty=True)
            return
        if isinstance(value, int):
            if abs(value) > 9007199254740991:
                raise ValueError('Media manifest integer exceeds safe bound')
            return
        if isinstance(value, float):
            if not math.isfinite(value) or (value == 0 and math.copysign(1, value) < 0):
                raise ValueError('Media manifest number is not canonical')
            return
        if isinstance(value, list):
            if len(value) > 2000:
                raise ValueError('Media manifest array exceeds limit')
            for item in value:
                safe_json(item, depth + 1)
            return
        if isinstance(value, dict):
            if len(value) > 2000 or any(key in {'__proto__', 'constructor', 'prototype'} for key in value):
                raise ValueError('Media manifest object is unsafe')
            for key, item in value.items():
                _safe_text(key, 'media manifest key', 1024 * 1024, empty=True)
                safe_json(item, depth + 1)
            return
        raise ValueError('Media manifest contains a non-JSON value')
    safe_json(media)
    try:
        manifest_size = len(json.dumps(media, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
    except UnicodeEncodeError as error:
        raise ValueError('Invalid media manifest text') from error
    if manifest_size > 1024 * 1024:
        raise ValueError('Media manifest exceeds size limit')


def prepare(identity_payload, collection_payload):
    identity_records, ignored_non_content = _normalized_identities(identity_payload)
    collection_records = _records(collection_payload, 'Prepared collection')
    identities = _index(identity_records, 'identity export')
    collection = _index(collection_records, 'prepared collection')
    if len(identities) != len(identity_records) or len(collection) != len(collection_records):
        raise ValueError('Duplicate source identity')
    if not identities.keys() <= collection.keys():
        raise ValueError('Identity snapshot contains records missing from collection')

    public_ids, post_ids = set(), set()
    output = []
    category_counts = {}
    native_draft_records = 0
    exact_title_matches = 0
    title_conflicts = []
    for key, source in collection.items():
        identity = identities.get(key)
        board, _idx = key
        if identity and source.get('source_url') != identity['source_url']:
            raise ValueError('Source URL changed between export and collection')
        title_matches = identity is not None and source.get('title') == identity['source_title']
        if title_matches:
            exact_title_matches += 1
        elif identity is not None:
            parsed_board, parsed_idx = key
            title_conflicts.append({
                'board': parsed_board, 'idx': parsed_idx, 'source_url': source['source_url'],
                'source_title': identity['source_title'], 'collection_title': source.get('title'),
                'public_id': identity.get('public_id'), 'source_post_id': identity.get('post_id'),
                'source_status': identity.get('source_status'),
            })
        mapped_legacy = identity is not None and IDENTITY_FIELDS <= set(identity)
        if mapped_legacy:
            public_id = identity['public_id']
            post_id = identity['post_id']
            if not isinstance(public_id, str) or not UUID.fullmatch(public_id):
                raise ValueError('Invalid legacy public UUID')
            if type(post_id) is not int or post_id < 1 or post_id > 9223372036854775807:
                raise ValueError('Invalid WordPress post ID')
        else:
            public_id = native_content_public_id(source.get('source_url'))
            post_id = None
            native_draft_records += 1
        if public_id in public_ids or (post_id is not None and post_id in post_ids):
            raise ValueError('Duplicate legacy UUID or WordPress post ID')
        public_ids.add(public_id)
        if post_id is not None:
            post_ids.add(post_id)
        if mapped_legacy:
            if identity['source_status'] not in STATUS:
                raise ValueError('Unsupported source publication status')
            if identity['rights_status'] == 'unverified':
                source_status = identity['source_status'] if title_matches else 'draft'
                media = _pending_media_references(source.get('media_urls', []))
            else:
                if identity['rights_status'] not in RIGHTS:
                    raise ValueError('Source rights are not approved')
                source_status = identity['source_status'] if title_matches else 'draft'
                media = identity['media_references']
                _validate_media(media)
            slug = _safe_text(identity['slug'], 'slug', 200)
            modified_at = identity['modified_at']
        else:
            # Collection-only records stay private drafts until an editor reviews them.
            if identity is not None:
                raise ValueError('Import requires complete legacy identity records')
            source_status = 'draft'
            media = _pending_media_references(source.get('media_urls', []))
            slug = f'board-{board}-{key[1]}'
            modified_at = source.get('observed_at')
        _date(modified_at)
        expected_kind, category = BOARDS[board][1:]
        if source.get('kind') != expected_kind:
            raise ValueError('Collection kind does not match source board')
        identity_published_at = identity.get('source_published_at') if mapped_legacy else None
        published_at = identity_published_at if identity_published_at is not None else source.get('published_at')
        _date(published_at, nullable=True)
        title = _safe_text(source.get('title'), 'title', 1200, empty=True)
        summary = _safe_text(source.get('summary'), 'summary', 65536, empty=True)
        body = _safe_text(source.get('body_html'), 'body_html', 4 * 1024 * 1024, empty=True)
        record = {
            'publicId': public_id,
            'sourcePostId': post_id,
            'sourceUrl': source['source_url'],
            'slug': slug,
            'kind': expected_kind,
            'category': category,
            'sourceStatus': source_status,
            'publicationStatus': STATUS[source_status],
            'publishedAt': published_at,
            'modifiedAt': modified_at,
            'title': title,
            'summary': summary,
            'bodyHtml': body,
            # Keep key names and values exactly as supplied by the approved export.
            'mediaReferences': media,
        }
        output.append(record)
        category_counts[category] = category_counts.get(category, 0) + 1
    batch = {'version': 1, 'records': output}
    report = {
        'type': 'validation_report',
        'collection_records': len(collection_records),
        # The importer validates identity_records against the merged batch size.
        'identity_records': len(output),
        'legacy_identity_records': len(identity_records),
        'matched_records': len(identities.keys() & collection.keys()),
        'exact_title_matches': exact_title_matches,
        'title_conflict_records': len(title_conflicts),
        'title_conflicts': title_conflicts,
        'unmatched_collection_records': native_draft_records,
        'ignored_non_content_identity_records': ignored_non_content,
        'mapped_records': len(output),
        'native_draft_records': native_draft_records,
        'categories': category_counts,
    }
    return batch, report


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--identities', required=True, help='Reviewed, offline identity export JSON')
    parser.add_argument('--collection', required=True, help='Prepared offline CMS collection JSON')
    parser.add_argument('--audit', action='store_true', help='Report source mapping coverage without emitting an import batch')
    args = parser.parse_args(argv)
    try:
        identity_payload = _read_json(args.identities)
        collection_payload = _read_json(args.collection)
        if args.audit:
            print(json.dumps(audit(identity_payload, collection_payload), ensure_ascii=False, separators=(',', ':')))
            return 0
        batch, report = prepare(identity_payload, collection_payload)
    except (OSError, ValueError) as error:
        print(f'legacy content preflight failed: {error}', file=sys.stderr)
        return 2
    print(json.dumps(report, ensure_ascii=False, separators=(',', ':')))
    print(json.dumps(batch, ensure_ascii=False, separators=(',', ':')))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
