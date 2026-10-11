"""Injected Docker models only: no Stage, DB, S3, HTTP or daemon execution."""
import copy as deepcopy
import importlib.util
import io
import json
import pathlib
import tarfile
import unittest
from unittest import mock
from tests import test_next_cms_stage_owned_copy as base
from tests import test_next_cms_stage_read_evidence as fixtures

ROOT=pathlib.Path(__file__).resolve().parents[1]
CONFIG_EXTRA="define('WP_HOME', 'https://weact-new.devfor.link');\ndefine('WP_SITEURL', 'https://weact-new.devfor.link');\ndefine('WP_ENVIRONMENT_TYPE', 'staging');\n"
COMPOSE_EXTRA="""if (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && strpos($_SERVER['HTTP_X_FORWARDED_PROTO'], 'https') !== false) {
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
spec=importlib.util.spec_from_file_location('private_native_runtime',ROOT/'scripts/fixtures/next-cms-private-native-runtime.py')
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)

class Api(base.Api):
 def __init__(self,manifest):
  super().__init__(manifest);self.native=None;self.network=None;self.mu=None;self.runtime_calls=[];self.runtime_hook=None
 def request(self,method,path,body=None,*,limit,timeout):
  self.assert_bounds(limit,timeout);self.runtime_calls.append((method,path,deepcopy.deepcopy(body)))
  if self.runtime_hook:
   result=self.runtime_hook(method,path,body)
   if result is not None:return result
  native_name='weact-cms-fixture-'+base.RUN+'-native';network_name=native_name+'-net'
  if '/networks/' in path:
   if method=='GET':return (200,json.dumps(self.network).encode()) if self.network else (404,b'')
   if method=='POST':
    self.network={**deepcopy.deepcopy(body),'Id':'b'*64,'Containers':{},'Scope':'local','Options':{},'IPAM':deepcopy.deepcopy(body.get('IPAM',{'Driver':'default','Options':None,'Config':[]}))}
    return 201,json.dumps({'Id':'b'*64,'Warning':''}).encode()
   if method=='DELETE':self.network=None;return 204,b''
  if method=='PUT' and '/archive?' in path:
   with tarfile.open(fileobj=io.BytesIO(body),mode='r:') as tar:
    members=tar.getmembers();assert len(members)==1;self.mu=(members[0].name,members[0].mode,tar.extractfile(members[0]).read())
   return 200,b''
  if method=='GET' and '/archive?' in path:
   remote=r.copy.archive_remote(path)
   if remote=='/target/wp-content/mu-plugins/next-cms-private-bootstrap.php':
    out=io.BytesIO()
    with tarfile.open(fileobj=out,mode='w') as tar:
     item=tarfile.TarInfo('next-cms-private-bootstrap.php');item.mode=self.mu[1];item.size=len(self.mu[2]);tar.addfile(item,io.BytesIO(self.mu[2]))
    return 200,out.getvalue()
   if remote=='/workspace/scripts/fixtures/next-cms-private-http-router.php':return 200,fixtures.archive({'next-cms-private-http-router.php':self.manifest['scripts/fixtures/next-cms-private-http-router.php']})
  if (native_name in path and '/containers/' in path) or '/containers/'+'8'*64 in path:
   if method=='GET':return (200,json.dumps(self.native).encode()) if self.native else (404,b'')
   if method=='POST' and '/create?' in path:
    config={key:deepcopy.deepcopy(body[key]) for key in ('Image','Entrypoint','Cmd','Env','Labels','User','WorkingDir','Healthcheck')}
    self.native={'Id':'8'*64,'Name':'/'+native_name,'Image':body['Image'],'Config':config,'HostConfig':deepcopy.deepcopy(body['HostConfig']),
     'Mounts':[{'Type':'volume','Name':r.copy.names(base.RUN)['volume'],'Destination':'/var/www/html','RW':False}],
     'NetworkSettings':{'Networks':{network_name:{'NetworkID':'b'*64}}},'State':{'Status':'created','Running':False,'ExitCode':0}}
    self.network['Containers']={'8'*64:{'Name':native_name}};return 201,b'{"Id":"'+b'8'*64+b'","Warnings":[]}'
   if method=='POST' and path.endswith('/start'):self.native['State']={'Status':'running','Running':True,'ExitCode':0};return 204,b''
   if method=='DELETE':self.native=None;self.network['Containers']={};return 204,b''
  return super().request(method,path,body,limit=limit,timeout=timeout)

class NativeRuntime(unittest.TestCase):
 def setUp(self):
  repo,_,_,git=fixtures.QualifiedContexts.make_context(self)
  for name,value in [('next-cms-private-bootstrap.php',b'<?php /* qualified MU */'),('next-cms-private-http-router.php',b'<?php /* qualified router */')]:
   (repo/'scripts/fixtures'/name).write_bytes(value)
  git('add','.');tree=git('write-tree').decode().strip();commit=git('-c','user.name=Synthetic','-c','user.email=s@example.invalid','commit-tree',tree,body=b'private native model\n').decode().strip()
  self.context_repo=repo;self.context=r.copy.e.qualified_git_context(repo,commit);self.api=Api(self.context.manifest);self.clock=base.Clock()
  row=json.loads(self.api.read.responses['/api/stacks/38']);row['GitConfig']['ConfigHash']=commit;row['CurrentDeploymentInfo']['ConfigHash']=commit;self.api.read.responses['/api/stacks/38']=json.dumps(row).encode()
  source=json.loads(self.api.read.responses[r.copy.e.inspect_path('wordpress')]);source['Config']['Env']=[x for x in source['Config']['Env'] if not x.startswith('WORDPRESS_CONFIG_EXTRA=')];source['Config']['Env'] += ['WORDPRESS_CONFIG_EXTRA='+CONFIG_EXTRA,'WP_URL=https://weact-new.devfor.link','WORDPRESS_DB_HOST=mariadb:3306','WORDPRESS_DB_NAME=weactnew','WORDPRESS_DB_USER=synthetic','WEACT_NEXT_CMS_BRIDGE_ENABLED=1','WEACT_DEMO=0'];self.api.read.responses[r.copy.e.inspect_path('wordpress')]=json.dumps(source).encode()
  self.handle=r.copy.prepare_copy(base.RUN,self.api,repo,now=base.NOW,monotonic=self.clock.monotonic,sleep=self.clock.sleep,qualified_context=self.context)
  self.api.runtime_calls=[]
 def start(self,**kwargs):return r.start_native(self.handle,self.api,qualified_context=self.context,now=base.NOW,monotonic=self.clock.monotonic,**kwargs)
 def test_actual_copy_to_native_profile_and_safe_claims(self):
  native=self.start();safe=native.safe_summary();self.assertTrue(safe['nativeStarted']);self.assertFalse(safe['nativeStartupReadOnly']);self.assertFalse(safe['acceptanceCompleted']);self.assertNotIn(fixtures.SECRET,json.dumps(safe)+repr(native))
  body=next(x[2] for x in self.api.runtime_calls if x[0]=='POST' and '/containers/create?' in x[1]);self.assertEqual(body['Entrypoint'],['php']);self.assertEqual(body['User'],'www-data');self.assertEqual(body['HostConfig']['Mounts'][0]['ReadOnly'],True);self.assertEqual(body['HostConfig']['CapDrop'],['ALL']);self.assertEqual(body['Labels']['com.docker.compose.service'],'private-native');self.assertEqual(self.api.mu,('mu-plugins/next-cms-private-bootstrap.php',0o644,b'<?php /* qualified MU */'))
  env=r.copy.e.private_env(body);self.assertEqual(env['WORDPRESS_DB_PASSWORD'],fixtures.SECRET);self.assertEqual(env['WORDPRESS_DB_HOST'],'stage.devfor.link:3306');self.assertEqual(env['WEACT_NEXT_CMS_WRITE_SCOPE'],'disabled');self.assertEqual(env['WEACT_NEXT_CMS_DRAFT_PILOT_RUN'],base.RUN)
  cleanup=r.cleanup_native(native,self.api,monotonic=self.clock.monotonic);self.assertTrue(cleanup['nativeRemoved']);self.assertIsNone(self.api.native);self.assertIsNone(self.api.network);self.assertIsNotNone(self.api.container);self.assertIsNotNone(self.api.volume)
 def test_config_extra_exact_reviewed_defines_preserve_bytes(self):
  source=r.copy.e.read_snapshot(self.api.read,context=self.context)
  self.assertEqual(r.copy.e.private_env({'Env':r._environment(source,base.RUN)})['WORDPRESS_CONFIG_EXTRA'],CONFIG_EXTRA)
  variants=[CONFIG_EXTRA+"file_put_contents('/tmp/side-effect','x');",CONFIG_EXTRA+"define('WP_HOME', 'https://weact-new.devfor.link');",CONFIG_EXTRA.replace('https://weact-new.devfor.link','https://foreign.invalid'),CONFIG_EXTRA.replace("'staging'","'production'"),"<?php "+CONFIG_EXTRA,CONFIG_EXTRA.replace("'WP_HOME'","'OTHER_DEFINE'")]
  for extra in variants:
   with self.subTest(case=variants.index(extra)):
    changed=deepcopy.deepcopy(source);env=r.copy.e.private_env(changed['wordpress']['Config']);env['WORDPRESS_CONFIG_EXTRA']=extra;changed['wordpress']['Config']['Env']=[k+'='+v for k,v in env.items()]
    with self.assertRaises(r.RuntimeError):r._environment(changed,base.RUN)
 def test_owned_native_enables_only_fixed_private_diagnostics(self):
  source=r.copy.e.read_snapshot(self.api.read,context=self.context)
  env=r.copy.e.private_env({'Env':r._environment(source,base.RUN)})
  self.assertEqual(env.get('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS'),'1')
  self.assertNotIn('WEACT_NEXT_CMS_PRIVATE_DIAGNOSTICS',r.copy.e.private_env(source['wordpress']['Config']))
 def test_unreviewed_write_pilot_environment_refused_before_put(self):
  path=r.copy.e.inspect_path('wordpress');original=self.api.read.responses[path]
  for key in ('WEACT_NEXT_CMS_WRITE_PILOT_ALLOW','WEACT_NEXT_CMS_WRITE_PILOT_RUN','WEACT_NEXT_CMS_WRITE_PILOT_UNKNOWN'):
   with self.subTest(key=key):
    changed=json.loads(original);changed['Config']['Env'].append(key+'=0');self.api.read.responses[path]=json.dumps(changed).encode();self.api.runtime_calls=[]
    with self.assertRaises(r.RuntimeError):self.start()
    self.assertTrue(all(m=='GET' for m,p,b in self.api.runtime_calls));self.assertIsNone(self.api.mu)
  self.api.read.responses[path]=original
 def test_compose_config_requires_exact_reviewed_template_and_url(self):
  compose=(ROOT/'compose.deploy.yaml').read_text();anchor=compose.split('x-wordpress-config-extra: &wordpress-config-extra |\n',1)[1].split('\nx-weact-env:',1)[0]
  self.assertEqual(''.join(line[2:]+'\n' for line in anchor.rstrip('\n').splitlines()).replace('$$','$'),COMPOSE_EXTRA)
  source=r.copy.e.read_snapshot(self.api.read,context=self.context);env=r.copy.e.private_env(source['wordpress']['Config']);env['WORDPRESS_CONFIG_EXTRA']=COMPOSE_EXTRA;env['WP_URL']='https://weact-new.devfor.link'
  source['wordpress']['Config']['Env']=[k+'='+v for k,v in env.items()]
  self.assertEqual(r.copy.e.private_env({'Env':r._environment(source,base.RUN)})['WORDPRESS_CONFIG_EXTRA'],COMPOSE_EXTRA)
  for change in ({'WP_URL':'https://foreign.invalid'},{'WORDPRESS_CONFIG_EXTRA_FILE':'/tmp/override'},{'WORDPRESS_CONFIG_EXTRA':COMPOSE_EXTRA+"echo 'x';"}):
   changed=deepcopy.deepcopy(source);changed['wordpress']['Config']['Env']=[k+'='+v for k,v in {**env,**change}.items()]
   with self.assertRaises(r.RuntimeError):r._environment(changed,base.RUN)
 def test_optional_root_private_subnet_is_pinned(self):
  native=self.start(network_subnet='10.254.240.0/29')
  body=next(b for m,p,b in self.api.runtime_calls if m=='POST' and p.endswith('/networks/create'))
  self.assertEqual(body['IPAM'],{'Driver':'default','Config':[{'Subnet':'10.254.240.0/29'}]})
  self.api.network['IPAM']['Config'][0]['Gateway']='10.254.240.1'
  r.cleanup_native(native,self.api,monotonic=self.clock.monotonic)
 def test_invalid_private_subnet_refuses_before_api(self):
  for subnet in ('172.30.240.1/29','172.30.240.0/24','8.8.8.0/29','127.0.0.0/29','169.254.1.0/29','fc00::/29',{'verified':True}):
   with self.subTest(subnet=subnet):
    before=len(self.api.runtime_calls)
    with self.assertRaises(r.RuntimeError):self.start(network_subnet=subnet)
    self.assertEqual(len(self.api.runtime_calls),before)
 def test_subnet_inspect_drift_blocks_start_and_foreign_cleanup(self):
  def hook(method,path,body):
   if method=='GET' and '/networks/' in path and self.api.network:
    self.api.network['IPAM']['Config'][0]['Subnet']='10.254.241.0/29'
  self.api.runtime_hook=hook
  with self.assertRaises(r.RuntimeError) as caught:self.start(network_subnet='10.254.240.0/29')
  self.assertEqual(caught.exception.cleanup,'blocked');self.assertIsNone(self.api.native)
  self.assertFalse(any(m=='DELETE' or (m=='POST' and p.endswith('/start')) for m,p,b in self.api.runtime_calls))
 def test_late_source_drift_rechecks_before_first_start(self):
  def hook(method,path,body):
   if method=='POST' and '/containers/create?' in path:
    source_path=r.copy.e.inspect_path('wordpress');row=json.loads(self.api.read.responses[source_path]);row['Config']['Env'].append('WEACT_NEXT_CMS_DRAFT_PILOT_ALLOW=1');self.api.read.responses[source_path]=json.dumps(row).encode()
  self.api.runtime_hook=hook
  with self.assertRaises(r.RuntimeError) as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'completed');self.assertIsNone(self.api.native);self.assertIsNone(self.api.network)
  self.assertFalse(any(m=='POST' and p.endswith('/start') for m,p,b in self.api.runtime_calls))
 def test_forged_handles_and_context_rejected_before_api(self):
  forged=r.copy.OwnedCopy(self.handle._run,self.handle._labels,self.handle._image,self.handle._env,self.handle._body,self.handle._source_ids);forged._complete=True
  for handle,context in [(forged,self.context),(deepcopy.copy(self.handle),self.context),(self.handle,{'verified':True}),(self.handle,fixtures.e.qualified_git_context(ROOT,r.copy.e.QUALIFIED_COMMIT))]:
   before=len(self.api.runtime_calls)
   with self.assertRaises(r.RuntimeError):r.start_native(handle,self.api,qualified_context=context,now=base.NOW)
   self.assertEqual(len(self.api.runtime_calls),before)
 def test_expired_or_mutated_copy_handle_is_not_authority(self):
  with self.assertRaises(r.RuntimeError):r.start_native(self.handle,self.api,qualified_context=self.context,now=base.NOW+1800)
  self.handle._complete=False
  with self.assertRaises(r.RuntimeError):self.start()
  self.assertEqual(self.api.runtime_calls,[])
 def test_copy_running_or_changed_profile_never_mutates(self):
  for key,value in [('State',{'Status':'running','Running':True,'ExitCode':0}),('Config',{**self.api.container['Config'],'User':'www-data'})]:
   saved=self.api.container[key];self.api.container[key]=value
   with self.assertRaises(r.RuntimeError):self.start()
   self.assertTrue(all(x[0]=='GET' for x in self.api.runtime_calls));self.api.container[key]=saved
 def test_source_drift_and_missing_router_reject_before_mutation(self):
  path=r.copy.e.inspect_path('wordpress');raw=self.api.read.responses[path];row=json.loads(raw);row['Id']='f'*64;self.api.read.responses[path]=json.dumps(row).encode()
  with self.assertRaises(r.RuntimeError):self.start()
  self.assertTrue(all(x[0]=='GET' for x in self.api.runtime_calls));self.api.read.responses[path]=raw
  self.api.runtime_calls=[]
  self.api.runtime_hook=lambda m,p,b: (200,fixtures.archive({'next-cms-private-http-router.php':b'<?php /* wrong image */'})) if m=='GET' and '/archive?' in p and r.copy.archive_remote(p)==r.ROUTER_PATH else None
  with self.assertRaises(r.RuntimeError):self.start()
  self.assertTrue(all(x[0]=='GET' for x in self.api.runtime_calls))
 def test_name_collision_does_not_delete_existing_resources(self):
  self.api.network={'foreign':True}
  with self.assertRaises(r.RuntimeError):self.start()
  self.assertTrue(all(x[0]=='GET' for x in self.api.runtime_calls))
 def test_post_errors_do_not_retry_and_clean_only_owned_native_resources(self):
  for fault in ('create','start'):
   self.api.runtime_hook=lambda m,p,b: (500,b'private '+fixtures.SECRET.encode()) if m=='POST' and (('/containers/create?' in p) if fault=='create' else p.endswith('/start')) else None
   with self.assertRaises(r.RuntimeError) as caught:self.start()
   self.assertNotIn(fixtures.SECRET,str(caught.exception));self.assertIsNone(self.api.network);self.assertIsNone(self.api.native)
   self.api.runtime_hook=None;self.api.runtime_calls=[]
 def test_foreign_network_member_blocks_all_cleanup(self):
  native=self.start();self.api.network['Containers']['f'*64]={'Name':'foreign'};before=len(self.api.runtime_calls)
  with self.assertRaises(r.RuntimeError):r.cleanup_native(native,self.api,monotonic=self.clock.monotonic)
  self.assertTrue(all(x[0]=='GET' for x in self.api.runtime_calls[before:]));self.assertIsNotNone(self.api.native)
 def test_mount_env_labels_image_changes_fail_before_start(self):
  for field,value in [('mount',True),('env',['SECRET=foreign']),('label',{'traefik.enable':'true'}),('image','sha256:'+'f'*64)]:
   def hook(method,path,body):
    if method=='GET' and self.api.native and ('/containers/'+'8'*64 in path or '/containers/weact-cms-fixture-'+base.RUN+'-native/json' in path):
     row=deepcopy.deepcopy(self.api.native)
     if field=='mount':row['Mounts'][0]['RW']=value
     elif field=='env':row['Config']['Env']=value
     elif field=='label':row['Config']['Labels']=value
     else:row['Image']=value
     return 200,json.dumps(row).encode()
   self.api.runtime_hook=hook
   with self.assertRaises(r.RuntimeError):self.start()
   self.assertFalse(any(m=='POST' and p.endswith('/start') for m,p,b in self.api.runtime_calls));self.api.native=None;self.api.network=None;self.api.runtime_calls=[]
 def test_mu_readback_mode_and_byte_mismatch_never_starts(self):
  for mode,raw in [(0o600,b'<?php /* qualified MU */'),(0o644,b'changed')]:
   def hook(method,path,body):
    if method=='GET' and '/archive?' in path and r.copy.archive_remote(path)==r.MU_PATH:
     out=io.BytesIO()
     with tarfile.open(fileobj=out,mode='w') as tar:
      member=tarfile.TarInfo('next-cms-private-bootstrap.php');member.mode=mode;member.size=len(raw);tar.addfile(member,io.BytesIO(raw))
     return 200,out.getvalue()
   self.api.runtime_hook=hook
   with self.assertRaises(r.RuntimeError):self.start()
   self.assertFalse(any(m=='POST' for m,p,b in self.api.runtime_calls));self.api.runtime_calls=[]
 def test_inherited_image_labels_are_overridden_with_private_project(self):
  # Re-issue via actual copy primitive so its image labels are the issuer proof.
  self.api.image_labels={'com.docker.compose.project':'weact-new','com.docker.compose.service':'wordpress','com.docker.compose.version':'2.41.0'}
  self.api.container=None;self.api.volume=None
  repo=self.context_repo
  self.handle=r.copy.prepare_copy(base.RUN,self.api,repo,now=base.NOW,monotonic=self.clock.monotonic,sleep=self.clock.sleep,qualified_context=self.context)
  native=self.start();labels=self.api.native['Config']['Labels'];self.assertEqual(labels['com.docker.compose.project'],'weact-cms-fixture-'+base.RUN+'-native');self.assertEqual(labels['com.docker.compose.service'],'private-native');self.assertEqual(labels['com.docker.compose.version'],'2.41.0');r.cleanup_native(native,self.api)
 def test_ambiguous_successful_create_is_discovered_not_retried(self):
  base_request=self.api.request;fired=False
  def api(method,path,body=None,**kwargs):
   nonlocal fired
   result=base_request(method,path,body,**kwargs)
   if not fired and method=='POST' and '/containers/create?' in path:
    fired=True;raise ValueError(fixtures.SECRET)
   return result
  self.api.request=api
  with self.assertRaises(r.RuntimeError) as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'completed');self.assertIsNone(self.api.native);self.assertIsNone(self.api.network)
  self.assertEqual(sum(m=='POST' and '/containers/create?' in p for m,p,b in self.api.runtime_calls),1)
  self.assertFalse(any(m=='POST' and p.endswith('/start') for m,p,b in self.api.runtime_calls))
 def test_timeout_after_network_post_cleans_own_network_with_new_cleanup_budget(self):
  def hook(method,path,body):
   if method=='POST' and path.endswith('/networks/create'):self.clock.value+=301
  self.api.runtime_hook=hook
  with self.assertRaises(r.RuntimeError) as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'completed');self.assertIsNone(self.api.network);self.assertIsNone(self.api.native)
  self.assertFalse(any(m=='POST' and '/containers/create?' in p for m,p,b in self.api.runtime_calls))
 def test_cleanup_ambiguous_delete_requires_fresh_absence_on_next_explicit_cleanup(self):
  native=self.start();base_request=self.api.request;fired=False
  def api(method,path,body=None,**kwargs):
   nonlocal fired
   result=base_request(method,path,body,**kwargs)
   if not fired and method=='DELETE' and '/containers/' in path:fired=True;raise ValueError(fixtures.SECRET)
   return result
  self.api.request=api
  with self.assertRaises(r.RuntimeError):r.cleanup_native(native,self.api)
  before=len(self.api.runtime_calls);result=r.cleanup_native(native,self.api)
  self.assertTrue(result['nativeRemoved']);self.assertFalse(any(m=='DELETE' and '/containers/' in p for m,p,b in self.api.runtime_calls[before:]))
 def test_unknown_container_create_response_fields_fail_closed(self):
  base_request=self.api.request
  def api(method,path,body=None,**kwargs):
   result=base_request(method,path,body,**kwargs)
   if method=='POST' and '/containers/create?' in path:return 201,b'{"Id":"'+b'8'*64+b'","Warnings":[],"Authorization":"not-a-proof"}'
   return result
  self.api.request=api
  with self.assertRaises(r.RuntimeError) as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'completed');self.assertIsNone(self.api.native);self.assertIsNone(self.api.network)

 def test_network_create_accepts_bounded_optional_portainer_metadata(self):
  base_request=self.api.request
  for metadata in ({'ResourceControl':None},{'ResourceControl':{'Id':7,'ResourceId':'synthetic-owned-network','Type':7,'Public':False}}):
   with self.subTest(kind=type(metadata['ResourceControl']).__name__):
    def api(method,path,body=None,**kwargs):
     status,raw=base_request(method,path,body,**kwargs)
     if method=='POST' and path.endswith('/networks/create'):
      row=json.loads(raw);row['Portainer']=metadata;return status,json.dumps(row).encode()
     return status,raw
    self.api.request=api;native=self.start()
    self.assertTrue(native.safe_summary()['nativeStarted'])
    self.assertTrue(r.cleanup_native(native,self.api)['networkRemoved'])
 def test_network_create_metadata_never_substitutes_ownership(self):
  base_request=self.api.request
  def api(method,path,body=None,**kwargs):
   status,raw=base_request(method,path,body,**kwargs)
   if method=='POST' and path.endswith('/networks/create'):
    row=json.loads(raw);row['Portainer']={'ResourceControl':{'Public':True}}
    self.api.network['Labels']['weact.fixture.owner']='foreign'
    return status,json.dumps(row).encode()
   return status,raw
  self.api.request=api
  with self.assertRaises(r.RuntimeError) as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'blocked')
  self.assertFalse(any(m=='POST' and '/containers/create?' in p for m,p,b in self.api.runtime_calls))
 def test_network_create_unknown_or_malformed_envelopes_are_refused(self):
  base_request=self.api.request
  for extras in ({'Portainer':None},{'Portainer':{'Authorization':fixtures.SECRET}},{'Portainer':{'ResourceControl':[]}}, {'Authorization':fixtures.SECRET}):
   with self.subTest(kind=repr(list(extras))):
    def api(method,path,body=None,**kwargs):
     status,raw=base_request(method,path,body,**kwargs)
     if method=='POST' and path.endswith('/networks/create'):
      row=json.loads(raw);row.update(extras);return status,json.dumps(row).encode()
     return status,raw
    self.api.request=api
    with self.assertRaises(r.RuntimeError) as caught:self.start()
    self.assertEqual(caught.exception.cleanup,'completed');self.assertNotIn(fixtures.SECRET,str(caught.exception));self.assertIsNone(self.api.network)
    self.assertFalse(any(m=='POST' and '/containers/create?' in p for m,p,b in self.api.runtime_calls))

 def test_created_network_can_be_unattached_before_the_first_start(self):
  base_request=self.api.request
  def api(method,path,body=None,**kwargs):
   status,raw=base_request(method,path,body,**kwargs)
   if method=='GET' and '/containers/' in path and self.api.native is not None and 'native/json' in path:
    row=json.loads(raw)
    if row['State']['Status']=='created':
     network=next(iter(row['NetworkSettings']['Networks'].values()));network['NetworkID']='';network['EndpointID']=''
     return status,json.dumps(row).encode()
   return status,raw
  self.api.request=api;native=self.start();self.assertTrue(native.safe_summary()['nativeStarted'])
  self.assertTrue(r.cleanup_native(native,self.api)['nativeRemoved'])
 def test_running_network_must_still_be_the_exact_owned_id(self):
  native=self.start();network=next(iter(self.api.native['NetworkSettings']['Networks'].values()));network['NetworkID']='';network['EndpointID']=''
  before=len(self.api.runtime_calls)
  with self.assertRaises(r.RuntimeError):r.cleanup_native(native,self.api)
  self.assertFalse(any(m=='DELETE' for m,p,b in self.api.runtime_calls[before:]))
 def test_created_empty_network_with_a_claimed_endpoint_is_refused(self):
  base_request=self.api.request
  def api(method,path,body=None,**kwargs):
   status,raw=base_request(method,path,body,**kwargs)
   if method=='GET' and 'native/json' in path and status==200:
    row=json.loads(raw);network=next(iter(row['NetworkSettings']['Networks'].values()));network['NetworkID']='';network['EndpointID']='foreign-endpoint';return status,json.dumps(row).encode()
   return status,raw
  self.api.request=api
  with self.assertRaises(r.RuntimeError) as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'blocked');self.assertFalse(any(m=='POST' and p.endswith('/start') for m,p,b in self.api.runtime_calls))

 def test_empty_created_network_requires_the_explicit_empty_endpoint(self):
  native=self.start();self.api.native['State']={'Status':'created','Running':False,'ExitCode':0};network=next(iter(self.api.native['NetworkSettings']['Networks'].values()));network['NetworkID']='';network.pop('EndpointID',None)
  before=len(self.api.runtime_calls)
  with self.assertRaises(r.RuntimeError):r.cleanup_native(native,self.api)
  self.assertFalse(any(m=='DELETE' for m,p,b in self.api.runtime_calls[before:]))

if __name__=='__main__':unittest.main()
