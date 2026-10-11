"""Mock-qualified private HTTP workflow; no default network, provisioning or CLI.

Callbacks are trusted test/execution seams, not evidence of ownership or cleanup.
All credentials and source text remain in caller RAM. No acceptance promotion.
"""
import copy
import json
import re
import time
import uuid
from html.parser import HTMLParser
from tests.next_cms_http_helpers import target, encode_cookie, private_headers, safe_json

MAX_SAFE=9007199254740991
SHA=re.compile(r'sha256:[a-f0-9]{64}\Z')
UUID=re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\Z')
RESIDUAL=('users','posts','media','projections','options','s3Objects')

class WorkflowError(Exception):
    """Fixed safe failure; never include callback diagnostics or source payloads."""

def fail():raise WorkflowError('Private fixture workflow rejected') from None

def positive(value):
    if type(value) is not int or not 1<=value<=MAX_SAFE:fail()
    return value

def checked_session(base,run,session,now):
    target(base,run)
    if type(now) not in (int,float) or now!=now or now<0:fail()
    if type(session) is not dict or set(session)!={'run','user','post','publicId','version','cookieName','cookieValue'} or session['run']!=run:fail()
    positive(session['user']);positive(session['post'])
    if type(session['publicId']) is not str or not UUID.fullmatch(session['publicId']) or type(session['version']) is not str or not SHA.fullmatch(session['version']):fail()
    cookie=encode_cookie(session['cookieName'],session['cookieValue'])
    parts=session['cookieValue'].split('|')
    if len(parts)!=4 or parts[0]!='nextcms_photo_'+run.replace('-','') or not re.fullmatch('[1-9][0-9]{0,15}',parts[1]) or not now<int(parts[1])<=now+86400 or not all(parts[2:]):fail()
    return cookie

def wire_json(raw):
    value=safe_json(raw)
    # Preserve existing helper's UTF-8/duplicate/cap rules, add integer lexemes.
    text=raw.decode('utf-8');i=0
    while i<len(text):
        if text[i]=='"':
            i+=1
            while i<len(text):
                if text[i]=='\\':i+=2;continue
                if text[i]=='"':break
                i+=1
        elif text[i] in '-0123456789':
            end=i+1
            while end<len(text) and text[end] in '0123456789eE+-.':end+=1
            token=text[i:end]
            if not re.fullmatch('0|[1-9][0-9]*',token) or int(token)>MAX_SAFE:fail()
            i=end;continue
        i+=1
    return value

def read_response(response,*,preview=False):
    if type(response) is not tuple or len(response)!=3:fail()
    status,headers,raw=response
    if type(status) is not int or status!=200:fail()
    private_headers(headers)
    h={k.lower():v for k,v in headers.items()}
    if not re.match(r'^application/json(?:\s*;|$)',h.get('content-type',''),re.I):fail()
    if preview and not {'noindex','nofollow','noarchive'}<={p.strip().lower() for p in h.get('x-robots-tag','').split(',')}:fail()
    return wire_json(raw)

def document(value,session):
    required={'id','source','sourceId','publicId','resource','title','status','category','author','createdAt','modifiedAt','publishedAt','publicUrl','version','operations','html','compatibility'}
    optional={'featuredPhoto','lifecycle','trash','visibility','scheduledAt'}
    if type(value) is not dict or not required<=set(value) or not set(value)<=required|optional:fail()
    if value['id']!='wp:'+str(session['post']) or value['source']!='wordpress' or type(value['sourceId']) is not int or value['sourceId']!=session['post'] or value['publicId']!=session['publicId'] or value['resource']!='stories.rescue' or value['category']!='rescue' or value['status']!='draft' or value['publicUrl'] is not None:fail()
    if type(value['version']) is not str or not SHA.fullmatch(value['version']):fail()
    ops=value['operations'];compat=value['compatibility']
    if type(ops) is not dict or set(ops)!={'view','create','edit','delete'} or any(type(v) is not bool for v in ops.values()) or not ops['view'] or not ops['edit']:fail()
    if type(compat) is not dict or set(compat)!={'editable','warnings'} or compat['editable'] is not True or type(compat['warnings']) is not list or any(type(v) is not str for v in compat['warnings']):fail()
    for key,limit in [('title',1200),('html',2*1024*1024)]:
        if type(value[key]) is not str or not value[key] or len(value[key].encode('utf-8'))>limit:fail()
    return value

