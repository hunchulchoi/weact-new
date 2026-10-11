"""Fixed owned private PHP Exec, injected Docker transport only; credentials stay in RAM."""
import copy
import importlib.util
from pathlib import Path
import re
import struct
import time
import urllib.parse
import weakref

_spec=importlib.util.spec_from_file_location('private_exec_next_runtime',Path(__file__).with_name('next-cms-private-next-runtime.py'))
next_runtime=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(next_runtime)
native=next_runtime.native
e=native.e
PROVISION_PATH='/workspace/scripts/fixtures/next-cms-private-provision.php'
HTTP_PATH='/workspace/scripts/fixtures/next-cms-private-draft-http.php'
OUTPUT_LIMIT=32768
WIRE_LIMIT=131072
_sessions=weakref.WeakKeyDictionary()

class ExecError(Exception):
    def __init__(self,uncertain=False,failure=None):
        super().__init__('Private CMS execution refused')
        self.execution_uncertain=uncertain is True
        self.boundedFailure=bounded_failure(failure)
        if self.boundedFailure is None:self.boundedFailure=bounded_http_failure(failure)

def _require(value):
    if not value:raise ExecError() from None

def bounded_failure(row):
    """Only the fixed failed CLI envelope, never private response extensions.

    Invalid diagnostic drops the whole diagnostic while retaining generic FAIL.
    Unknown outer fields reject the envelope; a failed receipt is no acceptance.
    """
    base={'result':'FAIL','code':'SOURCE_UNAVAILABLE','httpValidated':False}
    if type(row) is not dict or set(row) not in (set(base),set(base)|{'diagnostic'}):return None
    if row.get('result')!='FAIL' or row.get('code')!='SOURCE_UNAVAILABLE' or row.get('httpValidated') is not False:return None
    if 'diagnostic'not in row:return base
    value=row['diagnostic']
    phases={'entry-context','pre-core','bootstrap','post-bootstrap-context','readonly-release','fixture-load','fixture-execute','result-validation','session-validation'}
    if type(value) is not dict or set(value) not in ({'phase'},{'phase','readonly'}) or type(value.get('phase')) is not str or value['phase']not in phases:return base
    if 'readonly'in value:
        readonly=value['readonly']
        if type(readonly) is not dict or set(readonly) not in ({'stage','reason'},{'stage','reason','function'}):return base
        if type(readonly.get('stage')) is not str or readonly['stage']not in {'idle','register','context','pin','transaction','query-filter','readable','finish'}:return base
        if type(readonly.get('reason')) is not str or readonly['reason']not in {'syntax','verb','variable','function','context','driver','transaction'}:return base
        if 'function'in readonly and (readonly['reason']!='function' or type(readonly['function']) is not str or readonly['function']not in {'version','utc_timestamp','other'}):return base
    return {**base,'diagnostic':copy.deepcopy(value)}

def bounded_http_failure(row):
    """Separate fixed HTTP CLI failure; invalid diagnostic retains generic FAIL.

    No status/phase grants acceptance or proves that an Exec has terminated.
    """
    base={'result':'FAIL','code':'SOURCE_UNAVAILABLE','actualHttpAcceptance':False,'cleanupVerified':False}
    if type(row) is not dict or set(row) not in (set(base),set(base)|{'diagnostic'}):return None
    if row.get('result')!='FAIL' or row.get('code')!='SOURCE_UNAVAILABLE' or row.get('actualHttpAcceptance') is not False or row.get('cleanupVerified') is not False:return None
    if 'diagnostic'not in row:return base
    value=row['diagnostic']
    if type(value) is not dict or set(value)!={'phase','reason','status'}:return base
    if type(value.get('phase')) is not str or value['phase']not in {'entry','context','workspace','items','root-detail','create','created-items','created-detail','save','reopen','preview'}:return base
    if type(value.get('reason')) is not str or value['reason']not in {'context','transport','status','headers','json','dto','deadline'}:return base
    if value['status'] is not None and (type(value['status']) is not int or not 100<=value['status']<=599):return base
    return {**base,'diagnostic':copy.deepcopy(value)}

