"""Synthetic pure Stage planning; never contacts Docker, Portainer, DB or S3."""
import copy
import importlib.util
import json
import pathlib
import subprocess
import sys
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
PATH=ROOT/'scripts/fixtures/next-cms-stage-http-plan.py'
SPEC=importlib.util.spec_from_file_location('cms_stage_plan',PATH)
plan=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(plan)
RUN='175be2fe-f2d5-45af-90e6-e9c822b6b887'
COMMIT='a'*40
NOW=1791676800
SECRET='private-secret-do-not-emit'

def evidence():
    wp_env={
        'WORDPRESS_DB_HOST':'mariadb:3306','WORDPRESS_DB_NAME':'synthetic',
        'WORDPRESS_DB_USER':'synthetic','WORDPRESS_DB_PASSWORD':SECRET,
        'WORDPRESS_TABLE_PREFIX':'weactnew_','WEACT_DATA_SCOPE':'weact-new',
        'WORDPRESS_CONFIG_EXTRA':"define('WP_ENVIRONMENT_TYPE', 'staging');",
        'WP_URL':'https://weact-new.devfor.link','WEACT_WORKER_ENABLED':'0',
        'WEACT_NEXT_CMS_BRIDGE_ENABLED':'1','WEACT_NEXT_CMS_WRITE_SCOPE':'disabled',
        'WEACT_SEARCH_HTTP_SERVE_ALLOW':'0','WEACT_S3_ENDPOINT':'http://minio:9000',
        'WEACT_S3_BUCKET':'synthetic','WEACT_S3_ACCESS_KEY':'synthetic',
        'WEACT_S3_SECRET_KEY':SECRET,'WEACT_S3_KEY_PREFIX':'weact-new/',
        'WEACT_ALLOW_STAGE_INTERNAL_S3':'1','WEACT_ALLOW_STAGE_HTTP':'1',
    }
    envs={'wordpress':wp_env,'nginx':{},'next-cms':{'WEACT_CMS_WRITE_ENABLED':'0','WEACT_CMS_WRITE_SCOPE':'disabled','WEACT_CMS_SEARCH_BACKEND':'wordpress'}}
    cmds={'wordpress':['php-fpm'],'nginx':['nginx','-g','daemon off;'],'next-cms':['node','server.js']}
    entries={'wordpress':['/usr/local/bin/weact-entrypoint.sh'],'nginx':['/docker-entrypoint.sh'],'next-cms':['docker-entrypoint.sh']}
    containers={}
    for n,kind in enumerate(('wordpress','nginx','next-cms'),1):
        networks={'wordpress':['traefik_default','mariadb_default','minio_default','opensearch_opensearch-net'],'nginx':['traefik_default'],'next-cms':['traefik_default']}[kind]
        containers[kind]={'Id':str(n)*64,'Image':'sha256:'+str(n)*64,'Name':'/weact-new-'+kind+'-1',
            'State':{'Running':True},'Config':{'Env':[k+'='+v for k,v in envs[kind].items()],
                'Labels':{'com.docker.compose.project':'weact-new','com.docker.compose.service':kind},'Cmd':cmds[kind], 'Entrypoint':entries[kind]},
            'Mounts':[] if kind=='next-cms' else [{'Type':'volume','Name':'weact-new_wp_data','Destination':'/var/www/html','RW':kind=='wordpress'}],
            'NetworkSettings':{'Networks':{key:{'NetworkID':str(4+i)*64} for i,key in enumerate(networks)}}}
    return {'observedAt':NOW,'stack':{'Id':38,'EndpointId':3,'Name':'weact-new','Status':1,'GitConfig':{'ConfigHash':COMMIT}},
        'containers':containers,'networks':{n:{'Id':str(4+i)*64,'Name':n,'Driver':'bridge','Scope':'local','Internal':False} for i,n in enumerate(('traefik_default','mariadb_default','minio_default','opensearch_opensearch-net'))}}

