"""Explicit DI-only private PHP runtime. No CLI, credentials loader or HTTP probe."""
import copy as clone
import io
import json
import ipaddress
import re
import tarfile
import time
import urllib.parse
import uuid
import weakref

from importlib import util
from pathlib import Path

_spec=util.spec_from_file_location('private_runtime_owned_copy',Path(__file__).with_name('next-cms-stage-owned-copy.py'))
copy=util.module_from_spec(_spec);_spec.loader.exec_module(copy)
e=copy.e
PREFIX=copy.PREFIX
MU_SOURCE='scripts/fixtures/next-cms-private-bootstrap.php'
ROUTER_SOURCE='scripts/fixtures/next-cms-private-http-router.php'
MU_PATH='/target/wp-content/mu-plugins/next-cms-private-bootstrap.php'
ROUTER_PATH='/workspace/'+ROUTER_SOURCE
REVIEWED_CONFIG_EXTRA="""if (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && strpos($_SERVER['HTTP_X_FORWARDED_PROTO'], 'https') !== false) {
    $_SERVER['HTTPS'] = 'on';
}
if (getenv('WP_URL')) {
    define('WP_HOME', getenv('WP_URL'));
    define('WP_SITEURL', getenv('WP_URL'));
}
define('WP_ENVIRONMENT_TYPE', 'staging');
define('DISALLOW_FILE_EDIT', true);
define('FS_METHOD', 'direct');
"""
_copies=weakref.WeakKeyDictionary()
_natives=weakref.WeakKeyDictionary()
_prepare_copy=copy.prepare_copy

class RuntimeError(Exception):
    def __init__(self,reason='runtimeRefused',cleanup='notNeeded'):
        allowed={'runtimeRefused','ownershipRejected','sourceChanged','codeUnverified','nameExists','apiFailed','operationTimeout','cleanupFailed'}
        super().__init__(reason if reason in allowed else 'runtimeRefused')
        self.cleanup=cleanup if cleanup in ('notNeeded','completed','blocked') else 'blocked'

def _fail(reason='runtimeRefused'):raise RuntimeError(reason) from None

def _issued_copy(*args,**kwargs):
    handle=_prepare_copy(*args,**kwargs)
    # This imported module instance is the sole issuer; JSON/copy constructors
    # cannot register a handle. This is not isolation from hostile Python code.
    _copies[handle]=clone.deepcopy(vars(handle))
    return handle
copy.prepare_copy=_issued_copy

class OwnedNativeRuntime:
    __slots__=('__weakref__',)
    def __repr__(self):return '<OwnedNativeRuntime private RAM omitted>'
    def safe_summary(self):
        state=_state(self)
        return {'run':state['copy']._run,'qualifiedCommit':state['commit'],'nativeStarted':state['started'],
                'nativeStartupReadOnly':False,'acceptanceCompleted':False,'publicPorts':0,
                'originalVolumeWritable':False}

def _state(handle):
    if type(handle) is not OwnedNativeRuntime or handle not in _natives:_fail('ownershipRejected')
    return _natives[handle]

def _copy_state(handle,context,now):
    if type(handle) is not copy.OwnedCopy or handle not in _copies or vars(handle)!=_copies[handle] or not handle._complete:_fail('ownershipRejected')
    try:commit=e._context_commit(context)
    except Exception:_fail('codeUnverified')
    if context is None or type(context) is not e.QualifiedGitContext or commit!=handle._qualified_commit:_fail('codeUnverified')
    expiry=handle._labels.get('weact.fixture.expires-at','')
    if type(now) is not int or type(expiry) is not str or not re.fullmatch('[1-9][0-9]*',expiry) or not now<int(expiry)<=now+1800:_fail('ownershipRejected')
    return context.manifest

