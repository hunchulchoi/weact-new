/* Public CMS autocomplete. Keep the native search form usable without JavaScript. */
(function () {
  'use strict';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const VIEWS = new Set(['about', 'stories', 'volunteer', 'donate']);
  const bounded = (value, max) => typeof value === 'string' ? Array.from(value).slice(0, max).join('') : '';
  const queryText = value => bounded(value, 120).normalize('NFC').trim().replace(/\s+/gu, ' ');

  function safeUrl(value, home) {
    if (typeof value !== 'string' || value.length > 1024 || /[\u0000-\u0020\u007f]/.test(value)) return null;
    try {
      const base = new URL(home);
      const url = new URL(value, base);
      if (!['https:', 'http:'].includes(url.protocol) || url.origin !== base.origin || url.pathname !== base.pathname ||
          url.username || url.password || url.hash) return null;
      const entries = [...url.searchParams.entries()];
      if (entries.length !== 1) return null;
      const [key, data] = entries[0];
      if ((key === 'content' && UUID.test(data)) || (key === 'view' && VIEWS.has(data)) ||
          (key === 'cms_page' && /^[1-9][0-9]{0,9}$/.test(data))) return url.href;
    } catch (_) { /* Invalid URLs do not become links. */ }
    return null;
  }

  function normalizeItems(data, home) {
    if (!data || !Array.isArray(data.items) || data.items.length > 6) return [];
    return data.items.flatMap(item => {
      if (!item || typeof item !== 'object' || typeof item.title !== 'string' || !item.title.trim()) return [];
      const url = safeUrl(item.url, home);
      if (!url) return [];
      return [{url, title:bounded(item.title, 200), label:bounded(item.label, 80), excerpt:bounded(item.excerpt, 300),
        title_html:bounded(item.title_html, 2048), excerpt_html:bounded(item.excerpt_html, 4096)}];
    });
  }

  const decodeText = value => value.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (entity, name) => {
    const named = {amp:'&', lt:'<', gt:'>', quot:'"', apos:"'"};
    if (name[0] !== '#') return named[name.toLowerCase()];
    const hex = name.slice(0, 2).toLowerCase() === '#x';
    const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '\ufffd';
  });

  // Never parse arbitrary HTML: accept only escaped text and balanced, bare marks.
  // Unexpected tags or attributes fall back to the API's plain text value.
  function renderHighlight(container, html, fallback, doc) {
    container.replaceChildren();
    if (!html) { container.textContent = fallback; return; }
    try {
      const pieces = html.split(/(<\/?mark>)/g);
      let inMark = false;
      for (const piece of pieces) {
        if (piece === '<mark>') {
          if (inMark) throw new Error('Nested mark');
          inMark = true;
        } else if (piece === '</mark>') {
          if (!inMark) throw new Error('Unbalanced mark');
          inMark = false;
        } else if (/[<>]/.test(piece)) throw new Error('Unexpected markup');
      }
      if (inMark) throw new Error('Unbalanced mark');
      let budget = 400;
      let target = container;
      for (const piece of pieces) {
        if (budget <= 0) break;
        if (piece === '<mark>') target = container.appendChild(doc.createElement('mark'));
        else if (piece === '</mark>') target = container;
        else {
          const text = Array.from(decodeText(piece)).slice(0, budget).join('');
          budget -= Array.from(text).length;
          target.appendChild(doc.createTextNode(text));
        }
      }
      if (!container.textContent.trim()) container.textContent = fallback;
    } catch (_) { container.textContent = fallback; }
  }

  function mount(wrapper, doc, win) {
    const input = wrapper.querySelector('input[type="search"]');
    const list = wrapper.querySelector('#search-suggestions');
    const popover = wrapper.querySelector('.search-popover');
    const status = wrapper.querySelector('.search-status');
    const viewAll = wrapper.querySelector('.search-view-all');
    if (!input || !list || !popover || !status || !viewAll || !win.fetch || !win.AbortController) return;
    const home = wrapper.dataset.home;
    let api;
    try {
      api = new URL(wrapper.dataset.api, home);
      if (api.origin !== new URL(home).origin || api.username || api.password || api.hash) return;
    } catch (_) { return; }
    let timer = null;
    let controller = null;
    let sequence = 0;
    let composing = false;
    let active = -1;
    let options = [];
    let renderedQuery = '';
    const loading = busy => {
      wrapper.setAttribute('aria-busy', String(busy));
      list.setAttribute('aria-busy', String(busy));
    };
    loading(false);

    const activeOption = index => {
      active = index;
      options.forEach((option, i) => {
        option.setAttribute('aria-selected', i === active ? 'true' : 'false');
        option.classList.toggle('is-active', i === active);
      });
      if (active >= 0 && options[active]) {
        input.setAttribute('aria-activedescendant', options[active].id);
        options[active].scrollIntoView({block:'nearest'});
      } else input.removeAttribute('aria-activedescendant');
    };
    const cancel = () => {
      sequence++;
      loading(false);
      if (timer !== null) win.clearTimeout(timer);
      timer = null;
      if (controller) controller.abort();
      controller = null;
    };
    const close = () => {
      cancel();
      popover.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      activeOption(-1);
    };
    const open = () => {
      popover.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    };
    const clearOptions = () => {
      options = [];
      list.replaceChildren();
      activeOption(-1);
    };
    const fullSearch = query => {
      const url = new URL(home);
      url.search = '';
      url.searchParams.set('view', 'search');
      url.searchParams.set('q', query);
      return url.href;
    };
    const announce = message => { status.textContent = message; status.hidden = !message; };
    const schedule = () => {
      cancel();
      clearOptions();
      renderedQuery = '';
      const query = queryText(input.value);
      if (composing || Array.from(query).length < 2) {
        popover.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        announce('');
        return;
      }
      viewAll.href = fullSearch(query);
      viewAll.textContent = '전체 검색 결과 보기';
      loading(true);
      announce('검색 중…');
      open();
      const requestSequence = sequence;
      timer = win.setTimeout(async () => {
        timer = null;
        const requestController = new win.AbortController();
        controller = requestController;
        const requestUrl = new URL(api);
        requestUrl.searchParams.set('q', query);
        requestUrl.searchParams.set('mode', 'suggest');
        try {
          const response = await win.fetch(requestUrl.href, {signal:requestController.signal, credentials:'same-origin', headers:{Accept:'application/json'}});
          if (!response.ok) throw new Error('Search unavailable');
          const data = await response.json();
          if (sequence !== requestSequence || composing || queryText(input.value) !== query) return;
          if (!data || data.query !== query || !Array.isArray(data.items) || data.items.length > 6) throw new Error('Invalid search response');
          const items = normalizeItems(data, home);
          clearOptions();
          items.forEach((item, index) => {
            const option = doc.createElement('a');
            option.id = 'search-option-' + requestSequence + '-' + index;
            option.className = 'search-suggestion';
            option.href = item.url;
            option.tabIndex = -1;
            option.setAttribute('role', 'option');
            option.setAttribute('aria-selected', 'false');
            const label = option.appendChild(doc.createElement('span'));
            label.className = 'search-suggestion-label'; label.textContent = item.label;
            const title = option.appendChild(doc.createElement('span'));
            title.className = 'search-suggestion-title';
            renderHighlight(title, item.title_html, item.title, doc);
            if (item.excerpt) {
              const excerpt = option.appendChild(doc.createElement('span'));
              excerpt.className = 'search-suggestion-excerpt';
              renderHighlight(excerpt, item.excerpt_html, item.excerpt, doc);
            }
            option.addEventListener('pointermove', () => activeOption(index));
            option.addEventListener('mousedown', event => event.preventDefault());
            list.appendChild(option);
            options.push(option);
          });
          renderedQuery = query;
          announce(items.length ? items.length + '개의 추천 검색 결과가 있습니다.' : '검색 결과가 없습니다. 다른 검색어를 입력해 주세요.');
          open();
        } catch (error) {
          if (sequence !== requestSequence || error.name === 'AbortError') return;
          clearOptions();
          announce('검색을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
          open();
        } finally {
          if (sequence === requestSequence) loading(false);
          if (controller === requestController) controller = null;
        }
      }, 250);
    };
    input.addEventListener('input', schedule);
    input.addEventListener('compositionstart', () => { composing = true; close(); });
    input.addEventListener('compositionend', () => { composing = false; schedule(); });
    input.addEventListener('focus', () => {
      if (!composing && renderedQuery && queryText(input.value) === renderedQuery) open();
    });
    input.addEventListener('keydown', event => {
      if (composing || event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.preventDefault(); close(); return; }
      if (event.key === 'Tab') { close(); return; }
      if (event.key === 'Enter' && !popover.hidden && active >= 0 && options[active]) {
        event.preventDefault();
        win.location.assign(options[active].href);
        close();
        return;
      }
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && options.length && !popover.hidden) {
        event.preventDefault();
        activeOption(event.key === 'ArrowDown' ? (active + 1) % options.length : (active <= 0 ? options.length - 1 : active - 1));
      }
    });
    doc.addEventListener('click', event => { if (!wrapper.contains(event.target)) close(); });
    doc.addEventListener('focusin', event => { if (!wrapper.contains(event.target)) close(); });
  }

  if (typeof module === 'object' && module.exports) module.exports = {safeUrl, normalizeItems, renderHighlight, mount};
  else if (typeof document !== 'undefined') document.querySelectorAll('[data-cms-search]').forEach(wrapper => mount(wrapper, document, window));
})();
