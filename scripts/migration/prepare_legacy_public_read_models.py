#!/usr/bin/env python3
"""Offline fail-closed batch preflight for migration 007 public read models.

No database, WordPress, or object-store client is used. Success writes two JSON
lines to stdout: a validation report, then the version 1 import batch. Failure
writes only a sanitized report with exact missing/invalid field paths.
"""
import argparse
import datetime
import decimal
import hashlib
import json
import math
import pathlib
import re
import sys
import urllib.parse


MAX_FILE_BYTES = 64 * 1024 * 1024
MAX_RECORDS = 10000
UUID = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\Z')
SHA = re.compile(r'[0-9a-f]{64}\Z')
TIMESTAMP = re.compile(r'(?!0000)\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z\Z')
PUB_STATUSES = {'published', 'draft', 'private', 'archived', 'hidden'}
RIGHTS = {'authorized', 'self_created'}
MEDIA_STATUSES = {'published', 'hidden', 'archived'}
IDENTITY_ROOT_FIELDS = {'version', 'pages', 'animals'}
PAGE_FIELDS = {'slug', 'content_id', 'source_url', 'source_title', 'publication_status', 'published_at', 'modified_at', 'document', 'omitted_media', 'omitted_links'}
ANIMAL_IDENTITY_FIELDS = {'source_key', 'source_animal_id', 'public_id', 'source_url', 'publication_status', 'modified_at', 'adoption_changed_at', 'videos', 'related_contents', 'media'}
MEDIA_FIELDS = {'source_url', 'source_media_id', 'asset_id', 'asset_version', 'source_object_key', 'object_key_320', 'object_key_640', 'sha256_320', 'sha256_640', 'width_320', 'height_320', 'width_640', 'height_640', 'alt_text', 'rights_status', 'rights_evidence', 'publication_status'}
PAGE_SLUGS = {'about', 'volunteer', 'donate', 'stories'}
PAGE_URLS = {
    'about': 'https://weactkorea.org/default/weact.php',
    'volunteer': 'https://weactkorea.org/default/act.php',
    'donate': 'https://weactkorea.org/default/donate.php',
    'stories': 'https://weactkorea.org/default/board/act.php',
}
ANIMAL_PATHS = {'/base/adopt/adoptable.php', '/base/adopt/adopted.php', '/base/adopt/prepare.php'}


class PreflightError(ValueError):
    def __init__(self, report):
        super().__init__('Public read-model identity or rights preflight did not pass')
        self.report = report


def _pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate JSON key')
        result[key] = value
    return result


def _read_json(path):
    path = pathlib.Path(path)
    if path.is_symlink() or not path.is_file():
        return None
    raw = path.read_bytes()
    if not raw or len(raw) > MAX_FILE_BYTES:
        raise ValueError('Input file size is out of bounds')
    try:
        return json.loads(raw.decode('utf-8'), object_pairs_hook=_pairs)
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ValueError('Input must be strict UTF-8 JSON') from error


def _records(payload, field):
    if not isinstance(payload, dict) or set(payload) != {'records'} or not isinstance(payload['records'], list):
        raise ValueError(f'{field} must contain a records array')
    rows = payload['records']
    if not rows or len(rows) > MAX_RECORDS or any(not isinstance(row, dict) for row in rows):
        raise ValueError(f'{field} record count or shape is invalid')
    return rows


def _size(value):
    try:
        return len(value.encode('utf-8')) if isinstance(value, str) else -1
    except UnicodeEncodeError:
        return -1


def _text(value, path, maximum, nullable=False):
    if nullable and value is None:
        return
    size = _size(value)
    if size < 0 or size > maximum or any(ord(c) < 32 and c not in '\n\r\t' for c in value) or '\x7f' in value:
        raise ValueError(path)


def _date(value, path, nullable=False):
    if nullable and value is None:
        return
    if not isinstance(value, str) or not TIMESTAMP.fullmatch(value):
        raise ValueError(path)
    try:
        datetime.datetime.fromisoformat(value.replace('Z', '+00:00'))
    except ValueError as error:
        raise ValueError(path) from error