class BasicPreview(HTMLParser):
    """Defense-in-depth for this text-only workflow, not an HTML grant/sanitizer."""
    TAGS={'p','br','strong','em','s','u','h2','h3','blockquote','ul','ol','li','table','thead','tbody','tr','td','th','figure','figcaption'}
    def __init__(self):super().__init__(convert_charrefs=True);self.stack=[]
    def handle_starttag(self,tag,attrs):
        if tag not in self.TAGS or len({k for k,v in attrs})!=len(attrs):fail()
        for key,value in attrs:
            if tag in ('td','th') and key in ('colspan','rowspan') and value is not None and re.fullmatch('[1-9][0-9]?',value):continue
            fail()
        if tag!='br':self.stack.append(tag)
    def handle_startendtag(self,tag,attrs):
        if tag!='br':fail()
        self.handle_starttag(tag,attrs)
    def handle_endtag(self,tag):
        if not self.stack or self.stack.pop()!=tag:fail()
    def handle_comment(self,_):fail()
    def handle_decl(self,_):fail()
    def handle_pi(self,_):fail()
    def unknown_decl(self,_):fail()

def checked_preview(value,current):
    if type(value) is not dict or set(value)!={'resource','id','version','title','html'}:fail()
    if any(value[k]!=current[k] for k in ('resource','id','version','title')):fail()
    if type(value['html']) is not str or len(value['html'].encode('utf-8'))>2*1024*1024:fail()
    parser=BasicPreview();parser.feed(value['html']);parser.close()
    if parser.stack:fail()

def checked_cleanup(value,run):
    if type(value) is not dict or set(value)!={'run','residual'} or value['run']!=run:fail()
    residual=value['residual']
    if type(residual) is not dict or set(residual)!=set(RESIDUAL) or any(type(n) is not int or n!=0 for n in residual.values()):fail()


def run_workflow(base,run,owned_session,*,client_factory,cleanup,mutation_id=None,now=None):
    """Exactly one draft POST. Required seams; never enables gates or provisions.

    client_factory(base, encoded_cookie) returns the existing HttpClient interface.
    cleanup(run) returns the CP61 run/residual subset after caller-owned cleanup.
    Both callbacks may have effects only when Root explicitly supplies executors.
    This module always reports actualHttpAcceptance/customerConservation false.
    """
    try:
        session=copy.deepcopy(owned_session)
        cookie=checked_session(base,run,session,time.time() if now is None else now)
        mutation=mutation_id if mutation_id is not None else str(uuid.uuid4())
        target(base,mutation)
        if not callable(client_factory) or not callable(cleanup):fail()
    except Exception:fail()
    result=None;failed=False
    try:
        client=client_factory(base,cookie)
        path='/api/cms/detail?resource=stories.rescue&id=wp%3A'+str(session['post'])
        initial=document(read_response(client.request(path)),session)
        title='nextcms_photo_'+run.replace('-','')+' draft'
        if initial['version']!=session['version'] or initial['title']!=title:fail()
        checked_preview({k:initial[k] for k in ('resource','id','version','title','html')},initial)
        payload={k:initial[k] for k in ('id','resource','version','title','html','category')}
        payload.update(title=title+' 검수 완료',intent='draft',mutationId=mutation)
        saved=document(read_response(client.request('/api/cms/save',body=payload)),session)
        if saved['version']==initial['version'] or saved['title']!=payload['title'] or saved['html']!=initial['html']:fail()
        if any(saved.get(k)!=initial.get(k) for k in ('author','createdAt','publishedAt','featuredPhoto','scheduledAt')):fail()
        reopened=document(read_response(client.request(path)),session)
        if reopened!=saved:fail()
        preview_input={k:reopened[k] for k in ('resource','version','title','html')}
        preview=read_response(client.request('/api/cms/content/wp%3A'+str(session['post'])+'/preview',body=preview_input),preview=True)
        checked_preview(preview,reopened)
        result={'run':run,'owner':'wp:'+str(session['post']),'publicId':session['publicId'],'initialVersion':initial['version'],'savedVersion':saved['version'],'mockWorkflowVerified':True,'mockCleanupVerified':True,'actualHttpAcceptance':False,'customerConservationVerified':False,'draftSaveRequests':1,'freshReopens':1,'privatePreviewRequests':1,'publishRequests':0,'provisioningRequests':0}
    except BaseException:failed=True
    finally:
        try:checked_cleanup(cleanup(run),run)
        except BaseException:failed=True
    if failed:fail()
    return result