def _request(api,monotonic,duration):return copy.Requests(api,monotonic,duration=duration)
def _json(raw):return copy._json(raw)
def _created_network(raw):
    row=_json(raw)
    if type(row) is not dict or set(row) not in ({'Id','Warning'},{'Id','Warning','Portainer'}) or row.get('Warning')!='':_fail('apiFailed')
    # The same Portainer proxy augments container and network create results.
    # Ignore only its bounded known metadata envelope, never an ownership grant.
    candidate={'Id':row.get('Id'),'Warnings':[]}
    if 'Portainer' in row:candidate['Portainer']=row['Portainer']
    try:return copy._created_container(json.dumps(candidate).encode())
    except Exception:_fail('apiFailed')
def _names(handle):
    name='weact-cms-fixture-'+handle._run+'-native'
    return name,name+'-net'
def _container_path(name):return PREFIX+'/containers/'+name+'/json'
def _network_path(name):return PREFIX+'/networks/'+name
def _archive_path(identifier,path):
    if not re.fullmatch('[a-f0-9]{64}',identifier) or path not in (MU_PATH,ROUTER_PATH,'/target/wp-content'):_fail('ownershipRejected')
    return PREFIX+'/containers/'+identifier+'/archive?path='+urllib.parse.quote(path,safe='')
def _file(request,identifier,path):
    raw=request.get(_archive_path(identifier,path),e.ARCHIVE_LIMIT)
    try:files=e.read_archive(raw,path.rsplit('/',1)[-1])
    except Exception:_fail('codeUnverified')
    name=path.rsplit('/',1)[-1]
    if set(files)!={name}:_fail('codeUnverified')
    if path==MU_PATH:
        try:
            with tarfile.open(fileobj=io.BytesIO(raw),mode='r:') as tar:
                files_only=[m for m in tar.getmembers() if m.isfile()]
                if len(files_only)!=1 or files_only[0].mode!=0o644:_fail('codeUnverified')
        except Exception:_fail('codeUnverified')
    return files[name]

def _copy_profile(request,handle):
    copy._volume(request,handle);row=copy._container(request,handle)
    if row['State'].get('Status')!='exited' or row['State']['Running'] or row['State']['ExitCode']!=0:_fail('ownershipRejected')

def _copied_code(request,handle,manifest,source):
    for target,prefix in ((copy.READBACK_PATHS[0],e.CODE_PREFIXES[0]),(copy.READBACK_PATHS[1],e.CODE_PREFIXES[1])):
        root=target.rsplit('/',1)[-1]
        expected={root+'/'+p[len(prefix)+1:]:v for p,v in manifest.items() if p.startswith(prefix+'/')}
        if copy._read_archive(request,handle._id,target)!=expected:_fail('codeUnverified')
    original=copy._config(request,source['wordpress']['Id'])
    if copy._read_archive(request,handle._id,copy.READBACK_PATHS[3])!={'wp-config.php':original}:_fail('sourceChanged')
    vendor=copy._read_archive(request,source['wordpress']['Id'],'/opt/weact/plugins/relevanssi')
    if copy._read_archive(request,handle._id,copy.READBACK_PATHS[2])!=vendor:_fail('codeUnverified')

def _environment(source,run):
    env=e.private_env(source['wordpress']['Config'])
    for key in ('WORDPRESS_DB_NAME','WORDPRESS_DB_USER','WORDPRESS_DB_PASSWORD','WORDPRESS_CONFIG_EXTRA'):
        if not env.get(key):_fail('sourceChanged')
    # This value is evaluated by native wp-config.php, not ordinary text.
    # Preserve reviewed bytes; never accept arbitrary PHP via the copied Env.
    literal_three=r"\s*define\('WP_HOME',\s*'https://weact-new\.devfor\.link'\);\s*define\('WP_SITEURL',\s*'https://weact-new\.devfor\.link'\);\s*define\('WP_ENVIRONMENT_TYPE',\s*'staging'\);\s*"
    if (env.get('WP_URL')!='https://weact-new.devfor.link' or 'WORDPRESS_CONFIG_EXTRA_FILE' in env or
        any(key.startswith('WEACT_NEXT_CMS_WRITE_PILOT') for key in env) or
        (env['WORDPRESS_CONFIG_EXTRA']!=REVIEWED_CONFIG_EXTRA and re.fullmatch(literal_three,env['WORDPRESS_CONFIG_EXTRA']) is None)):_fail('sourceChanged')
    env.update({'WORDPRESS_DB_HOST':'stage.devfor.link:3306','WEACT_NEXT_CMS_PRIVATE_FIXTURE':'1',
                'WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS':'1',
                'WEACT_NEXT_CMS_PRIVATE_FIXTURE_ORIGIN':'http://127.0.0.1:18082','WEACT_NEXT_CMS_PRIVATE_FIXTURE_RUN':run,
                'WEACT_DEMO':'0','WEACT_WORKER_ENABLED':'0','WEACT_SEARCH_HTTP_SERVE_ALLOW':'0',
                'WEACT_NEXT_CMS_WRITE_SCOPE':'disabled','WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW':'1',
                'WEACT_NEXT_CMS_DRAFT_PILOT_RUN':run,'WEACT_NEXT_CMS_BRIDGE_ENABLED':'1'})
    rows=[k+'='+v for k,v in sorted(env.items())];e.private_env({'Env':rows})
    return rows

