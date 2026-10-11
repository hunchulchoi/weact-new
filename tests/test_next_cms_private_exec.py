"""Synthetic issued Docker model only. No daemon, Stage, HTTP, DB or secrets loader."""
import copy
import importlib.util
import json
from pathlib import Path
import struct
import unittest
from unittest import mock
from tests import test_next_cms_private_next_runtime as next_model
from tests import test_next_cms_private_native_runtime as native_model
from tests import test_next_cms_stage_owned_copy as base
from tests import test_next_cms_stage_read_evidence as fixtures
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('cms_private_exec',ROOT/'scripts/fixtures/next-cms-private-exec.py')
x=importlib.util.module_from_spec(spec);spec.loader.exec_module(x)

def frame(raw,stream=1):return bytes([stream,0,0,0])+struct.pack('>I',len(raw))+raw

def proof(mode):
 r={'run':base.RUN,'mode':mode,'result':'PASS','phase':mode,'transactionClosed':True,'httpValidated':False,'storageWrites':0,'customerConserved':True}
 if mode=='setup':r.update(actors=1,drafts=1)
 elif mode=='inspect':r.update(actors=1,drafts=2,writesEnabled=False)
 else:r['residual']={k:0 for k in ('users','posts','revisions','projections','sessions','journals')}
 return r

def session():return {'cookieName':'wordpress_logged_in_'+'a'*32,'cookieValue':'nextcms_write_'+base.RUN.replace('-','')+'|'+str(base.NOW+1200)+'|PRIVATE_SESSION_CANARY|'+'c'*64,'actorId':7,'expiresAt':base.NOW+1200}

class Api(next_model.Api):
 def __init__(self,original):
  super().__init__(original);self.execs={};self.exec_calls=[];self.exec_hook=None;self.output=None;self.exit_code=0;self.created_exit_code=None
 def request(self,m,p,b=None,*,limit,timeout):
  if '/exec/' in p or p.endswith('/exec'):
   assert 0<timeout<=150 and 0<limit<=131072
   self.exec_calls.append((m,p,copy.deepcopy(b)))
   if self.exec_hook:
    result=self.exec_hook(m,p,b)
    if result is not None:return result
   eid='a'*64
   if p.endswith('/exec'):
    env=dict(row.split('=',1) for row in b['Env']);self.execs[eid]={'ID':eid,'ContainerID':'8'*64,'Running':False,'ExitCode':self.created_exit_code,'OpenStdin':False,'OpenStdout':True,'OpenStderr':False,'ProcessConfig':{'tty':False,'entrypoint':'php','arguments':[b['Cmd'][1]],'user':'www-data'},'Pid':0};self.exec_env=env
    return 201,json.dumps({'Id':eid}).encode()
   if p.endswith('/start'):
    self.execs[eid]['ExitCode']=self.exit_code
    if self.output is not None:return 200,self.output
    mode=self.exec_env.get('WEACT_NEXT_CMS_PRIVATE_PROVISION_MODE')
    raw=(json.dumps(session()) if mode=='issue_session' else 'WEACT_PRIVATE_PROVISION_JSON='+json.dumps(proof(mode)))+'\n'
    return 200,frame(raw.encode())
   return 200,json.dumps(self.execs[eid]).encode()
  if m=='GET' and '/archive?'in p:
   remote=x.native.copy.archive_remote(p)
   if remote in (x.PROVISION_PATH,x.HTTP_PATH,'/workspace/scripts/fixtures/next-cms-write-pilot.php'):return 200,fixtures.archive({remote.rsplit('/',1)[1]:self.manifest[remote.removeprefix('/workspace/')]})
  return super().request(m,p,b,limit=limit,timeout=timeout)

