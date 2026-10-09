(() => {
  'use strict';
  const cfg = window.WEACTAdmin, root = document.querySelector('#weact-admin');
  if (!cfg || !root) return;
  // WordPress chrome must keep its visible toggle text in its accessible name.
  const collapse = document.querySelector('#collapse-button');
  if (collapse) {
    const syncCollapseLabel = () => {
      const label = collapse.querySelector('.collapse-button-label');
      const name = collapse.getAttribute('aria-label');
      if (label && name) label.textContent = name;
    };
    syncCollapseLabel();
    new MutationObserver(syncCollapseLabel).observe(collapse, {attributes:true, attributeFilter:['aria-label']});
  }
  const ops = Object.assign({view:true,create:true,edit:true,delete:true}, cfg.operations || {});
  const $ = s => root.querySelector(s), form = $('#wa-form');
  const axes = ['protection_status','adoption_status','application_status','publication_status'];
  const labels = {in_care:'보호 중',deceased:'사망',available:'가족 기다리는 중',adopted:'입양 완료',open:'접수 중',under_review:'심사 중',closed:'닫힘',draft:'초안',published:'공개',hidden:'숨김',archived:'보관'};
  const defaults = {is_hall_of_fame:'0',species_code:'dog',sex:'unknown',neuter_status:'unknown',birth_precision:'unknown',protection_status:'in_care',adoption_status:'available',application_status:'closed',publication_status:'draft'};
  let record = null, photos = [], dirty = false, galleryDirty = false, busy = false, offset = 0, listSequence = 0;
  const objectUrls = new Set();
  function el(tag, text, className) { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; }
  function message(text, error = false) { $('#wa-message').textContent = text; $('#wa-message').classList.toggle('wa-error', error); }
  function updateDirty() { $('#wa-dirty').textContent = dirty || galleryDirty ? '저장하지 않은 변경' : ''; }
  function markDirty() { dirty = true; updateDirty(); }
  function markGalleryDirty() { galleryDirty = true; updateDirty(); }
  function clean() { dirty = false; updateDirty(); }
  function apiUrl(path, query = {}) { const u = new URL(cfg.api); if (u.searchParams.has('rest_route')) u.searchParams.set('rest_route',u.searchParams.get('rest_route').replace(/\/$/,'')+'/'+path); else u.pathname=u.pathname.replace(/\/$/,'')+'/'+path; for(const [key,value] of Object.entries(query))u.searchParams.set(key,value); return u; }
  function friendly(error) {
    const text = error.message || '요청에 실패했습니다.';
    if(error.status===409)return '다른 사람이 먼저 수정했습니다. 입력값은 유지했습니다. 새로고침하여 최신 기록을 확인한 뒤 다시 저장해 주세요.';
    if(error.status===401 || error.status===403)return '로그인이 만료되었거나 접근 권한이 없습니다. 입력값을 복사한 후 다시 로그인해 주세요.';
    const hints = {'Up to three video links are allowed':'영상은 최대 3개까지 연결할 수 있습니다.','Invalid video URL':'YouTube·Vimeo 영상 주소를 확인해 주세요.','Video URL must use HTTPS':'영상 주소는 HTTPS 링크를 입력해 주세요.','Only YouTube or Vimeo video links are allowed':'YouTube·Vimeo 영상 링크를 입력해 주세요.','Duplicate video link':'같은 영상은 한 번만 연결해 주세요.','Video label must be at most 255 characters':'영상 설명은 255자 이내로 입력해 주세요.','State change reason required':'상태를 바꾸려면 변경 사유를 입력해 주세요.','Gallery must finish processing and rights review before publishing':'사진 변환과 사용 권리 확인을 마친 뒤 공개해 주세요.','Birthday precision requires birthday':'생년월일과 생일 정확도를 함께 입력해 주세요.','Partial birthday must use canonical first day':'연도만 알면 1월 1일, 월까지만 알면 1일을 입력해 주세요.','Observed age requires observation date':'관찰 나이와 나이 관찰일을 함께 입력해 주세요.','Weight must be positive kg':'몸무게는 0보다 큰 kg 값으로 입력해 주세요.','Create a draft before changing state':'먼저 비공개 초안을 저장해 주세요.','Application URL must use HTTPS':'신청 링크는 https://로 시작해야 합니다.'};
    if(hints[text])return hints[text];
    if(text.startsWith('Invalid or future '))return '날짜를 확인해 주세요. 오늘 이후의 날짜는 입력할 수 없습니다.';
    if(text==='State change reason must be at most 500 characters')return '변경 사유는 500자 이내로 입력해 주세요.';
    if(text.startsWith('Invalid '))return '입력값의 형식과 길이를 확인해 주세요.';
    return text;
  }
  function focusError(error) {
    let key=Object.keys(form.elements).find(key=>error.message?.endsWith(' '+key));
    if(error.message?.includes('reason'))key='reason';
    if(error.message?.startsWith('Weight '))key='weight_kg';
    if(error.message?.includes('Birthday') || error.message?.includes('birthday'))key='birth_date';
    if(error.message?.includes('Observed age'))key='age_observed_months';
    const field=key ? form.elements[key] : null;
    if(field){field.setAttribute('aria-invalid','true');field.setAttribute('aria-describedby','wa-message');field.focus();}
  }
  async function request(path, method='GET', body=null, query={}) {
    const headers = {'X-WP-Nonce':cfg.nonce};
    if(body!==null)headers['Content-Type']='application/json';
    const response = await fetch(apiUrl(path,query),{method,headers,credentials:'same-origin',cache:'no-store',body:body===null?undefined:JSON.stringify(body)});
    const data = await response.json();
    if(!response.ok){const error=new Error(data.message || '요청에 실패했습니다.');error.status=response.status;throw error;}
    return data;
  }
  async function action(fn) {
    if(busy)return;busy=true;root.setAttribute('aria-busy','true');message('처리 중…');
    root.querySelectorAll('button').forEach(b=>b.disabled=true);
    let failure;
    try { const pending=fn();form.inert=true;await pending; } catch(error) { failure=error;message(friendly(error),true); }
    finally { busy=false;form.inert=false;root.removeAttribute('aria-busy');root.querySelectorAll('button').forEach(b=>b.disabled=false);if($('#wa-message').textContent==='처리 중…')message('');if(failure)focusError(failure); }
  }
  function releaseUrls() { for(const u of objectUrls)URL.revokeObjectURL(u);objectUrls.clear(); }
  function editor(data) {
    releaseUrls();record=data;photos=[...(data?.gallery || []),...(data?.pending_uploads || [])];galleryDirty=!!data?.pending_uploads?.length;form.reset();
    for(const input of form.querySelectorAll('[name]')){
      const video=input.name.match(/^video_(url|label)_([0-2])$/);
      input.value=video ? data?.videos?.[Number(video[2])]?.[video[1]] ?? '' : input.name==='is_hall_of_fame' ? (data?.is_hall_of_fame ? '1' : '0') : data?.[input.name] ?? defaults[input.name] ?? '';
    }
    // State changes always follow the first draft save; edits need the edit op.
    for(const axis of axes)if(form.elements[axis])form.elements[axis].disabled=!data || !ops.edit;
    const saveBtn=$('#wa-save');
    if(saveBtn){saveBtn.hidden=!!data && !ops.edit;saveBtn.textContent=data?'저장':'등록';}
    $('#wa-editor-title').textContent=data?.name || '새 개체 등록';
    $('#wa-saved-state').textContent=data ? labels[data.publication_status]+' · 저장된 기록' : '새 기록 · 비공개 초안';
    $('#wa-list').hidden=true;$('#wa-editor').hidden=false;clean();message(galleryDirty?'저장하지 않은 업로드 사진을 복구했습니다. 처리와 권리를 확인한 뒤 사진 목록을 저장해 주세요.':'');renderGallery();history();
  }
  function navigate(uuid) { const u=new URL(location.href);if(uuid)u.searchParams.set('animal',uuid);else u.searchParams.delete('animal');historyReplace(u); }
  function historyReplace(url) { window.history.replaceState({},'',url); }
  async function load(uuid) { const data=await request('manage/animals/'+uuid);editor(data);navigate(uuid); }
  async function list(append=false) {
    const sequence=++listSequence;if(!append)offset=0;
    const data=await request('manage/animals','GET',null,{q:$('#wa-query').value,offset,public_tab:$('#wa-public-tab')?.value || ''});
    if(sequence!==listSequence)return;
    if(!append)$('#wa-records').replaceChildren();
    for(const row of data.items){
      const card=el('article',undefined,'wa-record');card.append(el('h2',row.name));
      const badges=el('div',undefined,'wa-badges');for(const axis of axes)badges.append(el('span',labels[row[axis]] || row[axis],'wa-badge'));card.append(badges);
      if(ops.edit){const button=el('button','편집');button.type='button';button.addEventListener('click',()=>action(()=>load(row.public_id)));card.append(button);}$('#wa-records').append(card);
    }
    if(!data.items.length && !append)$('#wa-records').append(el('p',ops.create?'검색 결과가 없습니다. 새 개체를 등록할 수 있습니다.':'검색 결과가 없습니다.'));
    offset+=data.items.length;$('#wa-more').hidden=!data.has_more;
  }
  function inputData() {
    if(!form.reportValidity())throw new Error('표시된 필수 입력과 형식을 확인해 주세요.');
    const data={};for(const input of form.querySelectorAll('[name]')){
      if(input.name==='reason' || input.name.startsWith('video_'))continue;const value=input.value.trim();data[input.name]=value || null;
      if(input.name==='is_hall_of_fame')data[input.name]=value==='1';
      if(input.name==='age_observed_months')data[input.name]=value ? Number(value) : null;
      if(input.name==='weight_kg')data[input.name]=value ? Number(value) : null;
    }
    let hasVideoFields=false;data.videos=[];
    for(let i=0;i<3;i++){
      const urlEl=form.elements['video_url_'+i], labelEl=form.elements['video_label_'+i];
      if(!urlEl || !labelEl)continue;
      hasVideoFields=true;
      const url=urlEl.value.trim(), label=labelEl.value.trim();
      if(url)data.videos.push({url,label});else if(label)throw new Error('영상 설명을 입력했다면 영상 링크도 입력해 주세요.');
    }
    if(!hasVideoFields)delete data.videos;
    return data;
  }
  async function save(mode='save') {
    const data=inputData();
    if(!record)Object.assign(data,{protection_status:'in_care',adoption_status:'available',application_status:'closed',publication_status:'draft'});
    if(mode==='draft')data.publication_status='draft';
    const reason=(form.elements.reason?.value ?? '').trim() || (mode==='draft'?'임시 저장':'');
    const creating=!record;
    // Attach new photos while the saved record is still private. Publishing must
    // validate the complete gallery, including photos selected in this session.
    if(record && galleryDirty)await saveGallery();
    const result=await request('manage/animals'+(record?'/'+record.public_id:''),'POST',{animal:data,expected_version:record?.version ?? null,reason});
    record=result;navigate(result.public_id);clean();$('#wa-editor-title').textContent=result.name;$('#wa-saved-state').textContent=labels[result.publication_status]+' · 저장 완료';
    for(const axis of axes)if(form.elements[axis]){form.elements[axis].disabled=false;form.elements[axis].value=result[axis];}
    if(form.elements.reason)form.elements.reason.value='';
    if(creating && !ops.edit){
      message('등록했습니다. 사진과 공개 상태는 편집 권한이 있는 관리자가 이어서 확인합니다.');
      setTimeout(()=>{location.href=cfg.workspace;},1200);
      return result;
    }
    if(galleryDirty)await saveGallery();else {photos=(await request('manage/animals/'+record.public_id)).gallery;renderGallery();}
    await history();message('저장했습니다.');return result;
  }
  function privateUrl(value) { const u=new URL(value,location.origin);u.searchParams.set('_wpnonce',cfg.nonce);return u.href; }
  function renderGallery() {
    const host=$('#wa-gallery');if(!host)return;host.replaceChildren();
    photos.forEach((photo,index)=>{
      const item=el('li',undefined,'wa-photo');item.draggable=true;item.dataset.index=index;
      if(photo.url){const image=el('img');image.src=photo.url.startsWith('blob:')?photo.url:privateUrl(photo.url);image.alt=photo.alt || '';item.append(image);}else item.append(el('span','사진 처리 중'));
      const info=el('div');info.append(el('strong',(index===0?'대표 사진 · ':'사진 '+(index+1)+' · ')+(photo.processing_status==='ready'?'처리 완료':'처리 대기')));
      const altLabel=el('label','사진 설명');const alt=el('input');alt.value=photo.alt || '';alt.maxLength=500;alt.addEventListener('input',()=>{photo.alt=alt.value;markGalleryDirty();});altLabel.append(alt);info.append(altLabel);
      const rights=el('label','사용 권리');const select=el('select');select.setAttribute('aria-label','사진 '+(index+1)+' 사용 권리');
      for(const [value,text] of Object.entries({pending:'확인 대기',self_created:'직접 촬영 / 제작',authorized:'사용 허가 확인',rejected:'사용 불가'})){const option=el('option',text);option.value=value;select.append(option);}select.value=photo.rights_status;rights.append(select);info.append(rights);
      const evidence=el('input');evidence.placeholder='촬영자·허가 근거';evidence.setAttribute('aria-label','사진 '+(index+1)+' 권리 근거');evidence.value=photo.rights_evidence || '';info.append(evidence);
      const tools=el('div',undefined,'wa-tools');
      function button(text,fn){const b=el('button',text);b.type='button';b.addEventListener('click',fn);tools.append(b);}
      if(photo.processing_status!=='ready')button('처리 다시 시도',()=>action(async()=>{const ready=await request('manage/media/'+photo.public_id+'/process','POST');Object.assign(photo,ready);const latest=await request('manage/animals/'+record.public_id);const refreshed=[...latest.gallery,...latest.pending_uploads].find(p=>p.public_id===photo.public_id);if(refreshed)Object.assign(photo,refreshed);markGalleryDirty();renderGallery();message('사진 처리를 완료했습니다. 사진 목록을 저장해 주세요.');}));
      button('권리 확인 저장',()=>action(async()=>{if(!evidence.value.trim())throw new Error('촬영자 또는 사용 허가 근거를 입력해 주세요.');const result=await request('manage/media/'+photo.public_id+'/rights','POST',{status:select.value,evidence:evidence.value.trim()});photo.rights_status=result.rights_status;photo.rights_evidence=evidence.value;message('사진 사용 권리를 저장했습니다.');}));
      button('위로',()=>move(index,index-1));button('아래로',()=>move(index,index+1));button('목록에서 제거',()=>{photos.splice(index,1);markGalleryDirty();renderGallery();});
      item.addEventListener('dragstart',e=>e.dataTransfer.setData('text/plain',String(index)));item.addEventListener('dragover',e=>e.preventDefault());item.addEventListener('drop',e=>{e.preventDefault();const from=Number(e.dataTransfer.getData('text/plain'));if(Number.isInteger(from))move(from,index);});
      info.append(tools);item.append(info);host.append(item);
    });
  }
  function move(from,to){if(busy || from<0 || from>=photos.length || to<0 || to>=photos.length)return;const [photo]=photos.splice(from,1);photos.splice(to,0,photo);markGalleryDirty();renderGallery();}
  async function saveGallery(){
    if(!record)throw new Error('먼저 개체의 비공개 초안을 저장해 주세요.');
    const next=await request('manage/animals/'+record.public_id+'/gallery','PUT',{expected_version:record.version,photos:photos.map(p=>({public_id:p.public_id,alt:p.alt || ''}))});
    record=next;galleryDirty=false;photos=(await request('manage/animals/'+record.public_id)).gallery;renderGallery();updateDirty();message('사진 순서와 설명을 저장했습니다.');
  }
  function uploadRequest(file,key,progress){return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open('POST',apiUrl('manage/uploads/'+record.public_id));xhr.setRequestHeader('X-WP-Nonce',cfg.nonce);xhr.setRequestHeader('X-Weact-Retry-Key',key);xhr.timeout=120000;
    xhr.upload.onprogress=e=>{if(e.lengthComputable)progress.value=Math.round(e.loaded/e.total*100);};
    xhr.onload=()=>{let data;try{data=JSON.parse(xhr.responseText);}catch{reject(new Error('업로드 응답을 확인할 수 없습니다. 다시 시도해 주세요.'));return;}if(xhr.status>=200 && xhr.status<300)resolve(data);else {const error=new Error(data.message || '업로드 실패');error.status=xhr.status;reject(error);}};
    xhr.onerror=xhr.ontimeout=()=>reject(new Error('업로드 연결에 실패했습니다. 같은 파일을 다시 시도해 주세요.'));
    const body=new FormData();body.append('file',file);xhr.send(body);
  });}
  async function upload(files){
    if(!record)throw new Error('사진을 올리기 전에 비공개 초안을 저장해 주세요.');
    if(photos.length+files.length>40)throw new Error('개체당 사진은 최대 40장입니다.');
    for(const file of files){
      const panel=el('div',undefined,'wa-upload'), status=el('span',file.name+' · 업로드 중'), progress=el('progress');progress.max=100;progress.value=0;panel.append(status,progress);$('#wa-uploads').append(panel);
      const key=crypto.randomUUID();let asset=null;
      async function attempt(){
        try{
          if(photos.length>=40 && !photos.some(p=>p.public_id===asset?.public_id))throw new Error('개체당 사진은 최대 40장입니다.');
          if(!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>20*1024*1024)throw new Error('JPEG·PNG·WebP 파일을 20MB 이하로 선택해 주세요.');
          if(!asset)asset=await uploadRequest(file,key,progress);
          status.textContent=file.name+' · 사진 변환 중';asset=await request('manage/media/'+asset.public_id+'/process','POST');
          if(!photos.some(p=>p.public_id===asset.public_id)){const url=URL.createObjectURL(file);objectUrls.add(url);photos.push({...asset,url,alt:''});}
          markGalleryDirty();renderGallery();status.textContent=file.name+' · 처리 완료. 권리를 확인하고 사진 순서를 저장해 주세요.';progress.value=100;
        }catch(error){status.textContent=file.name+' · '+friendly(error);const retry=el('button','다시 시도');retry.type='button';retry.addEventListener('click',()=>action(async()=>{retry.remove();await attempt();}));panel.append(retry);}
      }
      await attempt();
    }
  }
  async function history(){const target=$('#wa-history');if(!target)return;target.replaceChildren();if(!record)return;const id=record.public_id;const entries=await request('manage/animals/'+id+'/history');if(record?.public_id!==id)return;for(const entry of entries)target.append(el('li',(labels[entry.old_value] || entry.old_value)+' → '+(labels[entry.new_value] || entry.new_value)+' · '+entry.reason+' · '+entry.occurred_at+' UTC'));if(!entries.length)target.append(el('li','아직 상태 변경 이력이 없습니다.'));}
  async function preview(){
    if(dirty || galleryDirty || !record)await save();
    const data=await request('manage/animals/'+record.public_id+'/preview');$('#wa-preview-title').textContent=data.name;const target=$('#wa-preview-body');target.replaceChildren();
    for(const photo of data.gallery){if(photo.url){const img=el('img',undefined,'wa-preview-photo');img.src=privateUrl(photo.url);img.alt=photo.alt || '';target.append(img);}}
    target.append(el('p',[{dog:'개',cat:'고양이',rabbit:'토끼',goat:'염소'}[data.species_code],data.weight_kg?data.weight_kg+'kg':null,labels[data.adoption_status]].filter(Boolean).join(' · ')));
    for(const [key,title] of Object.entries({rescue_background:'구조 배경',health_text:'건강 상태',personality_text:'성격',care_notes:'돌봄 안내'}))if(data[key]){target.append(el('h3',title),el('p',data[key],'wa-preview-text'));}
    for(const video of data.videos || []){
      target.append(el('h3',video.label));
      const link=el('a','영상 원래 사이트에서 확인 ↗');link.href=video.url;link.target='_blank';link.rel='noopener noreferrer';target.append(link);
    }
    $('#wa-preview-dialog').showModal();
  }
  form.addEventListener('input',e=>{if(e.target.name){e.target.removeAttribute('aria-invalid');e.target.removeAttribute('aria-describedby');markDirty();}});form.addEventListener('change',e=>{if(e.target.name)markDirty();});
  form.addEventListener('submit',e=>{e.preventDefault();action(()=>save());});
  $('#wa-draft')?.addEventListener('click',()=>action(()=>save('draft')));$('#wa-preview')?.addEventListener('click',()=>action(preview));
  $('#wa-preview-close')?.addEventListener('click',()=>$('#wa-preview-dialog')?.close());
  $('#wa-new')?.addEventListener('click',()=>{if(!busy && ops.create && (!(dirty || galleryDirty) || confirm('저장하지 않은 변경을 버리고 새 기록을 만들까요?'))){editor(null);navigate(null);}});
  $('#wa-back')?.addEventListener('click',()=>{if(!(dirty || galleryDirty) || confirm('저장하지 않은 변경을 버리고 목록으로 돌아갈까요?'))action(async()=>{$('#wa-editor').hidden=true;$('#wa-list').hidden=false;clean();galleryDirty=false;navigate(null);await list();});});
  $('#wa-search')?.addEventListener('submit',e=>{e.preventDefault();action(()=>list());});$('#wa-more')?.addEventListener('click',()=>action(()=>list(true)));
  $('#wa-public-tab')?.addEventListener('change',()=>action(()=>list()));
  $('#wa-gallery-save')?.addEventListener('click',()=>action(saveGallery));
  $('#wa-files')?.addEventListener('change',e=>{const files=[...e.target.files];e.target.value='';action(()=>upload(files));});
  const drop=$('#wa-drop');
  if(drop){drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('wa-drag');});drop.addEventListener('dragleave',()=>drop.classList.remove('wa-drag'));drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('wa-drag');action(()=>upload([...e.dataTransfer.files]));});}
  window.addEventListener('beforeunload',e=>{if(dirty || galleryDirty || busy){e.preventDefault();e.returnValue='';}});
  action(async()=>{const uuid=new URL(location.href).searchParams.get('animal');if(uuid && /^[0-9a-f-]{36}$/i.test(uuid))await load(uuid);else await list();});
})();
