#!/usr/bin/env python3
"""Build a review-only Portainer plan in memory; CLI emits no Env/payload.

Input is a normalized, controlled stack snapshot (not an unfiltered API dump).
Root must reread and compare expectedConfigHash immediately before any apply.
This module performs no network requests, deployments or filesystem writes.
"""
import json
import re
import sys

REPOSITORY = 'https://forgejo.dgst.me/choihunchul/weact-new'
BASE_FILE = 'compose.deploy.yaml'
OVERLAY = 'compose.next-cms.deploy.yaml'
SOURCE = 'http://weact-new-nginx-1'
PUBLIC_ORIGIN = 'https://weact-new.devfor.link'
MAX_INPUT_BYTES = 2 * 1024 * 1024
MAX_ENV_BYTES = 1024 * 1024
ERROR = 'Invalid stage deployment plan'
TAG = re.compile(r'refs/tags/next-cms-cp[1-9][0-9]*-stage-readonly', re.ASCII)
HASH = re.compile(r'[a-f0-9]{40}', re.ASCII)
UUID = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', re.ASCII)


def invalid():
    raise ValueError(ERROR)


def exact(value, required, optional=()):
    if type(value) is not dict or not set(required).issubset(value) or not set(value).issubset(set(required) | set(optional)):
        invalid()


def text(value, maximum, *, controls=False):
    if type(value) is not str or '\x00' in value:
        invalid()
    try:
        length = len(value.encode('utf-8', errors='strict'))
    except UnicodeError:
        invalid()
    if length > maximum or (controls and re.search(r'[\x00-\x1f\x7f]', value)):
        invalid()
    return value


def tag(value):
    return type(value) is str and len(value) <= 128 and TAG.fullmatch(value) is not None


def environment(value):
    if type(value) is not list or len(value) > 256:
        invalid()
    output, names, size = [], set(), 0
    for pair in value:
        exact(pair, ('name', 'value'))
        name = text(pair['name'], 128, controls=True)
        item = text(pair['value'], 65536)
        if re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]{0,127}', name, re.ASCII) is None or name in names:
            invalid()
        names.add(name)
        size += len(name.encode('utf-8')) + len(item.encode('utf-8'))
        if size > MAX_ENV_BYTES:
            invalid()
        if name in ('WEACT_CMS_WRITE_ENABLED', 'WEACT_NEXT_CMS_WRITE_ENABLED') and item != '0':
            invalid()
        if name in ('WEACT_CMS_WRITE_SCOPE', 'WEACT_NEXT_CMS_WRITE_SCOPE') and item != 'disabled':
            invalid()
        output.append({'name': name, 'value': item})
    return output


def auto_update(value):
    exact(value, ('Interval', 'Webhook', 'JobID', 'ForceUpdate', 'ForcePullImage'))
    interval = text(value['Interval'], 64, controls=True)
    job = text(value['JobID'], 128, controls=True)
    webhook = text(value['Webhook'], 36, controls=True)
    if not interval.isascii() or not job.isascii() or (webhook != '' and UUID.fullmatch(webhook) is None):
        invalid()
    if type(value['ForceUpdate']) is not bool or type(value['ForcePullImage']) is not bool:
        invalid()
    return {'Interval': interval, 'Webhook': webhook, 'JobID': job,
            'ForceUpdate': value['ForceUpdate'], 'ForcePullImage': value['ForcePullImage']}


