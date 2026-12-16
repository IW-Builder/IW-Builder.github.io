// ==UserScript==
// @name         IW-Builder Toolkit
// @namespace    https://iw-builder.github.io/
// @version      1.4.0
// @description  Infinite Worlds reading tweaks (optional light mode, picture beside the text, wider page, keyboard shortcuts, secret info always shown, Discord popup closed), a recorder for each turn's offered options, and the IW-Builder debug and cost exporters. Every feature can be switched off from the IW button. Reading tweaks adapted from "Infinite Worlds tweaks" by HiEv and "Thug's IW Display Tweaks" by Thug.
// @author       UhhWeForgotDre
// @license      MIT
// @match        https://infiniteworlds.app/*
// @match        https://ui-open-beta.infinite-worlds.enterprise.anvil.app/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=infiniteworlds.app
// @run-at       document-start
// @grant        none
// @homepageURL  https://iw-builder.github.io/script/
// @updateURL    https://iw-builder.github.io/script/IW-Builder-Toolkit.user.js
// @downloadURL  https://iw-builder.github.io/script/IW-Builder-Toolkit.user.js
// ==/UserScript==
// Updated: 2026-12-16 16:45 UTC

/* Built by script/build.mjs from script/src/toolkit.js, debug/IW-Debug-Exporter-bookmarklet.js and
 * cost/IW-Cost-Exporter-bookmarklet.js (https://iw-builder.github.io/script/). Edit those, not this file.
 *
 * Credits: the reading layout, picture positioning, keyboard shortcuts and Discord-popup closer are adapted
 * from "Infinite Worlds tweaks" by HiEv (MIT License, below). Always showing secret info and the wider page
 * and dialogs are reimplemented from "Thug's IW Display Tweaks" by Thug.
 *
 * MIT License
 *
 * Copyright (c) 2026 IW-Builder
 * Portions copyright (c) HiEv ("Infinite Worlds tweaks")
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without
 * limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the
 * Software, and to permit persons to whom the Software is furnished to do so, subject to the following
 * conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions
 * of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED
 * TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
 * THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */

