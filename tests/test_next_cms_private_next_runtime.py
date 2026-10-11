"""Injected synthetic Docker ports only; no actual container/API/DB operations."""
import copy
import importlib.util
import json
import pathlib
import unittest
from unittest import mock
from tests import test_next_cms_private_native_runtime as model
from tests import test_next_cms_stage_owned_copy as base
from tests import test_next_cms_stage_read_evidence as fixtures
ROOT=pathlib.Path(__file__).resolve().parents[1]
IMAGE_HEALTH={'Test':['CMD-SHELL', 'node -e \"fetch(\'http://127.0.0.1:3000/api/health/ready\').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))\"'],'Interval':15000000000,'Timeout':5000000000,'StartPeriod':15000000000,'Retries':3}
spec=importlib.util.spec_from_file_location('private_next_runtime',ROOT/'scripts/fixtures/next-cms-private-next-runtime.py')
r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)

class Api(model.Api):
 def __init__(self,original):
  self.__dict__.update(original.__dict__);self.next=None;self.next_calls=[];self.next_hook=None
  self.next_image={'Id':'sha256:'+'3'*64,'Config':{'Env':['PATH=/usr/local/bin:/usr/bin','NODE_VERSION=24.21.0','NODE_ENV=production','NEXT_TELEMETRY_DISABLED=1','HOSTNAME=0.0.0.0','PORT=3000'],'Entrypoint':['docker-entrypoint.sh'],'Cmd':['node','server.js'],'User':'node','WorkingDir':'/app','Volumes':None,'Labels':None,'Healthcheck':copy.deepcopy(IMAGE_HEALTH)}}
 def request(self,method,path,body=None,*,limit,timeout):
  self.assert_bounds(limit,timeout);self.next_calls.append((method,path,copy.deepcopy(body)))
  if self.next_hook:
   value=self.next_hook(method,path,body)
   if value is not None:return value
  name='weact-cms-fixture-'+base.RUN+'-next';net='weact-cms-fixture-'+base.RUN+'-native-net'
  if method=='GET' and path==r.native.PREFIX+'/images/sha256:'+'3'*64+'/json':return 200,json.dumps(self.next_image).encode()
  if (name in path and '/containers/' in path) or '/containers/'+'7'*64 in path:
   if method=='GET':return (200,json.dumps(self.next).encode()) if self.next else (404,b'')
   if method=='POST' and '/containers/create?' in path:
    config={k:copy.deepcopy(body[k])for k in ('Image','Entrypoint','Cmd','Env','Labels','User','WorkingDir','Healthcheck')}
    config['Healthcheck']={**copy.deepcopy(self.next_image['Config']['Healthcheck']),**config['Healthcheck']}
    host=copy.deepcopy(body['HostConfig']);host.pop('Mounts');host['RestartPolicy']['MaximumRetryCount']=0
    self.next={'Id':'7'*64,'Name':'/'+name,'Image':body['Image'],'Config':config,'HostConfig':host,'Mounts':[],
     'NetworkSettings':{'Networks':{net:{'NetworkID':'','EndpointID':''}}},'State':{'Status':'created','Running':False,'ExitCode':0}}
    return 201,b'{"Id":"'+b'7'*64+b'","Warnings":[]}'
   if method=='POST' and path.endswith('/start'):
    self.next['State']={'Status':'running','Running':True,'ExitCode':0};self.next['NetworkSettings']['Networks'][net].update({'NetworkID':'b'*64,'EndpointID':'c'*64});self.network['Containers']['7'*64]={'Name':name};return 204,b''
   if method=='DELETE':self.next=None;self.network['Containers'].pop('7'*64,None);return 204,b''
  return super().request(method,path,body,limit=limit,timeout=timeout)

