// IW-Builder Toolkit: page tweaks and exporters for Infinite Worlds, in one userscript.
// script/build.mjs wraps this file with the userscript header and the two exporters (debug/ and cost/).
// Every feature can be switched off from the toolkit panel (the "IW" button, bottom left); the choice is
// kept in this browser for this site.

/* global IW_EXPORTERS */
(() => {
  'use strict';
  if (window.IWToolkit) return;

  // ---------- IW's connection, from page load ----------
  // The debug exporter needs IW's own WebSocket. Watching it from the start means the exporter does not have
  // to wait for the page's next keep-alive message. Nothing is sent or changed: the page's messages pass through.
  // Hooked again once the page has loaded, in case a script swapped in another WebSocket class.
  function watchSocket() {
    const proto = window.WebSocket && window.WebSocket.prototype;
    if (!proto || proto.send.__iwToolkit) return;
    const send = proto.send;
    const watched = function (data) {
      if (/\/_\/ws\//.test(this.url || '') && (!window.__iwSocket || window.__iwSocket.readyState > 1)) window.__iwSocket = this;
      return send.call(this, data);
    };
    watched.__iwToolkit = true;
    proto.send = watched;
  }
  watchSocket();

  // ---------- Settings ----------
  const FEATURES = {
    light: {label: 'Light mode', help: 'Shows IW light instead of dark, on every page (story, menus, editor); pictures and videos keep their real colors. Off by default', group: 'Story Mode', on: false},
    layout: {label: 'Reading layout', help: 'Pictures and videos fit the window below the top bar (drag the corner at the bottom right of a picture to make it smaller); wider page and dialogs; wider Illustration details', group: 'Story Mode', on: true},
    follow: {label: 'Picture follows the text', help: 'The turn\'s picture or video moves down beside the text as you scroll', group: 'Story Mode', on: true},
    keys: {label: 'Keyboard shortcuts', help: '1-3 pick an option, 4 action box, 5 AI box, a/s previous/next image, e image instructions, g generate images, arrows page Community Worlds, Esc closes a one-button dialog or leaves a text box', group: 'Story Mode', on: true},
    secrets: {label: 'Always show secret info', help: 'Presses Reveal secret information on each turn (Storyteller mode)', group: 'Story Mode', on: true},
    discord: {label: 'Close the Discord popup', help: 'Closes IW\'s invitation to its Discord server', group: 'Story Mode', on: true},
    options: {label: 'Record offered options', help: 'Keeps the options each turn offered, which no export keeps; download them from this panel', group: 'Story Mode', on: true},
    editor: {label: 'Wider editor fields', help: 'In the world editor, Name boxes fill their row, and the Description and Updating Instructions boxes of a Modify tracked item details effect can be dragged wider', group: 'Editor Mode', on: true},
    reorder: {label: 'Drag to reorder', help: 'In the world editor, drag the ⠿ grip at the top left of a block, character, tracked item, trigger, effect or condition to a new place; the toolkit then presses its up or down arrow for you, as many times as needed', group: 'Editor Mode', on: true},
  };
  const KEY = 'iw-builder-toolkit';
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
  const on = name => saved[name] ?? FEATURES[name].on;
  const set = (name, value) => { saved[name] = !!value; try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private mode */ } apply(); };

  const norm = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const visible = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const typing = () => { const a = document.activeElement; return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable); };
  const ready = fn => document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn, {once: true}) : fn();

  // ---------- Styles ----------
  const CSS = {
    // Light mode turns the whole page's colors around (dark becomes light, hues kept), then turns pictures, videos and
    // inline background pictures back, so it needs none of IW's class names and works on any of its interfaces.
    light: `
      html { filter: invert(1) hue-rotate(180deg); background: #000; }
      img, video, canvas, iframe, [style*="background-image"] { filter: invert(1) hue-rotate(180deg); }`,
    layout: `
      .anvil-panel-section .has-components .anvil-spacing-above-small[style="min-height: 20px; text-align: center; overflow: clip; position: relative;"] > img {
        transition: margin-top 0.2s ease-out; width: auto !important; max-height: var(--iwtk-pic-max) !important; }
      .iwtk-pic-handle { position: absolute; z-index: 3; width: 22px; height: 22px; cursor: nwse-resize; touch-action: none; opacity: .35;
        border-right: 3px solid #d0bcff; border-bottom: 3px solid #d0bcff; border-bottom-right-radius: 6px; transition: opacity .15s; }
      .anvil-image:hover > .iwtk-pic-handle, .iwtk-pic-handle.iwtk-on { opacity: 1; }
      div.iw-video-player { transition: top 0.2s ease-out; width: 465px !important; height: 605px !important; }
      div.iw-video-player video { object-fit: contain !important; }
      div.iw-video-player, div.iw-video-player video { max-height: var(--iwtk-pic-max) !important; }
      .anvil-panel-section-container { max-width: 2000px !important; }
      .modal-lg, .modal-dialog:has(.anvil-role-saveload-dialog) { width: 90% !important; }
      @media (min-width: 768px) { .modal-sm { width: min(90vw, max(800px, 60%)); } }`,
    // The classes are added by markEditor(): CSS alone can't tell a Name box or these two effect fields apart.
    editor: `
      .anvil-panel-col.iwtk-name-col { flex: 1 1 0 !important; }
      .anvil-panel-col.iwtk-side-col { flex: 0 0 auto !important; }
      .flow-panel-item.iwtk-name { flex: 1 1 250px !important; width: auto !important; }
      .flow-panel-item.iwtk-name > input { width: 100% !important; }
      .flow-panel-item.iwtk-name-hint { flex-basis: 100% !important; }
      .flow-panel-item.iwtk-wide { width: auto !important; flex: 0 1 auto !important; max-width: 100%; }
      .iwtk-wide .ps-etb-row-wrap { min-width: 0; }
      .iwtk-wide .ps-etb-row.ps-etb-resizable { resize: both; width: 400px; min-width: 160px; max-width: 100%; }`,
    reorder: `
      .iwtk-dragitem { position: relative; }
      .iwtk-grip { position: absolute; left: 4px; top: 12px; z-index: 5; width: 20px; height: 28px; display: flex; align-items: center; justify-content: center;
        color: #938F99; cursor: grab; font-size: 18px; line-height: 1; border-radius: 4px; user-select: none; touch-action: none; }
      html.iwtk-grabbing, html.iwtk-grabbing * { cursor: grabbing !important; user-select: none !important; }
      .iwtk-grip.iwtk-grip-tall { top: 6px; width: 24px; height: 96px; align-items: flex-start; padding-top: 25px; box-sizing: border-box; }
      .iwtk-grip:hover { color: #d0bcff; background: rgba(208, 188, 255, .12); }
      .iwtk-dragging { opacity: .45; }
      .iwtk-drop-before { box-shadow: 0 -3px 0 #d0bcff; }
      .iwtk-drop-after { box-shadow: 0 3px 0 #d0bcff; }
      .iwtk-busy { position: fixed; inset: 0; z-index: 2147483646; cursor: progress; }
      .iwtk-busy > div { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); background: #1d1b20; color: #e6e1e5;
        border: 1px solid #938F99; border-radius: 8px; padding: 8px 14px; font: 14px system-ui, sans-serif; }`,
  };
  const styles = {};
  // Text size for the story (IW's is 16 px) and picture size (a share of the window height below IW's top bar).
  const TEXT_SIZES = {Normal: 0, Large: 18, Larger: 20};
  const textSize = () => TEXT_SIZES[saved.textSize] !== undefined ? saved.textSize : 'Normal';
  const picScale = () => Math.min(1, Math.max(0.3, +saved.picScale || 1));
  const savePrefs = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* private mode */ } };
  let lastMax = '';
  function sizeVars() { // the picture's height limit: what is left of the window below the top bar, times the chosen size
    const bar = document.querySelector('header.iw-top-bar'), h = bar ? bar.offsetHeight : 0;
    const max = `calc((100vh - ${h + 12}px) * ${picScale()})`;
    if (max !== lastMax) { lastMax = max; document.documentElement.style.setProperty('--iwtk-pic-max', max); }
  }
  function applyStyles() {
    const root = document.head || document.documentElement;
    if (!root) return; // before the page exists (run at document-start): the DOMContentLoaded call adds them
    for (const [name, css] of Object.entries(CSS)) {
      if (on(name) && !styles[name]) { styles[name] = document.createElement('style'); styles[name].textContent = css; root.appendChild(styles[name]); }
      if (!on(name) && styles[name]) { styles[name].remove(); delete styles[name]; }
    }
    const px = TEXT_SIZES[textSize()];
    if (!styles.text) { styles.text = document.createElement('style'); root.appendChild(styles.text); }
    styles.text.textContent = px ? `.anvil-role-full-height-form .anvil-rich-text, .anvil-role-full-height-form .anvil-role-secondary-text,
      .anvil-role-full-height-form .anvil-role-option-button { font-size: ${px}px !important; }` : '';
    sizeVars();
  }

  // ---------- Keyboard shortcuts ----------
  const clickFirst = (sel, i = 0) => { const b = $$(sel)[i]; if (b) b.click(); };
  document.addEventListener('keyup', e => {
    if (!on('keys') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (typing()) { if (e.key === 'Escape') document.activeElement.blur(); return; }
    switch (e.key) {
      case 'ArrowLeft': { const b = $$('[data-page="prev"]').pop(); if (b) b.click(); break; }
      case 'ArrowRight': { const b = $$('[data-page="next"]').pop(); if (b) b.click(); break; }
      case 'e':
        if (!$$('div.modal.alert-modal').length) clickFirst('[title="View/modify image instructions"] button');
        else $$('button.close').forEach(b => b.click());
        break;
      case 'g': { const s = $$('span').find(x => x.textContent.includes('Generate images for current turn')); if (s && s.parentElement) s.parentElement.click(); break; }
      case 'a': clickFirst('div[title="Previous image"] button'); break;
      case 's': clickFirst('div[title="Next image"] button'); break;
      case '1': case '2': case '3': clickFirst('[anvil-role="option-button"] button', +e.key - 1); break;
      case '4': { const t = $$('textarea')[0]; if (t) t.focus(); break; }
      case '5': { const t = $$('textarea')[1]; if (t) t.focus(); break; }
      case 'Escape': { const b = $$('.modal-content button').filter(visible); if (b.length === 1) b[0].click(); break; }
    }
  });

  // ---------- Picture follows the text ----------
  // Moves the turn's picture (and video) down as you scroll, without pushing the page footer down.
  const imgState = new WeakMap();
  const offsetTop = el => el.getBoundingClientRect().top + window.scrollY;
  function positionTop(el) { // like jQuery's .position().top
    let p = el.offsetParent;
    while (p && p !== document.documentElement && getComputedStyle(p).position === 'static') p = p.offsetParent;
    const parentTop = !p || p === document.documentElement || p === document.body ? 0 : offsetTop(p) + (parseFloat(getComputedStyle(p).borderTopWidth) || 0);
    return offsetTop(el) - parentTop - (parseFloat(getComputedStyle(el).marginTop) || 0);
  }
  let skip = 0;
  function follow() {
    const images = $$('div.column-panel.col-padding-huge').filter(d => d.querySelector('img') && !d.classList.contains('anvil-role-full-height-form'));
    const videos = $$('div.iw-video-player');
    if (!images.length && !videos.length) return;
    const img = images[0] && images[0].querySelector('img');
    if (!img) return;
    const holder = $$('.anvil-role-full-height-form > div').find(d => d.contains(img));
    if (!holder) return;
    const bar = document.querySelector('header.iw-top-bar');
    const pos = Math.floor(Math.max(0, document.documentElement.scrollTop - Math.ceil(positionTop(holder)) + (bar ? bar.offsetHeight : 0)));
    const mtop = parseFloat(getComputedStyle(img).marginTop) || 0, diff = pos - mtop;
    const st = imgState.get(img) || {}; imgState.set(img, st);
    const turn = $$('.anvil-role-secondary-text .label-text').filter(x => x.textContent.includes('Turn number')).map(x => x.textContent).join('');
    let limit = Infinity;
    if (st.turn !== turn) { st.turn = turn; delete st.limit; skip = 3; }
    else if (diff < -80) delete st.limit;
    else limit = st.limit ?? Infinity;
    const loaded = $$('i.left.fa-redo, i.left.fa-floppy-o').some(visible);
    if (!loaded) limit = Infinity;
    if ((pos <= limit || mtop < limit) && Math.abs(diff) >= 4) {
      const footerEl = document.querySelector('[anvil-role="footer-panel"]'), footer = footerEl ? offsetTop(footerEl) : Infinity;
      img.style.marginTop = Math.min(pos, limit) + 'px';
      videos.forEach(v => { v.style.top = Math.min(pos, limit) + 'px'; });
      if (loaded && skip-- <= 0 && diff > 0) {
        setTimeout(() => { // if the footer moved down, the picture went too far: hold it there
          const f = document.querySelector('[anvil-role="footer-panel"]');
          if (f && offsetTop(f) > footer + 4) {
            const newLimit = Math.round((parseFloat(getComputedStyle(img).marginTop) || 0) + footer - offsetTop(f));
            st.limit = newLimit; img.style.marginTop = newLimit + 'px';
            videos.forEach(v => { v.style.top = newLimit + 'px'; });
          }
        }, 100);
      }
    }
  }

  // ---------- Picture size handle ----------
  // A corner on the turn's picture: drag it up to make the picture smaller (down to 30% of the window height) or down to
  // make it bigger again (up to the full height below the top bar). Double-click it for the full size. Kept per browser.
  let handle = null, sizing = null;
  function placeHandle() {
    const img = $$('div.column-panel.col-padding-huge img').find(i => i.parentElement.classList.contains('anvil-image') && visible(i));
    if (!on('layout') || !img) { if (handle) handle.remove(); return; }
    if (!handle) {
      handle = document.createElement('div'); handle.className = 'iwtk-pic-handle'; handle.title = 'Drag to resize the picture; double-click for full size';
      handle.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        const cur = handle.parentElement.querySelector('img');
        sizing = {y: e.clientY, h: cur.offsetHeight, scale: picScale()};
        handle.setPointerCapture(e.pointerId); handle.classList.add('iwtk-on');
      });
      handle.addEventListener('pointermove', e => {
        if (!sizing) return;
        saved.picScale = Math.round(100 * Math.min(1, Math.max(0.3, sizing.scale * (sizing.h + e.clientY - sizing.y) / sizing.h))) / 100; sizeVars(); placeHandle();
      });
      const stop = () => { if (!sizing) return; sizing = null; handle.classList.remove('iwtk-on'); savePrefs(); refreshPanel(); };
      handle.addEventListener('pointerup', stop); handle.addEventListener('pointercancel', stop);
      handle.addEventListener('dblclick', () => { saved.picScale = 1; savePrefs(); sizeVars(); refreshPanel(); });
    }
    if (handle.parentElement !== img.parentElement) img.parentElement.appendChild(handle);
    handle.style.left = (img.offsetLeft + img.offsetWidth - 24) + 'px';
    handle.style.top = (img.offsetTop + img.offsetHeight - 24) + 'px';
  }

  // ---------- Always show secret info, close the Discord popup ----------
  function revealSecrets() {
    for (const b of $$('[title^="Reveal secret information"] button')) if (visible(b) && b.querySelector('i.fa-eye')) b.click();
  }
  function closeDiscord() {
    if (document.querySelector('.modal-content a[href="https://discord.gg/eJKbKwdArY"]')) $$('.modal-content .btn-success').forEach(b => b.click());
  }

  // ---------- Wider editor fields ----------
  // Name boxes (blocks, characters, tracked items, triggers) sit in a fixed 250 px slot beside a half-width column of
  // buttons. Each is marked once: the box fills its row, the button column shrinks to its buttons, and the hint under
  // it keeps its own line. The Description and Updating Instructions boxes of a Modify tracked item details effect
  // get a width you can drag (IW lets them grow only in height).
  const WIDE = new Set(['Change Item Description', 'Change Updating Instructions']);
  const labelBefore = item => { // the text of the nearest earlier item in the row that has some (spacers have none)
    for (let s = item.previousElementSibling; s; s = s.previousElementSibling) { const t = s.textContent.trim(); if (t) return t; }
    return '';
  };
  function markEditor() {
    for (const input of $$('.flow-panel-item:not(.iwtk-seen) > input.anvil-text-box')) {
      const item = input.parentElement; item.classList.add('iwtk-seen');
      if (labelBefore(item) !== 'Name:') continue;
      item.classList.add('iwtk-name');
      for (let s = item.nextElementSibling; s; s = s.nextElementSibling) if (s.textContent.trim()) s.classList.add('iwtk-name-hint');
      let col = item.parentElement;
      while (col && !(col.classList.contains('anvil-panel-col') && col.parentElement && col.parentElement.children.length > 1)) col = col.parentElement;
      if (col) { col.classList.add('iwtk-name-col'); for (const s of col.parentElement.children) if (s !== col) s.classList.add('iwtk-side-col'); }
    }
    for (const item of $$('.flow-panel-item:not(.iwtk-seen):has(> .anvil-container .ps-etb-outer)')) {
      item.classList.add('iwtk-seen');
      if (WIDE.has(labelBefore(item))) item.classList.add('iwtk-wide');
    }
  }

  // ---------- Drag to reorder ----------
  // IW's editor moves a block, character, tracked item, trigger, effect or condition one place per click of its up or
  // down arrow, and redraws the whole list after each click. Each item gets a grip; dropping it elsewhere in the same
  // list presses that item's own arrow as many times as needed, so IW itself does the moving and keeps its data right.
  // Lists use angle icons, effects and conditions chevrons; the arrow buttons have no text (unlike the Name: toggle).
  const isArrow = (b, dir) => !b.textContent.trim() && !!b.querySelector(`i.fa-angle-${dir}, i.fa-chevron-${dir}`);
  const ownArrow = (item, dir) => $$('button', item).find(b => isArrow(b, dir)); // an item's own arrows come before any nested item's
  // The list entry an arrow moves: the lowest ancestor with a sibling that has an arrow at the same depth, as entries
  // of one list share a template. (Depth matters: a tracked item's header sits beside its own list of fields.)
  const depthIn = (el, top) => { let d = 0; for (let x = el; x && x !== top; x = x.parentElement) d++; return d; };
  function itemOfArrow(btn) {
    for (let x = btn, d = 0; x.parentElement && x.parentElement !== document.body; x = x.parentElement, d++) {
      if (x.parentElement.children.length < 2) continue;
      for (const s of x.parentElement.children)
        if (s !== x && $$('button', s).some(b => isArrow(b, 'down') && depthIn(b, s) === d)) return x;
    }
    return null;
  }
  let drag = null, dropMark = null, moving = false;
  function markDrag() {
    for (const btn of $$('button:not(.iwtk-arrow-seen)')) {
      if (!isArrow(btn, 'down')) continue;
      btn.classList.add('iwtk-arrow-seen');
      const item = itemOfArrow(btn);
      if (!item || item.classList.contains('iwtk-dragitem') || ownArrow(item, 'down') !== btn || !ownArrow(item, 'up')) continue;
      item.classList.add('iwtk-dragitem');
      const grip = document.createElement('span');
      grip.className = 'iwtk-grip'; grip.textContent = '⠿'; grip.title = 'Drag to move';
      // An entry with a Name: header (block, character, tracked item, trigger) gets a strip down its left edge as far as
      // the hint under the name, with the dots level with "Name:"; conditions and effects keep a small grip in the corner.
      if ($$('button', item).some(b => b.textContent.trim() === 'Name:')) grip.classList.add('iwtk-grip-tall');
      item.prepend(grip);
    }
  }
  // Pointer events rather than HTML drag and drop, so it works with a finger as well as a mouse.
  const dragItemAt = (x, y, list) => {
    let el = document.elementFromPoint(x, y), it = el && el.closest('.iwtk-dragitem');
    while (it && it.parentElement !== list) it = it.parentElement && it.parentElement.closest('.iwtk-dragitem');
    return it;
  };
  const clearMark = () => { if (dropMark) dropMark.classList.remove('iwtk-drop-before', 'iwtk-drop-after'); dropMark = null; };
  function autoScroll() { // scroll while the pointer is held near the top or bottom of the window
    if (!drag) return;
    const edge = 70, y = drag.y, v = y < edge ? -(edge - y) / 3 : y > innerHeight - edge ? (y - innerHeight + edge) / 3 : 0;
    if (v) { scrollBy(0, v); markDrop(drag.x, drag.y); }
    requestAnimationFrame(autoScroll);
  }
  function markDrop(x, y) {
    clearMark();
    const over = dragItemAt(x, y, drag.list);
    if (!over || over === drag.item) return;
    const r = over.getBoundingClientRect();
    over.classList.add(y < r.top + r.height / 2 ? 'iwtk-drop-before' : 'iwtk-drop-after'); dropMark = over;
  }
  document.addEventListener('pointerdown', e => {
    const grip = e.target.closest && e.target.closest('.iwtk-grip');
    if (!grip || e.button !== 0 || !on('reorder') || moving) return;
    e.preventDefault();
    const item = grip.parentElement;
    drag = {item, list: item.parentElement, grip, x: e.clientX, y: e.clientY};
    try { grip.setPointerCapture(e.pointerId); } catch { /* still works without */ }
    item.classList.add('iwtk-dragging'); document.documentElement.classList.add('iwtk-grabbing');
    requestAnimationFrame(autoScroll);
  }, true);
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    e.preventDefault(); drag.x = e.clientX; drag.y = e.clientY; markDrop(e.clientX, e.clientY);
  }, true);
  const endDrag = drop => {
    if (!drag) return;
    const {item, list} = drag, mark = dropMark, after = !!mark && mark.classList.contains('iwtk-drop-after');
    item.classList.remove('iwtk-dragging'); document.documentElement.classList.remove('iwtk-grabbing'); clearMark(); drag = null;
    if (!drop || !mark) return;
    const kids = [...list.children], from = kids.indexOf(item), at = kids.indexOf(mark) + (after ? 1 : 0), to = at > from ? at - 1 : at;
    if (from >= 0 && to !== from) moveTo(list, from, to);
  };
  document.addEventListener('pointerup', e => { if (drag) { markDrop(e.clientX, e.clientY); endDrag(true); } }, true);
  document.addEventListener('pointercancel', () => endDrag(false), true);
  document.addEventListener('keydown', e => { if (drag && e.key === 'Escape') endDrag(false); }, true);
  // IW redraws the list after each click, sometimes at once and sometimes a moment later, and an old entry's arrows
  // still move the item it was drawn for. So the moving item is followed by its text: each click waits until the item
  // shows up one place further on before the next.
  const sig = el => [...el.querySelectorAll('input, textarea')].map(i => i.value).join('|') + '|' + el.textContent.replace(/⠿/g, '').slice(0, 300);
  const until = (test, ms) => new Promise(done => {
    const t0 = Date.now(), tick = () => test() ? done(true) : Date.now() - t0 > ms ? done(false) : setTimeout(tick, 40);
    tick();
  });
  async function moveTo(list, from, to) {
    moving = true;
    const dir = to > from ? 'down' : 'up', step = dir === 'down' ? 1 : -1, steps = Math.abs(to - from);
    const id = sig(list.children[from]);
    const busy = document.createElement('div'); busy.className = 'iwtk-busy'; busy.innerHTML = '<div></div>'; document.body.appendChild(busy);
    let at = from, note = '';
    try {
      for (let i = 0; i < steps; i++) {
        busy.firstChild.textContent = `Moving… ${i + 1} of ${steps}`;
        await new Promise(r => setTimeout(r, 30)); // let the message show: each IW redraw holds up the page for a moment
        const entry = list.children[at], btn = entry && ownArrow(entry, dir);
        if (!btn || btn.disabled || sig(entry) !== id) { note = 'the list changed'; break; }
        btn.click();
        if (!await until(() => list.children[at + step] && sig(list.children[at + step]) === id, 20000)) { note = 'IW did not redraw the list'; break; }
        at += step;
      }
    } finally { busy.remove(); moving = false; }
    if (note) alertBox(`Stopped after ${Math.abs(at - from)} of ${steps} moves: ${note}.`);
  }
  function alertBox(text) { // a short note at the bottom of the page (a real alert() would block the page)
    const n = document.createElement('div'); n.className = 'iwtk-busy'; n.style.pointerEvents = 'none'; n.innerHTML = '<div></div>'; n.firstChild.textContent = text;
    document.body.appendChild(n); setTimeout(() => n.remove(), 5000);
  }

  // ---------- Record offered options ----------
  // IW shows the offered options only while a turn waits for your action, and neither Export story nor the debug
  // export keeps them afterwards. Every 1.5 seconds this reads the turn heading and the option buttons, and stores
  // {world, character, turn, options} in this browser once the turn is idle. Read only: no clicks, no requests.
  const DB = 'iw-options-log', STORE = 'turns';
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, {keyPath: 'key'});
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const tx = async (mode, fn) => { const db = await openDb(); return new Promise((res, rej) => { const t = db.transaction(STORE, mode), q = fn(t.objectStore(STORE)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  const options = {
    list: () => tx('readonly', s => s.getAll()),
    clear: async () => { await tx('readwrite', s => s.clear()); lastOptions = ''; refreshPanel(); },
  };
  function heading() { // "<world> - <character>, turn <n>"
    const h = $$('h1,h2,h3,h4,div,span').find(e => e.children.length === 0 && /,\s*turn\s+\d+\s*$/i.test(norm(e.textContent)) && visible(e));
    const m = h && norm(h.textContent).match(/^(.*?)\s*[-–—]\s*(.*?),\s*turn\s+(\d+)\s*$/i);
    return m ? {world: m[1], character: m[2], turn: +m[3]} : null;
  }
  function offered() { // the option buttons sit above "Or type any action you want below"
    const label = $$('body *').find(e => e.children.length === 0 && /Or type any action you want below/i.test(e.textContent) && visible(e));
    if (!label) return null;
    return $$('button').filter(b => visible(b) && (b.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING) && norm(b.innerText).length >= 12 && !b.closest('[role=dialog],.modal'))
      .map(b => norm(b.innerText)).slice(-6);
  }
  let lastOptions = '';
  async function recordOptions() {
    try {
      const h = heading();
      if (!h || $$('button,a').some(b => visible(b) && /^Cancel turn$/i.test(norm(b.innerText))) || !$$('button').some(b => visible(b) && /^Take action$/i.test(norm(b.innerText)))) return;
      const o = offered(); if (!o || !o.length) return;
      const key = h.world + '|' + h.character + '|' + h.turn, sig = key + '|' + o.join('␟');
      if (sig === lastOptions) return; lastOptions = sig;
      await tx('readwrite', s => s.put({key, ...h, options: o, seenAt: new Date().toISOString()}));
      refreshPanel();
    } catch (e) { console.warn('IW-Builder Toolkit, options:', e); }
  }
  async function downloadOptions() {
    const all = await options.list();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(all, null, 1)], {type: 'application/json'}));
    a.download = 'IW-Options-' + new Date().toISOString().slice(0, 19).replaceAll(':', '-') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- Panel ----------
  let panel, button;
  function buildPanel() {
    button = document.createElement('button');
    button.textContent = 'IW'; button.title = 'IW-Builder Toolkit';
    button.style.cssText = 'position:fixed;left:8px;bottom:max(8px,env(safe-area-inset-bottom));z-index:2147483646;padding:3px 8px;border-radius:6px;border:1px solid #6b5fb5;background:#1b1830;color:#eee;font:12px system-ui,sans-serif;opacity:.6;cursor:pointer';
    panel = document.createElement('div');
    panel.style.cssText = 'position:fixed;left:8px;bottom:calc(max(8px,env(safe-area-inset-bottom)) + 30px);z-index:2147483646;width:min(340px,calc(100vw - 16px));box-sizing:border-box;padding:10px 12px;border-radius:10px;background:#1b1830;color:#eee;font:13px/1.4 system-ui,sans-serif;box-shadow:0 4px 20px rgba(0,0,0,.5);border:1px solid #6b5fb5;display:none';
    button.onclick = () => { panel.style.display = panel.style.display === 'none' ? 'block' : 'none'; refreshPanel(); };
    document.body.append(panel, button);
  }
  const act = (label, title, fn) => { const b = document.createElement('button'); b.textContent = label; b.title = title; b.style.cssText = 'margin:4px 6px 0 0;padding:4px 9px;border-radius:6px;border:1px solid #888;background:#2a2645;color:#eee;font:inherit;cursor:pointer'; b.onclick = fn; return b; };
  async function refreshPanel() {
    if (!panel) return;
    let count = 0; try { count = (await options.list()).length; } catch { /* no IndexedDB */ }
    button.textContent = on('options') && count ? 'IW · ' + count : 'IW';
    if (panel.style.display === 'none') return;
    panel.replaceChildren();
    const h = document.createElement('div'); h.textContent = 'IW-Builder Toolkit'; h.style.cssText = 'font-weight:600;margin-bottom:6px'; panel.append(h);
    let group = '';
    const sizeRows = () => {
      const row = (label, kids) => { const r = document.createElement('div'); r.style.cssText = 'display:flex;gap:6px;align-items:center;margin:5px 0 3px;flex-wrap:wrap'; const l = document.createElement('span'); l.textContent = label; l.style.minWidth = '74px'; r.append(l, ...kids); return r; };
      const pick = (name, current, fn) => { const b = act(name, '', fn); b.style.margin = '0'; b.style.padding = '2px 8px'; if (name === current) { b.style.background = '#6b5fb5'; b.style.borderColor = '#d0bcff'; } return b; };
      panel.append(row('Text size', Object.keys(TEXT_SIZES).map(n => pick(n, textSize(), () => { saved.textSize = n; savePrefs(); apply(); }))));
      const pct = Math.round(picScale() * 100), note = document.createElement('span');
      note.textContent = pct === 100 ? 'fits the window' : pct + '% of the window'; note.style.color = '#bbb';
      const kids = [note]; if (pct !== 100) kids.push(pick('Full size', '', () => { saved.picScale = 1; savePrefs(); apply(); }));
      const r = row('Picture', kids); r.title = 'Drag the corner at the bottom right of the turn\'s picture to resize it (needs Reading layout)'; panel.append(r);
    };
    for (const [name, f] of Object.entries(FEATURES)) {
      if (f.group !== group) {
        if (group === 'Story Mode') sizeRows();
        group = f.group;
        const g = document.createElement('div'); g.textContent = group;
        g.style.cssText = 'margin:8px 0 2px;font-size:12px;font-weight:600;color:#a99fe0';
        panel.append(g);
      }
      const row = document.createElement('label'); row.title = f.help; row.style.cssText = 'display:flex;gap:8px;align-items:center;margin:3px 0;cursor:pointer';
      const box = document.createElement('input'); box.type = 'checkbox'; box.checked = on(name); box.onchange = () => set(name, box.checked);
      row.append(box, document.createTextNode(f.label)); panel.append(row);
    }
    const exports = document.createElement('div'); exports.style.marginTop = '6px';
    exports.append(
      act('Debug export', 'Every turn\'s debug data for the open game (TXT and JSON). Not while a turn is generating.', () => { panel.style.display = 'none'; IW_EXPORTERS.debug(); }),
      act('Cost export', 'Your credit history with each turn\'s cost breakdown (CSV and JSON). Open Credit activity first.', () => { panel.style.display = 'none'; IW_EXPORTERS.cost(); }),
    );
    const log = document.createElement('div');
    log.append(
      act('Options (' + count + ')', 'Download the recorded offered options (JSON)', downloadOptions),
      act('Clear', 'Empty the recorded offered options', () => { if (confirm('Delete the ' + count + ' recorded turns of offered options?')) options.clear(); }),
    );
    panel.append(exports, log);
  }

  // ---------- Start ----------
  function apply() {
    applyStyles(); refreshPanel();
    if (!on('reorder')) { // take the grips out again
      $$('.iwtk-grip').forEach(g => g.remove());
      $$('.iwtk-dragitem').forEach(x => x.classList.remove('iwtk-dragitem'));
      $$('.iwtk-arrow-seen').forEach(b => b.classList.remove('iwtk-arrow-seen'));
    } else if (document.body) markDrag();
  }
  applyStyles();
  ready(() => {
    watchSocket(); applyStyles(); buildPanel(); refreshPanel();
    let queued = false;
    new MutationObserver(() => {
      if (queued) return; queued = true;
      requestAnimationFrame(() => { queued = false; if (on('secrets')) revealSecrets(); if (on('discord')) closeDiscord(); if (on('editor')) markEditor(); if (on('reorder')) markDrag(); });
    }).observe(document.body, {childList: true, subtree: true});
    setInterval(() => {
      if (on('follow')) try { follow(); } catch { /* the page is between views */ }
      try { sizeVars(); placeHandle(); } catch { /* the page is between views */ }
    }, 200);
    setInterval(() => { if (on('options')) recordOptions(); }, 1500);
  });

  window.IWToolkit = {version: typeof IW_TOOLKIT_VERSION === 'string' ? IW_TOOLKIT_VERSION : 'source', features: Object.keys(FEATURES), on, set,
    debugExport: () => IW_EXPORTERS.debug(), costExport: () => IW_EXPORTERS.cost(), options};
})();
