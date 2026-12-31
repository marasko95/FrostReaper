// ==UserScript==
// @name         Frost Reaper - Auto Skill PvP
// @namespace    https://autoskill-pvp.local/
// @version      2.6.14
// @description  AutoSkill PvP — Frost Reaper Gothic Edition + Group Build
// @match        https://*.margonem.pl/*
// @match        https://*.margonem.com/*
// @grant        none
// @run-at       document-idle
// @updateURL    https://raw.githubusercontent.com/marasko95/FrostReaper/main/FrostReaper_AutoSkill.user.js
// @downloadURL  https://raw.githubusercontent.com/marasko95/FrostReaper/main/FrostReaper_AutoSkill.user.js
// ==/UserScript==

(function () {
    "use strict";

    if (window.autoSkillPvPLoaded) return;

    // Czekaj na komplet danych, nie tylko na obiekt hero.d.
    let gameStartAttempts = 0;
    const gameStartTimer = setInterval(function () {
        if (window.autoSkillPvPLoaded) { clearInterval(gameStartTimer); return; }
        gameStartAttempts++;
        const E = window.Engine;
        if (!String(E?.hero?.d?.id ?? '').trim() || !String(E?.hero?.d?.account ?? '').trim() ||
            !E?.others || !document.body || !document.head ||
            typeof E?.buildsManager?.getBuildsCommons !== 'function' ||
            typeof E?.buildsManager?.getBuildsRequests !== 'function') {

            return;
        }
        clearInterval(gameStartTimer);
        try {
            startAutoSkillPvP();
            window.autoSkillPvPLoaded = !!window.AutoSkillPvP;
        } catch (error) {
            console.error('[AutoSkill PvP] Błąd inicjalizacji:', error);
        }
    }, 500);

    function startAutoSkillPvP() {

    const professions = [
        "Wojownik",
        "Paladyn",
        "Tancerz ostrzy",
        "Mag",
        "Łowca",
        "Tropiciel"
    ];

    const professionCodes = {
        w: "Wojownik",
        p: "Paladyn",
        b: "Tancerz ostrzy",
        m: "Mag",
        h: "Łowca",
        t: "Tropiciel"
    };

    // Konfiguracja osobna dla każdej postaci (i konta/świata).
    // Stary klucz pozostaje nietknięty jako kopia zapasowa.
    const LEGACY_CONFIG_KEY = "autoskill_pvp_config";
    const MIGRATION_OWNER_KEY = "autoskill_pvp_config_migration_owner_v259";
    const heroIdentity = window.Engine?.hero?.d || {};
    const characterId = String(heroIdentity.id ?? "").trim();
    const accountId = String(heroIdentity.account ?? "").trim();
    const worldId = String(window.Engine?.world?.name ?? window.Engine?.world?.d?.name ?? location.hostname).trim();
    if (!characterId) {
        console.error("[AutoSkill PvP] Brak ID postaci — nie można bezpiecznie zapisać ustawień.");
        return;
    }
    const CONFIG_KEY = LEGACY_CONFIG_KEY + ":v2:" + encodeURIComponent(worldId) + ":" + encodeURIComponent(accountId || "unknown-account") + ":" + encodeURIComponent(characterId);
    const UI_KEY = "autoskill_pvp_ui";
    const SOCIAL_KEY = "ll:social-relations:state";

    const DETECTION_RADIUS = 4; // wielu przeciwnikow na mapie; jeden: cala mapa
    const CROWDED_DETECTION_RADIUS = 4; // wielu przeciwnikow na mapie
    const DETECTION_INTERVAL = 100;
    const PARTY_CHECK_INTERVAL = 500;

    function readStoredConfig(key) {
        try {
            const value = JSON.parse(localStorage.getItem(key) || "null");
            return value && typeof value === "object" && !Array.isArray(value) ? value : null;
        } catch (error) {
            console.warn("[AutoSkill PvP] Uszkodzone ustawienia:", key, error);
            return null;
        }
    }

    let config = readStoredConfig(CONFIG_KEY);
    if (!config) {
        // Migracja starego, wspólnego zapisu tylko do PIERWSZEJ postaci.
        // Nie kopiujemy go do kolejnych postaci, bo przypisania mogą być inne.
        const migrationOwner = localStorage.getItem(MIGRATION_OWNER_KEY);
        const legacy = readStoredConfig(LEGACY_CONFIG_KEY);
        if (legacy && !migrationOwner) {
            config = structuredCloneSafe(legacy);
            localStorage.setItem(MIGRATION_OWNER_KEY, CONFIG_KEY);

        } else {
            config = {};
        }
    }

    function structuredCloneSafe(value) {
        return JSON.parse(JSON.stringify(value));
    }

    config.enabled = config.enabled !== false;
    config.blockInParty = config.blockInParty !== false;
    config.mappings = config.mappings && typeof config.mappings === "object" && !Array.isArray(config.mappings) ? config.mappings : {};
    config.groupBuild = Number(config.groupBuild);
    if (!Number.isInteger(config.groupBuild) || config.groupBuild < 0 || config.groupBuild > 9) {
        config.groupBuild = 0;
    }

    // Osobne ustawienia wylogowania, niezależne od automatyzacji PvP.
    config.logoutOnButton = config.logoutOnButton === true;
    config.logoutOnClose = config.logoutOnClose === true;
    config.logoutBuild = Number(config.logoutBuild) || 0;
    if (!isValidExitBuild(config.logoutBuild)) config.logoutBuild = 0;
    const EXIT_RESTORE_KEY = CONFIG_KEY + ":logout-restore";
    let exitPhase = "idle";
    let exitRecord = readExitRecord();
    let replayLogout = false;
    let lastReloadKeyAt = 0;
    const EXIT_TRACE_KEY = CONFIG_KEY + ":logout-trace";
    let exitTrace = readStoredConfig(EXIT_TRACE_KEY)?.entries;
    if(!Array.isArray(exitTrace))exitTrace=[];
    function traceExit(event,details={}) {
        exitTrace.push({at:Date.now(),event,current:currentBuildId(),...details});
        if(exitTrace.length>24)exitTrace.splice(0,exitTrace.length-24);
        try{localStorage.setItem(EXIT_TRACE_KEY,JSON.stringify({entries:exitTrace}));}catch(_){}
    }

    function isValidExitBuild(id) {
        return Number.isInteger(id) && id >= 1 && id <= 9;
    }
    function readExitRecord() {
        const r = readStoredConfig(EXIT_RESTORE_KEY);
        return r && r.version === 1 && isValidExitBuild(r.previous) &&
          isValidExitBuild(r.target) ? r : null;
    }
    function exitBusy() { return !sameExitCharacter() || exitPhase !== "idle" || exitRecord !== null; }
    function sameExitCharacter() {
        const h = window.Engine?.hero?.d;
        return !!h && String(h.id ?? "").trim() === characterId &&
            String(h.account ?? "").trim() === accountId;
    }

    function save() {
        try {
            localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
        } catch (error) {
            console.error("[AutoSkill PvP] Nie udało się zapisać ustawień postaci:", error);
        }
    }


    function getProfession(value) {
        if (!value) return null;
        if (professions.includes(value)) return value;
        return professionCodes[String(value).toLowerCase()] || null;
    }

    // =====================================================
    // PvP — TRZY RODZAJE MAP
    // 0 = ZIELONA: brak PvP
    // 1 = ŻÓŁTA: wymagane consent === 1
    // 2 = CZERWONA: bezwarunkowe PvP
    // =====================================================

    function canAutoSwitchForPvP() {
        if (exitBusy()) return false;
        try {
            const E = window.Engine;

            if (!E?.map?.d || !E?.hero?.d) return false;

            const mapPvP = Number(E.map.d.pvp);
            const consent = Number(E.hero.d.pvp);

            if (mapPvP === 2) return true;

            if (mapPvP === 1 && consent === 1) {
                return true;
            }

            return false;
        } catch (e) {
            return false;
        }
    }

    function getPvPMapType() {
        const value = Number(window.Engine?.map?.d?.pvp);

        if (value === 0) return "Zielona";
        if (value === 1) return "Żółta";
        if (value === 2) return "Czerwona";

        return "Nieznana";
    }

    // =====================================================
    // RELACJE SPOŁECZNE
    // =====================================================

    function readSocialState() {
        try {
            const raw = localStorage.getItem(SOCIAL_KEY);

            if (!raw) return null;

            const parsed = JSON.parse(raw);

            if (!parsed || typeof parsed !== "object") {
                return null;
            }

            return parsed.state || null;
        } catch (e) {
            console.warn(
                "[AutoSkill PvP] Nie udało się odczytać relacji:",
                e
            );
            return null;
        }
    }

    function parseRelationKey(key) {
        try {
            const parsed = JSON.parse(key);

            if (!Array.isArray(parsed)) return null;

            return parsed.map(String);
        } catch (e) {
            return null;
        }
    }

    function getSocialContext() {
        const E = window.Engine;
        const hero = E?.hero?.d;

        if (!hero) return null;

        const accountId = String(hero.account ?? "");
        const characterId = String(hero.id ?? "");
        const ownClanId = String(hero.clan?.id ?? "");

        if (!accountId || !characterId) return null;

        const social = readSocialState();

        if (!social) return null;

        const characters = social.characters || {};
        const clans = social.clans || {};

        const matchingCharacters = [];

        for (const [key, value] of Object.entries(characters)) {
            const parts = parseRelationKey(key);

            if (!parts || parts.length < 3) continue;

            const [world, account, character] = parts;

            if (
                account === accountId &&
                character === characterId
            ) {
                matchingCharacters.push({
                    world,
                    data: value
                });
            }
        }

        const characterContext =
            matchingCharacters.length === 1
                ? matchingCharacters[0]
                : null;

        let ownClanRelations = null;

        if (ownClanId && characterContext) {
            const clanKey = JSON.stringify([
                characterContext.world,
                ownClanId
            ]);

            ownClanRelations = clans[clanKey] || null;
        }

        return {
            ownClanId,
            character: characterContext?.data || null,
            clanRelations: ownClanRelations
        };
    }

    function hasRelationEntry(collection, playerId) {
        if (!collection || !playerId) return false;

        if (Array.isArray(collection)) {
            return collection.some(
                value => String(value) === String(playerId)
            );
        }

        if (typeof collection === "object") {
            return collection[String(playerId)] === true;
        }

        return false;
    }

    function normalizePlayerData(playerData) {
        if (!playerData) return {};

        const outer = playerData;
        const inner = playerData.d || {};

        const data = {
            ...outer,
            ...inner
        };

        if (!data.id && outer.id != null) {
            data.id = outer.id;
        }

        if (!data.clan && outer.clan) {
            data.clan = outer.clan;
        }

        if (
            data.clan &&
            typeof data.clan !== "object"
        ) {
            data.clan = { id: data.clan };
        }

        return data;
    }

    function isFriendlyPlayer(playerData) {
        try {
            if (!playerData) return false;

            const E = window.Engine;
            const hero = E?.hero?.d;

            if (!hero) return false;

            const data = normalizePlayerData(playerData);

            const targetId = String(data.id ?? "");
            const targetClanId = String(data.clan?.id ?? "");
            const ownClanId = String(hero.clan?.id ?? "");

            if (!targetId) return false;

            if (targetId === String(hero.id)) {
                return true;
            }

            if (
                ownClanId &&
                targetClanId &&
                targetClanId === ownClanId
            ) {
                return true;
            }

            const context = getSocialContext();

            if (!context) return false;

            const character = context.character;
            const clanRelations = context.clanRelations;

            // Wróg ma pierwszeństwo przed znajomym.
            const isEnemy = hasRelationEntry(
                character?.enemies,
                targetId
            );

            if (isEnemy) return false;

            const isFriend = hasRelationEntry(
                character?.friends,
                targetId
            );

            if (isFriend) return true;

            if (
                targetClanId &&
                clanRelations &&
                clanRelations[targetClanId] === "ally"
            ) {
                return true;
            }

            return false;

        } catch (e) {
            console.warn(
                "[AutoSkill PvP] Błąd sprawdzania relacji:",
                e
            );
            return false;
        }
    }

    // =====================================================
    // NAZWY ZESTAWÓW
    // =====================================================

    function getBuildNames() {
        try {
            const C = window.Engine?.buildsManager?.getBuildsCommons?.();
            return C?.getBuildsName?.() || {};
        } catch (e) {
            console.warn("[AutoSkill PvP] Błąd pobierania nazw:", e);
            return {};
        }
    }

    function getBuildName(id) {
        const entry = getBuildNames()?.[String(id)];

        if (entry && typeof entry.name === "string" && entry.name.trim()) {
            return entry.name.trim();
        }

        return "Zestaw " + id;
    }

    function getBuildLabel(id) {
        return getBuildName(id) + " (ID " + id + ")";
    }

    // =====================================================
    // GRUPA
    // =====================================================

    function getPartyInfo() {
        try {
            const E = window.Engine;
            const party = E?.party;

            if (!party || typeof party.getMembers !== "function") {
                return { inParty: false, count: 1 };
            }

            const members = party.getMembers();

            if (!members) {
                return { inParty: false, count: 1 };
            }

            const ownId = String(E?.hero?.d?.id ?? "");
            let memberIds = [];

            if (members instanceof Map) {
                memberIds = Array.from(members.keys()).map(String);
            } else if (Array.isArray(members)) {
                memberIds = members.map(member =>
                    String(member?.id ?? member?.d?.id ?? member)
                );
            } else if (typeof members === "object") {
                memberIds = Object.keys(members).map(String);
            }

            const otherMembers = ownId
                ? memberIds.filter(id => id !== ownId)
                : memberIds.length > 1 ? memberIds : [];

            const inParty = otherMembers.length > 0;

            return {
                inParty,
                onMap: (E.others?.getDrawableList?.() || []).some(p => p?.isPlayer && otherMembers.includes(String(p.d?.id ?? ''))),
                count: inParty
                    ? Math.min(10, otherMembers.length + (ownId ? 1 : 0))
                    : 1
            };
        } catch (e) {
            console.warn("[AutoSkill PvP] Błąd sprawdzania grupy:", e);
            return { inParty: false, count: 1 };
        }
    }

    function isPartyBlocked() {
        return config.blockInParty && getPartyInfo().inParty;
    }


    // =====================================================
    // FROST REAPER AS — NATYWNE OKNO MARGONEM
    // =====================================================
    const AS_VISIBLE_KEY = 'fr_manager_as_visible';
    const AS_POSITION_KEY = 'fr_as_window_position';
    const AS_UI_KEY = 'fr_as_native_ui';
    let asUI = {};
    try { asUI = JSON.parse(localStorage.getItem(AS_UI_KEY) || '{}'); } catch (_) {}
    const saveASUI = () => localStorage.setItem(AS_UI_KEY,JSON.stringify(asUI));
    const style = document.createElement('style');
    style.textContent = `
      .fr-as-window {min-width:270px!important}
      .fr-as-window.fr-as,.fr-as-window .fr-as{min-width:245px;color:#e8d7b2;font:11px/1.35 Arial,sans-serif;padding:3px 5px}
      .fr-as-window .as-row{display:flex;align-items:center;justify-content:space-between;gap:7px;padding:5px 6px;margin:3px 0;background:rgba(49,39,26,.55);border:1px solid rgba(175,139,79,.28);border-radius:3px;min-height:26px}
      .fr-as-window .as-row:first-child label{white-space:nowrap}
      .fr-as-window .as-status-text{font-size:10px;text-align:right;max-width:70%;overflow-wrap:anywhere}
      .fr-as-window .as-settings .as-row:has(.as-title){background:none;border:0;border-bottom:1px solid #725b37;border-radius:0;margin:6px 0 4px;padding:3px 2px;min-height:18px}
      .fr-as-window .as-professions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px;margin-top:5px}
      .fr-as-window .as-prof-row{display:flex;flex-direction:column;align-items:stretch;gap:3px;padding:5px;background:linear-gradient(145deg,#382d20,#211c16);border:1px solid #6b5435;border-radius:4px;min-width:0;box-shadow:inset 0 1px rgba(255,222,159,.07)}
      .fr-as-window .as-title{color:#d9b66d;font-weight:bold;font-size:11px}
      .fr-as-window .as-note{font-size:10px;color:#b6a58c}
      .fr-as-window .as-prof-name{font-size:10px;color:#e5d4b5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .fr-as-window select{background:#282118;color:#e8d7b2;border:1px solid #80633d;border-radius:2px;width:100%;max-width:145px;min-width:0;box-sizing:border-box;height:23px;padding:2px 4px;font-size:10px}
      .fr-as-window .as-group-build{width:125px}
      .fr-as-window input[type=checkbox]{accent-color:#caa45c}
      .fr-as-window .as-settings[hidden]{display:none!important}
      .fr-as-window .as-settings{max-height:330px;overflow-y:auto;scrollbar-width:thin}
      .fr-as-window > .collapse{left:auto!important;right:7px!important;top:3px!important;position:absolute!important;transform:none!important;z-index:1000!important}
    `;
    document.head.appendChild(style);
    const gearSVG = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="currentColor"><path d="M19.14 12.94a7.4 7.4 0 0 0 .05-1.88l2-1.55-2-3.46-2.35.95a7.4 7.4 0 0 0-1.63-.94L14.85 3h-4l-.36 3.06a7.4 7.4 0 0 0-1.63.94l-2.35-.95-2 3.46 2.35.95c.5.4 1.05.71 1.63.94L10.85 21h4l.36-3.06c.58-.23 1.13-.54 1.63-.94l2.35.95 2-3.46-2.05-1.55ZM12.85 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/></svg>';
    let asWindow = null, asElement = null;
    let asBadge = null, settingsOpen = false;
    function setASVisible(visible){
      localStorage.setItem(AS_VISIBLE_KEY,String(visible));
      if(!visible) settingsOpen=false;
      positionAS();
    }
    function blessingSlot(){
      return [...document.querySelectorAll('.eq-slot[data-st="10"]')].find(n=>{
        const r=n.getBoundingClientRect();
        return n.querySelector('.item') && r.width>0 && r.height>0 && getComputedStyle(n).visibility!=='hidden';
      });
    }
    function positionAS(){
      if(!asBadge)return;
      const grids=[...document.querySelectorAll('.inventory-grid')].map(n=>({n,r:n.getBoundingClientRect()})).filter(({n,r})=>r.width>=95&&r.width<=480&&r.height>=60&&r.left>=0&&r.right<=innerWidth+10&&r.top>0&&r.top<innerHeight&&getComputedStyle(n).visibility!=='hidden');
      grids.sort((a,b)=>b.r.left-a.r.left||b.r.width-a.r.width);
      const r=grids[0]?.r;
      const visible=!!r&&localStorage.getItem(AS_VISIBLE_KEY)!=='false';
      const blessing=blessingSlot();
      asBadge.style.display=visible&&!blessing?'flex':'none';
      if(!visible){panel.style.display='none';return;}
      // Siatka plecaka ma 7 kolumn; pozycja ze screena w jednostkach slotu.
      const unit=r.width/7, size=unit*.96;
      const br=blessing?.getBoundingClientRect();
      const left=br?.left ?? (r.left-unit*.06), top=br?.top ?? (r.top-unit*5.55);
      Object.assign(asBadge.style,{left:left+'px',top:top+'px',width:size+'px',height:size+'px',fontSize:Math.max(9,size*.35)+'px'});
      asBadge.setAttribute('aria-pressed',String(config.enabled));
      asBadge.style.borderColor=config.enabled?'#c9a15b':'#68625a';
      asBadge.style.color=config.enabled?'#e9c47d':'#999';
      asBadge.lastElementChild.style.background=config.enabled?'#69d55a':'#d45151';
      panel.style.display=settingsOpen?'block':'none';
      if(settingsOpen){
        panel.style.left=Math.max(0,left-panel.offsetWidth-6)+'px';
        panel.style.top=Math.max(0,Math.min(top,innerHeight-panel.offsetHeight-6))+'px';
      }
    }
    const panel=document.createElement('div');
    panel.className='fr-as';
    panel.innerHTML=`
      <div class="as-row"><span class="as-title">Auto Skill PvP</span><label><input class="as-enabled" type="checkbox"> Automatyzacja</label></div>
      <div class="as-row"><span class="as-note">Status</span><span class="as-status-text">Gotowy</span></div>
      <div class="as-settings" ${asUI.settingsOpen?'':'hidden'}>
        <div class="as-row"><span class="as-title">Ustawienia AS</span></div>
        <div class="as-row"><span>Blokuj zmianę w grupie</span><input class="as-party-block" type="checkbox"></div>
        <div class="as-row"><span>Build grupowy</span><select class="as-group-build"></select></div>
        <div class="as-row"><span class="as-title">EQ przy wylogowaniu</span></div>
        <div class="as-row"><span>Wyloguj / przeloguj postać</span><input class="as-logout-button" type="checkbox"></div>
        <div class="as-row"><span>Zamknięcie strony/przeglądarki</span><input class="as-logout-close" type="checkbox"></div>
        <div class="as-row"><span>Zestaw EQ na wyjście</span><select class="as-logout-build"></select></div>
        <div class="as-note">Po wejściu przywraca poprzedni zestaw. Zamknięcie strony: próba bez gwarancji; F5 z menu przeglądarki może też ją uruchomić.</div>
        <div class="as-row"><span class="as-title">Zestawy według profesji</span></div>
        <div class="as-professions"></div>
      </div>`;
    panel.classList.add('fr-as-window');
    panel.style.cssText='position:fixed;z-index:10001;display:none;background:#211c16;border:1px solid #80633d;border-radius:5px;padding:8px;color:#e8d7b2;font:11px Arial;box-sizing:border-box;max-width:95vw;max-height:90vh;overflow:auto';
    panel.querySelector('.as-settings').hidden=false;
    const close=document.createElement('button');
    close.type='button';close.textContent='Zamknij';close.style.cssText='float:right;color:#e8d7b2;background:#382d20;border:1px solid #80633d;cursor:pointer';
    close.onclick=()=>{settingsOpen=false;positionAS();};panel.prepend(close);
    asBadge=document.createElement('button');asBadge.type='button';asBadge.id='fr-as-eq-button';
    asBadge.title='AutoSkill: LPM – włącz/wyłącz, PPM – ustawienia';
    asBadge.style.cssText='position:fixed;z-index:10000;display:none;box-sizing:border-box;flex-direction:column;align-items:center;justify-content:center;gap:3px;padding:0;border:1px solid #c9a15b;border-radius:4px;background:linear-gradient(#30281e,#151310);font:bold 12px Arial;cursor:pointer;box-shadow:inset 0 0 3px #000';
    asBadge.innerHTML='AS<span style="width:6px;height:6px;border-radius:50%;display:block"></span>';
    asBadge.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();checkbox.checked=!config.enabled;checkbox.dispatchEvent(new Event('change'));positionAS();});
    asBadge.addEventListener('contextmenu',e=>{e.preventDefault();e.stopPropagation();settingsOpen=!settingsOpen;positionAS();});
    document.body.append(asBadge,panel);
    window.addEventListener('click',e=>{
      if(e.button!==0 || localStorage.getItem(AS_VISIBLE_KEY)==='false') return;
      const slot=e.target instanceof Element && e.target.closest('.eq-slot[data-st="10"]');
      if(!slot || slot!==blessingSlot()) return;
      e.preventDefault();e.stopImmediatePropagation();
      settingsOpen=!settingsOpen;positionAS();
    },true);
    window.addEventListener('resize',positionAS);
    setInterval(positionAS,250);
    const checkbox=panel.querySelector('.as-enabled');
    const partyCheckbox=panel.querySelector('.as-party-block');
    const professionsContainer=panel.querySelector('.as-professions');
    const groupBuildSelect=panel.querySelector('.as-group-build');
    const status=panel.querySelector('.as-status-text');
    const logoutButtonCheckbox=panel.querySelector('.as-logout-button');
    const logoutCloseCheckbox=panel.querySelector('.as-logout-close');
    const logoutBuildSelect=panel.querySelector('.as-logout-build');
    logoutButtonCheckbox.checked=config.logoutOnButton;
    logoutCloseCheckbox.checked=config.logoutOnClose;
    logoutButtonCheckbox.addEventListener('change',()=>{
        config.logoutOnButton=logoutButtonCheckbox.checked; save();
    });
    logoutCloseCheckbox.addEventListener('change',()=>{
        config.logoutOnClose=logoutCloseCheckbox.checked; save();
    });
    logoutBuildSelect.addEventListener('change',()=>{
        config.logoutBuild=Number(logoutBuildSelect.value)||0; save();
    });
    function refreshLogoutBuildOptions() {
        logoutBuildSelect.replaceChildren();
        const off=document.createElement('option');
        off.value='0';off.textContent='Nie ustawiaj';logoutBuildSelect.appendChild(off);
        for(let i=1;i<=9;i++){
            const o=document.createElement('option');
            o.value=String(i);o.textContent=getBuildName(i);logoutBuildSelect.appendChild(o);
        }
        logoutBuildSelect.value=String(config.logoutBuild||0);
    }
    refreshLogoutBuildOptions();
    checkbox.checked=config.enabled;
    partyCheckbox.checked=config.blockInParty;
    function setStatus(message){status.textContent=message;}
    // =====================================================
    // LISTY ZESTAWÓW
    // =====================================================

    professions.forEach(function (profession) {
        const row = document.createElement("div");
        row.className = "as-prof-row";

        const name = document.createElement("span");
        name.className = "as-prof-name";
        name.textContent = profession;

        const select = document.createElement("select");
        select.dataset.profession = profession;

        for (let i = 1; i <= 9; i++) {
            const option = document.createElement("option");
            option.value = String(i);
            option.textContent = "Zestaw " + i;
            select.appendChild(option);
        }

        select.value = String(config.mappings[profession] || 1);

        select.addEventListener("change", function () {
            config.mappings[profession] = Number(select.value);
            save();

            setStatus(
                "Zapisano: " + profession + " → " +
                getBuildLabel(select.value)
            );
        });

        row.appendChild(name);
        row.appendChild(select);
        professionsContainer.appendChild(row);
    });

    // =====================================================
    // WYBÓR BUILD UŻYWANEGO W GRUPIE
    // =====================================================

    function refreshGroupBuildOptions() {
        const names = getBuildNames();
        const selectedValue = String(config.groupBuild || 0);

        groupBuildSelect.innerHTML = "";

        const disabledOption = document.createElement("option");
        disabledOption.value = "0";
        disabledOption.textContent = "Nie ustawiaj";
        groupBuildSelect.appendChild(disabledOption);

        for (let i = 1; i <= 9; i++) {
            const option = document.createElement("option");
            option.value = String(i);

            const name = names?.[String(i)]?.name;

            option.textContent =
                name && String(name).trim()
                    ? String(name).trim()
                    : "Zestaw " + i;

            groupBuildSelect.appendChild(option);
        }

        groupBuildSelect.value = selectedValue;

        if (groupBuildSelect.value !== selectedValue) {
            groupBuildSelect.value = "0";
        }
    }

    groupBuildSelect.addEventListener("change", function () {
        config.groupBuild = Number(groupBuildSelect.value) || 0;
        save();

        if (config.groupBuild === 0) {
            setStatus("Build grupowy wyłączony.");
        } else {
            setStatus(
                "Zapisano build grupowy: " +
                getBuildLabel(config.groupBuild) + "."
            );

            // Jeżeli już jesteśmy w grupie, zastosuj nowy wybór od razu.
            applyGroupBuild();
        }
    });

    let lastBuildNamesSignature = null;
    function refreshBuildOptions(force = false) {
        const names = getBuildNames();

        const hasNames = Object.values(names).some(
            entry => entry &&
                typeof entry.name === "string" &&
                entry.name.trim()
        );

        if (!hasNames) return false;
        const signature = JSON.stringify(names);
        if (!force && signature === lastBuildNamesSignature) return true;
        lastBuildNamesSignature = signature;

        professionsContainer.querySelectorAll("select").forEach(select => {
            const selectedValue = select.value;
            select.innerHTML = "";

            for (let i = 1; i <= 9; i++) {
                const option = document.createElement("option");
                option.value = String(i);

                const name = names?.[String(i)]?.name;

                option.textContent =
                    name && String(name).trim()
                        ? String(name).trim()
                        : "Zestaw " + i;

                select.appendChild(option);
            }

            select.value = selectedValue;
        });

        refreshGroupBuildOptions();
        refreshLogoutBuildOptions();

        return true;
    }

    refreshGroupBuildOptions();

    let buildNamesAttempts = 0;

    const buildNamesTimer = setInterval(() => {
        buildNamesAttempts++;

        if (refreshBuildOptions() || buildNamesAttempts >= 40) {
            clearInterval(buildNamesTimer);
        }
    }, 500);
    // Nazwy zestawów mogą zmienić się po załadowaniu postaci lub edycji buildów.
    setInterval(() => refreshBuildOptions(), 5000);

    // =====================================================
    // USTAWIENIA
    // =====================================================

    let lastNearbyPlayer = null;

    checkbox.addEventListener("change", function () {
        config.enabled = checkbox.checked;
        save();

        if (!config.enabled) {
            clearPvPTarget();
            setStatus("Automatyzacja wyłączona.");
            return;
        }

        setStatus("Automatyzacja aktywna. Skanowanie otoczenia...");

        // Po ponownym włączeniu sprawdź, czy jesteśmy w grupie.
        applyGroupBuild();
    });

    partyCheckbox.addEventListener("change", function () {
        config.blockInParty = partyCheckbox.checked;
        save();

        const party = getPartyInfo();

        if (config.blockInParty && party.inParty) {
            setStatus("Blokada PvP aktywna — grupa (" + party.count + "/10).");
        } else {
            setStatus(
                config.blockInParty
                    ? "Blokada grupy aktywna."
                    : "Blokada grupy wyłączona."
            );
        }

        lastNearbyPlayer = null;
    });

    // =====================================================
    // NISKOPZIOMOWA ZMIANA ZESTAWU
    // Bez bramki PvP — używana przez tryb grupowy.
    // =====================================================

    function setBuildDirect(id, reason) {
        if (exitBusy()) return false;
        id = Number(id);

        try {
            if (!Number.isInteger(id) || id < 1 || id > 9) {
                setStatus("Nieprawidłowe ID zestawu.");
                return false;
            }

            // Zestaw grupowy jest zarezerwowany WYŁĄCZNIE dla rzeczywistej grupy.
            // Dotyczy też przywracania po PvP i po opuszczeniu grupy.
            const reservedGroupId = Number(config.groupBuild);
            if (reservedGroupId >= 1 && id === reservedGroupId && !getPartyInfo().inParty && reason !== "restore-after-party") {
                console.warn('[AutoSkill PvP] Zablokowano zestaw grupowy poza grupą:', {id, reason});
                setStatus('Zablokowano zestaw grupowy poza grupą: ' + getBuildLabel(id));
                return false;
            }

            const B = window.Engine?.buildsManager;

            if (!B) {
                setStatus("Nie znaleziono managera zestawów.");
                return false;
            }

            const C = B.getBuildsCommons();
            const R = B.getBuildsRequests();

            if (!C.checkBuildExist(id)) {
                setStatus("Nie znaleziono " + getBuildLabel(id) + ".");
                return false;
            }

            if (Number(C.getCurrentId()) === id) {
                return true;
            }

            // Nie wysyłaj tej samej prośby kilkanaście razy zanim gra ją potwierdzi.
            const now = Date.now();
            if (lastBuildRequest.id != null && Number(C.getCurrentId()) !== lastBuildRequest.id && now - lastBuildRequest.at < BUILD_RETRY_MS) return false;
            R.setCurrentBuildId(id);
            lastBuildRequest = {id,at:now};


            return true;
        } catch (e) {
            console.error("[AutoSkill PvP] Błąd zmiany zestawu:", e);
            setStatus("Błąd zmiany zestawu. Sprawdź konsolę.");
            return false;
        }
    }

    // =====================================================
    // AUTOMATYCZNY BUILD GRUPOWY
    // Działa niezależnie od koloru mapy i zgody PvP.
    // =====================================================

    let groupBuildLastApplied = null;
    let wasInParty = false;
    let prePartyBuild = null;
    let groupOverrideActive = false;
    let pendingRestoreBuild = null;
    let lastBuildRequest = {id:null,at:0};
    const BUILD_RETRY_MS = 850;
    // PvP nigdy nie przywraca zestawu. Powrot jest dozwolony tylko po rozpadzie grupy.
    let pvpTargetKey = null;
    let confirmedFightKey = null;
    function clearPvPTarget() { lastNearbyPlayer = null; pvpTargetKey = null; pvpTargetStableSince = 0; }
    let pvpTargetStableSince = 0;
    let battleTargetLockUntil = 0;
    const BATTLE_TARGET_LOCK_MS = 2500;
    const PVP_TARGET_STABILITY_MS = 350;

    function currentBuildId(){
        try {return Number(window.Engine?.buildsManager?.getBuildsCommons?.()?.getCurrentId?.()) || null;}
        catch (_) {return null;}
    }

    // =====================================================
    // ZESTAW NA WYLOGOWANIE I PRZYWRACANIE
    // =====================================================
    const EXIT_WAIT_MS = 6500;
    const exitDelay = ms => new Promise(resolve => setTimeout(resolve, ms));
    let exitNotice = null, exitNoticeTimer = null;

    function exitMessage(message, actions = [], hideAfter = 0) {
        setStatus(message);
        clearTimeout(exitNoticeTimer);
        if (!exitNotice) {
            exitNotice = document.createElement('div');
            exitNotice.style.cssText = 'position:fixed;top:15px;left:50%;transform:translateX(-50%);z-index:2147483645;background:#211c16;border:1px solid #c9a15b;border-radius:5px;color:#e8d7b2;padding:10px 14px;max-width:90vw;box-shadow:0 2px 10px #000;font:12px Arial,sans-serif';
            document.body.appendChild(exitNotice);
        }
        exitNotice.replaceChildren();
        const text = document.createElement('div');
        text.textContent = 'AS: ' + message;
        exitNotice.appendChild(text);
        for (const [label,action] of actions) {
            const b = document.createElement('button');
            b.type='button'; b.textContent=label;
            b.style.cssText='margin:7px 5px 0 0;padding:4px 8px;background:#382d20;border:1px solid #80633d;color:#e8d7b2;cursor:pointer;border-radius:3px';
            b.addEventListener('click',action);
            exitNotice.appendChild(b);
        }
        exitNotice.hidden=false;
        if(hideAfter) exitNoticeTimer=setTimeout(()=>{if(exitNotice)exitNotice.hidden=true;},hideAfter);
    }
    function storeExitRecord(previous,target,source) {
        if (!isValidExitBuild(previous) || !isValidExitBuild(target) || !sameExitCharacter()) return false;
        const record = {version:1,previous,target,source,at:Date.now()};
        try {
            localStorage.setItem(EXIT_RESTORE_KEY,JSON.stringify(record));
            if (localStorage.getItem(EXIT_RESTORE_KEY)!==JSON.stringify(record)) return false;
            exitRecord=record;
            return true;
        } catch (_) { return false; }
    }
    function removeExitRecord() {
        try {
            localStorage.removeItem(EXIT_RESTORE_KEY);
            if(localStorage.getItem(EXIT_RESTORE_KEY)!==null) return false;
            exitRecord=null;
            return true;
        } catch (_) { return false; }
    }
    function exitBuildExists(id) {
        try {
            return isValidExitBuild(id) && !!window.Engine?.buildsManager?.getBuildsCommons?.()?.checkBuildExist(id);
        } catch(_) { return false; }
    }
    // Korzystamy z oryginalnego zapytania gry, bez omijania ograniczeń serwera.
    function requestExitBuild(id) {
        if (!sameExitCharacter() || window.Engine?.battle?.show || !exitBuildExists(id)) return false;
        if (currentBuildId()===id) return true;
        try {
            const R=window.Engine.buildsManager.getBuildsRequests();
            if(typeof R?.setCurrentBuildId!=='function')return false;
            traceExit('request-build',{id});
            R.setCurrentBuildId(id);
            return true;
        } catch (error) { traceExit('request-error',{id,message:String(error?.message||error)});return false; }
    }
    async function waitForExitCondition(test, timeout=EXIT_WAIT_MS) {
        const until=Date.now()+timeout;
        do {
            if(!sameExitCharacter()) return false;
            try { if(test()) return true; } catch (_) {}
            if(Date.now()>=until)break;
            await exitDelay(100);
        } while(true);
        return false;
    }
    async function switchExitBuild(id) {
        if(!requestExitBuild(id))return false;
        const ok=await waitForExitCondition(()=>currentBuildId()===id);
        traceExit(ok?'confirmed-build':'build-timeout',{id});
        return ok;
    }
    function restoreActions() {
        return [
            ['Przywróć zestaw',()=>void restoreExitBuild()],
            ['Pomiń przywracanie',()=>{
                if(exitPhase==='restoring'||exitPhase==='preparing')return;
                if(!window.confirm('Zrezygnować z przywrócenia poprzedniego zestawu?'))return;
                if(removeExitRecord()){exitPhase='idle';exitMessage('Przywracanie pominięte.',[],4000);}
            }]
        ];
    }
    async function restoreExitBuild() {
        if(!exitRecord || exitPhase==='restoring' || exitPhase==='preparing' || !sameExitCharacter())return;
        exitPhase='restoring';
        const previous=exitRecord.previous;
        traceExit('restore-start',{previous,target:exitRecord.target,source:exitRecord.source});
        exitMessage('Przywracam '+getBuildLabel(previous)+'…');
        // Nie przełączamy zestawu w walce i nie usuwamy zapisu przed potwierdzeniem.
        const ready=await waitForExitCondition(()=>!window.Engine?.battle?.show &&
            isValidExitBuild(currentBuildId()) && exitBuildExists(previous),12000);
        const ok=ready && (currentBuildId()===previous || await switchExitBuild(previous));
        if(ok && removeExitRecord()) {
            exitPhase='idle';
            lastBuildRequest={id:null,at:0};
            clearPvPTarget();
            traceExit('restore-confirmed',{previous});
            exitMessage('Przywrócono '+getBuildLabel(previous)+'.',[],3500);
        } else {
            exitPhase='recovery';
            exitMessage('Nie udało się potwierdzić przywrócenia EQ. Zapis zachowany.',restoreActions());
        }
    }
    function logoutButtonFrom(target) {
        const element=target instanceof Element?target:target?.parentElement;
        // Relogger: kliknięcie awatara kolejnej postaci jest osobną ścieżką wyjścia.
        const avatar=element?.closest?.('.relogger__characters .relogger__one-character');
        if(avatar)return avatar;
        const button=element?.closest?.('.button.small.red,button,a,[role="button"],.menu-item');
        if(!button)return null;
        const label=(button.querySelector('.label')?.textContent ?? button.textContent ?? '').trim().toLocaleLowerCase('pl');
        const title=(button.getAttribute?.('aria-label')||button.getAttribute?.('title')||'').trim().toLocaleLowerCase('pl');
        return ['wyloguj','wyloguj postać','przeloguj','przeloguj postać'].includes(label) ||
            ['wyloguj','wyloguj postać','przeloguj','przeloguj postać'].includes(title)?button:null;
    }
    function exitButtonKind(button) {
        return button?.matches?.('.relogger__one-character')?'relogger':'button';
    }
    async function prepareLogout(button,clicked) {
        const source=exitButtonKind(button);
        traceExit('prepare-button',{source,target:config.logoutBuild,exists:exitBuildExists(config.logoutBuild),battle:!!window.Engine?.battle?.show});
        if(!sameExitCharacter() || !exitBuildExists(config.logoutBuild) || window.Engine?.battle?.show){
            exitMessage('Nie można zmienić EQ przed wylogowaniem (walka lub niedostępny zestaw).',[],6000);
            return;
        }
        exitPhase='preparing';
        const target=config.logoutBuild;
        exitMessage('Przygotowuję '+getBuildLabel(target)+' na wylogowanie…');
        // Nie zapisuj zestawu w trakcie poprzedniej automatycznej zmiany.
        const settled=await waitForExitCondition(()=>isValidExitBuild(currentBuildId()) &&
            (!lastBuildRequest.id || currentBuildId()===lastBuildRequest.id ||
                Date.now()-lastBuildRequest.at>=BUILD_RETRY_MS),2500);
        if(!settled || !sameExitCharacter() || window.Engine?.battle?.show || !button.isConnected) {
            exitPhase='idle';
            exitMessage('Nie udało się przygotować wylogowania. Kliknij Wyloguj ponownie.',[],6000);
            return;
        }
        const previous=currentBuildId();
        if(!storeExitRecord(previous,target,source)) {
            exitPhase='idle';
            exitMessage('Nie udało się zapisać poprzedniego EQ. Wylogowanie zatrzymane.',[],6000);
            return;
        }
        const ok=await switchExitBuild(target);
        if(!ok || !sameExitCharacter() || window.Engine?.battle?.show){
            exitPhase='recovery';
            exitMessage('Nie potwierdzono zmiany EQ albo zamknięto menu. Wylogowanie zatrzymane.',restoreActions());
            return;
        }
        exitPhase='departing';
        if(!button.isConnected){
            traceExit('exit-control-detached',{source,target});
            exitMessage('EQ potwierdzone. Otwórz menu i ponownie wybierz wylogowanie/przelogowanie.',restoreActions());
            return;
        }
        traceExit('logout-replay',{source,target});
        exitMessage('EQ potwierdzone. Wylogowuję/przelogowuję…');
        replayLogout=true;
        try {
            (clicked?.isConnected && button.contains(clicked) && typeof clicked.click==='function' ? clicked : button).click();
        } catch (_) {
            exitPhase='recovery';
            exitMessage('Nie udało się wylogować. Możesz przywrócić EQ.',restoreActions());
        } finally { replayLogout=false; }
        // Jeśli gra otworzyła potwierdzenie lub anulowano wylogowanie, nie
        // nadpisujemy poprzedniego zapisu i nie przywracamy EQ za plecami gracza.
        setTimeout(()=>{
            if(exitPhase==='departing' && sameExitCharacter() && exitRecord) {
                exitMessage('Jeśli anulowano wylogowanie, przywróć poprzedni EQ.',restoreActions());
            }
        },10000);
    }
    function installExitHooks() {
        let pressedLogout=null;
        let suppressClickUntil=0;
        const directlyBound=new WeakSet();
        function findButton(e) {
            for(const node of e.composedPath?.()||[]) {
                const b=logoutButtonFrom(node);
                if(b)return b;
            }
            return logoutButtonFrom(e.target)||logoutButtonFrom(e.currentTarget);
        }
        function rememberPointer(e) {
            if(e.button!==undefined && e.button!==0)return;
            const button=findButton(e);
            pressedLogout=button?{button,pointerId:e.pointerId}:null;
            // Relogger może reagować już na pointerdown. Wstrzymaj je do
            // pointerup/click, ale tylko przy faktycznie włączonym przełączaniu.
            if(button && exitButtonKind(button)==='relogger' && !replayLogout &&
                config.logoutOnButton && isValidExitBuild(config.logoutBuild) &&
                !(exitPhase==='departing' && exitRecord && currentBuildId()===exitRecord.target)){
                e.preventDefault();e.stopImmediatePropagation();
            }
        }
        function catchLogout(e) {
            if(replayLogout || (typeof e.button==='number' && e.button!==0))return;
            const button=findButton(e);
            if(!button)return;
            if(e.type==='pointerup'){
                if(pressedLogout?.button!==button || pressedLogout.pointerId!==e.pointerId)return;
                pressedLogout=null;
            }
            const pointerClick=e.type==='click' && Date.now()<suppressClickUntil;
            if(pointerClick){
                e.preventDefault();e.stopImmediatePropagation();
                return;
            }
            if(exitPhase==='departing' && exitRecord && currentBuildId()===exitRecord.target)return;
            if(!exitBusy() && (!config.logoutOnButton || !isValidExitBuild(config.logoutBuild)))return;
            // Silnik może wywołać syntetyczne zdarzenie click niepochodzące
            // wprost od użytkownika (isTrusted=false, button może być undefined).
            e.preventDefault();e.stopImmediatePropagation();
            if(e.type==='pointerup')suppressClickUntil=Date.now()+700;
            traceExit('logout-event',{type:e.type,trusted:!!e.isTrusted,source:exitButtonKind(button)});
            if(exitBusy()){
                if(exitPhase!=='preparing' && exitPhase!=='restoring')
                    exitMessage('Najpierw przywróć zapisany zestaw EQ.',restoreActions());
                return;
            }
            void prepareLogout(button,e.target);
        }
        function bindDirect(root) {
            if(!root || root.nodeType!==1)return;
            const candidates=[];
            const selector='.button.small.red,.relogger__characters .relogger__one-character';
            if(root.matches?.(selector))candidates.push(root);
            for(const node of root.querySelectorAll?.(selector)||[])candidates.push(node);
            for(const button of candidates){
                if(directlyBound.has(button) || !logoutButtonFrom(button))continue;
                directlyBound.add(button);
                button.addEventListener('pointerdown',rememberPointer,true);
                button.addEventListener('pointerup',catchLogout,true);
                button.addEventListener('click',catchLogout,true);
                traceExit('logout-button-bound',{source:exitButtonKind(button)});
            }
        }
        // Capture w trzech miejscach, także na natywnym przycisku.
        // Observer dotyczy tylko nowo dodanych elementów, nie przebudowuje UI.
        for(const target of [window,document]){
            target.addEventListener('pointerdown',rememberPointer,true);
            target.addEventListener('pointerup',catchLogout,true);
            target.addEventListener('click',catchLogout,true);
        }
        bindDirect(document.body);
        const observer=new MutationObserver(records=>{
            for(const record of records)for(const node of record.addedNodes)bindDirect(node);
        });
        observer.observe(document.body,{childList:true,subtree:true});
        window.addEventListener('keydown',e=>{
            if(e.key==='F5'||((e.ctrlKey||e.metaKey)&&String(e.key).toLowerCase()==='r')) lastReloadKeyAt=Date.now();
        },true);
        function attemptClose(event) {
            if(!config.logoutOnClose || exitBusy() || !sameExitCharacter() || event.persisted)return;
            if(lastReloadKeyAt && Date.now()-lastReloadKeyAt<2000){
                traceExit('close-skip-reload',{type:event.type});return;
            }
            const previous=currentBuildId(),target=config.logoutBuild;
            if(window.Engine?.battle?.show || !exitBuildExists(target)||!isValidExitBuild(previous)||previous===target){
                traceExit('close-skip',{type:event.type,target,battle:!!window.Engine?.battle?.show});return;
            }
            if(lastBuildRequest.id && previous!==lastBuildRequest.id && Date.now()-lastBuildRequest.at<BUILD_RETRY_MS){
                traceExit('close-skip-pending',{type:event.type});return;
            }
            if(!storeExitRecord(previous,target,event.type)){
                traceExit('close-storage-failed',{type:event.type});return;
            }
            exitPhase='departing';
            traceExit('close-attempt',{type:event.type,previous,target});
            requestExitBuild(target);
            // Jeśli nawigację anulowano i wciąż jesteśmy na tej samej stronie,
            // przywróć zapis. Przy faktycznym zamknięciu timer już nie zadziała.
            if(event.type==='beforeunload')setTimeout(()=>{
                if(exitPhase==='departing' && exitRecord?.source==='beforeunload'&&sameExitCharacter())
                    void restoreExitBuild();
            },3500);
        }
        // beforeunload wcześniej niż pagehide; zawsze tylko jedna próba.
        // Nie wyświetlamy dialogu potwierdzenia zamknięcia przeglądarki.
        window.addEventListener('beforeunload',attemptClose,true);
        window.addEventListener('pagehide',attemptClose,true);
        window.addEventListener('pageshow',e=>{
            if(e.persisted && exitRecord)void restoreExitBuild();
        });
        traceExit('hooks-ready',{button:config.logoutOnButton,close:config.logoutOnClose,target:config.logoutBuild});
        if(exitRecord)void restoreExitBuild();
    }

    function applyGroupBuild() {
        if (exitBusy()) return false;
        try {
            const party = getPartyInfo();
            wasInParty = party.inParty;
            if (!config.enabled || window.Engine?.battle?.show) return false;
            const groupBuild = Number(config.groupBuild);
            const useGroup = party.inParty && party.onMap && groupBuild >= 1 && groupBuild <= 9;
            if (useGroup && !groupOverrideActive) {
                prePartyBuild = pendingRestoreBuild ?? currentBuildId();
                if (prePartyBuild == null) return false;
                pendingRestoreBuild = null;
                groupOverrideActive = true;
                clearPvPTarget();
            } else if (!useGroup && groupOverrideActive) {
                groupOverrideActive = false;
                pendingRestoreBuild = prePartyBuild;
                prePartyBuild = null;
                clearPvPTarget();
            }
            const desired = useGroup ? groupBuild : pendingRestoreBuild;
            if (desired == null) return false;
            // Nie uznawaj powrotu za zakonczony, gdy poprzednia zmiana nadal oczekuje.
            if (lastBuildRequest.id != null && currentBuildId() !== lastBuildRequest.id && Date.now() - lastBuildRequest.at < BUILD_RETRY_MS) return false;
            if (currentBuildId() === desired) {
                if (!useGroup) pendingRestoreBuild = null;
                return true;
            }
            const success = setBuildDirect(desired, useGroup ? 'group' : 'restore-after-party');
            if (success) setStatus((useGroup ? 'GRUPA — ' : 'Przywracanie UM sprzed grupy — ') + getBuildLabel(desired));
            return success;
        } catch (e) {
            console.error('[AutoSkill PvP] Błąd buildu grupowego:',e);
            return false;
        }
    }

    // Stan grupy monitorujemy także przy wyłączonej automatyzacji,
    // aby nie zgubić momentu opuszczenia grupy.
    const partyBuildTimer = setInterval(() => {
        const party = getPartyInfo();
        if (party.inParty || wasInParty || groupOverrideActive || pendingRestoreBuild != null) applyGroupBuild();
    }, PARTY_CHECK_INTERVAL);

    // =====================================================
    // ZMIANA ZESTAWU PvP — CENTRALNE ZABEZPIECZENIA
    // =====================================================

    function changeBuild(id, playerData, confirmedBattle = false) {
        if (exitBusy()) return false;
        id = Number(id);

        try {
            if (!Number.isInteger(id) || id < 1 || id > 9) {
                setStatus("Nieprawidłowe ID zestawu.");
                return false;
            }

            // Tryb grupowy ma pierwszeństwo nad PvP.
            if (getPartyInfo().inParty) {
                applyGroupBuild();

                setStatus(
                    "Jesteś w grupie — aktywny jest tryb buildu grupowego."
                );

                return false;
            }

            if (!confirmedBattle && !canAutoSwitchForPvP()) {
                setStatus(
                    "Zmiana zablokowana — brak aktywnego PvP."
                );
                return false;
            }

            if (playerData && isFriendlyPlayer(playerData)) {
                setStatus(
                    "Zmiana zablokowana — gracz jest znajomym lub sojusznikiem."
                );
                return false;
            }

            if (isPartyBlocked()) {
                const party = getPartyInfo();

                setStatus(
                    "Zmiana zablokowana — grupa (" + party.count + "/10)."
                );
                return false;
            }

            if (Number(config.groupBuild) === id && id > 0) {
                setStatus('Zestaw PvP wskazuje build grupowy — wybierz inny zestaw dla tej profesji.');
                return false;
            }

            // Nowy cel PvP ma pierwszeństwo przed nieaktualnym powrotem po grupie.
            if (pendingRestoreBuild != null || wasInParty) return false;
            const success = setBuildDirect(id, "pvp");
            if (success) {
                setStatus("Zmiana zestawu: " + getBuildLabel(id) + ".");
            }

            return success;

        } catch (e) {
            console.error("[AutoSkill PvP] Błąd zmiany zestawu:", e);
            setStatus("Błąd zmiany zestawu. Sprawdź konsolę.");
            return false;
        }
    }

    // =====================================================
    // WYKRYWANIE PRZECIWNIKA
    // =====================================================

    function opponentDetected(professionValue, nick, playerData, confirmedBattle = false) {
        if (exitBusy()) return false;
        if (!config.enabled) return;
        if (pendingRestoreBuild != null || (wasInParty && !getPartyInfo().inParty)) { applyGroupBuild(); return; }
        if (!confirmedBattle && (window.Engine?.battle?.show || Date.now() < battleTargetLockUntil)) return;
        if (!confirmedBattle) {
            const id = String(normalizePlayerData(playerData).id ?? "");
            const live = (window.Engine?.others?.getDrawableList?.() || []).find(p => p?.isPlayer && String(p.d?.id ?? "") === id);
            if (!id || !live) { clearPvPTarget(); return; }
        }

        // Jeśli jesteśmy w grupie, nie dobieramy buildu przeciwnika.
        // Build grupowy ma zawsze pierwszeństwo.
        if (getPartyInfo().inParty) {
            applyGroupBuild();
            return;
        }

        if (!confirmedBattle && !canAutoSwitchForPvP()) return;

        if (playerData && isFriendlyPlayer(playerData)) {
            setStatus(
                (nick ? nick + " — " : "") +
                "znajomy / sojusznik. Zmiana zestawu zablokowana."
            );
            return;
        }

        const profession = getProfession(professionValue);

        if (!profession) {
            setStatus("Nie rozpoznano profesji gracza.");
            return;
        }

        const set = Number(config.mappings[profession] || 1);

        if (isPartyBlocked()) {
            const party = getPartyInfo();

            setStatus(
                "Wykryto " + (nick ? nick + " — " : "") +
                profession + ". Zmiana zablokowana — grupa " +
                party.count + "/10."
            );
            return;
        }

        setStatus(
            (nick ? nick + " — " : "") +
            profession + " → " + getBuildLabel(set)
        );


        changeBuild(set, playerData, confirmedBattle);
    }

    // =====================================================
    // WYKRYWANIE GRACZY W PROMIENIU 2 PÓL
    // =====================================================

    function checkNearbyPlayers() {
        if (exitBusy()) return false;
        try {
            if (!config.enabled) { clearPvPTarget(); return; }
            if (pendingRestoreBuild != null || (wasInParty && !getPartyInfo().inParty)) { applyGroupBuild(); clearPvPTarget(); return; }
            if (!window.Engine?.battle?.show && Date.now() >= battleTargetLockUntil) confirmedFightKey = null;

            // W grupie nie skanujemy przeciwników do zmiany buildu PvP.
            if (getPartyInfo().inParty) {
                applyGroupBuild();
                clearPvPTarget();
                return;
            }

            if (!canAutoSwitchForPvP()) {
                clearPvPTarget();
                return;
            }

            const Engine = window.Engine;

            if (!Engine?.hero?.d) return;
            if (Engine.battle?.show || Date.now() < battleTargetLockUntil) {
                return;
            }

            const myX = Number(Engine.hero.d.x);
            const myY = Number(Engine.hero.d.y);

            if (!Number.isFinite(myX) || !Number.isFinite(myY)) return;

            const players = Engine.others?.getDrawableList?.() || [];

            const onMap = players
                .filter(p =>
                    p &&
                    p.isPlayer &&
                    typeof p.getProf === "function" &&
                    typeof p.getNick === "function"
                )
                .map(function (p) {
                    const x = Number(p.d?.x);
                    const y = Number(p.d?.y);

                    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

                    const distance = Math.abs(myX - x) + Math.abs(myY - y);
                    const profession = getProfession(p.getProf());
                    const nick = p.getNick();

                    if (!profession || !nick) return null;

                    return {
                        id: String(p.d?.id ?? nick),
                        nick,
                        profession,
                        distance,
                        playerData: p.d || p
                    };
                })
                .filter(Boolean)
                .sort((a, b) => a.distance - b.distance);

            // Nie przełączaj umiejętności od samego widoku wroga na drugim końcu mapy.
            // Po E2/PvP często zostają widoczne postacie, które nie są celem walki.
            const mapEnemies = onMap.filter(p => !isFriendlyPlayer(p.playerData));
            // Jeden przeciwnik na calej mapie: zmien od razu, bez limitu dystansu.
            // Wielu przeciwnikow: wybierz najblizszego w promieniu 4 pol.
            const soloEnemy = mapEnemies.length === 1;
            const radius = soloEnemy ? Infinity : CROWDED_DETECTION_RADIUS;
            const candidates = mapEnemies.filter(p => p.distance <= radius);
            if (!candidates.length) {
                clearPvPTarget();
                return;
            }
            const target = candidates[0];
            // Przy rownej odleglosci nie wybieraj losowo celu/profesji.
            if (candidates.length > 1 && candidates[1].distance === target.distance) {
                clearPvPTarget();
                setStatus('Kilku przeciwnikow rownie blisko — czekam na pewny cel.');
                return;
            }
            const targetKey = target.id + ":" + target.profession;

            if (targetKey !== pvpTargetKey) {
                pvpTargetKey = targetKey;
                pvpTargetStableSince = Date.now();
                lastNearbyPlayer = null;
                if (!soloEnemy || lastBuildRequest.id != null) return;
            }
            if ((!soloEnemy || lastBuildRequest.id != null) && Date.now() - pvpTargetStableSince < PVP_TARGET_STABILITY_MS) return;

            // Ponów, jeśli gra nie zastosowała poprzedniego zestawu.
            const desiredBuild = Number(config.mappings[target.profession] || 1);
            if (targetKey === lastNearbyPlayer && currentBuildId() === desiredBuild) return;

            lastNearbyPlayer = targetKey;


            setStatus(
                "W pobliżu: " + target.nick +
                " (" + target.distance + " pól) — " +
                target.profession
            );

            opponentDetected(
                target.profession,
                target.nick,
                target.playerData
            );

        } catch (e) {
            console.error("[AutoSkill PvP] Błąd skanowania mapy:", e);
        }
    }

    const proximityTimer = setInterval(
        checkNearbyPlayers,
        DETECTION_INTERVAL
    );

    // =====================================================
    // ATAK WYCHODZĄCY: KLAWISZ X
    // =====================================================

    function installXHook() {
        const hero = window.Engine?.hero;

        if (!hero || typeof hero.atackNearPlayer !== "function") return false;
        if (hero.atackNearPlayer.__autoSkillPvP) return true;

        const original = hero.atackNearPlayer;

        function wrappedAttack() {
            try {
                if (config.enabled && canAutoSwitchForPvP()) {
                    if (getPartyInfo().inParty) {
                        applyGroupBuild();
                    } else {
                        const players =
                            window.Engine?.others?.getDrawableList?.() || [];

                        const targets = players.filter(p =>
                            p.isPlayer &&
                            p.getProf?.() &&
                            p.getNick?.()
                        );

                        if (targets.length === 1) {
                            const target = targets[0];

                            opponentDetected(
                                target.getProf(),
                                target.getNick(),
                                target.d || target
                            );
                        }
                    }
                }
            } catch (e) {
                console.error("[AutoSkill PvP] Błąd hooka X:", e);
            }

            return original.apply(this, arguments);
        }

        wrappedAttack.__autoSkillPvP = true;
        wrappedAttack.__autoSkillPvPOriginal = original;

        hero.atackNearPlayer = wrappedAttack;

        return true;
    }

    const xHookTimer = setInterval(function () {
        if (installXHook()) clearInterval(xHookTimer);
    }, 500);

    setTimeout(() => clearInterval(xHookTimer), 60000);

    // =====================================================
    // ATAK WYCHODZĄCY: MENU „ATAKUJ”
    // =====================================================

    document.addEventListener("click", function (e) {
        const item = e.target.closest(".menu-item");

        if (!item || item.textContent.trim() !== "Atakuj") return;
        if (!config.enabled) return;

        if (getPartyInfo().inParty) {
            applyGroupBuild();
            return;
        }

        if (!canAutoSwitchForPvP()) return;

        const menu = item.closest(".popup-menu");

        const nick = menu
            ?.querySelector(".popup-menu__header")
            ?.textContent.trim();

        if (!nick) {
            setStatus("Nie udało się odczytać nicku przeciwnika.");
            return;
        }

        const list = window.Engine?.others?.getDrawableList?.() || [];

        const player = list.find(p =>
            p.isPlayer && p.getNick?.() === nick
        );

        if (!player) {
            setStatus("Nie znaleziono danych gracza: " + nick);
            return;
        }

        opponentDetected(
            player.getProf?.(),
            nick,
            player.d || player
        );
    }, true);

    // =====================================================
    // ATAK PRZYCHODZĄCY
    // =====================================================

    function installIncomingHook() {
        const battle = window.Engine?.battle;

        if (!battle || typeof battle.updateData !== "function") return false;
        if (battle.updateData.__autoSkillPvP) return true;

        const originalUpdateData = battle.updateData;

        function wrappedUpdateData(r, i, a) {
            if (exitBusy()) return originalUpdateData.call(this, r, i, a);
            try {
                if (
                    config.enabled &&
                    getPartyInfo().inParty
                ) {
                    applyGroupBuild();
                } else if (
                    config.enabled &&
                    r &&
                    r.w &&
                    r.myteam != null
                ) {
                    const myId = String(
                        window.Engine?.hero?.d?.id ?? ""
                    );

                    const myTeam = Number(r.myteam);

                    const enemies = Object.entries(r.w)
                        .filter(([id, warrior]) => {
                            if (String(id) === myId) return false;
                            if (Number(warrior.team) === myTeam) return false;
                            if (!getProfession(warrior.prof)) return false;

                            const other =
                                window.Engine?.others?.getById?.(id);

                            // Wymagaj potwierdzenia, ze przeciwnik jest graczem.
                            // Bez tego E2/mob moglby wymusic build PvP.
                            if (!other || other.isPlayer !== true) return false;

                            return true;
                        });

                    // Nie wybieraj losowego uczestnika walki grupowej.
                    // Automatyczny dobór profesji tylko przy jednym wrogu.
                    if (enemies.length === 1) {
                        battleTargetLockUntil = Date.now() + BATTLE_TARGET_LOCK_MS;
                        const [enemyId, enemy] = enemies[0];

                        const other =
                            window.Engine?.others?.getById?.(enemyId);

                        const nick =
                            enemy.name ||
                            other?.getNick?.() ||
                            "";

                        const playerData = {
                            ...(other?.d || {}),
                            ...enemy,
                            id: enemyId,
                            clan: enemy.clan || other?.d?.clan
                        };


                        if (confirmedFightKey !== String(enemyId)) {
                        confirmedFightKey = String(enemyId);
                        opponentDetected(
                            enemy.prof,
                            nick,
                            playerData,
                            true
                        );
                        }
                    } else if (enemies.length > 1) {
                        battleTargetLockUntil = Date.now() + BATTLE_TARGET_LOCK_MS;
                        setStatus('Walka z wieloma przeciwnikami — nie zgaduję zestawu.');
                    }
                }
            } catch (e) {
                console.error("[AutoSkill PvP] Błąd wykrywania ataku:", e);
            }

            return originalUpdateData.call(this, r, i, a);
        }

        wrappedUpdateData.__autoSkillPvP = true;
        wrappedUpdateData.__autoSkillPvPOriginal = originalUpdateData;

        battle.updateData = wrappedUpdateData;

        return true;
    }

    const incomingHookTimer = setInterval(function () {
        if (installIncomingHook()) clearInterval(incomingHookTimer);
    }, 500);

    setTimeout(() => clearInterval(incomingHookTimer), 60000);

    // =====================================================
    // PUBLICZNE API
    // =====================================================

    window.AutoSkillPvP = {
        opponentDetected,
        changeBuild,
        setBuildDirect,
        applyGroupBuild,
        installIncomingHook,
        checkNearbyPlayers,
        getPartyInfo,
        getBuildNames,
        getLogoutStatus: () => ({phase:exitPhase,record:exitRecord?{...exitRecord}:null,current:currentBuildId(),
            button:config.logoutOnButton,close:config.logoutOnClose,target:config.logoutBuild,
            targetExists:exitBuildExists(config.logoutBuild),trace:exitTrace.slice()}),
        restoreLogoutBuild: restoreExitBuild,
        refreshBuildOptions,
        canAutoSwitchForPvP,
        isFriendlyPlayer,
        getPvPMapType,

        showWidget: () => setASVisible(true),
        hideWidget: () => setASVisible(false),
        getConfig: function () {
            return JSON.parse(JSON.stringify(config));
        }
    };

    window.__FROST_REAPER_MANAGER__?.refresh?.();
    save();






    setStatus(
        config.enabled
            ? "Automatyzacja aktywna. Oczekiwanie na aktywne PvP..."
            : "Automatyzacja wyłączona."
    );

    installExitHooks();
    // Jeśli skrypt startuje, gdy postać już jest w grupie.
    applyGroupBuild();

    } // koniec startAutoSkillPvP

})();