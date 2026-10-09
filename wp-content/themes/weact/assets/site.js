(() => {
  const menu = document.querySelector('.menu-toggle');
  menu?.addEventListener('click', () => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded', String(open));
    menu.textContent = open ? '메뉴 닫기' : '메뉴 열기';
    document.querySelector('#site-nav')?.classList.toggle('is-open', open);
  });
  document.querySelector('#share-animal')?.addEventListener('click', async () => {
    const status = document.querySelector('#share-status');
    try {
      if (navigator.share) await navigator.share({title: document.title, url: location.href});
      else { await navigator.clipboard.writeText(location.href); status.textContent = '이 친구의 주소를 복사했어요.'; }
    } catch (error) { if (error.name !== 'AbortError') status.textContent = '주소창의 링크를 복사해 공유해 주세요.'; }
  });
  document.querySelectorAll('[data-video]').forEach(button => button.addEventListener('click', () => {
    const player=document.getElementById(button.getAttribute('aria-controls'));
    if(!player)return;
    if(button.getAttribute('aria-expanded')==='true'){
      player.replaceChildren();player.hidden=true;button.setAttribute('aria-expanded','false');button.textContent='영상 불러오기';return;
    }
    try{
      const url=new URL(button.dataset.video);
      if(url.protocol!=='https:' || url.port || url.username || url.password || url.search || url.hash ||
        !((url.hostname==='www.youtube-nocookie.com' && /^\/embed\/[a-zA-Z0-9_-]{11}$/.test(url.pathname)) ||
          (url.hostname==='player.vimeo.com' && /^\/video\/[1-9][0-9]{0,19}$/.test(url.pathname))))return;
      const frame=document.createElement('iframe');frame.src=url.href;frame.title=button.dataset.title || '관련 영상';
      frame.loading='lazy';frame.allow='fullscreen; picture-in-picture; encrypted-media';frame.allowFullscreen=true;
      frame.referrerPolicy='strict-origin-when-cross-origin';frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
      player.replaceChildren(frame);player.hidden=false;button.setAttribute('aria-expanded','true');button.textContent='영상 닫기';
    }catch{}
  }));
  const results = document.querySelector('#animal-results');
  if (!results) return;
  const home = document.body.dataset.home;
  const view = document.body.dataset.view;
  const isHome = view === 'home';
  const isAdopt = view === 'adopt';
  const form = document.querySelector('#animal-filters');
  const message = document.querySelector('#list-status');
  const more = document.querySelector('#load-more');
  const TABS = ['available', 'preparing', 'adopted', 'honorary'];
  const STATE_KEYS = ['q', 'species', 'sex', 'min_age', 'max_age', 'min_weight', 'max_weight'];
  let offset = 0, tab = 'available', abort, sequence = 0, searchTimer, hasMore = false, pending = false;
  let homePrev, homeNext;
  const updateHomeNav = () => {
    if (!homePrev) return;
    homePrev.disabled = results.scrollLeft < 10;
    homeNext.disabled = !hasMore && results.scrollLeft + results.clientWidth >= results.scrollWidth - 10;
  };
  const cancelSearch = () => clearTimeout(searchTimer);
  const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  function card(animal) {
    const link = node('a', 'animal-card');
    const detail = new URL(home, location.origin); detail.searchParams.set('animal', animal.public_id); link.href = detail;
    const photo = node('div', 'animal-photo');
    if (animal.gallery?.[0]?.url) {
      const image = node('img'); image.src = animal.gallery[0].url; image.alt = animal.gallery[0].alt || animal.name;
      image.loading = 'lazy'; image.decoding = 'async'; if (animal.gallery[0].width) image.width = animal.gallery[0].width;
      if (animal.gallery[0].height) image.height = animal.gallery[0].height;
      if (animal.gallery[0].srcset) image.srcset = animal.gallery[0].srcset;
      image.sizes = '(max-width:760px) 45vw, 23vw'; photo.append(image);
    } else photo.append(node('div','image-fallback','사진을 준비하고 있어요'));
    photo.append(node('span','animal-badge',animal.is_hall_of_fame ? '명예의 전당' : animal.adoption_status === 'adopted' ? '입양 완료' : animal.application_status === 'open' ? '가족을 기다려요' : '만남을 준비해요'));
    const meta = node('div','animal-meta');
    const species = {dog:'개',cat:'고양이',rabbit:'토끼',goat:'염소',unknown:'종류 확인 중'}[animal.species_code] || animal.species_code;
    const sex = {male:'남아',female:'여아',unknown:'성별 확인 중'}[animal.sex] || '성별 확인 중';
    [species,sex,animal.weight_kg === null ? '체중 확인 중' : `${animal.weight_kg} kg`].forEach(text => meta.append(node('span','',text)));
    link.append(photo,node('h3','',animal.name),meta); return link;
  }
  function syncTabButtons() {
    document.querySelectorAll('[data-tab]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.tab === tab)));
  }
  function applyUrlState() {
    const params = new URLSearchParams(location.search);
    const wanted = params.get('tab');
    tab = TABS.includes(wanted) ? wanted : 'available';
    syncTabButtons();
    if (form) STATE_KEYS.forEach(key => {
      const field = form.elements[key];
      if (field) field.value = params.get(key) || '';
    });
  }
  function pushUrlState() {
    if (!isAdopt) return;
    const url = new URL(location.href);
    url.searchParams.set('view', 'adopt');
    url.searchParams.set('tab', tab);
    STATE_KEYS.forEach(key => {
      const value = (form?.elements[key]?.value || '').trim();
      if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
    });
    history.pushState({}, '', url);
  }
  async function load(reset) {
    const turn = ++sequence; abort?.abort(); abort = new AbortController();
    pending = true;
    if (reset) { offset = 0; results.replaceChildren(); }
    if (more) more.hidden = true;
    message.textContent = '친구들의 소식을 불러오고 있어요.';
    const url = new URL(document.body.dataset.api, location.origin);
    url.searchParams.set('tab',tab); url.searchParams.set('offset',String(offset)); url.searchParams.set('limit',isHome?'8':'24');
    if (form) for (const [key,value] of new FormData(form)) if (value) url.searchParams.set(key,value);
    try {
      const response = await fetch(url,{signal:abort.signal,credentials:'same-origin'});
      if (!response.ok) throw new Error('request'); const data = await response.json();
      if (turn !== sequence) return;
      pending = false;
      hasMore = data.has_more;
      data.items.forEach(animal => results.append(card(animal))); offset += data.items.length;
      message.textContent = offset ? '' : '조건에 맞는 친구가 아직 없어요. 다른 조건으로 찾아보세요.';
      const count = document.querySelector('#result-count'); if (count) count.textContent = `총 ${data.total}마리의 친구`;
      if (more) { more.hidden = !data.has_more; more.textContent = '친구들 더 만나기 ↓'; }
      updateHomeNav();
    } catch (error) {
      if (error.name === 'AbortError' || turn !== sequence) return;
      pending = false;
      message.textContent = '소식을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
      if (more) { more.hidden = false; more.textContent = '다시 불러오기'; }
      if (isHome) hasMore = true;
      updateHomeNav();
    }
  }
  document.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
    cancelSearch();
    tab = button.dataset.tab;
    syncTabButtons();
    pushUrlState();
    load(true);
  }));
  form?.addEventListener('submit',event => { event.preventDefault(); cancelSearch(); pushUrlState(); load(true); });
  form?.elements.q?.addEventListener('input', () => {
    cancelSearch();
    searchTimer = setTimeout(() => { if(form.checkValidity()){pushUrlState();load(true);} },350);
  });
  form?.addEventListener('reset',event => {
    event.preventDefault(); cancelSearch();
    STATE_KEYS.forEach(key => { if(form.elements[key])form.elements[key].value = ''; });
    pushUrlState();load(true);
  });
  window.addEventListener('popstate', () => {
    if (!isAdopt) return;
    cancelSearch();
    applyUrlState();
    load(true);
  });
  more?.addEventListener('click',() => load(false));
  if (isHome) {
    const nav = node('div', 'home-nav');
    homePrev = node('button', '', '←'); homeNext = node('button', '', '→');
    homePrev.type = homeNext.type = 'button';
    homePrev.setAttribute('aria-label', '이전 친구들'); homeNext.setAttribute('aria-label', '다음 친구들');
    const slide = (dir, count = 2) => {
      const cardWidth = results.querySelector('.animal-card')?.offsetWidth || 300;
      results.scrollBy({left: dir * (cardWidth + 22) * count, behavior: 'smooth'});
    };
    homePrev.addEventListener('click', () => slide(-1));
    homeNext.addEventListener('click', () => slide(1));
    nav.append(homePrev, homeNext);
    results.after(nav);
    let scrollTick = false;
    results.addEventListener('scroll', () => {
      if (scrollTick) return; scrollTick = true;
      requestAnimationFrame(() => {
        scrollTick = false;
        updateHomeNav();
        if (hasMore && !pending &&
            results.scrollLeft + results.clientWidth >= results.scrollWidth - 240) {
          load(false);
        }
      });
    });
    window.addEventListener('resize', updateHomeNav);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let autoTimer;
    const schedule = () => { clearTimeout(autoTimer); autoTimer = setTimeout(autoStep, 4500); };
    const autoStep = () => {
      if (document.hidden) { schedule(); return; }
      const atEnd = results.scrollLeft + results.clientWidth >= results.scrollWidth - 10;
      if (atEnd && hasMore) { if (!pending) load(false); schedule(); return; }
      if (atEnd) results.scrollTo({left: 0, behavior: 'smooth'});
      else slide(1, 1);
      schedule();
    };
    const pause = () => clearTimeout(autoTimer);
    const resume = () => { if (!reducedMotion.matches) schedule(); };
    [results, nav].forEach(el => {
      el.addEventListener('pointerenter', pause);
      el.addEventListener('pointerleave', resume);
      el.addEventListener('focusin', pause);
      el.addEventListener('focusout', resume);
    });
    resume();
  }
  if (isAdopt) applyUrlState();
  load(true);
})();