def _canonical_official_url(value, page=False):
    if not isinstance(value, str) or '%' in value or '\\' in value or any(ord(c) <= 32 or ord(c) == 127 for c in value):
        return False
    try:
        parsed = urllib.parse.urlsplit(value)
    except ValueError:
        return False
    return parsed.scheme == 'https' and parsed.netloc == 'weactkorea.org' and not parsed.username and not parsed.password and not parsed.fragment and bool(parsed.path)


def _source_key(url):
    if not _canonical_official_url(url):
        raise ValueError('source_url')
    parsed = urllib.parse.urlsplit(url)
    try:
        pairs = urllib.parse.parse_qsl(parsed.query, keep_blank_values=True, strict_parsing=True)
    except ValueError as error:
        raise ValueError('source_url') from error
    query = dict(pairs)
    if len(pairs) != 3 or len(query) != 3 or set(query) != {'com_board_basic', 'com_board_idx', 'com_board_id'} or query['com_board_basic'] != 'read_form':
        raise ValueError('source_url')
    board, idx = query['com_board_id'], query['com_board_idx']
    if board != '11' or parsed.path not in ANIMAL_PATHS or not re.fullmatch('[1-9][0-9]*', idx):
        raise ValueError('source_url')
    expected = f'{parsed.scheme}://{parsed.netloc}{parsed.path}?com_board_basic=read_form&com_board_idx={idx}&com_board_id={board}'
    if url != expected:
        raise ValueError('source_url')
    return f'board:{board}:{idx}'


def _json_value(value, path, depth=0):
    if depth > 32:
        raise ValueError(path)
    if value is None or isinstance(value, bool):
        return
    if isinstance(value, str):
        _text(value, path, 1024 * 1024, nullable=True)
        return
    if isinstance(value, int):
        if abs(value) > 9007199254740991:
            raise ValueError(path)
        return
    if isinstance(value, float):
        if not math.isfinite(value) or (value == 0 and math.copysign(1, value) < 0):
            raise ValueError(path)
        return
    if isinstance(value, list):
        if len(value) > 10000:
            raise ValueError(path)
        for item in value:
            _json_value(item, path, depth + 1)
        return
    if isinstance(value, dict):
        if len(value) > 10000 or any(k in {'__proto__', 'constructor', 'prototype'} for k in value):
            raise ValueError(path)
        for key, item in value.items():
            _text(key, path, 1024 * 1024, nullable=True)
            _json_value(item, path, depth + 1)
        return
    raise ValueError(path)


def _clean_page_document(document):
    if not isinstance(document, dict) or document.get('type') != 'doc':
        raise ValueError('document')
    _json_value(document, 'document')
    def visit(value):
        if isinstance(value, dict):
            if value.get('type') in {'image', 'cmsLinkCard', 'html', 'iframe', 'video'} or 'src' in value or 'href' in value:
                raise ValueError('document contains media or link markup')
            marks = value.get('marks', [])
            if isinstance(marks, list) and any(isinstance(m, dict) and m.get('type') == 'link' for m in marks):
                raise ValueError('document contains media or link markup')
            for child in value.values():
                visit(child)
        elif isinstance(value, list):
            for child in value:
                visit(child)
    visit(document)


def _version(value):
    raw = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False).encode('utf-8')
    return 'sha256:' + hashlib.sha256(raw).hexdigest()


