/* Scoped client workspace. Content values always go through textContent. */
(function () {
  'use strict';
  const RESOURCE_IDS = new Set(['home','about','adopt','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report','volunteer','donate']);
  const SORTS = new Set(['modified_desc','modified_asc','title_asc','title_desc']);
  const STATUSES = new Set(['','publish','draft','pending','private','future','trash','published','hidden']);
  const PUBLIC_TABS=new Set(['','available','preparing','adopted','honorary']);
  const PUBLIC_LABELS={available:'가족을 기다려요',preparing:'만남을 준비해요',adopted:'가족을 만났어요',honorary:'명예의 전당'};
  const ANIMAL_FILTERS={protection:new Set(['','in_care','deceased']),adoption:new Set(['','available','adopted']),application:new Set(['','open','under_review','closed'])};
  const STATUS_LABELS = {publish:'공개',published:'공개',hidden:'숨김',draft:'임시저장',pending:'검토 중',private:'비공개',future:'예약',trash:'휴지통',archived:'보관',
    in_care:'보호 중',deceased:'사망',available:'입양 모집 중',adopted:'입양 완료',open:'접수 중',under_review:'심사 중',closed:'접수 닫힘'};
  const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const text = (value, length=200) => typeof value === 'string' ? Array.from(value).slice(0,length).join('') : '';
  const integer = value => Number.isSafeInteger(value) && value > 0;
  function safeUrl(value, home) {
    if (typeof value !== 'string' || value.length>2048 || /[\u0000-\u0020\u007f]/.test(value)) return null;
    try {
      const url=new URL(value,home), base=new URL(home);
      return ['https:','http:'].includes(url.protocol) && url.origin===base.origin && !url.username && !url.password && !url.hash ? url.href : null;
    } catch (_) { return null; }
  }
  function normalizeResources(data,home) {
    if (!Array.isArray(data) || data.length>20) return [];
    const counts=new Map();data.forEach(r=>counts.set(r?.id,(counts.get(r?.id)||0)+1));
    return data.flatMap(resource=>{
      if (!resource || !RESOURCE_IDS.has(resource.id) || counts.get(resource.id)!==1 || resource.operations?.view!==true) return [];
      const operations={};for(const key of ['view','create','edit','delete'])operations[key]=resource.operations[key]===true;
      let type=resource.type;
      if(resource.id==='home')type=resource.type==='page'?'page':'landing';
      else if(resource.id==='adopt')type='animals';
      else if(resource.id.startsWith('stories.') && resource.id!=='stories.intro')type='collection';
      else type='page';
      if(type==='landing'){operations.create=false;operations.edit=false;operations.delete=false;}
      if(type==='page'){operations.create=false;operations.delete=false;}
      return [{id:resource.id,label:text(resource.label),type,operations,public_url:safeUrl(resource.public_url,home),
        edit_url:operations.edit?safeUrl(resource.edit_url,home):null,
        create_url:operations.create?safeUrl(resource.create_url,home):null,
        management_url:safeUrl(resource.management_url,home),description:text(resource.description,500)}];
    });
  }
  function normalizeItems(data,home) {
    if(!data || !Array.isArray(data.items) || data.items.length>100 || !Number.isSafeInteger(data.total) || data.total<0 ||
       !integer(data.page) || !integer(data.per_page) || data.per_page>100 || data.items.length>data.per_page || data.items.length>data.total)throw new Error('Invalid grid response');
    const ids=new Set();
    const items=data.items.map(item=>{
      if(!item || !(integer(item.id) || (typeof item.id==='string' && UUID.test(item.id))) || ids.has(String(item.id)) || typeof item.title!=='string')throw new Error('Invalid grid row');
      ids.add(String(item.id));
      return {id:item.id,title:text(item.title),label:text(item.label,80),status:text(item.status,20),modified_at:text(item.modified_at,40),author:text(item.author,80),
        protection_status:text(item.protection_status,30),adoption_status:text(item.adoption_status,30),application_status:text(item.application_status,30),
        actions:{edit:item.actions?.edit===true,view:item.actions?.view===true},
        edit_url:item.actions?.edit===true?safeUrl(item.edit_url,home):null,
        public_url:item.actions?.view===true?safeUrl(item.public_url,home):null};
    });
    return {items,total:data.total,page:data.page,per_page:data.per_page,has_more:data.has_more===true};
  }
  function readState(url) {
    const params=new URL(url).searchParams;
    const rawPage=params.get('cw_page')||'1';
    const resource=RESOURCE_IDS.has(params.get('cw_resource'))?params.get('cw_resource'):'';
    const publicTab=resource==='adopt' && PUBLIC_TABS.has(params.get('cw_public_tab'))?params.get('cw_public_tab'):'';
    return {resource,publicTab,q:text(params.get('cw_q'),120),
      status:STATUSES.has(params.get('cw_status'))?params.get('cw_status'):'',
      sort:publicTab?'title_asc':resource!=='adopt' && SORTS.has(params.get('cw_sort'))?params.get('cw_sort'):'modified_desc',
      protection:ANIMAL_FILTERS.protection.has(params.get('cw_protection'))?params.get('cw_protection'):'',
      adoption:ANIMAL_FILTERS.adoption.has(params.get('cw_adoption'))?params.get('cw_adoption'):'',
      application:ANIMAL_FILTERS.application.has(params.get('cw_application'))?params.get('cw_application'):'',
      page:/^[1-9]\d{0,3}$/.test(rawPage)?Number(rawPage):1};
  }
  function createGrid(core,items,meta) {
    const animal=meta.resource_type==='animals';
    const columns=[{accessorKey:'title',header:animal?'이름':'제목'},{accessorKey:'label',header:animal?'종':'공개 위치 / 분류'}];
    if(animal)for(const [key,label]of [['protection_status','보호 상태'],['adoption_status','입양 상태'],['application_status','신청 상태']])columns.push({accessorKey:key,header:label});
    columns.push({accessorKey:'status',header:'공개 상태'},{accessorKey:'modified_at',header:'수정일'},{id:'actions',header:'작업',accessorFn:row=>row.actions});
    const table=core.createTable({data:items,columns,getCoreRowModel:core.getCoreRowModel(),getRowId:row=>String(row.id),
    state:{pagination:{pageIndex:meta.page-1,pageSize:meta.per_page},
      sorting:[{id:(meta.sort||'modified_desc').startsWith('title')?'title':'modified_at',desc:!(meta.sort||'modified_desc').endsWith('asc')}],columnFilters:[]},
    onStateChange:()=>{},renderFallbackValue:'',manualPagination:true,manualSorting:true,manualFiltering:true,
    rowCount:meta.total,autoResetPageIndex:false});
    table.setOptions(previous=>({...previous,state:{...table.initialState,...previous.state}}));
    return table;
  }

  function mount(root,doc,win,core) {
    const $=selector=>root.querySelector(selector), home=root.dataset.home;
    const make=(tag,value,className)=>{const node=doc.createElement(tag);if(value!==undefined)node.textContent=value;if(className)node.className=className;return node;};
    let resources=[],dashboard={},state=readState(win.location.href),sequence=0,controller=null,metadata=null,workspaceSequence=0;
    const message=(value,error=false)=>{const node=$('#cw-message');node.textContent=value;node.classList.toggle('cw-error',error);};
    function apiUrl(path,params={}) {
      const url=new URL(root.dataset.api,home);
      if(url.origin!==new URL(home).origin || url.username || url.password)throw new Error('Invalid API URL');
      if(url.searchParams.has('rest_route'))url.searchParams.set('rest_route',url.searchParams.get('rest_route').replace(/\/$/,'')+'/'+path);
      else url.pathname=url.pathname.replace(/\/$/,'')+'/'+path;
      for(const [key,value]of Object.entries(params))url.searchParams.set(key,String(value));
      return url.href;
    }
    async function request(path,params={},signal) {
      const response=await win.fetch(apiUrl(path,params),{credentials:'same-origin',cache:'no-store',signal,headers:{'X-WP-Nonce':root.dataset.nonce,Accept:'application/json'}});
      if(!response.ok){const error=new Error('Workspace unavailable');error.status=response.status;throw error;}
      return response.json();
    }
    function link(container,label,url,className='cw-button cw-secondary') {
      const safe=safeUrl(url,home);if(!safe)return;
      const node=container.appendChild(make('a',label,className));node.href=safe;
    }
    function persist(replace=false) {
      const url=new URL(win.location.href);
      for(const key of ['resource','q','status','sort','page','protection','adoption','application']){
        const value=state[key];const param='cw_'+key;
        if(value && !(key==='page' && value===1) && !(key==='sort' && value==='modified_desc'))url.searchParams.set(param,String(value));else url.searchParams.delete(param);
      }
      if(state.publicTab)url.searchParams.set('cw_public_tab',state.publicTab);else url.searchParams.delete('cw_public_tab');
      win.history[replace?'replaceState':'pushState']({},'',url.href);
    }
    function renderNav() {
      const nav=$('#cw-resource-nav');nav.replaceChildren();
      const dashboardButton=nav.appendChild(make('button','업무 현황','cw-menu'));dashboardButton.type='button';
      if(!state.resource)dashboardButton.setAttribute('aria-current','page');
      dashboardButton.addEventListener('click',()=>select(''));
      let activityLabel=false;
      for(const resource of resources){
        if(resource.id.startsWith('stories.') && !activityLabel){nav.appendChild(make('p','우리의 활동','cw-menu-group'));activityLabel=true;}
        const button=nav.appendChild(make('button',resource.label,'cw-menu'+(resource.id.startsWith('stories.')?' cw-menu-child':'')));
        button.type='button';button.dataset.resource=resource.id;button.dataset.weactResource=resource.id;
        if(state.resource===resource.id)button.setAttribute('aria-current','page');
        button.addEventListener('click',()=>select(resource.id));
      }
    }
    function renderDashboard() {
      const target=$('#cw-dashboard-cards');target.replaceChildren();
      const cards=Array.isArray(dashboard.cards)?dashboard.cards.slice(0,12):[];
      for(const card of cards){
        if(!card || typeof card.label!=='string')continue;
        const panel=target.appendChild(make('article',undefined,'cw-dashboard-card'));panel.appendChild(make('h3',text(card.label,80)));
        const statuses={ready:'',unconnected:'미연동',unavailable:'조회할 수 없음',empty:'표시할 데이터 없음',loading:'불러오는 중'};
        const status=statuses[card.state]??'조회할 수 없음';
        if(card.state==='ready' && ['string','number'].includes(typeof card.value))panel.appendChild(make('p',String(card.value).slice(0,100),'cw-metric'));
        else panel.appendChild(make('p',status,'cw-card-state'));
        if(card.description)panel.appendChild(make('p',text(card.description,400),'cw-card-description'));
        if(card.updated_at)panel.appendChild(make('p','기준 시각 '+text(card.updated_at,60),'cw-card-updated'));
        if(card.url)link(panel,'자세히 보기',card.url);
      }
      if(!target.childElementCount)target.appendChild(make('p','조회 가능한 현황이 없습니다. 왼쪽 메뉴에서 업무를 선택하세요.','cw-empty'));
    }
    function abortGrid(){sequence++;if(controller)controller.abort();controller=null;metadata=null;}
    function select(resource,push=true) {
      abortGrid();state={...state,resource,page:1,q:'',status:'',sort:'modified_desc',protection:'',adoption:'',application:''};
      if(push)persist();renderCurrent();
    }
    function renderCurrent() {
      abortGrid();renderNav();$('#cw-dashboard').hidden=!!state.resource;$('#cw-resource').hidden=!state.resource;
      if(!state.resource){renderDashboard();message('허용된 업무만 표시됩니다.');return;}
      const resource=resources.find(item=>item.id===state.resource);
      if(!resource){$('#cw-resource').hidden=true;$('#cw-resource-title').textContent='';$('#cw-resource-actions').replaceChildren();message('이 메뉴에 접근할 권한이 없습니다.',true);return;}
      $('#cw-resource-title').textContent=resource.label;
      $('#cw-resource').dataset.weactResource=resource.id;
      $('#cw-placement').textContent='홈페이지 위치 · '+(resource.id.startsWith('stories.')?'우리의 활동 › ':'')+resource.label;
      $('#cw-resource-description').textContent=resource.operations.edit?'이 메뉴에 연결된 콘텐츠를 관리합니다.':'읽기 전용 메뉴입니다. 조회 권한으로 내용을 확인할 수 있습니다.';
      const actions=$('#cw-resource-actions');actions.replaceChildren();const publicUrl=resource.public_url?new URL(resource.public_url):null;if(publicUrl && resource.type==='animals' && state.publicTab)publicUrl.searchParams.set('tab',state.publicTab);
      link(actions,'사용자 페이지 보기 ↗',publicUrl?.href);
      if(resource.create_url)link(actions,resource.type==='animals'?'개체 등록':'새 글 작성',resource.create_url,'cw-button');
      if(resource.type==='animals' && resource.operations.edit)link(actions,'개체 관리 화면 열기',resource.management_url);
      const hasGrid=resource.type==='collection' || resource.type==='animals';
      const direct=$('#cw-direct');direct.replaceChildren();direct.hidden=hasGrid;$('#cw-grid').hidden=!hasGrid;
      $('#cw-grid').classList.toggle('cw-animal-grid',resource.type==='animals');
      if(hasGrid){
        $('#cw-query-label').textContent=resource.type==='animals'?'이름 검색':'제목·본문 검색';
        const choices=resource.type==='animals'?['','draft','published','hidden']:['','publish','draft','pending','private','future'];
        const status=$('#cw-status');status.replaceChildren();for(const value of choices){const option=status.appendChild(make('option',value?STATUS_LABELS[value]:'전체 상태'));option.value=value;}
        const sorts=resource.type==='animals'?(state.publicTab?['title_asc']:['modified_desc']):[...SORTS];
        const sort=$('#cw-sort');sort.replaceChildren();for(const value of sorts){const labels={modified_desc:'최근 수정 순',modified_asc:'오래된 수정 순',title_asc:'제목 오름차순',title_desc:'제목 내림차순'};const option=sort.appendChild(make('option',labels[value]));option.value=value;}
        if(!choices.includes(state.status))state.status='';if(!sorts.includes(state.sort))state.sort=sorts[0];
        $('#cw-public-tab-field').hidden=resource.type!=='animals';$('#cw-public-tab').value=state.publicTab;
        const comparison=resource.type==='animals' && !!state.publicTab;
        $('#cw-status').disabled=comparison;
        for(const key of ['protection','adoption','application'])$('#cw-'+key).disabled=comparison;
        if(comparison)$('#cw-resource-description').textContent='홈페이지의 '+PUBLIC_LABELS[state.publicTab]+'와 같은 대상 · 이름순입니다. 관리 전체에서는 비공개·초안도 확인할 수 있습니다.';
        for(const key of ['protection','adoption','application']){$('#cw-'+key+'-field').hidden=resource.type!=='animals';$('#cw-'+key).value=state[key];}
        $('#cw-q').value=state.q;$('#cw-status').value=state.status;$('#cw-sort').value=state.sort;loadGrid(resource);
      }else{
        if(resource.edit_url)link(direct,'여기 수정',resource.edit_url,'cw-button');
        if(resource.type==='animals')link(direct,'입양 개체 관리 열기',resource.management_url,'cw-button');
        const copy=resource.type==='landing'?'홈은 고정된 홈페이지 구성입니다. 입양 개체와 활동 소식은 각 메뉴에서 관리합니다.':resource.id==='home'?'홈에 표시되는 콘텐츠를 관리합니다. 홈페이지 구성은 유지됩니다.':
          resource.type==='animals'?'입양 개체의 이름·사진·보호 및 입양 상태는 개체 관리 화면에서 관리합니다.':
          '홈페이지 안내 페이지를 직접 편집합니다. 같은 내용의 페이지를 새로 만들지 않습니다.';
        direct.appendChild(make('p',resource.description||copy,'cw-direct-description'));message('선택한 메뉴의 공개 위치와 허용 작업을 확인하세요.');
      }
    }
    function renderTable(data) {
      const table=$('#cw-table'),head=table.querySelector('thead'),body=table.querySelector('tbody');head.replaceChildren();body.replaceChildren();
      const resource=resources.find(item=>item.id===state.resource);
      const model=createGrid(core,data.items,{...data,sort:state.sort,resource_type:resource?.type}),header=head.appendChild(make('tr'));
      for(const entry of model.getHeaderGroups()[0].headers){
        const th=header.appendChild(make('th',entry.column.columnDef.header));th.scope='col';
        const order=model.getState().sorting.find(item=>item.id===entry.column.id);
        if(order)th.setAttribute('aria-sort',order.desc?'descending':'ascending');
      }
      for(const row of model.getRowModel().rows){
        const tr=body.appendChild(make('tr'));tr.dataset.id=row.id;
        for(const cell of row.getVisibleCells()){
          const td=tr.appendChild(make('td'));td.dataset.label=cell.column.columnDef.header;
          if(cell.column.id==='actions'){
            if(row.original.edit_url)link(td,'수정',row.original.edit_url,'cw-row-link');
            if(row.original.public_url)link(td,'공개 페이지 ↗',row.original.public_url,'cw-row-link');
            if(!td.childElementCount)td.textContent='읽기 전용';
          }else if(['status','protection_status','adoption_status','application_status'].includes(cell.column.id)){const value=String(cell.getValue()??'');td.appendChild(make('span',STATUS_LABELS[value]||'상태 확인 필요','cw-status-pill cw-status-'+value));}
          else td.textContent=String(cell.getValue()??'');
        }
      }
      table.hidden=!data.items.length;
      const conditions=resource?.type==='animals'?['protection','adoption','application'].flatMap(key=>state[key]?[STATUS_LABELS[state[key]]]:[]):[];
      $('#cw-count').textContent='전체 '+data.total.toLocaleString('ko-KR')+'건 · 현재 '+data.items.length+'건'+(conditions.length?' · 조건: '+conditions.join(' / '):'');
      $('#cw-page-label').textContent=data.page+' / '+Math.max(1,Math.ceil(data.total/data.per_page))+' 페이지';
      $('#cw-prev').disabled=data.page<=1;$('#cw-next').disabled=!data.has_more;
      $('#cw-grid-state').textContent=data.items.length?'':'검색 조건에 맞는 글이 없습니다.';
    }
    async function loadGrid(resource) {
      if(!core){message('목록 화면을 불러오지 못했습니다. 새로고침해 주세요.',true);return;}
      abortGrid();const requestSequence=sequence;controller=new win.AbortController();
      $('#cw-grid').setAttribute('aria-busy','true');$('#cw-table').hidden=true;$('#cw-count').textContent='';
      $('#cw-table').querySelector('tbody').replaceChildren();
      $('#cw-grid-state').textContent='게시글을 불러오는 중입니다.';$('#cw-retry').hidden=true;$('#cw-prev').disabled=true;$('#cw-next').disabled=true;$('#cw-page-label').textContent='';
      try{
        const params={resource:resource.id,q:state.q,status:state.status,sort:state.sort,page:state.page};
        if(resource.type==='animals')params.public_tab=state.publicTab;
        if(resource.type==='animals')for(const key of ['protection','adoption','application'])params[key+'_status']=state[key];
        const raw=await request('cms-items',params,controller.signal);
        if(sequence!==requestSequence)return;const data=normalizeItems(raw,home);
        if(data.page!==state.page)throw new Error('Unexpected page');
        if(!resource.operations.edit)for(const item of data.items){item.actions.edit=false;item.edit_url=null;}
        metadata=data;renderTable(data);message(resource.operations.edit?'각 행에서 글을 수정하거나 공개 페이지를 확인할 수 있습니다.':'읽기 전용 목록입니다.');
      }catch(error){
        if(sequence!==requestSequence || error.name==='AbortError')return;
        $('#cw-table').querySelector('tbody').replaceChildren();$('#cw-table').hidden=true;
        $('#cw-grid-state').textContent=error.status===401 || error.status===403?'로그인이 만료되었거나 이 메뉴의 조회 권한이 없습니다.':'목록을 불러오지 못했습니다. 입력한 검색 조건은 유지했습니다.';
        $('#cw-retry').hidden=false;message('업무 목록을 다시 확인해 주세요.',true);
      }finally{if(sequence===requestSequence){$('#cw-grid').removeAttribute('aria-busy');controller=null;}}
    }
    async function loadWorkspace() {
      const attempt=++workspaceSequence;abortGrid();resources=[];dashboard={};renderNav();$('#cw-resource').hidden=true;$('#cw-dashboard').hidden=true;message('허용된 업무를 불러오는 중입니다.');
      $('#cw-table').querySelector('tbody').replaceChildren();$('#cw-dashboard-cards').replaceChildren();$('#cw-resource-actions').replaceChildren();$('#cw-resource-title').textContent='';
      root.setAttribute('aria-busy','true');
      try{
        const data=await request('workspace');if(attempt!==workspaceSequence)return;
        resources=normalizeResources(data.resources,home);dashboard=data.dashboard||{};
        if(data.timezone==='Asia/Seoul')$('.cw-dashboard-note').textContent='한국 시간(Asia/Seoul) 기준 · '+text(data.generated_at,60)+' · 조회할 수 있는 업무만 표시됩니다.';
        renderCurrent();
      }catch(error){if(attempt!==workspaceSequence)return;message(error.status===401 || error.status===403?'로그인이 만료되었거나 업무 접근 권한이 없습니다. 다시 로그인해 주세요.':'업무를 불러오지 못했습니다. 새로고침을 눌러 다시 시도해 주세요.',true);}
      finally{if(attempt===workspaceSequence)root.removeAttribute('aria-busy');}
    }
    $('#cw-filter').addEventListener('submit',event=>{event.preventDefault();state={...state,q:text($('#cw-q').value,120).trim(),status:$('#cw-status').value,sort:$('#cw-sort').value,page:1};
      for(const key of ['protection','adoption','application'])state[key]=$('#cw-'+key).value;
      persist();renderCurrent();});
    $('#cw-public-tab').addEventListener('change',()=>{state.publicTab=PUBLIC_TABS.has($('#cw-public-tab').value)?$('#cw-public-tab').value:'';state.status='';for(const key of ['protection','adoption','application'])state[key]='';state.page=1;persist();renderCurrent();});
    $('#cw-prev').addEventListener('click',()=>{if(state.page<=1)return;state.page--;persist();renderCurrent();});
    $('#cw-next').addEventListener('click',()=>{if(!metadata?.has_more)return;state.page++;persist();renderCurrent();});
    $('#cw-retry').addEventListener('click',renderCurrent);$('#cw-refresh').addEventListener('click',loadWorkspace);
    win.addEventListener('popstate',()=>{state=readState(win.location.href);renderCurrent();});
    loadWorkspace();
  }
  if(typeof module==='object' && module.exports)module.exports={safeUrl,normalizeResources,normalizeItems,readState,createGrid,mount};
  else if(typeof document!=='undefined'){const root=document.querySelector('#weact-workspace');if(root)mount(root,document,window,window.TableCore);}
})();
