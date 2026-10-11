"""DI-only owned Next runtime; no default API, CLI, credential loader or HTTP probe."""
import copy
import importlib.util
import ipaddress
from pathlib import Path
import re
import time
import uuid
import weakref

_spec=importlib.util.spec_from_file_location('private_next_native',Path(__file__).with_name('next-cms-private-native-runtime.py'))
native=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(native)
e=native.e
PREFIX=native.PREFIX
# Exact Dockerfile health profile of the qualified immutable public Next image.
IMAGE_HEALTHCHECK={'Test':['CMD-SHELL', 'node -e \"fetch(\'http://127.0.0.1:3000/api/health/ready\').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\"'],
                   'Interval':15000000000,'Timeout':5000000000,'StartPeriod':15000000000,'Retries':3}
_nexts=weakref.WeakKeyDictionary()

class NextRuntimeError(Exception):
    def __init__(self,reason='runtimeRefused',cleanup='notNeeded'):
        super().__init__(reason if reason in ('runtimeRefused','ownershipRejected','sourceChanged','imageUnverified','nameExists','operationTimeout','apiFailed','cleanupFailed','codeUnverified') else 'runtimeRefused')
        self.cleanup=cleanup if cleanup in ('notNeeded','completed','blocked') else 'blocked'

def _fail(reason='runtimeRefused'):raise NextRuntimeError(reason) from None

def _demand(ok,reason='ownershipRejected'):
    if not ok:_fail(reason)

class OwnedNextRuntime:
    __slots__=('__weakref__',)
    def __repr__(self):return '<OwnedNextRuntime private RAM omitted>'
    def safe_summary(self):
        state=_state(self)
        return {'run':state['native']['copy']._run,'qualifiedCommit':state['native']['commit'],
                'nextStarted':state['started'],'compiledNextCommitVerified':False,'acceptanceCompleted':False,
                'configuredSourcePinned':True,'publicPorts':0,'originalVolumeWritable':False}

def _state(handle):
    _demand(type(handle) is OwnedNextRuntime and handle in _nexts)
    return _nexts[handle]

def _image(row,identifier):
    _demand(type(row) is dict and row.get('Id')==identifier and re.fullmatch('sha256:[a-f0-9]{64}',identifier) is not None,'imageUnverified')
    config=row.get('Config');_demand(type(config) is dict,'imageUnverified')
    for key,value in {'Entrypoint':['docker-entrypoint.sh'],'Cmd':['node','server.js'],'User':'node','WorkingDir':'/app'}.items():_demand(config.get(key)==value,'imageUnverified')
    _demand(config.get('Volumes') in (None,{}),'imageUnverified')
    env=e.private_env(config)
    _demand(set(env)<= {'PATH','NODE_VERSION','YARN_VERSION','NODE_ENV','NEXT_TELEMETRY_DISABLED','HOSTNAME','PORT'} and sum(len(k.encode())+len(v.encode()) for k,v in env.items())<=8192,'imageUnverified')
    for key,value in env.items():
        _demand(not re.search('[\x00-\x1f\x7f-\x9f]',value) and len(value.encode('utf-8'))<=2048,'imageUnverified')
        if key in ('NODE_ENV','NEXT_TELEMETRY_DISABLED','HOSTNAME','PORT'):_demand(value=={'NODE_ENV':'production','NEXT_TELEMETRY_DISABLED':'1','HOSTNAME':'0.0.0.0','PORT':'3000'}[key],'imageUnverified')
        if key in ('NODE_VERSION','YARN_VERSION'):_demand(re.fullmatch(r'[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}',value) is not None,'imageUnverified')
    labels=config.get('Labels');labels={} if labels is None else labels
    _demand(type(labels) is dict and set(labels)<={'com.docker.compose.project','com.docker.compose.service','com.docker.compose.version'} and all(type(v) is str and len(v.encode('utf-8'))<=256 and not re.search('[\x00-\x1f\x7f-\x9f]',v)for v in labels.values()),'imageUnverified')
    health=config.get('Healthcheck');_demand(type(health) is dict and set(health)==set(IMAGE_HEALTHCHECK) and all(type(health[k]) is int for k in ('Interval','Timeout','StartPeriod','Retries')) and health==IMAGE_HEALTHCHECK,'imageUnverified')
    return env,labels,copy.deepcopy(health)