def _subnet(value):
    if value is None:return None
    if type(value) is not str:_fail('ownershipRejected')
    try:network=ipaddress.IPv4Network(value,strict=True)
    except ValueError:_fail('ownershipRejected')
    private=(ipaddress.IPv4Network('10.0.0.0/8'),ipaddress.IPv4Network('172.16.0.0/12'),ipaddress.IPv4Network('192.168.0.0/16'))
    if str(network)!=value or network.prefixlen!=29 or not any(network.subnet_of(allowed) for allowed in private):_fail('ownershipRejected')
    return value

def _body(handle,labels,env,network):
    return {'Image':handle._image,'Entrypoint':['php'],'Cmd':['-d','display_errors=0','-S','0.0.0.0:18082','-t','/var/www/html',ROUTER_PATH],
            'Env':env,'Labels':labels,'User':'www-data','WorkingDir':'/var/www/html','Healthcheck':{'Test':['NONE']},
            'HostConfig':{'NetworkMode':network,'Mounts':[{'Type':'volume','Source':copy.names(handle._run)['volume'],
                         'Target':'/var/www/html','ReadOnly':True,'VolumeOptions':{'NoCopy':True}}],
                         'ReadonlyRootfs':True,'CapDrop':['ALL'],'CapAdd':[],'Privileged':False,'PortBindings':{},
                         'PublishAllPorts':False,'SecurityOpt':['no-new-privileges:true'],'RestartPolicy':{'Name':'no'},
                         'Tmpfs':{'/tmp':'rw,nosuid,nodev,size=64m,mode=1777'}},
            'NetworkingConfig':{'EndpointsConfig':{network:{'Aliases':[]}}}}

def _network(request,state,allow_absent=False):
    status,raw=request('GET',_network_path(state['networkName']),statuses=(200,404))
    if status==404:
        if allow_absent:return None
        _fail('ownershipRejected')
    row=_json(raw)
    if (type(row) is not dict or row.get('Name')!=state['networkName'] or row.get('Id')!=state['networkId'] or
        type(state['networkId']) is not str or not re.fullmatch('[a-f0-9]{64}',state['networkId']) or
        row.get('Driver')!='bridge' or row.get('Scope')!='local' or row.get('Labels')!=state['labels'] or
        row.get('Internal') is not False or row.get('Attachable') is not False or row.get('EnableIPv6') is not False or
        row.get('Ingress',False) is not False or row.get('Options') not in ({},None) or type(row.get('Containers')) is not dict):_fail('ownershipRejected')
    if set(row['Containers'])-({state['id']} if state['id'] else set()):_fail('ownershipRejected')
    if state['subnet'] is not None:
        ipam=row.get('IPAM',{});configs=ipam.get('Config')
        if type(ipam) is not dict or set(ipam)-{'Driver','Options','Config'} or ipam.get('Driver')!='default' or ipam.get('Options') not in ({},None) or type(configs) is not list or len(configs)!=1 or type(configs[0]) is not dict:_fail('ownershipRejected')
        config=configs[0];gateway=str(ipaddress.IPv4Network(state['subnet']).network_address+1)
        if (set(config)-{'Subnet','Gateway','IPRange','AuxiliaryAddresses'} or config.get('Subnet')!=state['subnet'] or
            config.get('Gateway','') not in ('',gateway) or config.get('IPRange','')!='' or config.get('AuxiliaryAddresses') not in (None,{})):_fail('ownershipRejected')
    return row

