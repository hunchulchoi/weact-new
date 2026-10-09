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
  let homePrev, homeNext, homeDots, homeProgress, homeAutoplay = false;
  let restartHomeAuto = () => {};
  const homeStep = () => {
    const card = results.querySelector('.animal-card');
    return (card?.offsetWidth || 280) + 22;
  };
  const homePageTotal = () => {
    const max = Math.max(0, results.scrollWidth - results.clientWidth);
    return Math.max(1, Math.round(max / homeStep()) + 1);
  };
  const homePageIndex = () => Math.min(homePageTotal() - 1, Math.max(0, Math.round(results.scrollLeft / homeStep())));
  const updateHomeNav = () => {
    if (!homePrev) return;
    const max = Math.max(0, results.scrollWidth - results.clientWidth);
    homePrev.disabled = results.scrollLeft < 8;
    homeNext.disabled = !hasMore && results.scrollLeft >= max - 8;
    if (!homeDots) return;
    const total = homePageTotal();
    const active = homePageIndex();
    if (homeDots.childElementCount !== total) {
      homeDots.replaceChildren();
      for (let i = 0; i < total; i++) {
        const dot = node('button', 'home-dot');
        dot.type = 'button';
        dot.setAttribute('aria-label', (i + 1) + '번째 친구 묶음');
        dot.addEventListener('click', () => {
          results.scrollTo({left: i * homeStep(), behavior: 'smooth'});
          restartHomeAuto();
        });
        homeDots.append(dot);
      }
    }
    [...homeDots.children].forEach((dot, i) => {
      const on = i === active;
      dot.classList.toggle('is-active', on);
      dot.setAttribute('aria-current', on ? 'true' : 'false');
    });
    homeProgress?.classList.toggle('is-running', homeAutoplay);
  };
  const cancelSearch = () => clearTimeout(searchTimer);
  const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
  const svg = (body) => '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">'+body+'</svg>';
  const ICONS = {
    // Dog head: snout + ears (readable at 16px)
    dog: svg('<path fill="currentColor" d="M6.2 8.2c-.9-1.7-2.4-2.4-3.4-2.2-.4.1-.6.5-.5.9.4 1.4 1.5 2.4 2.6 3.1-.2.7-.3 1.4-.3 2.1 0 3.4 2.8 5.9 6.4 5.9s6.4-2.5 6.4-5.9c0-.7-.1-1.4-.3-2.1 1.1-.7 2.2-1.7 2.6-3.1.1-.4-.1-.8-.5-.9-1-.2-2.5.5-3.4 2.2-1-.5-2.1-.8-3.3-.8s-2.3.3-3.3.8Zm2.6 3.5a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Zm6.4 0a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4Zm-4.5 3.3h2.6c.4 0 .7.4.5.8-.4.9-1.2 1.4-1.8 1.4s-1.4-.5-1.8-1.4c-.2-.4.1-.8.5-.8Z"/>'),
    // Cat face: pointed ears + eyes + nose
    cat: svg('<path fill="currentColor" d="M5 4.5 7.8 7A6.8 6.8 0 0 1 12 5.8c1.5 0 2.9.4 4.2 1.2L19 4.5l1.2 2.2-1.8 1.3A6.7 6.7 0 0 1 18.8 11c0 3.5-3 6.3-6.8 6.3S5.2 14.5 5.2 11c0-1.1.3-2.1.8-3L4 6.7 5 4.5ZM9 10.2a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm6 0a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Zm-3 3.4c.9 0 1.6.4 2 .9.2.2.1.6-.2.7-.5.2-1.1.3-1.8.3s-1.3-.1-1.8-.3c-.3-.1-.4-.5-.2-.7.4-.5 1.1-.9 2-.9Z"/>'),
    // Rabbit: long ears first
    rabbit: svg('<path fill="currentColor" d="M8.2 2.2c-1.3 0-2.4 1.8-2.4 4 0 1.1.4 2.1 1 2.7A5 5 0 0 0 5 12.2C5 15.5 7.9 18 12 18s7-2.5 7-5.8a5 5 0 0 0-1.8-3.3c.6-.6 1-1.6 1-2.7 0-2.2-1.1-4-2.4-4-1 0-1.9.9-2.2 2.2-.5-.2-1-.3-1.6-.3s-1.1.1-1.6.3c-.3-1.3-1.2-2.2-2.2-2.2ZM9.2 11a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Zm5.6 0a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Z"/>'),
    // Goat: curved horns + beard
    goat: svg('<path fill="currentColor" d="M7.2 5.2 4.8 2.8l1.5-1.2 2.5 2.4c.9-.5 2-.8 3.2-.8s2.3.3 3.2.8l2.5-2.4 1.5 1.2-2.4 2.4c.9 1 1.5 2.3 1.5 3.8 0 3.3-2.9 5.8-6.3 5.8h-.6c-3.4 0-6.3-2.5-6.3-5.8 0-1.5.6-2.8 1.5-3.8Zm1.6 3.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Zm6.4 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6ZM12 14.2c.7 0 1.3.2 1.7.5v2.6c0 .4-.4.7-.8.5-.5-.3-1.2-.3-1.8 0-.4.2-.8-.1-.8-.5v-2.6c.4-.3 1-.5 1.7-.5Z"/>'),
    unknown: svg('<path fill="currentColor" d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2Zm0 3.2a3 3 0 0 1 3 3.2c0 1.7-1 2.5-1.9 3.2-.8.6-1.3 1-1.3 1.9v.5H9.9v-.6c0-1.5.8-2.3 1.7-3 .8-.6 1.4-1.1 1.4-1.8a1.5 1.5 0 0 0-1.5-1.5 1.5 1.5 0 0 0-1.5 1.5H8A3.5 3.5 0 0 1 12 5.2Zm1.3 11.2a1.3 1.3 0 1 1-1.3-1.3 1.3 1.3 0 0 1 1.3 1.3Z"/>'),
    // Classic Mars / Venus
    male: svg('<path fill="currentColor" d="M14 3h7v7h-2.2V6.8l-3.7 3.7A6 6 0 1 1 13.5 9l3.7-3.7H14V3ZM9.5 11.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z"/>'),
    female: svg('<path fill="currentColor" d="M12 2a6.2 6.2 0 0 1 2.5 11.9L15.8 15H18v2.2h-2.2V20H13.6v-2.8h-1.8v-2.2h1.4l-1.3-1.3A6.2 6.2 0 1 1 12 2Zm0 2.2a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/>'),
    // Scale with dial
    weight: svg('<path fill="currentColor" d="M7 3.5h10v2.2H7V3.5Zm-2.2 3h14.4c.9 0 1.6.7 1.6 1.6v11c0 .9-.7 1.6-1.6 1.6H4.8c-.9 0-1.6-.7-1.6-1.6v-11c0-.9.7-1.6 1.6-1.6Zm1.6 2.2v9.6h11.2V8.7H5.4Zm6.6 1.4a2.4 2.4 0 0 1 2.2 3.4l1.5 2.2h-7.4l1.5-2.2A2.4 2.4 0 0 1 12 10.1Z"/>'),
  };
  function chip(tone, iconKey, label) {
    const el = node('span', 'animal-chip animal-chip--'+tone);
    const mark = node('span', 'animal-chip-icon');
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML = ICONS[iconKey] || ICONS.unknown;
    el.append(mark, document.createTextNode(label));
    return el;
  }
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
    const foot = node('div', 'animal-card-foot');
    foot.append(node('h3', '', animal.name));
    const meta = node('div', 'animal-meta');
    const speciesCode = ['dog','cat','rabbit','goat'].includes(animal.species_code) ? animal.species_code : 'unknown';
    const species = {dog:'개',cat:'고양이',rabbit:'토끼',goat:'염소',unknown:'종류 확인 중'}[speciesCode];
    const sexKey = ['male','female'].includes(animal.sex) ? animal.sex : 'sex-unknown';
    const sex = {male:'남아',female:'여아','sex-unknown':'성별 확인 중'}[sexKey];
    meta.append(
      chip(speciesCode, speciesCode, species),
      chip(sexKey, sexKey === 'sex-unknown' ? 'unknown' : sexKey, sex),
      chip(animal.weight_kg === null ? 'weight-pending' : 'weight', 'weight', animal.weight_kg === null ? '체중 확인 중' : `${animal.weight_kg} kg`)
    );
    foot.append(meta);
    link.append(photo, foot); return link;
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
    syncRangesRef.fn();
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
    syncRangesRef.fn();
    pushUrlState();load(true);
  });
  const syncRangesRef = { fn: () => {} };
  if (form) {
    const formatRange = (unit, months) => {
      const v = Number(months);
      if (unit === 'kg') return v + 'kg';
      const y = Math.floor(v / 12), m = v % 12;
      return y ? y + '살' + (m ? ' ' + m + '개월' : '') : m + '개월';
    };
    form.querySelectorAll('.range-filter').forEach(block => {
      const minT = block.querySelector('.range-min'), maxT = block.querySelector('.range-max');
      const lo = block.querySelector('input[name^=min_]'), hi = block.querySelector('input[name^=max_]');
      const out = block.querySelector('.range-values'), fill = block.querySelector('.range-fill');
      const loBound = +minT.min, hiBound = +maxT.max, unit = block.dataset.unit;
      const step = +minT.step || 1;
      let lastT = minT;
      const label = (a, b, loSet, hiSet) => (loSet || hiSet)
        ? formatRange(unit, loSet ? a : loBound) + ' ~ ' + formatRange(unit, hiSet ? b : hiBound)
        : '제한 없음';
      const span = hiBound - loBound;
      const paintFill = (a, b) => {
        fill.style.left = ((a - loBound) / span * 100) + '%';
        fill.style.right = (100 - (b - loBound) / span * 100) + '%';
      };
      const paint = () => {
        let a = +minT.value, b = +maxT.value;
        if (a >= b) {
          if (lastT === minT) { b = a + step; if (b > hiBound) { b = hiBound; a = hiBound - step; } }
          else { a = b - step; if (a < loBound) { a = loBound; b = loBound + step; } }
          minT.value = a; maxT.value = b;
        }
        lo.value = a > loBound ? String(a) : '';
        hi.value = b < hiBound ? String(b) : '';
        paintFill(a, b);
        out.textContent = label(a, b, lo.value !== '', hi.value !== '');
      };
      block._pull = () => {
        minT.value = lo.value !== '' && !isNaN(+lo.value) ? Math.min(Math.max(+lo.value, loBound), hiBound - step) : loBound;
        maxT.value = hi.value !== '' && !isNaN(+hi.value) ? Math.min(Math.max(+hi.value, loBound + step), hiBound) : hiBound;
        if (+minT.value >= +maxT.value) minT.value = +maxT.value - step;
        paintFill(+minT.value, +maxT.value);
        out.textContent = label(lo.value !== '' ? +lo.value : loBound,
                                hi.value !== '' ? +hi.value : hiBound,
                                lo.value !== '', hi.value !== '');
      };
      [minT, maxT].forEach(t => {
        t.addEventListener('input', paint);
        t.addEventListener('focus', () => { lastT = t; });
        t.addEventListener('pointerdown', () => { lastT = t; minT.style.zIndex = ''; maxT.style.zIndex = ''; t.style.zIndex = '2'; });
        t.addEventListener('change', () => { paint(); pushUrlState(); load(true); });
      });
      block._pull();
    });
    syncRangesRef.fn = () => form.querySelectorAll('.range-filter').forEach(b => b._pull());
  }
  window.addEventListener('popstate', () => {
    if (!isAdopt) return;
    cancelSearch();
    applyUrlState();
    load(true);
  });
  more?.addEventListener('click',() => load(false));
  if (isHome) {
    const controls = node('div', 'home-controls');
    homeDots = node('div', 'home-indicators');
    homeDots.setAttribute('role', 'tablist');
    homeDots.setAttribute('aria-label', '친구 슬라이드');
    homeProgress = node('span', 'home-progress');
    homeProgress.setAttribute('aria-hidden', 'true');
    const nav = node('div', 'home-nav');
    homePrev = node('button', '', '←'); homeNext = node('button', '', '→');
    homePrev.type = homeNext.type = 'button';
    homePrev.setAttribute('aria-label', '이전 친구들'); homeNext.setAttribute('aria-label', '다음 친구들');
    const slide = (dir) => {
      const max = Math.max(0, results.scrollWidth - results.clientWidth);
      const next = Math.min(max, Math.max(0, results.scrollLeft + dir * homeStep()));
      results.scrollTo({left: next, behavior: 'smooth'});
    };
    homePrev.addEventListener('click', () => { slide(-1); restartHomeAuto(); });
    homeNext.addEventListener('click', () => { slide(1); restartHomeAuto(); });
    nav.append(homePrev, homeNext);
    controls.append(homeDots, homeProgress, nav);
    results.after(controls);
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
    let autoTimer, inView = true, hovering = false;
    const AUTO_MS = 5200;
    const canAuto = () => !reducedMotion.matches && !document.hidden && inView && !hovering;
    const stopHomeAuto = () => {
      homeAutoplay = false;
      clearTimeout(autoTimer);
      homeProgress?.classList.remove('is-running');
    };
    const scheduleHomeAuto = () => {
      stopHomeAuto();
      if (!canAuto()) { updateHomeNav(); return; }
      homeAutoplay = true;
      updateHomeNav();
      // restart CSS progress animation
      if (homeProgress) {
        homeProgress.classList.remove('is-running');
        void homeProgress.offsetWidth;
        homeProgress.style.setProperty('--home-auto-ms', AUTO_MS + 'ms');
        homeProgress.classList.add('is-running');
      }
      autoTimer = setTimeout(autoStep, AUTO_MS);
    };
    restartHomeAuto = () => scheduleHomeAuto();
    const autoStep = () => {
      if (!canAuto()) { scheduleHomeAuto(); return; }
      const max = Math.max(0, results.scrollWidth - results.clientWidth);
      const atEnd = results.scrollLeft >= max - 8;
      if (atEnd && hasMore) {
        if (!pending) load(false);
        autoTimer = setTimeout(autoStep, 900);
        return;
      }
      if (atEnd) {
        results.scrollTo({left: 0, behavior: reducedMotion.matches ? 'auto' : 'smooth'});
        autoTimer = setTimeout(scheduleHomeAuto, 780);
        return;
      }
      slide(1);
      const onEnd = () => { results.removeEventListener('scrollend', onEnd); scheduleHomeAuto(); };
      if ('onscrollend' in window) results.addEventListener('scrollend', onEnd, {once: true});
      else autoTimer = setTimeout(scheduleHomeAuto, 680);
    };
    const section = results.closest('.animal-section') || results;
    if ('IntersectionObserver' in window) {
      new IntersectionObserver((entries) => {
        inView = entries.some((e) => e.isIntersecting && e.intersectionRatio > 0.35);
        if (inView) scheduleHomeAuto(); else stopHomeAuto();
      }, {threshold: [0, 0.35, 0.7]}).observe(section);
    }
    const pause = () => { hovering = true; stopHomeAuto(); };
    const resume = () => { hovering = false; scheduleHomeAuto(); };
    [results, controls].forEach((el) => {
      el.addEventListener('pointerenter', pause);
      el.addEventListener('pointerleave', resume);
      el.addEventListener('focusin', pause);
      el.addEventListener('focusout', (e) => { if (!controls.contains(e.relatedTarget) && !results.contains(e.relatedTarget)) resume(); });
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopHomeAuto(); else scheduleHomeAuto(); });
    reducedMotion.addEventListener?.('change', () => scheduleHomeAuto());
    new MutationObserver(() => updateHomeNav()).observe(results, {childList: true});
    scheduleHomeAuto();
  }
  if (isAdopt) applyUrlState();
  load(true);
})();
