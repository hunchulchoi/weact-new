#!/usr/bin/env python3
"""Fetch only animal gallery originals from the observed WEACT public site.

No database, S3, credentials, or application services are used. Originals are
immutable local cache files; manifest receipts verify every reused file.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
import time
from urllib.parse import unquote, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

MAX_BYTES = 20 * 1024 * 1024
CACHE_DIRECTORY = Path('artifacts/collection-media')


def validate_url(url: str) -> str:
    if not isinstance(url, str) or any(c.isspace() or ord(c) < 32 for c in url):
        raise ValueError('Invalid photo URL characters')
    parts = urlsplit(url)
    if (parts.scheme != 'https' or parts.netloc != 'weactkorea.org'
            or '?' in url or '#' in url or '\\' in url
            or not parts.path.startswith('/base/img/adopt/')):
        raise ValueError('Photo URL outside the approved source')
    filename = parts.path.removeprefix('/base/img/adopt/')
    if re.search(r'%(?![0-9A-Fa-f]{2})', filename):
        raise ValueError('Malformed percent encoding')
    try:
        decoded = unquote(filename, encoding='utf-8', errors='strict')
    except UnicodeError as exc:
        raise ValueError('Invalid filename encoding') from exc
    if (not decoded or decoded.startswith('.') or '..' in decoded
            or any(c in decoded for c in '/\\%?#<>:"|')
            or any(ord(c) < 32 or ord(c) == 127 for c in decoded)
            or not re.fullmatch(r'[\w .()-]+\.(?:jpg|jpeg|png|webp)', decoded, re.IGNORECASE)):
        raise ValueError('Unsafe photo filename')
    return url


class RestrictedRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        validate_url(newurl)
        time.sleep(0.2)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def sniff_mime(body: bytes) -> str:
    if body.startswith(b'\xff\xd8\xff'):
        return 'image/jpeg'
    if body.startswith(b'\x89PNG\r\n\x1a\n'):
        return 'image/png'
    if len(body) >= 12 and body[:4] == b'RIFF' and body[8:12] == b'WEBP':
        return 'image/webp'
    raise ValueError('Response is not JPEG, PNG, or WebP')


def fetch_photo(url: str, opener=None, max_bytes: int = MAX_BYTES) -> bytes:
    validate_url(url)
    opener = opener or build_opener(RestrictedRedirectHandler())
    request = Request(url, headers={'User-Agent': 'WEACT-stage-migration/1.0', 'Accept': 'image/jpeg,image/png,image/webp'})
    with opener.open(request, timeout=20) as response:
        validate_url(response.geturl())
        body = response.read(max_bytes + 1)
    if len(body) > max_bytes:
        raise ValueError('Photo exceeds the 20 MiB limit')
    sniff_mime(body)
    return body


def atomic_json(path: Path, value) -> None:
    body = json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + '\n'
    fd, temporary = tempfile.mkstemp(prefix='.manifest-', dir=path.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as stream:
            stream.write(body)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def cached_photo(url: str, root: Path, directory: Path):
    key = hashlib.sha256(url.encode()).hexdigest()
    receipt_path = directory / (key + '.json')
    if receipt_path.is_symlink():
        raise ValueError('Cache receipt is a symlink')
    if not receipt_path.exists():
        return None
    receipt = json.loads(receipt_path.read_text(encoding='utf-8'))
    if not isinstance(receipt, dict) or not isinstance(receipt.get('mime'), str):
        raise ValueError('Cache receipt is malformed')
    suffix = {'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp'}.get(receipt.get('mime'))
    expected_path = CACHE_DIRECTORY / (key + (suffix or ''))
    if suffix is None or receipt.get('url') != url or receipt.get('path') != expected_path.as_posix():
        raise ValueError('Cache receipt does not match its URL')
    local_path = root / expected_path
    if local_path.is_symlink() or not local_path.is_file():
        raise ValueError('Cached original is missing or unsafe')
    if local_path.stat().st_size > MAX_BYTES:
        raise ValueError('Cached original exceeds the size limit')
    body = local_path.read_bytes()
    if (hashlib.sha256(body).hexdigest() != receipt.get('sha256')
            or len(body) != receipt.get('bytes') or sniff_mime(body) != receipt.get('mime')):
        raise ValueError('Cached original failed its immutable hash check')
    return receipt


def store_photo(url: str, body: bytes, root: Path, directory: Path):
    if len(body) > MAX_BYTES:
        raise ValueError('Photo exceeds the 20 MiB limit')
    mime = sniff_mime(body)
    suffix = {'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp'}[mime]
    key = hashlib.sha256(url.encode()).hexdigest()
    relative = CACHE_DIRECTORY / (key + suffix)
    target = root / relative
    if target.exists() or target.is_symlink():
        raise ValueError('Unreceipted cache original exists; refusing to overwrite')
    with target.open('xb') as stream:
        stream.write(body)
        stream.flush()
        os.fsync(stream.fileno())
    receipt = {'url': url, 'path': relative.as_posix(), 'sha256': hashlib.sha256(body).hexdigest(),
               'mime': mime, 'bytes': len(body)}
    atomic_json(directory / (key + '.json'), receipt)
    return receipt


def download_collection(data, project_root: Path, *, fetcher=None, retries: int = 2,
                        rate_seconds: float = 0.2, progress=None, manifest_name: str = 'manifest.json'):
    if retries < 0 or retries > 2 or rate_seconds < 0.2:
        raise ValueError('Retries must be 0..2 and the request delay at least 0.2 seconds')
    if not re.fullmatch(r'[a-zA-Z0-9_-]+\.json', manifest_name):
        raise ValueError('Manifest name must be a JSON basename')
    records = data if isinstance(data, list) else data.get('records', data.get('animals')) if isinstance(data, dict) else None
    if not isinstance(records, list):
        raise ValueError('Expected a records array')
    root = Path(project_root).resolve()
    directory = root / CACHE_DIRECTORY
    if directory.is_symlink() or (root / 'artifacts').is_symlink():
        raise ValueError('Cache directory must not be a symlink')
    directory.mkdir(parents=True, exist_ok=True)
    fetcher = fetcher or fetch_photo
    manifest = {'manifest_version': '1.0', 'records': []}
    handled = 0
    for record in records:
        if not isinstance(record, dict):
            raise ValueError('Each record must be an object')
        projection = record.get('animal', record.get('projection', {}))
        item = {'source_key': record.get('source_key'),
                'public_id': record.get('public_id') or projection.get('public_id'), 'photos': [], 'errors': []}
        urls = record.get('gallery_urls', [])
        if not isinstance(urls, list):
            raise ValueError('gallery_urls must be an array')
        unique = []
        for url in urls:
            if url not in unique:
                unique.append(url)
        for index, url in enumerate(unique):
            try:
                validate_url(url)
                if index >= 40:
                    raise ValueError('Animal gallery exceeds 40 unique photos')
                photo = cached_photo(url, root, directory)
                if photo is None:
                    for attempt in range(retries + 1):
                        time.sleep(rate_seconds)
                        try:
                            body = fetcher(url)
                            photo = store_photo(url, body, root, directory)
                            break
                        except (OSError, ValueError) as exc:
                            if attempt == retries:
                                raise exc
                item['photos'].append(photo)
            except (OSError, ValueError) as exc:
                item['errors'].append({'url': url, 'error': str(exc)[:250]})
            handled += 1
            if progress and handled % 50 == 0:
                progress(handled, manifest['records'] + [item])
        manifest['records'].append(item)
        atomic_json(directory / manifest_name, manifest)
    if not records:
        atomic_json(directory / manifest_name, manifest)
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--input', type=Path, default=Path('collection/prepared-animals.json'))
    parser.add_argument('--project-root', type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument('--delay', type=float, default=0.2)
    parser.add_argument('--manifest-name', default='manifest.json')
    args = parser.parse_args()
    def progress(handled, records):
        photos = sum(len(r['photos']) for r in records)
        errors = sum(len(r['errors']) for r in records)
        print(json.dumps({'handled': handled, 'photos': photos, 'errors': errors}), flush=True)
    data = json.loads(args.input.read_text(encoding='utf-8'))
    result = download_collection(data, args.project_root, rate_seconds=args.delay, progress=progress, manifest_name=args.manifest_name)
    progress(sum(len(r['photos']) + len(r['errors']) for r in result['records']), result['records'])


if __name__ == '__main__':
    main()