def _native(request,state,allow_absent=False):
    status,raw=request('GET',_container_path(state['containerName']),statuses=(200,404))
    if status==404:
        if allow_absent:return None
        _fail('ownershipRejected')
    row=_json(raw);body=state['body'];config=row.get('Config',{});host=row.get('HostConfig',{})
    if (type(state['id']) is not str or not re.fullmatch('[a-f0-9]{64}',state['id']) or row.get('Id')!=state['id'] or state['id'] in state['copy']._source_ids|{state['copy']._id} or
        row.get('Name')!='/'+state['containerName'] or row.get('Image')!=body['Image']):_fail('ownershipRejected')
    for key in ('Image','Entrypoint','Cmd','Labels','User','WorkingDir','Healthcheck'):
        if config.get(key)!=body[key]:_fail('ownershipRejected')
    actual=e.private_env(config);expected=e.private_env(body)
    if 'HOSTNAME' not in expected and 'HOSTNAME' in actual:
        if actual.pop('HOSTNAME')!=state['id'][:12]:_fail('ownershipRejected')
    if actual!=expected or config.get('Hostname',state['id'][:12])!=state['id'][:12]:_fail('ownershipRejected')
    for key in ('NetworkMode','ReadonlyRootfs','Privileged','PublishAllPorts','Tmpfs'):
        if host.get(key)!=body['HostConfig'][key]:_fail('ownershipRejected')
    if not copy._caps(host.get('CapDrop'),['ALL']) or host.get('CapAdd') not in (None,[]) or host.get('PortBindings') not in (None,{}):_fail('ownershipRejected')
    if host.get('SecurityOpt') not in (['no-new-privileges'],['no-new-privileges:true'],['no-new-privileges=true']):_fail('ownershipRejected')
    restart=host.get('RestartPolicy',{})
    if restart.get('Name')!='no' or restart.get('MaximumRetryCount',0)!=0 or set(restart)-{'Name','MaximumRetryCount'}:_fail('ownershipRejected')
    if host.get('Mounts')!=body['HostConfig']['Mounts']:_fail('ownershipRejected')
    for key in ('Binds','VolumesFrom','Devices','DeviceRequests','Links','ExtraHosts'):
        if host.get(key) not in (None,[]):_fail('ownershipRejected')
    if host.get('AutoRemove',False) is not False or host.get('GroupAdd') not in (None,[]) or host.get('Runtime','') not in ('','runc'):_fail('ownershipRejected')
    for key in ('PidMode','UTSMode','UsernsMode'):
        if host.get(key,'')!='':_fail('ownershipRejected')
    if host.get('IpcMode','') not in ('','private'):_fail('ownershipRejected')
    mounts=row.get('Mounts');seen=set()
    if type(mounts) is not list or not 1<=len(mounts)<=2:_fail('ownershipRejected')
    for mount in mounts:
        target=mount.get('Destination')
        if target in seen:_fail('ownershipRejected')
        seen.add(target)
        if target=='/var/www/html':
            if any(mount.get(k)!=v for k,v in {'Type':'volume','Name':copy.names(state['copy']._run)['volume'],'RW':False}.items()):_fail('ownershipRejected')
        elif target=='/tmp':
            if mount.get('Type')!='tmpfs' or mount.get('RW') is not True or mount.get('Source') not in (None,'') or mount.get('Name') not in (None,''):_fail('ownershipRejected')
        else:_fail('ownershipRejected')
    if '/var/www/html' not in seen:_fail('ownershipRejected')
    native_state=row.get('State',{})
    nets=row.get('NetworkSettings',{}).get('Networks',{})
    if set(nets)!={state['networkName']}:_fail('ownershipRejected')
    endpoint=nets[state['networkName']]
    if type(endpoint) is not dict:_fail('ownershipRejected')
    if endpoint.get('NetworkID')!=state['networkId']:
        # Engine resolves a created container's network on its first start.
        # Only an unattached created endpoint can use the fixed owned name.
        if (endpoint.get('NetworkID')!='' or endpoint.get('EndpointID')!='' or
            native_state.get('Status')!='created' or native_state.get('Running') is not False):_fail('ownershipRejected')
        _network(request,state)
    if type(native_state.get('Running')) is not bool or type(native_state.get('ExitCode')) is not int:_fail('ownershipRejected')
    return row

