#!/usr/bin/env python3
"""Pure, blocked Stage fixture configuration planner. Never deploys or proves acceptance.

Raw inspect environment and private drafts are process-memory only. CLI prints
safe_summary, never a Docker payload, credentials, source rows or stack Env.
"""
import copy
import json
import re
import sys
import uuid

OWNER='weact.next-cms.stage-http-fixture'
KINDS=('wordpress','nginx','next-cms')
NETWORKS=('traefik_default','mariadb_default','minio_default','opensearch_opensearch-net')
SHA=re.compile(r'sha256:[a-f0-9]{64}\Z')
COMMIT=re.compile(r'[a-f0-9]{40}\Z')
REQUIRED=('immutableCodeVerification','wpConfigDynamic','wpCronDisabled',
          'inventoryFreshnessRecheck','sourceCopyReadback','nativeStartupReadOnly','isolatedNetworkAllocation','privateLoopbackProbe',
          'ownedDraftFixtureAndCleanupApproval')
LIMIT=2*1024*1024

class PlanError(Exception):
    """Fixed safe error; never incorporates inspect or secret-bearing data."""

class StageHttpPlan:
    def __init__(self,run,commit,missing,draft=None):
        self._run=run;self._commit=commit;self._missing=tuple(missing);self._draft=copy.deepcopy(draft)
    def __repr__(self):
        return '<StageHttpPlan blocked; private draft omitted>'
    def safe_summary(self):
        return {'status':'blocked','executed':False,'acceptanceCompleted':False,
                'publishAcceptanceCompleted':False,'publishedFixtureAllowed':False,
                'sourceStackId':38,'endpointId':3,'run':self._run,'qualifiedCommit':self._commit,
                'missingEvidence':list(self._missing),'privatePlanAvailable':self._draft is not None,
                'plannedContainers':4 if self._draft else 0,'publicPorts':0,
                'originalVolumeWritable':False,'liveServicesChanged':False,
                'databaseOrStorageCreated':False,
                'allowedAcceptance':['draft-save','draft-reopen','private-preview']}
    def private_payload(self):
        """Non-executable review draft; caller must not serialize/log this return value."""
        return copy.deepcopy(self._draft)


def fail():
    raise PlanError('Stage HTTP fixture evidence rejected') from None

def mapping(v):
    if type(v) is not dict:fail()
    return v

def integer(v):
    if type(v) is not int or v<0:fail()
    return v

def digest(v,image=False):
    if type(v) is not str or not (SHA if image else COMMIT).fullmatch(v):fail()
    return v

def run_names(run):
    try:
        value=uuid.UUID(run)
        if value.version!=4 or str(value)!=run:fail()
    except (ValueError,TypeError,AttributeError):fail()
    return {k:'weact-cms-fixture-'+run+'-'+k for k in ('copy','wordpress','nginx','next-cms','network','wp-data')}

def env_value(config):
    if 'Env' not in config:return None
    values=config['Env']
    if type(values) is not list or len(values)>150:fail()
    result={};size=0
    for pair in values:
        if type(pair) is not str or '=' not in pair or '\0' in pair:fail()
        key,value=pair.split('=',1)
        if not re.fullmatch('[A-Z][A-Z0-9_]{0,100}',key) or key in result:fail()
        try:size+=len(pair.encode('utf-8'))
        except UnicodeError:fail()
        if size>65536:fail()
        result[key]=value
    return result

def mount_volume(container,kind):
    mounts=container.get('Mounts')
    if type(mounts) is not list:fail()
    if kind=='next-cms':
        if mounts:fail()
        return None
    if len(mounts)!=1:fail()
    row=mapping(mounts[0]);name=row.get('Name')
    if row.get('Type')!='volume' or row.get('Destination')!='/var/www/html' or type(row.get('RW')) is not bool or type(name) is not str or not re.fullmatch(r'weact-new_[a-zA-Z0-9_.-]{1,100}',name):fail()
    if row['RW']!=(kind=='wordpress'):fail()
    return name

