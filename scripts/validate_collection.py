"""Validate JSONL observations before using them to revise the design or import."""
import argparse
import datetime
import json
import pathlib
import re
import sys
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from jsonschema import Draft202012Validator, FormatChecker

ROOT = pathlib.Path(__file__).resolve().parents[1]
SCHEMA = json.loads((ROOT / 'contracts/collection.schema.json').read_text())
Draft202012Validator.check_schema(SCHEMA)
CHECKER = FormatChecker()


@CHECKER.checks('date-time', raises=ValueError)
def check_timestamp(value):
    if not isinstance(value, str):
        return True
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})', value):
        return False
    return datetime.datetime.fromisoformat(value).tzinfo is not None


VALIDATOR = Draft202012Validator(SCHEMA, format_checker=CHECKER)


def normalized_source_url(url):
    parsed = urlsplit(url)
    query = [(key, value) for key, value in parse_qsl(parsed.query, keep_blank_values=True)
             if not key.lower().startswith('utm_') and key.lower() not in ('fbclid', 'gclid')]
    return urlunsplit((parsed.scheme.lower(), parsed.netloc.lower(), parsed.path or '/',
                       urlencode(sorted(query)), ''))


def validate_records(records):
    errors, identities, urls = [], set(), set()
    if not records:
        return ['Submission is empty']
    for number, record in enumerate(records, 1):
        schema_errors = list(VALIDATOR.iter_errors(record))
        if schema_errors:
            errors.extend(f'line {number} {".".join(map(str, error.path))}: {error.message}'
                          for error in schema_errors)
            continue
        identity = (record['source_system'], record['source_key'])
        if identity in identities:
            errors.append(f'line {number}: duplicate source identity {identity}')
        identities.add(identity)
        url = normalized_source_url(record['source_url'])
        if url in urls:
            errors.append(f'line {number}: duplicate canonical observation URL {url}')
        urls.add(url)
        positions = [item['position'] for item in record['media']]
        if len(positions) != len(set(positions)):
            errors.append(f'line {number}: duplicate media position')
        if sum(len(item['quote']) for item in record['evidence']) > 160:
            errors.append(f'line {number}: evidence quote budget exceeds 160 characters per page')
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', type=pathlib.Path)
    args = parser.parse_args()
    records, errors = [], []
    try:
        for number, line in enumerate(args.path.read_text().splitlines(), 1):
            if line.strip():
                try:
                    records.append(json.loads(line))
                except json.JSONDecodeError as error:
                    errors.append(f'line {number}: invalid JSON: {error.msg}')
    except OSError as error:
        print(str(error), file=sys.stderr)
        return 1
    errors.extend(validate_records(records))
    if errors:
        print('\n'.join(errors), file=sys.stderr)
        return 1
    print(f'Valid: {len(records)} observations. This does not certify rights or import readiness.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