def _missing_report(pages, animals, identity_map):
    page_count = len(pages.get('records', [])) if isinstance(pages, dict) and isinstance(pages.get('records'), list) else 0
    animal_count = len(animals.get('records', [])) if isinstance(animals, dict) and isinstance(animals.get('records'), list) else 0
    media_count = sum(len(row.get('gallery_urls', [])) for row in animals.get('records', []) if isinstance(row, dict) and isinstance(row.get('gallery_urls'), list)) if animal_count else 0
    missing = []
    if identity_map is None:
        missing.extend([
            'identity_map.pages.content_id', 'identity_map.pages.source_url', 'identity_map.pages.source_title',
            'identity_map.pages.publication_status', 'identity_map.pages.published_at', 'identity_map.pages.modified_at',
            'identity_map.pages.document', 'identity_map.pages.omitted_media', 'identity_map.pages.omitted_links',
            'identity_map.animals.source_animal_id', 'identity_map.animals.public_id', 'identity_map.animals.source_url',
            'identity_map.animals.publication_status', 'identity_map.animals.modified_at',
            'identity_map.animals.adoption_changed_at', 'identity_map.animals.videos', 'identity_map.animals.related_contents',
            'identity_map.animals.media.source_media_id', 'identity_map.animals.media.asset_id',
            'identity_map.animals.media.asset_version', 'identity_map.animals.media.source_object_key',
            'identity_map.animals.media.object_key_320', 'identity_map.animals.media.object_key_640',
            'identity_map.animals.media.sha256_320', 'identity_map.animals.media.sha256_640',
            'identity_map.animals.media.width_320', 'identity_map.animals.media.height_320',
            'identity_map.animals.media.width_640', 'identity_map.animals.media.height_640',
            'identity_map.animals.media.publication_status', 'identity_map.animals.media.rights_status',
            'identity_map.animals.media.rights_evidence',
        ])
    return {
        'status': 'blocked', 'pages': page_count, 'animals': animal_count,
        'animal_gallery_urls': media_count, 'input_counts': {'pages': page_count, 'animals': animal_count, 'gallery_urls': media_count}, 'missing_fields': missing,
        'message': 'No import batch emitted; canonical identity and media authorization evidence are incomplete.',
    }