def checked_evidence(e,qualified,now):
    e=mapping(e)
    if set(e)!={'observedAt','stack','containers','networks'}:fail()
    observed=integer(e['observedAt'])
    if observed>now or now-observed>300:fail()
    stack=mapping(e['stack']);git=mapping(stack.get('GitConfig'))
    if type(stack.get('Id')) is not int or stack['Id']!=38 or type(stack.get('EndpointId')) is not int or stack['EndpointId']!=3 or stack.get('Name')!='weact-new' or stack.get('Status')!=1 or digest(git.get('ConfigHash'))!=qualified:fail()
    containers=mapping(e['containers']);networks=mapping(e['networks'])
    if set(containers)!=set(KINDS) or set(networks)!=set(NETWORKS):fail()
    for name,row in networks.items():
        row=mapping(row)
        if row.get('Name')!=name or not re.fullmatch('[a-f0-9]{64}',str(row.get('Id',''))) or row.get('Scope')!='local' or row.get('Driver')!='bridge' or row.get('Internal') is not False:fail()
    images={};envs={};volumes={}
    for kind in KINDS:
        row=mapping(containers[kind]);config=mapping(row.get('Config'));state=mapping(row.get('State'));labels=mapping(config.get('Labels'))
        if row.get('Name')!='/weact-new-'+kind+'-1' or not re.fullmatch('[a-f0-9]{64}',str(row.get('Id',''))) or state.get('Running') is not True or labels.get('com.docker.compose.project')!='weact-new' or labels.get('com.docker.compose.service')!=kind:fail()
        images[kind]=digest(row.get('Image'),True);envs[kind]=env_value(config);volumes[kind]=mount_volume(row,kind)
        cmds={'wordpress':['php-fpm'],'nginx':['nginx','-g','daemon off;'],'next-cms':['node','server.js']}
        entries={'wordpress':['/usr/local/bin/weact-entrypoint.sh'],'nginx':['/docker-entrypoint.sh'],'next-cms':['docker-entrypoint.sh']}
        if config.get('Cmd')!=cmds[kind] or config.get('Entrypoint')!=entries[kind]:fail()
        attached=mapping(mapping(row.get('NetworkSettings')).get('Networks'))
        expected=set(NETWORKS) if kind=='wordpress' else {'traefik_default'}
        if set(attached)!=expected:fail()
        for name,value in attached.items():
            if mapping(value).get('NetworkID')!=networks[name]['Id']:fail()
    if volumes['wordpress']!=volumes['nginx']:fail()
    return images,envs,volumes['wordpress']

def closed_environment(envs):
    if any(envs[k] is None for k in KINDS):return False
    w,n=envs['wordpress'],envs['next-cms']
    expected={'WEACT_NEXT_CMS_WRITE_SCOPE':'disabled','WEACT_WORKER_ENABLED':'0',
              'WEACT_DATA_SCOPE':'weact-new','WORDPRESS_TABLE_PREFIX':'weactnew_',
              'WEACT_NEXT_CMS_BRIDGE_ENABLED':'1','WP_URL':'https://weact-new.devfor.link',
              'WEACT_S3_ENDPOINT':'http://minio:9000','WEACT_S3_KEY_PREFIX':'weact-new/',
              'WEACT_ALLOW_STAGE_INTERNAL_S3':'1','WEACT_ALLOW_STAGE_HTTP':'1'}
    if any(w.get(k)!=v for k,v in expected.items()) or w.get('WEACT_SEARCH_HTTP_SERVE_ALLOW','0')!='0':fail()
    if w.get('WORDPRESS_DB_HOST') not in ('mariadb:3306','mariadb') or not all(w.get(k) for k in ('WORDPRESS_DB_NAME','WORDPRESS_DB_USER','WORDPRESS_DB_PASSWORD','WEACT_S3_BUCKET','WEACT_S3_ACCESS_KEY','WEACT_S3_SECRET_KEY','WORDPRESS_CONFIG_EXTRA')):fail()
    if n.get('WEACT_CMS_WRITE_ENABLED')!='0' or n.get('WEACT_CMS_WRITE_SCOPE')!='disabled' or n.get('WEACT_CMS_SEARCH_BACKEND','wordpress')!='wordpress':fail()
    # Exact observed process env is retained only in private RAM. The runtime has
    # not demonstrated wp-config dynamic getenv or cron disable; blockers remain.
    return True

