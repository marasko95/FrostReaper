// ==UserScript==
// @name         Frost Reaper - Menedzer dodatkow
// @namespace    frost-reaper
// @version      0.5.50
// @updateURL    https://raw.githubusercontent.com/marasko95/FrostReaper/main/FrostReaper_Manager.user.js
// @downloadURL  https://raw.githubusercontent.com/marasko95/FrostReaper/main/FrostReaper_Manager.user.js
// @description  Frost Reaper Manager z wbudowana Ulepszarka (jeden skrypt).
// @match        *://*.margonem.pl/*
// @match        *://margonem.pl/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
(() => {
  'use strict';
  if (window.__FROST_REAPER_MANAGER__) return;
  const KEY = 'fr_manager_settings';
  let settings; try { settings = { settingsOpen:false, kcsSettingsOpen:false, addonsTab:'active', upgradeEnabled:true,stoneLabelsEnabled:true, ...JSON.parse(localStorage.getItem(KEY)||'{}') }; } catch (_) { settings = {settingsOpen:false,kcsSettingsOpen:false,addonsTab:'active',upgradeEnabled:true,stoneLabelsEnabled:true}; }
  const save = () => localStorage.setItem(KEY,JSON.stringify(settings));

  // AUTO X / AUTO F: dwa niezalezne przelaczniki w malym panelu.
  // Manager steruje jedynie widocznoscia panelu.
  const AUTO_X_PREFIX = 'fr_manager_auto_x_v1_'; // zachowaj stan X z v0.4.5
  const AUTO_F_PREFIX = 'fr_manager_auto_f_v1_';
  const AUTO_PANEL_PREFIX = 'fr_manager_auto_panel_visible_v1_';
  const AUTO_LEVEL_PREFIX = 'fr_manager_auto_x_level_range_v1_';
  const AUTO_X_INTERVAL = 100;
  const AUTO_X_COOLDOWN = 300;
  const AUTO_F_INTERVAL = 180;
  let autoXLastAttack = 0;
  let autoXLastTarget = '';
  let autoFHandledBattle = false;
  let autoFCharacter = null;
  let autoFBattleSince = 0;
  function autoXCharacterKey(){
    const hero = window.Engine?.hero?.d;
    if (!hero?.id) return null;
    const world = location.hostname.split('.')[0];
    return AUTO_X_PREFIX + encodeURIComponent([world, hero.account ?? 'unknown', hero.id].join(':'));
  }
  function autoOptionKey(prefix){
    const key = autoXCharacterKey();
    return key ? prefix + key.slice(AUTO_X_PREFIX.length) : null;
  }
  function autoXEnabled(){
    const key = autoXCharacterKey();
    return Boolean(key && localStorage.getItem(key) === 'true');
  }
  function autoFEnabled(){
    const key = autoOptionKey(AUTO_F_PREFIX);
    return Boolean(key && localStorage.getItem(key) === 'true');
  }
  function autoPanelVisible(){
    const key = autoOptionKey(AUTO_PANEL_PREFIX);
    return Boolean(key && localStorage.getItem(key) === 'true');
  }
  function autoLevelRange(){
    const key = autoOptionKey(AUTO_LEVEL_PREFIX);
    let data = null;
    try { data = key ? JSON.parse(localStorage.getItem(key) || 'null') : null; } catch (_) {}
    const min = Number(data?.min), max = Number(data?.max);
    return {min: Number.isInteger(min) && min >= 1 ? min : 1,
            max: Number.isInteger(max) && max >= 1 ? max : 500};
  }
  function saveAutoLevelRange(){
    const key = autoOptionKey(AUTO_LEVEL_PREFIX);
    if (!key || !autoPanel) return;
    const minInput = autoPanel.querySelector('[data-fr-level="min"]');
    const maxInput = autoPanel.querySelector('[data-fr-level="max"]');
    if (!minInput || !maxInput) return;
    const min = Math.max(1, Math.min(500, Math.trunc(Number(minInput.value) || 1)));
    const max = Math.max(min, Math.min(500, Math.trunc(Number(maxInput.value) || 500)));
    localStorage.setItem(key, JSON.stringify({min,max}));
    minInput.value = String(min);
    maxInput.value = String(max);
  }
  function setAutoXEnabled(value){
    const key = autoXCharacterKey();
    if (!key) return false;
    localStorage.setItem(key, String(Boolean(value)));
    autoXPending = false;
    autoXClearMark();
    if (value) queueMicrotask(autoXTick);
    return true;
  }
  function setAutoFEnabled(value){
    const key = autoOptionKey(AUTO_F_PREFIX);
    if (!key) return false;
    localStorage.setItem(key, String(Boolean(value)));
    return true;
  }
  function setAutoPanelVisible(value){
    const key = autoOptionKey(AUTO_PANEL_PREFIX);
    if (!key) return false;
    localStorage.setItem(key, String(Boolean(value)));
    syncAutoPanel();
    return true;
  }
  function battleActive(){
    const battle = window.Engine?.battle;
    if (typeof battle?.show === 'function') return Boolean(battle?.d?.id);
    if (battle?.show != null) return Boolean(battle.show && battle.show !== 'false' && battle.show !== '0');
    return Boolean(battle?.d?.id || window.g?.battle);
  }
  function autoFTick(){
    const character = autoXCharacterKey();
    if (character !== autoFCharacter) {
      autoFCharacter = character;
      autoFHandledBattle = false;
      autoFBattleSince = 0;
    }
    if (!battleActive()) {
      autoFHandledBattle = false;
      autoFBattleSince = 0;
      return;
    }
    if (!autoFBattleSince) autoFBattleSince = Date.now();
    if (autoFHandledBattle || !autoFEnabled() || Date.now() - autoFBattleSince < 350) return;
    const battle = window.Engine?.battle;
    if (typeof battle?.isAutoFightActive !== 'function' || typeof battle?.canAutoFight !== 'function') return;
    try {
      if (battle.isAutoFightActive()) {
        autoFHandledBattle = true;
        return;
      }
      // Jedna proba na walke, takze gdy gracz recznie wylaczy auto.
      autoFHandledBattle = true;
      battle.canAutoFight();
    } catch (error) {
      console.warn('[FR AUTO F] Blad natywnej funkcji:', error);
    }

  }
  setInterval(autoFTick, AUTO_F_INTERVAL);
  const autoSummonNorm = s => String(s || '').replace(/\s+/g,' ').trim();
  const autoSummonPattern = /^Gracz .+? przyzywa do siebie swoją drużynę! Czy chcesz się teleportować do lokacji .+?\?$/u;
  const autoSummonVisible = e => !!e.getClientRects().length && getComputedStyle(e).visibility==='visible' && !e.closest('[hidden],[aria-hidden="true"]');
  function autoSummonKey(){ return autoOptionKey('fr_manager_auto_summon_v1_'); }
  function autoSummonEnabled(){ try { const k=autoSummonKey(); return !!k && localStorage.getItem(k)==='true'; } catch (_) { return false; } }
  function setAutoSummonEnabled(value){ const k=autoSummonKey(); if(!k)return; localStorage.setItem(k,String(!!value)); if(value) queueMicrotask(autoSummonScan); }
 let handled=new WeakMap();
 function autoSummonScan(){

  if (!autoSummonEnabled() || document.documentElement.hasAttribute('data-fr-auto-summon')) return;
  for(const accept of document.querySelectorAll('.alert-accept-hotkey')){
   if(!autoSummonVisible(accept)){handled.delete(accept);continue;}
   if(!autoSummonEnabled() || !/^Tak(?:\s*\[.*\])?$/u.test(autoSummonNorm(accept.textContent)))continue;
   let box=accept.parentElement;
   for(let depth=0;box && box!==document.body && depth<8;depth++,box=box.parentElement){
    const yes=box.querySelectorAll('.alert-accept-hotkey'); const no=box.querySelectorAll('.alert-cancel-hotkey');
    if(yes.length!==1 || no.length!==1 || !autoSummonVisible(no[0]))continue;
    const text=autoSummonNorm(box.innerText).replace(/^Wiadomość\s*/u,'').replace(/\s*Tak\s*\[.*?\]\s*Nie\s*\[.*?\]$/u,'').trim();
    if(!autoSummonPattern.test(text))continue;
    if(handled.get(accept)===text)break;
    handled.set(accept,text); accept.click(); console.info('[FR Auto ZAP] Akceptacja:',text); break;
   }
  }
 }
  // Observe only while enabled; fallback detects visibility changes and character switches.
  let summonObserver = null, summonQueued = false;
  function syncSummonObserver(){
    if (!autoSummonEnabled() || document.documentElement.hasAttribute('data-fr-auto-summon')) { if(summonObserver) summonObserver.disconnect(); summonObserver=null; return; }
    if (!summonObserver && document.body) {
      summonObserver = new MutationObserver(() => { if(!summonQueued){summonQueued=true; queueMicrotask(()=>{summonQueued=false; if(!document.documentElement.hasAttribute('data-fr-auto-summon')) autoSummonScan();});} });
      summonObserver.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class','style','hidden','aria-hidden']});
    }
    autoSummonScan();
  }
  setInterval(syncSummonObserver, 600);
  let autoPanel = null;
  // Panel nad siatka plecaka, po lewej stronie toreb.
  function positionAutoPanelAboveInventory(){
    if (!autoPanel || !autoPanel.isConnected || autoPanel.style.display === 'none') return;
    const candidates = [...document.querySelectorAll('.inventory-grid')].map(node => ({node,r:node.getBoundingClientRect()})).filter(({node,r}) => {
      const style = getComputedStyle(node);
      return r.width >= 95 && r.width <= 480 && r.height >= 60 && r.left >= 0 && r.right <= innerWidth + 10 && r.top >= 0 && r.top < innerHeight && style.display !== 'none' && style.visibility !== 'hidden';
    });
    candidates.sort((a,b) => b.r.left - a.r.left || b.r.width - a.r.width);
    if (!candidates.length) { autoPanel.style.visibility = 'hidden'; return; }
    const r = candidates[0].r;
    const width = autoPanel.offsetWidth || 68;
    const height = autoPanel.offsetHeight || 38;
    const left = Math.max(0, Math.min(Math.round(r.left + 6), innerWidth - width));
    const top = Math.max(0, Math.min(Math.round(r.top - height - 6), innerHeight - height));
    autoPanel.style.setProperty('left', left + 'px');
    autoPanel.style.setProperty('top', top + 'px');
    autoPanel.style.setProperty('right', 'auto');
    autoPanel.style.visibility = 'visible';
  }
  window.addEventListener('resize', positionAutoPanelAboveInventory);
  function syncAutoPanel(){
    const visible = autoPanelVisible();
    if (!visible) { if(autoPanel) autoPanel.style.display='none'; return; }
    if (!autoPanel || !autoPanel.isConnected) {
      autoPanel = document.createElement('div');
      autoPanel.id = 'fr-auto-xf-panel';
      autoPanel.innerHTML = '<label><span>AUTO X</span><input class="fr-auto-xf-toggle" type="checkbox" data-fr-auto="x"></label><label><span>AUTO F</span><input class="fr-auto-xf-toggle" type="checkbox" data-fr-auto="f"></label><div class="fr-auto-levels" title="Zakres poziomow celow AUTO X"><input type="number" min="1" max="500" data-fr-level="min" aria-label="Poziom od"><span>–</span><input type="number" min="1" max="500" data-fr-level="max" aria-label="Poziom do"></div>';
      document.body.appendChild(autoPanel);
      autoPanel.addEventListener('change', ev => {
        if (ev.target?.dataset?.frLevel) { saveAutoLevelRange(); return; }
        const option = ev.target?.dataset?.frAuto;
        if (option === 'x') setAutoXEnabled(ev.target.checked);
        if (option === 'f') setAutoFEnabled(ev.target.checked);
        if (option === 'x' || option === 'f') ev.target.blur();
        syncAutoPanel();
      });
    }
    autoPanel.style.display = 'block';
    positionAutoPanelAboveInventory();
    const x = autoPanel.querySelector('[data-fr-auto="x"]');
    const f = autoPanel.querySelector('[data-fr-auto="f"]');
    if(x) x.checked = autoXEnabled();
    if(f) f.checked = autoFEnabled();
    const level = autoLevelRange();
    const minInput = autoPanel.querySelector('[data-fr-level="min"]');
    const maxInput = autoPanel.querySelector('[data-fr-level="max"]');
    if(minInput && document.activeElement !== minInput) minInput.value = String(level.min);
    if(maxInput && document.activeElement !== maxInput) maxInput.value = String(level.max);
  }
  setInterval(syncAutoPanel, 600);
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',syncAutoPanel,{once:true});
  else syncAutoPanel();
  function autoXRelationState(){
    try {
      const raw = JSON.parse(localStorage.getItem('ll:social-relations:state') || 'null');
      return raw?.state || raw || null;
    } catch (_) { return null; }
  }
  function autoXIsProtected(player, hero, social){
    const d = {...player, ...player?.d};
    const id = String(d.id ?? '');
    const clanId = c => String((typeof c === 'object' ? c?.id : c) ?? '');
    const ownClan = clanId(hero.clan), clan = clanId(d.clan);
    if (!id || id === String(hero.id)) return true;
    // Jawny wrog ma pierwszenstwo przed klanem; grupa jest sprawdzana osobno.
    if ([3, 6].includes(Number(d.relation))) return false;
    if (ownClan && clan && ownClan === clan) return true;
    // Natywna relacja: tylko potwierdzony neutralny lub wrog.
    if (![1, 3, 6].includes(Number(d.relation))) return true;
    const matches = [];
    for (const [key, data] of Object.entries(social?.characters || {})) {
      try {
        const parts = JSON.parse(key);
        if (Array.isArray(parts) && String(parts[1]) === String(hero.account ?? '') && String(parts[2]) === String(hero.id)) matches.push({world:String(parts[0]), data});
      } catch (_) {}
    }
    const context = matches.length === 1 ? matches[0] : null;
    const contains = (collection, target) => Array.isArray(collection)
      ? collection.some(x => String(x) === target)
      : Boolean(collection && collection[target] === true);
    if (matches.some(m => contains(m.data?.friends, id))) return true;
    if (clan && ownClan) {
      const relations = context && social?.clans?.[JSON.stringify([context.world, ownClan])];
      if (!relations || relations[clan] === 'ally') return true;
    }
    // AS moze dostarczyc dodatkowa ochrone, ale nie znosi lokalnych blokad.
    const friendly = window.AutoSkillPvP?.isFriendlyPlayer;
    if (typeof friendly === 'function' && friendly(player)) return true;
    return false;
  }
  function autoXPartyIds(E){
    const party = E?.party;
    if (!E) return null;
    // Poza druzyna silnik moze nie tworzyc Engine.party.
    if (party == null) return new Set();
    if (typeof party.isPartyPlayers !== 'function') return null;
    if (!party.isPartyPlayers()) return new Set();
    const members = party.getMembers?.();
    if (!(members instanceof Map) || !members.size) return null;
    return new Set(Array.from(members.keys(), String));
  }
  // Po uplywie czasu oczekiwania ponownie sprawdz dostepnosc celu. 
  let autoXPending = false;
  let autoXOwnedMark = null;
  function autoXClearMark(){
    const h = window.Engine?.hero;
    const p = autoXOwnedMark;
    autoXOwnedMark = null;
    if (!p || h?.markOtherObj !== p) return;
    try { if (typeof p.deleteRedMark === 'function') p.deleteRedMark(); }
    finally { if (h.markOtherObj === p) h.markOtherObj = null; }
  }
  function autoXStop(reason){
    autoXClearMark();
    autoXPending = false;
    setAutoXEnabled(false);
    syncAutoPanel();
    console.warn('[FR AUTO X] Zatrzymano:', reason);
  }
  const autoXBlockText = /ogromnej ilości zarejestrowanych żądań ataku|zakaz rozpoczynania walk|zbyt duż[aeą] częstotliwoś[ćci] ataku/i;
  const autoXObserver = new MutationObserver(records => {
    if (!autoXEnabled()) return;
    for (const record of records) {
      const nodes = record.type === 'characterData' ? [record.target] : record.addedNodes;
      for (const node of nodes) {
        if (autoXBlockText.test(node.textContent || '')) {
          autoXStop('Komunikat ograniczenia ataków');
          return;
        }
      }
    }
  });
  autoXObserver.observe(document.body || document.documentElement, {childList:true,subtree:true,characterData:true});
  const AUTO_X_TEST_ARENAS = true;
  let autoXDiagnostic = null, autoXDiagnosticKey = '', autoXDiagnosticAt = 0;
  const autoXHistory = [];
  let autoXTraceUntil = 0, autoXPrepared = null, autoXPreparedMap = null;
  window.FRManagerAutoTrace = () => { autoXHistory.length = 0; autoXTraceUntil = Date.now()+30000; };
  function autoXReport(reason, details = {}) {
    autoXDiagnostic = {reason, ...details};
    if (Date.now() >= autoXTraceUntil) return;
    try {
      const E = window.Engine, h = E?.hero?.d, now = Date.now();
      const players = (E?.others?.getDrawableList?.() || []).filter(p => p?.isPlayer && p.d).map(p => ({id:p.d.id,nick:p.d.nick,x:p.d.x,y:p.d.y,dx:Math.abs(Number(p.d.x)-Number(h?.x)),dy:Math.abs(Number(p.d.y)-Number(h?.y)),relation:p.d.relation,action:p.d.action}));
      autoXHistory.push({at:now, map:E?.map?.d?.id, x:h?.x,y:h?.y,pending:autoXPending,lastTarget:autoXLastTarget,mark:E?.hero?.markOtherObj?.d?.id, ...autoXDiagnostic, nearby:players});
      while (autoXHistory.length && (autoXHistory[0].at < now-30000 || autoXHistory.length > 400)) autoXHistory.shift();
    } catch (_) {}
  }
  window.FRManagerAutoHistory = () => {
    const result = autoXHistory.filter(r => r.at >= Date.now()-30000);
    console.log(JSON.stringify(result));
    return result;
  };
  window.FRManagerAutoDebug = () => { console.log('[FR AUTO X]', autoXDiagnostic); return autoXDiagnostic; };
  function autoXTick(){
    try {
      if (!autoXEnabled()) { autoXPrepared = null; autoXClearMark(); autoXPending = false; return autoXReport("Wylaczony"); }
      if (battleActive()) { autoXPrepared = null; autoXClearMark(); autoXPending = false; return autoXReport("Walka trwa"); }
      if (autoXPending) {
        autoXClearMark();
        autoXPending = false;
      }
      const E = window.Engine;
      const hero = E?.hero?.d;
      if (!hero || battleActive() || !E?.others?.getDrawableList || typeof E?.hero?.heroAtackOtherRequest !== 'function') return autoXReport('Brak silnika lub funkcji ataku');
      const mapPvP = Number(E?.map?.d?.pvp);
      // PvP 4: tylko arena potwierdzona w testach; pozostale mapy nieznane.
      const verifiedArena = mapPvP === 4 && (AUTO_X_TEST_ARENAS || Number(E.map.d.id) === 27);
      if (!(mapPvP === 2 || (mapPvP === 1 && Number(hero.pvp) === 1) || verifiedArena)) return autoXReport('Mapa niedozwolona', {mapPvP, mapId:E.map.d.id, heroPvP:hero.pvp});
      const now = Date.now();

      const party = autoXPartyIds(E);
      if (!party) return autoXReport('Brak danych grupy');
      const x = Number(hero.x), y = Number(hero.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return autoXReport('Brak pozycji postaci');
      const social = autoXRelationState(), range = autoLevelRange();
      const rows = [];
      const eligible = p => {
        if (!p?.isPlayer || !p.d) return false;
        const dx = Math.abs(Number(p.d.x)-x), dy = Math.abs(Number(p.d.y)-y);
        const lvl = Number(p.d.lvl ?? p.d.level);
        let reason = 'OK';
        if (party.has(String(p.d.id))) reason = 'Grupa';
        else if (Math.max(dx,dy) > 5 || !Number.isFinite(dx+dy)) reason = 'Zasieg';
        else if (!Number.isFinite(lvl) || lvl < range.min || lvl > range.max) reason = 'Poziom';
        else if (!Number.isFinite(Number(hero.lvl ?? hero.level)) || lvl - Number(hero.lvl ?? hero.level) >= 13) reason = 'Przewaga poziomu';
        else if (autoXIsProtected(p, hero, social)) reason = 'Ochrona relacji';
        rows.push({nick:p.d.nick, id:p.d.id, relation:p.d.relation, clan:p.d.clan?.id ?? p.d.clan ?? null, dx, dy, lvl, reason});
        return reason === 'OK';
      };
      const distance = p => (Number(p.d.x)-x)**2 + (Number(p.d.y)-y)**2;
      const players = (E.others.getDrawableList() || []).filter(eligible);
      players.sort((a,b) => distance(a)-distance(b));
      const inRange = p => Math.max(Math.abs(Number(p.d.x)-x),Math.abs(Number(p.d.y)-y))<=2;
      const mapKey = String(E.map.d.id)+':'+String(hero.id);
      if (autoXPreparedMap !== mapKey) { autoXPrepared = null; autoXPreparedMap = mapKey; }
      const prepared = players.find(p => String(p.d.id) === autoXPrepared);
      const target = (prepared && inRange(prepared) ? prepared : null) || players.find(inRange) || prepared || players[0];
      autoXPrepared = target ? String(target.d.id) : null;
      if (!target) { return autoXReport('Brak celu', {mapPvP, socialAvailable:!!social, players:rows}); }
      const id = String(target.d.id);
      if (!inRange(target) || now - autoXLastAttack < AUTO_X_COOLDOWN) {
        return autoXReport("Cel przygotowany", {id, target:target.d.nick, distance:Math.abs(Number(target.d.x)-x)+Math.abs(Number(target.d.y)-y), players:rows});
      }
      const latestParty = autoXPartyIds(E);
      if (!latestParty || latestParty.has(id) || battleActive()) return autoXReport("Ponowna kontrola grupy lub walki");
      if (E.hero.markOtherObj) return autoXReport('Istnieje reczne zaznaczenie');
      if (typeof target.deleteRedMark !== 'function') return autoXReport('Brak obslugi usuwania zaznaczenia');
      autoXLastAttack = now;
      autoXLastTarget = id;
      autoXPending = false;

      autoXReport('Wywolanie ataku', {target:target.d.nick, players:rows});
      // Natywny mechanizm zaznaczonego celu; bez dodatkowej petli zadan.
      autoXOwnedMark = target;
      E.hero.markOtherObj = target;
      try {
        E.hero.heroAtackOtherRequest();
      } finally {
        // Jedno wywolanie: nie pozostawiaj automatycznego celu w petli silnika.
        autoXClearMark();
      }
    } catch (error) {
      autoXReport('Blad skanowania', {error:String(error)});
      console.warn('[Frost Reaper AUTO X] Blad skanowania:', error);
    }
  }
  // Lekka kontrola pozycji w klatkach; pelny skan pozostaje co 100 ms.
  let autoXFramePos = '', autoXFrameAt = 0;
  function autoXFrame(){
    try {
      if (!autoXEnabled() || battleActive()) { autoXFramePos = ''; return; }
      const E = window.Engine, h = E?.hero?.d;
      if (!h) return;
      const pos = [E.map?.d?.id,h.id,h.x,h.y].join(':');
      if (pos !== autoXFramePos && Date.now()-autoXFrameAt >= 32) {
        autoXFramePos = pos; autoXFrameAt = Date.now(); autoXTick();
      }
    } finally { requestAnimationFrame(autoXFrame); }
  }
  requestAnimationFrame(autoXFrame);
  setInterval(autoXTick, AUTO_X_INTERVAL);
  window.FRManagerAutoStatus = () => ({
    xEnabled: autoXEnabled(), fEnabled: autoFEnabled(),
    battle: battleActive(), pending: autoXPending,
    fHandled: autoFHandledBattle, pvp: window.Engine?.map?.d?.pvp,
    mapId: window.Engine?.map?.d?.id, socialAvailable: !!autoXRelationState(),
    partyAvailable: autoXPartyIds(window.Engine) !== null,
    relationFallback: "native enemies 3/6 override clan; party protected; unknown neutral clan relations blocked",
    levelRange: autoLevelRange()
  });

  const autoPanelCss = document.createElement('style');
  autoPanelCss.textContent = `
    #fr-auto-xf-panel{position:fixed;right:15px;top:140px;z-index:10;width:68px;box-sizing:border-box;background:linear-gradient(150deg,#30291f,#191b20);border:1px solid #b38a4b;border-radius:4px;box-shadow:0 2px 5px #0009;color:#e8d7b2;font:700 7px/9px Arial,sans-serif;padding:1px 3px;user-select:none;cursor:default}
    #fr-auto-xf-panel .fr-auto-levels{display:flex;align-items:center;gap:1px;margin-top:1px;border-top:1px solid #80623c;padding-top:1px}
    #fr-auto-xf-panel .fr-auto-levels input{width:24px;min-width:0;height:12px;padding:0;background:#191b20;color:#efcf84;border:1px solid #9b7c48;border-radius:2px;font:700 8px Arial;text-align:center;box-sizing:border-box;appearance:textfield;-moz-appearance:textfield}
    #fr-auto-xf-panel .fr-auto-levels input::-webkit-inner-spin-button,#fr-auto-xf-panel .fr-auto-levels input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
    #fr-auto-xf-panel .fr-auto-levels span{flex:1;text-align:center}
    #fr-auto-xf-panel label{display:flex;align-items:center;justify-content:space-between;gap:1px;padding:0;min-height:10px;cursor:default;white-space:nowrap}
    #fr-auto-xf-panel .fr-auto-xf-toggle{appearance:none;-webkit-appearance:none;width:18px;height:10px;flex:none;margin:0;border-radius:8px;background:#44392b;border:1px solid #9b7c48;cursor:pointer;position:relative;box-sizing:border-box}
    #fr-auto-xf-panel .fr-auto-xf-toggle:before{content:'';position:absolute;top:1px;left:1px;width:6px;height:6px;border-radius:50%;background:#b3a28a;transition:left .15s}
    #fr-auto-xf-panel .fr-auto-xf-toggle:checked{background:#66502c}
    #fr-auto-xf-panel .fr-auto-xf-toggle:checked:before{left:9px;background:#efcf84}
  `;
  (document.head || document.documentElement).appendChild(autoPanelCss);

  // Podpisy kamieni: niezalezne od widocznosci KCS, domyslnie wylaczone.
  const labelLookup = new Map(Object.entries({
  "grota dzikiego kota": {
    "label": "MUSHI",
    "kind": "e2",
    "title": "Grota Dzikiego Kota — Mushita"
  },
  "kryjówka dzikich kotów": {
    "label": "MUSHI",
    "kind": "e2",
    "title": "Kryjówka Dzikich Kotów — Mushita"
  },
  "las tropicieli": {
    "label": "KOTO",
    "kind": "e2",
    "title": "Las Tropicieli — Kotołak Tropiciel"
  },
  "dziewicza knieja": {
    "label": "KOTO",
    "kind": "e2",
    "title": "Dziewicza Knieja — Kotołak Tropiciel"
  },
  "pagórki łupieżców": {
    "label": "ZORG",
    "kind": "e2",
    "title": "Pagórki Łupieżców — Zorg Jednooki Baron"
  },
  "schowek na łupy": {
    "label": "ZORG",
    "kind": "e2",
    "title": "Schowek na łupy — Zorg Jednooki Baron"
  },
  "przełęcz łotrzyków": {
    "label": "ZORG",
    "kind": "e2",
    "title": "Przełęcz Łotrzyków — Zorg Jednooki Baron"
  },
  "podmokła dolina": {
    "label": "WŁAD",
    "kind": "e2",
    "title": "Podmokła Dolina — Władca rzek"
  },
  "las goblinów": {
    "label": "WŁAD",
    "kind": "e2",
    "title": "Las Goblinów — Władca rzek"
  },
  "jaskinia pogardy": {
    "label": "GOBBO",
    "kind": "e2",
    "title": "Jaskinia Pogardy — Gobbos"
  },
  "pieczara kwiku - sala 2": {
    "label": "TYRTA",
    "kind": "e2",
    "title": "Pieczara Kwiku - sala 2 — Tyrtajos"
  },
  "pieczara kwiku - sala 1": {
    "label": "TYRTA",
    "kind": "e2",
    "title": "Pieczara Kwiku - sala 1 — Tyrtajos"
  },
  "stary kupiecki trakt": {
    "label": "ALIAS",
    "kind": "e2",
    "title": "Stary Kupiecki Trakt — Szczęt alias Gładki"
  },
  "ciemnica szubrawców p.1 - sala 3": {
    "label": "ALIAS",
    "kind": "e2",
    "title": "Ciemnica Szubrawców p.1 - sala 3 — Szczęt alias Gładki"
  },
  "skalne turnie": {
    "label": "SHIMG",
    "kind": "e2",
    "title": "Skalne Turnie — Tollok Shimger"
  },
  "skarpiska tolloków": {
    "label": "SHIMG",
    "kind": "e2",
    "title": "Skarpiska Tolloków — Tollok Shimger"
  },
  "stare wyrobisko p.3": {
    "label": "R.OKL",
    "kind": "e2",
    "title": "Stare Wyrobisko p. 3 — Razuglag Oklash"
  },
  "stare wyrobisko p.4": {
    "label": "R.OKL",
    "kind": "e2",
    "title": "Stare Wyrobisko p.4 — Razuglag Oklash"
  },
  "mokra grota p.2": {
    "label": "AGAR",
    "kind": "e2",
    "title": "Mokra Grota p.2 — Agar"
  },
  "mokra grota": {
    "label": "AGAR",
    "kind": "e2",
    "title": "Mokra Grota — Agar"
  },
  "lazurytowa grota p.4": {
    "label": "FOVER",
    "kind": "e2",
    "title": "Lazurytowa Grota p.4 — Foverk Turrim"
  },
  "lazurytowa grota p.3": {
    "label": "FOVER",
    "kind": "e2",
    "title": "Lazurytowa Grota p.3 — Foverk Turrim"
  },
  "kopalnia kapiącego miodu p.2 - sala owadziej matki": {
    "label": "MATKA",
    "kind": "e2",
    "title": "Kopalnia Kapiącego Miodu p.2 - sala Owadziej Matki — Owadzia Matka"
  },
  "kopalnia kapiącego miodu p.2 - sala 1": {
    "label": "MATKA",
    "kind": "e2",
    "title": "Kopalnia Kapiącego Miodu p.2 - sala 1 — Owadzia Matka"
  },
  "namiot vari krugera": {
    "label": "VARI",
    "kind": "e2",
    "title": "Namiot Vari Krugera — Vari Kruger"
  },
  "wioska gnolli": {
    "label": "VARI",
    "kind": "e2",
    "title": "Wioska Gnolli — Vari Kruger"
  },
  "jaskinia gnollich szamanów - komnata kozuga": {
    "label": "KOZUG",
    "kind": "e2",
    "title": "Jaskinia Gnollich Szamanów - Komnata Kozuga — Furruk Kozug"
  },
  "jaskinia gnollich szamanów p.3": {
    "label": "KOZUG",
    "kind": "e2",
    "title": "Jaskinia Gnollich Szamanów p.3 — Furruk Kozug"
  },
  "kamienna jaskinia - sala 3": {
    "label": "JOTUN",
    "kind": "e2",
    "title": "Kamienna Jaskinia - sala 3 — Jotun"
  },
  "kamienna jaskinia - sala 1": {
    "label": "JOTUN",
    "kind": "e2",
    "title": "Kamienna Jaskinia - sala 1 — Jotun"
  },
  "głębokie skałki p.3": {
    "label": "ATAMA",
    "kind": "e2",
    "title": "Głębokie Skałki p.3 — Tollok Atamatu"
  },
  "głębokie skałki p.2": {
    "label": "ATAMA",
    "kind": "e2",
    "title": "Głębokie Skałki p.2 — Tollok Atamatu"
  },
  "głębokie skałki p.4": {
    "label": "UTUM",
    "kind": "e2",
    "title": "Głębokie Skałki p.4 — Tollok Utumutu"
  },
  "krypty dusz śniegu p.3 - komnata lisza": {
    "label": "LISZ",
    "kind": "e2",
    "title": "Krypty Dusz Śniegu p.3 - komnata Lisza — Lisz"
  },
  "krypty dusz śniegu p.2": {
    "label": "LISZ",
    "kind": "e2",
    "title": "Krypty Dusz Śniegu p.2 — Lisz"
  },
  "erem czarnego słońca p.5": {
    "label": "GRAB",
    "kind": "e2",
    "title": "Erem Czarnego Słońca p.5 — Grabarz świątynny"
  },
  "erem czarnego słońca p.4 - sala 1": {
    "label": "GRAB",
    "kind": "e2",
    "title": "Erem Czarnego Słońca p.4 - sala 1 — Grabarz świątynny"
  },
  "świątynia andarum - zbrojownia": {
    "label": "P.ZBR",
    "kind": "e2",
    "title": "Świątynia Andarum - zbrojownia — Podły zbrojmistrz"
  },
  "świątynia andarum - magazyn p.2": {
    "label": "P.ZBR",
    "kind": "e2",
    "title": "Świątynia Andarum - magazyn p.2 — Podły zbrojmistrz"
  },
  "firnowa grota p.2 s.1": {
    "label": "W.STO",
    "kind": "e2",
    "title": "Firnowa Grota p.2 s.1 — Wielka Stopa"
  },
  "firnowa grota p.2": {
    "label": "W.STO",
    "kind": "e2",
    "title": "Firnowa Grota p.2 — Wielka Stopa"
  },
  "wylęgarnia choukkerów p.1": {
    "label": "CHOUK",
    "kind": "e2",
    "title": "Wylęgarnia Choukkerów p.1 — Choukker"
  },
  "wylęgarnia choukkerów p.3": {
    "label": "CHOUK",
    "kind": "e2",
    "title": "Wylęgarnia Choukkerów p.3 — Choukker"
  },
  "zdradzieckie przejście p.1": {
    "label": "CHOUK",
    "kind": "e2",
    "title": "Zdradzieckie Przejście p.1 — Choukker"
  },
  "wylęgarnia choukkerów p.2": {
    "label": "CHOUK",
    "kind": "e2",
    "title": "Wylęgarnia Choukkerów p.2 — Choukker"
  },
  "kopalnia margorii": {
    "label": "N.KRA",
    "kind": "e2",
    "title": "Kopalnia Margorii — Nadzorczyni krasnoludów"
  },
  "labirynt margorii": {
    "label": "N.KRA",
    "kind": "e2",
    "title": "Labirynt Margorii — Nadzorczyni krasnoludów"
  },
  "margoria - sala królewska": {
    "label": "MORTH",
    "kind": "e2",
    "title": "Margoria - Sala Królewska — Morthen"
  },
  "margoria": {
    "label": "MORTH",
    "kind": "e2",
    "title": "Margoria — Morthen"
  },
  "grota samotnych dusz p.6": {
    "label": "ŻELO",
    "kind": "e2",
    "title": "Grota Samotnych Dusz p.6 — Żelazoręki Ohydziarz"
  },
  "grota samotnych dusz p.5": {
    "label": "ŻELO",
    "kind": "e2",
    "title": "Grota Samotnych Dusz p.5 — Żelazoręki Ohydziarz"
  },
  "zapomniany święty gaj p.3": {
    "label": "L.WID",
    "kind": "e2",
    "title": "Zapomniany Święty Gaj p.3 — Leśne Widmo"
  },
  "zapomniany święty gaj p.2": {
    "label": "L.WID",
    "kind": "e2",
    "title": "Zapomniany Święty Gaj p.2 — Leśne Widmo"
  },
  "kamienna strażnica - sanktuarium": {
    "label": "GOPLA",
    "kind": "e2",
    "title": "Kamienna Strażnica - Sanktuarium — Goplana"
  },
  "zagrzybiałe ścieżki p.3": {
    "label": "FIGL",
    "kind": "e2",
    "title": "Zagrzybiałe Ścieżki p.3 — Gnom Figlid"
  },
  "zagrzybiałe ścieżki p.2": {
    "label": "FIGL",
    "kind": "e2",
    "title": "Zagrzybiałe Ścieżki p.2 — Gnom Figlid"
  },
  "dolina centaurów": {
    "label": "ZYFR",
    "kind": "e2",
    "title": "Dolina Centaurów — Centaur Zyfryd"
  },
  "iglaste ścieżki": {
    "label": "ZYFR",
    "kind": "e2",
    "title": "Iglaste Ścieżki — Centaur Zyfryd"
  },
  "namiot kambiona": {
    "label": "KAMBI",
    "kind": "e2",
    "title": "Namiot Kambiona — Kambion"
  },
  "las dziwów": {
    "label": "KAMBI",
    "kind": "e2",
    "title": "Las Dziwów — Kambion"
  },
  "podziemia zniszczonej wieży p.5": {
    "label": "MOXOS",
    "kind": "e2",
    "title": "Podziemia Zniszczonej Wieży p.5 — Jertek Moxos"
  },
  "podziemia zniszczonej wieży p.4": {
    "label": "MOXOS",
    "kind": "e2",
    "title": "Podziemia Zniszczonej Wieży p.4 — Jertek Moxos"
  },
  "zabłocona jama p.2 - sala duszącej stęchlizny": {
    "label": "M.ŁOW",
    "kind": "e2",
    "title": "Zabłocona Jama p.2 - Sala Duszącej Stęchlizny — Miłośnik łowców"
  },
  "zabłocona jama p.2 - sala 1": {
    "label": "M.ŁOW",
    "kind": "e2",
    "title": "Zabłocona Jama p.2 - sala 1 — Miłośnik łowców"
  },
  "zabłocona jama p.2 - sala błotnistych odmętów": {
    "label": "M.RYC",
    "kind": "e2",
    "title": "Zabłocona Jama p.2 - Sala Błotnistych Odmętów — Miłośnik rycerzy"
  },
  "zabłocona jama p.2 - sala 2": {
    "label": "M.RYC",
    "kind": "e2",
    "title": "Zabłocona Jama p.2 - sala 2 — Miłośnik rycerzy"
  },
  "zabłocona jama p.2 - sala magicznego błota": {
    "label": "M.MAG",
    "kind": "e2",
    "title": "Zabłocona Jama p.2 - Sala Magicznego Błota — Miłośnik magii"
  },
  "zabłocona jama p.2 - sala 3": {
    "label": "M.MAG",
    "kind": "e2",
    "title": "Zabłocona Jama p.2 - sala 3 — Miłośnik magii"
  },
  "skalne cmentarzysko p.4": {
    "label": "Ł.CZA",
    "kind": "e2",
    "title": "Skalne Cmentarzysko p.4 — Łowca Czaszek"
  },
  "skalne cmentarzysko p.3": {
    "label": "Ł.CZA",
    "kind": "e2",
    "title": "Skalne Cmentarzysko p.3 — Łowca Czaszek"
  },
  "piramida pustynnego władcy p.3": {
    "label": "OZIR",
    "kind": "e2",
    "title": "Piramida Pustynnego Władcy p.3 — Ozirus Władca Hieroglifów"
  },
  "piramida pustynnego władcy p.2": {
    "label": "OZIR",
    "kind": "e2",
    "title": "Piramida Pustynnego Władcy p.2 — Ozirus Władca Hieroglifów"
  },
  "jama morskiej macki p.1 - sala 3": {
    "label": "M.POT",
    "kind": "e2",
    "title": "Jama Morskiej Macki p.1 - sala 3 — Morski potwór"
  },
  "jama morskiej macki p.1 - sala 2": {
    "label": "M.POT",
    "kind": "e2",
    "title": "Jama Morskiej Macki p.1 - sala 2 — Morski potwór"
  },
  "wyspa rem": {
    "label": "KRAB",
    "kind": "e2",
    "title": "Wyspa Rem — Krab pustelnik"
  },
  "kapitan fork la rush": {
    "label": "KRAB",
    "kind": "e2",
    "title": "Kapitan Fork la Rush — Krab pustelnik"
  },
  "twierdza rogogłowych - sala byka": {
    "label": "BORGO",
    "kind": "e2",
    "title": "Twierdza Rogogłowych - Sala Byka — Borgoros Garamir III"
  },
  "wyspa ingotia": {
    "label": "BORGO",
    "kind": "e2",
    "title": "Wyspa Ingotia — Borgoros Garamir III"
  },
  "piaskowa pułapka - grota piaskowej śmierci": {
    "label": "STWOR",
    "kind": "e2",
    "title": "Piaskowa Pułapka - Grota Piaskowej Śmierci — Stworzyciel"
  },
  "piaskowa pułapka p.1 - sala 2": {
    "label": "STWOR",
    "kind": "e2",
    "title": "Piaskowa Pułapka p.1 - sala 2 — Stworzyciel"
  },
  "wulkan politraki p.1 - sala 3": {
    "label": "IFRYT",
    "kind": "e2",
    "title": "Wulkan Politraki p.1 - sala 3 — Ifryt"
  },
  "wulkan politraki p.2 - sala 2": {
    "label": "IFRYT",
    "kind": "e2",
    "title": "Wulkan Politraki p.2 - sala 2 — Ifryt"
  },
  "ukryta grota morskich diabłów - skarbiec": {
    "label": "HENRY",
    "kind": "e2",
    "title": "Ukryta Grota Morskich Diabłów - skarbiec — Henry Kaprawe Oko"
  },
  "ukryta grota morskich diabłów": {
    "label": "UGMD",
    "kind": "e2",
    "title": "Ukryta Grota Morskich Diabłów — Helga Opiekunka Rumu, Henry Kaprawe Oko, Młody Jack Truciciel"
  },
  "ukryta grota morskich diabłów - siedziba": {
    "label": "HELGA",
    "kind": "e2",
    "title": "Ukryta Grota Morskich Diabłów - siedziba — Helga Opiekunka Rumu"
  },
  "ukryta grota morskich diabłów - magazyn": {
    "label": "JACK",
    "kind": "e2",
    "title": "Ukryta Grota Morskich Diabłów - Magazyn — Młody Jack Truciciel"
  },
  "piaszczysta grota p.1 - sala 2": {
    "label": "EOL",
    "kind": "e2",
    "title": "Piaszczysta Grota p.1 - sala 2 — Eol"
  },
  "piaszczysta grota p.1 - sala 1": {
    "label": "EOL",
    "kind": "e2",
    "title": "Piaszczysta Grota p.1 - sala 1 — Eol"
  },
  "kopalnia żółtego kruszcu p.2 - sala 2": {
    "label": "GRUB",
    "kind": "e2",
    "title": "Kopalnia Żółtego Kruszcu p.2 - sala 2 — Grubber Ochlaj"
  },
  "kopalnia żółtego kruszcu p.2 - sala 1": {
    "label": "GRUB",
    "kind": "e2",
    "title": "Kopalnia Żółtego Kruszcu p.2 - sala 1 — Grubber Ochlaj"
  },
  "kuźnia worundriela - komnata żaru": {
    "label": "WORUN",
    "kind": "e2",
    "title": "Kuźnia Worundriela - Komnata Żaru — Mistrz Worundriel"
  },
  "kuźnia worundriela p.3": {
    "label": "WORUN",
    "kind": "e2",
    "title": "Kuźnia Worundriela p.3 — Mistrz Worundriel"
  },
  "chata wójta fistuły p.1": {
    "label": "FIST",
    "kind": "e2",
    "title": "Chata wójta Fistuły p.1 — Wójt Fistuła"
  },
  "chata wójta fistuły": {
    "label": "FIST",
    "kind": "e2",
    "title": "Chata wójta Fistuły — Wójt Fistuła"
  },
  "chata teściowej": {
    "label": "TEŚĆ",
    "kind": "e2",
    "title": "Chata Teściowej — Teściowa Rumcajsa"
  },
  "babi wzgórek": {
    "label": "TEŚĆ",
    "kind": "e2",
    "title": "Babi Wzgórek — Teściowa Rumcajsa"
  },
  "cenotaf berserkerów p.1 - sala 2": {
    "label": "AMUNO",
    "kind": "e2",
    "title": "Cenotaf Berserkerów p.1 - sala 2 — Berserker Amuno"
  },
  "cenotaf berserkerów p.1 - sala 1": {
    "label": "AMUNO",
    "kind": "e2",
    "title": "Cenotaf Berserkerów p.1 - sala 1 — Berserker Amuno"
  },
  "mała twierdza - sala główna": {
    "label": "FODUG",
    "kind": "e2",
    "title": "Mała Twierdza - sala główna — Fodug Zolash"
  },
  "mała twierdza - sala wejściowa": {
    "label": "FODUG",
    "kind": "e2",
    "title": "Mała Twierdza - sala wejściowa — Fodug Zolash"
  },
  "lokum złych goblinów - warsztat": {
    "label": "GOONS",
    "kind": "e2",
    "title": "Lokum Złych Goblinów - warsztat — Goons Asterus"
  },
  "lokum złych goblinów p.2 - sala 2": {
    "label": "GOONS",
    "kind": "e2",
    "title": "Lokum Złych Goblinów p.2 - sala 2 — Goons Asterus"
  },
  "laboratorium adariel": {
    "label": "ADA",
    "kind": "e2",
    "title": "Laboratorium Adariel — Adariel"
  },
  "grota orczych szamanów p.3 s.1": {
    "label": "SHEBA",
    "kind": "e2",
    "title": "Grota Orczych Szamanów p.3 s.1 — Sheba Orcza Szamanka"
  },
  "grota orczych szamanów p.1 s.1": {
    "label": "SHEBA",
    "kind": "e2",
    "title": "Grota Orczych Szamanów p.1 s.1 — Sheba Orcza Szamanka"
  },
  "grota orczej hordy p.2 s.3": {
    "label": "BURKO",
    "kind": "e2",
    "title": "Grota Orczej Hordy p.2 s.3 — Burkog Lorulk"
  },
  "grota orczej hordy p.2 s.2": {
    "label": "BURKO",
    "kind": "e2",
    "title": "Grota Orczej Hordy p.2 s.2 — Burkog Lorulk"
  },
  "nawiedzone kazamaty p.4": {
    "label": "D.W.K",
    "kind": "e2",
    "title": "Nawiedzone Kazamaty p.4 — Duch Władcy Klanów"
  },
  "nawiedzone kazamaty p.3 s.2": {
    "label": "D.W.K",
    "kind": "e2",
    "title": "Nawiedzone Kazamaty p.3 s.2 — Duch Władcy Klanów"
  },
  "sala rady orków": {
    "label": "SRO",
    "kind": "e2",
    "title": "Sala Rady Orków — Bragarth Myśliwy Dusz, Fursharag Pożeracz Umysłów, Ziuggrael Strażnik Królowej"
  },
  "sala dowódcy orków": {
    "label": "SDO",
    "kind": "e2",
    "title": "Sala Dowódcy Orków — Bragarth Myśliwy Dusz, Fursharag Pożeracz Umysłów, Ziuggrael Strażnik Królowej"
  },
  "kryształowa grota - sala smutku": {
    "label": "K.ŚN",
    "kind": "e2",
    "title": "Kryształowa Grota - Sala Smutku — Królowa Śniegu"
  },
  "kryształowa grota p.2 - sala 1": {
    "label": "K.ŚN",
    "kind": "e2",
    "title": "Kryształowa Grota p.2 - sala 1 — Królowa Śniegu"
  },
  "sala królewska": {
    "label": "SK",
    "kind": "e2",
    "title": "Sala Królewska — Lusgrathera Królowa Pramatka"
  },
  "drzewo dusz p.2": {
    "label": "DD",
    "kind": "e2",
    "title": "Drzewo Dusz p.2 — Cantedewia, Chryzoprenia, Wrzosera"
  },
  "drzewo dusz p.1": {
    "label": "DD",
    "kind": "e2",
    "title": "Drzewo Dusz p.1 — Cantedewia, Chryzoprenia, Wrzosera"
  },
  "ogrza kawerna p.4": {
    "label": "O.S.P",
    "kind": "e2",
    "title": "Ogrza Kawerna p.4 — Ogr Stalowy Pazur"
  },
  "ogrza kawerna p.3": {
    "label": "O.S.P",
    "kind": "e2",
    "title": "Ogrza Kawerna p.3 — Ogr Stalowy Pazur"
  },
  "krypty bezsennych p.3": {
    "label": "TORUN",
    "kind": "e2",
    "title": "Krypty Bezsennych p.3 — Torunia Ankelwald"
  },
  "krypty bezsennych p.2 s.1": {
    "label": "TORUN",
    "kind": "e2",
    "title": "Krypty Bezsennych p.2 s.1 — Torunia Ankelwald"
  },
  "skarpa trzech słów": {
    "label": "PIĘKN",
    "kind": "e2",
    "title": "Skarpa Trzech Słów — Pięknotka Mięsożerna"
  },
  "głuchy las": {
    "label": "PIĘKN",
    "kind": "e2",
    "title": "Głuchy Las — Pięknotka Mięsożerna"
  },
  "przysiółek valmirów": {
    "label": "BREH",
    "kind": "e2",
    "title": "Przysiółek Valmirów — Breheret Żelazny Łeb"
  },
  "szczerba samobójców": {
    "label": "BREH",
    "kind": "e2",
    "title": "Szczerba Samobójców — Breheret Żelazny Łeb"
  },
  "starodrzew przedwiecznych p.2": {
    "label": "CERAS",
    "kind": "e2",
    "title": "Starodrzew Przedwiecznych p.2 — Cerasus"
  },
  "starodrzew przedwiecznych p.1": {
    "label": "CERAS",
    "kind": "e2",
    "title": "Starodrzew Przedwiecznych p.1 — Cerasus"
  },
  "szlamowe kanały p.2 - sala 3": {
    "label": "MYSIU",
    "kind": "e2",
    "title": "Szlamowe Kanały p.2 - sala 3 — Mysiur Myświórowy Król"
  },
  "szlamowe kanały p.2 - sala 1": {
    "label": "MYSIU",
    "kind": "e2",
    "title": "Szlamowe Kanały p.2 - sala 1 — Mysiur Myświórowy Król"
  },
  "przerażające sypialnie": {
    "label": "SADO",
    "kind": "e2",
    "title": "Przerażające Sypialnie — Sadolia Nadzorczyni Hurys"
  },
  "przedsionek kultu": {
    "label": "SADO",
    "kind": "e2",
    "title": "Przedsionek Kultu — Sadolia Nadzorczyni Hurys"
  },
  "sale rozdzierania": {
    "label": "BERGA",
    "kind": "e2",
    "title": "Sale Rozdzierania — Bergermona Krwawa Hrabina"
  },
  "lochy kultu": {
    "label": "BERGA",
    "kind": "e2",
    "title": "Lochy Kultu — Bergermona Krwawa Hrabina"
  },
  "sala skaryfikacji grzeszników": {
    "label": "SATAN",
    "kind": "e2",
    "title": "Sala Skaryfikacji Grzeszników — Sataniel Skrytobójca"
  },
  "przejście oczyszczenia": {
    "label": "SATAN",
    "kind": "e2",
    "title": "Przejście Oczyszczenia — Sataniel Skrytobójca"
  },
  "tajemnicza siedziba": {
    "label": "TS",
    "kind": "e2",
    "title": "Tajemnicza Siedziba — Annaniel Wysysacz Marzeń, Gothardus Kolekcjoner Głów"
  },
  "mroczne komnaty": {
    "label": "MK",
    "kind": "e2",
    "title": "Mroczne Komnaty — Annaniel Wysysacz Marzeń, Gothardus Kolekcjoner Głów"
  },
  "sala tysiąca świec": {
    "label": "ZUF",
    "kind": "e2",
    "title": "Sala Tysiąca Świec — Zufulus Smakosz Serc"
  },
  "sala spowiedzi konających": {
    "label": "ZUF",
    "kind": "e2",
    "title": "Sala Spowiedzi Konających — Zufulus Smakosz Serc"
  },
  "zalana grota": {
    "label": "FURB",
    "kind": "e2",
    "title": "Zalana Grota — Czempion Furboli"
  },
  "dolina gniewu": {
    "label": "FURB",
    "kind": "e2",
    "title": "Dolina Gniewu — Czempion Furboli"
  },
  "arachnitopia p.6": {
    "label": "AREG",
    "kind": "e2",
    "title": "Arachnitopia p.6 — Arachniregina Colosseus"
  },
  "arachnitopia p.5": {
    "label": "AREG",
    "kind": "e2",
    "title": "Arachnitopia p.5 — Arachniregina Colosseus"
  },
  "erem aldiphrina": {
    "label": "ALDI",
    "kind": "e2",
    "title": "Erem Aldiphrina — Al'diphrin Ilythirahel"
  },
  "porzucone noiridum p.3 - sala 3": {
    "label": "ALDI",
    "kind": "e2",
    "title": "Porzucone Noiridum p.3 - sala 3 — Al'diphrin Ilythirahel"
  },
  "ołtarz pajęczej bogini": {
    "label": "MARLL",
    "kind": "e2",
    "title": "Ołtarz Pajęczej Bogini — Marlloth Malignitas"
  },
  "zamierzchłe arterie p.2 - sala 1": {
    "label": "MARLL",
    "kind": "e2",
    "title": "Zamierzchłe Arterie p.2 - sala 1 — Marlloth Malignitas"
  },
  "gnijące topielisko": {
    "label": "ARYT",
    "kind": "e2",
    "title": "Gnijące Topielisko — Arytodam olbrzymi"
  },
  "grząska ziemia": {
    "label": "ARYT",
    "kind": "e2",
    "title": "Grząska Ziemia — Arytodam olbrzymi"
  },
  "jaszczurze korytarze p.2 - sala 5": {
    "label": "M.MAD",
    "kind": "e2",
    "title": "Jaszczurze Korytarze p.2 - sala 5 — Mocny Maddoks"
  },
  "jaszczurze korytarze p.2 - sala 4": {
    "label": "M.MAD",
    "kind": "e2",
    "title": "Jaszczurze Korytarze p.2 - sala 4 — Mocny Maddoks"
  },
  "gardziel podgnitych mchów p.3": {
    "label": "FANGA",
    "kind": "e2",
    "title": "Gardziel Podgnitych Mchów p.3 — Fangaj"
  },
  "gardziel podgnitych mchów p.2": {
    "label": "FANGA",
    "kind": "e2",
    "title": "Gardziel Podgnitych Mchów p.2 — Fangaj"
  },
  "nocna pustelnia p.2": {
    "label": "NP",
    "kind": "e2",
    "title": "Nocna Pustelnia p.2 — Luna, Noumenia"
  },
  "nocna pustelnia p.1": {
    "label": "NP",
    "kind": "e2",
    "title": "Nocna Pustelnia p.1 — Luna, Noumenia"
  },
  "źródło zakorzenionego ludu": {
    "label": "DENDR",
    "kind": "e2",
    "title": "Źródło Zakorzenionego Ludu — Dendroculus"
  },
  "piaskowa gęstwina": {
    "label": "DENDR",
    "kind": "e2",
    "title": "Piaskowa Gęstwina — Dendroculus"
  },
  "jaskinia korzennego czaru p.1 - sala 1": {
    "label": "DENDR",
    "kind": "e2",
    "title": "Jaskinia Korzennego Czaru p.1 - sala 1 — Dendroculus"
  },
  "krzaczasta grota - sala główna": {
    "label": "SILVA",
    "kind": "e2",
    "title": "Krzaczasta Grota - sala główna — Silvanasus"
  },
  "krzaczasta grota - korytarz": {
    "label": "SILVA",
    "kind": "e2",
    "title": "Krzaczasta Grota - korytarz — Silvanasus"
  },
  "złota góra p.3 - sala 2": {
    "label": "TOLYP",
    "kind": "e2",
    "title": "Złota Góra p.3 - sala 2 — Tolypeutes"
  },
  "złota góra p.2 - sala 4": {
    "label": "TOLYP",
    "kind": "e2",
    "title": "Złota Góra p.2 - sala 4 — Tolypeutes"
  },
  "chantli cuaitla citlalina": {
    "label": "CIUT",
    "kind": "e2",
    "title": "Chantli Cuaitla Citlalina — Cuaitl Citlalin"
  },
  "niecka xiuh atl": {
    "label": "CIUT",
    "kind": "e2",
    "title": "Niecka Xiuh Atl — Cuaitl Citlalin"
  },
  "zachodni mictlan p.9": {
    "label": "YAOTL",
    "kind": "e2",
    "title": "Zachodni Mictlan p.9 — Yaotl"
  },
  "zachodni mictlan p.8": {
    "label": "YAOTL",
    "kind": "e2",
    "title": "Zachodni Mictlan p.8 — Yaotl"
  },
  "wschodni mictlan p.9": {
    "label": "QUETZ",
    "kind": "e2",
    "title": "Wschodni Mictlan p.9 — Quetzalcoatl"
  },
  "wschodni mictlan p.8": {
    "label": "QUETZ",
    "kind": "e2",
    "title": "Wschodni Mictlan p.8 — Quetzalcoatl"
  },
  "siedlisko przyjemnej woni - źródło": {
    "label": "WABIC",
    "kind": "e2",
    "title": "Siedlisko Przyjemnej Woni - źródło — Wabicielka"
  },
  "siedlisko przyjemnej woni": {
    "label": "WABIC",
    "kind": "e2",
    "title": "Siedlisko Przyjemnej Woni — Wabicielka"
  },
  "potępione zamczysko - pracownia": {
    "label": "SYBIL",
    "kind": "e2",
    "title": "Potępione Zamczysko - pracownia — Pogardliwa Sybilla"
  },
  "potępione zamczysko - sala ofiarna": {
    "label": "SYBIL",
    "kind": "e2",
    "title": "Potępione Zamczysko - sala ofiarna — Pogardliwa Sybilla"
  },
  "krater uwięzienia": {
    "label": "TELL",
    "kind": "e2",
    "title": "Krater Uwięzienia — Wysłannik Tellarów"
  },
  "las monolitów": {
    "label": "TELL",
    "kind": "e2",
    "title": "Las Monolitów — Wysłannik Tellarów"
  },
  "szepczące wyrwy p.3": {
    "label": "FOVOS",
    "kind": "e2",
    "title": "Szepczące Wyrwy p.3 — Fovos"
  },
  "szepczące wyrwy p.2 - sala 5": {
    "label": "FOVOS",
    "kind": "e2",
    "title": "Szepczące Wyrwy p.2 - sala 5 — Fovos"
  },
  "pustynne katakumby - komnata gwałtownej śmierci": {
    "label": "CHOP",
    "kind": "e2",
    "title": "Pustynne Katakumby - Komnata Gwałtownej Śmierci — Chopesz"
  },
  "pustynne katakumby - sala 5": {
    "label": "CHOP",
    "kind": "e2",
    "title": "Pustynne Katakumby - sala 5 — Chopesz"
  },
  "pustynne katakumby - grobowiec seta": {
    "label": "NEFER",
    "kind": "e2",
    "title": "Pustynne Katakumby - Grobowiec Seta — Neferkar Set"
  },
  "pustynne katakumby - komnata poległych legionistów": {
    "label": "NEFER",
    "kind": "e2",
    "title": "Pustynne Katakumby - Komnata Poległych Legionistów — Neferkar Set"
  },
  "świątynia hebrehotha - sala czciciela": {
    "label": "CHAE",
    "kind": "e2",
    "title": "Świątynia Hebrehotha - sala czciciela — Chaegd Agnrakh"
  },
  "świątynia hebrehotha - sala ofiary": {
    "label": "VAEN",
    "kind": "e2",
    "title": "Świątynia Hebrehotha - sala ofiary — Vaenra Charkhaam"
  },
  "świątynia hebrehotha - przedsionek": {
    "label": "VAEN",
    "kind": "e2",
    "title": "Świątynia Hebrehotha - przedsionek — Vaenra Charkhaam"
  },
  "urwisko vapora": {
    "label": "TER",
    "kind": "e2",
    "title": "Urwisko Vapora — Terrozaur"
  },
  "smocze skalisko": {
    "label": "TER",
    "kind": "e2",
    "title": "Smocze Skalisko — Terrozaur"
  },
  "źródło narumi": {
    "label": "MAZ",
    "kind": "e2",
    "title": "Źródło Narumi — Mazurnik Przybrzeżny"
  },
  "uroczysko wodnika": {
    "label": "MAZ",
    "kind": "e2",
    "title": "Uroczysko Wodnika — Mazurnik Przybrzeżny"
  },
  "drzewo życia p.3": {
    "label": "NYMPH",
    "kind": "e2",
    "title": "Drzewo życia p.3 — Nymphemonia"
  },
  "drzewo życia p.2": {
    "label": "NYMPH",
    "kind": "e2",
    "title": "Drzewo życia p.2 — Nymphemonia"
  },
  "sala mroźnych szeptów": {
    "label": "ZOR",
    "kind": "e2",
    "title": "Sala Mroźnych Szeptów — Zorin"
  },
  "przejście władców mrozu": {
    "label": "TH",
    "kind": "tytan",
    "title": "Przejście Władców Mrozu — Tanroth"
  },
  "sala mroźnych strzał": {
    "label": "FUR",
    "kind": "e2",
    "title": "Sala Mroźnych Strzał — Furion"
  },
  "sala lodowej magii": {
    "label": "ART",
    "kind": "e2",
    "title": "Sala Lodowej Magii — Artenius"
  },
  "migotliwa pieczara": {
    "label": "ORLA",
    "kind": "tytan",
    "title": "Migotliwa Pieczara — Dziewicza Orlica"
  },
  "mroczna pieczara p.0": {
    "label": "ORLA",
    "kind": "tytan",
    "title": "Mroczna Pieczara p.0 — Dziewicza Orlica"
  },
  "grota caerbannoga - leże bestii": {
    "label": "KIC",
    "kind": "tytan",
    "title": "Grota Caerbannoga - leże bestii — Zabójczy Królik"
  },
  "grota caerbannoga": {
    "label": "KIC",
    "kind": "tytan",
    "title": "Grota Caerbannoga — Zabójczy Królik"
  },
  "bandyckie chowisko - skarbiec": {
    "label": "RENE",
    "kind": "tytan",
    "title": "Bandyckie Chowisko - skarbiec — Renegat Baulus"
  },
  "bandyckie chowisko": {
    "label": "RENE",
    "kind": "tytan",
    "title": "Bandyckie Chowisko — Renegat Baulus"
  },
  "wulkan politraki - piekielne czeluście": {
    "label": "ARCY",
    "kind": "tytan",
    "title": "Wulkan Politraki - Piekielne Czeluście — Piekielny Arcymag"
  },
  "wulkan politraki - przedsionek": {
    "label": "ARCY",
    "kind": "tytan",
    "title": "Wulkan Politraki - przedsionek — Piekielny Arcymag"
  },
  "goblińskie lokum - siedziba": {
    "label": "ZOONS",
    "kind": "tytan",
    "title": "Goblińskie lokum - siedziba — Versus Zoons"
  },
  "źródło wspomnień": {
    "label": "LOWKA",
    "kind": "tytan",
    "title": "Źródło Wspomnień — Łowczyni Wspomnień"
  },
  "jaskinia ulotnych wspomnień": {
    "label": "LOWKA",
    "kind": "tytan",
    "title": "Jaskinia Ulotnych Wspomnień — Łowczyni Wspomnień"
  },
  "komnata krwawych obrzędów": {
    "label": "PRZYZ",
    "kind": "tytan",
    "title": "Komnata Krwawych Obrzędów — Przyzywacz Demonów"
  },
  "więzienie demonów": {
    "label": "PRZYZ",
    "kind": "tytan",
    "title": "Więzienie Demonów — Przyzywacz Demonów"
  },
  "nora jaszczurzych koszmarów - źródło": {
    "label": "MAGU",
    "kind": "tytan",
    "title": "Nora Jaszczurzych Koszmarów - źródło — Maddok Magua"
  },
  "nora jaszczurzych koszmarów p.1 - sala 2": {
    "label": "MAGU",
    "kind": "tytan",
    "title": "Nora Jaszczurzych Koszmarów p.1 - sala 2 — Maddok Magua"
  },
  "teotihuacan": {
    "label": "TEZA",
    "kind": "tytan",
    "title": "Teotihuacan — Tezcatlipoca"
  },
  "teotihuacan - przedsionek": {
    "label": "TEZA",
    "kind": "tytan",
    "title": "Teotihuacan - przedsionek — Tezcatlipoca"
  },
  "sala zrujnowanej świątyni": {
    "label": "BB",
    "kind": "tytan",
    "title": "Sala Zrujnowanej Świątyni — Barbatos Smoczy Strażnik"
  },
  "sekretne przejście kapłanów": {
    "label": "BB",
    "kind": "tytan",
    "title": "Sekretne Przejście Kapłanów — Barbatos Smoczy Strażnik"
  },
  "sala tronowa": {
    "label": "TH",
    "kind": "tytan",
    "title": "Sala Tronowa — Tanroth"
  },
  "świątynia mzintlavy": {
    "label": "36",
    "kind": "kolos",
    "title": "Świątynia Mzintlavy — Mamlambo"
  },
  "pradawne wzgórze przodków": {
    "label": "36",
    "kind": "kolos",
    "title": "Pradawne Wzgórze Przodków — Mamlambo"
  },
  "dzikie pagórki": {
    "label": "36",
    "kind": "kolos",
    "title": "Dzikie Pagórki — Mamlambo"
  },
  "tygrysia polana": {
    "label": "36",
    "kind": "kolos",
    "title": "Tygrysia Polana — Mamlambo"
  },
  "pieczara szaleńców - sala regulusa mętnookiego": {
    "label": "63",
    "kind": "kolos",
    "title": "Pieczara szaleńców - sala Regulusa Mętnookiego — Regulus Mętnooki"
  },
  "pieczara szaleńców - przedsionek": {
    "label": "63",
    "kind": "kolos",
    "title": "Pieczara Szaleńców - przedsionek — Regulus Mętnooki"
  },
  "pieczara szaleńców - sala 4": {
    "label": "63",
    "kind": "kolos",
    "title": "Pieczara Szaleńców - sala 4 — Regulus Mętnooki"
  },
  "pieczara szaleńców - sala 3": {
    "label": "63",
    "kind": "kolos",
    "title": "Pieczara Szaleńców - sala 3 — Regulus Mętnooki"
  },
  "zmarzlina amaimona soplorękiego - sala": {
    "label": "83",
    "kind": "kolos",
    "title": "Zmarzlina Amaimona Soplorękiego - sala — Amaimon Soploręki"
  },
  "zmarzlina amaimona soplorękiego - przedsionek": {
    "label": "83",
    "kind": "kolos",
    "title": "Zmarzlina Amaimona Soplorękiego - przedsionek — Amaimon Soploręki"
  },
  "skały mroźnych śpiewów": {
    "label": "83",
    "kind": "kolos",
    "title": "Skały Mroźnych Śpiewów — Amaimon Soploręki"
  },
  "andarum ilami": {
    "label": "83",
    "kind": "kolos",
    "title": "Andarum Ilami — Amaimon Soploręki"
  },
  "głębia przeklętych fal - sala": {
    "label": "114",
    "kind": "kolos",
    "title": "Głębia Przeklętych Fal - sala — Umibozu"
  },
  "głębia przeklętych fal - przedsionek": {
    "label": "114",
    "kind": "kolos",
    "title": "Głębia Przeklętych Fal - przedsionek — Umibozu"
  },
  "archipelag bremus an": {
    "label": "114",
    "kind": "kolos",
    "title": "Archipelag Bremus An — Umibozu"
  },
  "port tuzmer": {
    "label": "114",
    "kind": "kolos",
    "title": "Port Tuzmer — Umibozu"
  },
  "przepaść zadumy - sala": {
    "label": "144",
    "kind": "kolos",
    "title": "Przepaść Zadumy - sala — Vashkar"
  },
  "przepaść zadumy - przedsionek": {
    "label": "144",
    "kind": "kolos",
    "title": "Przepaść Zadumy - przedsionek — Vashkar"
  },
  "jezioro ważek": {
    "label": "144",
    "kind": "kolos",
    "title": "Jezioro Ważek — Vashkar"
  },
  "liściaste rozstaje": {
    "label": "144",
    "kind": "kolos",
    "title": "Liściaste Rozstaje — Vashkar"
  },
  "czeluść chimerycznej natury - sala": {
    "label": "167",
    "kind": "kolos",
    "title": "Czeluść Chimerycznej Natury - sala — Hydrokora Chimeryczna"
  },
  "czeluść chimerycznej natury - przedsionek": {
    "label": "167",
    "kind": "kolos",
    "title": "Czeluść Chimerycznej Natury - przedsionek — Hydrokora Chimeryczna"
  },
  "przełęcz krwistego posłańca": {
    "label": "167",
    "kind": "kolos",
    "title": "Przełęcz Krwistego Posłańca — Hydrokora Chimeryczna"
  },
  "las pamięci nikantosa": {
    "label": "167",
    "kind": "kolos",
    "title": "Las Pamięci Nikantosa — Hydrokora Chimeryczna"
  },
  "grobowiec przeklętego krakania - sala": {
    "label": "190",
    "kind": "kolos",
    "title": "Grobowiec Przeklętego Krakania - sala — Lulukav"
  },
  "grobowiec przeklętego krakania - przedsionek": {
    "label": "190",
    "kind": "kolos",
    "title": "Grobowiec Przeklętego Krakania - przedsionek — Lulukav"
  },
  "krypty bezsennych p.2 s.2": {
    "label": "190",
    "kind": "kolos",
    "title": "Krypty Bezsennych p.2 s.2 — Lulukav"
  },
  "krypty bezsennych p.1 s.1": {
    "label": "190",
    "kind": "kolos",
    "title": "Krypty Bezsennych p.1 s.1 — Lulukav"
  },
  "grota przebiegłego tkacza": {
    "label": "213",
    "kind": "kolos",
    "title": "Grota Przebiegłego Tkacza — Arachin Podstępny"
  },
  "grota przebiegłego tkacza - sala": {
    "label": "213",
    "kind": "kolos",
    "title": "Grota Przebiegłego Tkacza - sala — Arachin Podstępny"
  },
  "grota przebiegłego tkacza - przedsionek": {
    "label": "213",
    "kind": "kolos",
    "title": "Grota Przebiegłego Tkacza - przedsionek — Arachin Podstępny"
  },
  "pajęczy las": {
    "label": "213",
    "kind": "kolos",
    "title": "Pajęczy Las — Arachin Podstępny"
  },
  "grota martwodrzewów - sala": {
    "label": "244",
    "kind": "kolos",
    "title": "Grota Martwodrzewów - sala — Reuzen"
  },
  "grota martwodrzewów - przedsionek": {
    "label": "244",
    "kind": "kolos",
    "title": "Grota Martwodrzewów - przedsionek — Reuzen"
  },
  "regiel zabłąkanych": {
    "label": "244",
    "kind": "kolos",
    "title": "Regiel Zabłąkanych — Reuzen"
  },
  "wąwóz zakorzenionych dusz": {
    "label": "244",
    "kind": "kolos",
    "title": "Wąwóz Zakorzenionych Dusz — Reuzen"
  },
  "katakumby antycznego gniewu - sala": {
    "label": "279",
    "kind": "kolos",
    "title": "Katakumby Antycznego Gniewu - sala — Wernoradzki Drakolisz"
  },
  "katakumby antycznego gniewu - przedsionek": {
    "label": "279",
    "kind": "kolos",
    "title": "Katakumby Antycznego Gniewu - przedsionek — Wernoradzki Drakolisz"
  },
  "katakumby krwawych wypraw": {
    "label": "279",
    "kind": "kolos",
    "title": "Katakumby Krwawych Wypraw — Wernoradzki Drakolisz"
  },
  "wschodni tunel jaźni": {
    "label": "279",
    "kind": "kolos",
    "title": "Wschodni Tunel Jaźni — Wernoradzki Drakolisz"
  },
  "przeklęta strażnica - podziemia p.2 s.1": {
    "label": "SHAE",
    "kind": "e2",
    "title": "Przeklęta Strażnica - podziemia p.2 s.1 — Shae Phu"
  },
  "przeklęta strażnica - podziemia p.1 s.1": {
    "label": "SHAE",
    "kind": "e2",
    "title": "Przeklęta Strażnica - podziemia p.1 s.1 — Shae Phu"
  },
  "przeklęta strażnica - podziemia p.2 s.3": {
    "label": "SHAE",
    "kind": "e2",
    "title": "Przeklęta Strażnica - podziemia p.2 s.3 — Shae Phu"
  },
  "przeklęta strażnica - podziemia p.2 s.2": {
    "label": "SHAE",
    "kind": "e2",
    "title": "Przeklęta Strażnica - podziemia p.2 s.2 — Shae Phu"
  }
}));
  const normalizeStoneMap = x => String(x || '').normalize('NFC').toLowerCase().trim().replace(/\b([ps])\.?\s*(\d+)/g,"$1.$2").replace(/[–—]/g,'-').replace(/\s*-\s*/g,' - ').replace(/\s+/g," ").replace(/\.$/,"");
  const normalizedStoneLabels = new Map();
  for (const [map, label] of labelLookup) {
    const key = normalizeStoneMap(map);
    if (normalizedStoneLabels.has(key) && normalizedStoneLabels.get(key)?.title !== label.title) normalizedStoneLabels.set(key, null);
    else if (!normalizedStoneLabels.has(key)) normalizedStoneLabels.set(key, label);
  }
  const stoneItemSelector = '.inventory-item,.item,[class*="item-id-"],[data-item-id]';
  const managedStoneLabels = new Set();
  function clearStoneLabels(){
    for (const item of managedStoneLabels) item.querySelector?.(':scope > .fr-manager-stone-label')?.remove();
    managedStoneLabels.clear();
    document.querySelectorAll('.fr-manager-stone-label').forEach(el => el.remove());
  }
  function getStoneMap(el){
    const sources = [el, ...Array.from(el.querySelectorAll('[tip],[tip-id],[data-tip]')).filter(n => n.closest(stoneItemSelector) === el)];
    for (const source of sources){
      const tipId = source.getAttribute('tip-id');
      const html = source.getAttribute('tip') || source.getAttribute('data-tip') || (tipId && window.TIPS?.allTips?.[tipId]);
      if (!html) continue;
      let text;
      try { text = new DOMParser().parseFromString(String(html), 'text/html').body.textContent || ''; }
      catch (_) { text = String(html).replace(/<[^>]*>/g,' '); }
      const match = text.replace(/\u00a0/g,' ').replace(/\s+/g,' ').match(/Teleportuje\s+Posta[cć]\s+na\s+map[eę]\s*:\s*(.+?)\s*\(\s*\d+\s*,\s*\d+\s*\)/i);
      if (match) return match[1].trim().toLowerCase();
    }
    return '';
  }
  function syncStoneLabels(){
    if (!settings.stoneLabelsEnabled){ clearStoneLabels(); return; }
    const found = new Set();
    const selectors = '.item[tip],.item[tip-id],.item[data-tip],.inventory-item,.inventory-grid [class*="item-id-"],.inventory-grid [tip-id],.inventory-grid [tip],.inventory-grid [data-tip],[data-window-name="inventory"] [tip-id],[data-window-name="inventory"] [tip],[data-window-name="inventory"] [data-tip]';
    const seen = new Set();
    for (const candidate of document.querySelectorAll(selectors)){
      const item = candidate.closest(stoneItemSelector);
      if (!item) continue;
      if (seen.has(item) || item.closest('#e2-teleport-slot')) continue;
      seen.add(item);
      const label = normalizedStoneLabels.get(normalizeStoneMap(getStoneMap(item)));
      const own = item.querySelector(':scope > .fr-manager-stone-label');
      if (!label || item.querySelector('.custom-teleport-desc')){ own?.remove(); continue; }
      found.add(item);
      if (getComputedStyle(item).position === 'static') item.style.setProperty('position','relative');
      const node = own || document.createElement('span');
      if (!own){node.className='fr-manager-stone-label';item.appendChild(node);}
      if (node.textContent !== label.label) node.textContent = label.label;
      node.dataset.kind = label.kind; node.title = label.title;
    }
    for (const item of managedStoneLabels) if (!found.has(item)) item.querySelector(':scope > .fr-manager-stone-label')?.remove();
    managedStoneLabels.clear();
    for (const item of found) managedStoneLabels.add(item);
  }
  setInterval(syncStoneLabels,1200);
  window.addEventListener('focus',syncStoneLabels);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncStoneLabels();});


  let wnd, el;
  const css = document.createElement('style');
  css.textContent = `
    /* Osobny dodatek podpisow kamieni E2. */
    .fr-manager-stone-label{position:absolute!important;bottom:0!important;left:1px!important;right:1px!important;z-index:7!important;pointer-events:none!important;color:#ffdb85!important;background:rgba(16,14,11,.88)!important;border-radius:2px!important;font:900 8px/10px Arial,sans-serif!important;overflow:hidden!important;text-align:center!important;white-space:nowrap!important;letter-spacing:-.3px!important;text-shadow:0 1px 2px #000!important}
    .fr-manager-stone-label[data-kind="kolos"]{color:#79d9ff!important}
    .fr-manager-stone-label[data-kind="tytan"]{color:#e493ff!important}
    .fr-manager-stone-label[data-kind="mixed"]{color:#ddd!important}
    .fr-manager-window{min-width:290px!important}
    .fr-manager-window .fr-mgr{font:12px/1.5 Arial,sans-serif;color:#e8d7b2;padding:4px 6px;min-width:260px}
    .fr-manager-window .fr-mgr-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 4px;border-bottom:1px solid rgba(205,169,100,.3)}
    .fr-manager-window .fr-mgr-title{color:#d9b66d;font-weight:bold}
    .fr-manager-window .fr-mgr-muted{color:#a99e8a;font-size:11px}
    .fr-manager-window .fr-mgr-toggle{appearance:none;width:32px;height:17px;border-radius:10px;background:#44392b;border:1px solid #9b7c48;cursor:pointer;position:relative;flex-shrink:0}
    .fr-manager-window .fr-mgr-toggle:before{content:'';position:absolute;top:2px;left:2px;width:11px;height:11px;border-radius:50%;background:#b3a28a;transition:left .15s}
    .fr-manager-window .fr-mgr-toggle:checked{background:#66502c}
    .fr-manager-window .fr-mgr-toggle:checked:before{left:17px;background:#efcf84}
    .fr-manager-window .fr-mgr-toggle:disabled{opacity:.35;cursor:not-allowed}
    .fr-manager-window .fr-mgr-reset{background:#453625;color:#e8d7b2;border:1px solid #9b7c48;padding:5px;cursor:pointer;margin-left:8px}
    .fr-manager-window > .collapse{left:auto!important;right:7px!important;top:3px!important;position:absolute!important;transform:none!important;z-index:1000!important}
    /* Zwinięty Manager = kwadrat 28x28 px i JEDYNY przycisk rozwijania.
       Ukrywamy całe wnętrze, a nie tylko znane klasy nagłówka. */
    .fr-manager-window.fr-manager-compact{
      position:fixed!important;
      width:42px!important;min-width:42px!important;max-width:42px!important;
      height:32px!important;min-height:32px!important;max-height:32px!important;
      padding:0!important;margin:0!important;box-sizing:border-box!important;
      overflow:hidden!important;
      background:linear-gradient(145deg,#35302a,#171b20)!important;
      border:2px solid #d9b56c!important;
      border-radius:7px!important;
      box-shadow:0 0 0 1px #18110a,0 0 12px rgba(237,184,75,.65),0 3px 9px rgba(0,0,0,.85)!important;
      cursor:grab!important;
    }
    .fr-manager-window.fr-manager-compact.fr-manager-dragging{cursor:grabbing!important}
    .fr-manager-window.fr-manager-compact > :not(.collapse){display:none!important}
    .fr-manager-window.fr-manager-compact::before{
      content:'FRM'!important;display:block!important;position:absolute!important;
      left:0!important;top:50%!important;width:100%!important;
      transform:translateY(-50%)!important;text-align:center!important;
      color:#ffe1a1!important;white-space:nowrap!important;
      font:700 12px/16px Georgia,'Times New Roman',serif!important;letter-spacing:.6px!important;
      text-shadow:0 1px 2px #000,0 0 5px rgba(245,198,104,.5)!important;
      pointer-events:none!important;z-index:1001!important;
    }
    .fr-manager-window.fr-manager-compact::after{content:none!important;display:none!important}
    /* Tylko złote tło/ramka: niewidoczny przycisk rozwijania po prawej.
       Lewa część nadal służy do przeciągania. */
    .fr-manager-window.fr-manager-compact > .collapse{
      display:block!important;position:absolute!important;
      width:20px!important;min-width:20px!important;max-width:20px!important;
      height:26px!important;min-height:26px!important;max-height:26px!important;
      left:auto!important;right:0!important;top:1px!important;bottom:auto!important;
      margin:0!important;padding:0!important;transform:none!important;
      background-image:initial!important;
      border:0!important;box-shadow:none!important;outline:0!important;
      color:inherit!important;font-size:inherit!important;
      opacity:1!important;visibility:visible!important;cursor:pointer!important;
      z-index:1000!important;
    }

    .fr-manager-window.fr-manager-compact::after{
      content:none!important;display:none!important;
    }


    /* Wbudowany moduł Ulepszarki — cały interfejs wewnątrz Managera. */
    .fr-manager-window:not(.fr-manager-compact){min-width:340px!important;max-width:min(92vw,510px)!important}
    .fr-manager-window .fr-mgr{min-width:0!important}
    .fr-manager-window #fr-manager-body{max-height:min(80vh,720px);overflow-y:auto;overflow-x:hidden}
    .fr-manager-window .fr-tabs{display:flex;gap:6px;padding:5px 0 9px;border-bottom:1px solid #9b7c48}
    .fr-manager-window .fr-tab{flex:1;background:#2d2925;border:1px solid #84673d;color:#e5cc93;padding:7px;cursor:pointer;border-radius:4px}
    .fr-manager-window .fr-tab.active{background:#604522;border-color:#d9b66d}
    .fr-manager-window .fr-mgr-action{background:#463524;border:1px solid #a8884f;color:#f2d8a1;border-radius:4px;padding:5px 8px;cursor:pointer}
    .fr-manager-window .fr-mgr-action:disabled{opacity:.45;cursor:not-allowed}
    .fr-manager-window .fr-mgr-note{font-size:11px;color:#b8a789;padding:9px 4px;line-height:1.5}
    .fr-manager-window .fr-upgrade-slot{padding:6px 0;min-width:0;overflow:visible}
    .fr-manager-window #garbaty-ulepszara.fr-upgrade-docked{
      position:relative!important;left:auto!important;top:auto!important;right:auto!important;bottom:auto!important;
      width:100%!important;max-width:100%!important;min-width:0!important;
      height:auto!important;max-height:none!important;margin:0!important;
      transform:none!important;z-index:auto!important;box-sizing:border-box!important;
    }
    .fr-manager-window #garbaty-ulepszara.fr-upgrade-docked .gu-header{cursor:default!important}
  `;
  document.head.appendChild(css);
  const gearSVG = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="currentColor"><path d="M19.14 12.94a7.4 7.4 0 0 0 .05-1.88l2-1.55-2-3.46-2.35.95a7.4 7.4 0 0 0-1.63-.94L14.85 3h-4l-.36 3.06a7.4 7.4 0 0 0-1.63.94l-2.35-.95-2 3.46 2 1.55a7.4 7.4 0 0 0 0 1.88l-2 1.55 2 3.46 2.35-.95c.5.4 1.05.71 1.63.94L10.85 21h4l.36-3.06c.58-.23 1.13-.54 1.63-.94l2.35.95 2-3.46-2.05-1.55ZM12.85 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/></svg>';
  function syncCompactGear() {
    if (!el) return;
    const gear = el.querySelector('.fr-manager-gear');
    if (!gear) return;
    // Inline !important: starszy kod nadpisywał display:none z CSS.
    gear.style.setProperty('display', settings.collapsed ? 'none' : 'flex', 'important');
    gear.style.setProperty('visibility', settings.collapsed ? 'hidden' : 'visible', 'important');
    gear.style.setProperty('pointer-events', settings.collapsed ? 'none' : 'auto', 'important');
  }
  const addonNames = {th:'TitanHelper',as:'AutoSkill',kcs:'Szybki KCS'};
  function upgradeEnabled(){return settings.upgradeEnabled !== false;}
  function setUpgradeEnabled(enabled){
    settings.upgradeEnabled=Boolean(enabled);save();
    if(enabled){
      if(!window.FrostReaperUlepszarka) window.__FR_START_UPGRADE__?.();
    } else {
      window.FrostReaperUlepszarka?.destroy?.();
    }
    draw();
  }
  function setExternalVisible(id,visible){
    const api = id==='th'?window.FrostReaperTitan:id==='as'?window.AutoSkillPvP:window.FrostReaperKCS;
    localStorage.setItem('fr_manager_'+id+'_visible',String(visible));
    if(id==='th'){if(visible)api?.open?.();else api?.close?.();}
    else {if(visible)api?.showWidget?.();else api?.hideWidget?.();}
  }
  let upgradePanel = null;
  let upgradeObserver = null;
  function dockUlepszarka() {
    const slot = document.getElementById('fr-upgrade-slot');
    if (!slot) {
      const panel=document.getElementById('garbaty-ulepszara');
      if(panel) panel.style.setProperty('display','none','important');
      return;
    }
    const found = document.getElementById('garbaty-ulepszara');
    if (!found) {
      if (!slot.querySelector('.fr-mgr-muted')) {
        slot.innerHTML = '<div class="fr-mgr-muted">Ładowanie wbudowanej Ulepszarki…</div>';
      }
      slot.style.display = settings.upgradeOpen === false ? 'none' : 'block';
      return;
    }
    if (found.parentElement !== slot) {
      slot.replaceChildren(found);
    }
    upgradePanel = found;
    found.classList.add('fr-upgrade-docked');
    found.style.setProperty('position','relative','important');
    found.style.setProperty('left','auto','important');
    found.style.setProperty('top','auto','important');
    found.style.setProperty('right','auto','important');
    found.style.setProperty('bottom','auto','important');
    found.style.setProperty('transform','none','important');
    found.style.setProperty('display','block','important');
    slot.style.display = settings.upgradeOpen === false ? 'none' : 'block';
  }
  function draw(){
    const body = document.getElementById('fr-manager-body'); if (!body) return;
    const thOn = localStorage.getItem('fr_manager_th_visible') !== 'false';
    const asOn = localStorage.getItem('fr_manager_as_visible') !== 'false';
    const kcsOn = localStorage.getItem('fr_manager_kcs_visible') !== 'false';
    const kcs = window.FrostReaperKCS;
    // Zachowaj żywy DOM Ulepszarki: jego usunięcie zerwałoby nasłuchy i konfigurację.
    const existingUpgrade = document.getElementById('garbaty-ulepszara');
    if (existingUpgrade && existingUpgrade.parentElement?.id === 'fr-upgrade-slot') {
      document.body.appendChild(existingUpgrade);
    }
    const tab = settings.addonsTab === 'install' ? 'install' : 'active';
    const kcsApi = window.FrostReaperKCS;
    const installed = {th:!!window.FrostReaperTitan,as:!!window.AutoSkillPvP,kcs:!!window.FrostReaperKCS};
    const moduleRow=(id,name,desc)=>`<div class="fr-mgr-row"><div><div class="fr-mgr-title">${name}</div><div class="fr-mgr-muted">${desc}</div></div><input class="fr-mgr-toggle" type="checkbox" data-fr-module="${id}" ${localStorage.getItem('fr_manager_'+id+'_visible')!=='false'?'checked':''} ${installed[id]?'':'disabled'} title="Widoczność okna"></div>`;
    const installRow=(id,name)=>`<div class="fr-mgr-row"><div><div class="fr-mgr-title">${name}</div><div class="fr-mgr-muted">${installed[id]?'Wykryto skrypt w grze':'Nie wykryto aktywnego skryptu'} • instalacja przez Tampermonkey</div></div><button class="fr-mgr-action" type="button" data-fr-action="install" data-fr-addon="${id}">Instaluj</button></div>`;
    body.innerHTML = `<div class="fr-mgr">
      <div class="fr-tabs"><button type="button" class="fr-tab ${tab==='active'?'active':''}" data-fr-action="tab" data-fr-tab="active">⚙ Dodatki</button><button type="button" class="fr-tab ${tab==='install'?'active':''}" data-fr-action="tab" data-fr-tab="install">↓ Instaluj</button></div>
      ${tab==='active'?`
        ${moduleRow('th','TitanHelper (TH)','Widoczność okna; działanie skryptu pozostaje aktywne')}
        ${moduleRow('as','Auto Skill (AS)','Widoczność okna; automat pozostaje aktywny')}
        <div class="fr-mgr-row"><div><div class="fr-mgr-title" style="display:flex;align-items:center;gap:7px">Szybki KCS <button type="button" class="fr-mgr-reset" data-fr-action="kcs-settings" title="Pełne ustawienia KCS: Discord Lootloga, timery, hotkey, AUTO, kamienie" aria-label="Ustawienia Szybkiego KCS" ${installed.kcs?'':'disabled'} style="margin-left:0;padding:3px 5px;line-height:1">${gearSVG}</button></div><div class="fr-mgr-muted">Hotkey, AUTO i blokada pod zębatką</div></div><input class="fr-mgr-toggle" type="checkbox" data-fr-module="kcs" ${localStorage.getItem('fr_manager_kcs_visible')!=='false'?'checked':''} ${installed.kcs?'':'disabled'}></div>
        <div class="fr-mgr-row"><div><div class="fr-mgr-title">Panel AUTO X / F</div><div class="fr-mgr-muted">Pokaz / ukryj male okno z osobnymi przelacznikami X i F</div></div><input class="fr-mgr-toggle" type="checkbox" data-fr-module="auto-panel" ${autoPanelVisible()?'checked':''} ${autoXCharacterKey()?'':'disabled'}></div>
        <div class="fr-mgr-row"><div><div class="fr-mgr-title">AUTO ZAP</div><div class="fr-mgr-muted">Automatyczna akceptacja przywołań drużyny</div></div><input class="fr-mgr-toggle" type="checkbox" data-fr-module="auto-summon" ${autoSummonEnabled()?'checked':''} ${autoSummonKey()?'':'disabled'}></div>
        <div class="fr-mgr-row"><div><div class="fr-mgr-title">Podpisy kamieni</div><div class="fr-mgr-muted">Skróty E2, kolosów i tytanów • bez podpisów miast</div></div><input class="fr-mgr-toggle" type="checkbox" data-fr-module="stone-labels" ${settings.stoneLabelsEnabled?'checked':''}></div>
        <div class="fr-mgr-row"><div><div class="fr-mgr-title">Ulepszarka</div><div class="fr-mgr-muted">${upgradeEnabled()?'Moduł uruchomiony':'Moduł wyłączony • bez automatu i nasłuchów'}</div></div><input class="fr-mgr-toggle" type="checkbox" data-fr-module="upgrade-enabled" ${upgradeEnabled()?'checked':''}></div>
        ${upgradeEnabled()?`<div class="fr-mgr-row"><div class="fr-mgr-title">Panel Ulepszarki</div><button type="button" class="fr-mgr-reset" data-fr-action="upgrade-toggle">${settings.upgradeOpen===false?'Rozwiń':'Zwiń'}</button></div><div id="fr-upgrade-slot" class="fr-upgrade-slot"></div>`:''}

      `:`
        <div class="fr-mgr-note">Instalator otwiera link do pliku .user.js w Tampermonkey. Sam Manager nie instaluje skryptów w tle. Podawaj tylko zaufane adresy.</div>
        ${installRow('th','TitanHelper (TH)')}
        ${installRow('as','Auto Skill (AS)')}
        ${installRow('kcs','Szybki KCS')}
        <div class="fr-mgr-row"><div><div class="fr-mgr-title">Ulepszarka</div><div class="fr-mgr-muted">Wbudowana w Managera • nie wymaga instalacji</div></div><span class="fr-mgr-muted">✓ Wbudowana</span></div>
      `}
      ${settings.settingsOpen?`<div class="fr-mgr-row"><div><div class="fr-mgr-title">Ustawienia menedżera</div><div class="fr-mgr-muted">Zewnętrzne skrypty wyłącza się całkowicie w Tampermonkey.</div><button type="button" data-fr-action="reset-positions" class="fr-mgr-reset">Reset pozycji okien</button></div></div>`:''}
    </div>`;
    dockUlepszarka();
  }

  // Własne przeciąganie nagłówka: natywny windowManager potrafi
  // nadpisywać pozycję po show() i nie zawsze emituje mouseup na oknie.
  function rememberWindowPosition(element, key) {
    if (!element || element.dataset.frPositionHook === '2') return;
    element.dataset.frPositionHook = '2';
    let active = null;
    let suppressCompactClick = false;
    const apply = (left, top) => {
      const x = Math.max(0, Math.min(left, Math.max(0, innerWidth - (element.classList.contains('fr-manager-compact') ? 42 : 80))));
      const y = Math.max(0, Math.min(top, Math.max(0, innerHeight - (element.classList.contains('fr-manager-compact') ? 32 : 40))));
      element.style.setProperty('position', 'fixed', 'important');
      element.style.setProperty('left', x + 'px', 'important');
      element.style.setProperty('top', y + 'px', 'important');
      element.style.setProperty('right', 'auto', 'important');
      element.style.setProperty('bottom', 'auto', 'important');
      element.style.setProperty('transform', 'none', 'important');
    };
    const saved = (() => {
      try {
        const v = JSON.parse(localStorage.getItem(key) || 'null');
        return Number.isFinite(v?.left) && Number.isFinite(v?.top) ? v : null;
      } catch (_) { return null; }
    })();
    if (saved) {
      apply(saved.left, saved.top);
      requestAnimationFrame(() => apply(saved.left, saved.top));
      setTimeout(() => { if (!active) apply(saved.left, saved.top); }, 250);
      setTimeout(() => { if (!active) apply(saved.left, saved.top); }, 1000);
    }
    // Margonem po zmianie postaci / ponownym show() potrafi nadpisać left/top.
    // Lekki watchdog jednego okna (bez MutationObserver całej gry).
    // Odczytujemy pozycję z localStorage za każdym razem, więc Reset pozycji nadal działa.
    const frPositionWatch = setInterval(() => {
      if (!element.isConnected) { clearInterval(frPositionWatch); return; }
      if (active) return;
      let p;
      try { p = JSON.parse(localStorage.getItem(key) || 'null'); } catch (_) { return; }
      if (!Number.isFinite(p?.left) || !Number.isFinite(p?.top)) return;
      const r = element.getBoundingClientRect();
      const maxX = Math.max(0, innerWidth - (element.classList.contains('fr-manager-compact') ? 42 : 80));
      const maxY = Math.max(0, innerHeight - (element.classList.contains('fr-manager-compact') ? 32 : 40));
      const x = Math.max(0, Math.min(p.left, maxX));
      const y = Math.max(0, Math.min(p.top, maxY));
      if (Math.abs(r.left - x) > 3 || Math.abs(r.top - y) > 3) apply(p.left, p.top);
    }, 1200);
    const header = [...element.querySelectorAll('.window-header,.header,.title,.window-title,.c-window-header,.name-window')]
      .find(node => !node.closest('#fr-manager-body')) || element;
    header.style.setProperty('touch-action', 'none', 'important');
    const blocked = target => !element.classList.contains('fr-manager-compact') && target?.closest?.('button,input,select,textarea,a,.collapse,.fr-manager-gear,#fr-manager-body');
    const start = (event, x, y, type) => {
      if (blocked(event.target) || (event.button !== undefined && event.button !== 0)) return;
      const rect = element.getBoundingClientRect();
      active = {x,y,left:rect.left,top:rect.top,type};
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const move = (event, x, y, type) => {
      if (!active || active.type !== type) return;
      if (element.classList.contains('fr-manager-compact') && Math.hypot(x-active.x,y-active.y)>5) suppressCompactClick = true;
      apply(active.left + x - active.x, active.top + y - active.y);
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const finish = type => {
      if (!active || active.type !== type) return;
      active = null;
      element.classList.remove('fr-manager-dragging');
      const r = element.getBoundingClientRect();
      const pos = {left:Math.round(r.left),top:Math.round(r.top)};
      try { localStorage.setItem(key, JSON.stringify(pos)); } catch (_) {}
      if(suppressCompactClick){element.dataset.frCompactDragMoved='1';setTimeout(()=>{element.dataset.frCompactDragMoved='0'},350);}
    };
    // Zwinięte okno nie ma nagłówka. Przeciągaj jego tło/uchwyt „⋮”,
    // nie przechwytując kliknięcia w strzałkę rozwijania.
    element.addEventListener('mousedown', e => {
      if (!element.classList.contains('fr-manager-compact')) return;
      suppressCompactClick = false;
      start(e,e.clientX,e.clientY,'mouse');
      if (active) element.classList.add('fr-manager-dragging');
    }, true);
    element.addEventListener('touchstart', e => {
      suppressCompactClick = false;
      if (!element.classList.contains('fr-manager-compact') || e.touches.length !== 1) return;
      start(e,e.touches[0].clientX,e.touches[0].clientY,'touch');
      if (active) element.classList.add('fr-manager-dragging');
    }, {capture:true,passive:false});
    header.addEventListener('mousedown', e => start(e,e.clientX,e.clientY,'mouse'), true);
    document.addEventListener('mousemove', e => move(e,e.clientX,e.clientY,'mouse'), true);
    document.addEventListener('mouseup', () => finish('mouse'), true);
    header.addEventListener('touchstart', e => {
      if(e.touches.length===1)start(e,e.touches[0].clientX,e.touches[0].clientY,'touch');
    }, {capture:true,passive:false});
    document.addEventListener('touchmove', e => {
      if(active?.type==='touch' && e.touches.length)
        move(e,e.touches[0].clientX,e.touches[0].clientY,'touch');
    }, {capture:true,passive:false});
    document.addEventListener('touchend', () => finish('touch'), true);
    window.addEventListener('blur', () => {finish('mouse');finish('touch');});
  }

  function mount(){
    const E=window.Engine;
    if(!E?.windowManager||!E?.windowsData||!E?.interface)return false;
    const wm=E.windowManager;
    // Nie dodawaj kolejnego okna, jeśli gra już utworzyła poprzednie.
    const existingBody=document.getElementById('fr-manager-body');
    if(!existingBody){
      // Nie twórz duplikatu, jeśli natywne okno jest już zarejestrowane.
      const registered = wm.getList?.()?.FROST_REAPER_MANAGER;
      if (registered?.length) {
        wnd = wm.getWndByNameAndId?.('FROST_REAPER_MANAGER', 0) || wnd;
        if (!document.getElementById('fr-manager-body')) return false;
      }
      if(!wnd) {
        E.windowsData.name.FROST_REAPER_MANAGER='FROST_REAPER_MANAGER';
        wnd=wm.add({name:'FROST_REAPER_MANAGER',nameWindow:'FROST_REAPER_MANAGER',
          title:'Frost Reaper • Menedżer',content:'<div id="fr-manager-body"></div>',
          type:E.windowsData.type?.TRANSPARENT,manageOpacity:3,
          closeable:false,manageCollapse:true,draggable:true,className:'fr-manager-window'});
        if(!wnd)return false;
        wnd.addToAlertLayer();
        wnd.show();
      }
      // Okno mogło nie zostać jeszcze dołączone do DOM.
      if(!document.getElementById('fr-manager-body'))return false;
    }
    const body=document.getElementById('fr-manager-body');
    el=body.closest('.c-window') || body.closest('.fr-manager-window');
    if(!el)return false;
    el.classList.add('fr-manager-window');
    rememberWindowPosition(el,'fr_manager_window_position');
    // Identycznie jak w TH: używamy ORYGINALNEGO .collapse Margonem,
    // przenosimy go do samego okna i przechwytujemy kliknięcie w capture.
    const nativeCollapse=[...el.querySelectorAll('.collapse')].find(btn =>
      !btn.closest('#fr-manager-body'));
    if(nativeCollapse){
      if(nativeCollapse.parentElement!==el)el.appendChild(nativeCollapse);
      for(const [prop,value] of Object.entries({position:'absolute',left:'auto',right:'7px',top:'3px',
        'z-index':'1000',transform:'none',margin:'0',display:''})){
        nativeCollapse.style.setProperty(prop,value,'important');
      }
    }
    if(!el.dataset.frManagerCollapseReady){
      el.dataset.frManagerCollapseReady='1';
      el.addEventListener('click',event=>{
        const toggle=event.target.closest('.collapse');
        if(el.classList.contains('fr-manager-compact') && el.dataset.frCompactDragMoved==='1'){
          event.preventDefault();event.stopImmediatePropagation();
          el.dataset.frCompactDragMoved='0';return;
        }
        if(!toggle && !el.classList.contains('fr-manager-compact'))return;
        if(toggle && (!el.contains(toggle)||toggle.closest('#fr-manager-body')))return;
        event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
        settings.collapsed=!settings.collapsed;
        save();
        // Tak jak TH: zwijamy wyłącznie zawartość, nie całe okno.
        const content=el.querySelector('.content');
        if(content)content.style.display=settings.collapsed?'none':'';
        el.classList.toggle('fr-manager-compact',Boolean(settings.collapsed));
        syncCompactGear();
      },true);
    }
    const content=el.querySelector('.content');
    if(content)content.style.display=settings.collapsed?'none':'';
    el.classList.toggle('fr-manager-compact',Boolean(settings.collapsed));
    if(!el.querySelector('.fr-manager-gear')){
      const gear=document.createElement('button');
      gear.className='fr-manager-gear';gear.type='button';
      gear.title='Ustawienia menedżera';gear.setAttribute('aria-label','Ustawienia menedżera');
      gear.innerHTML=gearSVG;
      gear.style.cssText='position:absolute!important;left:24px!important;top:3px!important;width:17px!important;height:18px!important;padding:1px!important;border:0!important;background:transparent!important;color:#c9c8c9!important;display:flex!important;align-items:center!important;justify-content:center!important;z-index:999!important;cursor:pointer!important';
      gear.addEventListener('click',ev=>{ev.preventDefault();ev.stopPropagation();settings.settingsOpen=!settings.settingsOpen;save();draw();},true);
      el.appendChild(gear);
    }
    syncCompactGear();
    if(body.dataset.frManagerBound!=='1'){
      body.dataset.frManagerBound='1';
      body.addEventListener('change',ev=>{
        const module=ev.target?.dataset?.frModule;
        if(module==='auto-summon'){setAutoSummonEnabled(ev.target.checked);syncSummonObserver();draw();return;}
        if(module==='auto-panel'){setAutoPanelVisible(ev.target.checked);draw();return;}
        if(module==='stone-labels'){settings.stoneLabelsEnabled=Boolean(ev.target.checked);save();syncStoneLabels();return;}
        if(module==='upgrade-enabled'){setUpgradeEnabled(ev.target.checked);return;}
        if(module==='kcs'){
          const visible=ev.target.checked;
          localStorage.setItem('fr_manager_kcs_visible',String(visible));
          if(visible)window.FrostReaperKCS?.showWidget?.();
          else window.FrostReaperKCS?.hideWidget?.();
          return;
        }
        if(module==='kcs-auto'){
          window.FrostReaperKCS?.setAutoEnabled?.(ev.target.checked);
          draw();
          return;
        }
        if(module==='kcs-lock'){
          window.FrostReaperKCS?.setLocked?.(ev.target.checked);
          draw();
          return;
        }
        if(module==='as'){
          const visible=ev.target.checked;
          localStorage.setItem('fr_manager_as_visible',String(visible));
          if(visible)window.AutoSkillPvP?.showWidget?.();
          else window.AutoSkillPvP?.hideWidget?.();
          return;
        }
        if(module!=='th')return;
        const visible=ev.target.checked;
        localStorage.setItem('fr_manager_th_visible',String(visible));
        const th=window.FrostReaperTitan;
        if(visible)th?.open?.();else th?.close?.();
      });
      body.addEventListener('click',ev=>{
        const action=ev.target?.closest?.('[data-fr-action]');
        if(action?.dataset.frAction==='tab'){
          settings.addonsTab=action.dataset.frTab;save();draw();return;
        }
        if(action?.dataset.frAction==='install'){
          const id=action.dataset.frAddon;
          if(!addonNames[id])return;
          const links={
            th:'https://raw.githubusercontent.com/marasko95/FrostReaper/main/FrostReaper_TitanHelper.user.js',
            as:'https://raw.githubusercontent.com/marasko95/FrostReaper/main/FrostReaper_AutoSkill.user.js',
            kcs:'https://raw.githubusercontent.com/marasko95/FrostReaper/main/FrostReaper_KCS.user.js'
          };
          const url=links[id];
          if(url) window.open(url,'_blank','noopener,noreferrer');
          return;
        }
        if(ev.target?.dataset?.frAction==='upgrade-toggle'){
          settings.upgradeOpen = settings.upgradeOpen === false;
          save(); draw(); return;
        }
        if(action?.dataset?.frAction==='kcs-settings'){
          const api = window.FrostReaperKCS;
          if (typeof api?.openSettings === 'function') {
            api.openSettings();
          } else {
            console.warn('[Frost Reaper Manager] KCS jeszcze nie udostępnił ustawień.');
          }
          return;
        }
        if(ev.target?.dataset?.frAction!=='reset-positions')return;
        localStorage.removeItem('fr_manager_window_position');
        localStorage.removeItem('fr_th_window_position');
        localStorage.removeItem('fr_as_window_position');
        localStorage.removeItem('e2slot_pos');
        alert('Pozycje zapisane usunięte. Odśwież grę, aby ustawić okna ponownie.');
      });
    }
    draw();
    return true;
  }
  let bootAttempts=0;
  function boot(){
    if(mount())return;
    if(++bootAttempts<25)setTimeout(boot,600);
    else console.warn('[Frost Reaper Manager] Nie udało się podłączyć okna bez tworzenia duplikatów.');
  }
  boot();
  // Bez obserwatora całego DOM: poprzednio mutacja placeholdera
  // uruchamiała kolejną mutację i mogła zawiesić ładowanie gry.
  // Moduł sam zgłasza gotowość po stworzeniu panelu.
  window.addEventListener('frost-reaper:kcs-ready',draw);
  window.__FROST_REAPER_MANAGER__={open:()=>wnd?.show?.(),refresh:draw,openUpgrade:()=>{settings.upgradeOpen=true;save();draw();}};
})();

// === Wbudowany moduł Frost Reaper Ulepszarka ===
window.__FR_START_UPGRADE__ = function(){
  if(localStorage.getItem('fr_manager_settings')){try{if(JSON.parse(localStorage.getItem('fr_manager_settings')).upgradeEnabled===false)return;}catch(_){}}
  if(window.FrostReaperUlepszarka)return;
(function () {
    'use strict';

    const W = window;
    const VERSION = '3.20.3-FR';
    const ITEM_IMAGE_BASE =
        'https://micc.garmory-cdn.cloud/obrazki/itemy/';
    const PANEL_ID = 'garbaty-ulepszara';
    const STYLE_ID = 'garbaty-ulepszara-style';
    const STORAGE_KEY = 'garbaty_ulepszara_v2';
    const STATS_KEY = 'garbaty_ulepszara_stats_v1';
    const DAILY_USAGE_CACHE_PREFIX =
        'garbaty_ulepszara_server_daily_v1';
    const SI_BATCH_SIZE = 10;
    const NI_BATCH_SIZE = 20;
    const DAILY_ITEM_LIMIT = 2000;
    const REQUEST_TIMEOUT_MS = 6500;
    const BETWEEN_BATCHES_MS = 100;
    const AUTOMATIC_COOLDOWN_MS = 1000;
    const ARTISANSHIP_LOCK = 'garbaty-ulepszara-artisanship';

    const ITEM_TYPES = Object.freeze({
        1: 'Jednoręczne',
        2: 'Dwuręczne',
        3: 'Półtoraręczne',
        4: 'Łuki',
        5: 'Pomocnicze',
        6: 'Różdżki',
        7: 'Orby',
        8: 'Zbroje',
        9: 'Hełmy',
        10: 'Buty',
        11: 'Rękawice',
        12: 'Pierścienie',
        13: 'Naszyjniki',
        14: 'Tarcze',
        29: 'Strzały'
    });

    const EVENT_ITEM_MARKERS = Object.freeze([
        'Wakacje',
        'Urodziny Margonem',
        'Wielkanoc',
        'Noc Kupały',
        'Szabat Czarownic',
        'Halloween',
        'Gwiazdka',
        'Licytacja'
    ]);

    const TARGET_GROUPS = Object.freeze({
        weapon: {
            label: 'Bronie',
            icon: '⚔',
            classes: [14, 5, 1, 3, 2, 6, 7, 29, 4]
        },
        armor: {
            label: 'Pancerze',
            icon: '🛡',
            classes: [8, 11, 10, 9]
        },
        jewelry: {
            label: 'Biżuteria',
            icon: '◉',
            classes: [13, 12]
        }
    });

    const DEFAULT_SETTINGS = Object.freeze({
        useCommon: false,
        useUnique: false,
        allowBound: false,
        allowedClasses: Object.fromEntries(
            Object.keys(ITEM_TYPES).map(itemClass => [itemClass, true])
        ),
        position: { left: 120, top: 110 },
        collapsed: false,
        targetByHero: {},
        targetsByHero: {},
        targetConfigsByHero: {},
        autoByMaterials: false,
        autoMaterialCount: 10,
        autoByFreeSlots: false,
        autoFreeSlots: 2
    });

    let settings = loadSettings();
    let activeHeroId = null;
    const delayedRefreshTimers = [];
    let panel = null;
    let statusNode = null;
    let targetNode = null;
    let compactTargetNode = null;
    let compactTargetIndex = 0;
    let materialCountNode = null;
    let dailyLimitNode = null;
    let progressInfoNode = null;
    let previewNode = null;
    let running = false;
    let destroyed = false;
    let selectingTarget = false;
    let selectingTargetGroup = null;
    let contextHookTimer = null;
    let originalShowPopupMenu = null;
    let movementTimer = null;
    let automationTimer = null;
    let dailyUsageRefreshTimer = null;
    let dailyUsageRequest = null;
    let lastDailyUsageRequestAt = 0;
    let dailyUsageFocusHandler = null;
    let dailyUsageDomObserver = null;
    let lastAutomaticRunAt = 0;
    let lastAutomationCheck = null;
    let initializedAt = 0;
    let automaticRetryBlockedUntil = 0;
    let automaticConditionSince = 0;
    let freeSlotsThresholdArmed = true;
    let freeSlotsCache = {
        checkedAt: 0,
        details: {
            freeSlots: null,
            source: 'unavailable',
            detectedBags: 0
        }
    };
    let lastHeroPosition = null;
    let lastMovementAt = 0;
    let lastForcedStop = null;
    let artisanshipOpenedAt = 0;
    let artisanshipLockActive = false;
    let pendingCraftingTargetId = null;
    let serverDailyUsage = null;
    let lastDomUsageScanAt = 0;
    let responseHookRestore = null;
    const responseInterceptors = new Map();
    let usageStats = loadUsageStats();

    if (W.FrostReaperUlepszarka?.destroy) {
        try { W.FrostReaperUlepszarka.destroy(); } catch (_) {}
    }
    // Stary samodzielny skrypt należy wyłączyć w Tampermonkey.

    function cloneDefaults() {
        return {
            ...DEFAULT_SETTINGS,
            allowedClasses: { ...DEFAULT_SETTINGS.allowedClasses },
            position: { ...DEFAULT_SETTINGS.position },
            targetByHero: {},
            targetsByHero: {},
            targetConfigsByHero: {}
        };
    }

    function loadSettings() {
        const defaults = cloneDefaults();

        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
            return {
                ...defaults,
                ...saved,
                useCommon: saved.useCommon === true,
                useUnique: saved.useUnique === true,
                allowBound: saved.allowBound === true,
                collapsed: saved.collapsed === true,
                autoByMaterials: saved.autoByMaterials === true,
                autoMaterialCount: Math.max(
                    1,
                    safeNumber(saved.autoMaterialCount, 10)
                ),
                autoByFreeSlots: saved.autoByFreeSlots === true,
                autoFreeSlots: Math.max(
                    0,
                    safeNumber(saved.autoFreeSlots, 2)
                ),
                allowedClasses: {
                    ...defaults.allowedClasses,
                    ...(saved.allowedClasses || {})
                },
                position: {
                    left: safeNumber(saved.position?.left, defaults.position.left),
                    top: safeNumber(saved.position?.top, defaults.position.top)
                },
                targetByHero:
                    saved.targetByHero && typeof saved.targetByHero === 'object'
                        ? saved.targetByHero
                        : {},
                targetsByHero:
                    saved.targetsByHero &&
                    typeof saved.targetsByHero === 'object'
                        ? saved.targetsByHero
                        : {},
                targetConfigsByHero:
                    saved.targetConfigsByHero &&
                    typeof saved.targetConfigsByHero === 'object'
                        ? saved.targetConfigsByHero
                        : {}
            };
        } catch (_) {
            return defaults;
        }
    }

    function saveSettings() {
        try {
            const serialized = JSON.stringify(settings);
            localStorage.setItem(STORAGE_KEY, serialized);

            if (localStorage.getItem(STORAGE_KEY) !== serialized) {
                throw new Error('Weryfikacja zapisu nie powiodła się.');
            }
            return true;
        } catch (error) {
            console.error('[FR Ulepszarka] Nie zapisano ustawień:', error);
            return false;
        }
    }

    function loadUsageStats() {
        try {
            const saved = JSON.parse(localStorage.getItem(STATS_KEY) || '{}');
            return saved && typeof saved === 'object' ? saved : {};
        } catch (_) {
            return {};
        }
    }

    function saveUsageStats() {
        try {
            localStorage.setItem(STATS_KEY, JSON.stringify(usageStats));
            return true;
        } catch (error) {
            console.error('[FR Ulepszarka] Nie zapisano statystyk:', error);
            return false;
        }
    }

    function nextDailyResetTimestamp() {
        const now = new Date();
        const reset = new Date(now);
        reset.setHours(5, 45, 0, 0);
        if (reset.getTime() <= now.getTime()) {
            reset.setDate(reset.getDate() + 1);
        }
        return reset.getTime();
    }

    function getHeroUsage() {
        // Limit jest dzienny, więc licznik jest wspólny dla postaci
        // korzystających z panelu w tej przeglądarce.
        const id = 'global';
        const existing =
            usageStats[id] && typeof usageStats[id] === 'object'
                ? usageStats[id]
                : {};
        const resetAt = safeNumber(existing.resetAt, 0);

        if (!resetAt || Date.now() >= resetAt) {
            usageStats[id] = {
                burnedToday: 0,
                resetAt: nextDailyResetTimestamp(),
                progressByTarget:
                    existing.progressByTarget &&
                    typeof existing.progressByTarget === 'object'
                        ? existing.progressByTarget
                        : {}
            };
            saveUsageStats();
        } else {
            usageStats[id] = {
                ...existing,
                burnedToday: Math.max(
                    0,
                    safeNumber(existing.burnedToday, 0)
                ),
                resetAt,
                progressByTarget:
                    existing.progressByTarget &&
                    typeof existing.progressByTarget === 'object'
                        ? existing.progressByTarget
                        : {}
            };
        }

        return usageStats[id];
    }

    function saveTargetProgress(targetId, progress) {
        const id = normalizeId(targetId);
        if (!id || !progress) return;

        const usage = getHeroUsage();
        const previous = usage.progressByTarget[id] || {};
        const hasPointProgress = safeNumber(progress.max, 0) > 0;
        usage.progressByTarget[id] = {
            current: hasPointProgress
                ? safeNumber(progress.current, 0)
                : safeNumber(previous.current, 0),
            max: hasPointProgress
                ? safeNumber(progress.max, 0)
                : safeNumber(previous.max, 0),
            upgradeLevel:
                progress.upgradeLevel ?? previous.upgradeLevel ?? null,
            completed: progress.completed === true,
            updatedAt: Date.now()
        };
        saveUsageStats();
        refreshStatistics();
    }

    function recordOperation(stage, details = {}) {
        const usage = getHeroUsage();
        usage.lastOperation = {
            stage,
            at: Date.now(),
            interface: detectInterface(),
            ...details
        };
        saveUsageStats();
    }

    function safeNumber(value, fallback = 0) {
        const number = Number(value);
        return Number.isFinite(number) ? number : fallback;
    }

    function detectInterface() {
        if (W.Engine?.items) return 'NI';
        if (W.g?.item && typeof W.g.item === 'object') return 'SI';
        return 'unknown';
    }

    function batchSizeForInterface() {
        return detectInterface() === 'SI'
            ? SI_BATCH_SIZE
            : NI_BATCH_SIZE;
    }

    function readHeroPosition() {
        const source =
            W.Engine?.hero?.d ||
            W.hero ||
            W.g?.hero ||
            {};
        const x = Number(source.x);
        const y = Number(source.y);

        if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

        const map =
            W.Engine?.map?.d?.id ??
            W.Engine?.map?.d?.name ??
            W.g?.map?.id ??
            W.g?.map?.name ??
            '';

        return `${map}:${x}:${y}`;
    }

    function sampleHeroMovement() {
        const position = readHeroPosition();
        if (!position) return;

        if (lastHeroPosition && position !== lastHeroPosition) {
            lastMovementAt = Date.now();
            if (!(running && artisanshipLockActive)) {
                artisanshipOpenedAt = 0;
                pendingCraftingTargetId = null;
                removeArtisanshipLock();
            }
        }

        lastHeroPosition = position;
    }

    function isHeroMoving() {
        sampleHeroMovement();
        return Date.now() - lastMovementAt < 250;
    }

    function releaseMovementKeys() {
        for (const key of ['a', 'w', 's', 'd', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'ArrowRight']) {
            const code = key.startsWith('Arrow')
                ? key
                : `Key${key.toUpperCase()}`;
            const event = new KeyboardEvent('keyup', {
                key,
                code,
                bubbles: true,
                cancelable: true
            });
            document.body?.dispatchEvent(event);
            W.dispatchEvent(new KeyboardEvent('keyup', {
                key,
                code,
                bubbles: true,
                cancelable: true
            }));
        }
    }

    function forceStopMovement() {
        const methods = [];
        const positionSource =
            W.Engine?.hero?.d ||
            W.hero ||
            W.g?.hero ||
            {};
        const x = Number(positionSource.x);
        const y = Number(positionSource.y);

        releaseMovementKeys();

        // SI trzyma kolejne kroki w tych kolejkach. Ich wyczyszczenie
        // zapobiega wznowieniu starej trasy po zamknięciu rzemiosła.
        for (const source of [W.hero, W.g?.hero]) {
            if (!source || typeof source !== 'object') continue;
            if (Array.isArray(source.ml)) source.ml.length = 0;
            if (Array.isArray(source.mts)) source.mts.length = 0;
        }

        const stopCandidates = [
            [W.Engine?.hero, 'stop'],
            [W.Engine?.hero, 'stopMovement'],
            [W.Engine?.hero, 'cancelMove'],
            [W.Engine?.hero, 'cancelPath'],
            [W.Engine?.hero, 'clearPath'],
            [W.hero, 'stop'],
            [W.hero, 'stopMovement'],
            [W.hero, 'cancelPath'],
            [W.hero, 'clearPath']
        ];

        for (const [owner, name] of stopCandidates) {
            if (typeof owner?.[name] !== 'function') continue;
            try {
                owner[name]();
                methods.push(name);
            } catch (_) {}
        }

        // cebgo/moveTo na aktualne pole anuluje trasę również w wersjach NI,
        // które nie wystawiają osobnej publicznej metody stop.
        if (Number.isFinite(x) && Number.isFinite(y)) {
            try {
                if (typeof W.hero?.cebgo === 'function') {
                    W.hero.cebgo(x, y);
                    methods.push('hero.cebgo(current)');
                } else if (typeof W.Engine?.hero?.moveTo === 'function') {
                    W.Engine.hero.moveTo(x, y);
                    methods.push('Engine.hero.moveTo(current)');
                }
            } catch (_) {}
        }

        // Blokada jest zakładana przed pierwszym żądaniem, aby następne
        // kliknięcie/ruch nie przerwały automatycznej serii.
        if (addArtisanshipLock()) methods.push('artisanship-lock');

        lastHeroPosition = readHeroPosition();
        lastMovementAt = 0;
        lastForcedStop = {
            at: Date.now(),
            interface: detectInterface(),
            position: lastHeroPosition,
            methods: [...methods]
        };
        return methods;
    }

    function automaticSafetyState() {
        const now = Date.now();

        if (!initializedAt || now - initializedAt < 2500) {
            return { safe: false, reason: 'game_starting' };
        }
        if (document.visibilityState !== 'visible') {
            return { safe: false, reason: 'page_hidden' };
        }
        if (now < automaticRetryBlockedUntil) {
            return { safe: false, reason: 'retry_blocked' };
        }
        if (!readHeroPosition()) {
            return { safe: false, reason: 'map_loading' };
        }

        return {
            safe: true,
            reason: null,
            moving: isHeroMoving()
        };
    }

    function readHeroId() {
        const value =
            W.Engine?.hero?.d?.id ??
            W.hero?.id ??
            W.g?.hero?.id;
        const id = String(value ?? '').trim();
        return /^\d+$/.test(id) && id !== '0' ? id : null;
    }

    function heroId() {
        return activeHeroId || readHeroId() || 'global';
    }

    function localDayKey() {
        // Dzienny limit gry resetuje się o 05:45, a nie o północy.
        const now = new Date(Date.now() - (5 * 60 + 45) * 60 * 1000);
        return [
            now.getFullYear(),
            String(now.getMonth() + 1).padStart(2, '0'),
            String(now.getDate()).padStart(2, '0')
        ].join('-');
    }

    function readAccountId() {
        const candidates = [
            W.Engine?.hero?.d?.account,
            W.hero?.account,
            W.g?.hero?.account
        ];

        for (const candidate of candidates) {
            const id = String(candidate ?? '').trim();
            if (/^\d+$/.test(id) && id !== '0') return id;
        }

        return null;
    }

    function dailyUsageOwnerKey() {
        const accountId = readAccountId();
        if (accountId) return `account-${accountId}`;

        // Awaryjnie, tylko zanim silnik udostępni ID konta.
        return `hero-${heroId()}`;
    }

    function dailyUsageCacheKey() {
        return [
            DAILY_USAGE_CACHE_PREFIX,
            location.hostname,
            dailyUsageOwnerKey(),
            localDayKey()
        ].join(':');
    }

    function legacyDailyUsageCacheKey() {
        return [
            DAILY_USAGE_CACHE_PREFIX,
            location.hostname,
            heroId(),
            localDayKey()
        ].join(':');
    }

    function loadCachedServerDailyUsage() {
        try {
            const currentKey = dailyUsageCacheKey();
            let cached = normalizeServerUsage(
                localStorage.getItem(currentKey)
            );

            // Migracja licznika z v3.10, gdzie był zapisany osobno dla postaci.
            if (cached === null) {
                cached = normalizeServerUsage(
                    localStorage.getItem(legacyDailyUsageCacheKey())
                );
                if (cached !== null) {
                    localStorage.setItem(currentKey, String(cached));
                }
            }

            serverDailyUsage = cached;
            return cached !== null;
        } catch (_) {
            serverDailyUsage = null;
            return false;
        }
    }

    function saveCachedServerDailyUsage(value) {
        const normalized = normalizeServerUsage(value);
        if (normalized === null) return false;

        try {
            localStorage.setItem(
                dailyUsageCacheKey(),
                String(normalized)
            );
            return true;
        } catch (_) {
            return false;
        }
    }

    function migrateLastConfirmedBatchUsage() {
        if ((serverDailyUsage ?? 0) > 0) return false;

        const usage = getHeroUsage();
        const operation = usage?.lastOperation;
        const cycleStartedAt =
            safeNumber(usage?.resetAt, 0) - 24 * 60 * 60 * 1000;
        const materialCount = Math.max(
            0,
            Math.floor(Number(operation?.materialCount) || 0)
        );

        if (
            operation?.stage !== 'batch_received' ||
            safeNumber(operation?.at, 0) < cycleStartedAt ||
            materialCount <= 0
        ) {
            return false;
        }

        serverDailyUsage = materialCount;
        saveCachedServerDailyUsage(serverDailyUsage);
        return true;
    }

    function activateHeroStorage(id) {
        if (!id) return false;
        activeHeroId = String(id);

        const globalTarget = normalizeId(settings.targetByHero.global);
        if (
            globalTarget &&
            !normalizeId(settings.targetByHero[activeHeroId])
        ) {
            settings.targetByHero[activeHeroId] = globalTarget;
            delete settings.targetByHero.global;
            saveSettings();
        }

        loadCachedServerDailyUsage();
        migrateLastConfirmedBatchUsage();
        return true;
    }

    function normalizeId(value) {
        const id = String(value ?? '').trim();
        return /^\d+$/.test(id) && id !== '0' ? id : null;
    }

    function getTargetId() {
        return getTargetEntries()[0]?.id || null;
    }

    function groupedAllowedClasses(source = {}) {
        const grouped = Object.fromEntries(
            Object.keys(ITEM_TYPES).map(itemClassId => [itemClassId, false])
        );

        for (const definition of Object.values(TARGET_GROUPS)) {
            const enabled = definition.classes.some(
                itemClassId => source[String(itemClassId)] === true
            );

            for (const itemClassId of definition.classes) {
                grouped[String(itemClassId)] = enabled;
            }
        }

        return grouped;
    }

    function materialGroupEnabled(allowedClasses, definition) {
        return definition.classes.every(
            itemClassId => allowedClasses[String(itemClassId)] === true
        );
    }

    function defaultTargetAllowedClasses(item) {
        const type = Number(itemClass(item));
        const selectedGroup = Object.values(TARGET_GROUPS).find(
            definition => definition.classes.includes(type)
        );

        return Object.fromEntries(
            Object.keys(ITEM_TYPES).map(itemClassId => [
                itemClassId,
                Boolean(
                    selectedGroup?.classes.includes(Number(itemClassId))
                )
            ])
        );
    }

    function getTargetConfigs() {
        const configs = settings.targetConfigsByHero[heroId()];
        return Array.isArray(configs) ? configs : [];
    }

    function getTargetEntries() {
        return getTargetConfigs()
            .map((config, index) => ({
                index,
                id: normalizeId(config?.id),
                allowedClasses:
                    config?.allowedClasses &&
                    typeof config.allowedClasses === 'object'
                        ? groupedAllowedClasses(config.allowedClasses)
                        : {}
            }))
            .filter(entry => entry.id);
    }

    function setTargetId(value, requestedIndex = null) {
        const id = normalizeId(value);
        const configs = [...getTargetConfigs()];
        const numericIndex =
            requestedIndex !== null &&
            requestedIndex !== 'new' &&
            Number.isInteger(Number(requestedIndex))
            ? Number(requestedIndex)
            : null;

        if (id) {
            const existingIndex = configs.findIndex(
                config => normalizeId(config?.id) === id
            );
            const targetIndex = existingIndex >= 0
                ? existingIndex
                : numericIndex;
            const existing = targetIndex !== null
                ? configs[targetIndex]
                : null;
            const config = {
                id,
                allowedClasses:
                    existing?.allowedClasses ||
                    defaultTargetAllowedClasses(getItemById(id))
            };

            if (targetIndex !== null && targetIndex >= 0) {
                configs[targetIndex] = config;
            } else {
                configs.push(config);
            }
            settings.targetByHero[heroId()] = id;
        } else if (numericIndex !== null && numericIndex >= 0) {
            configs.splice(numericIndex, 1);
        } else if (!id) {
            configs.splice(0);
            delete settings.targetByHero[heroId()];
        }

        settings.targetConfigsByHero[heroId()] = configs;
        saveSettings();
        refreshView();
    }

    function setTargetMaterialGroup(index, groupId, enabled) {
        const configs = [...getTargetConfigs()];
        const definition = TARGET_GROUPS[groupId];
        if (!configs[index] || !definition) return;

        const allowedClasses = groupedAllowedClasses(
            configs[index].allowedClasses || {}
        );
        for (const itemClassId of definition.classes) {
            allowedClasses[String(itemClassId)] = enabled === true;
        }

        configs[index] = {
            ...configs[index],
            allowedClasses
        };
        settings.targetConfigsByHero[heroId()] = configs;
        saveSettings();
        refreshMaterials();
        refreshStatistics();
    }

    function migrateLegacyTarget() {
        if (getTargetEntries().length) return;
        const migrated = [];
        const oldTargets = settings.targetsByHero[heroId()] || {};

        for (const [group, definition] of Object.entries(TARGET_GROUPS)) {
            const id = normalizeId(oldTargets[group]);
            if (!id || migrated.some(config => config.id === id)) continue;
            migrated.push({
                id,
                allowedClasses: Object.fromEntries(
                    Object.keys(ITEM_TYPES).map(itemClassId => [
                        itemClassId,
                        definition.classes.includes(Number(itemClassId))
                    ])
                )
            });
        }

        const legacyId = normalizeId(settings.targetByHero[heroId()]);
        if (legacyId && !migrated.some(config => config.id === legacyId)) {
            migrated.push({
                id: legacyId,
                allowedClasses: defaultTargetAllowedClasses(
                    getItemById(legacyId)
                )
            });
        }

        if (migrated.length) {
            settings.targetConfigsByHero[heroId()] = migrated;
            saveSettings();
        }
    }

    function getBagItems() {
        try {
            const items = W.Engine?.items?.fetchLocationItems?.('g');
            if (Array.isArray(items)) return items.filter(Boolean);
            if (items && typeof items === 'object') {
                return Object.values(items).filter(Boolean);
            }
        } catch (_) {}

        if (W.g?.item && typeof W.g.item === 'object') {
            return Object.entries(W.g.item)
                .map(([fallbackId, item]) => (
                    item && item.id == null
                        ? { ...item, id: fallbackId }
                        : item
                ))
                .filter(item => item && (!item.loc || item.loc === 'g'));
        }

        return [];
    }

    function getItemById(value) {
        const id = normalizeId(value);
        if (!id) return null;

        try {
            return (
                W.Engine?.items?.getItemById?.(id) ||
                W.Engine?.items?.getItemById?.(Number(id)) ||
                W.g?.item?.[id] ||
                W.g?.item?.[Number(id)] ||
                getBagItems().find(item => String(item?.id) === id) ||
                null
            );
        } catch (_) {
            return (
                W.g?.item?.[id] ||
                W.g?.item?.[Number(id)] ||
                getBagItems().find(item => String(item?.id) === id) ||
                null
            );
        }
    }

    function parseStatsString(value) {
        const result = {};

        for (const rawPart of String(value || '').split(';')) {
            const part = rawPart.trim();
            if (!part) continue;

            const separator = part.indexOf('=');
            if (separator < 0) {
                result[part] = true;
                continue;
            }

            const key = part.slice(0, separator).trim();
            if (!key) continue;
            result[key] = part.slice(separator + 1).trim();
        }

        return result;
    }

    function cachedStats(item) {
        const stringStats = parseStatsString(item?.stat);
        const objectStats =
            item?.stats && typeof item.stats === 'object'
                ? item.stats
                : {};
        const niStats =
            item?._cachedStats && typeof item._cachedStats === 'object'
                ? item._cachedStats
                : {};

        return { ...stringStats, ...objectStats, ...niStats };
    }

    function itemLevel(item) {
        const stats = cachedStats(item);
        return safeNumber(item?.lvl ?? item?.level ?? stats.lvl, 0);
    }

    function itemClass(item) {
        return safeNumber(item?.cl ?? cachedStats(item).cl, 0);
    }

    function itemRarity(item) {
        const stats = cachedStats(item);

        if (Object.prototype.hasOwnProperty.call(stats, 'legendary')) {
            return 'legendary';
        }
        if (Object.prototype.hasOwnProperty.call(stats, 'heroic')) {
            return 'heroic';
        }
        if (Object.prototype.hasOwnProperty.call(stats, 'unique')) {
            return 'unique';
        }

        const value = stats.rarity ?? item?.rarity ?? '';
        const rarity = String(value).toLowerCase();

        if (!rarity || rarity === '0' || rarity === 'pospolity') return 'common';
        if (rarity === '1' || rarity === 'unikatowy') return 'unique';
        if (rarity === '2' || rarity === 'heroiczny') return 'heroic';
        if (rarity === '3' || rarity === 'legendarny') return 'legendary';
        return rarity;
    }

    function itemUpgradeLevel(item) {
        const stats = cachedStats(item);
        const value =
            stats.enhancement_upgrade_lvl ??
            stats.enhancementUpgradeLevel ??
            item?.enhancement_upgrade_lvl ??
            item?.enhancementUpgradeLevel;

        return value === undefined || value === null
            ? null
            : safeNumber(value, null);
    }

    function itemEnhancementPoints(item) {
        const stats = cachedStats(item);
        return Math.max(
            0,
            safeNumber(
                item?.enhancementPoints ??
                item?.enhancement_points ??
                stats.enhancementPoints ??
                stats.enhancement_points,
                0
            )
        );
    }

    function isBound(item) {
        let boundByMethod = false;

        try {
            boundByMethod = Boolean(
                item?.checkSoulbound?.() ||
                item?.checkPermbound?.()
            );
        } catch (_) {}

        const stats = cachedStats(item);
        return Boolean(
            boundByMethod ||
            Object.prototype.hasOwnProperty.call(stats, 'soulbound') ||
            Object.prototype.hasOwnProperty.call(stats, 'permbound') ||
            Object.prototype.hasOwnProperty.call(item || {}, 'soulbound') ||
            Object.prototype.hasOwnProperty.call(item || {}, 'permbound')
        );
    }

    function isCursed(item) {
        const stats = cachedStats(item);
        return Boolean(stats.cursed ?? item?.cursed ?? false);
    }

    function searchableItemText(value) {
        if (value === undefined || value === null) return '';

        let text;
        if (value instanceof Element) {
            text = value.textContent || value.getAttribute?.('tip') || '';
        } else if (typeof value === 'object') {
            text =
                value.text ??
                value.content ??
                value.description ??
                value.html ??
                '';
        } else {
            text = String(value);
        }

        if (/<[^>]+>|&[a-z#0-9]+;/i.test(String(text))) {
            try {
                text = new DOMParser()
                    .parseFromString(String(text), 'text/html')
                    .body.textContent || text;
            } catch (_) {}
        }

        return String(text)
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLocaleLowerCase('pl-PL');
    }

    function isArtisanWorthless(item) {
        const stats = cachedStats(item);
        const sources = [stats, item || {}];

        const hasWorthlessFlag = sources.some(source => {
            if (!Object.prototype.hasOwnProperty.call(
                source,
                'artisan_worthless'
            )) return false;

            const value = source.artisan_worthless;
            return !(
                value === false ||
                value === 0 ||
                String(value).toLowerCase() === 'false'
            );
        });
        if (hasWorthlessFlag) return true;

        const textSources = [
            item?.tip,
            item?.tooltip,
            item?.description,
            item?.desc,
            item?._cachedTip,
            item?._cachedTooltip,
            item?.d?.tip,
            item?.d?.description,
            item?.stat
        ];

        if (typeof item?.getTipContent === 'function') {
            try {
                textSources.push(item.getTipContent());
            } catch (_) {}
        }

        const combinedText = textSources
            .map(searchableItemText)
            .filter(Boolean)
            .join(' ');

        return (
            combinedText.includes(
                'bezuzyteczny skladnik rzemieslniczy'
            ) ||
            (
                combinedText.includes('bezuzyteczny') &&
                combinedText.includes('skladnik') &&
                combinedText.includes('rzemieslniczy')
            )
        );
    }

    function isEventItem(item) {
        if (!item) return false;

        if (typeof item.getTipContent === 'function') {
            try {
                const text = String(item.getTipContent() || '')
                    .replace(/<[^>]+>/g, ' ');
                if (EVENT_ITEM_MARKERS.some(marker => text.includes(marker))) {
                    return true;
                }
            } catch (_) {}
        }

        const stats = cachedStats(item);
        return Boolean(stats.event || stats.event_item || stats.eventItem);
    }

    function isUsedInBuild(item) {
        try {
            return Boolean(
                W.Engine?.buildsManager &&
                Array.isArray(item?.builds) &&
                item.builds.length
            );
        } catch (_) {
            return false;
        }
    }

    function isValidTarget(item) {
        return Boolean(
            item &&
            ITEM_TYPES[itemClass(item)] &&
            itemLevel(item) >= 20 &&
            itemUpgradeLevel(item) !== 5
        );
    }

    function isAllowedMaterial(item, targetId, targetAllowedClasses = null) {
        if (!item || String(item.id) === String(targetId)) return false;

        const type = itemClass(item);
        const rarity = itemRarity(item);

        if (!ITEM_TYPES[type]) return false;
        if (getTargetEntries().some(entry => String(entry.id) === String(item.id))) return false;
        if (
            targetAllowedClasses &&
            targetAllowedClasses[String(type)] !== true
        ) return false;
        if (itemLevel(item) < 20) return false;
        if (rarity === 'common' && !settings.useCommon) return false;
        if (rarity === 'unique' && !settings.useUnique) return false;
        if (rarity !== 'common' && rarity !== 'unique') return false;
        if (itemUpgradeLevel(item) !== null) return false;
        if (isCursed(item)) return false;
        if (isArtisanWorthless(item)) return false;
        if (isEventItem(item)) return false;
        if (isUsedInBuild(item)) return false;
        if (!settings.allowBound && isBound(item)) return false;

        return true;
    }

    function getMaterials(targetId = getTargetId(), targetIndex = null) {
        if (!targetId) return [];
        if (getHeroUsage().progressByTarget[targetId]?.completed) return [];
        const entry = getTargetEntries().find(candidate => (
            candidate.id === String(targetId) &&
            (targetIndex === null || candidate.index === Number(targetIndex))
        ));
        const allowedClasses = entry?.allowedClasses || null;

        return getBagItems()
            .filter(item => isAllowedMaterial(
                item,
                targetId,
                allowedClasses
            ))
            .sort((left, right) => {
                const rarityOrder =
                    Number(itemRarity(left) === 'unique') -
                    Number(itemRarity(right) === 'unique');
                return rarityOrder || itemLevel(left) - itemLevel(right);
            });
    }

    function pruneMissingTargets() {
        if (!automaticSafetyState().safe || running || isBattleActive()) return;
        // Nie usuwaj konfiguracji, gdy dane ekwipunku nie sa dostepne.
        const inventory = [...getBagItems(), ...getEquippedItems()];
        if (!inventory.length) return;
        const ids = new Set(inventory.map(item => String(item.id)));
        const configs = getTargetConfigs();
        const missing = configs.filter(config => normalizeId(config?.id) &&
            !ids.has(String(config.id)) && !getItemById(config.id));
        if (!missing.length) return;
        const removed = new Set(missing.map(config => String(config.id)));
        const key = heroId();
        settings.targetConfigsByHero[key] = configs.filter(config => !removed.has(String(config?.id)));
        if (removed.has(String(settings.targetByHero[key]))) delete settings.targetByHero[key];
        const legacy = settings.targetsByHero[key];
        if (legacy && typeof legacy === 'object') {
            for (const group of Object.keys(legacy)) {
                if (removed.has(String(legacy[group]))) delete legacy[group];
            }
        }
        saveSettings();
        refreshView();
    }

    function getAvailableUpgradeTargets() {
        const ids = new Set([...getBagItems(), ...getEquippedItems()].map(item => String(item.id)));
        return getTargetEntries().filter(({id}) => ids.has(id) && isValidTarget(getItemById(id)));
    }

    function getAllConfiguredMaterials() {
        const seen = new Set();
        const result = [];

        for (const { index, id } of getAvailableUpgradeTargets()) {
            for (const item of getMaterials(id, index)) {
                const itemId = String(item.id);
                if (seen.has(itemId)) continue;
                seen.add(itemId);
                result.push(item);
            }
        }
        return result;
    }

    function getEquippedItems() {
        try {
            const items = W.Engine?.items?.fetchLocationItems?.('e');
            if (Array.isArray(items)) return items.filter(Boolean);
            if (items && typeof items === 'object') {
                return Object.values(items).filter(Boolean);
            }
        } catch (_) {}

        if (W.g?.item && typeof W.g.item === 'object') {
            return Object.values(W.g.item).filter(item => (
                item &&
                [20, 21, 22].includes(safeNumber(item?.st, -1))
            ));
        }

        return [];
    }

    function getFreeBagSlotsFromItems() {
        // Lekki odczyt: tylko zawartość ekwipunku oraz trzy założone torby.
        // Nie skanujemy całego silnika gry ani DOM-u co kilka sekund.
        const bagItems = getBagItems();
        const equippedItems = getEquippedItems();
        const bagRanges = [
            { bagState: 20, from: 0, to: 5 },
            { bagState: 21, from: 6, to: 11 },
            { bagState: 22, from: 12, to: 17 }
        ];
        let total = 0;
        let detected = 0;

        for (const range of bagRanges) {
            const bag = equippedItems.find(item => (
                safeNumber(item?.st, -1) === range.bagState
            ));
            const bagStats = cachedStats(bag);
            const capacity = [
                bagStats.capacity,
                bagStats.slots,
                bagStats.bag,
                bag?.capacity,
                bag?.slots,
                bag?.bag
            ]
                .map(value => safeNumber(value, 0))
                .find(value => value > 0 && value <= 100) || 0;
            if (!capacity) continue;

            detected++;
            let occupied = 0;
            for (const item of bagItems) {
                const y = safeNumber(item?.y, -1);
                const state = safeNumber(item?.st, -1);
                if (
                    (state === 24 || state <= 0) &&
                    y >= range.from &&
                    y <= range.to
                ) {
                    occupied++;
                }
            }
            total += Math.max(0, capacity - occupied);
        }

        return detected
            ? {
                freeSlots: total,
                source: 'equipped-bags',
                detectedBags: detected
            }
            : null;
    }

    function getFreeBagSlotsFromVisibleBags() {
        const roots = new Set();
        const rootSelectors = [
            '#bags',
            '.bags',
            '.bag-list',
            '.bag-buttons',
            '.bag-switcher',
            '[class*="bags"]',
            '[class*="bag-list"]',
            '[class*="bag-switch"]'
        ];

        for (const selector of rootSelectors) {
            try {
                document.querySelectorAll(selector).forEach(element => {
                    if (
                        element instanceof Element &&
                        !panel?.contains(element) &&
                        !element.closest('.inventory-grid')
                    ) {
                        roots.add(element);
                    }
                });
            } catch (_) {}
        }

        const counters = [];
        const seen = new Set();

        for (const root of roots) {
            const rootRect = root.getBoundingClientRect();
            if (rootRect.width <= 0 || rootRect.height <= 0) continue;

            const leaves = root.querySelectorAll(
                'span, b, strong, small, [class*="amount"], ' +
                '[class*="count"], [class*="free"], [class*="slot"]'
            );

            for (const element of leaves) {
                if (
                    !(element instanceof Element) ||
                    element.children.length ||
                    element.closest('.inventory-grid') ||
                    panel?.contains(element)
                ) {
                    continue;
                }

                const text = String(element.textContent || '').trim();
                if (!/^\d{1,2}$/.test(text)) continue;

                const rect = element.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) continue;

                const value = Number(text);
                const key = [
                    Math.round(rect.left),
                    Math.round(rect.top),
                    value
                ].join(':');
                if (seen.has(key)) continue;

                seen.add(key);
                counters.push({
                    value,
                    left: rect.left,
                    top: rect.top
                });
            }
        }

        if (counters.length < 2 || counters.length > 7) return null;

        counters.sort((left, right) => (
            left.left - right.left || left.top - right.top
        ));
        const values = counters.map(counter => counter.value);

        return {
            freeSlots: values.reduce((sum, value) => sum + value, 0),
            source: 'visible-bag-counters',
            detectedBags: values.length,
            counterValues: values
        };
    }

    function getFreeBagSlotsDetails() {
        const now = Date.now();
        if (now - freeSlotsCache.checkedAt < 500) {
            return freeSlotsCache.details;
        }

        const details = (
            getFreeBagSlotsFromVisibleBags() ||
            getFreeBagSlotsFromItems() ||
            {
                freeSlots: null,
                source: 'unavailable',
                detectedBags: 0
            }
        );
        freeSlotsCache = {
            checkedAt: now,
            details
        };
        return details;
    }

    function getFreeBagSlots() {
        return getFreeBagSlotsDetails().freeSlots;
    }

    function evaluateAutomaticRun() {
        pruneMissingTargets();
        const hasTargets = getAvailableUpgradeTargets().length > 0;
        const materialCount = hasTargets ? getAllConfiguredMaterials().length : 0;
        const freeSlotsDetails = getFreeBagSlotsDetails();
        const freeSlots = freeSlotsDetails.freeSlots;
        const safety = automaticSafetyState();
        const byMaterials =
            settings.autoByMaterials &&
            materialCount >= settings.autoMaterialCount;
        const bySlots =
            settings.autoByFreeSlots &&
            freeSlots !== null &&
            freeSlots <= settings.autoFreeSlots &&
            materialCount > 0;

        let reason = 'waiting';
        if (destroyed) reason = 'destroyed';
        else if (running) reason = 'running';
        else if (isBattleActive()) reason = 'battle';
        else if (!safety.safe) reason = safety.reason;
        else if (
            Date.now() - lastAutomaticRunAt < AUTOMATIC_COOLDOWN_MS
        ) reason = 'cooldown';
        else if (!settings.autoByMaterials && !settings.autoByFreeSlots) {
            reason = 'disabled';
        } else if (!hasTargets) reason = 'no_targets';
        else if (!materialCount) reason = 'no_materials';
        else if (settings.autoByFreeSlots && freeSlots === null) {
            reason = 'free_slots_unavailable';
        } else if (bySlots) reason = 'free_slots_threshold';
        else if (byMaterials) reason = 'materials_threshold';

        return {
            ready:
                !destroyed &&
                !running &&
                !isBattleActive() &&
                safety.safe &&
                hasTargets && materialCount > 0 &&
                Date.now() - lastAutomaticRunAt >= AUTOMATIC_COOLDOWN_MS &&
                (byMaterials || bySlots),
            reason,
            materialCount,
            freeSlots,
            freeSlotsSource: freeSlotsDetails.source,
            freeSlotsCounters:
                freeSlotsDetails.counterValues || null,
            autoFreeSlots: settings.autoFreeSlots,
            autoMaterialCount: settings.autoMaterialCount,
            byMaterials,
            bySlots,
            safety
        };
    }

    function shouldRunAutomatically() {
        lastAutomationCheck = evaluateAutomaticRun();
        return lastAutomationCheck.ready;
    }

    function automationTick() {
        lastAutomationCheck = evaluateAutomaticRun();

        if (
            lastAutomationCheck.freeSlots !== null &&
            lastAutomationCheck.freeSlots > settings.autoFreeSlots
        ) {
            freeSlotsThresholdArmed = true;
        }

        if (!lastAutomationCheck.ready) {
            automaticConditionSince = 0;
            return;
        }

        // Próg wolnych pól uruchamia jedną próbę. Kolejna jest możliwa
        // dopiero po faktycznym zwolnieniu miejsca ponad ustawiony próg.
        if (
            lastAutomationCheck.bySlots &&
            !lastAutomationCheck.byMaterials &&
            !freeSlotsThresholdArmed
        ) {
            automaticConditionSince = 0;
            return;
        }

        automaticConditionSince = 0;
        if (lastAutomationCheck.bySlots) {
            freeSlotsThresholdArmed = false;
        }
        lastAutomaticRunAt = Date.now();
        void runUpgrade(true).finally(() => {
            // runUpgrade może zakończyć się przed wejściem do swojego bloku
            // finally, jeśli w tej samej chwili zniknął cel lub materiał.
            if (!running) removeArtisanshipLock();
        });
    }

    function automationReasonText(state) {
        return {
            destroyed: 'dodatek wyłączony',
            running: 'ulepszanie trwa',
            battle: 'oczekiwanie na koniec walki',
            game_starting: 'oczekiwanie na pełne uruchomienie gry',
            page_hidden: 'karta gry jest w tle',
            retry_blocked: 'wstrzymano kolejną próbę po błędzie',
            hero_moving: 'oczekiwanie, aż postać się zatrzyma',
            map_loading: 'oczekiwanie na załadowanie mapy',
            cooldown: 'krótka przerwa po ostatniej próbie',
            disabled: 'automat wyłączony',
            no_targets: 'brak ustawionego przedmiotu',
            no_materials: 'brak pasujących materiałów',
            free_slots_unavailable: 'nie udało się odczytać wolnych miejsc',
            free_slots_threshold: 'osiągnięto próg wolnych miejsc',
            materials_threshold: 'osiągnięto próg materiałów',
            waiting: 'próg nie został jeszcze osiągnięty'
        }[state?.reason] || 'oczekiwanie';
    }

    function getItemIdFromElement(element) {
        if (!(element instanceof Element)) return null;

        const itemElement = element.closest(
            '.item[class*="item-id-"], [data-item-id], [id^="item"]'
        );
        if (!itemElement) return null;

        const classMatch = String(itemElement.className || '')
            .match(/(?:^|\s)item-id-(\d+)(?:\s|$)/);
        const idMatch = String(itemElement.id || '').match(/^item(\d+)$/);

        return normalizeId(
            itemElement.dataset?.itemId ??
            classMatch?.[1] ??
            idMatch?.[1]
        );
    }

    function extractError(response) {
        const enhancement = response?.enhancement || {};
        const candidates = [
            enhancement.error,
            enhancement.err,
            enhancement.alert,
            response?.error,
            response?.err,
            response?.alert,
            response?.warning
        ];

        return candidates.find(value => (
            typeof value === 'string' && value.trim()
        )) || null;
    }

    function installResponseHook() {
        if (responseHookRestore) return true;

        const communication = W.Engine?.communication;
        const owner = typeof communication?.parseJSON === 'function'
            ? communication
            : W;
        const method = owner === communication ? 'parseJSON' : 'parseInput';
        const original = owner?.[method];

        if (typeof original !== 'function') return false;

        function wrappedResponse(response) {
            try {
                interceptResponseBeforeGame(response);
            } catch (error) {
                // Błąd dodatku nigdy nie może zatrzymać głównego parsera gry.
                console.error(
                    '[FR Ulepszarka] Błąd przechwytywania odpowiedzi:',
                    error
                );
            }

            const result = original.apply(this, arguments);
            setTimeout(() => {
                try {
                    syncServerDailyUsage();
                    refreshStatistics();
                } catch (error) {
                    console.warn(
                        '[FR Ulepszarka] Nie odświeżono statystyk:',
                        error
                    );
                }
            }, 0);
            return result;
        }

        wrappedResponse.__garbatyUlepszaraResponseHook = true;
        owner[method] = wrappedResponse;
        responseHookRestore = () => {
            if (owner[method] === wrappedResponse) {
                owner[method] = original;
            }
            responseHookRestore = null;
        };
        return true;
    }

    function interceptResponseBeforeGame(response) {
        if (!response || typeof response !== 'object') return;

        syncServerDailyUsage(response);

        if (response.f || response.town?.file) {
            artisanshipOpenedAt = 0;
            pendingCraftingTargetId = null;
            removeArtisanshipLock();
        }

        suppressTemporaryCraftingMove(response);

        for (const [key, waiters] of responseInterceptors) {
            if (!Object.prototype.hasOwnProperty.call(response, key)) {
                continue;
            }

            responseInterceptors.delete(key);
            const payload = response[key];

            for (const waiter of waiters) {
                clearTimeout(waiter.timer);
                waiter.resolve({ ...response, [key]: payload });
            }

            // Tak samo robi Priw8: odpowiedź trafia do Ulepszary, lecz nie do
            // zwykłego handlera gry, więc okno rzemiosła nie jest budowane.
            delete response[key];
        }
    }

    function suppressTemporaryCraftingMove(response) {
        const itemChanges = response.item;
        if (!itemChanges || typeof itemChanges !== 'object') return;

        if (pendingCraftingTargetId) {
            const temporaryKey = `-${pendingCraftingTargetId}`;
            const temporaryChange = itemChanges[temporaryKey];

            // Podczas ulepszania serwer chwilowo przenosi cel do lokacji "u"
            // (crafting). Zwykły handler gry podmienia wtedy ikonę/slot w torbie.
            if (temporaryChange?.loc === 'u') {
                delete itemChanges[temporaryKey];
                pendingCraftingTargetId = null;
            }
        }

    }

    function normalizeServerUsage(value) {
        const count = Number(value);
        return Number.isFinite(count) && count >= 0
            ? Math.floor(count)
            : null;
    }

    function findServerUsageInResponse(
        value,
        depth = 0,
        seen = new WeakSet(),
        path = ''
    ) {
        if (
            !value ||
            typeof value !== 'object' ||
            depth > 8 ||
            seen.has(value)
        ) {
            return null;
        }

        seen.add(value);

        for (const [key, child] of Object.entries(value)) {
            const normalizedKey = key.toLowerCase().replace(/[^a-z]/g, '');
            const childPath = path
                ? `${path}.${normalizedKey}`
                : normalizedKey;

            if (
                (
                    /enhance.*usag|usag.*enhance/.test(normalizedKey) ||
                    /usages?preview|previewusages?/.test(normalizedKey) ||
                    /daily.*usag|usag.*daily/.test(normalizedKey)
                ) &&
                child &&
                typeof child === 'object'
            ) {
                const direct = normalizeServerUsage(
                    child.count ?? child.used ?? child.current
                );
                if (direct !== null) return direct;
            }

            if (
                /enhance.*count|salvag.*count|daily.*count/.test(normalizedKey)
            ) {
                const direct = normalizeServerUsage(child);
                if (direct !== null) return direct;
            }

            // Najczęstsza odpowiedź gry:
            // enhancement.usages_preview.count
            if (
                normalizedKey === 'count' &&
                /enhancement|enhance|usages?|salvag|artisanship/.test(
                    childPath
                )
            ) {
                const direct = normalizeServerUsage(child);
                if (direct !== null) return direct;
            }

            // Część wersji interfejsu zwraca wyłącznie { count, limit }.
            if (
                child &&
                typeof child === 'object' &&
                normalizeServerUsage(child.limit) === DAILY_ITEM_LIMIT
            ) {
                const direct = normalizeServerUsage(
                    child.count ?? child.used ?? child.current
                );
                if (direct !== null) return direct;
            }
        }

        for (const [key, child] of Object.entries(value)) {
            const normalizedKey = key.toLowerCase().replace(/[^a-z]/g, '');
            const found = findServerUsageInResponse(
                child,
                depth + 1,
                seen,
                path ? `${path}.${normalizedKey}` : normalizedKey
            );
            if (found !== null) return found;
        }

        return null;
    }

    function syncServerDailyUsage(response = null) {
        // Akceptujemy wyłącznie licznik zawarty w prawdziwej odpowiedzi
        // serwera. Domyślne Engine.*.count = 0 bywa puste i wcześniej
        // nadpisywało poprawnie zapamiętane 25/2000.
        const found = response
            ? findServerUsageInResponse(response)
            : null;

        if (found !== null) {
            serverDailyUsage = found;
            saveCachedServerDailyUsage(found);
            return true;
        }

        return serverDailyUsage !== null;
    }

    function syncServerDailyUsageFromEngine() {
        // NI przechowuje ostatni licznik zwrócony przez serwer w jednym
        // z poniższych obiektów. Sam odczyt nie wysyła żadnego zapytania,
        // nie otwiera rzemiosła i nie zakłada blokady ruchu.
        const candidates = [
            W.Engine?.enhanceUsages?.count,
            W.Engine?.crafting?.enhanceUsages?.count,
            W.Engine?.crafting?.d?.enhanceUsages?.count,
            W.Engine?.artisanship?.enhanceUsages?.count,
            W.Engine?.artisanship?.d?.enhanceUsages?.count
        ]
            .map(normalizeServerUsage)
            .filter(value => value !== null && value > 0);

        if (!candidates.length) return false;

        const found = Math.max(...candidates);
        if (found === serverDailyUsage) return true;

        serverDailyUsage = found;
        saveCachedServerDailyUsage(found);
        return true;
    }

    function syncServerDailyUsageFromDom(force = false) {
        if (!document.body) return false;
        if (!force && Date.now() - lastDomUsageScanAt < 500) {
            return false;
        }
        lastDomUsageScanAt = Date.now();

        const roots = [
            document.querySelector('#artisanship'),
            document.querySelector('[data-window-name="artisanship"]'),
            document.querySelector('[class*="artisanship"]'),
            document.querySelector('[class*="enhancement"]'),
            document.body
        ].filter(Boolean);

        for (const root of roots) {
            const text = String(
                root.innerText ||
                root.textContent ||
                ''
            );
            const match = text.match(
                /Dzienny\s+limit\s*:?\s*(\d+)\s*\/\s*(\d+)/i
            );
            if (!match) continue;

            const used = normalizeServerUsage(match[1]);
            const limit = normalizeServerUsage(match[2]);
            if (used === null || limit !== DAILY_ITEM_LIMIT) continue;

            serverDailyUsage = used;
            saveCachedServerDailyUsage(used);
            return true;
        }

        return false;
    }

    function installDailyUsageDomObserver() {
        if (dailyUsageDomObserver || !document.body) return;

        dailyUsageDomObserver = new MutationObserver(mutations => {
            const containsDailyLimit = mutations.some(mutation => {
                const changedText = [
                    mutation.target?.textContent,
                    ...Array.from(mutation.addedNodes || [], node => (
                        node?.textContent || ''
                    ))
                ].join(' ');

                return /Dzienny\s+limit/i.test(changedText);
            });

            if (!containsDailyLimit) return;

            setTimeout(() => {
                if (
                    !destroyed &&
                    syncServerDailyUsageFromDom(true)
                ) {
                    refreshStatistics();
                }
            }, 0);
        });

        dailyUsageDomObserver.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true
        });
    }

    function confirmServerBatchUsage(materialCount, response) {
        // Jeśli serwer podał pełny licznik, używamy go bez żadnych obliczeń.
        const explicitUsage = response
            ? findServerUsageInResponse(response)
            : null;

        if (explicitUsage !== null && explicitUsage > 0) {
            serverDailyUsage = explicitUsage;
            saveCachedServerDailyUsage(explicitUsage);
            return explicitUsage;
        }

        // W przeciwnym razie poprawna odpowiedź "enhancement" nadal
        // potwierdza, że ta konkretna partia została przyjęta przez serwer.
        const confirmedCount = Math.max(
            0,
            Math.floor(Number(materialCount) || 0)
        );
        serverDailyUsage = Math.min(
            DAILY_ITEM_LIMIT,
            Math.max(0, serverDailyUsage ?? 0) + confirmedCount
        );
        saveCachedServerDailyUsage(serverDailyUsage);
        return serverDailyUsage;
    }

    async function fetchDailyUsageByPreview() {
        if (
            destroyed ||
            running ||
            isBattleActive() ||
            typeof W._g !== 'function'
        ) {
            return false;
        }

        const targetEntry = getTargetEntries().find(entry => (
            isValidTarget(getItemById(entry.id))
        ));
        if (!targetEntry) return false;

        const material = getMaterials(
            targetEntry.id,
            targetEntry.index
        )[0];

        const command = material
            ? `enhancement&action=progress_preview&item=${encodeURIComponent(targetEntry.id)}` +
              `&ingredients=${encodeURIComponent(material.id)}`
            : `enhancement&action=status&item=${encodeURIComponent(targetEntry.id)}`;

        const response = await gameRequest(
            command,
            'enhancement',
            REQUEST_TIMEOUT_MS
        );

        return syncServerDailyUsage(response);
    }

    function refreshDailyUsageFromGame(force = false) {
        // Bezpieczeństwo: odczyt licznika jest wyłącznie pasywny.
        // Nie otwieramy osobnej sesji rzemiosła i nie wysyłamy podglądu,
        // ponieważ na części wersji NI blokowało to ruch lub zatrzymywało grę.
        syncServerDailyUsageFromEngine();
        syncServerDailyUsage();
        refreshStatistics();
        return Promise.resolve(serverDailyUsage !== null);

        /*
        if (destroyed || running || typeof W._g !== 'function') {
            return Promise.resolve(false);
        }

        if (dailyUsageRequest) return dailyUsageRequest;
        if (!force && Date.now() - lastDailyUsageRequestAt < 60_000) {
            return Promise.resolve(serverDailyUsage !== null);
        }

        lastDailyUsageRequestAt = Date.now();
        dailyUsageRequest = gameRequest(
            'artisanship&action=open',
            'artisanship',
            REQUEST_TIMEOUT_MS
        )
            .then(async response => {
                // Pełna odpowiedź została już odczytana w hooku przed tym,
                // jak ukryliśmy część budującą okno rzemiosła.
                const usageFoundInArtisanship =
                    syncServerDailyUsage(response);

                // Na części wersji interfejsu samo otwarcie rzemiosła nie
                // zawiera licznika. Podgląd jednej partii zwraca z serwera
                // enhancement.usages_preview.count i niczego nie zużywa.
                if (!usageFoundInArtisanship) {
                    await fetchDailyUsageByPreview();
                }

                refreshStatistics();
                return serverDailyUsage !== null;
            })
            .catch(error => {
                console.warn(
                    '[FR Ulepszarka] Nie pobrano dziennego limitu:',
                    error?.message || error
                );
                return false;
            })
            .finally(() => {
                dailyUsageRequest = null;
            });

        return dailyUsageRequest;
        */
    }

    function waitForGameResponse(key, timeout = REQUEST_TIMEOUT_MS) {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                const waiters = responseInterceptors.get(key) || [];
                const remaining = waiters.filter(waiter => waiter.resolve !== resolve);

                if (remaining.length) {
                    responseInterceptors.set(key, remaining);
                } else {
                    responseInterceptors.delete(key);
                }

                reject(new Error('Gra nie odpowiedziała na zapytanie.'));
            }, timeout);

            const waiters = responseInterceptors.get(key) || [];
            waiters.push({ resolve, reject, timer });
            responseInterceptors.set(key, waiters);
        });
    }

    function addArtisanshipLock() {
        if (artisanshipLockActive) return true;

        try {
            if (typeof W.Engine?.lock?.add === 'function') {
                W.Engine.lock.add(ARTISANSHIP_LOCK);
            } else if (typeof W.g?.lock?.add === 'function') {
                W.g.lock.add(ARTISANSHIP_LOCK);
            } else {
                return false;
            }

            artisanshipLockActive = true;
            return true;
        } catch (error) {
            console.warn('[FR Ulepszarka] Nie założono blokady:', error);
            return false;
        }
    }

    function removeArtisanshipLock() {
        if (!artisanshipLockActive) return;

        try {
            if (typeof W.Engine?.lock?.remove === 'function') {
                W.Engine.lock.remove(ARTISANSHIP_LOCK);
            } else if (typeof W.g?.lock?.remove === 'function') {
                W.g.lock.remove(ARTISANSHIP_LOCK);
            }
        } catch (_) {}

        artisanshipLockActive = false;
    }

    function gameRequest(command, responseKey, timeout = REQUEST_TIMEOUT_MS) {
        if (typeof W._g !== 'function') {
            return Promise.reject(
                new Error('Gra nie udostępnia funkcji wysyłania zapytań.')
            );
        }

        if (!installResponseHook()) {
            return Promise.reject(
                new Error('Nie udało się podpiąć odbioru odpowiedzi gry.')
            );
        }

        const responsePromise = waitForGameResponse(responseKey, timeout);

        try {
            // Bez callbacka: wynik odbieramy wcześniej, w parseJSON/parseInput.
            W._g(command);
        } catch (error) {
            const waiters = responseInterceptors.get(responseKey) || [];
            for (const waiter of waiters) clearTimeout(waiter.timer);
            responseInterceptors.delete(responseKey);
            return Promise.reject(error);
        }

        return responsePromise;
    }

    async function openArtisanship() {
        addArtisanshipLock();
        const response = await gameRequest(
            'artisanship&action=open',
            'artisanship'
        );
        const error = extractError(response);
        if (error) throw new Error(error);
        return response;
    }

    async function prepareArtisanshipInBackground() {
        // Blokada jest zakładana przed zapytaniem i natychmiast przejmuje
        // sesję rzemiosła. Nie czekamy, aż animacja/ruch postaci ustanie.
        setStatus('Przygotowywanie ulepszania w tle…', 'working');
        await openArtisanship();
        artisanshipOpenedAt = Date.now();
        await sleep(20);
        return true;
    }

    async function commitBatch(targetId, materialIds) {
        const ingredients = materialIds.join(',');
        pendingCraftingTargetId = String(targetId).replace(/^-/, '');
        recordOperation('batch_sent', {
            targetId: String(targetId),
            materialCount: materialIds.length
        });

        let response;
        try {
            response = await gameRequest(
                `enhancement&action=progress&item=${targetId}` +
                `&ingredients=${ingredients}` +
                '&answer1001012=1&answer1001015=1',
                'enhancement'
            );
            recordOperation('batch_received', {
                targetId: String(targetId),
                materialCount: materialIds.length
            });
        } catch (error) {
            recordOperation('batch_error', {
                targetId: String(targetId),
                materialCount: materialIds.length,
                error: String(error?.message || error)
            });
            throw error;
        }
        const error = extractError(response);
        if (error) {
            console.warn('[FR Ulepszarka] Odpowiedź ulepszania:', response);
            throw new Error(error);
        }
        if (response?.message?.[1801001]) {
            throw new Error('Osiągnięto dzienny limit ulepszania.');
        }
        confirmServerBatchUsage(materialIds.length, response);
        refreshStatistics();
        return response;
    }

    function enhancementResult(response) {
        const enhancement = response?.enhancement || response || {};
        const progress =
            enhancement.progressing ||
            enhancement.progress ||
            {};
        const current = safeNumber(progress.current, 0);
        const max = safeNumber(progress.max, 0);

        return {
            current,
            max,
            upgradeLevel:
                progress.upgradeLevel ??
                progress.upgrade_level ??
                null,
            completed: Boolean(enhancement.upgradable) ||
                (max > 0 && current >= max)
        };
    }

    function chunks(values, size) {
        const result = [];

        for (let index = 0; index < values.length; index += size) {
            result.push(values.slice(index, index + size));
        }

        return result;
    }

    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function isBattleActive() {
        try {
            return Boolean(
                W.Engine?.battle?.d?.id ||
                W.g?.battle ||
                document.querySelector('#fight:not([style*="display: none"])')
            );
        } catch (_) {
            return false;
        }
    }

    async function upgradeConfiguredTarget(targetIndex, targetId) {
        const target = getItemById(targetId);
        if (!target || !getAvailableUpgradeTargets().some(entry => entry.id === String(targetId))) return 0;

        const targetEntry = getTargetEntries().find(entry => (
            entry.id === String(targetId) &&
            entry.index === Number(targetIndex)
        ));
        const allowedClasses = targetEntry?.allowedClasses || null;
        const materials = getMaterials(targetId, targetIndex);
        if (!materials.length) return 0;

        if (!artisanshipOpenedAt) {
            await prepareArtisanshipInBackground();
        }

        let used = 0;
        const batches = [
            ...chunks(materials.filter(item => itemRarity(item) === 'common').map(item => String(item.id)), batchSizeForInterface()),
            ...chunks(materials.filter(item => itemRarity(item) === 'unique').map(item => String(item.id)), batchSizeForInterface())
        ];

        for (let index = 0; index < batches.length; index++) {
            if (!getAvailableUpgradeTargets().some(entry => entry.id === String(targetId))) break;
            if (
                !artisanshipOpenedAt ||
                lastMovementAt >= artisanshipOpenedAt
            ) {
                await prepareArtisanshipInBackground();
            }

            // Kontrola jest wykonywana ponownie tuż przed wysłaniem.
            // Dzięki temu przedmiot z zabronionym dopiskiem nie trafi
            // do żądania nawet po zmianie danych/tooltipu w trakcie pracy.
            const batch = batches[index].filter(id => {
                const item = getItemById(id);
                return isAllowedMaterial(
                    item,
                    targetId,
                    allowedClasses
                );
            });
            if (!batch.length) continue;

            setStatus(
                `${target.name || `Cel ${targetIndex + 1}`}: partia ` +
                `${index + 1}/${batches.length} (${batch.length} szt.)…`,
                'working'
            );

            if (!getAvailableUpgradeTargets().some(entry => entry.id === String(targetId))) break;
            const response = await commitBatch(targetId, batch);
            const progress = enhancementResult(response);
            saveTargetProgress(targetId, progress);
            used += batch.length;

            if (progress.completed) break;
            if (index + 1 < batches.length) {
                await sleep(BETWEEN_BATCHES_MS);
            }
        }
        return used;
    }

    async function runUpgrade(automatic = false) {
        if (running || destroyed) return false;

        if (automatic) {
            const safety = automaticSafetyState();
            if (!safety.safe) return false;
        }

        pruneMissingTargets();
        const targets = getAvailableUpgradeTargets();
        if (!targets.length) {
            if (!automatic) {
                setStatus(
                    'Wybierz przynajmniej jeden przedmiot do ulepszania.',
                    'error'
                );
            }
            return false;
        }

        if (isBattleActive()) {
            if (!automatic) {
                setStatus('Nie można ulepszać podczas walki.', 'error');
            }
            return false;
        }

        const available = targets.reduce(
            (sum, entry) => sum +
                getMaterials(entry.id, entry.index).length,
            0
        );
        if (!available) {
            if (!automatic) {
                setStatus(
                    'Brak pasujących materiałów dla ustawionych celów.',
                    'error'
                );
            }
            return false;
        }

        if (automatic) {
            setStatus('Automat: zatrzymywanie postaci i start ulepszania…', 'working');
            forceStopMovement();
        }
        running = true;
        refreshButtons();

        try {
            let totalUsed = 0;
            for (const { index, id } of targets) {
                totalUsed += await upgradeConfiguredTarget(index, id);
            }

            refreshView();
            if (totalUsed > 0) {
                setStatus(
                    `${automatic ? 'Automat: g' : 'G'}otowe. ` +
                    `Zużyto ${totalUsed} materiałów.`,
                    'success'
                );
                return true;
            }
            return false;
        } catch (error) {
            console.error('[FR Ulepszarka]', error);
            if (automatic) {
                automaticRetryBlockedUntil = Date.now() + 60_000;
            }
            setStatus(
                `Przerwano: ${error?.message || 'nieznany błąd gry'}`,
                'error'
            );
            return false;
        } finally {
            running = false;
            artisanshipOpenedAt = 0;
            pendingCraftingTargetId = null;
            removeArtisanshipLock();
            refreshButtons();
            setTimeout(() => {
                if (!destroyed) refreshDailyUsageFromGame(true);
            }, 250);
        }
    }

    function escapeHtml(value) {
        const div = document.createElement('div');
        div.textContent = String(value ?? '');
        return div.innerHTML;
    }

    function rarityColor(item) {
        return {
            common: '#d3d3d3',
            unique: '#e8d44d',
            heroic: '#5aa9ff',
            legendary: '#ff8838'
        }[itemRarity(item)] || '#d3d3d3';
    }

    function setStatus(text, type = 'info') {
        if (!statusNode) return;
        statusNode.textContent = text;
        statusNode.dataset.type = type;
    }

    function refreshTarget() {
        if (!targetNode) return;

        const usage = getHeroUsage();
        const entries = getTargetEntries();
        targetNode.innerHTML = entries
            .map(({ index, id, allowedClasses }) => {
                const target = getItemById(id);
                const progress = id
                    ? usage.progressByTarget[id]
                    : null;
                const progressText = progress?.max > 0
                    ? `${progress.current}/${progress.max}`
                    : 'brak postępu';

                return `
                    <div class="gu-target-wrapper">
                        <div class="gu-target-card">
                            <button
                                type="button"
                                class="gu-target-icon"
                                data-select-target="${index}"
                                data-icon-target="${id}"
                                title="Zmień ulepszany przedmiot"
                            >◆</button>
                            <div class="gu-target-card-text">
                                <strong style="color:${rarityColor(target)}">
                                    ${escapeHtml(
                                        target?.name || `Przedmiot ${id}`
                                    )}
                                </strong>
                                <small>
                                    lvl ${itemLevel(target)} • ${progressText}
                                </small>
                            </div>
                            <button type="button" class="gu-target-remove"
                                data-clear-target="${index}">×</button>
                        </div>
                        <details class="gu-target-types">
                            <summary>Jakimi grupami ulepszać ten przedmiot</summary>
                            <div>
                                ${Object.entries(TARGET_GROUPS)
                                    .map(([groupId, definition]) => `
                                        <label class="gu-material-group">
                                            <input type="checkbox"
                                                data-target-index="${index}"
                                                data-target-group="${groupId}"
                                                ${materialGroupEnabled(
                                                    allowedClasses,
                                                    definition
                                                ) ? 'checked' : ''}>
                                            <span>
                                                <b>${escapeHtml(definition.label)}</b>
                                                <small>${definition.classes
                                                    .map(itemClassId => ITEM_TYPES[itemClassId])
                                                    .join(', ')}</small>
                                            </span>
                                        </label>
                                    `).join('')}
                            </div>
                        </details>
                    </div>
                `;
            })
            .join('') + `
                <button type="button" class="gu-button secondary"
                    data-add-target>DODAJ KOLEJNY PRZEDMIOT</button>
                <small class="gu-target-priority">
                    Przy powtarzających się typach pierwszeństwo ma cel wyżej.
                </small>
            `;

        if (compactTargetNode) {
            compactTargetIndex = entries.length
                ? Math.min(compactTargetIndex, entries.length - 1)
                : 0;

            if (entries.length) {
                const { id, index } = entries[compactTargetIndex];
                const target = getItemById(id);
                const progress = usage.progressByTarget[id] || {};
                const current = safeNumber(progress.current, 0);
                const max = safeNumber(progress.max, 0);
                const level =
                    progress.upgradeLevel ??
                    itemUpgradeLevel(target) ??
                    0;
                const width = max > 0
                    ? Math.min(100, (current / max) * 100)
                    : 0;
                const navigation = entries.length > 1
                    ? `
                        <div class="gu-target-navigation">
                            <button type="button" data-compact-prev
                                title="Poprzedni przedmiot">‹</button>
                            <span>${compactTargetIndex + 1} / ${entries.length}</span>
                            <button type="button" data-compact-next
                                title="Następny przedmiot">›</button>
                        </div>
                    `
                    : '';

                compactTargetNode.innerHTML = `
                    <div class="gu-focus-target">
                        <button type="button" class="gu-focus-icon"
                            data-open-target-settings="${index}"
                            data-icon-target="${id}"
                            title="Otwórz ustawienia przedmiotu">◆</button>
                        <strong style="color:${rarityColor(target)}">
                            ${escapeHtml(target?.name || `Przedmiot ${id}`)}
                        </strong>
                        <small>
                            Poziom ulepszenia: +${escapeHtml(level)}
                        </small>
                        <div class="gu-focus-progress-text">
                            Progres:
                            <b>${max > 0 ? `${current} / ${max}` : 'brak danych'}</b>
                        </div>
                        <span class="gu-compact-progress">
                            <i style="width:${width}%"></i>
                        </span>
                        ${navigation}
                    </div>
                `;
            } else {
                compactTargetNode.innerHTML = `
                    <button type="button" class="gu-empty-targets"
                        data-open-settings>
                        Brak ulepszanych przedmiotów<br>
                        <small>Kliknij, aby przejść do ustawień</small>
                    </button>
                `;
            }

            compactTargetNode
                .querySelectorAll(
                    '[data-open-settings], [data-open-target-settings]'
                )
                .forEach(button => {
                    button.addEventListener(
                        'click',
                        () => setSettingsView(true)
                    );
                });

            compactTargetNode.querySelector('[data-compact-prev]')
                ?.addEventListener('click', () => {
                    compactTargetIndex =
                        (compactTargetIndex - 1 + entries.length) %
                        entries.length;
                    refreshTarget();
                });
            compactTargetNode.querySelector('[data-compact-next]')
                ?.addEventListener('click', () => {
                    compactTargetIndex =
                        (compactTargetIndex + 1) % entries.length;
                    refreshTarget();
                });
        }

        targetNode.querySelectorAll('[data-select-target]').forEach(button => {
            button.addEventListener('click', () => {
                selectingTarget = true;
                selectingTargetGroup = button.dataset.selectTarget;
                setStatus(
                    'Kliknij nowy ulepszany przedmiot w torbie.',
                    'working'
                );
            });
        });
        targetNode.querySelector('[data-add-target]')?.addEventListener(
            'click',
            () => {
                selectingTarget = true;
                selectingTargetGroup = 'new';
                setStatus(
                    'Kliknij przedmiot, który chcesz dodać do ulepszania.',
                    'working'
                );
            }
        );
        targetNode.querySelectorAll('[data-clear-target]').forEach(button => {
            button.addEventListener('click', () => {
                setTargetId(null, button.dataset.clearTarget);
            });
        });
        targetNode.querySelectorAll('[data-target-group]').forEach(input => {
            input.addEventListener('change', () => {
                setTargetMaterialGroup(
                    Number(input.dataset.targetIndex),
                    input.dataset.targetGroup,
                    input.checked
                );
            });
        });
        paintTargetIcons();
    }

    function itemIconValue(item) {
        const values = [
            item?.icon,
            item?.image,
            item?.img,
            item?.src,
            item?.d?.icon,
            item?.d?.image,
            item?._cachedIcon,
            item?._cachedStats?.icon,
            item?.tpl?.icon
        ];

        for (const value of values) {
            if (typeof value === 'string' && value.trim()) {
                return value.trim();
            }
            if (value && typeof value === 'object') {
                const nested = value.src || value.url || value.path;
                if (typeof nested === 'string' && nested.trim()) {
                    return nested.trim();
                }
            }
        }

        return '';
    }

    function itemImageCandidates(item) {
        const icon = itemIconValue(item);
        if (!icon) return [];

        if (/^(?:data:|blob:|https?:\/\/)/i.test(icon)) {
            return [icon];
        }

        const clean = icon
            .replace(/^https?:\/\/[^/]+/i, '')
            .replace(/^\/+/, '');
        const withoutItemPrefix = clean.replace(/^obrazki\/itemy\//i, '');
        const candidates = [
            `${ITEM_IMAGE_BASE}${withoutItemPrefix}`,
            `https://micc.garmory-cdn.cloud/${clean}`
        ];

        if (!/\.[a-z0-9]{2,5}(?:[?#]|$)/i.test(withoutItemPrefix)) {
            candidates.push(`${ITEM_IMAGE_BASE}${withoutItemPrefix}.gif`);
        }

        return [...new Set(candidates)];
    }

    function copyRenderedItemIcon(slot, source) {
        if (source instanceof HTMLCanvasElement) {
            const canvas = document.createElement('canvas');
            canvas.width = 32;
            canvas.height = 32;
            canvas.getContext('2d')?.drawImage(source, 0, 0, 32, 32);
            slot.replaceChildren(canvas);
            return true;
        }

        if (source instanceof HTMLImageElement && source.src) {
            const image = document.createElement('img');
            image.src = source.src;
            image.alt = '';
            image.draggable = false;
            slot.replaceChildren(image);
            return true;
        }

        return false;
    }

    function loadStoredItemIcon(slot, item) {
        const candidates = itemImageCandidates(item);
        if (!candidates.length) return;

        let candidateIndex = 0;
        const tryNext = () => {
            if (candidateIndex >= candidates.length) return;

            const image = document.createElement('img');
            image.alt = '';
            image.draggable = false;
            image.onload = () => {
                if (slot.isConnected) slot.replaceChildren(image);
            };
            image.onerror = tryNext;
            image.src = candidates[candidateIndex++];
        };

        tryNext();
    }

    function paintTargetIcons() {
        setTimeout(() => {
            panel?.querySelectorAll('[data-icon-target]').forEach(slot => {
                const id = normalizeId(slot.dataset.iconTarget);
                if (!id) return;

                const item = getItemById(id);
                const itemElement =
                    item?.domElement ||
                    item?.element ||
                    item?.el ||
                    null;
                const source =
                    itemElement?.querySelector?.('canvas, img') ||
                    document.querySelector(
                        `.item-id-${id} canvas.icon, ` +
                        `.item-id-${id} canvas.canvas-icon, ` +
                        `.item-id-${id} canvas, ` +
                        `.item-id-${id} img, ` +
                        `[data-item-id="${id}"] canvas, ` +
                        `[data-item-id="${id}"] img, ` +
                        `#item${id} canvas, ` +
                        `#item${id} img`
                    );

                if (!copyRenderedItemIcon(slot, source)) {
                    loadStoredItemIcon(slot, item);
                }
            });
        }, 0);
    }

    function refreshMaterials() {
        const materials = getAllConfiguredMaterials();

        if (materialCountNode) {
            materialCountNode.textContent =
                `Gotowe materiały: ${materials.length}`;
        }

        if (!previewNode || previewNode.hidden) return;

        previewNode.innerHTML = materials.length
            ? materials.slice(0, 30).map(item => `
                <div>
                    <span style="color:${rarityColor(item)}">
                        ${escapeHtml(item.name || `Przedmiot ${item.id}`)}
                    </span>
                    <small>lvl ${itemLevel(item)} • ${escapeHtml(ITEM_TYPES[itemClass(item)])}</small>
                </div>
            `).join('') +
              (materials.length > 30
                  ? `<div class="gu-muted">…i jeszcze ${materials.length - 30}</div>`
                  : '')
            : '<div class="gu-muted">Brak pasujących materiałów.</div>';
    }

    function refreshStatistics() {
        const usage = getHeroUsage();
        syncServerDailyUsageFromEngine();
        syncServerDailyUsageFromDom();
        syncServerDailyUsage();
        const burned = serverDailyUsage;
        const remainingDaily = burned === null
            ? null
            : Math.max(0, DAILY_ITEM_LIMIT - burned);

        if (dailyLimitNode) {
            dailyLimitNode.innerHTML = `
                <span>Spalono dzisiaj</span>
                <strong>
                    ${burned === null
                        ? `— / ${DAILY_ITEM_LIMIT}`
                        : `${burned} / ${DAILY_ITEM_LIMIT}`}
                </strong>
                <small>
                    ${remainingDaily === null
                        ? 'Oczekiwanie na dane serwera'
                        : `Pozostało ${remainingDaily} • dane serwera`}
                </small>
            `;
        }

        if (!progressInfoNode) return;

        const materials = getAllConfiguredMaterials();
        const knownPointMaterials = materials.filter(
            item => itemEnhancementPoints(item) > 0
        );
        const materialPoints = knownPointMaterials.reduce(
            (sum, item) => sum + itemEnhancementPoints(item),
            0
        );
        const batchSize = batchSizeForInterface();
        const batches = Math.ceil(materials.length / batchSize);
        progressInfoNode.innerHTML = `
            <div>
                <span>Gotowe materiały</span>
                <strong>${materials.length} szt. • ${batches} part.</strong>
                <small>
                    ${knownPointMaterials.length
                        ? `Łącznie ${materialPoints} pkt • partie po ${batchSize}`
                        : 'Gra nie podała wartości punktowej materiałów'}
                </small>
            </div>
        `;

        const freeSlotsNode = panel?.querySelector('[data-free-slots-info]');
        if (freeSlotsNode) {
            const automaticState = evaluateAutomaticRun();
            const freeSlots = automaticState.freeSlots;
            freeSlotsNode.innerHTML = freeSlots === null
                ? `Wolne miejsca: brak danych interfejsu<br>
                   Automat: ${escapeHtml(
                       automationReasonText(automaticState)
                   )}`
                : `Wolne miejsca w torbach: <b>${freeSlots}</b>
                   (próg: ≤ ${settings.autoFreeSlots})${
                       automaticState.freeSlotsCounters
                           ? `<br>Torby: ${
                               automaticState.freeSlotsCounters.join(' + ')
                           }`
                           : ''
                   }<br>
                   Automat: ${escapeHtml(
                       automationReasonText(automaticState)
                   )}`;
        }
    }

    function refreshView() {
        refreshTarget();
        refreshMaterials();
        refreshStatistics();
    }

    function refreshButtons() {
        if (!panel) return;
        const runButton = panel.querySelector('[data-action="run"]');

        if (runButton) {
            runButton.disabled = running;
            runButton.textContent = running
                ? 'TRWA ULEPSZANIE…'
                : 'ULEPSZ TERAZ';
        }
    }

    function installStyles() {
        if (document.getElementById(STYLE_ID)) return;

        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            #${PANEL_ID} {
                position: fixed;
                z-index: 2147483000;
                width: 326px;
                color: #d6d6d6;
                background: #111416;
                border: 1px solid #34393b;
                border-radius: 6px;
                box-shadow: 0 12px 35px rgba(0,0,0,.68);
                font: 12px Arial, sans-serif;
                overflow: hidden;
            }
            #${PANEL_ID} * { box-sizing: border-box; }
            #${PANEL_ID} .gu-header {
                height: 36px;
                display: flex;
                align-items: center;
                gap: 7px;
                padding: 0 9px;
                background: #181b1d;
                border-bottom: 1px solid #2b2f31;
                cursor: move;
                user-select: none;
            }
            #${PANEL_ID} .gu-title { color: #d8bc65; font-weight: 700; }
            #${PANEL_ID} .gu-version { color: #707578; font-size: 10px; }
            #${PANEL_ID} .gu-active-dot {
                width: 9px;
                height: 9px;
                flex: 0 0 9px;
                background: #31bd55;
                border: 1px solid #16722d;
                border-radius: 50%;
                box-shadow: 0 0 5px rgba(49,189,85,.55);
            }
            #${PANEL_ID} .gu-actions { margin-left: auto; display: flex; gap: 4px; }
            #${PANEL_ID} .gu-icon {
                width: 23px;
                height: 23px;
                padding: 0;
                color: #bbb;
                background: #222628;
                border: 1px solid #3c4143;
                border-radius: 3px;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-body {
                padding: 9px;
                max-height: 610px;
                overflow: auto;
            }
            #${PANEL_ID}.collapsed .gu-body { display: none; }
            #${PANEL_ID} .gu-section {
                margin-bottom: 8px;
                padding: 8px;
                background: #171a1c;
                border: 1px solid #292d2f;
                border-radius: 4px;
            }
            #${PANEL_ID} .gu-section-title {
                margin-bottom: 6px;
                color: #c9ae59;
                font-size: 10px;
                font-weight: 700;
                text-transform: uppercase;
            }
            #${PANEL_ID} .gu-target {
                min-height: 39px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 6px;
                padding: 6px;
                background: #0d0f10;
                border: 1px solid #34383a;
                border-radius: 3px;
            }
            #${PANEL_ID} .gu-target-name {
                min-width: 0;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                font-weight: 700;
            }
            #${PANEL_ID} .gu-target-name span {
                display: block;
                color: #73787a;
                font-size: 10px;
                font-weight: 400;
            }
            #${PANEL_ID} .gu-target button {
                color: #d77;
                background: transparent;
                border: 0;
                font-size: 18px;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-row {
                min-height: 27px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
            }
            #${PANEL_ID} label { cursor: pointer; }
            #${PANEL_ID} .gu-types {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 4px 8px;
                margin-top: 7px;
            }
            #${PANEL_ID} details summary {
                color: #c9ae59;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-button {
                width: 100%;
                min-height: 31px;
                margin-top: 6px;
                color: #eee;
                background: #292418;
                border: 1px solid #806c31;
                border-radius: 4px;
                font-size: 11px;
                font-weight: 700;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-button.secondary {
                color: #bbb;
                background: #212426;
                border-color: #414648;
            }
            #${PANEL_ID} .gu-button:disabled { opacity: .55; cursor: wait; }
            #${PANEL_ID} .gu-info {
                margin-top: 5px;
                color: #858a8d;
                font-size: 10px;
            }
            #${PANEL_ID} .gu-status {
                min-height: 34px;
                margin-top: 8px;
                padding: 7px;
                color: #afb4b6;
                background: #0d0f10;
                border-left: 3px solid #686d70;
                line-height: 1.35;
            }
            #${PANEL_ID} .gu-status[data-type="working"] { color: #ddc36e; border-color: #caaa48; }
            #${PANEL_ID} .gu-status[data-type="success"] { color: #7fd083; border-color: #63ad67; }
            #${PANEL_ID} .gu-status[data-type="error"] { color: #e37b7b; border-color: #c65252; }
            #${PANEL_ID} .gu-preview {
                max-height: 170px;
                overflow: auto;
                margin-top: 7px;
                padding: 6px;
                background: #0d0f10;
                border: 1px solid #2c3032;
            }
            #${PANEL_ID} .gu-preview > div {
                padding: 3px 0;
                border-bottom: 1px solid #222628;
            }
            #${PANEL_ID} .gu-preview small {
                display: block;
                color: #666c6e;
            }
            #${PANEL_ID} .gu-muted { color: #6f7476; }
            #${PANEL_ID} .gu-target {
                display: grid;
                gap: 5px;
            }
            #${PANEL_ID} .gu-target-card {
                display: grid;
                grid-template-columns: 38px 1fr 20px;
                align-items: center;
                gap: 7px;
                min-height: 40px;
                padding: 5px;
                background: #111415;
                border: 1px solid #34393b;
                border-left: 2px solid #806c31;
                border-radius: 3px;
            }
            #${PANEL_ID} .gu-target-icon {
                width: 36px;
                height: 36px;
                padding: 1px;
                color: #d6bd64;
                background: #080a0b;
                border: 1px solid #766329;
                border-radius: 3px;
                font-size: 20px;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-target-icon canvas,
            #${PANEL_ID} .gu-target-icon img {
                display: block;
                width: 32px;
                height: 32px;
                object-fit: contain;
            }
            #${PANEL_ID} .gu-target-card-text {
                min-width: 0;
            }
            #${PANEL_ID} .gu-target-card-text strong,
            #${PANEL_ID} .gu-target-card-text small {
                display: block;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            #${PANEL_ID} .gu-target-card-text small {
                margin-top: 2px;
                color: #6f7577;
            }
            #${PANEL_ID} .gu-target-remove {
                color: #a66;
                background: transparent;
                border: 0;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-target-wrapper {
                padding: 4px;
                background: #0d0f10;
                border: 1px solid #292d2f;
                border-radius: 4px;
            }
            #${PANEL_ID} .gu-target-types summary {
                margin: 5px 2px 1px;
                color: #8e9496;
                font-size: 10px;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-target-types > div {
                display: grid;
                grid-template-columns: 1fr;
                gap: 3px;
                padding: 5px;
                color: #aeb3b5;
                font-size: 10px;
            }
            #${PANEL_ID} .gu-target-types label {
                display: flex;
                align-items: flex-start;
                gap: 5px;
                padding: 3px;
                border: 1px solid #24282a;
                border-radius: 3px;
                background: #121516;
            }
            #${PANEL_ID} .gu-material-group span {
                display: flex;
                min-width: 0;
                flex-direction: column;
                gap: 1px;
            }
            #${PANEL_ID} .gu-material-group b {
                color: #d0b65e;
                font-size: 10px;
            }
            #${PANEL_ID} .gu-material-group small {
                color: #777e80;
                font-size: 9px;
                line-height: 1.25;
            }
            #${PANEL_ID} .gu-target-priority {
                display: block;
                margin: 4px 2px 0;
                color: #666d70;
                font-size: 9px;
            }
            #${PANEL_ID} .gu-compact-targets {
                margin-bottom: 6px;
            }
            #${PANEL_ID} .gu-focus-target {
                display: flex;
                flex-direction: column;
                align-items: center;
                padding: 8px 7px 6px;
                text-align: center;
            }
            #${PANEL_ID} .gu-focus-icon {
                width: 54px;
                height: 54px;
                margin-bottom: 5px;
                padding: 3px;
                color: #d5bd66;
                background: #090b0c;
                border: 2px ridge #737779;
                border-radius: 3px;
                box-shadow: inset 0 0 0 2px #202426;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-focus-icon canvas,
            #${PANEL_ID} .gu-focus-icon img {
                display: block;
                width: 44px;
                height: 44px;
                object-fit: contain;
                image-rendering: pixelated;
            }
            #${PANEL_ID} .gu-focus-target > strong,
            #${PANEL_ID} .gu-focus-target > small {
                display: block;
                width: 100%;
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
            }
            #${PANEL_ID} .gu-focus-target > strong {
                font-size: 12px;
                text-shadow: 0 1px #000;
            }
            #${PANEL_ID} .gu-focus-target > small {
                margin-top: 3px;
                color: #8c9294;
                font-size: 9px;
            }
            #${PANEL_ID} .gu-focus-progress-text {
                width: 100%;
                margin-top: 8px;
                color: #aeb2b4;
                font-size: 11px;
            }
            #${PANEL_ID} .gu-focus-progress-text b {
                color: #d2d5d6;
            }
            #${PANEL_ID} .gu-compact-progress {
                display: block;
                width: 100%;
                height: 3px;
                margin-top: 5px;
                overflow: hidden;
                background: #272b2d;
                border-radius: 2px;
            }
            #${PANEL_ID} .gu-compact-progress i {
                display: block;
                height: 100%;
                background: #b99b3c;
            }
            #${PANEL_ID} .gu-target-navigation {
                display: grid;
                grid-template-columns: 25px 1fr 25px;
                align-items: center;
                width: 100%;
                margin-top: 6px;
                color: #777d7f;
                font-size: 9px;
            }
            #${PANEL_ID} .gu-target-navigation button {
                height: 20px;
                padding: 0;
                color: #cdb45f;
                background: #1b1f20;
                border: 1px solid #3b4143;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-empty-targets {
                width: 100%;
                padding: 13px;
                color: #999fa1;
                background: #101314;
                border: 1px dashed #555c5e;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-settings-heading {
                display: flex;
                align-items: center;
                justify-content: space-between;
                margin-bottom: 7px;
                color: #d2d5d6;
            }
            #${PANEL_ID} .gu-settings-heading button {
                padding: 3px 8px;
                color: #cdb45f;
                background: #1c1f20;
                border: 1px solid #66582d;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-type-settings summary {
                color: #b9bdbe;
                cursor: pointer;
            }
            #${PANEL_ID} .gu-type-settings .gu-types {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 3px;
                margin-top: 6px;
                font-size: 10px;
            }
            #${PANEL_ID} .gu-auto-settings label {
                display: flex;
                align-items: center;
                gap: 4px;
                margin-top: 5px;
                color: #aeb3b5;
                font-size: 10px;
            }
            #${PANEL_ID} .gu-auto-settings input[type="number"] {
                width: 42px;
                color: #ddd;
                background: #0c0e0f;
                border: 1px solid #414648;
            }
            #${PANEL_ID} .gu-auto-settings small {
                display: block;
                margin-top: 5px;
                color: #6f7577;
            }
            #${PANEL_ID}.gu-simple {
                width: 205px;
            }
            #${PANEL_ID}.gu-simple.settings-open {
                width: 326px;
            }
            #${PANEL_ID}.gu-simple .gu-body {
                padding: 7px;
                max-height: 560px;
            }
            #${PANEL_ID}.gu-simple .gu-section {
                margin-bottom: 6px;
                padding: 7px;
            }
            #${PANEL_ID}.gu-simple .gu-simple-target .gu-button {
                margin-top: 6px;
            }
            #${PANEL_ID}.gu-simple .gu-simple-filters {
                display: grid;
                grid-template-columns: 1fr 1fr 1fr;
                gap: 4px;
                color: #bfc3c4;
                font-size: 11px;
            }
            #${PANEL_ID}.gu-simple .gu-simple-filters label {
                display: flex;
                align-items: center;
                gap: 3px;
                white-space: nowrap;
            }
            #${PANEL_ID}.gu-simple .gu-simple-filters input {
                margin: 0;
            }
            #${PANEL_ID}.gu-simple .gu-simple-summary .gu-info {
                margin: 3px 0;
                text-align: center;
            }
            #${PANEL_ID}.gu-simple:not(.settings-open) .gu-simple-summary {
                padding: 7px 0;
                background: transparent;
                border-width: 1px 0;
                border-radius: 0;
            }
            #${PANEL_ID}.gu-simple:not(.settings-open) .gu-progress-info {
                display: none;
            }
            #${PANEL_ID} [data-daily-limit] {
                display: grid;
                grid-template-columns: 1fr auto;
                gap: 2px 8px;
                padding: 6px;
                color: #aeb3b5;
                background: #111415;
                border: 1px solid #303537;
                border-radius: 3px;
            }
            #${PANEL_ID} [data-daily-limit] strong {
                color: #d9c36d;
                font-size: 11px;
            }
            #${PANEL_ID} [data-daily-limit] small {
                grid-column: 1 / -1;
                color: #707679;
            }
            #${PANEL_ID}.gu-simple:not(.settings-open) [data-daily-limit] {
                margin-top: 6px;
                padding: 5px 2px;
                background: transparent;
                border: 0;
                border-top: 1px solid #353a3c;
                border-radius: 0;
                font-size: 11px;
            }
            #${PANEL_ID}.gu-simple:not(.settings-open) [data-daily-limit] small {
                display: none;
            }
            #${PANEL_ID} .gu-progress-info {
                display: grid;
                gap: 4px;
                margin-top: 5px;
            }
            #${PANEL_ID} .gu-progress-info > div {
                display: grid;
                grid-template-columns: 1fr auto;
                gap: 1px 7px;
                padding: 5px 6px;
                background: #111415;
                border-left: 2px solid #806c31;
            }
            #${PANEL_ID} .gu-progress-info span {
                color: #8f9597;
            }
            #${PANEL_ID} .gu-progress-info strong {
                color: #d8dcdd;
            }
            #${PANEL_ID} .gu-progress-info small {
                grid-column: 1 / -1;
                color: #6f7577;
            }
            #${PANEL_ID}.gu-simple .gu-simple-buttons {
                display: grid;
                grid-template-columns: .8fr 1.2fr;
                gap: 6px;
            }
            #${PANEL_ID}.gu-simple .gu-simple-buttons .gu-button {
                margin-top: 0;
            }
            #${PANEL_ID}.gu-simple .gu-status {
                min-height: 30px;
                margin-top: 6px;
                padding: 6px;
            }
            #${PANEL_ID}.gu-simple:not(.settings-open) .gu-status[data-type="info"] {
                display: none;
            }
            #${PANEL_ID}.gu-simple .gu-preview {
                max-height: 125px;
            }
        `;
        document.head.appendChild(style);
    }

    function createPanelLegacy() {
        installStyles();

        panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.style.left = `${Math.max(0, settings.position.left)}px`;
        panel.style.top = `${Math.max(0, settings.position.top)}px`;
        panel.classList.toggle('collapsed', settings.collapsed);
        panel.innerHTML = `
            <div class="gu-header">
                <span class="gu-active-dot" title="Frost Reaper Ulepszarka aktywna"></span>
                <span class="gu-title">Frost Reaper • Ulepszarka</span>
                <div class="gu-actions">
                    <button type="button" class="gu-icon" data-action="collapse">—</button>
                    <button type="button" class="gu-icon" data-action="close">×</button>
                </div>
            </div>
            <div class="gu-body">
                <div class="gu-section">
                    <div class="gu-section-title">Przedmiot ulepszany</div>
                    <div class="gu-target"></div>
                    <button type="button" class="gu-button secondary" data-action="select">
                        WYBIERZ PRZEDMIOT Z TORBY
                    </button>
                    <div class="gu-info">
                        Możesz też kliknąć przedmiot prawym i wybrać „Ulepsz ten przedmiot”.
                    </div>
                </div>

                <div class="gu-section">
                    <div class="gu-section-title">Materiały</div>
                    <div class="gu-row">
                        <label><input type="checkbox" data-setting="useCommon"> Pospolite</label>
                        <label><input type="checkbox" data-setting="useUnique"> Unikaty</label>
                    </div>
                    <div class="gu-row">
                        <label><input type="checkbox" data-setting="allowBound"> Pozwól na związane</label>
                    </div>
                    <div class="gu-info">
                        Heroiki, legendy, przedmioty ulepszone, eventowe i używane
                        w zestawach są zawsze pomijane.
                    </div>
                </div>

                <details class="gu-section">
                    <summary>Typy spalanych przedmiotów</summary>
                    <div class="gu-types">
                        ${Object.entries(ITEM_TYPES).map(([itemClass, label]) => `
                            <label>
                                <input
                                    type="checkbox"
                                    data-item-class="${itemClass}"
                                >
                                ${escapeHtml(label)}
                            </label>
                        `).join('')}
                    </div>
                </details>

                <div class="gu-section">
                    <div class="gu-info" data-material-count></div>
                    <div class="gu-info" data-daily-limit>
                        Dzienny limit gry pojawi się po pierwszym podglądzie.
                    </div>
                    <div class="gu-progress-info" data-progress-info></div>
                    <button type="button" class="gu-button secondary" data-action="preview">
                        POKAŻ MATERIAŁY
                    </button>
                    <div class="gu-preview" hidden></div>
                </div>

                <button type="button" class="gu-button" data-action="run">
                    ULEPSZ TERAZ
                </button>

                <div class="gu-status" data-type="info">
                    Wybierz przedmiot, zaznacz rodzaj materiałów i sprawdź listę.
                </div>
            </div>
        `;

        document.body.appendChild(panel);
        statusNode = panel.querySelector('.gu-status');
        targetNode = panel.querySelector('.gu-target');
        materialCountNode = panel.querySelector('[data-material-count]');
        dailyLimitNode = panel.querySelector('[data-daily-limit]');
        progressInfoNode = panel.querySelector('[data-progress-info]');
        previewNode = panel.querySelector('.gu-preview');

        bindPanelEvents();
        syncInputs();
        refreshView();
        makeDraggable(panel, panel.querySelector('.gu-header'));
    }

    function createPanel() {
        installStyles();

        panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.classList.add('gu-simple');
        panel.style.left = `${Math.max(0, settings.position.left)}px`;
        panel.style.top = `${Math.max(0, settings.position.top)}px`;
        panel.classList.remove('collapsed');
        settings.collapsed = false;
        panel.innerHTML = `
            <div class="gu-header">
                <span class="gu-title">Frost Reaper • Ulepszarka</span>
                <div class="gu-actions">
                    <button type="button" class="gu-icon"
                        data-action="settings" title="Ustawienia">⚙</button>
                </div>
            </div>
            <div class="gu-body">
                <div class="gu-main-view">
                    <div class="gu-compact-targets" data-compact-targets></div>

                    <div class="gu-section gu-simple-summary">
                        <div class="gu-info" data-material-count></div>
                        <div class="gu-info" data-daily-limit>
                            Oczekiwanie na dane serwera
                        </div>
                        <div class="gu-progress-info" data-progress-info></div>
                    </div>

                    <button type="button" class="gu-button" data-action="run">
                        ULEPSZ TERAZ
                    </button>

                </div>

                <div class="gu-settings-view" hidden>
                    <div class="gu-settings-heading">
                        <strong>Ustawienia ulepszania</strong>
                        <button type="button" data-action="settings-back">
                            WRÓĆ
                        </button>
                    </div>

                    <div class="gu-section gu-simple-target">
                        <div class="gu-target"></div>
                    </div>

                    <div class="gu-section gu-simple-filters">
                        <label><input type="checkbox" data-setting="useCommon"> Pospolite</label>
                        <label><input type="checkbox" data-setting="useUnique"> Unikaty</label>
                        <label><input type="checkbox" data-setting="allowBound"> Związane</label>
                    </div>

                    <div class="gu-section gu-auto-settings">
                        <div class="gu-section-title">Automatyczne ulepszanie</div>
                        <label>
                            <input type="checkbox" data-setting="autoByMaterials">
                            Po zebraniu
                            <input type="number" min="1" max="2000"
                                data-number-setting="autoMaterialCount">
                            materiałów
                        </label>
                        <label>
                            <input type="checkbox" data-setting="autoByFreeSlots">
                            Gdy zostanie
                            <input type="number" min="0" max="50"
                                data-number-setting="autoFreeSlots">
                            wolnych miejsc
                        </label>
                        <small data-free-slots-info></small>
                    </div>

                    <div class="gu-section">
                        <button type="button" class="gu-button secondary"
                            data-action="preview">PODGLĄD MATERIAŁÓW</button>
                        <div class="gu-preview" hidden></div>
                    </div>
                </div>

                <div class="gu-status" data-type="info">
                    Ulepszarka gotowa.
                </div>
            </div>
        `;

        const slot = document.getElementById('fr-upgrade-slot');
        (slot || document.body).appendChild(panel);
        if (slot) panel.classList.add('fr-upgrade-docked');
        statusNode = panel.querySelector('.gu-status');
        targetNode = panel.querySelector('.gu-target');
        compactTargetNode = panel.querySelector('[data-compact-targets]');
        materialCountNode = panel.querySelector('[data-material-count]');
        dailyLimitNode = panel.querySelector('[data-daily-limit]');
        progressInfoNode = panel.querySelector('[data-progress-info]');
        previewNode = panel.querySelector('.gu-preview');

        bindPanelEvents();
        syncInputs();
        refreshView();
    }

    function ensurePanelVisible() {
        if (!panel) return;

        requestAnimationFrame(() => {
            if (!panel) return;

            const rect = panel.getBoundingClientRect();
            const maxLeft = Math.max(0, W.innerWidth - Math.min(rect.width, W.innerWidth));
            const maxTop = Math.max(0, W.innerHeight - Math.min(rect.height, W.innerHeight));
            const left = Math.min(maxLeft, Math.max(0, safeNumber(rect.left, 0)));
            const top = Math.min(maxTop, Math.max(0, safeNumber(rect.top, 0)));

            panel.style.left = `${left}px`;
            panel.style.top = `${top}px`;
            panel.style.right = 'auto';
            panel.style.bottom = 'auto';

            if (
                settings.position.left !== left ||
                settings.position.top !== top
            ) {
                settings.position = { left, top };
                saveSettings();
            }
        });
    }

    function setSettingsView(open) {
        if (!panel) return;
        panel.classList.toggle('settings-open', open);
        const mainView = panel.querySelector('.gu-main-view');
        const settingsView = panel.querySelector('.gu-settings-view');
        if (mainView) mainView.hidden = open;
        if (settingsView) settingsView.hidden = !open;
        if (open) refreshView();
    }

    function syncInputs() {
        if (!panel) return;

        for (const key of [
            'useCommon',
            'useUnique',
            'allowBound',
            'autoByMaterials',
            'autoByFreeSlots'
        ]) {
            const input = panel.querySelector(`[data-setting="${key}"]`);
            if (input) input.checked = settings[key] === true;
        }

        panel.querySelectorAll('[data-number-setting]').forEach(input => {
            input.value = settings[input.dataset.numberSetting];
        });

        panel.querySelectorAll('[data-item-class]').forEach(input => {
            input.checked =
                settings.allowedClasses[String(input.dataset.itemClass)] === true;
        });
    }

    function bindPanelEvents() {
        panel.querySelector('[data-action="close"]')?.addEventListener('click', () => {
            panel.style.display = 'none';
        });

        panel.querySelector('[data-action="collapse"]')?.addEventListener('click', () => {
            settings.collapsed = !settings.collapsed;
            panel.classList.toggle('collapsed', settings.collapsed);
            saveSettings();
        });

        panel.querySelector('[data-action="settings"]')?.addEventListener(
            'click',
            () => setSettingsView(
                !panel.classList.contains('settings-open')
            )
        );
        panel.querySelector('[data-action="settings-back"]')?.addEventListener(
            'click',
            () => setSettingsView(false)
        );

        panel.querySelector('[data-action="select"]')?.addEventListener('click', () => {
            selectingTarget = true;
            selectingTargetGroup = null;
            setStatus('Kliknij teraz przedmiot w torbie.', 'working');
        });

        panel.querySelector('[data-action="preview"]').addEventListener('click', () => {
            previewNode.hidden = !previewNode.hidden;
            refreshMaterials();
        });

        panel.querySelector('[data-action="run"]').addEventListener(
            'click',
            () => runUpgrade(false)
        );

        panel.querySelectorAll('[data-setting]').forEach(input => {
            input.addEventListener('change', () => {
                settings[input.dataset.setting] = input.checked;
                saveSettings();
                refreshView();
            });
        });

        panel.querySelectorAll('[data-number-setting]').forEach(input => {
            input.addEventListener('change', () => {
                const key = input.dataset.numberSetting;
                settings[key] = Math.max(
                    safeNumber(input.min, 0),
                    safeNumber(input.value, settings[key])
                );
                input.value = settings[key];
                saveSettings();
                refreshView();
            });
        });

        panel.querySelectorAll('[data-item-class]').forEach(input => {
            input.addEventListener('change', () => {
                settings.allowedClasses[String(input.dataset.itemClass)] =
                    input.checked;
                saveSettings();
                refreshMaterials();
            });
        });
    }

    function captureTargetClick(event) {
        if (!selectingTarget || panel?.contains(event.target)) return;

        const itemId = getItemIdFromElement(event.target);
        if (!itemId) return;

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation?.();
        selectingTarget = false;

        const item = getItemById(itemId);
        if (!isValidTarget(item)) {
            setStatus(
                'Ten przedmiot nie może być celem ulepszania.',
                'error'
            );
            return;
        }

        setTargetId(itemId, selectingTargetGroup);
        selectingTargetGroup = null;
        setStatus(`Wybrano: ${item.name || itemId}.`, 'success');
    }

    function installContextMenuHook() {
        if (destroyed) return;

        const gameInterface = W.Engine?.interface;
        if (!gameInterface || typeof gameInterface.showPopupMenu !== 'function') {
            if (detectInterface() === 'SI') return;
            contextHookTimer = setTimeout(installContextMenuHook, 500);
            return;
        }

        if (gameInterface.showPopupMenu.__garbatyUlepszaraHook) return;

        originalShowPopupMenu = gameInterface.showPopupMenu;

        const hooked = function (options, event) {
            const itemId = getItemIdFromElement(event?.currentTarget);
            const item = getItemById(itemId);

            if (!itemId || !isValidTarget(item)) {
                return originalShowPopupMenu.call(this, options, event);
            }

            const selectedEntry = getTargetEntries().find(
                entry => String(entry.id) === String(itemId)
            );
            const customOption = selectedEntry
                ? [
                    'Anuluj ulepszanie',
                    () => {
                        setTargetId(null, selectedEntry.index);
                        setStatus(`Usunięto cel: ${item.name || itemId}.`, 'info');
                    },
                    { button: { cls: 'menu-item--red' } }
                ]
                : [
                    'Ulepsz ten przedmiot',
                    () => {
                        setTargetId(itemId, 'new');
                        setStatus(`Wybrano: ${item.name || itemId}.`, 'success');
                    },
                    { button: { cls: 'menu-item--green' } }
                ];

            return originalShowPopupMenu.call(
                this,
                [customOption, ...(Array.isArray(options) ? options : [])],
                event
            );
        };

        hooked.__garbatyUlepszaraHook = true;
        gameInterface.showPopupMenu = hooked;
    }

    function makeDraggable(element, handle) {
        let dragging = false;
        let offsetX = 0;
        let offsetY = 0;

        handle.addEventListener('pointerdown', event => {
            if (event.target.closest('button')) return;
            dragging = true;
            offsetX = event.clientX - element.offsetLeft;
            offsetY = event.clientY - element.offsetTop;
            handle.setPointerCapture?.(event.pointerId);
        });

        handle.addEventListener('pointermove', event => {
            if (!dragging) return;

            const left = Math.max(
                0,
                Math.min(
                    innerWidth - element.offsetWidth,
                    event.clientX - offsetX
                )
            );
            const top = Math.max(
                0,
                Math.min(
                    innerHeight - 36,
                    event.clientY - offsetY
                )
            );

            element.style.left = `${left}px`;
            element.style.top = `${top}px`;
        });

        const stop = () => {
            if (!dragging) return;
            dragging = false;
            settings.position = {
                left: element.offsetLeft,
                top: element.offsetTop
            };
            saveSettings();
        };

        handle.addEventListener('pointerup', stop);
        handle.addEventListener('pointercancel', stop);
    }

    function openPanel() {
        if (!panel) createPanel();
        panel.style.display = '';
        panel.hidden = false;
        if (!panel.classList.contains('fr-upgrade-docked')) ensurePanelVisible();
        refreshView();
    }

    function destroy() {
        destroyed = true;
        pendingCraftingTargetId = null;
        removeArtisanshipLock();
        responseHookRestore?.();
        for (const waiters of responseInterceptors.values()) {
            for (const waiter of waiters) {
                clearTimeout(waiter.timer);
                waiter.reject(new Error('Ulepszarka została wyłączona.'));
            }
        }
        responseInterceptors.clear();
        clearTimeout(contextHookTimer);
        clearInterval(movementTimer);
        clearInterval(automationTimer);
        clearInterval(dailyUsageRefreshTimer);
        dailyUsageDomObserver?.disconnect();
        dailyUsageDomObserver = null;
        if (dailyUsageFocusHandler) {
            W.removeEventListener('focus', dailyUsageFocusHandler);
            dailyUsageFocusHandler = null;
        }
        for (const timer of delayedRefreshTimers.splice(0)) {
            clearTimeout(timer);
        }
        document.removeEventListener('click', captureTargetClick, true);

        if (
            originalShowPopupMenu &&
            W.Engine?.interface?.showPopupMenu?.__garbatyUlepszaraHook
        ) {
            W.Engine.interface.showPopupMenu = originalShowPopupMenu;
        }

        panel?.remove();
        document.getElementById(STYLE_ID)?.remove();
        delete W.FrostReaperUlepszarka;
    }

    let initAttempts = 0;
    function initialize() {
        if (destroyed || W.FrostReaperUlepszarka) return;
        try { if (JSON.parse(localStorage.getItem('fr_manager_settings')||'{}').upgradeEnabled===false) return; } catch (_) {}
        const loadedHeroId = readHeroId();

        if (
            !document.body ||
            detectInterface() === 'unknown' ||
            !loadedHeroId
        ) {
            ++initAttempts;
            setTimeout(initialize, initAttempts <= 120 ? 1000 : 5000);
            return;
        }

        activateHeroStorage(loadedHeroId);
        migrateLegacyTarget();
        initializedAt = Date.now();
        lastAutomaticRunAt = initializedAt;
        lastHeroPosition = readHeroPosition();
        movementTimer = setInterval(sampleHeroMovement, 100);
        automationTimer = setInterval(automationTick, 350);
        dailyUsageRefreshTimer = setInterval(
            () => refreshDailyUsageFromGame(false),
            2000
        );
        dailyUsageFocusHandler = () => {
            if (Date.now() - lastDailyUsageRequestAt >= 60_000) {
                refreshDailyUsageFromGame(true);
            }
        };
        W.addEventListener('focus', dailyUsageFocusHandler);
        createPanel();
        installDailyUsageDomObserver();
        installContextMenuHook();
        document.addEventListener('click', captureTargetClick, true);

        delayedRefreshTimers.push(setTimeout(() => {
            if (!destroyed) refreshDailyUsageFromGame(true);
        }, 700));

        for (const delay of [500, 1500, 3000]) {
            delayedRefreshTimers.push(setTimeout(() => {
                if (!destroyed) refreshView();
            }, delay));
        }

        W.FrostReaperUlepszarka = {
            version: VERSION,
            open: openPanel,
            run: runUpgrade,
            refreshDailyLimit: () => refreshDailyUsageFromGame(true),
            syncDailyLimitFromScreen: () => {
                const synced = syncServerDailyUsageFromDom(true);
                refreshStatistics();
                return {
                    synced,
                    serverDailyUsage
                };
            },
            setTarget: setTargetId,
            getMaterials: () => getAllConfiguredMaterials().map(item => ({
                id: String(item.id),
                name: item.name,
                level: itemLevel(item),
                itemClass: itemClass(item),
                type: ITEM_TYPES[itemClass(item)],
                rarity: itemRarity(item),
                bound: isBound(item)
            })),
            getState: () => ({
                version: VERSION,
                running,
                moving: isHeroMoving(),
                lastMovementAt,
                lastForcedStop,
                selectingTarget,
                targetId: getTargetId(),
                heroId: heroId(),
                target: getItemById(getTargetId()),
                materialCount: getAllConfiguredMaterials().length,
                freeBagSlots: getFreeBagSlots(),
                freeBagSlotsDetails: getFreeBagSlotsDetails(),
                automation: evaluateAutomaticRun(),
                lastAutomationCheck,
                targets: getTargetEntries(),
                serverDailyUsage,
                batchSize: batchSizeForInterface(),
                usage: JSON.parse(JSON.stringify(getHeroUsage())),
                settings: JSON.parse(JSON.stringify(settings)),
                interface: detectInterface(),
                senderAvailable: typeof W._g === 'function',
                storageSaved:
                    localStorage.getItem(STORAGE_KEY) ===
                    JSON.stringify(settings)
            }),
            destroy
        };

        // Samodzielny userscript nie ma przycisku otwierającego z głównego
        // Garbatego Panelu, dlatego po każdym uruchomieniu pokazuje okno sam.
        openPanel();
        W.__FROST_REAPER_MANAGER__?.refresh?.();

    }

    setTimeout(initialize, 2500);
})();
};
window.__FR_START_UPGRADE__();