def _positive(value):return type(value) is int and 1<=value<=9007199254740991

def _uuid(value):return type(value) is str and re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',value) is not None

def _hash(value,prefix=''):return type(value) is str and re.fullmatch(re.escape(prefix)+r'[a-f0-9]{64}',value) is not None

class PrivateSession:
    __slots__=('__weakref__',)
    def __repr__(self):return '<PrivateSession RAM credentials omitted>'
    def credentials(self):
        _require(type(self) is PrivateSession and self in _sessions)
        return copy.deepcopy(_sessions[self]['credentials'])

def _stream(raw):
    _require(type(raw) is bytes and 0<len(raw)<=WIRE_LIMIT)
    at=0;parts=[];total=0;count=0
    while at<len(raw):
        _require(at+8<=len(raw) and raw[at:at+4]==b'\x01\0\0\0')
        length=struct.unpack('>I',raw[at+4:at+8])[0];at+=8;total+=length;count+=1
        _require(length<=OUTPUT_LIMIT and total<=OUTPUT_LIMIT and count<=64 and at+length<=len(raw))
        parts.append(raw[at:at+length]);at+=length
    _require(total>0)
    return b''.join(parts)

def _output(raw,marker=None):
    plain=_stream(raw)
    prefix=marker.encode()+b'=' if marker else b''
    _require(plain.startswith(prefix) and plain.endswith(b'\n') and not plain.startswith(b'\xef\xbb\xbf'))
    # JSON may contain escaped newlines; the CLI emits exactly one physical line.
    payload=plain[len(prefix):-1];_require(b'\n'not in payload and b'\r'not in payload)
    row=e.decode_json(payload);_require(type(row) is dict)
    return row

def _session(row,ns,now):
    _require(set(row)=={'cookieName','cookieValue','actorId','expiresAt'} and _positive(row['actorId']) and _positive(row['expiresAt']) and now<row['expiresAt']<=now+1800)
    _require(type(row['cookieName']) is str and re.fullmatch('wordpress_logged_in_[a-f0-9]{32}',row['cookieName']) is not None)
    cookie=row['cookieValue'];_require(type(cookie) is str and 0<len(cookie.encode('utf-8'))<=8192 and re.search(r'[\x00-\x20\x7f;]',cookie) is None)
    fields=cookie.split('|');_require(len(fields)==4 and fields[0]=='nextcms_write_'+ns['copy']._run.replace('-','') and fields[1]==str(row['expiresAt']) and 0<len(fields[2])<=4096 and _hash(fields[3]))
    handle=PrivateSession();_sessions[handle]={'native':ns,'credentials':copy.deepcopy(row)}
    return handle

def _counts(row,mode,run):
    base={'run','mode','result','phase','transactionClosed','httpValidated','storageWrites','customerConserved'}
    extra={'actors','drafts'} if mode=='setup' else {'actors','drafts','writesEnabled'} if mode=='inspect' else {'residual'}
    expected=base|extra
    _require((set(row)==expected or (mode in ('setup','inspect') and set(row)==expected|{'root'})) and row['run']==run and row['mode']==mode and row['phase']==mode and row['result']=='PASS' and row['transactionClosed'] is True and row['httpValidated'] is False and type(row['storageWrites']) is int and row['storageWrites']==0 and row['customerConserved'] is True)
    if 'root'in row:
        root=row['root'];_require(type(root) is dict and set(root)=={'id','publicId'} and _positive(root['id']) and _uuid(root['publicId']) and root['publicId'][14]=='4' and root['publicId'][19]in '89ab')
    if mode in ('setup','inspect'):
        _require(type(row['actors']) is int and row['actors']==1 and type(row['drafts']) is int and (row['drafts']==1 if mode=='setup' else 1<=row['drafts']<=20))
        if mode=='inspect':_require(row['writesEnabled'] is False)
    else:
        residual=row['residual'];_require(type(residual) is dict and set(residual)=={'users','posts','revisions','projections','sessions','journals'} and all(type(v) is int and v==0 for v in residual.values()))
    return {**row,'actualHttpAcceptance':False,'customerConservationVerified':False}