def _environment(defaults,run,native_name):
    env={**defaults,'NODE_ENV':'production','HOSTNAME':'0.0.0.0','PORT':'3000','NEXT_TELEMETRY_DISABLED':'1',
         'WEACT_CMS_PRIVATE_FIXTURE':'1','WEACT_CMS_PRIVATE_FIXTURE_RUN':run,
         'WEACT_API_BASE_URL':'http://'+native_name+':18082','WEACT_CMS_PUBLIC_ORIGIN':'https://weact-new.devfor.link',
         'WEACT_CMS_WRITE_ENABLED':'0','WEACT_CMS_WRITE_SCOPE':'disabled','WEACT_CMS_DRAFT_PILOT_ALLOW':'1',
         'WEACT_CMS_DRAFT_PILOT_RUN':run,'WEACT_CMS_PROTOTYPE_ENABLED':'1','WEACT_CMS_SEARCH_BACKEND':'wordpress'}
    return [k+'='+v for k,v in sorted(env.items())]

def _body(image,labels,env,network):
    return {'Image':image,'Entrypoint':['node'],'Cmd':['server.js'],'User':'node','WorkingDir':'/app','Env':env,'Labels':labels,'Healthcheck':{'Test':['NONE']},
            'HostConfig':{'NetworkMode':network,'Mounts':[],'ReadonlyRootfs':True,'CapDrop':['ALL'],'CapAdd':[],'Privileged':False,
                          'PortBindings':{},'PublishAllPorts':False,'SecurityOpt':['no-new-privileges:true'],'RestartPolicy':{'Name':'no'},
                          'Tmpfs':{'/tmp':'rw,nosuid,nodev,size=64m,mode=1777','/app/.next/cache':'rw,nosuid,nodev,size=64m,mode=0700,uid=1000,gid=1000'}},
            'NetworkingConfig':{'EndpointsConfig':{network:{'Aliases':[]}}}}

def _native(request,state):
    row=native._native(request,state['native'])
    _demand(row['State'].get('Status')=='running' and row['State']['Running'] is True and state['native']['started'] is True and not state['native']['removed'])
    return row

def _network(request,state):
    ns=state['native'];row=native._json(request.get(native._network_path(ns['networkName']),e.JSON_LIMIT))
    _demand(type(row) is dict and row.get('Name')==ns['networkName'] and row.get('Id')==ns['networkId'] and re.fullmatch('[a-f0-9]{64}',str(ns['networkId'])) is not None)
    _demand(row.get('Driver')=='bridge' and row.get('Scope')=='local' and row.get('Labels')==ns['labels'] and row.get('Internal') is False and row.get('Attachable') is False and row.get('EnableIPv6') is False and row.get('Ingress',False) is False and row.get('Options') in (None,{}))
    members=row.get('Containers');_demand(type(members) is dict)
    allowed={ns['id']:ns['containerName']}
    if state['id'] is not None:allowed[state['id']]=state['containerName']
    _demand(set(members)<=set(allowed) and ns['id'] in members)
    for identifier,member in members.items():_demand(type(member) is dict and member.get('Name')==allowed[identifier])
    if ns['subnet'] is not None:
        ipam=row.get('IPAM');_demand(type(ipam) is dict and not(set(ipam)-{'Driver','Options','Config'}) and ipam.get('Driver')=='default' and ipam.get('Options') in (None,{}))
        configs=ipam.get('Config');_demand(type(configs) is list and len(configs)==1 and type(configs[0]) is dict)
        config=configs[0];gateway=str(ipaddress.IPv4Network(ns['subnet']).network_address+1)
        _demand(not(set(config)-{'Subnet','Gateway','IPRange','AuxiliaryAddresses'}) and config.get('Subnet')==ns['subnet'] and config.get('Gateway','')in ('',gateway) and config.get('IPRange','')=='' and config.get('AuxiliaryAddresses')in (None,{}))
    return row