def configuration(images,envs,volume,names,run,commit,now):
    labels={'weact.fixture.owner':OWNER,'weact.fixture.run':run,'weact.fixture.source-stack':'38',
            'weact.fixture.endpoint':'3','weact.fixture.commit':commit,'weact.fixture.expires-at':str(now+1800),
            'traefik.enable':'false','sablier.enable':'false'}
    network=names['network']
    def endpoints(items):return {'EndpointsConfig':{key:{'Aliases':aliases} for key,aliases in items}}
    def host(network_mode,mounts=()):
        return {'NetworkMode':network_mode,'Mounts':list(mounts),'PortBindings':{},'PublishAllPorts':False,
                'ReadonlyRootfs':True,'Privileged':False,'CapDrop':['ALL'],'SecurityOpt':['no-new-privileges:true'],
                'Tmpfs':{'/tmp':'rw,nosuid,nodev,size=64m,mode=1777','/run':'rw,nosuid,nodev,size=8m'},'RestartPolicy':{'Name':'no'}}
    def mount(source,target,ro):return {'Type':'volume','Source':source,'Target':target,'ReadOnly':ro}
    def container(kind,image,entry,cmd,environment,host_config,net=None):
        body={'Image':image,'Entrypoint':entry,'Cmd':cmd,'Env':[k+'='+v for k,v in sorted(environment.items())],
              'Labels':dict(labels),'HostConfig':host_config,'WorkingDir':'/app' if kind=='next-cms' else '/var/www/html' if kind=='wordpress' else '/'}
        health={'copy':['NONE'],'wordpress':['CMD','php','-r','exit(fsockopen("127.0.0.1",9000)?0:1);'],
                'nginx':['CMD','wget','-q','-O','/dev/null','http://127.0.0.1/healthz'],
                'next-cms':['CMD','node','-e',"fetch('http://127.0.0.1:18082/api/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]}
        body['Healthcheck']={'Test':health[kind],'Interval':15000000000,'Timeout':5000000000,'Retries':3}
        if net is not None:body['NetworkingConfig']=net
        return {'name':names[kind],'body':body}
    # No original volume writes. This is a conditional reviewed script, not an
    # executor. Copy and baked-code readback must be separately qualified.
    copy_script='cp -a /source/. /target/; for name in weact-core relevanssi; do test -d "/opt/weact/plugins/$name"; rm -rf "/target/wp-content/plugins/$name"; cp -a "/opt/weact/plugins/$name" "/target/wp-content/plugins/$name"; done; test -d /opt/weact/themes/weact; rm -rf /target/wp-content/themes/weact; cp -a /opt/weact/themes/weact /target/wp-content/themes/weact'
    copy_host=host('none',[mount(volume,'/source',True),mount(names['wp-data'],'/target',False)]);copy_host['CapAdd']=['CHOWN','DAC_OVERRIDE','FOWNER']
    copy_c=container('copy',images['wordpress'],['/bin/sh'],['-eu','-c',copy_script],{},copy_host)
    w=dict(envs['wordpress']);w.update(WEACT_NEXT_CMS_WRITE_SCOPE='fixture',WEACT_WORKER_ENABLED='0',WEACT_SEARCH_HTTP_SERVE_ALLOW='0')
    w['WORDPRESS_CONFIG_EXTRA']+="\ndefine('DISABLE_WP_CRON', true);"
    wp_host=host(network,[mount(names['wp-data'],'/var/www/html',True)]);wp_host['CapAdd']=['SETUID','SETGID']
    wp=container('wordpress',images['wordpress'],['php-fpm'],[],w,wp_host,endpoints([(network,['weact-new-php']),('mariadb_default',[]),('minio_default',[])]))
    nginx_host=host(network,[mount(names['wp-data'],'/var/www/html',True)]);nginx_host['CapAdd']=['CHOWN','SETUID','SETGID','NET_BIND_SERVICE'];nginx_host['Tmpfs']['/var/cache/nginx']='rw,nosuid,nodev,size=32m'
    nginx=container('nginx',images['nginx'],['nginx'],['-g','daemon off;'],{},nginx_host,endpoints([(network,['weact-new-nginx-1'])]))
    n={'NODE_ENV':'production','NEXT_TELEMETRY_DISABLED':'1','HOSTNAME':'127.0.0.1','PORT':'18082',
       'WEACT_API_BASE_URL':'http://weact-new-nginx-1','WEACT_CMS_ALLOW_STAGE_HTTP':'1',
       'WEACT_CMS_PUBLIC_ORIGIN':'http://127.0.0.1:18082','WEACT_CMS_PROTOTYPE_ENABLED':'0',
       'WEACT_CMS_WRITE_ENABLED':'1','WEACT_CMS_WRITE_SCOPE':'fixture','WEACT_CMS_SEARCH_BACKEND':'wordpress'}
    next_c=container('next-cms',images['next-cms'],['node'],['server.js'],n,host(network),endpoints([(network,[])]))
    # This configuration cannot be treated as a ready Portainer request.
    return {'executionAllowed':False,'endpointId':3,'sourceStackId':38,'qualifiedCommit':commit,
            'network':{'Name':network,'Driver':'bridge','Internal':False,'Labels':dict(labels)},
            'volume':{'Name':names['wp-data'],'Labels':dict(labels)},'containers':[copy_c,wp,nginx,next_c],
            'sourceFence':{'imageIds':dict(images),'volume':volume},
            'order':['create-owned-network-and-volume','copy-exited-zero-and-verified','start-wp','start-nginx','start-next','probe-loopback-in-next-network-namespace'],
            'cleanupRequiresOwnedFixtureCensusZero':True,'cleanupOrder':['root-owned-fixture-cleanup-and-zero-census','stop-remove-next-cms','stop-remove-nginx','stop-remove-wordpress','remove-copy','remove-owned-wp-data','remove-owned-network'],'publishedFixtureAllowed':False}

def build_plan(evidence,run,qualified_commit,*,now):
    names=run_names(run);qualified=digest(qualified_commit);now=integer(now)
    images,envs,volume=checked_evidence(evidence,qualified,now)
    missing=list(REQUIRED)
    if not closed_environment(envs):missing.append('privateEnvironment');draft=None
    else:draft=configuration(images,envs,volume,names,run,qualified,now)
    return StageHttpPlan(run,qualified,missing,draft)

def build_inventory_plan(inventory,run,qualified_commit,*,observed_at,now):
    """Consume Root's env-free cp362 safe projection. Never invent absent Env/code proofs."""
    v=mapping(inventory)
    if set(v)!={'stack','containers','networks'}:fail()
    stack=mapping(v['stack'])
    if stack.get('actualHash') not in (None,stack.get('hash')):fail()
    rows=v['containers'];network_rows=v['networks']
    if type(rows) is not list or len(rows)!=3 or type(network_rows) is not list or len(network_rows)>100:fail()
    containers={};networks={}
    for row in rows:
        row=mapping(row);kind=row.get('name')
        if kind not in KINDS or kind in containers or row.get('state')!='running' or row.get('health')!='healthy':fail()
        image=mapping(row.get('image'));host=mapping(row.get('hostConfig'))
        if row.get('imageName')!='weact-new-'+kind or row.get('user')!=('node' if kind=='next-cms' else '') or image.get('id')!=row.get('imageId') or image.get('inspectStatus') not in (200,404) or host.get('Privileged') is not False or host.get('PortBindings') not in (None,{}):fail()
        attached=mapping(row.get('networks'))
        if host.get('NetworkMode') not in attached or type(host.get('ReadonlyRootfs')) is not bool or any(host.get(k) not in (None,[]) for k in ('SecurityOpt','CapAdd','CapDrop')):fail()
        required_alias={'wordpress':'weact-new-php','nginx':'weact-new-nginx-1','next-cms':'weact-new-next-cms'}[kind]
        aliases=mapping(attached.get('traefik_default')).get('aliases')
        if type(aliases) is not list or required_alias not in aliases or len(aliases)>20 or any(type(a) is not str or not re.fullmatch('[a-zA-Z0-9_.-]{1,150}',a) for a in aliases):fail()
        containers[kind]={'Id':row.get('id'),'Name':'/weact-new-'+kind+'-1','Image':row.get('imageId'),
            'State':{'Running':True},'Config':{'Labels':row.get('labels'),'Cmd':row.get('cmd'),'Entrypoint':row.get('entrypoint')},
            'Mounts':row.get('mounts'),'NetworkSettings':{'Networks':{key:{'NetworkID':mapping(value).get('id')} for key,value in attached.items()}}}
    seen=set()
    for row in network_rows:
        row=mapping(row);name=row.get('Name')
        if type(name) is not str or name in seen:fail()
        seen.add(name)
        if name in NETWORKS:networks[name]=dict(row)
    normalized={'observedAt':observed_at,'stack':{'Id':stack.get('id'),'EndpointId':stack.get('endpointId'),
        'Name':'weact-new','Status':stack.get('status'),'GitConfig':{'ConfigHash':stack.get('hash')}},
        'containers':containers,'networks':networks}
    return build_plan(normalized,run,qualified_commit,now=now)

def read_input(raw):
    if len(raw)>LIMIT:fail()
    def pairs(rows):
        result={}
        for key,value in rows:
            if key in result:fail()
            result[key]=value
        return result
    def number(value):
        if not re.fullmatch('0|[1-9][0-9]*',value):fail()
        return int(value)
    try:
        data=json.loads(raw.decode('utf-8','strict'),object_pairs_hook=pairs,parse_int=number,parse_float=lambda _v:fail(),parse_constant=lambda _v:fail())
    except PlanError:raise
    except Exception:fail()
    if type(data) is not dict or set(data) not in ({'evidence','run','qualifiedCommit','now'},{'safeInventory','observedAt','run','qualifiedCommit','now'}):fail()
    return data

def main():
    try:
        value=read_input(sys.stdin.buffer.read(LIMIT+1))
        result=build_plan(value['evidence'],value['run'],value['qualifiedCommit'],now=value['now']) if 'evidence' in value else build_inventory_plan(value['safeInventory'],value['run'],value['qualifiedCommit'],observed_at=value['observedAt'],now=value['now'])
        print(json.dumps(result.safe_summary(),sort_keys=True));return 0
    except Exception:
        print('Stage HTTP fixture plan unavailable; acceptance not executed',file=sys.stderr);return 1

if __name__=='__main__':sys.exit(main())
