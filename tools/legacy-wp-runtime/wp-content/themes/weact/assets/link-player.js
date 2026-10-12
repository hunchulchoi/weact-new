/* Public CMS enhancement only. No remote API/script/image requests or saved iframe HTML. */
(function (window, document) {
  'use strict';
  if (window.WeactLinkPlayer) { window.WeactLinkPlayer.init(); return; }
  const active = new Map();
  let observer = null;
  let nextId = 0;
  const selector = '.cms-body > aside.weact-link-card';
  const watch = /^https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})$/;
  const source = /^\/wp-json\/weact\/v1\/cms-media\/([1-9][0-9]*)\/([1-9][0-9]*)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/v([1-9][0-9]*)\/([0-9a-f]{64})\/(detail_960|detail_1600)\.webp$/;
  function exact(element, required, optional) {
    return required.every(name => element.hasAttribute(name)) && Array.from(element.attributes).every(attribute => required.includes(attribute.name) || (optional || []).includes(attribute.name));
  }
  function plain(element, max) {
    if (!element || element.attributes.length || element.childNodes.length !== 1 || element.firstChild.nodeType !== 3) return null;
    const text = element.textContent;
    return text && text.length <= max && text.isWellFormed() && !/[<>\u0000-\u001f\u007f-\u009f]|\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(text) ? text : null;
  }
  function media(raw) {
    if (typeof raw !== 'string' || /[\s\\#]/.test(raw)) return null;
    try {
      const url = new URL(raw, window.location.origin);
      if (url.username || url.password || url.search || url.hash || (url.origin !== window.location.origin && url.origin !== 'https://weact-new.devfor.link')) return null;
      const match = source.exec(url.pathname);
      return match && match.slice(1, 3).concat(match[4]).every(value => Number.isSafeInteger(Number(value))) ? match : null;
    } catch (_) { return null; }
  }
  function thumbnail(figure) {
    if (!figure || figure.tagName !== 'FIGURE' || !exact(figure, ['class']) || figure.className !== 'wp-block-image' || figure.childNodes.length !== 2) return false;
    const image = figure.children[0], caption = figure.children[1];
    if (!image || !caption || image.tagName !== 'IMG' || caption.tagName !== 'FIGCAPTION' || caption.attributes.length || caption.childNodes.length || !exact(image, ['src', 'alt', 'class'], ['width', 'height', 'srcset', 'sizes'])) return false;
    const identity = media(image.getAttribute('src'));
    if (!identity || identity[6] !== 'detail_960' || image.className !== 'wp-image-' + identity[2]) return false;
    for (const name of ['width', 'height']) if (image.hasAttribute(name) && (!/^[1-9][0-9]*$/.test(image.getAttribute(name)) || Number(image.getAttribute(name)) > 8192)) return false;
    if (image.hasAttribute('sizes') && image.getAttribute('sizes') !== '(max-width: 960px) 100vw, 960px') return false;
    if (image.hasAttribute('srcset')) {
      const entries = image.getAttribute('srcset').split(', ');
      if (entries.length !== 2 || !entries.every(entry => {
        const parts = /^(\S+) ([1-9][0-9]*)w$/.exec(entry), other = parts && media(parts[1]);
        return other && Number(parts[2]) <= 8192 && other.slice(1, 5).join('|') === identity.slice(1, 5).join('|');
      })) return false;
    }
    return true;
  }
  function read(card, state) {
    if (!card.isConnected || !card.matches(selector) || !exact(card, ['class'], ['data-fetched-at']) || card.className !== 'weact-link-card') return null;
    const children = Array.from(card.childNodes).filter(node => !state || (node !== state.controls && node !== state.frame));
    const hasPhoto = children[0] && children[0].nodeName === 'FIGURE';
    if (children.length !== (hasPhoto ? 2 : 1) || (hasPhoto && !thumbnail(children[0]))) return null;
    const anchor = children[hasPhoto ? 1 : 0];
    if (!anchor || anchor.nodeName !== 'A' || !exact(anchor, ['href', 'rel']) || anchor.getAttribute('rel') !== 'noopener noreferrer') return null;
    const match = watch.exec(anchor.getAttribute('href'));
    if (!match || (anchor.childNodes.length !== 2 && anchor.childNodes.length !== 3)) return null;
    const titleNode = anchor.childNodes[0], hostNode = anchor.childNodes[1], description = anchor.childNodes[2];
    if (titleNode.nodeName !== 'STRONG' || hostNode.nodeName !== 'SPAN') return null;
    const title = plain(titleNode, 300), host = plain(hostNode, 253);
    if (!title || title.trim() !== title || host !== 'www.youtube.com') return null;
    const fetchedAt = card.getAttribute('data-fetched-at');
    if (fetchedAt !== null && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(fetchedAt) || !Number.isFinite(Date.parse(fetchedAt)) || new Date(fetchedAt).toISOString() !== fetchedAt)) return null;
    if ((hasPhoto || description) && fetchedAt === null) return null;
    if (description && (description.nodeName !== 'P' || plain(description, 500) === null)) return null;
    return {id: match[1], title, fingerprint: children.map(node => node.outerHTML).join('') + '|' + fetchedAt};
  }
  function close(state, restoreFocus) {
    if (state.frame) state.frame.remove();
    state.frame = null;
    state.open.setAttribute('aria-expanded', 'false');
    state.close.hidden = true;
    if (restoreFocus && state.open.isConnected) state.open.focus();
  }
  function remove(card, state) {
    close(state, false);
    state.controls.remove();
    active.delete(card);
  }
  function install(card, descriptor) {
    const controls = document.createElement('div'); controls.className = 'weact-video-controls';
    const open = document.createElement('button'); open.type = 'button'; open.textContent = '동영상 보기';
    const closeButton = document.createElement('button'); closeButton.type = 'button'; closeButton.textContent = '동영상 닫기'; closeButton.hidden = true;
    const frameId = 'weact-link-video-' + (++nextId);
    open.setAttribute('aria-controls', frameId); open.setAttribute('aria-expanded', 'false');
    controls.append(open, closeButton);
    const state = {controls, open, close: closeButton, frame: null, fingerprint: descriptor.fingerprint};
    active.set(card, state); card.append(controls);
    open.addEventListener('click', () => {
      if (card.closest('[inert]')) return;
      const current = read(card, state);
      if (!current || current.fingerprint !== state.fingerprint) { remove(card, state); reconcile(); return; }
      if (state.frame) return;
      const frame = document.createElement('iframe'); frame.className = 'weact-video-frame'; frame.id = frameId;
      frame.title = '유튜브 동영상: ' + current.title;
      frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      frame.setAttribute('allow', 'encrypted-media; picture-in-picture; fullscreen');
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-presentation');
      frame.setAttribute('loading', 'eager'); frame.allowFullscreen = true;
      frame.src = 'https://www.youtube-nocookie.com/embed/' + current.id + '?autoplay=0&playsinline=1&rel=0';
      state.frame = frame; card.append(frame); state.open.setAttribute('aria-expanded', 'true'); state.close.hidden = false;
    });
    closeButton.addEventListener('click', () => close(state, true));
  }
  function reconcile() {
    for (const [card, state] of active) {
      const current = read(card, state);
      if (!current || current.fingerprint !== state.fingerprint || state.controls.parentNode !== card) { remove(card, state); continue; }
      if (card.closest('[inert]') && state.frame) close(state, false);
      if (state.frame && (state.frame.parentNode !== card || !exact(state.frame, ['class','id','title','referrerpolicy','allow','sandbox','loading','allowfullscreen','src'])
        || state.frame.className !== 'weact-video-frame' || state.frame.id !== state.open.getAttribute('aria-controls')
        || state.frame.getAttribute('src') !== 'https://www.youtube-nocookie.com/embed/' + current.id + '?autoplay=0&playsinline=1&rel=0'
        || state.frame.title !== '유튜브 동영상: ' + current.title
        || state.frame.getAttribute('referrerpolicy') !== 'strict-origin-when-cross-origin'
        || state.frame.getAttribute('allow') !== 'encrypted-media; picture-in-picture; fullscreen'
        || state.frame.getAttribute('sandbox') !== 'allow-scripts allow-same-origin allow-presentation'
        || state.frame.getAttribute('loading') !== 'eager')) close(state, false);
    }
    for (const card of document.querySelectorAll(selector)) {
      if (active.has(card)) continue;
      const descriptor = read(card, null);
      if (descriptor) install(card, descriptor);
    }
  }
  function init() {
    if (!document.body) return;
    reconcile();
    if (!observer) {
      observer = new MutationObserver(reconcile);
      observer.observe(document.body, {subtree: true, childList: true, attributes: true, characterData: true});
    }
  }
  function destroy() {
    if (observer) observer.disconnect(); observer = null;
    for (const [card, state] of active) remove(card, state);
  }
  window.WeactLinkPlayer = Object.freeze({init, destroy});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once: true});
  else init();
})(window, document);
