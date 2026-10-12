/* Personal permissions and client identities. No HTML or secrets are retained in status messages. */
(function(){
 'use strict';
 const OPS=['view','create','edit','delete'];
 const LABELS={view:'조회',create:'추가',edit:'수정',delete:'삭제'};
 const text=(value,max=100)=>typeof value==='string'?Array.from(value).slice(0,max).join(''):'';
 function applicable(resource,op){return !((['page','home'].includes(resource.type) && ['create','delete'].includes(op)) || (resource.type==='home' && op==='edit'));}
 function normalizePolicy(raw,catalog){
  const result={version:1,resources:{},accounts:{create:false,delete:false},donations:false};
  for(const resource of catalog){
   const ops={};for(const op of OPS)ops[op]=raw?.version===1 && raw.resources?.[resource.id]?.[op]===true && applicable(resource,op);
   if(!ops.view)for(const op of OPS)ops[op]=false;
   result.resources[resource.id]=ops;
  }
  if(raw?.version===1){for(const op of ['create','delete'])result.accounts[op]=raw.accounts?.[op]===true;result.donations=raw.donations===true;}
  return result;
 }
 function diffPolicy(before,after,catalog){
  const changes=[];
  for(const resource of catalog)for(const op of OPS){const from=before.resources[resource.id]?.[op]===true,to=after.resources[resource.id]?.[op]===true;if(from!==to)changes.push({label:resource.label+' · '+LABELS[op],from,to});}
  for(const op of ['create','delete'])if(before.accounts[op]!==after.accounts[op])changes.push({label:'클라이언트 계정 '+(op==='create'?'추가':'비활성'),from:before.accounts[op],to:after.accounts[op]});
  if(before.donations!==after.donations)changes.push({label:'후원 현황 조회',from:before.donations,to:after.donations});return changes;
 }
 function normalizeClients(raw){
  if(!Array.isArray(raw)||raw.length>1000)throw new Error('Invalid clients');const ids=new Set();
  return raw.map(client=>{
   if(!client||!Number.isSafeInteger(client.id)||client.id<=0||ids.has(client.id)||typeof client.disabled!=='boolean')throw new Error('Invalid client');ids.add(client.id);
   return {id:client.id,login:text(client.login,60),name:text(client.name,80),disabled:client.disabled,can_disable:client.can_disable===true,policy:client.policy,etag:text(client.etag,64)};
  });
 }
 function mount(root,doc,win){
  const $=selector=>root.querySelector(selector),make=(tag,value,className)=>{const node=doc.createElement(tag);if(value!==undefined)node.textContent=value;if(className)node.className=className;return node;};
  const mode=root.dataset.mode;let catalog=[],clients=[],selected=null,baseline=null,draft=null,operations={},busy=false,loadSequence=0,disableId=null;
  function message(value,error=false){$('#cp-message').textContent=value;$('#cp-message').classList.toggle('cp-error',error);}
  function apiUrl(path){const url=new URL(root.dataset.api,win.location.href);if(url.origin!==win.location.origin||url.username||url.password)throw new Error('Invalid API URL');
   if(url.searchParams.has('rest_route'))url.searchParams.set('rest_route',url.searchParams.get('rest_route').replace(/\/$/,'')+'/'+path);else url.pathname=url.pathname.replace(/\/$/,'')+'/'+path;return url.href;}
  async function request(path,method='GET',body){
   const headers={'X-WP-Nonce':root.dataset.nonce,Accept:'application/json'};if(body)headers['Content-Type']='application/json';
   const response=await win.fetch(apiUrl(path),{method,headers,credentials:'same-origin',cache:'no-store',body:body?JSON.stringify(body):undefined});
   if(!response.ok){const error=new Error('Request failed');error.status=response.status;throw error;}return response.json();
  }
  function friendly(error){return error.status===409?'다른 변경이 있거나 보호된 계정 조건에 해당합니다. 입력값은 유지했습니다. 새로고침 후 다시 확인해 주세요.':
   error.status===401||error.status===403?'현재 비밀번호·로그인·이 작업의 권한을 확인해 주세요.':error.status===400?'입력 항목과 허용된 업무 프로필을 확인해 주세요.':'요청을 완료하지 못했습니다. 잠시 후 다시 시도해 주세요.';}
  async function action(fn){if(busy)return;busy=true;root.setAttribute('aria-busy','true');root.inert=true;message('처리 중입니다.');
   try{await fn();}catch(error){message(friendly(error),true);}finally{busy=false;root.inert=false;root.removeAttribute('aria-busy');for(const input of root.querySelectorAll('input[type="password"]'))input.value='';}}
  function summary(){
   const box=$('#cp-policy-summary');box.replaceChildren();if(!baseline||!draft)return;
   const changes=diffPolicy(baseline,draft,catalog);box.appendChild(make('h3','저장할 변경 '+changes.length+'개'));
   if(changes.length){const list=box.appendChild(make('ul'));for(const change of changes)list.appendChild(make('li',change.label+' · '+(change.from?'허용':'거부')+' → '+(change.to?'허용':'거부')));}
   else box.appendChild(make('p','변경한 권한이 없습니다.'));
   $('#cp-policy-form button[type="submit"]').disabled=!changes.length;$('#cp-policy-confirm').checked=false;
  }
  function renderMatrix(){
   const body=$('#cp-matrix tbody');body.replaceChildren();if(!selected)return;
   baseline=normalizePolicy(selected.policy,catalog);draft=normalizePolicy(selected.policy,catalog);
   $('#cp-policy-password').value='';
   for(const [index,resource]of catalog.entries()){
    const row=body.appendChild(make('tr'));const label=row.appendChild(make('th',resource.label));label.scope='row';
    for(const op of OPS){const cell=row.appendChild(make('td'));if(!applicable(resource,op)){cell.textContent='해당 없음';continue;}
     const input=cell.appendChild(make('input'));input.type='checkbox';input.id='cp-'+index+'-'+op;input.dataset.resource=resource.id;input.dataset.operation=op;
     input.checked=draft.resources[resource.id][op];input.disabled=op!=='view'&&!draft.resources[resource.id].view;input.setAttribute('aria-label',resource.label+' '+LABELS[op]);
     input.addEventListener('change',()=>{
      draft.resources[resource.id][op]=input.checked;
      if(op==='view')for(const sibling of row.querySelectorAll('input'))if(sibling.dataset.operation!=='view'){sibling.disabled=!input.checked;if(!input.checked){sibling.checked=false;draft.resources[resource.id][sibling.dataset.operation]=false;}}
      summary();
     });
    }
   }
   for(const op of ['create','delete']){$('#cp-account-'+op).checked=draft.accounts[op];}
   $('#cp-donations').checked=draft.donations;summary();
  }
  function renderPermissions(){
   const select=$('#cp-client');select.replaceChildren();
   for(const client of clients){const option=select.appendChild(make('option',client.name+' ('+client.login+')'+(client.disabled?' · 비활성':'')));option.value=String(client.id);}
   selected=clients.find(client=>client.id===selected?.id)||clients[0]||null;
   $('#cp-policy-form').hidden=!selected;
   if(selected){select.value=String(selected.id);renderMatrix();}else message('권한을 설정할 클라이언트 계정이 없습니다.');
  }
  function renderAccounts(data){
   operations={create:data.operations?.create===true,delete:data.operations?.delete===true};const list=$('#cp-account-list');list.replaceChildren();
   for(const client of clients){const row=list.appendChild(make('article',undefined,'cp-account-row'));const identity=row.appendChild(make('div'));identity.appendChild(make('strong',client.name));identity.appendChild(make('p',client.login+' · '+(client.disabled?'비활성':'사용 중')));
    if(operations.delete&&client.can_disable&&!client.disabled){const button=row.appendChild(make('button','비활성'));button.type='button';button.className='cp-danger';button.addEventListener('click',()=>{
     disableId=client.id;$('#cp-disable-target').textContent=client.name+' ('+client.login+')';$('#cp-disable-confirm').checked=false;$('#cp-disable-password').value='';$('#cp-disable').hidden=false;$('#cp-disable-password').focus();});}
   }
   if(!clients.length)list.appendChild(make('p','클라이언트 계정이 없습니다.'));
   $('#cp-create').hidden=!operations.create;const profiles=$('#cp-profile');profiles.replaceChildren();
   for(const profile of Array.isArray(data.profiles)?data.profiles:[])if(profile.id==='minimal'){const option=profiles.appendChild(make('option',text(profile.label,120)));option.value='minimal';}
   $('#cp-disable').hidden=true;disableId=null;
  }
  async function load(){
   const seq=++loadSequence;message('허용된 계정 정보를 불러오는 중입니다.');$('#cp-policy').hidden=true;$('#cp-accounts').hidden=true;
   try{
    const data=await request(mode==='permissions'?'client-permissions':'client-accounts');if(seq!==loadSequence)return;clients=normalizeClients(data.clients);
    if(mode==='permissions'){
     if(!Array.isArray(data.resources)||data.resources.length>50)throw new Error('Invalid resource catalog');
     catalog=data.resources.map(resource=>({id:text(resource.id,80),label:text(resource.label,80),type:text(resource.type,30)}));
     renderPermissions();$('#cp-policy').hidden=false;message('변경 전후를 확인한 뒤 현재 개발자 비밀번호로 저장하세요.');
    }else{renderAccounts(data);$('#cp-accounts').hidden=false;message('위임받은 계정 작업만 표시됩니다. 개발자 계정과 작성 콘텐츠는 변경하지 않습니다.');}
   }catch(error){if(seq===loadSequence){clients=[];catalog=[];selected=null;baseline=null;draft=null;$('#cp-account-list').replaceChildren();$('#cp-matrix tbody').replaceChildren();message(friendly(error),true);}}
  }
  $('#cp-client').addEventListener('change',()=>{selected=clients.find(client=>client.id===Number($('#cp-client').value));renderMatrix();});
  for(const op of ['create','delete'])$('#cp-account-'+op).addEventListener('change',()=>{if(!draft)return;draft.accounts[op]=$('#cp-account-'+op).checked;summary();});
  $('#cp-donations').addEventListener('change',()=>{if(!draft)return;draft.donations=$('#cp-donations').checked;summary();});
  $('#cp-policy-form').addEventListener('submit',event=>{event.preventDefault();if(!selected||!draft||!$('#cp-policy-confirm').checked)return;
   action(async()=>{const result=await request('client-permissions/'+selected.id,'POST',{policy:draft,etag:selected.etag,current_password:$('#cp-policy-password').value});
    selected.policy=result.policy;selected.etag=result.etag;renderMatrix();message('선택한 관리자의 메뉴 권한을 저장했습니다. 기존 로그인에도 바로 적용됩니다.');});});
  $('#cp-create').addEventListener('submit',event=>{event.preventDefault();if(!operations.create)return;
   action(async()=>{const result=await request('client-accounts','POST',{login:$('#cp-login').value,email:$('#cp-email').value,display_name:$('#cp-name').value,profile:$('#cp-profile').value,current_password:$('#cp-create-password').value});
    for(const id of ['cp-login','cp-email','cp-name'])$('#'+id).value='';await load();message(result.invitation_requested?'최소 권한 계정을 생성하고 초대 메일 발송을 요청했습니다. 개발자가 메뉴 권한을 지정해야 합니다.':'계정은 생성했습니다. 초대 메일 요청을 완료하지 못했으므로 개발자에게 확인해 주세요.');});});
  $('#cp-disable').addEventListener('submit',event=>{event.preventDefault();if(!operations.delete||!disableId||!$('#cp-disable-confirm').checked)return;
   action(async()=>{await request('client-accounts/'+disableId,'DELETE',{current_password:$('#cp-disable-password').value});await load();message('계정의 로그인과 기존 인증을 차단했습니다. 글과 사진은 보존했습니다.');});});
  $('#cp-disable-cancel').addEventListener('click',()=>{$('#cp-disable').hidden=true;$('#cp-disable-password').value='';disableId=null;});
  $('#cp-refresh').addEventListener('click',()=>{if(!busy)load();});load();
 }
 if(typeof module==='object'&&module.exports)module.exports={normalizePolicy,diffPolicy,normalizeClients,mount};
 else if(typeof document!=='undefined'){const root=document.querySelector('#weact-client-permissions');if(root)mount(root,document,window);}
})();