def _http_receipt(row,run,root):
    keys={'result','run','rootId','rootPublicId','createdId','publicId','initialVersion','savedVersion','contentSha256','previewSha256','httpRequests','createRequests','draftSaveRequests','freshReopens','privatePreviewRequests','publishRequests','mockWorkflowVerified','httpWorkflowVerified','actualHttpAcceptance','cleanupVerified','customerConservationVerified'}
    _require(set(row)==keys and row['result']=='PASS' and row['run']==run and row['rootId']=='wp:'+str(root['id']) and row['rootPublicId']==root['publicId'])
    created=row['createdId'];_require(type(created) is str and re.fullmatch('wp:[1-9][0-9]{0,15}',created) is not None and _positive(int(created[3:])) and created!=row['rootId'] and _uuid(row['publicId']) and row['publicId']!=root['publicId'])
    _require(_hash(row['initialVersion'],'sha256:') and _hash(row['savedVersion'],'sha256:') and row['initialVersion']!=row['savedVersion'] and _hash(row['contentSha256']) and _hash(row['previewSha256']))
    expected={'httpRequests':9,'createRequests':1,'draftSaveRequests':1,'freshReopens':1,'privatePreviewRequests':1,'publishRequests':0}
    _require(all(type(row[k]) is int and row[k]==v for k,v in expected.items()))
    _require(row['mockWorkflowVerified'] is False and row['httpWorkflowVerified'] is True and row['actualHttpAcceptance'] is False and row['cleanupVerified'] is False and row['customerConservationVerified'] is False)
    return copy.deepcopy(row)

def _inspect(request,identifier,ns,path,*,completed=False):
    row=native._json(request.get(native.PREFIX+'/exec/'+identifier+'/json',65536))
    _require(type(row) is dict and row.get('ID')==identifier and row.get('ContainerID')==ns['id'] and row.get('Running') is False and 'ExitCode'in row)
    # Docker's created, not-started Exec reports null; completed Exec must be 0.
    _require((type(row['ExitCode']) is int and row['ExitCode']==0)or(not completed and row['ExitCode'] is None))
    _require(row.get('OpenStdin') is False and row.get('OpenStdout') is True and row.get('OpenStderr') is False)
    process=row.get('ProcessConfig');_require(type(process) is dict and process.get('tty') is False and process.get('entrypoint')=='php' and process.get('arguments')==[path] and process.get('user')=='www-data' and process.get('privileged',False) is False)
    return row

def _fresh(request,ns,context,now,next_state,path):
    manifest=native._copy_state(ns['copy'],context,now)
    _require(ns['started'] is True and ns['removed'] is False and ns['commit']==context.commit)
    row=native._native(request,ns);_require(row['State'].get('Status')=='running' and row['State']['Running'] is True)
    native._copy_profile(request,ns['copy'])
    if next_state is None:native._network(request,ns)
    else:
        _require(next_state['native'] is ns and next_state['started'] is True and next_state['removed'] is False)
        current=next_runtime._next(request,next_state);_require(current['State']['Running'] is True and current['State'].get('Status')=='running')
        next_runtime._network(request,next_state)
    source=e.read_snapshot(request.get,context=context)
    _require(frozenset(v['Id']for v in source.values())==ns['copy']._source_ids)
    native._copied_code(request,ns['copy'],manifest,source)
    _require(native._file(request,ns['copy']._id,native.MU_PATH)==manifest[native.MU_SOURCE])
    # Source image and baked fixture archive are immutable, but inspect its bytes
    # as well: an issued ownership handle alone is not a code attestation.
    evidence=e.collect_read_evidence(request.get,context)
    _require(evidence['qualifiedCommit']==context.commit and evidence['observed']['qualifiedCodeMatches'] is True and evidence['observed']['configMatchesObservedTemplateExceptSalts'] is True and evidence['observed']['configEnvironmentReferences'] is True)
    paths=[path]
    if path==PROVISION_PATH:paths.append('/workspace/scripts/fixtures/next-cms-write-pilot.php')
    for fixed in paths:
        key=fixed.removeprefix('/workspace/');_require(key in manifest)
        archive=request.get(native.PREFIX+'/containers/'+ns['id']+'/archive?path='+urllib.parse.quote(fixed,safe=''),e.ARCHIVE_LIMIT)
        files=e.read_archive(archive,fixed.rsplit('/',1)[-1]);_require(files=={fixed.rsplit('/',1)[-1]:manifest[key]})
    return e.private_env(row['Config'])