def build_plan(stack, currentConfigHash, targetRef):
    """Return a secret-bearing request plan for trusted in-memory use only.

    An immutable *named* tag is required; the helper cannot prove a remote tag
    cannot be moved. Root must verify the target tag/commit and current stack
    snapshot before applying. Existing automatic updates stay on the new tag.
    """
    exact(stack, ('Id', 'EndpointId', 'Name', 'GitConfig', 'AdditionalFiles', 'Env'), ('AutoUpdate',))
    if type(stack['Id']) is not int or stack['Id'] != 38 or type(stack['EndpointId']) is not int or stack['EndpointId'] != 3 or type(stack['Name']) is not str or stack['Name'] != 'weact-new':
        invalid()
    if type(currentConfigHash) is not str or HASH.fullmatch(currentConfigHash) is None or not tag(targetRef):
        invalid()
    git = stack['GitConfig']
    exact(git, ('URL', 'ReferenceName', 'ConfigFilePath', 'ConfigHash', 'TLSSkipVerify'))
    if any(type(git[key]) is not str for key in ('URL', 'ReferenceName', 'ConfigFilePath', 'ConfigHash')):
        invalid()
    if git['URL'] != REPOSITORY or git['ConfigFilePath'] != BASE_FILE or git['ConfigHash'] != currentConfigHash or git['TLSSkipVerify'] is not False:
        invalid()
    reference = git['ReferenceName']
    if type(reference) is not str or (reference != 'refs/heads/main' and not tag(reference)):
        invalid()
    files = stack['AdditionalFiles']
    if type(files) is not list or len(files) > 1 or (files and (type(files[0]) is not str or files[0] != OVERLAY)):
        invalid()
    env = environment(stack['Env'])
    replacements = {'WEACT_CMS_API_BASE_URL': SOURCE, 'WEACT_CMS_PUBLIC_ORIGIN': PUBLIC_ORIGIN}
    for pair in env:
        if pair['name'] in replacements:
            pair['value'] = replacements.pop(pair['name'])
    env.extend({'name': name, 'value': value} for name, value in replacements.items())
    env = environment(env)
    body = {'ConfigFilePath': BASE_FILE, 'AdditionalFiles': [OVERLAY],
            'RepositoryReferenceName': targetRef, 'RepositoryURL': REPOSITORY,
            'Env': env, 'Prune': False, 'TLSSkipVerify': False}
    if 'AutoUpdate' in stack and stack['AutoUpdate'] is not None:
        body['AutoUpdate'] = auto_update(stack['AutoUpdate'])
    return {'method': 'POST', 'path': '/api/stacks/38/git?endpointId=3',
            'expectedConfigHash': currentConfigHash, 'body': body}


def safe_summary(plan):
    """Deliberately omit Env names/values and every AutoUpdate field."""
    exact(plan, ('method', 'path', 'expectedConfigHash', 'body'))
    body = plan['body']
    exact(body, ('ConfigFilePath', 'AdditionalFiles', 'RepositoryReferenceName', 'RepositoryURL', 'Env', 'Prune', 'TLSSkipVerify'), ('AutoUpdate',))
    if plan['method'] != 'POST' or plan['path'] != '/api/stacks/38/git?endpointId=3' or type(plan['expectedConfigHash']) is not str or HASH.fullmatch(plan['expectedConfigHash']) is None or not tag(body['RepositoryReferenceName']):
        invalid()
    # Validate rather than summarize a caller-supplied, potentially forged plan.
    environment(body['Env'])
    if body['ConfigFilePath'] != BASE_FILE or body['AdditionalFiles'] != [OVERLAY] or body['RepositoryURL'] != REPOSITORY or body['Prune'] is not False or body['TLSSkipVerify'] is not False:
        invalid()
    if 'AutoUpdate' in body:
        auto_update(body['AutoUpdate'])
    return {'status': 'planned', 'method': 'POST', 'path': '/api/stacks/38/git?endpointId=3',
            'expectedConfigHash': plan['expectedConfigHash'], 'targetRef': body['RepositoryReferenceName'],
            'baseFile': BASE_FILE, 'additionalFiles': [OVERLAY], 'envCount': len(body['Env']),
            'autoUpdatePreserved': 'AutoUpdate' in body, 'writesEnabled': False, 'applied': False}


def unique_object(pairs):
    value = {}
    for key, item in pairs:
        if key in value:
            invalid()
        value[key] = item
    return value


def main():
    try:
        raw = sys.stdin.buffer.read(MAX_INPUT_BYTES + 1)
        if len(raw) > MAX_INPUT_BYTES:
            invalid()
        request = json.loads(raw.decode('utf-8', errors='strict'), object_pairs_hook=unique_object)
        exact(request, ('stack', 'currentConfigHash', 'targetRef'))
        plan = build_plan(request['stack'], request['currentConfigHash'], request['targetRef'])
        print(json.dumps(safe_summary(plan), ensure_ascii=True, separators=(',', ':')))
        return 0
    except KeyboardInterrupt:
        return 130
    except Exception:
        print(json.dumps({'status': 'rejected', 'message': ERROR}, separators=(',', ':')))
        return 2


if __name__ == '__main__':
    sys.exit(main())
