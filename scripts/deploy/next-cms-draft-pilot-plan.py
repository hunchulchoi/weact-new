#!/usr/bin/env python3
"""Private RAM-only operational plans. No API, credential loading or deployment.

Issued contexts capture normalized snapshots, not grants or qualification proofs.
Request bodies contain secrets: never print, serialize to disk or put in artifacts.
"""
import copy
import importlib.util
import json
from pathlib import Path
import re
import sys
import weakref

_spec = importlib.util.spec_from_file_location('_draft_pilot_readonly_plan', Path(__file__).with_name('next-cms-stage-plan.py'))
_base = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_base)

ERROR = 'Invalid draft pilot plan'
PILOT_FILE = 'compose.next-cms-draft-pilot.deploy.yaml'
RUN_KEY = 'WEACT_NEXT_CMS_DRAFT_PILOT_RUN'
UUID4 = re.compile(r'[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}', re.ASCII)
_issued = weakref.WeakKeyDictionary()


def _fail():
    raise ValueError(ERROR)


def _integer(value):
    if type(value) is not int or not 0 <= value <= 9007199254740991:
        _fail()
    return value


def _auth(value, source_id):
    if value is None:
        return None
    _base.exact(value, ('Username', 'Password'), ('Provider', 'AuthorizationType', 'GitCredentialID'))
    for key in ('Username', 'Password'):
        _base.text(value[key], 65536, controls=True)
    for key in ('Provider', 'AuthorizationType', 'GitCredentialID'):
        if key in value:
            _integer(value[key])
            # Inline legacy POST cannot preserve credential/provider references.
            if value[key] != 0 and source_id is None:
                _fail()
    return copy.deepcopy(value)


def _profile(value, *, pilot_run=None):
    """Strict controlled normalization; caller obtains a fresh API snapshot.

    SourceID and sanitized Authentication must not be silently dropped by caller.
    Missing AutoUpdate is ambiguous and refused; null intentionally disables it.
    """
    try:
        _base.exact(value, ('Id', 'EndpointId', 'Name', 'Status', 'GitConfig', 'AdditionalFiles', 'Env', 'AutoUpdate'), ('SourceID',))
        for key, expected in (('Id', 38), ('EndpointId', 3), ('Status', 1)):
            if type(value[key]) is not int or value[key] != expected:
                _fail()
        if value['Name'] != 'weact-new' or type(value['Name']) is not str:
            _fail()
        source_id = value.get('SourceID')
        if 'SourceID' in value and _integer(source_id) == 0:
            _fail()
        git = value['GitConfig']
        _base.exact(git, ('URL', 'ReferenceName', 'ConfigFilePath', 'ConfigHash', 'TLSSkipVerify'), ('Authentication',))
        if type(git['URL']) is not str or type(git['ConfigFilePath']) is not str or git['URL'] != _base.REPOSITORY or git['ConfigFilePath'] != _base.BASE_FILE or git['TLSSkipVerify'] is not False:
            _fail()
        if not _base.tag(git['ReferenceName']) or type(git['ConfigHash']) is not str or not _base.HASH.fullmatch(git['ConfigHash']):
            _fail()
        auth = _auth(git.get('Authentication'), source_id)
        files = [_base.OVERLAY] + ([PILOT_FILE] if pilot_run is not None else [])
        if type(value['AdditionalFiles']) is not list or value['AdditionalFiles'] != files:
            _fail()
        env = _base.environment(value['Env'])
        if len(env) != (20 if pilot_run is not None else 19):
            _fail()
        mapping = {p['name']:p['value'] for p in env}
        if mapping.get('WEACT_CMS_API_BASE_URL') != _base.SOURCE or mapping.get('WEACT_CMS_PUBLIC_ORIGIN') != _base.PUBLIC_ORIGIN:
            _fail()
        for name, item in mapping.items():
            if name == RUN_KEY:
                if pilot_run is None or item != pilot_run:
                    _fail()
            elif ('PRIVATE_FIXTURE' in name or 'WRITE_PILOT' in name or 'DRAFT_PILOT' in name):
                _fail()
            if name in ('WEACT_NEXT_CMS_WORKER_ENABLED', 'WEACT_CMS_WORKER_ENABLED') and item != '0':
                _fail()
        if pilot_run is not None and mapping.get(RUN_KEY) != pilot_run:
            _fail()
        output = copy.deepcopy(value)
        output['Env'] = env
        if 'Authentication' in git:
            output['GitConfig']['Authentication'] = auth
        output['AutoUpdate'] = None if value['AutoUpdate'] is None else _base.auto_update(value['AutoUpdate'])
        return output
    except Exception:
        raise ValueError(ERROR) from None