def _next(request,state,allow_absent=False):
    status,raw=request('GET',native._container_path(state['containerName']),statuses=(200,404))
    if status==404:
        if allow_absent:return None
        _fail('ownershipRejected')
    row=native._json(raw);body=state['body'];config=row.get('Config',{});host=row.get('HostConfig',{})
    identifier=state['id'];ns=state['native']
    _demand(type(identifier) is str and re.fullmatch('[a-f0-9]{64}',identifier) is not None and identifier not in ns['copy']._source_ids|{ns['id'],ns['copy']._id} and row.get('Id')==identifier and row.get('Name')=='/'+state['containerName'] and row.get('Image')==body['Image'])
    for key in ('Image','Entrypoint','Cmd','User','WorkingDir','Labels'):_demand(config.get(key)==body[key])
    health=config.get('Healthcheck');_demand(type(health) is dict and set(health)==set(state['healthcheck']) and all(type(health[k]) is int for k in ('Interval','Timeout','StartPeriod','Retries')) and health==state['healthcheck'])
    _demand(e.private_env(config)==e.private_env(body) and config.get('Hostname',identifier[:12])==identifier[:12] and config.get('Volumes')in (None,{}))
    for key in ('NetworkMode','ReadonlyRootfs','Privileged','PublishAllPorts','Tmpfs'):_demand(host.get(key)==body['HostConfig'][key])
    _demand(native.copy._caps(host.get('CapDrop'),['ALL']) and host.get('CapAdd')in (None,[]) and host.get('PortBindings')in (None,{}) and host.get('Mounts') in (None,[]))
    _demand(host.get('SecurityOpt')in (['no-new-privileges'],['no-new-privileges:true'],['no-new-privileges=true']))
    restart=host.get('RestartPolicy',{});_demand(restart.get('Name')=='no' and restart.get('MaximumRetryCount',0)==0 and not(set(restart)-{'Name','MaximumRetryCount'}))
    for key in ('Binds','VolumesFrom','Devices','DeviceRequests','Links','ExtraHosts','GroupAdd'):_demand(host.get(key)in (None,[]))
    _demand(host.get('AutoRemove',False) is False and host.get('Runtime','')in ('','runc'))
    for key in ('PidMode','UTSMode','UsernsMode'):_demand(host.get(key,'')=='')
    _demand(host.get('IpcMode','')in ('','private'))
    mounts=row.get('Mounts');_demand(type(mounts) is list and len(mounts)<=2);seen=set()
    for mount in mounts:
        _demand(type(mount) is dict);target=mount.get('Destination')
        _demand(target in body['HostConfig']['Tmpfs'] and target not in seen and mount.get('Type')=='tmpfs' and mount.get('RW') is True and mount.get('Source')in (None,'') and mount.get('Name')in (None,''));seen.add(target)
    running=row.get('State',{});_demand(type(running.get('Running')) is bool and type(running.get('ExitCode')) is int)
    nets=row.get('NetworkSettings',{}).get('Networks',{});_demand(type(nets) is dict and set(nets)=={ns['networkName']} and type(nets[ns['networkName']]) is dict)
    network=nets[ns['networkName']];members=_network(request,state)['Containers']
    if network.get('NetworkID')==ns['networkId']:_demand(identifier in members)
    else:
        # Docker does not allocate a bridge endpoint for a merely created container.
        # The fixed owned NetworkMode and fresh network profile were checked above.
        _demand(network.get('NetworkID')=='' and network.get('EndpointID')=='' and running.get('Status')=='created' and running['Running'] is False and running['ExitCode']==0 and identifier not in members)
    aliases=nets[ns['networkName']].get('Aliases');_demand(aliases is None or (type(aliases) is list and len(aliases)<=2 and len(aliases)==len(set(aliases)) and set(aliases)<={state['containerName'],identifier[:12]}))
    return row

def _cleanup(state,request):
    _network(request,state);native._native(request,state['native'])
    row=_next(request,state,allow_absent=True) if state['attempted'] and state['id'] else None
    if row:
        request('DELETE',PREFIX+'/containers/'+state['id']+'?force=true&v=false',statuses=(204,))
        _demand(_next(request,state,allow_absent=True) is None,'cleanupFailed')
    _demand(state['id'] not in _network(request,state)['Containers'],'cleanupFailed');state['started']=False;state['removed']=True