def _execute(handle,api,path,environment,decoder,context,now,monotonic,issued_next):
    uncertain=False;failure=None
    try:
        ns=native._state(handle);native._copy_state(ns['copy'],context,now)
        next_state=next_runtime._state(issued_next) if issued_next is not None else None
        if next_state is not None:_require(next_state['native'] is ns)
        start=monotonic();request=native._request(api,monotonic,180)
        def fresh():return _fresh(request,ns,context,int(now+monotonic()-start),next_state,path)
        inherited=fresh();env=environment(ns,inherited)
        _require(type(env) is dict and all(type(k) is str and type(v) is str and '\x00'not in v for k,v in env.items()) and sum(len(k.encode())+len(v.encode())for k,v in env.items())<=16384)
        body={'AttachStdin':False,'AttachStdout':True,'AttachStderr':False,'Tty':False,'User':'www-data','Cmd':['php',path],'Env':[k+'='+v for k,v in sorted(env.items())]}
        _,raw=request('POST',native.PREFIX+'/containers/'+ns['id']+'/exec',body,limit=65536,statuses=(201,))
        created=native._json(raw);_require(type(created) is dict and set(created)=={'Id'} and _hash(created['Id']))
        identifier=created['Id'];_require(identifier not in ns['copy']._source_ids|{ns['id'],ns['copy']._id})
        _inspect(request,identifier,ns,path);latest=fresh()
        _require(environment(ns,latest)==env)
        if path==HTTP_PATH:_require(int(now+monotonic()-start)<int(env['WEACT_NEXT_CMS_PRIVATE_SESSION_EXPIRES_AT']))
        remaining=min(150,request.deadline-monotonic());_require(remaining>0)
        uncertain=True;call_start=monotonic()
        # Attached start can run the fixed driver's 120-second whole workflow.
        # The injected port MUST enforce timeout and limit while streaming.
        result=api.request('POST',native.PREFIX+'/exec/'+identifier+'/start',{'Detach':False,'Tty':False},limit=WIRE_LIMIT,timeout=remaining)
        _require(monotonic()<request.deadline and monotonic()-start<180 and monotonic()-call_start<remaining)
        _require(type(result) is tuple and len(result)==2 and type(result[0]) is int and result[0]==200 and type(result[1]) is bytes and len(result[1])<=WIRE_LIMIT)
        if path==PROVISION_PATH:
            try:failure=bounded_failure(_output(result[1],'WEACT_PRIVATE_PROVISION_JSON'))
            except Exception:pass
        if path==HTTP_PATH:
            try:failure=bounded_http_failure(_output(result[1],'WEACT_PRIVATE_DRAFT_HTTP_JSON'))
            except Exception:pass
        _inspect(request,identifier,ns,path,completed=True);fresh()
        value=decoder(result[1],ns,int(now+monotonic()-start))
        return value
    except Exception:raise ExecError(uncertain,failure) from None