def _install(request,handle,raw):
    stream=io.BytesIO()
    with tarfile.open(fileobj=stream,mode='w',format=tarfile.USTAR_FORMAT) as tar:
        item=tarfile.TarInfo('mu-plugins/next-cms-private-bootstrap.php');item.mode=0o644;item.size=len(raw);tar.addfile(item,io.BytesIO(raw))
    request('PUT',_archive_path(handle._id,'/target/wp-content'),stream.getvalue(),statuses=(200,))
    if _file(request,handle._id,MU_PATH)!=raw:_fail('codeUnverified')

def _cleanup(state,request):
    # Validate network foreign membership before deleting even our container.
    net=_network(request,state,allow_absent=True) if state['networkAttempted'] else None
    native=_native(request,state,allow_absent=True) if state['containerAttempted'] and state['id'] else None
    if native and net is None:_fail('ownershipRejected')
    if native:
        request('DELETE',PREFIX+'/containers/'+state['id']+'?force=true&v=false',statuses=(204,))
        if _native(request,state,allow_absent=True) is not None:_fail('cleanupFailed')
    state['started']=False
    if net:
        net=_network(request,state)
        if net['Containers']:_fail('ownershipRejected')
        request('DELETE',_network_path(state['networkId']),statuses=(204,))
        if _network(request,state,allow_absent=True) is not None:_fail('cleanupFailed')
    state['removed']=True

def cleanup_native(issued_native,trustedDockerApi,*,monotonic=time.monotonic):
    state=_state(issued_native)
    try:_cleanup(state,_request(trustedDockerApi,monotonic,60))
    except Exception:_fail('cleanupFailed')
    return {'nativeRemoved':True,'networkRemoved':True,'copyRemoved':False,'originalVolumeRemoved':False,'acceptanceCompleted':False}