def _record(context):
    try:
        return _issued[context]
    except (KeyError, TypeError):
        _fail()


def _clock(record, now, *, opening):
    _integer(now)
    if now < record['issuedAt'] or (opening and now >= record['expiresAt']):
        _fail()


def _payload(profile):
    git = profile['GitConfig']
    body = {'ConfigFilePath': _base.BASE_FILE, 'AdditionalFiles': copy.deepcopy(profile['AdditionalFiles']),
            'RepositoryReferenceName': git['ReferenceName'], 'RepositoryURL': git['URL'],
            'Env': copy.deepcopy(profile['Env']), 'Prune': False, 'TLSSkipVerify': False,
            'AutoUpdate': copy.deepcopy(profile['AutoUpdate'])}
    if 'SourceID' in profile:
        body['SourceID'] = profile['SourceID']
    else:
        auth = git.get('Authentication')
        body['RepositoryAuthentication'] = auth is not None
        if auth is not None:
            body['RepositoryUsername'] = auth['Username']
            body['RepositoryPassword'] = auth['Password']
    return {'method':'POST', 'path':'/api/stacks/38/git?endpointId=3',
            'expectedConfigHash':git['ConfigHash'], 'body':body}


class PilotPlanContext:
    """An issued operational capture, not serializable customer-write authority."""
    __slots__ = ('__weakref__',)

    def __repr__(self):
        return '<PilotPlanContext private operational capture>'

    def open_payload(self, fresh_stack, *, now):
        record = _record(self)
        _clock(record, now, opening=True)
        if _profile(fresh_stack) != record['base']:
            _fail()
        return _payload(record['pilot'])

    def close_payload(self, fresh_stack, *, now):
        record = _record(self)
        # Expiry closes activation eligibility, never recovery eligibility.
        _clock(record, now, opening=False)
        if _profile(fresh_stack, pilot_run=record['run']) != record['pilot']:
            _fail()
        return _payload(record['base'])

    def safe_summary(self, operation, *, now):
        record = _record(self)
        if operation not in ('open', 'close'):
            _fail()
        _clock(record, now, opening=operation == 'open')
        target = record['pilot'] if operation == 'open' else record['base']
        return {'status':'planned', 'operation':operation, 'ref':target['GitConfig']['ReferenceName'],
                'envCount':len(target['Env']), 'additionalFileCount':len(target['AdditionalFiles']),
                'run':record['run'], 'ttlSeconds':max(0, record['expiresAt'] - now),
                'genericWritesEnabled':False, 'dedicatedDraftPilotEnabled':operation == 'open',
                'applied':False, 'qualificationProven':False}


def prepare_open(fresh_stack, run, *, expected_commit, expected_ref, expires_at, now):
    """Capture an exact reviewed base; caller separately proves actor/qualification.

    The helper deliberately has no authorization bool, API client or env loader.
    Before apply Root rereads and passes that full normalized profile to context.
    """
    if type(run) is not str or UUID4.fullmatch(run) is None:
        _fail()
    _integer(now); _integer(expires_at)
    if not now < expires_at <= now + 1800:
        _fail()
    if type(expected_commit) is not str or not _base.HASH.fullmatch(expected_commit) or not _base.tag(expected_ref):
        _fail()
    base = _profile(fresh_stack)
    if base['GitConfig']['ConfigHash'] != expected_commit or base['GitConfig']['ReferenceName'] != expected_ref:
        _fail()
    pilot = copy.deepcopy(base)
    pilot['Env'].append({'name':RUN_KEY, 'value':run})
    pilot['AdditionalFiles'].append(PILOT_FILE)
    pilot = _profile(pilot, pilot_run=run)
    context = PilotPlanContext()
    _issued[context] = {'base':base, 'pilot':pilot, 'run':run, 'issuedAt':now, 'expiresAt':expires_at}
    return context


if __name__ == '__main__':
    # Never ingest a JSON proof, environment secrets or print a request body.
    print(json.dumps({'status':'rejected','message':'Trusted in-process planning only'}, separators=(',', ':')))
    sys.exit(2)
