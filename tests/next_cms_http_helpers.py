"""Bounded private test transport. Never include upstream bodies/credentials in errors."""
import json
import re
import urllib.error
import urllib.parse
import urllib.request
import uuid


def target(base, run):
    try:
        if base != 'http://127.0.0.1:18082' or not isinstance(run, str):
            raise ValueError()
        parsed = uuid.UUID(run)
        if parsed.version != 4 or str(parsed) != run:
            raise ValueError()
    except Exception:
        raise AssertionError('Owned HTTP target rejected') from None
    return base, run


def encode_cookie(name, value):
    if (not isinstance(name, str) or not re.fullmatch(r'wordpress_logged_in_[a-f0-9]{32}', name)
            or not isinstance(value, str) or not 1 <= len(value) <= 4096
            or re.search(r'[\x00-\x20\x7f]', value)):
        raise AssertionError('Owned HTTP cookie rejected')
    return name + '=' + urllib.parse.quote(value, safe='')


def safe_json(raw):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError()
            result[key] = value
        return result
    def reject(_):
        raise ValueError()
    try:
        if not isinstance(raw, bytes) or len(raw) > 13 * 1024 * 1024:
            raise ValueError()
        value = json.loads(raw.decode('utf-8'), object_pairs_hook=unique, parse_constant=reject)
        if not isinstance(value, dict):
            raise ValueError()
        return value
    except Exception:
        raise AssertionError('Owned HTTP JSON rejected') from None


def private_headers(headers):
    values = {key.lower(): value for key, value in headers.items()}
    cache = {part.strip().lower() for part in values.get('cache-control', '').split(',')}
    vary = {part.strip().lower() for part in values.get('vary', '').split(',')}
    if not {'private', 'no-store'} <= cache or 'cookie' not in vary or values.get('x-content-type-options') != 'nosniff':
        raise AssertionError('Owned HTTP privacy contract failed')


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class HttpClient:
    def __init__(self, base, cookie=None):
        if base != 'http://127.0.0.1:18082':
            raise AssertionError('Owned HTTP target rejected')
        self.base, self.cookie = base, cookie

    def request(self, path, *, body=None, data=None, mime='application/json', origin=None, method=None):
        if not isinstance(path, str) or not path.startswith('/api/') or path.startswith('//') or '\\' in path or re.search(r'[\x00-\x20\x7f]', path):
            raise AssertionError('Owned HTTP path rejected')
        if body is not None and data is not None:
            raise AssertionError('Owned HTTP input rejected')
        if body is not None:
            data = json.dumps(body, ensure_ascii=False, allow_nan=False).encode('utf-8')
        headers = {'Accept': '*/*'}
        if self.cookie:
            headers['Cookie'] = self.cookie
        if data is not None:
            headers.update({'Content-Type': mime, 'Origin': origin or self.base, 'Sec-Fetch-Site': 'same-origin'})
        request = urllib.request.Request(self.base + path, data=data, headers=headers,
                                         method=method or ('POST' if data is not None else 'GET'))
        try:
            response = urllib.request.build_opener(NoRedirect()).open(request, timeout=75)
        except urllib.error.HTTPError as error:
            response = error
        except Exception:
            raise AssertionError('Owned HTTP transport failed') from None
        with response:
            raw = response.read(13 * 1024 * 1024 + 1)
            if len(raw) > 13 * 1024 * 1024:
                raise AssertionError('Owned HTTP response exceeds limit')
            if self.cookie and (self.cookie.encode() in raw or urllib.parse.unquote(self.cookie.split('=', 1)[1]).encode() in raw):
                raise AssertionError('Owned HTTP credential disclosure')
            if b'restNonce' in raw or b'_wpnonce' in raw:
                raise AssertionError('Owned HTTP nonce disclosure')
            return response.status, response.headers, raw