def cleanup_next(issued_next,trustedApi,*,monotonic=time.monotonic):
    state=_state(issued_next)
    try:_cleanup(state,native._request(trustedApi,monotonic,60))
    except Exception:_fail('cleanupFailed')
    return {'nextRemoved':True,'nativeRemoved':False,'networkRemoved':False,'copyRemoved':False,'acceptanceCompleted':False}

def start_next(issuedNative,trustedApi,*,qualified_context,now=None,monotonic=time.monotonic):
    """Root issues COPY/native through this module's native instance only.
    Bounded transport must enforce its <=30s timeout: no hard callback preemption.
    """
    now=int(time.time()) if now is None else now
    try:
        ns=native._state(issuedNative);native._copy_state(ns['copy'],qualified_context,now)
        _demand(ns['started'] is True and ns['removed'] is False and ns['commit']==qualified_context.commit)
    except Exception:_fail('ownershipRejected')
    started_at=monotonic();request=native._request(trustedApi,monotonic,300);state=None
    try:
        state={'native':ns,'id':None,'body':None,'containerName':'weact-cms-fixture-'+ns['copy']._run+'-next','attempted':False,'started':False,'removed':False}
        _native(request,state);_network(request,state);native._copy_profile(request,ns['copy'])
        before=e.read_snapshot(request.get,context=qualified_context)
        _demand(frozenset(row['Id']for row in before.values())==ns['copy']._source_ids,'sourceChanged')
        native._copied_code(request,ns['copy'],qualified_context.manifest,before)
        _demand(native._file(request,ns['copy']._id,native.MU_PATH)==qualified_context.manifest[native.MU_SOURCE],'codeUnverified')
        image=before['next-cms']['Image'];defaults,image_labels,image_health=_image(native._json(request.get(PREFIX+'/images/'+image+'/json',e.JSON_LIMIT)),image)
        _demand(not native.copy._exists(request,native._container_path(state['containerName'])),'nameExists')
        labels={**image_labels,**ns['labels'],'weact.fixture.next-attempt':str(uuid.uuid4()),'com.docker.compose.project':state['containerName'],'com.docker.compose.service':'private-next'}
        state['healthcheck']={**image_health,'Test':['NONE']}
        state['body']=_body(image,labels,_environment(defaults,ns['copy']._run,ns['containerName']),ns['networkName'])
        def fresh():
            native._copy_state(ns['copy'],qualified_context,int(now+monotonic()-started_at));native._copy_profile(request,ns['copy']);_native(request,state);_network(request,state)
            native._copied_code(request,ns['copy'],qualified_context.manifest,before)
            _demand(native._file(request,ns['copy']._id,native.MU_PATH)==qualified_context.manifest[native.MU_SOURCE],'codeUnverified')
            _demand(before==e.read_snapshot(request.get,context=qualified_context),'sourceChanged')
            _demand((defaults,image_labels,image_health)==_image(native._json(request.get(PREFIX+'/images/'+image+'/json',e.JSON_LIMIT)),image),'sourceChanged')
        fresh();state['attempted']=True
        _,raw=request('POST',PREFIX+'/containers/create?name='+state['containerName'],state['body'],statuses=(201,))
        state['id']=native.copy._created_container(raw)
        row=_next(request,state);_demand(row['State'].get('Status')=='created' and row['State']['Running'] is False)
        fresh();request('POST',PREFIX+'/containers/'+state['id']+'/start',statuses=(204,))
        row=_next(request,state);_network(request,state);_native(request,state)
        _demand(row['State'].get('Status')=='running' and row['State']['Running'] is True)
        fresh();state['started']=True;handle=OwnedNextRuntime();_nexts[handle]=state;return handle
    except Exception as error:
        reason=str(error) if isinstance(error,(NextRuntimeError,native.RuntimeError,native.copy.CopyError)) else 'runtimeRefused';cleanup='notNeeded'
        if state is not None and state['attempted']:
            try:
                rescue=native._request(trustedApi,monotonic,60)
                if state['id'] is None:
                    status,raw=rescue('GET',native._container_path(state['containerName']),statuses=(200,404))
                    if status==200:state['id']=native._json(raw).get('Id');_next(rescue,state)
                _cleanup(state,rescue);cleanup='completed'
            except Exception:cleanup='blocked'
        raise NextRuntimeError(reason,cleanup) from None
