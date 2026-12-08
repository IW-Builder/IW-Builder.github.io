/* IW Debug Exporter - bookmarklet edition (readable source).
 * Use on infiniteworlds.app (or IW's beta interface) with a game open (not while a turn is generating).
 * For every turn of the game it collects what World debug tools shows: the
 * evaluation, thinking (if the model has any), triggers fired, active
 * instruction blocks, matched lore, PawScript results and errors, and the
 * long term memory the storyteller used on that turn, and the image
 * instructions (the wrench under the image) on turns that made an image.
 * Downloads a readable .txt and a full .json. Read-only: it takes no game
 * actions, and puts the game back on the turn you were viewing.
 */
(() => {
  if (window.__iwDebugRunning) { alert('IW Debug Exporter is already running.'); return; }
  if (!/(^|\.)infiniteworlds\.app$|\.infinite-worlds\.enterprise\.anvil\.app$/.test(location.hostname)) { alert('Open Infinite Worlds first (infiniteworlds.app or its beta interface), then click the bookmark.'); return; }
  window.__iwDebugRunning = true;
  // Phones and tablets: bigger buttons, and the files are saved by a tap
  // (Share, Save TXT, Save JSON), since mobile browsers block or ask about
  // downloads that don't come from a tap.
  const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;

  // Status box
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));max-width:min(340px,calc(100vw - 24px));box-sizing:border-box;padding:12px 14px;border-radius:10px;background:#1b1830;color:#eee;font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 20px rgba(0,0,0,.5);border:1px solid #6b5fb5';
  const text = document.createElement('div');
  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:8px';
  const button = label => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'padding:' + (touch ? '9px 14px;font:15px system-ui,sans-serif' : '3px 10px') + ';border-radius:6px;border:1px solid #888;background:#2a2645;color:#eee;cursor:pointer';
    return b;
  };
  const close = button('Stop and save');
  bar.append(close);
  box.append(text, bar);
  document.body.appendChild(box);
  const say = msg => { text.textContent = 'IW Debug Exporter: ' + msg; };

  // Keep the screen on while it runs: a locked screen or another app in front
  // suspends the tab, and IW's connection drops.
  let lock = null, wentHidden = false;
  function keepAwake() {
    if (stopped || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(l => { if (stopped) l.release(); else lock = l; }, () => {});
  }
  function onVisibility() { if (document.hidden) { if (!stopped) wentHidden = true; } else keepAwake(); }
  document.addEventListener('visibilitychange', onVisibility);

  const originalSend = WebSocket.prototype.send;
  const pending = new Map(), late = new Set();
  let socket = null, stopped = false, wrapped = null, original = null, gotSocket;
  const socketReady = new Promise(r => { gotSocket = r; });
  const turns = [];
  let meta = {};

  function finish(msg) {
    stopped = true;
    if (WebSocket.prototype.send === hookedSend) WebSocket.prototype.send = originalSend;
    if (socket && wrapped && socket.onmessage === wrapped) socket.onmessage = original;
    for (const w of pending.values()) clearTimeout(w.timer);
    pending.clear();
    delete window.__iwDebugRunning;
    document.removeEventListener('visibilitychange', onVisibility);
    if (lock) lock.release().catch(() => {});
    lock = null;
    say(msg);
    close.textContent = 'Close';
    close.onclick = () => box.remove();
  }
  close.onclick = () => { if (!stopped) stopRequested = true; };
  let stopRequested = false;

  // Consume replies to our own requests so the IW page never sees them.
  function receive(data) {
    if (typeof data !== 'string' || !(pending.size || late.size)) return false;
    let m; try { m = JSON.parse(data); } catch { return false; }
    if (late.delete(m.id)) return true;
    const w = pending.get(m.id);
    if (!w) return false;
    pending.delete(m.id); clearTimeout(w.timer);
    if (m.response != null) w.resolve(m.response);
    else w.reject(new Error('IW returned an error: ' + JSON.stringify(m.error || m).slice(0, 200)));
    return true;
  }
  function wrap(ws) {
    if (ws.onmessage === wrapped && wrapped) return;
    original = ws.onmessage;
    wrapped = function (e) { if (receive(e.data)) return; if (typeof original === 'function') return original.call(this, e); };
    ws.onmessage = wrapped;
  }
  // Borrow IW's own connection: the next message the page sends (a keep-alive
  // goes out about every 30 seconds) tells us which socket to use.
  function hookedSend(data) {
    if (!socket && this instanceof WebSocket) { socket = this; wrap(this); gotSocket(); }
    return originalSend.call(this, data);
  }
  WebSocket.prototype.send = hookedSend;
  // The IW-Builder Toolkit userscript watches IW's connection from page load and leaves it here, so there is no wait.
  { const known = window.__iwSocket; if (known && known.readyState === WebSocket.OPEN) { socket = known; wrap(known); gotSocket(); } }

  // get_ui_info is what the "Previous turn" / "Next turn" buttons call.
  // change_to_turns_ago is relative to the turn the server is showing:
  // 1 = one turn back, -1 = one turn forward, 0 = stay.
  function call(command, kwargs) {
    return new Promise((resolve, reject) => {
      if (socket.readyState !== WebSocket.OPEN) return reject(new Error('Connection to IW closed. Reload the page and try again.'));
      wrap(socket);
      const id = crypto.randomUUID();
      const timer = setTimeout(() => { pending.delete(id); late.add(id); reject(new Error('IW did not answer in time.')); }, 45000);
      pending.set(id, {resolve, reject, timer});
      originalSend.call(socket, JSON.stringify({type: 'CALL', id, v: 8, args: [], vt_global: [], objects: [], command, kwargs}));
    });
  }
  function step(turnsAgo) {
    return call('get_ui_info', {change_to_turns_ago: turnsAgo, getting_alt_image: false, images_only_just_made: false});
  }

  // Long term memory: what World debug tools > Long term memory shows. The panel
  // asks for it separately (get_turn_long_term_memory), by game id and turn.
  // Games started before IW's memory system have none; one failure stops asking.
  let memoryOff = null;
  async function memory(gameUuid, turn) {
    if (memoryOff) return {available: false, note: memoryOff};
    if (!gameUuid) { memoryOff = 'no game id in the turn view'; return {available: false, note: memoryOff}; }
    try {
      const r = await call('get_turn_long_term_memory', {game_uuid: gameUuid, turn_number: turn});
      if (!r || typeof r !== 'object' || !r.available || !r.summary) {
        memoryOff = 'IW has no long term memory for this game (games started before the memory system have none)';
        return {available: false, note: memoryOff, can_migrate: r && r.can_migrate};
      }
      return {available: true, summary_turn: r.summary_turn, latest_summary_turn: r.latest_summary_turn, recorded: r.recorded,
        editable: r.editable, can_migrate: r.can_migrate, migration: r.migration, summary: r.summary};
    } catch (e) {
      memoryOff = 'could not read the long term memory (' + e.message + ')';
      return {available: false, note: memoryOff};
    }
  }

  // A turn's reply is a list of fields; the prologue's is a named object.
  // Find fields by shape so a reordering in IW shows up as an error, not bad data.
  function view(r) {
    if (!Array.isArray(r)) return {prologue: true, turn: 0, max: r.max_turn_number, title: r.adventure_title, character: r.character_name, prologue_text: r.prologue_text, debug: r.world_debug_tools_data || null};
    const debug = r.find(x => x && typeof x === 'object' && !Array.isArray(x) && 'fired_triggers' in x && 'script_evaluations' in x);
    if (!debug || typeof r[3] !== 'number' || typeof r[4] !== 'number') throw new Error('IW changed its reply format; this exporter needs an update.');
    return {prologue: false, turn: r[3], max: r[4], action: r[0], narration: r[1], title: r[11], character: r[12], secret_info: r[13],
      game_uuid: r[8] && typeof r[8] === 'object' ? r[8].gameUuid : null,
      tracked_items: (r[14] || []).map(t => ({name: t.name, value: t.value, visibility: t.visibility})),
      evaluation: typeof r[24] === 'string' ? r[24] : '', thinking: typeof r[25] === 'string' ? r[25] : '', debug,
      image_info: r.find(x => x && typeof x === 'object' && !Array.isArray(x) && 'imagePromptInfo' in x && 'ageOfImageInTurnsBeforeRequestedTurn' in x)};
  }
  // Image instructions: what the wrench under the image shows. The turn's view
  // carries the image in effect; age 0 means it was generated on this turn, and
  // a file already seen on the turn before is a carried-over image.
  let lastImage = null;
  function image(i) {
    const url = i && (i.imageIDs || [])[i.currentImageIndex || 0];
    if (!url || i.ageOfImageInTurnsBeforeRequestedTurn !== 0 || url === lastImage) return null;
    lastImage = url;
    const p = i.imagePromptInfo || {};
    return {image_url: url, caption: p.illustrationSubject ?? i.imageSubject ?? '', appearance: p.illustrationAppearance ?? '', clothing: p.illustrationClothing ?? '',
      expression: p.illustrationExpression ?? '', setting: p.illustrationSetting ?? ''};
  }
  function record(v) {
    const d = v.debug || {};
    const names = Object.fromEntries((d.trigger_definitions || []).map(t => [t.id, t.name]));
    const blocks = Object.fromEntries((d.instruction_blocks || []).map(b => [b.name, b.content]));
    const evals = (d.script_evaluations || []).map(s => ({trigger: s.trigger_name || names[s.trigger_id] || s.trigger_id, kind: s.kind, status: s.status, effect: s.effect_name, error: s.error}));
    return {
      turn: v.turn, action: v.action, evaluation: v.evaluation, thinking: v.thinking,
      triggers_fired: (d.fired_triggers || []).map(t => ({name: names[t.id] || t.id, count: t.count})),
      active_instruction_blocks: (d.active_instruction_blocks || []).map(n => ({name: n, content: blocks[n] ?? null})),
      matched_lore: d.matched_lorebook_entries || [],
      pawscript: evals,
      pawscript_errors: evals.filter(s => s.error || /error|fail/i.test(s.status || '')),
      world_debug_log: d.world_debug_log || [],
      image_instructions: image(v.image_info),
      // Narration, Secret Info and tracker values are left to IW's own Export story.
      // Per-turn raw fields only; world-wide definitions go once at the top of the JSON.
      raw_debug: {fired_triggers: d.fired_triggers, completed_triggers: d.completed_triggers, script_evaluations: d.script_evaluations, world_debug_log: d.world_debug_log, matched_lorebook_entries: d.matched_lorebook_entries}
    };
  }
  function definitions(v) {
    const d = (v && v.debug) || {};
    return {trigger_definitions: d.trigger_definitions || [], main_instructions: d.main_instructions ?? null,
      lorebook_entries: (d.lorebook_entries || []).map(e => ({name: e.name, keywords: e.keywords})),
      instruction_block_names: (d.instruction_blocks || []).map(b => b.name)};
  }
  // In the JSON, a block's rendered content is kept only on turns where it changed.
  // The long term memory changes only when IW writes a summary, so it is kept in
  // full on the turn it first appears and pointed to (same_as_turn) after that.
  function compactTurns() {
    let prev = {}, memKey = null, memTurn = null;
    return turns.map(t => {
      const blocks = t.active_instruction_blocks.map(b => prev[b.name] === b.content && b.content != null ? {name: b.name, unchanged: true} : b);
      prev = Object.fromEntries(t.active_instruction_blocks.map(b => [b.name, b.content]));
      let mem = t.long_term_memory;
      if (mem && mem.available) {
        const key = JSON.stringify(mem.summary);
        if (key === memKey) mem = {available: true, same_as_turn: memTurn, summary_turn: mem.summary_turn};
        else { memKey = key; memTurn = t.turn; }
      }
      return {...t, active_instruction_blocks: blocks, long_term_memory: mem};
    });
  }

  // Readable text for any memory value: nested objects and lists, indented.
  function outline(v, pad) {
    if (v == null || v === '') return [pad + '(empty)'];
    if (typeof v !== 'object') return String(v).split('\n').map(s => pad + s);
    const entries = Array.isArray(v) ? v.map(x => [null, x]) : Object.entries(v);
    if (!entries.length) return [pad + '(empty)'];
    const L = [];
    for (const [k, x] of entries) {
      const label = k == null ? '- ' : k + ':';
      if (k == null && x != null && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length) {
        // A list item that is an object: "- first: value", the rest lined up under it.
        const inner = outline(x, pad + '  ');
        inner[0] = pad + '- ' + inner[0].slice(pad.length + 2);
        L.push(...inner);
        continue;
      }
      if (x != null && typeof x === 'object' && (Array.isArray(x) ? x.length : Object.keys(x).length)) { L.push(pad + label); L.push(...outline(x, pad + '    ')); }
      else if (typeof x === 'string' && x.includes('\n')) { L.push(pad + label); L.push(...outline(x, pad + '    ')); }
      else L.push(pad + label + (k == null ? '' : ' ') + (x == null || x === '' ? '(empty)' : typeof x === 'object' ? '(empty)' : String(x)));
    }
    return L;
  }
  const MEMORY_SECTIONS = [['story', 'Story'], ['current_situation', 'Current situation'], ['key_moments', 'Key moments'], ['characters', 'Characters'],
    ['plot_threads', 'Plot threads'], ['secrets', 'Secrets'], ['lore', 'Lore'], ['future_notes', 'Future notes']];
  function memoryText(m) {
    const s = m.summary || {}, L = [];
    L.push((m.summary_turn ? 'Summary written after turn ' + m.summary_turn : 'Starting memory (no summary written yet)') +
      (s.as_of_when ? ' (story time: ' + s.as_of_when + ')' : ''));
    const known = new Set(MEMORY_SECTIONS.map(x => x[0]));
    for (const [key, title] of MEMORY_SECTIONS) { L.push('', title + ':'); L.push(...outline(s[key], '    ')); }
    const extra = Object.keys(s).filter(k => !known.has(k) && !k.startsWith('_') && !['format', 'v12_from_start', 'isCharactersOnlyStub', 'as_of_turn', 'as_of_when'].includes(k));
    for (const k of extra) { L.push('', k + ':'); L.push(...outline(s[k], '    ')); }
    return L;
  }

  function txt() {
    const L = [];
    L.push('== ' + (meta.title || 'Infinite Worlds game') + ' - debug export ==', '', 'Character: ' + (meta.character || ''), 'Exported: ' + new Date().toISOString(), 'Turns: ' + turns.length + (meta.complete ? '' : ' (incomplete: ' + meta.reason + ')'), '');
    let prevBlocks = {}, prevMemory = null, prevMemoryTurn = null;
    for (const t of turns) {
      L.push('', '-- Turn ' + t.turn + ' --', '');
      if (t.action) L.push('Action', '------', t.action, '');
      L.push('Evaluation', '----------', t.evaluation || '(none)', '');
      if (t.thinking) L.push('Thinking', '--------', t.thinking, '');
      L.push('Triggers fired', '--------------', t.triggers_fired.length ? t.triggers_fired.map(x => '- ' + x.name + (x.count > 1 ? ' (x' + x.count + ')' : '')).join('\n') : '(none)', '');
      L.push('Active instruction blocks', '-------------------------');
      if (!t.active_instruction_blocks.length) L.push('(none)');
      for (const b of t.active_instruction_blocks) {
        if (b.content == null) L.push('- ' + b.name);
        else if (prevBlocks[b.name] === b.content) L.push('- ' + b.name + ' (unchanged)');
        else L.push('- ' + b.name + ':', b.content.split('\n').map(s => '    ' + s).join('\n'));
      }
      prevBlocks = Object.fromEntries(t.active_instruction_blocks.map(b => [b.name, b.content]));
      L.push('');
      if (t.matched_lore.length) L.push('Lore matched', '------------', t.matched_lore.map(x => '- ' + (typeof x === 'string' ? x : JSON.stringify(x))).join('\n'), '');
      L.push('PawScript', '---------');
      if (!t.pawscript.length) L.push('(nothing ran)');
      for (const s of t.pawscript) L.push('- ' + s.trigger + ' [' + s.kind + (s.effect ? ': ' + s.effect : '') + '] ' + s.status + (s.error ? '  ERROR: ' + (typeof s.error === 'string' ? s.error : JSON.stringify(s.error)) : ''));
      L.push('PawScript errors: ' + t.pawscript_errors.length, '');
      if (t.world_debug_log.length) L.push('World debug log', '---------------', t.world_debug_log.map(x => '- ' + (typeof x === 'string' ? x : JSON.stringify(x))).join('\n'), '');
      const im = t.image_instructions;
      if (im) {
        L.push('Image instructions', '------------------', 'Caption: ' + im.caption, 'Image: ' + im.image_url);
        for (const [k, label] of [['appearance', 'Character data > Appearance'], ['clothing', 'Character data > Clothing'],
          ['expression', 'Situation data > Expression/position'], ['setting', 'Situation data > Setting']])
          L.push(label + ':', String(im[k] || '(empty)').split('\n').map(s => '    ' + s).join('\n'));
        L.push('');
      }
      const m = t.long_term_memory;
      L.push('Long term memory', '----------------');
      if (!m || !m.available) L.push('(' + ((m && m.note) || 'not available') + ')');
      else {
        const key = JSON.stringify(m.summary);
        if (key === prevMemory) L.push('(unchanged since turn ' + prevMemoryTurn + ')');
        else { L.push(...memoryText(m)); prevMemory = key; prevMemoryTurn = t.turn; }
      }
      L.push('');
    }
    return L.join('\n');
  }
  function download(f) {
    const url = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = url; a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  function save(prefix) {
    finish('saving...');
    const out = {'.txt': [txt(), 'text/plain'], '.json': [JSON.stringify({exported_at: new Date().toISOString(), ...meta, turns: compactTurns()}, null, 2), 'application/json']};
    if (window.__iwDebugNoDownload) {
      window.__iwDebugOutput = Object.fromEntries(Object.entries(out).map(([ext, [content]]) => [ext, content]));
      return say(prefix + turns.length + ' turns collected.');
    }
    const slug = (meta.title || 'game').replace(/[^\w.-]+/g, '_').slice(0, 60);
    const base = 'IW-Debug-' + slug + '-' + new Date().toISOString().replaceAll(':', '-').slice(0, 19);
    const files = Object.entries(out).map(([ext, [content, type]]) => new File([content], base + ext, {type}));
    if (!touch) files.forEach(download);
    // Buttons to save (again) by hand; on a phone, also Share (to Files, Drive,
    // a chat app...). Some browsers only share some file types, so Share offers
    // what the browser accepts.
    const saves = files.map(f => { const b = button('Save ' + f.name.split('.').pop().toUpperCase()); b.onclick = () => download(f); return b; });
    const canShare = list => { try { return !!navigator.canShare && navigator.canShare({files: list}); } catch { return false; } };
    const shared = touch && navigator.share ? (canShare(files) ? files : files.filter(f => canShare([f]))) : [];
    if (shared.length) {
      const b = button(shared.length === files.length ? 'Share' : 'Share TXT');
      b.onclick = () => navigator.share({files: shared, title: base}).catch(e => { if (e.name !== 'AbortError') say('Share failed (' + e.message + '). Use the Save buttons.'); });
      saves.unshift(b);
    }
    bar.prepend(...saves);
    say(prefix + turns.length + (touch ? ' turns ready. ' + (shared.length ? 'Share or save' : 'Save') + ' the files below.' : ' turns downloaded as TXT and JSON.'));
  }

  async function run() {
    keepAwake();
    say('waiting for the connection (up to 30 seconds)...' + (touch ? ' Keep this tab in front and the screen on until it says Done.' : ''));
    await socketReady;
    let start, here, reason = '';
    meta = {complete: false};
    try {
      // Where is the game now?
      start = view(await step(0));
      here = start.turn;
      meta.title = start.title; meta.character = start.character; meta.max_turn = start.max;
      if (!start.max) throw new Error('This game has no turns yet.');
      // Walk back to turn 1, then forward one turn at a time.
      let v = view(await step(here >= 1 ? here - 1 : -1));
      here = v.turn;
      if (v.turn !== 1) throw new Error('Could not reach turn 1 (got turn ' + v.turn + ').');
      for (;;) {
        const rec = record(v);
        rec.long_term_memory = await memory(v.game_uuid, v.turn);
        turns.push(rec);
        meta.definitions = definitions(v); // keeps the latest turn's definitions
        say('collected turn ' + v.turn + ' of ' + v.max + '...');
        if (stopRequested) { reason = 'stopped by you'; break; }
        if (v.turn >= v.max) { meta.complete = true; break; }
        v = view(await step(-1));
        here = v.turn;
        await new Promise(r => setTimeout(r, 150));
      }
    } catch (e) {
      reason = e.message;
    }
    // Put the game back on the turn the player was viewing.
    try {
      if (start && here != null && here !== start.turn) {
        const back = view(await step(here - start.turn));
        if (back.turn !== start.turn) reason += ' Warning: the game is now on turn ' + back.turn + '; reload the page.';
      }
    } catch (e) { reason += ' Warning: could not restore the view (' + e.message + '); reload the page before playing.'; }
    if (wentHidden && !meta.complete) reason += ' (The tab left the screen during the export; keep it in front, screen on, until Done.)';
    meta.reason = reason;
    if (memoryOff) meta.long_term_memory_note = memoryOff;
    if (!turns.length) return finish('Failed: ' + (reason || 'nothing collected'));
    save(meta.complete ? 'Done. ' : 'Partial export (' + reason + '). ');
  }
  run();
})();