const IW_TOOLKIT_VERSION = '1.4.0';
// The exporters, each started from the toolkit panel. Their sources are the bookmarklets' (debug/, cost/).
const IW_EXPORTERS = {
  debug: () => {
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
  },
  cost: () => {
    (() => {
      if (window.__iwCostsRunning) { alert('IW Cost Exporter is already running.'); return; }
      if (!/(^|\.)infiniteworlds\.app$|\.infinite-worlds\.enterprise\.anvil\.app$/.test(location.hostname)) { alert('Open Infinite Worlds first (infiniteworlds.app or its beta interface), then click the bookmark.'); return; }
      window.__iwCostsRunning = true;

      // Status box
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;max-width:320px;padding:12px 14px;border-radius:10px;background:#1b1830;color:#eee;font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 20px rgba(0,0,0,.5);border:1px solid #6b5fb5';
      const text = document.createElement('div');
      const close = document.createElement('button');
      close.textContent = 'Stop and save';
      close.style.cssText = 'margin-top:8px;padding:3px 10px;border-radius:6px;border:1px solid #888;background:#2a2645;color:#eee;cursor:pointer';
      box.append(text, close);
      document.body.appendChild(box);
      const say = msg => { text.textContent = 'IW Cost Exporter: ' + msg; };

      const originalSend = WebSocket.prototype.send;
      const pending = new Map(), late = new Set();
      let socket, template, stopped = false, wrapped = null, original = null;
      const records = [];

      function finish(msg) {
        stopped = true;
        if (WebSocket.prototype.send === hookedSend) WebSocket.prototype.send = originalSend;
        if (socket && wrapped && socket.onmessage === wrapped) socket.onmessage = original;
        for (const w of pending.values()) clearTimeout(w.timer);
        pending.clear();
        delete window.__iwCostsRunning;
        say(msg);
        close.textContent = 'Close';
        close.onclick = () => box.remove();
      }
      // Stop now and download whatever has been collected so far.
      close.onclick = () => {
        if (stopped) return;
        if (!records.length) return finish('Stopped. Nothing had been collected yet.');
        save(false, 'Stopped. ');
      };

      // DateTime values arrive beside the response in message.objects.
      function applyObjects(message) {
        for (const o of message.objects || []) {
          const p = o.path || [];
          if (p[0] !== 'response' || p.length < 2) continue;
          let t = message.response;
          for (let i = 1; i < p.length - 1 && t != null; i++) t = t[p[i]];
          if (t == null || typeof t !== 'object') continue;
          const key = p[p.length - 1];
          const type = Array.isArray(o.type) ? o.type[0] : o.type;
          if (type === 'DateTime' && typeof o.value === 'string') {
            const d = new Date(o.value.replace(' ', 'T').replace(/(\.\d{3})\d*/, '$1').replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
            t[key] = isNaN(d) ? o.value : d.toISOString();
          } else if (t[key] == null) t[key] = o.value;
        }
      }
      // Consume replies to our own requests so IW never sees them.
      function receive(data) {
        if (typeof data !== 'string' || !(pending.size || late.size)) return false;
        let m; try { m = JSON.parse(data); } catch { return false; }
        if (late.delete(m.id)) return true; // reply to a request that already timed out
        const w = pending.get(m.id);
        if (!w) return false;
        pending.delete(m.id); clearTimeout(w.timer);
        if (Array.isArray(m.response)) { applyObjects(m); w.resolve(m.response); }
        else w.reject(new Error('Unexpected reply from IW.'));
        return true;
      }
      function wrap(ws) {
        if (ws.onmessage === wrapped && wrapped) return;
        original = ws.onmessage;
        wrapped = function (e) { if (receive(e.data)) return; if (typeof original === 'function') return original.call(this, e); };
        ws.onmessage = wrapped;
      }
      function hookedSend(data) {
        if (!template && typeof data === 'string') {
          try {
            const m = JSON.parse(data);
            if (m.type === 'CALL' && m.command === 'getRecentCreditTransactions') {
              socket = this; template = m; wrap(this);
              setTimeout(run, 0);
            }
          } catch { /* other traffic */ }
        }
        return originalSend.call(this, data);
      }
      WebSocket.prototype.send = hookedSend;

      function request(offset, limit) {
        return new Promise((resolve, reject) => {
          if (stopped) return reject(new Error('Cancelled.'));
          if (socket.readyState !== WebSocket.OPEN) return reject(new Error('Connection to IW closed. Reload the page and try again.'));
          wrap(socket);
          const id = crypto.randomUUID();
          const timer = setTimeout(() => { pending.delete(id); late.add(id); reject(new Error('IW did not answer in time.')); }, 45000);
          pending.set(id, {resolve, reject, timer});
          originalSend.call(socket, JSON.stringify({...template, id, kwargs: {...template.kwargs, offset, limit, transaction_type: null}}));
        });
      }

      function flatten(v, prefix = '', out = {}) {
        for (const [k, item] of Object.entries(v)) {
          const name = prefix ? prefix + '.' + k : k;
          if (item !== null && typeof item === 'object' && !Array.isArray(item)) flatten(item, name, out);
          else out[name] = Array.isArray(item) ? JSON.stringify(item) : item;
        }
        return out;
      }
      function csv() {
        const rows = records.map((r, i) => flatten({history_index: i, ...r}));
        const cols = [...new Set(rows.flatMap(r => Object.keys(r)))];
        if (cols.includes('datetime')) { cols.splice(cols.indexOf('datetime'), 1); cols.splice(1, 0, 'datetime'); }
        const cell = v => {
          let s = v == null ? '' : String(v);
          if (typeof v === 'string' && /^[=+\-@\t\r\n]/.test(s)) s = "'" + s;
          return '"' + s.replaceAll('"', '""') + '"';
        };
        return '﻿' + [cols.map(cell).join(','), ...rows.map(r => cols.map(c => cell(r[c])).join(','))].join('\r\n');
      }
      function download(content, ext, mime) {
        const url = URL.createObjectURL(new Blob([content], {type: mime}));
        const a = document.createElement('a');
        a.href = url; a.download = 'IW-Cost-History-' + new Date().toISOString().replaceAll(':', '-').slice(0, 19) + ext;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }

      async function run() {
        let offset = 0, previous = null, complete = false, reason = '';
        // A slow or dropped reply is retried up to 4 times, with smaller batches and a pause.
        async function fetchBatch() {
          let size = 50;
          for (let attempt = 1; ; attempt++) {
            try { return await request(offset, size); }
            catch (e) {
              if (stopped || attempt > 4 || /closed|Unexpected/.test(e.message)) throw e;
              size = Math.max(10, Math.floor(size / 2));
              say('IW is slow to answer; retrying (' + attempt + '/4) at ' + records.length + ' transactions...');
              await new Promise(r => setTimeout(r, 3000 * attempt));
            }
          }
        }
        try {
          while (!stopped) {
            const batch = await fetchBatch();
            if (!batch.length) { complete = true; break; }
            const sig = JSON.stringify(batch);
            if (sig === previous) throw new Error('IW repeated a batch; stopping.');
            previous = sig;
            records.push(...batch);
            offset += batch.length;
            say('collected ' + records.length + ' transactions...');
            await new Promise(r => setTimeout(r, 300));
          }
        } catch (e) {
          if (stopped) return;
          if (!records.length) return finish('Failed: ' + e.message);
          reason = e.message;
        }
        if (stopped) return;
        save(complete, complete ? 'Done. ' : 'Partial export (' + reason + ' Run the export again to retry). ');
      }
      function save(complete, prefix) {
        finish('saving...'); // stops collection first, so no more records arrive
        download(csv(), '.csv', 'text/csv;charset=utf-8');
        download(JSON.stringify({exported_at: new Date().toISOString(), complete, records}, null, 2), '.json', 'application/json');
        say(prefix + records.length + ' transactions downloaded as CSV and JSON.');
      }

      // Trigger IW's own request: click Show more if the dialog is open.
      const more = [...document.querySelectorAll('a,button,span,div')].find(e => e.children.length === 0 && e.textContent.trim() === 'Show more' && e.offsetParent);
      if (more) { say('starting...'); more.click(); }
      else say('open Credit activity (click your credits balance at the top), then click Show more.');
    })();
  },
};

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