def safe_inventory():
    raw=evidence();rows=[]
    for kind,c in raw['containers'].items():
        rows.append({'name':kind,'id':c['Id'],'imageId':c['Image'],'imageName':'weact-new-'+kind,
            'entrypoint':c['Config']['Entrypoint'],'cmd':c['Config']['Cmd'],'user':'node' if kind=='next-cms' else '','state':'running','health':'healthy',
            'labels':c['Config']['Labels'],'mounts':c['Mounts'],
            'networks':{key:{'id':value['NetworkID'],'aliases':[{'wordpress':'weact-new-php','nginx':'weact-new-nginx-1','next-cms':'weact-new-next-cms'}[kind]]} for key,value in c['NetworkSettings']['Networks'].items()},
            'hostConfig':{'Privileged':False,'PortBindings':{},'NetworkMode':next(iter(c['NetworkSettings']['Networks'])),'ReadonlyRootfs':False,'SecurityOpt':None,'CapAdd':None,'CapDrop':None},'image':{'id':c['Image'],'inspectStatus':404}})
    return {'stack':{'id':38,'endpointId':3,'status':1,'reference':'refs/tags/synthetic-only','hash':COMMIT,'actualHash':COMMIT},
            'containers':rows,'networks':list(raw['networks'].values())}

class StageHttpPlan(unittest.TestCase):
    def build(self,value=None,run=RUN,commit=COMMIT):
        return plan.build_plan(value or evidence(),run,commit,now=NOW)

    def test_candidate_is_pure_immutable_images_and_no_acceptance_claim(self):
        value=evidence(); before=copy.deepcopy(value); result=self.build(value)
        self.assertEqual(value,before)
        summary=result.safe_summary()
        self.assertEqual(summary['status'],'blocked');self.assertFalse(summary['publishedFixtureAllowed']);self.assertIn('immutableCodeVerification',summary['missingEvidence'])
        self.assertFalse(summary['acceptanceCompleted'])
        self.assertFalse(summary['executed'])
        self.assertNotIn(SECRET,json.dumps(summary)+repr(result))
        payload=result.private_payload()
        self.assertFalse(payload['executionAllowed']);self.assertEqual(payload['endpointId'],3);self.assertEqual(payload['sourceStackId'],38)
        self.assertEqual({c['body']['Image'] for c in payload['containers']},{'sha256:'+str(i)*64 for i in (1,2,3)})

    def test_clone_original_ro_copy_owned_volume_and_direct_php(self):
        payload=self.build().private_payload(); self.assertEqual(len(payload['containers']),4)
        clone,wp,nginx,next_c=payload['containers']; source=clone['body']['HostConfig']['Mounts'][0]
        self.assertEqual(source,{'Type':'volume','Source':'weact-new_wp_data','Target':'/source','ReadOnly':True})
        target=clone['body']['HostConfig']['Mounts'][1]
        self.assertNotEqual(target['Source'],source['Source']);self.assertFalse(target['ReadOnly'])
        self.assertEqual(wp['body']['Entrypoint'],['php-fpm'])
        self.assertTrue(wp['body']['HostConfig']['Mounts'][0]['ReadOnly'])
        for c in payload['containers']:
            self.assertEqual(c['body']['HostConfig']['PortBindings'],{})
            self.assertEqual(c['body']['HostConfig']['PublishAllPorts'],False)
            self.assertNotIn('traefik_default',c['body'].get('NetworkingConfig',{}).get('EndpointsConfig',{}))
            self.assertEqual(c['body']['Labels']['weact.fixture.run'],RUN)
        self.assertEqual(clone['body']['HostConfig']['NetworkMode'],'none')
        self.assertIn('/opt/weact/plugins',clone['body']['Cmd'][-1])
        self.assertNotIn('/usr/local/bin/weact-entrypoint.sh',wp['body']['Entrypoint'])

    def test_existing_db_storage_and_fixed_loopback_next_gate_only(self):
        p=self.build().private_payload(); wp=p['containers'][1]['body']; next_c=p['containers'][3]['body']
        env=lambda c:dict(v.split('=',1)for v in c['Env'])
        w,n=env(wp),env(next_c)
        self.assertEqual(w['WORDPRESS_DB_PASSWORD'],SECRET);self.assertEqual(w['WEACT_S3_SECRET_KEY'],SECRET)
        self.assertEqual(w['WEACT_NEXT_CMS_WRITE_SCOPE'],'fixture');self.assertEqual(w['WEACT_WORKER_ENABLED'],'0')
        self.assertEqual(w['WEACT_SEARCH_HTTP_SERVE_ALLOW'],'0');self.assertIn("define('DISABLE_WP_CRON', true);",w['WORDPRESS_CONFIG_EXTRA'])
        self.assertEqual(n['WEACT_API_BASE_URL'],'http://weact-new-nginx-1')
        self.assertEqual(n['WEACT_CMS_PUBLIC_ORIGIN'],'http://127.0.0.1:18082')
        self.assertEqual((n['HOSTNAME'],n['PORT']),('127.0.0.1','18082'))
        self.assertEqual(set(wp['NetworkingConfig']['EndpointsConfig']),{p['network']['Name'],'mariadb_default','minio_default'})

    def test_self_attested_proofs_cannot_promote_ready_and_missing_env_has_no_payload(self):
        value=evidence();value['proof']={'codeVerified':True,'wpConfigDynamic':True,'networkAllocationVerified':True}
        with self.assertRaises(plan.PlanError):self.build(value)
        value=evidence();del value['containers']['wordpress']['Config']['Env']
        result=self.build(value);self.assertEqual(result.safe_summary()['status'],'blocked')
        self.assertIn('privateEnvironment',result.safe_summary()['missingEvidence']);self.assertIsNone(result.private_payload())

    def test_wrong_scope_images_mounts_networks_live_gate_failclosed_safe(self):
        cases=[lambda v:v['stack'].update(Id=39),lambda v:v['stack'].update(EndpointId=4),
            lambda v:v['stack']['GitConfig'].update(ConfigHash='b'*40),
            lambda v:v['containers']['wordpress'].update(Name='/customer-wordpress-1'),
            lambda v:v['containers']['wordpress']['Config']['Env'].append('WEACT_NEXT_CMS_WRITE_SCOPE=fixture'),
            lambda v:v['containers']['wordpress']['Mounts'][0].update(Type='bind'),
            lambda v:v['containers']['nginx']['Mounts'][0].update(Name='foreign-volume'),
            lambda v:v['containers']['next-cms'].update(Image='latest'),
            lambda v:v['containers']['wordpress']['Config']['Labels'].update({'com.docker.compose.project':'foreign'}),
            lambda v:v['networks']['mariadb_default'].update(Scope='swarm'),
            lambda v:v['containers']['nginx']['NetworkSettings']['Networks']['traefik_default'].update(NetworkID='f'*64),
            lambda v:v['containers']['wordpress']['Config']['Env'].append('WEACT_WORKER_ENABLED=1')]
        for change in cases:
            with self.subTest(change=change):
                value=evidence();change(value)
                with self.assertRaises(plan.PlanError)as caught:self.build(value)
                self.assertNotIn(SECRET,str(caught.exception))

    def test_ids_commit_and_inventory_freshness_strict(self):
        for bad in (RUN.upper(),'../x','175be2fe-f2d5-15af-90e6-e9c822b6b887',None):
            with self.assertRaises(plan.PlanError):self.build(run=bad)
        for bad in ('a'*39,'HEAD','A'*40,None):
            with self.assertRaises(plan.PlanError):self.build(commit=bad)
        for age in (301,-1):
            value=evidence();value['observedAt']=NOW-age
            with self.assertRaises(plan.PlanError):self.build(value)

    def test_returned_payload_is_a_copy_and_no_external_calls_exist(self):
        result=self.build();a=result.private_payload();a['containers'][1]['body']['Env'].append('EVIL=1')
        self.assertNotIn('EVIL=1',result.private_payload()['containers'][1]['body']['Env'])
        source=PATH.read_text()
        for forbidden in ('import subprocess','import socket','import urllib','import requests','os.system','docker exec'):
            self.assertNotIn(forbidden,source)

    def test_safe_projection_blocks_secrets_code_and_network_unknowns(self):
        value=safe_inventory();result=plan.build_inventory_plan(value,RUN,COMMIT,observed_at=NOW,now=NOW)
        self.assertEqual(result.safe_summary()['status'],'blocked');self.assertIsNone(result.private_payload())
        self.assertIn('privateEnvironment',result.safe_summary()['missingEvidence'])
        self.assertIn('immutableCodeVerification',result.safe_summary()['missingEvidence'])
        wire={'safeInventory':value,'observedAt':NOW,'run':RUN,'qualifiedCommit':COMMIT,'now':NOW}
        output=subprocess.run([sys.executable,str(PATH)],input=json.dumps(wire),capture_output=True,text=True)
        self.assertEqual(output.returncode,0);self.assertEqual(json.loads(output.stdout)['plannedContainers'],0)

    def test_safe_projection_rejects_deployment_races_foreign_networks_and_ports(self):
        for change in (lambda v:v['stack'].update(actualHash='b'*40),lambda v:v['containers'][0].update(state='restarting'),
                       lambda v:v['containers'][0]['hostConfig'].update(Privileged=True),
                       lambda v:v['containers'][0]['hostConfig'].update(PortBindings={'80/tcp':[{'HostPort':'9999'}]}),
                       lambda v:v['containers'][0].update(user='root'),
                       lambda v:v['containers'][0]['hostConfig'].update(NetworkMode='host'),
                       lambda v:v['containers'][0]['hostConfig'].update(CapAdd=['SYS_ADMIN']),
                       lambda v:v['containers'][0]['networks']['traefik_default'].update(aliases=['foreign']),
                       lambda v:v['containers'][0]['image'].update(id='sha256:'+'f'*64),
                       lambda v:v['networks'].append(dict(v['networks'][0]))):
            value=safe_inventory();change(value)
            with self.assertRaises(plan.PlanError):plan.build_inventory_plan(value,RUN,COMMIT,observed_at=NOW,now=NOW)

    def test_memory_draft_has_process_tmpfs_caps_and_review_only_guard(self):
        p=self.build().private_payload();copy_c,wp,nginx,next_c=[c['body'] for c in p['containers']]
        self.assertFalse(p['executionAllowed']);self.assertFalse(p['publishedFixtureAllowed'])
        self.assertEqual(copy_c['HostConfig']['CapAdd'],['CHOWN','DAC_OVERRIDE','FOWNER'])
        self.assertEqual(wp['HostConfig']['CapAdd'],['SETUID','SETGID'])
        self.assertIn('/var/cache/nginx',nginx['HostConfig']['Tmpfs'])
        self.assertIn('NET_BIND_SERVICE',nginx['HostConfig']['CapAdd'])
        self.assertEqual(next_c['WorkingDir'],'/app');self.assertIn('18082',next_c['Healthcheck']['Test'][-1]);self.assertEqual(copy_c['Healthcheck']['Test'],['NONE']);self.assertEqual(wp['WorkingDir'],'/var/www/html')
        for c in p['containers']:
            self.assertFalse(c['body']['HostConfig']['Privileged']);self.assertTrue(c['body']['HostConfig']['ReadonlyRootfs'])
        self.assertEqual(set(p['sourceFence']['imageIds']),set(('wordpress','nginx','next-cms')))

    def test_strict_json_utf8_duplicate_integer_and_body_caps(self):
        for raw in (b'{"evidence":{},"\\u0065vidence":{}}',b'{"now":1e0}',b'{"now":1.0}',b'{"now":-0}',b'{"now":NaN}',b'\xff',b' '*(plan.LIMIT+1)):
            with self.subTest(raw_length=len(raw)):
                with self.assertRaises(plan.PlanError):plan.read_input(raw)
        for value in (True,1.5,-1):
            with self.assertRaises(plan.PlanError):plan.build_plan(evidence(),RUN,COMMIT,now=value)

    def test_environment_provenance_and_bounded_mount_ids_fail_closed(self):
        cases=[lambda v:v['containers']['wordpress']['Config']['Env'].append('BAD KEY='+SECRET),
               lambda v:v['containers']['wordpress']['Config']['Env'].append('NUL='+SECRET+'\0'),
               lambda v:v['containers']['wordpress']['Config']['Env'].append('GIANT='+SECRET*4000),
               lambda v:v['containers']['wordpress']['Config']['Env'].append('WEACT_S3_ENDPOINT=http://localhost:9000'),
               lambda v:v['containers']['wordpress']['Mounts'].append({'Type':'bind','Destination':'/workspace'}),
               lambda v:v['containers']['wordpress']['Mounts'][0].update(Name='../customer'),
               lambda v:v['containers']['next-cms']['Mounts'].append({'Type':'volume','Name':'foreign'}),
               lambda v:v['stack'].update(Id=True)]
        for change in cases:
            value=evidence();change(value)
            with self.assertRaises(plan.PlanError)as caught:self.build(value)
            self.assertNotIn(SECRET,str(caught.exception))

    def test_cli_only_safe_summary_and_rejects_duplicate_raw_keys(self):
        wire={'evidence':evidence(),'run':RUN,'qualifiedCommit':COMMIT,'now':NOW}
        output=subprocess.run([sys.executable,str(PATH)],input=json.dumps(wire),capture_output=True,text=True)
        self.assertEqual(output.returncode,0);self.assertNotIn(SECRET,output.stdout+output.stderr)
        self.assertFalse(json.loads(output.stdout)['acceptanceCompleted']);self.assertNotIn('containers',output.stdout)
        for raw in ('{"evidence":{},"evidence":{}}','{"secret":"'+SECRET+'"}','not-json '+SECRET):
            output=subprocess.run([sys.executable,str(PATH)],input=raw,capture_output=True,text=True)
            self.assertNotEqual(output.returncode,0);self.assertNotIn(SECRET,output.stdout+output.stderr)

if __name__=='__main__':unittest.main()