def preflight(identity_map, pages_payload, animals_payload):
    report = _missing_report(pages_payload, animals_payload, identity_map)
    if identity_map is None:
        return PreflightError(report)
    problems = []
    def check(condition, path):
        if not condition:
            problems.append(path)
    if not isinstance(identity_map, dict) or set(identity_map) != IDENTITY_ROOT_FIELDS or identity_map.get('version') != 1:
        report['missing_fields'] = ['identity_map.version_v1_contract']
        return PreflightError(report)
    try:
        pages = _records(pages_payload, 'pages')
        animals = _records(animals_payload, 'animals')
        if not isinstance(identity_map.get('pages'), list) or not isinstance(identity_map.get('animals'), list):
            report['missing_fields'] = ['identity_map.pages[]', 'identity_map.animals[]']
            return PreflightError(report)
    except ValueError as error:
        report['missing_fields'] = [str(error)]
        return PreflightError(report)

    page_sources = {}
    for row in pages:
        slug = row.get('slug')
        if slug in page_sources:
            report['missing_fields'] = ['prepared_pages.unique_slug']
            return PreflightError(report)
        page_sources[slug] = row
    animal_sources = {}
    try:
        for row in animals:
            key = row.get('source_key')
            if not isinstance(key, str) or key in animal_sources or _source_key(row.get('source_url')) != key:
                raise ValueError('prepared animals source_key/source_url mapping')
            animal_sources[key] = row
    except (ValueError, TypeError):
        report['missing_fields'] = ['prepared_animals.unique_canonical_source_key_and_url']
        return PreflightError(report)

    if len(identity_map['pages']) != len(pages) or len(identity_map['animals']) != len(animals):
        problems.append('identity_map.page_and_animal_record_counts')
    identity_page_map = {}
    for row in identity_map['pages']:
        if not isinstance(row, dict):
            problems.append('identity_map.pages.record_object')
            continue
        missing = PAGE_FIELDS - set(row)
        extra = set(row) - PAGE_FIELDS
        problems.extend(f'identity_map.pages.{field}' for field in sorted(missing))
        if extra:
            problems.append('identity_map.pages.unexpected_fields')
            continue
        if missing:
            continue
        slug = row.get('slug')
        if slug in identity_page_map:
            problems.append('identity_map.pages.duplicate_slug')
        identity_page_map[slug] = row
    identity_animal_map = {}
    for row in identity_map['animals']:
        if not isinstance(row, dict):
            problems.append('identity_map.animals.record_object')
            continue
        missing = ANIMAL_IDENTITY_FIELDS - set(row)
        extra = set(row) - ANIMAL_IDENTITY_FIELDS
        problems.extend(f'identity_map.animals.{field}' for field in sorted(missing))
        if extra:
            problems.append('identity_map.animals.unexpected_fields')
            continue
        if missing:
            continue
        key = row.get('source_key')
        if key in identity_animal_map:
            problems.append('identity_map.animals.duplicate_source_key')
        identity_animal_map[key] = row
    if set(identity_page_map) != set(page_sources):
        problems.append('identity_map.pages.slug_join_coverage')
    if set(identity_animal_map) != set(animal_sources):
        problems.append('identity_map.animals.source_key_join_coverage')

    page_batch, animal_batch, media_batch = [], [], []
    seen_content, seen_animal_ids, seen_asset_ids, seen_media_ids, seen_slugs = set(), set(), set(), set(), set()
    for slug, source in page_sources.items():
        identity = identity_page_map.get(slug)
        if identity is None:
            continue
        try:
            if slug not in PAGE_SLUGS or identity['source_url'] != source.get('source_url') or source.get('source_url') != PAGE_URLS[slug] or identity['source_title'] != source.get('title'):
                raise ValueError(f'page:{slug}:source_slug_title_url')
            content_id = identity['content_id']
            if not isinstance(content_id, str) or not UUID.fullmatch(content_id) or content_id in seen_content:
                raise ValueError(f'page:{slug}:content_id')
            seen_content.add(content_id)
            status = identity['publication_status']
            if status not in PUB_STATUSES:
                raise ValueError(f'page:{slug}:publication_status')
            _date(identity['published_at'], f'page:{slug}:published_at', nullable=True)
            _date(identity['modified_at'], f'page:{slug}:modified_at')
            document = identity['document']
            _clean_page_document(document)
            if len(json.dumps(document, ensure_ascii=False, separators=(',', ':')).encode('utf-8')) > 4 * 1024 * 1024:
                raise ValueError(f'page:{slug}:document_size')
            omitted_media, omitted_links = identity['omitted_media'], identity['omitted_links']
            if type(omitted_media) is not int or not 0 <= omitted_media <= 10000 or type(omitted_links) is not int or not 0 <= omitted_links <= 10000:
                raise ValueError(f'page:{slug}:omitted_counters')
            media_urls = source.get('media_urls')
            if not isinstance(media_urls, list) or omitted_media < len(media_urls):
                raise ValueError(f'page:{slug}:omitted_media_does_not_cover_source_assets')
            title = source.get('title')
            summary = source.get('summary')
            _text(title, f'page:{slug}:title', 1200)
            _text(summary, f'page:{slug}:summary', 65536)
            _text(identity['source_url'], f'page:{slug}:source_url', 2048)
            projection = {'page': slug, 'contentId': content_id, 'sourceUrl': identity['source_url'], 'title': title, 'summary': summary, 'document': document, 'omittedMedia': omitted_media, 'omittedLinks': omitted_links, 'publicationStatus': status, 'publishedAt': identity['published_at'], 'modifiedAt': identity['modified_at']}
            page_batch.append({
                'pageSlug': slug, 'contentId': content_id, 'sourceUrl': identity['source_url'],
                'version': _version(projection), 'title': title, 'summary': summary, 'document': document,
                'omittedMedia': omitted_media, 'omittedLinks': omitted_links,
                'publicationStatus': status, 'publishedAt': identity['published_at'], 'modifiedAt': identity['modified_at'],
            })
        except (KeyError, TypeError, ValueError) as error:
            problems.append(str(error) if str(error).startswith('page:') else f'page:{slug}:{error}')

    for source_key, source in animal_sources.items():
        identity = identity_animal_map.get(source_key)
        if identity is None:
            continue
        animal = source.get('animal')
        try:
            if not isinstance(animal, dict):
                raise ValueError(f'animal:{source_key}:animal')
            source_id = identity['source_animal_id']
            public_id = identity['public_id']
            if type(source_id) is not int or source_id <= 0 or source_id > 9223372036854775807 or not isinstance(public_id, str) or not UUID.fullmatch(public_id) or public_id != animal.get('public_id'):
                raise ValueError(f'animal:{source_key}:canonical_source_id_or_uuid')
            if source_id in seen_animal_ids or public_id in seen_content:
                raise ValueError(f'animal:{source_key}:duplicate_source_id_or_public_id')
            seen_animal_ids.add(source_id)
            seen_content.add(public_id)
            if identity['source_url'] != source.get('source_url') or identity['publication_status'] != animal.get('publication_status'):
                raise ValueError(f'animal:{source_key}:source_url_or_publication_status_changed')
            if identity['publication_status'] not in PUB_STATUSES:
                raise ValueError(f'animal:{source_key}:publication_status')
            slug = animal.get('slug')
            if not isinstance(slug, str) or not slug or len(slug.encode('utf-8')) > 191 or slug in seen_slugs:
                raise ValueError(f'animal:{source_key}:slug')
            seen_slugs.add(slug)
            _date(identity['modified_at'], f'animal:{source_key}:modified_at')
            _date(identity['adoption_changed_at'], f'animal:{source_key}:adoption_changed_at')
            videos, related = identity['videos'], identity['related_contents']
            if not isinstance(videos, list) or not isinstance(related, list):
                raise ValueError(f'animal:{source_key}:videos_or_related_contents')
            _json_value(videos, f'animal:{source_key}:videos')
            _json_value(related, f'animal:{source_key}:related_contents')
            required_animal = {
                'name': (str, 480), 'species_code': (str, 32), 'sex': (str, 16), 'neuter_status': (str, 24),
                'birth_precision': (str, 16), 'protection_status': (str, 16),
                'adoption_status': (str, 16), 'application_status': (str, 16),
            }
            for field, (kind, max_bytes) in required_animal.items():
                value = animal.get(field)
                if not isinstance(value, kind) or len(value.encode('utf-8')) > max_bytes:
                    raise ValueError(f'animal:{source_key}:{field}')
            if animal['sex'] not in {'male','female','unknown'} or animal['neuter_status'] not in {'neutered','intact','scheduled','unknown'} or animal['birth_precision'] not in {'exact','month','year','estimated','unknown'} or animal['protection_status'] not in {'in_care','deceased'} or animal['adoption_status'] not in {'available','adopted'} or animal['application_status'] not in {'open','under_review','closed'}:
                raise ValueError(f'animal:{source_key}:enum')
            if not re.fullmatch(r'[a-z][a-z0-9_-]{0,31}',animal['species_code']):
                raise ValueError(f'animal:{source_key}:species_code')
            if type(animal.get('is_hall_of_fame')) is not bool:
                raise ValueError(f'animal:{source_key}:is_hall_of_fame')
            birth = animal.get('birth_date')
            rescue_date = animal.get('rescue_date')
            for field, value in (('birth_date', birth), ('rescue_date', rescue_date)):
                if value is not None:
                    try:
                        datetime.date.fromisoformat(value)
                    except (TypeError, ValueError) as error:
                        raise ValueError(f'animal:{source_key}:{field}') from error
            if (birth is None) != (animal['birth_precision'] == 'unknown'):
                raise ValueError(f'animal:{source_key}:birth_date_and_precision')
            age = animal.get('age_observed_months')
            if age is not None and (type(age) is not int or not 0 <= age <= 2400):
                raise ValueError(f'animal:{source_key}:age_observed_months')
            weight = animal.get('weight_kg')
            if weight is not None and (isinstance(weight, bool) or not isinstance(weight, (int, float)) or not math.isfinite(weight) or weight <= 0 or weight >= 1000):
                raise ValueError(f'animal:{source_key}:weight_kg')
            if weight is not None and decimal.Decimal(str(weight)).as_tuple().exponent < -3:
                raise ValueError(f'animal:{source_key}:weight_kg_precision')
            for field in ('breed_label', 'size_label'):
                _text(animal.get(field), f'animal:{source_key}:{field}', 256, nullable=True)
            photos = identity['media']
            gallery = source.get('gallery_urls')
            if not isinstance(photos, list) or not isinstance(gallery, list) or len(photos) != len(gallery) or len(photos) > 40:
                raise ValueError(f'animal:{source_key}:gallery_mapping_count')
            media_urls = set()
            for position, item in enumerate(photos):
                if not isinstance(item, dict):
                    raise ValueError(f'animal:{source_key}:media[{position}].record_object')
                missing = MEDIA_FIELDS - set(item)
                extra = set(item) - MEDIA_FIELDS
                if missing:
                    problems.extend(f'identity_map.animals.media.{field}' for field in sorted(missing))
                    continue
                if extra:
                    problems.append('identity_map.animals.media.unexpected_fields')
                    continue
                url = item['source_url']
                if url != gallery[position] or url in media_urls:
                    raise ValueError(f'animal:{source_key}:media[{position}].source_url')
                media_urls.add(url)
                mid, asset_id, asset_version = item['source_media_id'], item['asset_id'], item['asset_version']
                if type(mid) is not int or mid <= 0 or mid > 9223372036854775807 or mid in seen_media_ids or type(asset_version) is not int or asset_version <= 0 or asset_version > 2147483647 or not isinstance(asset_id, str) or not UUID.fullmatch(asset_id) or (asset_id, asset_version) in seen_asset_ids:
                    raise ValueError(f'animal:{source_key}:media[{position}].identity')
                seen_media_ids.add(mid); seen_asset_ids.add((asset_id, asset_version))
                if item['publication_status'] not in MEDIA_STATUSES or item['rights_status'] not in {'pending','authorized','self_created','rejected'}:
                    raise ValueError(f'animal:{source_key}:media[{position}].status')
                public_asset = item['publication_status'] == 'published'
                approved = item['rights_status'] in RIGHTS and isinstance(item['rights_evidence'], str) and 0 < len(item['rights_evidence'].encode('utf-8')) <= 4000
                if public_asset != approved:
                    raise ValueError(f'animal:{source_key}:media[{position}].rights_evidence_or_publication_status')
                if not public_asset:
                    raise ValueError(f'animal:{source_key}:media[{position}].gallery_asset_not_published')
                _text(item['rights_evidence'], f'animal:{source_key}:media[{position}].rights_evidence', 4000)
                source_object = item['source_object_key']
                if not isinstance(source_object, str) or not 0 < len(source_object.encode('utf-8')) <= 1024 or any(ord(char) < 32 or ord(char) == 127 for char in source_object):
                    raise ValueError(f'animal:{source_key}:media[{position}].source_object_key')
                for key_field in ('object_key_320','object_key_640'):
                    key = item[key_field]
                    if not isinstance(key, str) or len(key.encode('utf-8')) > 1024 or not re.fullmatch(r'weact-new/[A-Za-z0-9._/-]{1,1023}', key) or '//' in key or any(part in {'.','..'} for part in key.split('/')):
                        raise ValueError(f'animal:{source_key}:media[{position}].{key_field}')
                for digest_field in ('sha256_320','sha256_640'):
                    if not isinstance(item[digest_field], str) or not SHA.fullmatch(item[digest_field]):
                        raise ValueError(f'animal:{source_key}:media[{position}].{digest_field}')
                for size_field, maximum in (('width_320',320),('height_320',40000),('width_640',640),('height_640',40000)):
                    value = item[size_field]
                    if type(value) is not int or value < 1 or value > maximum:
                        raise ValueError(f'animal:{source_key}:media[{position}].{size_field}')
                if item['width_320'] * item['height_320'] > 40000000 or item['width_640'] * item['height_640'] > 40000000:
                    raise ValueError(f'animal:{source_key}:media[{position}].dimensions')
                _text(item['alt_text'], f'animal:{source_key}:media[{position}].alt_text', 2000, nullable=False)
                media_batch.append({
                    'publicId': public_id, 'position': position, 'sourceMediaId': mid,
                    'assetId': asset_id, 'assetVersion': asset_version,
                    'sourceObjectKey': source_object, 'objectKey320': item['object_key_320'], 'objectKey640': item['object_key_640'],
                    'sha256320': item['sha256_320'], 'sha256640': item['sha256_640'],
                    'width320': item['width_320'], 'height320': item['height_320'], 'width640': item['width_640'], 'height640': item['height_640'],
                    'altText': item['alt_text'], 'rightsStatus': item['rights_status'],
                    'rightsEvidence': item['rights_evidence'], 'publicationStatus': item['publication_status'],
                })
            output = {key: animal.get(key) for key in (
                'slug','name','species_code','sex','neuter_status','breed_label','size_label','birth_date','birth_precision',
                'weight_kg','adoption_status','application_status','adoption_application_url','foster_application_url',
                'is_hall_of_fame','health_text','personality_text','care_notes','rescue_background','rescue_date',
                'rescue_location','rescue_project')}
            output.update({
                'publicId': public_id, 'sourceAnimalId': source_id, 'sourceUrl': identity['source_url'],
                'ageMonths': animal.get('age_observed_months'), 'adoptionChangedAt': identity['adoption_changed_at'],
                'videos': videos, 'relatedContents': related, 'publicationStatus': identity['publication_status'],
                'modifiedAt': identity['modified_at'], 'protectionStatus': animal['protection_status'],
            })
            animal_batch.append(output)
        except (KeyError, TypeError, ValueError, UnicodeEncodeError) as error:
            problems.append(str(error) if str(error).startswith('animal:') else f'animal:{source_key}:{error}')

    if problems:
        report['missing_fields'] = sorted(set(problems))
        report['status'] = 'blocked'
        return PreflightError(report)
    if len(page_batch) != len(pages) or len(animal_batch) != len(animals):
        report['missing_fields'] = ['identity_map.complete_page_and_animal_join']
        return PreflightError(report)
    batch = {'version': 1, 'pages': page_batch, 'animals': animal_batch, 'animal_media': media_batch}
    report.update({'status': 'ready', 'page_records': len(page_batch), 'animal_records': len(animal_batch), 'public_assets': len(media_batch), 'missing_fields': []})
    return batch, report