def start_native(issued_copy,trustedDockerApi,*,qualified_context,now=None,monotonic=time.monotonic,network_subnet=None):
    """Root explicitly calls this with its bounded trusted API. Does not probe WP.

    Synchronous transport must actually enforce timeout/bounds and forbid retry;
    callback elapsed-time checks cannot interrupt a malicious blocking adapter.
    """
    network_subnet=_subnet(network_subnet)
    now=int(time.time()) if now is None else now
    manifest=_copy_state(issued_copy,qualified_context,now)
    if any(type(manifest.get(p)) is not bytes or not manifest[p] or len(manifest[p])>e.FILE_LIMIT for p in (MU_SOURCE,ROUTER_SOURCE)):_fail('codeUnverified')
    started_at=monotonic();request=_request(trustedDockerApi,monotonic,300);state=None
    try:
        _copy_profile(request,issued_copy)
        before=e.read_snapshot(request.get,context=qualified_context)
        if frozenset(row['Id'] for row in before.values())!=issued_copy._source_ids:_fail('sourceChanged')
        proof=e.collect_read_evidence(request.get,qualified_context)
        if not proof['observed']['qualifiedCodeMatches'] or not proof['observed']['configEnvironmentReferences'] or not proof['observed']['configMatchesObservedTemplateExceptSalts']:_fail('codeUnverified')
        image_env,image_labels=copy._validated_image(_json(request.get(PREFIX+'/images/'+issued_copy._image+'/json',e.JSON_LIMIT)),issued_copy._image)
        inherited={k:v for k,v in issued_copy._container_labels.items() if k.startswith('com.docker.compose.')}
        if image_env!=issued_copy._env or image_labels!=inherited:_fail('sourceChanged')
        _copied_code(request,issued_copy,manifest,before)
        if _file(request,issued_copy._id,ROUTER_PATH)!=manifest[ROUTER_SOURCE]:_fail('codeUnverified')
        container,network=_names(issued_copy)
        if copy._exists(request,_container_path(container)) or copy._exists(request,_network_path(network)):_fail('nameExists')
        env=_environment(before,issued_copy._run)
        labels={**issued_copy._labels,'weact.fixture.native-attempt':str(uuid.uuid4()),'com.docker.compose.project':container,
                'com.docker.compose.service':'private-native','com.docker.compose.version':issued_copy._container_labels.get('com.docker.compose.version','private-fixture')}
        body=_body(issued_copy,labels,env,network)
        state={'copy':issued_copy,'commit':qualified_context.commit,'labels':labels,'body':body,'containerName':container,'networkName':network,
               'networkId':None,'id':None,'networkAttempted':False,'containerAttempted':False,'started':False,'removed':False,'subnet':network_subnet}
        _install(request,issued_copy,manifest[MU_SOURCE]);_copied_code(request,issued_copy,manifest,before);_copy_profile(request,issued_copy)
        if before!=e.read_snapshot(request.get,context=qualified_context):_fail('sourceChanged')
        state['networkAttempted']=True
        network_body={'Name':network,'Driver':'bridge','CheckDuplicate':True,'Internal':False,'Attachable':False,'EnableIPv6':False,'Labels':labels,'Options':{}}
        if network_subnet is not None:network_body['IPAM']={'Driver':'default','Config':[{'Subnet':network_subnet}]}
        _,raw=request('POST',PREFIX+'/networks/create',network_body,statuses=(201,))
        state['networkId']=_created_network(raw);_network(request,state)
        state['containerAttempted']=True
        _,raw=request('POST',PREFIX+'/containers/create?name='+container,body,statuses=(201,))
        state['id']=copy._created_container(raw)
        native=_native(request,state);_network(request,state)
        if native['State'].get('Status')!='created' or native['State']['Running']:_fail('ownershipRejected')
        _copy_profile(request,issued_copy)
        if _file(request,issued_copy._id,MU_PATH)!=manifest[MU_SOURCE] or before!=e.read_snapshot(request.get,context=qualified_context):_fail('sourceChanged')
        if now+(monotonic()-started_at)>=int(issued_copy._labels['weact.fixture.expires-at']):_fail('ownershipRejected')
        request('POST',PREFIX+'/containers/'+state['id']+'/start',statuses=(204,))
        native=_native(request,state);_network(request,state)
        if native['State'].get('Status')!='running' or not native['State']['Running']:_fail('runtimeRefused')
        state['started']=True;handle=OwnedNativeRuntime();_natives[handle]=state;return handle
    except Exception as error:
        reason=str(error) if isinstance(error,RuntimeError) else 'runtimeRefused';cleanup='notNeeded'
        if state is not None and (state['networkAttempted'] or state['containerAttempted']):
            try:
                rescue=_request(trustedDockerApi,monotonic,60)
                # No ambiguous POST retry: rediscover only exact attempt labels.
                if state['networkAttempted'] and state['networkId'] is None:
                    status,raw=rescue('GET',_network_path(state['networkName']),statuses=(200,404))
                    if status==200:
                        row=_json(raw);state['networkId']=row.get('Id');_network(rescue,state)
                if state['containerAttempted'] and state['id'] is None:
                    status,raw=rescue('GET',_container_path(state['containerName']),statuses=(200,404))
                    if status==200:
                        row=_json(raw);state['id']=row.get('Id');_native(rescue,state)
                _cleanup(state,rescue);cleanup='completed'
            except Exception:cleanup='blocked'
        raise RuntimeError(reason,cleanup) from None