def provision(issued_native,trusted_api,mode,*,qualified_context,issued_next=None,provision_s3_endpoint=None,now=None,monotonic=time.monotonic):
    """Only the fixed four provisioning modes; no arbitrary env or command API."""
    _require(type(mode) is str and mode in ('setup','inspect','cleanup','issue_session'))
    _require(provision_s3_endpoint is None or (type(provision_s3_endpoint) is str and provision_s3_endpoint=='https://stage.devfor.link'))
    now=int(time.time())if now is None else now
    def environment(ns,inherited):
        _require(inherited.get('WORDPRESS_DB_HOST')=='stage.devfor.link:3306')
        endpoint=provision_s3_endpoint or inherited.get('WEACT_S3_ENDPOINT')
        parsed=urllib.parse.urlsplit(endpoint or '')
        _require(parsed.hostname=='stage.devfor.link' and parsed.scheme in ('http','https') and parsed.username is None and parsed.password is None)
        run=ns['copy']._run
        env={'WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE':mode,'WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL':'exec-ram','WEACT_NEXT_CMS_WRITE_PILOT_ALLOW':'1','WEACT_NEXT_CMS_WRITE_PILOT_RUN':run,'WEACT_STAGE_TEST_ALLOW':'1','WEACT_STAGE_REMOTE_DB_PILOT_ALLOW':'1','WEACT_STAGE_INTERNAL_PILOT_ALLOW':'0'}
        if provision_s3_endpoint is not None:env['WEACT_S3_ENDPOINT']=provision_s3_endpoint
        return env
    def decode(raw,ns,at):
        if mode=='issue_session':return _session(_output(raw),ns,at)
        return _counts(_output(raw,'WEACT_PRIVATE_PROVISION_JSON'),mode,ns['copy']._run)
    return _execute(issued_native,trusted_api,PROVISION_PATH,environment,decode,qualified_context,now,monotonic,issued_next)

def draft_http(issued_native,issued_next,trusted_api,issued_session,root_identity,*,qualified_context,now=None,monotonic=time.monotonic):
    """Fixed nine-request driver. Cookie values enter only the private Exec Env."""
    now=int(time.time())if now is None else now
    _require(type(root_identity) is dict and set(root_identity)=={'id','publicId'} and _positive(root_identity['id']) and _uuid(root_identity['publicId']))
    root=copy.deepcopy(root_identity)
    _require(type(issued_session) is PrivateSession and issued_session in _sessions and issued_next is not None)
    private=_sessions[issued_session]
    def environment(ns,inherited):
        _require(private['native'] is ns);credentials=private['credentials'];_require(now<credentials['expiresAt'])
        run=ns['copy']._run
        return {'WEACT_NEXT_CMS_PRIVATE_SESSION_CHANNEL':'exec-ram','WEACT_NEXT_CMS_PRIVATE_NEXT_ORIGIN':'http://weact-cms-fixture-'+run+'-next:3000','WEACT_NEXT_CMS_PRIVATE_COOKIE_NAME':credentials['cookieName'],'WEACT_NEXT_CMS_PRIVATE_COOKIE_VALUE':credentials['cookieValue'],'WEACT_NEXT_CMS_PRIVATE_ACTOR_ID':str(credentials['actorId']),'WEACT_NEXT_CMS_PRIVATE_ROOT_ID':str(root['id']),'WEACT_NEXT_CMS_PRIVATE_ROOT_PUBLIC_ID':root['publicId'],'WEACT_NEXT_CMS_PRIVATE_SESSION_EXPIRES_AT':str(credentials['expiresAt'])}
    def decode(raw,ns,at):
        _require(at<private['credentials']['expiresAt'])
        return _http_receipt(_output(raw,'WEACT_PRIVATE_DRAFT_HTTP_JSON'),ns['copy']._run,root)
    return _execute(issued_native,trusted_api,HTTP_PATH,environment,decode,qualified_context,now,monotonic,issued_next)
