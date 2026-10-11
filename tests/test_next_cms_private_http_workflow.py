"""Dependency-injected private fixture workflow only; no network or fixture writes."""
import copy
import importlib.util
import json
import pathlib
import unittest
from unittest.mock import Mock

ROOT=pathlib.Path(__file__).resolve().parents[1]
SPEC=importlib.util.spec_from_file_location('private_workflow',ROOT/'scripts/fixtures/next-cms-private-http-workflow.py')
workflow=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(workflow)
RUN='175be2fe-f2d5-45af-90e6-e9c822b6b887'
MUTATION='275be2fe-f2d5-45af-90e6-e9c822b6b887'
PUBLIC='375be2fe-f2d5-45af-90e6-e9c822b6b887'
BASE='http://127.0.0.1:18082'
NOW=1791676800
SECRET='private-cookie-do-not-emit'
TITLE='nextcms_photo_'+RUN.replace('-','')+' draft'
HEADERS={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff','Content-Type':'application/json','X-Robots-Tag':'noindex, nofollow, noarchive'}

def session():
 return dict(run=RUN,user=41,post=51,publicId=PUBLIC,version='sha256:'+'a'*64,cookieName='wordpress_logged_in_'+'b'*32,cookieValue='nextcms_photo_'+RUN.replace('-','')+'|'+str(NOW+1800)+'|'+SECRET+'|hmac')

def document(saved=False):
 return dict(id='wp:51',source='wordpress',sourceId=51,publicId=PUBLIC,resource='stories.rescue',title=TITLE+(' 검수 완료' if saved else ''),status='draft',category='rescue',author='합성 운영자',createdAt=None,modifiedAt=None,publishedAt=None,publicUrl=None,version='sha256:'+('b' if saved else 'a')*64,operations=dict(view=True,create=False,edit=True,delete=False),html='<p>합성 원문 &amp; 줄바꿈</p>',compatibility=dict(editable=True,warnings=[]))

def response(value,headers=None,status=200):
 return status,dict(HEADERS if headers is None else headers),json.dumps(value,ensure_ascii=False).encode()

def cleanup_result():
 return dict(run=RUN,residual=dict(users=0,posts=0,media=0,projections=0,options=0,s3Objects=0))

class Workflow(unittest.TestCase):
 def run_workflow(self,mutate=None,session_value=None,base=BASE,cleanup_value=None):
  self.calls=[]; self.cleaned=[]; self.factory_calls=[]
  replies=[response(document()),response(document(True)),response(document(True)),response(dict(resource='stories.rescue',id='wp:51',version='sha256:'+'b'*64,title=TITLE+' 검수 완료',html=document()['html']))]
  if mutate:mutate(replies)
  def request(path,**kwargs):
   self.calls.append((path,copy.deepcopy(kwargs)))
   item=replies.pop(0)
   if isinstance(item,BaseException):raise item
   return item
  def factory(base,cookie):
   self.factory_calls.append((base,cookie))
   return type('Client',(),{'request':staticmethod(request)})()
  def cleanup(run):self.cleaned.append(run);return cleanup_result() if cleanup_value is None else cleanup_value
  return workflow.run_workflow(base,RUN,session() if session_value is None else session_value,client_factory=factory,cleanup=cleanup,mutation_id=MUTATION,now=NOW)
 def test_exact_owned_draft_save_reopen_preview_and_mock_cleanup_receipt(self):
  original=session();result=self.run_workflow(session_value=original)
  self.assertEqual(original,session());self.assertEqual(self.cleaned,[RUN]);self.assertEqual(len(self.calls),4)
  self.assertEqual(self.calls[0],('/api/cms/detail?resource=stories.rescue&id=wp%3A51',{}))
  path,kwargs=self.calls[1];self.assertEqual(path,'/api/cms/save');self.assertEqual(kwargs['body'],dict(id='wp:51',resource='stories.rescue',version=session()['version'],title=TITLE+' 검수 완료',html=document()['html'],category='rescue',intent='draft',mutationId=MUTATION))
  self.assertEqual(self.calls[2],self.calls[0]);self.assertEqual(self.calls[3][0],'/api/cms/content/wp%3A51/preview')
  self.assertEqual(set(self.calls[3][1]['body']),{'resource','version','title','html'})
  self.assertEqual(self.factory_calls[0][0],BASE);self.assertIn('%7C',self.factory_calls[0][1])
  self.assertTrue(result['mockWorkflowVerified']);self.assertTrue(result['mockCleanupVerified']);self.assertFalse(result['actualHttpAcceptance']);self.assertFalse(result['customerConservationVerified']);self.assertEqual(result['publishRequests'],0)
  self.assertNotIn(SECRET,json.dumps(result));self.assertNotIn('합성',json.dumps(result,ensure_ascii=False));self.assertNotIn('cookie',json.dumps(result).lower());self.assertNotIn('html',result)
 def test_no_default_network_or_fixture_executor(self):
  with self.assertRaises(TypeError):workflow.run_workflow(BASE,RUN,session())
 def test_invalid_origin_run_cookie_and_scope_do_not_reach_callbacks(self):
  for change in (lambda v:v.update(run=PUBLIC),lambda v:v.update(user=True),lambda v:v.update(post=0),lambda v:v.update(publicId=PUBLIC.upper()),lambda v:v.update(version='v1'),lambda v:v.update(cookieValue='other|'+str(NOW+10)+'|x|h'),lambda v:v.update(cookieValue=session()['cookieValue'].replace(str(NOW+1800),str(NOW))),lambda v:v.update(cookieName='other'),lambda v:v.update(extra='secret')):
   v=session();change(v)
   with self.subTest(change=change):
    with self.assertRaisesRegex(workflow.WorkflowError,'^Private fixture workflow rejected$'):self.run_workflow(session_value=v)
    self.assertEqual(self.calls,[]);self.assertEqual(self.cleaned,[])
  with self.assertRaises(workflow.WorkflowError):self.run_workflow(base='https://weact-new.devfor.link')
 def test_owned_detail_checks_before_any_post(self):
  for key,value in [('publicId',RUN),('sourceId',52),('id','wp:52'),('resource','stories.press'),('status','publish'),('title','customer'),('version','sha256:'+'c'*64),('publicUrl','/?content='+PUBLIC),('category','press'),('html','<img src="/api/cms/media?foreign=1">'),('operations',dict(view=True,create=False,edit=False,delete=False)),('compatibility',dict(editable=False,warnings=[]))]:
   def mutate(r,key=key,value=value):d=document();d[key]=value;r[0]=response(d)
   with self.subTest(key=key):
    with self.assertRaises(workflow.WorkflowError):self.run_workflow(mutate)
    self.assertEqual(len(self.calls),1);self.assertEqual(self.cleaned,[RUN])
 def test_save_postcondition_and_reopen_exact_receipt_fail_closed(self):
  for index,key,value in [(1,'version',session()['version']),(1,'html','changed'),(1,'status','publish'),(1,'title','different'),(1,'createdAt','2026-10-11T00:00:00Z'),(1,'author','foreign'),(2,'author','late different'),(2,'version','sha256:'+'c'*64)]:
   def mutate(r,index=index,key=key,value=value):d=document(True);d[key]=value;r[index]=response(d)
   with self.subTest(index=index,key=key):
    with self.assertRaises(workflow.WorkflowError):self.run_workflow(mutate)
    self.assertLessEqual(len(self.calls),3);self.assertEqual(self.cleaned,[RUN])
 def test_preview_identity_privacy_noindex_and_no_network_html(self):
  for change in (lambda d:d.update(version=session()['version']),lambda d:d.update(id='wp:52'),lambda d:d.update(title='changed'),lambda d:d.update(html='<img src="https://secret.invalid/">'),lambda d:d.update(extra=SECRET)):
   def mutate(r):d=json.loads(r[3][2]);change(d);r[3]=response(d)
   with self.subTest(change=change):
    with self.assertRaises(workflow.WorkflowError):self.run_workflow(mutate)
    self.assertEqual(self.cleaned,[RUN])
  for header in ['Cache-Control','Vary','X-Content-Type-Options','X-Robots-Tag','Content-Type']:
   def mutate(r):h=dict(HEADERS);del h[header];r[3]=response(json.loads(r[3][2]),h)
   with self.assertRaises(workflow.WorkflowError):self.run_workflow(mutate)
 def test_no_retries_and_cleanup_on_every_http_failure(self):
  for index in range(4):
   for failure in [response({'secret':SECRET},status=503),RuntimeError(SECRET)]:
    def mutate(r):r[index]=failure
    with self.assertRaisesRegex(workflow.WorkflowError,'^Private fixture workflow rejected$')as caught:self.run_workflow(mutate)
    self.assertNotIn(SECRET,str(caught.exception));self.assertIsNone(caught.exception.__cause__);self.assertEqual(len(self.calls),index+1);self.assertEqual(self.cleaned,[RUN])
 def test_factory_and_cleanup_errors_are_sanitized_and_cleanup_runs_once(self):
  calls=[]
  def bad_factory(*_):raise RuntimeError(SECRET)
  def cleanup(run):calls.append(run);return cleanup_result()
  with self.assertRaisesRegex(workflow.WorkflowError,'^Private fixture workflow rejected$'):workflow.run_workflow(BASE,RUN,session(),client_factory=bad_factory,cleanup=cleanup,now=NOW)
  self.assertEqual(calls,[RUN])
  def good_factory(*_):return type('Client',(),{'request':staticmethod(lambda *a,**k:response(document()))})()
  def bad_cleanup(run):raise RuntimeError(SECRET)
  with self.assertRaisesRegex(workflow.WorkflowError,'^Private fixture workflow rejected$'):workflow.run_workflow(BASE,RUN,session(),client_factory=good_factory,cleanup=bad_cleanup,now=NOW)
 def test_strict_json_wire_duplicates_numeric_utf8_and_cap(self):
  for raw in [b'\xff',b'{"id":1,"\\u0069d":2}',json.dumps(document()).replace('"sourceId": 51','"sourceId": 5.1e1').encode(),b' '* (13*1024*1024+1),b'\xef\xbb\xbf'+json.dumps(document()).encode()]:
   def mutate(r):r[0]=(200,HEADERS,raw)
   with self.assertRaises(workflow.WorkflowError):self.run_workflow(mutate)
   self.assertEqual(self.cleaned,[RUN])
 def test_cleanup_run_zero_strict_types_and_interrupt_are_fail_closed(self):
  for change in (lambda v:v.update(run=PUBLIC),lambda v:v['residual'].update(users=1),lambda v:v['residual'].update(users=False),lambda v:v.update(extra=True)):
   value=cleanup_result();change(value)
   with self.assertRaises(workflow.WorkflowError):self.run_workflow(cleanup_value=value)
  def mutate(r):r[1]=KeyboardInterrupt()
  with self.assertRaises(workflow.WorkflowError):self.run_workflow(mutate)
  self.assertEqual(self.cleaned,[RUN]);self.assertEqual(len(self.calls),2)

if __name__=='__main__':unittest.main()