def prepare(identity_map, pages_payload, animals_payload):
    result = preflight(identity_map, pages_payload, animals_payload)
    if isinstance(result, PreflightError):
        raise result
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--pages', default='collection/cms-pages.json')
    parser.add_argument('--animals', default='collection/prepared-animals-enriched.json')
    parser.add_argument('--identity-map', default='collection/legacy-public-read-identity-map.json')
    args = parser.parse_args(argv)
    try:
        pages, animals, identity_map = _read_json(args.pages), _read_json(args.animals), _read_json(args.identity_map)
        if pages is None or animals is None:
            report = {'status': 'blocked', 'missing_fields': [name for name, value in (('prepared_pages', pages), ('prepared_animals', animals)) if value is None], 'message': 'No import batch emitted.'}
            print(json.dumps(report, ensure_ascii=False, separators=(',', ':')))
            return 2
        result = preflight(identity_map, pages, animals)
        if isinstance(result, PreflightError):
            print(json.dumps(result.report, ensure_ascii=False, separators=(',', ':')))
            return 2
        batch, report = result
        print(json.dumps(report, ensure_ascii=False, separators=(',', ':')))
        print(json.dumps(batch, ensure_ascii=False, separators=(',', ':')))
        return 0
    except (OSError, ValueError) as error:
        print(json.dumps({'status': 'blocked', 'missing_fields': [str(error)], 'message': 'No import batch emitted.'}, ensure_ascii=False, separators=(',', ':')))
        return 2


if __name__ == '__main__':
    raise SystemExit(main())