class PrivateNextRuntime(unittest.TestCase):
 def setUp(self):
  self.patch=mock.patch.object(model,'r',r.native);self.patch.start();self.addCleanup(self.patch.stop)
  self.case=model.NativeRuntime('test_actual_copy_to_native_profile_and_safe_claims');self.case.setUp();self.addCleanup(self.case.doCleanups)
  self.api=Api(self.case.api);self.case.api=self.api;self.context=self.case.context;self.clock=self.case.clock
  self.native=self.case.start();self.api.next_calls=[]
 def start(self,**kwargs):return r.start_next(self.native,self.api,qualified_context=self.context,now=base.NOW,monotonic=self.clock.monotonic,**kwargs)
 def test_issued_chain_next_profile_and_no_acceptance_claim(self):
  handle=self.start();safe=handle.safe_summary();self.assertTrue(safe['nextStarted']);self.assertFalse(safe['compiledNextCommitVerified']);self.assertFalse(safe['acceptanceCompleted']);self.assertEqual(safe['publicPorts'],0);self.assertNotIn(fixtures.SECRET,json.dumps(safe)+repr(handle))
  body=next(b for m,p,b in self.api.next_calls if m=='POST' and '/create?'in p);env=r.native.e.private_env(body)
  self.assertEqual(env['WEACT_API_BASE_URL'],'http://weact-cms-fixture-'+base.RUN+'-native:18082');self.assertEqual(env['WEACT_CMS_PRIVATE_FIXTURE_RUN'],base.RUN);self.assertEqual(env['WEACT_CMS_DRAFT_PILOT_RUN'],base.RUN);self.assertEqual(env['WEACT_CMS_WRITE_ENABLED'],'0');self.assertEqual(env['WEACT_CMS_WRITE_SCOPE'],'disabled');self.assertNotIn('WORDPRESS_DB_PASSWORD',env);self.assertNotIn(fixtures.SECRET,json.dumps(body));self.assertEqual(body['Entrypoint'],['node']);self.assertEqual(body['Cmd'],['server.js']);self.assertEqual(body['User'],'node');self.assertEqual(body['HostConfig']['Mounts'],[]);self.assertTrue(body['HostConfig']['ReadonlyRootfs']);self.assertEqual(body['HostConfig']['CapDrop'],['ALL']);self.assertEqual(body['Labels']['com.docker.compose.service'],'private-next')
  self.assertTrue(r.cleanup_next(handle,self.api,monotonic=self.clock.monotonic)['nextRemoved']);self.assertIsNone(self.api.next);self.assertIsNotNone(self.api.native);self.assertIsNotNone(self.api.network)
  r.native.cleanup_native(self.native,self.api);self.assertIsNone(self.api.network);self.assertIsNotNone(self.api.container)
 def test_forged_native_and_context_or_expiry_refused_without_api(self):
  for handle,context,now in [(r.native.OwnedNativeRuntime(),self.context,base.NOW),(copy.copy(self.native),self.context,base.NOW),(self.native,{'verified':True},base.NOW),(self.native,self.context,base.NOW+1800)]:
   with self.subTest(now=now):
    before=len(self.api.next_calls)
    with self.assertRaises(r.NextRuntimeError):r.start_next(handle,self.api,qualified_context=context,now=now)
    self.assertEqual(len(self.api.next_calls),before)
 def test_native_must_be_started_and_fresh_full_profile(self):
  for change in [('State',{'Status':'exited','Running':False,'ExitCode':0}),('Image','sha256:'+'f'*64)]:
   key,value=change;original=self.api.native[key];self.api.native[key]=value
   with self.assertRaises(r.NextRuntimeError):self.start()
   self.assertTrue(all(m=='GET'for m,p,b in self.api.next_calls));self.api.native[key]=original;self.api.next_calls=[]
 def test_foreign_network_member_refuses_creation(self):
  self.api.network['Containers']['f'*64]={'Name':'foreign'}
  with self.assertRaises(r.NextRuntimeError):self.start()
  self.assertTrue(all(m=='GET'for m,p,b in self.api.next_calls))
 def test_image_traits_private_defaults_and_source_drift(self):
  original=copy.deepcopy(self.api.next_image)
  for change in [{'Env':['WORDPRESS_DB_PASSWORD='+fixtures.SECRET]},{'Env':['NEXT_PUBLIC_TOKEN='+fixtures.SECRET]},{'Env':['WEACT_CMS_PRIVATE_FIXTURE=0']},{'Env':['PATH=/usr/bin','PATH=/bin']},{'Volumes':{'/app':{}}},{'Entrypoint':['sh']},{'Cmd':['node','foreign.js']},{'WorkingDir':'/'},{'User':'root'},{'Labels':{'traefik.enable':'true'}}]:
   self.api.next_image['Config'].update(change)
   with self.assertRaises(r.NextRuntimeError):self.start()
   self.assertTrue(all(m=='GET'for m,p,b in self.api.next_calls));self.api.next_image=copy.deepcopy(original);self.api.next_calls=[]
 def test_copy_or_original_source_drift_before_start(self):
  for kind in ['copy','source']:
   if kind=='copy':saved=self.api.container['Config']['Env'];self.api.container['Config']['Env']=['PATH=changed']
   else:
    path=r.native.e.inspect_path('next-cms');saved=self.api.read.responses[path];row=json.loads(saved);row['Config']['Env'].append('WEACT_CMS_DRAFT_PILOT_ALLOW=1');self.api.read.responses[path]=json.dumps(row).encode()
   with self.assertRaises(r.NextRuntimeError):self.start()
   self.assertTrue(all(m=='GET'for m,p,b in self.api.next_calls))
   if kind=='copy':self.api.container['Config']['Env']=saved
   else:self.api.read.responses[path]=saved
   self.api.next_calls=[]
 def test_create_name_collision_never_deletes_foreign(self):
  self.api.next={'foreign':True}
  with self.assertRaises(r.NextRuntimeError):self.start()
  self.assertTrue(all(m=='GET'for m,p,b in self.api.next_calls));self.assertEqual(self.api.next,{'foreign':True})
 def test_late_source_drift_cleans_owned_next_without_start(self):
  def hook(m,p,b):
   if m=='POST'and'/create?'in p:
    path=r.native.e.inspect_path('next-cms');row=json.loads(self.api.read.responses[path]);row['Image']='sha256:'+'f'*64;self.api.read.responses[path]=json.dumps(row).encode()
  self.api.next_hook=hook
  with self.assertRaises(r.NextRuntimeError)as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'completed');self.assertIsNone(self.api.next);self.assertIsNotNone(self.api.native);self.assertFalse(any(m=='POST'and p.endswith('/start')for m,p,b in self.api.next_calls))
 def test_ambiguous_create_is_rediscovered_once_and_cleaned_not_retried(self):
  original=self.api.request;fired=False
  def api(m,p,b=None,**kw):
   nonlocal fired
   response=original(m,p,b,**kw)
   if not fired and m=='POST'and'/create?'in p:fired=True;raise ValueError(fixtures.SECRET)
   return response
  self.api.request=api
  with self.assertRaises(r.NextRuntimeError)as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'completed');self.assertNotIn(fixtures.SECRET,str(caught.exception));self.assertIsNone(self.api.next);self.assertEqual(sum(m=='POST'and'/create?'in p for m,p,b in self.api.next_calls),1)
 def test_profile_tampering_blocks_cleanup_and_never_deletes_native(self):
  handle=self.start()
  for change in ['env','mount','label','image','foreign']:
   saved=copy.deepcopy(self.api.next);net=copy.deepcopy(self.api.network)
   if change=='env':self.api.next['Config']['Env'].append('SECRET=foreign')
   elif change=='mount':self.api.next['Mounts']=[{'Type':'bind','Destination':'/app','RW':True}]
   elif change=='label':self.api.next['Config']['Labels']['weact.fixture.next-attempt']='foreign'
   elif change=='image':self.api.next['Image']='sha256:'+'f'*64
   else:self.api.network['Containers']['f'*64]={'Name':'foreign'}
   before=len(self.api.next_calls)
   with self.assertRaises(r.NextRuntimeError):r.cleanup_next(handle,self.api)
   self.assertTrue(all(m=='GET'for m,p,b in self.api.next_calls[before:]));self.api.next=saved;self.api.network=net
 def test_cooperative_expiry_and_api_timeout_leave_no_started_next(self):
  def hook(m,p,b):
   if m=='POST'and'/create?'in p:self.clock.value+=301
  self.api.next_hook=hook
  with self.assertRaises(r.NextRuntimeError)as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'completed');self.assertIsNone(self.api.next);self.assertIsNotNone(self.api.native)
 def test_profile_drift_during_create_prevents_start_and_foreign_delete(self):
  for field in ('Env','Mounts','Labels','Image'):
   def hook(m,p,b):
    if m=='GET'and self.api.next and '-next/json'in p:
     changed=copy.deepcopy(self.api.next)
     if field=='Env':changed['Config']['Env'].append('SECRET=untrusted')
     elif field=='Mounts':changed['Mounts']=[{'Type':'bind','Destination':'/app','RW':True}]
     elif field=='Labels':changed['Config']['Labels']['weact.fixture.next-attempt']='foreign'
     else:changed['Image']='sha256:'+'f'*64
     return 200,json.dumps(changed).encode()
   self.api.next_hook=hook
   with self.assertRaises(r.NextRuntimeError)as caught:self.start()
   self.assertEqual(caught.exception.cleanup,'blocked');self.assertFalse(any(m=='DELETE'or(m=='POST'and p.endswith('/start'))for m,p,b in self.api.next_calls))
   self.api.next=None;self.api.network['Containers'].pop('7'*64,None);self.api.next_calls=[]
 def test_late_image_configuration_drift_preserves_native_and_cleans_next(self):
  def hook(m,p,b):
   if m=='POST'and'/create?'in p:self.api.next_image['Config']['Env'].append('YARN_VERSION=1.22.22')
  self.api.next_hook=hook
  with self.assertRaises(r.NextRuntimeError)as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'completed');self.assertIsNone(self.api.next);self.assertFalse(any(m=='POST'and p.endswith('/start')for m,p,b in self.api.next_calls))
 def test_native_exit_does_not_prevent_exact_owned_next_cleanup(self):
  handle=self.start();self.api.native['State']={'Status':'exited','Running':False,'ExitCode':1}
  self.assertTrue(r.cleanup_next(handle,self.api)['nextRemoved']);self.assertIsNotNone(self.api.native)
 def test_cleanup_ambiguous_delete_requires_explicit_fresh_absence(self):
  handle=self.start();original=self.api.request;fired=False
  def api(m,p,b=None,**kw):
   nonlocal fired
   response=original(m,p,b,**kw)
   if not fired and m=='DELETE':fired=True;raise ValueError(fixtures.SECRET)
   return response
  self.api.request=api
  with self.assertRaises(r.NextRuntimeError):r.cleanup_next(handle,self.api)
  before=len(self.api.next_calls);self.assertTrue(r.cleanup_next(handle,self.api)['nextRemoved']);self.assertTrue(all(m=='GET'for m,p,b in self.api.next_calls[before:]))
 def test_unknown_create_envelope_fields_and_post_errors_fail_closed(self):
  original=self.api.request
  def api(m,p,b=None,**kw):
   result=original(m,p,b,**kw)
   if m=='POST'and'/create?'in p:return 201,b'{"Id":"'+b'7'*64+b'","Warnings":[],"Authorization":"notproof"}'
   return result
  self.api.request=api
  with self.assertRaises(r.NextRuntimeError)as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'completed');self.assertIsNone(self.api.next)
 def test_late_epoch_expiry_after_start_cleans_without_promoting_handle(self):
  self.clock.value=1790
  def hook(m,p,b):
   if m=='POST'and p.endswith('/start'):self.clock.value+=20
  self.api.next_hook=hook
  with self.assertRaises(r.NextRuntimeError)as caught:r.start_next(self.native,self.api,qualified_context=self.context,now=base.NOW+1790,monotonic=self.clock.monotonic)
  self.assertEqual(caught.exception.cleanup,'completed');self.assertIsNone(self.api.next)
 def test_empty_created_network_boundary_is_not_running_or_wrong_endpoint_authority(self):
  for change in ('running','exited','endpoint','otherNetwork','missingEndpoint'):
   def hook(m,p,b):
    if m=='GET'and self.api.next and '-next/json'in p:
     changed=copy.deepcopy(self.api.next);net=next(iter(changed['NetworkSettings']['Networks'].values()))
     if change=='running':changed['State']={'Status':'running','Running':True,'ExitCode':0}
     elif change=='exited':changed['State']={'Status':'exited','Running':False,'ExitCode':0}
     elif change=='endpoint':net['EndpointID']='c'*64
     elif change=='otherNetwork':net['NetworkID']='f'*64
     else:net.pop('EndpointID')
     return 200,json.dumps(changed).encode()
   self.api.next_hook=hook
   with self.assertRaises(r.NextRuntimeError)as caught:self.start()
   self.assertEqual(caught.exception.cleanup,'blocked');self.assertFalse(any(m=='DELETE'or(m=='POST'and p.endswith('/start'))for m,p,b in self.api.next_calls));self.api.next=None;self.api.next_calls=[]
 def test_running_next_with_empty_network_id_never_qualifies_or_cleans(self):
  def hook(m,p,b):
   if m=='POST'and p.endswith('/start'):
    # Synthetic engine starts, then returns a corrupted running inspect.
    original=self.api.request
    self.api.next_hook=None
    result=original(m,p,b,limit=100000,timeout=30)
    net=next(iter(self.api.next['NetworkSettings']['Networks'].values()));net['NetworkID']='';net['EndpointID']=''
    return result
  self.api.next_hook=hook
  with self.assertRaises(r.NextRuntimeError)as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'blocked');self.assertIsNotNone(self.api.next);self.assertFalse(any(m=='DELETE'for m,p,b in self.api.next_calls))
 def test_real_docker_healthcheck_merge_and_null_mounts(self):
  handle=self.start()
  self.assertEqual(self.api.next['Config']['Healthcheck'],{**IMAGE_HEALTH,'Test':['NONE']})
  self.assertNotIn('Mounts',self.api.next['HostConfig'])
  self.assertTrue(handle.safe_summary()['nextStarted'])
  self.assertTrue(r.cleanup_next(handle,self.api,monotonic=self.clock.monotonic)['nextRemoved'])
 def test_image_healthcheck_exact_shape_required_before_create(self):
  original=copy.deepcopy(self.api.next_image)
  cases=[None,{},dict(IMAGE_HEALTH,Test=['NONE']),dict(IMAGE_HEALTH,Interval=1),
         dict(IMAGE_HEALTH,Timeout=1),dict(IMAGE_HEALTH,StartPeriod=1),dict(IMAGE_HEALTH,Retries=1),
         dict(IMAGE_HEALTH,StartInterval=1),dict(IMAGE_HEALTH,Test=['CMD','node']),
         dict(IMAGE_HEALTH,Retries='3'),dict(IMAGE_HEALTH,Retries=3.0),dict(IMAGE_HEALTH,Interval=15000000000.0)]
  for health in cases:
   with self.subTest(health=health):
    self.api.next_image['Config']['Healthcheck']=health
    with self.assertRaises(r.NextRuntimeError)as caught:self.start()
    self.assertEqual(str(caught.exception),'apiFailed' if type(health) is dict and any(type(v) is float for v in health.values()) else 'imageUnverified')
    self.assertTrue(all(m=='GET'for m,p,b in self.api.next_calls))
    self.api.next_image=copy.deepcopy(original);self.api.next_calls=[]
  self.api.next_image['Config'].pop('Healthcheck')
  with self.assertRaises(r.NextRuntimeError):self.start()
  self.assertTrue(all(m=='GET'for m,p,b in self.api.next_calls))
 def test_merged_healthcheck_tampering_and_nonempty_host_mounts_block_cleanup(self):
  handle=self.start()
  original=copy.deepcopy(self.api.next)
  for field,value in [('Healthcheck',{'Test':['NONE']}),
                      ('Healthcheck',dict(IMAGE_HEALTH,Test=['NONE'],Interval=1)),
                      ('Healthcheck',dict(IMAGE_HEALTH,Test=['NONE'],StartInterval=1)),
                      ('Healthcheck',dict(IMAGE_HEALTH,Test=['NONE'],Retries=3.0)),
                      ('Mounts',[{'Type':'bind','Target':'/app'}]),('Mounts',{}),('Mounts',False),('Mounts','')]:
   with self.subTest(field=field,value=value):
    self.api.next=copy.deepcopy(original)
    if field=='Healthcheck':self.api.next['Config'][field]=value
    else:self.api.next['HostConfig'][field]=value
    before=len(self.api.next_calls)
    with self.assertRaises(r.NextRuntimeError):r.cleanup_next(handle,self.api,monotonic=self.clock.monotonic)
    self.assertTrue(all(m=='GET'for m,p,b in self.api.next_calls[before:]))
  self.api.next=copy.deepcopy(original);self.api.next['HostConfig']['Mounts']=[]
  self.assertTrue(r.cleanup_next(handle,self.api,monotonic=self.clock.monotonic)['nextRemoved'])
 def test_explicit_null_host_mounts_is_empty_and_cleanup_preserves_native(self):
  handle=self.start();self.api.next['HostConfig']['Mounts']=None
  self.assertTrue(r.cleanup_next(handle,self.api,monotonic=self.clock.monotonic)['nextRemoved'])
  self.assertIsNotNone(self.api.native)
 def test_late_image_healthcheck_change_prevents_start_and_cleans_owned_next(self):
  def hook(m,p,b):
   if m=='GET'and self.api.next and '-next/json'in p:self.api.next_image['Config']['Healthcheck']['Timeout']=1
  self.api.next_hook=hook
  with self.assertRaises(r.NextRuntimeError)as caught:self.start()
  self.assertEqual(caught.exception.cleanup,'completed');self.assertIsNone(self.api.next)
  self.assertFalse(any(m=='POST'and p.endswith('/start')for m,p,b in self.api.next_calls))
 def test_forged_next_handle_cannot_cleanup(self):
  with self.assertRaises(r.NextRuntimeError):r.cleanup_next(r.OwnedNextRuntime(),self.api)
  self.assertEqual(self.api.next_calls,[])
if __name__=='__main__':unittest.main()