class PrivateExec(unittest.TestCase):
 def setUp(self):
  for module,name,value in [(native_model,'r',x.native),(next_model,'r',x.next_runtime)]:
   patch=mock.patch.object(module,name,value);patch.start();self.addCleanup(patch.stop)
  repo,_,_,git=fixtures.QualifiedContexts.make_context(self)
  for name in ('next-cms-private-bootstrap.php','next-cms-private-http-router.php','next-cms-private-provision.php','next-cms-private-draft-http.php','next-cms-write-pilot.php'):(repo/'scripts/fixtures'/name).write_bytes(b'<?php /* qualified '+name.encode()+b' */')
  git('add','.');tree=git('write-tree').decode().strip();commit=git('-c','user.name=Synthetic','-c','user.email=s@example.invalid','commit-tree',tree,body=b'exec model\n').decode().strip()
  self.context=x.native.e.qualified_git_context(repo,commit);self.clock=base.Clock();api=native_model.Api(self.context.manifest)
  row=json.loads(api.read.responses['/api/stacks/38']);row['GitConfig']['ConfigHash']=commit;row['CurrentDeploymentInfo']['ConfigHash']=commit;api.read.responses['/api/stacks/38']=json.dumps(row).encode()
  path=x.native.e.inspect_path('wordpress');source=json.loads(api.read.responses[path]);source['Config']['Env']=[a for a in source['Config']['Env']if not a.startswith('WORDPRESS_CONFIG_EXTRA=')]+['WORDPRESS_CONFIG_EXTRA='+native_model.CONFIG_EXTRA,'WP_URL=https://weact-new.devfor.link','WORDPRESS_DB_HOST=mariadb:3306','WORDPRESS_DB_NAME=weactnew','WORDPRESS_DB_USER=synthetic','WEACT_NEXT_CMS_BRIDGE_ENABLED=1','WEACT_DEMO=0','WEACT_S3_ENDPOINT=http://minio:9000'];api.read.responses[path]=json.dumps(source).encode()
  self.api=Api(api);handle=x.native.copy.prepare_copy(base.RUN,self.api,repo,now=base.NOW,monotonic=self.clock.monotonic,sleep=self.clock.sleep,qualified_context=self.context)
  self.handle=x.native.start_native(handle,self.api,qualified_context=self.context,now=base.NOW,monotonic=self.clock.monotonic)
  self.kw={'qualified_context':self.context,'now':base.NOW,'monotonic':self.clock.monotonic,'provision_s3_endpoint':'https://stage.devfor.link'}
 def provision(self,mode='inspect',**kw):return x.provision(self.handle,self.api,mode,**{**self.kw,**kw})
 def test_bounded_failure_diagnostic_exact_safe_copy_and_invalid_discard(self):
  basefailure={'result':'FAIL','code':'SOURCE_UNAVAILABLE','httpValidated':False}
  diag={'phase':'bootstrap','readonly':{'stage':'readable','reason':'function','function':'version'}}
  good={**basefailure,'diagnostic':diag}
  result=x.bounded_failure(good);self.assertEqual(result,good)
  result['diagnostic']['phase']='changed';self.assertEqual(good['diagnostic']['phase'],'bootstrap')
  self.assertEqual(x.bounded_failure(basefailure),basefailure)
  for bad in ({'phase':'PRIVATE_SESSION_CANARY'},{'phase':'bootstrap','raw':'PRIVATE_SESSION_CANARY'},
              {'phase':'bootstrap','readonly':{'stage':'readable','reason':'function','function':'PRIVATE_SESSION_CANARY'}},
              {'phase':'bootstrap','readonly':{'stage':'readable','reason':'syntax','function':'version'}},
              {'phase':'bootstrap','readonly':{'stage':'readable','reason':'syntax','sql':'PRIVATE_SESSION_CANARY'}},
              None,[],True):
   self.assertEqual(x.bounded_failure({**basefailure,'diagnostic':bad}),basefailure)
  for bad in ({**good,'cookie':'PRIVATE_SESSION_CANARY'},{**good,'httpValidated':True},
              {**good,'result':'PASS'},{**good,'code':'PRIVATE_SESSION_CANARY'},{}):
   self.assertIsNone(x.bounded_failure(bad))
 def test_nonzero_provision_exit_preserves_only_bounded_failure(self):
  row={'result':'FAIL','code':'SOURCE_UNAVAILABLE','httpValidated':False,
       'diagnostic':{'phase':'readonly-release','readonly':{'stage':'finish','reason':'transaction'}}}
  self.api.output=frame(('WEACT_PRIVATE_PROVISION_JSON='+json.dumps(row)+'\n').encode());self.api.exit_code=1
  with self.assertRaises(x.ExecError)as caught:self.provision('setup')
  self.assertTrue(caught.exception.execution_uncertain);self.assertEqual(caught.exception.boundedFailure,row)
  self.assertNotIn('diagnostic',str(caught.exception))
  self.api.output=frame(('WEACT_PRIVATE_PROVISION_JSON='+json.dumps({**row,'cookie':'PRIVATE_SESSION_CANARY'})+'\n').encode())
  with self.assertRaises(x.ExecError)as caught:self.provision('setup')
  self.assertIsNone(caught.exception.boundedFailure)
 def test_http_failure_decoder_is_separate_exact_and_password_free(self):
  base_failure={'result':'FAIL','code':'SOURCE_UNAVAILABLE','actualHttpAcceptance':False,'cleanupVerified':False}
  diagnostic={'phase':'workspace','reason':'status','status':503}
  good={**base_failure,'diagnostic':diagnostic}
  safe=x.bounded_http_failure(good);self.assertEqual(safe,good);safe['diagnostic']['status']=200;self.assertEqual(good['diagnostic']['status'],503)
  self.assertIsNone(x.bounded_failure(good));self.assertIsNone(x.bounded_http_failure({'result':'FAIL','code':'SOURCE_UNAVAILABLE','httpValidated':False}))
  for bad in ({'phase':'PRIVATE_SESSION_CANARY','reason':'status','status':503},
              {'phase':'workspace','reason':'sql','status':503}, {'phase':'workspace','reason':'status','status':True},
              {'phase':'workspace','reason':'status','status':99},{'phase':'workspace','reason':'status','status':600},
              {'phase':'workspace','reason':'status','status':'503'}, {'phase':'workspace','reason':'status','status':503,'body':'PRIVATE_SESSION_CANARY'},
              {'phase':'workspace','reason':'status'},None,[],True):
   self.assertEqual(x.bounded_http_failure({**base_failure,'diagnostic':bad}),base_failure)
  for bad in ({**good,'cookie':'PRIVATE_SESSION_CANARY'},{**good,'actualHttpAcceptance':True},{**good,'cleanupVerified':True},{**good,'result':'PASS'}):
   self.assertIsNone(x.bounded_http_failure(bad))
  error=x.ExecError(True,good);self.assertEqual(error.boundedFailure,good);self.assertTrue(error.execution_uncertain)
  self.assertNotIn('diagnostic',str(error));self.assertNotIn('503',str(error))
 def test_nonzero_http_exit_captures_bounded_failure_without_relaxing_completion(self):
  issued=self.provision('issue_session');next_handle=x.next_runtime.start_next(self.handle,self.api,qualified_context=self.context,now=base.NOW,monotonic=self.clock.monotonic)
  root={'id':10,'publicId':'22222222-2222-4222-8222-222222222222'}
  good={'result':'FAIL','code':'SOURCE_UNAVAILABLE','actualHttpAcceptance':False,'cleanupVerified':False,
        'diagnostic':{'phase':'save','reason':'status','status':503}}
  self.api.output=frame(('WEACT_PRIVATE_DRAFT_HTTP_JSON='+json.dumps(good)+'\n').encode());self.api.exit_code=1
  args={'qualified_context':self.context,'now':base.NOW,'monotonic':self.clock.monotonic}
  with self.assertRaises(x.ExecError)as caught:x.draft_http(self.handle,next_handle,self.api,issued,root,**args)
  self.assertTrue(caught.exception.execution_uncertain);self.assertEqual(caught.exception.boundedFailure,good)
  self.api.output=frame(('WEACT_PRIVATE_DRAFT_HTTP_JSON='+json.dumps({**good,'body':'PRIVATE_SESSION_CANARY'})+'\n').encode())
  with self.assertRaises(x.ExecError)as caught:x.draft_http(self.handle,next_handle,self.api,issued,root,**args)
  self.assertIsNone(caught.exception.boundedFailure)
  self.api.output=frame(('WEACT_PRIVATE_DRAFT_HTTP_JSON='+json.dumps(good)+'\n').encode());self.api.exit_code=0
  with self.assertRaises(x.ExecError)as caught:x.draft_http(self.handle,next_handle,self.api,issued,root,**args)
  self.assertEqual(caught.exception.boundedFailure,good);self.assertTrue(caught.exception.execution_uncertain)
 def test_fixed_commands_environment_and_safe_counts(self):
  for mode in ('setup','inspect','cleanup'):
   result=self.provision(mode);self.assertEqual(result['mode'],mode);self.assertFalse(result['actualHttpAcceptance']);self.assertFalse(result['customerConservationVerified']);self.assertNotIn(fixtures.SECRET,json.dumps(result))
   body=next(b for m,p,b in reversed(self.api.exec_calls)if p.endswith('/exec'))
   self.assertEqual(body['Cmd'],['php',x.PROVISION_PATH]);self.assertEqual(body['User'],'www-data');self.assertFalse(body['Tty']);self.assertFalse(body['AttachStderr']);env=dict(row.split('=',1)for row in body['Env']);self.assertEqual(env['WEACT_S3_ENDPOINT'],'https://stage.devfor.link');self.assertNotIn('WORDPRESS_DB_HOST',env);self.assertNotIn('WORDPRESS_DB_PASSWORD',env)
  self.assertEqual(x.native.e.private_env(self.api.native['Config'])['WEACT_S3_ENDPOINT'],'http://minio:9000')
 def test_new_provision_root_is_exact_optional_and_cleanup_forbidden(self):
  root={'id':11,'publicId':'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'}
  for mode in ('setup','inspect'):
   self.api.output=frame(('WEACT_PRIVATE_PROVISION_JSON='+json.dumps({**proof(mode),'root':root})+'\n').encode())
   self.assertEqual(self.provision(mode)['root'],root)
  for root_value in ({'id':True,'publicId':root['publicId']},{'id':11,'publicId':root['publicId'].upper()},{'id':11,'publicId':root['publicId'],'cookie':'PRIVATE_SESSION_CANARY'}):
   self.api.output=frame(('WEACT_PRIVATE_PROVISION_JSON='+json.dumps({**proof('inspect'),'root':root_value})+'\n').encode())
   with self.assertRaises(x.ExecError):self.provision()
  self.api.output=frame(('WEACT_PRIVATE_PROVISION_JSON='+json.dumps({**proof('cleanup'),'root':root})+'\n').encode())
  with self.assertRaises(x.ExecError):self.provision('cleanup')
 def test_session_only_issued_private_ram(self):
  value=self.provision('issue_session');self.assertEqual(value.credentials(),session());self.assertNotIn('PRIVATE_SESSION_CANARY',repr(value));self.assertFalse(hasattr(value,'safe_summary'))
  with self.assertRaises(TypeError):json.dumps(value)
 def test_invalid_owner_context_mode_or_expiry_no_exec(self):
  for handle,context,mode,now in [(x.native.OwnedNativeRuntime(),self.context,'inspect',base.NOW),(copy.copy(self.handle),self.context,'inspect',base.NOW),(self.handle,{'verified':True},'inspect',base.NOW),(self.handle,self.context,'shell',base.NOW),(self.handle,self.context,'inspect',base.NOW+1800)]:
   with self.assertRaises(x.ExecError):x.provision(handle,self.api,mode,**{**self.kw,'qualified_context':context,'now':now})
  self.assertEqual(self.api.exec_calls,[])
 def test_bad_scope_and_endpoint_override_refused(self):
  for endpoint in (None,'http://minio:9000','https://foreign.invalid',True):
   with self.assertRaises(x.ExecError):self.provision(provision_s3_endpoint=endpoint)
  self.assertEqual(self.api.exec_calls,[])
 def test_full_profile_network_source_and_code_drift(self):
  cases=('native','copy','network','source','code')
  for case in cases:
   saved=(copy.deepcopy(self.api.native),copy.deepcopy(self.api.container),copy.deepcopy(self.api.network),copy.deepcopy(self.api.read.responses),copy.deepcopy(self.api.manifest))
   if case=='native':self.api.native['HostConfig']['ReadonlyRootfs']=False
   elif case=='copy':self.api.container['State']['ExitCode']=1
   elif case=='network':self.api.network['Containers']['f'*64]={'Name':'foreign'}
   elif case=='source':self.api.read.responses['/api/stacks/38']=self.api.read.responses['/api/stacks/38'].replace(self.context.commit.encode(),b'f'*40)
   else:self.api.manifest['scripts/fixtures/next-cms-private-provision.php']=b'foreign'
   with self.assertRaises(x.ExecError):self.provision()
   self.assertEqual(self.api.exec_calls,[])
   self.api.native,self.api.container,self.api.network,self.api.read.responses,self.api.manifest=saved
 def test_multiplex_bad_stream_headers_caps_and_json(self):
  valid=('WEACT_PRIVATE_PROVISION_JSON='+json.dumps(proof('inspect'))+'\n').encode()
  bad=[frame(valid,2),frame(valid,0),b'\x01\x01\0\0'+struct.pack('>I',len(valid))+valid,frame(valid)[:-1],b'plain',frame(b'x'*32769),frame(valid+b'extra'),frame(valid.replace(b'"actors": 1',b'"actors": 1.0')),frame(valid.replace(b'"actors": 1',b'"actors": 1,"act\\u006frs":1')),frame(valid.replace(b'"PASS"',b'"FAIL"')),frame(b'\xff'),frame(valid)*65]
  for raw in bad:
   self.api.output=raw
   with self.assertRaises(x.ExecError):self.provision()
 def test_split_stdout_frames_are_allowed(self):
  raw=('WEACT_PRIVATE_PROVISION_JSON='+json.dumps(proof('inspect'))+'\n').encode();self.api.output=frame(raw[:30])+frame(raw[30:]);self.assertEqual(self.provision()['drafts'],2)
 def test_exec_inspection_is_exact_and_nonzero_exit_rejected(self):
  for mutation in ({'ContainerID':'f'*64},{'Running':True},{'ExitCode':1},{'OpenStderr':True},{'ProcessConfig':{'tty':False,'entrypoint':'sh','arguments':[],'user':'root'}}):
   def hook(m,p,b):
    if p.endswith('/json')and'/exec/'in p:return 200,json.dumps({**self.api.execs['a'*64],**mutation}).encode()
   self.api.exec_hook=hook
   with self.assertRaises(x.ExecError):self.provision()
 def test_created_null_exit_code_can_start_and_complete_with_zero(self):
  # Actual Docker CP414: newly created, not yet started Exec has explicit null.
  for value in (None,0):
   with self.subTest(value=value):
    self.api.created_exit_code=value;self.api.exec_calls=[]
    result=self.provision('setup')
    self.assertEqual(result['mode'],'setup')
    self.assertEqual(sum(p.endswith('/start')for m,p,b in self.api.exec_calls),1)
    self.assertEqual(sum(p.endswith('/json')and'/exec/'in p for m,p,b in self.api.exec_calls),2)
    self.assertEqual(self.api.execs['a'*64]['ExitCode'],0)
 def test_created_exit_code_requires_explicit_null_or_integer_zero(self):
  for value in (1,-1,True,False,'0',0.0,[],{}):
   with self.subTest(value=value):
    self.api.created_exit_code=value;self.api.exec_calls=[]
    with self.assertRaises(x.ExecError)as caught:self.provision()
    self.assertFalse(caught.exception.execution_uncertain)
    self.assertFalse(any(p.endswith('/start')for m,p,b in self.api.exec_calls))
  def missing(m,p,b):
   if '/exec/'in p and p.endswith('/json'):
    row=copy.deepcopy(self.api.execs['a'*64]);row.pop('ExitCode');return 200,json.dumps(row).encode()
  self.api.created_exit_code=None;self.api.exec_calls=[];self.api.exec_hook=missing
  with self.assertRaises(x.ExecError)as caught:self.provision()
  self.assertFalse(caught.exception.execution_uncertain)
  self.assertFalse(any(p.endswith('/start')for m,p,b in self.api.exec_calls))
 def test_completed_exit_code_requires_explicit_integer_zero(self):
  for value in (None,1,-1,True,False,'0',0.0,[],{}):
   with self.subTest(value=value):
    self.api.exit_code=value;self.api.exec_calls=[]
    with self.assertRaises(x.ExecError)as caught:self.provision()
    self.assertTrue(caught.exception.execution_uncertain)
    self.assertEqual(sum(p.endswith('/start')for m,p,b in self.api.exec_calls),1)
  def missing(m,p,b):
   if '/exec/'in p and p.endswith('/json')and any(q.endswith('/start')for _,q,_ in self.api.exec_calls):
    row=copy.deepcopy(self.api.execs['a'*64]);row.pop('ExitCode');return 200,json.dumps(row).encode()
  self.api.exit_code=0;self.api.exec_calls=[];self.api.exec_hook=missing
  with self.assertRaises(x.ExecError)as caught:self.provision()
  self.assertTrue(caught.exception.execution_uncertain)
  self.assertEqual(sum(p.endswith('/start')for m,p,b in self.api.exec_calls),1)
 def test_late_source_change_prevents_start(self):
  def hook(m,p,b):
   if p.endswith('/exec'):
    self.api.network['Containers']['f'*64]={'Name':'foreign'}
  self.api.exec_hook=hook
  with self.assertRaises(x.ExecError):self.provision()
  self.assertFalse(any(p.endswith('/start')for m,p,b in self.api.exec_calls))
 def test_ambiguous_start_never_retries_and_error_is_fixed(self):
  def hook(m,p,b):
   if p.endswith('/start'):raise ValueError('PRIVATE_SESSION_CANARY')
  self.api.exec_hook=hook
  with self.assertRaises(x.ExecError)as caught:self.provision()
  self.assertTrue(caught.exception.execution_uncertain);self.assertNotIn('PRIVATE_SESSION_CANARY',str(caught.exception));self.assertEqual(sum(p.endswith('/start')for m,p,b in self.api.exec_calls),1)
 def test_late_callback_timeout_rejects_result(self):
  def hook(m,p,b):
   if p.endswith('/start'):self.clock.value+=151;return 200,frame(('WEACT_PRIVATE_PROVISION_JSON='+json.dumps(proof('inspect'))+'\n').encode())
  self.api.exec_hook=hook
  with self.assertRaises(x.ExecError):self.provision()
 def test_create_response_allowlist_duplicate_id_and_ambiguous_create(self):
  for raw in (b'{"Id":"'+b'a'*64+b'","Headers":{"secret":"PRIVATE_SESSION_CANARY"}}',b'{"Id":"'+b'a'*64+b'","Id":"'+b'a'*64+b'"}',b'{"Id":"'+b'A'*64+b'"}',b'{"Id":"'+b'8'*64+b'"}'):
   self.api.exec_hook=lambda m,p,b:(201,raw)if p.endswith('/exec')else None
   with self.assertRaises(x.ExecError):self.provision()
  def hook(m,p,b):
   if p.endswith('/exec'):raise ValueError('PRIVATE_SESSION_CANARY')
  self.api.exec_hook=hook;before=len(self.api.exec_calls)
  with self.assertRaises(x.ExecError):self.provision()
  self.assertEqual(len(self.api.exec_calls)-before,1)
 def test_final_source_or_profile_drift_rejects_completed_output(self):
  def hook(m,p,b):
   if p.endswith('/start'):self.api.native['Config']['Env'].append('UNTRUSTED=value')
  self.api.exec_hook=hook
  with self.assertRaises(x.ExecError)as caught:self.provision()
  self.assertTrue(caught.exception.execution_uncertain)
  self.assertEqual(sum(p.endswith('/start')for m,p,b in self.api.exec_calls),1)
 def test_session_invalid_fields_never_escape_error(self):
  for change in ({'actorId':True},{'expiresAt':base.NOW},{'expiresAt':base.NOW+1801},{'cookieName':'arbitrary'},{'cookieValue':'PRIVATE_SESSION_CANARY; injected'},{'cookieValue':'nextcms_write_foreign|123|PRIVATE_SESSION_CANARY|'+'c'*64},{'password':'PRIVATE_SESSION_CANARY'}):
   self.api.output=frame((json.dumps({**session(),**change})+'\n').encode())
   with self.assertRaises(x.ExecError)as caught:self.provision('issue_session')
   self.assertNotIn('PRIVATE_SESSION_CANARY',str(caught.exception)+repr(caught.exception))
 def test_known_remote_inherited_scope_needs_no_endpoint_override(self):
  # Model the reviewed remote endpoint before issuing a new matching profile.
  state=x.native._state(self.handle);original=state['body']['Env'];changed=[row if not row.startswith('WEACT_S3_ENDPOINT=')else 'WEACT_S3_ENDPOINT=https://stage.devfor.link'for row in original]
  state['body']['Env']=changed;self.api.native['Config']['Env']=list(changed)
  result=self.provision(provision_s3_endpoint=None);self.assertEqual(result['mode'],'inspect')
  body=next(b for m,p,b in reversed(self.api.exec_calls)if p.endswith('/exec'));self.assertNotIn('WEACT_S3_ENDPOINT',dict(row.split('=',1)for row in body['Env']))
 def test_multi_frame_count_zero_length_and_wire_caps(self):
  self.api.output=b'\x01\0\0\0'+struct.pack('>I',32768)+b'x'*32768+frame(b'x')
  with self.assertRaises(x.ExecError):self.provision()
  self.api.output=frame(b'')*65+frame(b'{}\n')
  with self.assertRaises(x.ExecError):self.provision()
 def test_native_mu_changed_is_refused_before_exec(self):
  self.api.mu=(self.api.mu[0],self.api.mu[1],b'foreign')
  with self.assertRaises(x.ExecError):self.provision()
  self.assertEqual(self.api.exec_calls,[])
 def test_http_requires_same_issued_next_and_session(self):
  issued=self.provision('issue_session');next_handle=x.next_runtime.start_next(self.handle,self.api,qualified_context=self.context,now=base.NOW,monotonic=self.clock.monotonic)
  root={'id':11,'publicId':'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'}
  receipt={'result':'PASS','run':base.RUN,'rootId':'wp:11','rootPublicId':root['publicId'],'createdId':'wp:12','publicId':'11111111-2222-3333-4444-555555555555','initialVersion':'sha256:'+'a'*64,'savedVersion':'sha256:'+'b'*64,'contentSha256':'c'*64,'previewSha256':'d'*64,'httpRequests':9,'createRequests':1,'draftSaveRequests':1,'freshReopens':1,'privatePreviewRequests':1,'publishRequests':0,'mockWorkflowVerified':False,'httpWorkflowVerified':True,'actualHttpAcceptance':False,'cleanupVerified':False,'customerConservationVerified':False}
  self.api.output=frame(('WEACT_PRIVATE_DRAFT_HTTP_JSON='+json.dumps(receipt)+'\n').encode())
  result=x.draft_http(self.handle,next_handle,self.api,issued,root,qualified_context=self.context,now=base.NOW,monotonic=self.clock.monotonic);self.assertEqual(result,receipt)
  body=next(b for m,p,b in reversed(self.api.exec_calls)if p.endswith('/exec'));self.assertEqual(body['Cmd'],['php',x.HTTP_PATH]);env=dict(row.split('=',1)for row in body['Env']);self.assertEqual(env['WEACT_NEXT_CMS_PRIVATE_COOKIE_VALUE'],session()['cookieValue']);self.assertNotIn('WEACT_S3_ENDPOINT',env);self.assertNotIn('PRIVATE_SESSION_CANARY',json.dumps(result))
  for bad in (dict(session()),copy.copy(issued)):
   with self.assertRaises(x.ExecError):x.draft_http(self.handle,next_handle,self.api,bad,root,qualified_context=self.context,now=base.NOW,monotonic=self.clock.monotonic)
  self.api.output=frame(('WEACT_PRIVATE_DRAFT_HTTP_JSON='+json.dumps({**receipt,'rootId':'wp:99'})+'\n').encode())
  with self.assertRaises(x.ExecError):x.draft_http(self.handle,next_handle,self.api,issued,root,qualified_context=self.context,now=base.NOW,monotonic=self.clock.monotonic)

if __name__=='__main__':unittest.main()
