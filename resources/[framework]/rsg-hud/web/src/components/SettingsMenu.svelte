<script>
    import { onMount, onDestroy, tick } from 'svelte';
    import {
        settingsMenuStore,
        localesStore,
        configStore,
        displayStore,
        viewportStore,
        RING_DEFAULTS,
        PALETTES,
        DEFAULT_COLORS,
        HEX_RE,
        safeStorage,
        nuiPost,
        applyDisplayVars,
        applyPresetClasses,
        setHiddenList
    } from '../stores/hud.js';

    const SETTINGS_POS_KEY = 'hudSettingsPos';
    const SHARE_PREFIX = 'RSGHUD1:';
    const b64encode = (str) => btoa(Array.from(new TextEncoder().encode(str), b => String.fromCharCode(b)).join(''));
    const b64decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
    const clampNum = (v, lo, hi, def) => { v = Number(v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : def; };

    const SETTINGS_TABS = [
        { key: 'layout', icon: 'fa-table-cells' },
        { key: 'icons', icon: 'fa-eye' },
        { key: 'features', icon: 'fa-toggle-on', needs: 'allowFeatures' },
        { key: 'display', icon: 'fa-sliders' },
        { key: 'map', icon: 'fa-compass', needs: 'allowMap' },
        { key: 'colors', icon: 'fa-palette', needs: 'allowColors' }
    ];

    const FEATURE_GROUPS = [
        { label: 'feat_group_alerts', items: [
            { key: 'lowNeeds', icon: 'fa-utensils', label: 'feat_low_needs', desc: 'feat_low_needs_desc' },
            { key: 'stressWarn', icon: 'fa-brain', label: 'feat_stress_warn', desc: 'feat_stress_warn_desc' },
            { key: 'tempWarn', icon: 'fa-temperature-half', label: 'feat_temp_warn', desc: 'feat_temp_warn_desc' },
            { key: 'wellFedNotice', icon: 'fa-bowl-food', label: 'feat_wellfed_notice', desc: 'feat_wellfed_notice_desc' }
        ] },
        { label: 'feat_group_sounds', items: [
            { key: 'warningSound', icon: 'fa-volume-high', label: 'feat_warning_sound', desc: 'feat_warning_sound_desc' },
            { key: 'heartbeat', icon: 'fa-heart-pulse', label: 'feat_heartbeat', desc: 'feat_heartbeat_desc' },
            { key: 'painSound', icon: 'fa-face-grimace', label: 'feat_pain_sound', desc: 'feat_pain_sound_desc' }
        ] },
        { label: 'feat_group_effects', items: [
            { key: 'stressShake', icon: 'fa-wave-square', label: 'feat_stress_shake', desc: 'feat_stress_shake_desc' },
            { key: 'flies', icon: 'fa-bug', label: 'feat_flies', desc: 'feat_flies_desc' },
            { key: 'damageFx', icon: 'fa-burst', label: 'feat_damage_fx', desc: 'feat_damage_fx_desc' }
        ] }
    ];

    const COLOR_ICONS = [
        { key: 'health', label: 'health_label', icon: 'fa-heart-pulse' }, { key: 'stamina', label: 'stamina_label', icon: 'fa-bolt' },
        { key: 'deadeye', label: 'deadeye_label', icon: 'fa-eye', needs: 'deadeyeEnabled' }, { key: 'hunger', label: 'hunger_label', icon: 'fa-drumstick-bite' },
        { key: 'thirst', label: 'thirst_label', icon: 'fa-droplet' }, { key: 'cleanliness', label: 'clean_label', icon: 'fa-pump-soap' },
        { key: 'stress', label: 'stress_label', icon: 'fa-brain' }, { key: 'temp', label: 'temp_label', icon: 'fa-temperature-half' },
        { key: 'voice', label: 'voice_label', icon: 'fa-microphone', needs: 'voiceEnabled' }, { key: 'mail', label: 'mail_label', icon: 'fa-envelope' },
        { key: 'outlaw', label: 'outlaw_label', icon: 'fa-mask' }, { key: 'horse_health', label: 'horse_health_label', icon: 'fa-heart' },
        { key: 'horse_stamina', label: 'horse_stamina_label', icon: 'fa-bolt' }, { key: 'horse_clean', label: 'horse_clean_label', icon: 'fa-pump-soap' },
        { key: 'horse_bond', label: 'horse_bond_label', icon: 'fa-handshake-angle', needs: 'bondEnabled' },
        { key: 'horse_hunger', label: 'horse_hunger_label', icon: 'fa-wheat-awn', needs: 'horseNeedsEnabled' },
        { key: 'horse_thirst', label: 'horse_thirst_label', icon: 'fa-droplet', needs: 'horseNeedsEnabled' },
        { key: 'compass', label: 'compass_label', icon: 'fa-compass', needs: 'compassEnabled' },
        { key: 'clock', label: 'clock_label', icon: 'fa-clock', needs: 'clockEnabled' },
        { key: 'playerid', label: 'playerid_label', icon: 'fa-id-badge', needs: 'playerIdEnabled' },
        { key: 'job', label: 'job_label', icon: 'fa-briefcase', needs: 'jobEnabled' },
        { key: 'gang', label: 'gang_label', icon: 'fa-users', needs: 'gangEnabled' },
        { key: 'money', label: 'money_hud_label', icon: 'fa-money-bill' },
        { key: 'ammo', label: 'ammo_label', icon: 'fa-bullseye', needs: 'ammoEnabled' },
        { key: 'weapon', label: 'weapon_label', icon: 'fa-gun', needs: 'weaponEnabled' },
        { key: 'wellfed', label: 'wellfed_label', icon: 'fa-utensils', needs: 'wellfedEnabled' },
        { key: 'horseinjury', label: 'horse_injury_label', icon: 'fa-kit-medical', needs: 'horseInjuryEnabled' },
        { key: 'wagon_health', label: 'wagon_health_label', icon: 'fa-shield-halved', needs: 'vehicleEnabled' },
        { key: 'vehicle_info', label: 'vehicle_info_label', icon: 'fa-chair', needs: 'vehicleEnabled' }
    ];

    const HIDEABLE = [
        { key: 'health', label: 'health_label' }, { key: 'stamina', label: 'stamina_label' }, { key: 'deadeye', label: 'deadeye_label', needs: 'deadeyeEnabled' },
        { key: 'hunger', label: 'hunger_label' }, { key: 'thirst', label: 'thirst_label' }, { key: 'cleanliness', label: 'clean_label' },
        { key: 'stress', label: 'stress_label' }, { key: 'temp', label: 'temp_label' }, { key: 'voice', label: 'voice_label', needs: 'voiceEnabled' },
        { key: 'mail', label: 'mail_label' }, { key: 'outlaw', label: 'outlaw_label' }, { key: 'horse', label: 'horse_health_label' },
        { key: 'horsebond', label: 'horse_bond_label', needs: 'bondEnabled' }, { key: 'horsehunger', label: 'horse_hunger_label', needs: 'horseNeedsEnabled' },
        { key: 'horsethirst', label: 'horse_thirst_label', needs: 'horseNeedsEnabled' },
        { key: 'clock', label: 'clock_label', needs: 'clockEnabled' }, { key: 'compass', label: 'compass_label', needs: 'compassEnabled' },
        { key: 'playerid', label: 'playerid_label', needs: 'playerIdEnabled' }, { key: 'job', label: 'job_label', needs: 'jobEnabled' }, { key: 'gang', label: 'gang_label', needs: 'gangEnabled' },
        { key: 'ammo', label: 'ammo_label', needs: 'ammoEnabled' }, { key: 'weapon', label: 'weapon_label', needs: 'weaponEnabled' },
        { key: 'wellfed', label: 'wellfed_label', needs: 'wellfedEnabled' }, { key: 'horseinjury', label: 'horse_injury_label', needs: 'horseInjuryEnabled' },
        { key: 'wagon_health', label: 'wagon_health_label', needs: 'vehicleEnabled' },
        { key: 'vehicle_info', label: 'vehicle_info_label', needs: 'vehicleEnabled' }
    ];

    const sizes = ['small', 'medium', 'large'];
    const shapes = [
        { key: 'square', label: 'Square', icon: 'fa-square' },
        { key: 'rounded', label: 'Rounded', icon: 'fa-square-full' },
        { key: 'sharp', label: 'Sharp', icon: 'fa-vector-square' },
        { key: 'circle', label: 'Circle', icon: 'fa-circle' }
    ];
    const shapeKeys = shapes.map(s => s.key);
    const aligns = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];
    const orientations = ['horizontal', 'vertical'];
    const mapModes = [{ key: 'off', icon: 'fa-ban' }, { key: 'map', icon: 'fa-map' }, { key: 'compass', icon: 'fa-compass' }];
    const mapRows = [{ key: 'mapFoot', label: 'set_map_foot', icon: 'fa-person-walking' }, { key: 'mapMount', label: 'set_map_mount', icon: 'fa-horse' }];
    const sliders = [{ key: 'opacity', label: 'set_opacity' }, { key: 'compassOpacity', label: 'set_compass_opacity' }, { key: 'scale', label: 'set_scale' }, { key: 'ringWarn', label: 'set_ring_warn' }, { key: 'ringBad', label: 'set_ring_bad' }];
    const ringKeys = ['good', 'warn', 'bad'];
    const palettes = [
        { key: 'default', colors: Object.values(PALETTES.default) },
        { key: 'redgreen', colors: Object.values(PALETTES.redgreen) },
        { key: 'blueyellow', colors: Object.values(PALETTES.blueyellow) }
    ];

    let tab = 'layout';
    let shareCode = '';
    let importText = '';
    let shareMsg = '';
    let shareError = false;
    let pressed = null;
    let bumpX = false;
    let bumpY = false;
    let bumpTimers = {};
    let moving = false;
    let sliding = false;
    let resetDone = false;
    let resetTimer = null;
    let panelEl;
    let shareOutEl;

    const savedPos = safeStorage.get(SETTINGS_POS_KEY);
    let pos = (typeof savedPos.x === 'number' && typeof savedPos.y === 'number') ? { x: savedPos.x, y: savedPos.y } : null;

    $: menu = $settingsMenuStore;
    $: open = menu.open;
    $: preset = menu.preset || { size: 'medium', align: 'bottom-left', orientation: 'horizontal', offsetX: 0, offsetY: 0, hidden: {}, display: $displayStore };
    $: d = preset.display || $displayStore;
    $: cfg = $configStore;
    $: loc = $localesStore;
    $: tabs = SETTINGS_TABS.filter(tb => !tb.needs || cfg[tb.needs]);
    $: if (!tabs.some(tb => tb.key === tab)) tab = 'layout';
    $: colorList = COLOR_ICONS.filter(k => !k.needs || cfg[k.needs]);
    $: hideableList = HIDEABLE.filter(k => !k.needs || cfg[k.needs]);
    $: featureGroups = FEATURE_GROUPS.map(g => ({ ...g, items: g.items.filter(i => cfg.featuresAvail?.[i.key]) })).filter(g => g.items.length);
    $: hudIsOn = d.hudOn !== false;

    $: vpInfo = (() => {
        const w = $viewportStore.w || window.innerWidth;
        const h = $viewportStore.h || window.innerHeight;
        const r = w / Math.max(1, h);
        const wsMode = d.widescreenMode || 'auto';
        const ws = wsMode === 'on' ? true : wsMode === 'off' ? false : r >= 2.05;
        return { w, h, ratio: r.toFixed(2), widescreen: ws };
    })();

    const t = (key, fb) => loc[key] || fb;
    const stripEmoji = (s) => String(s).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').trim();
    const fmt = (v) => { v = Math.round(v || 0); return (v > 0 ? '+' : '') + v + 'px'; };

    function updatePreset(fn) {
        settingsMenuStore.update(m => {
            const nextPreset = fn(m.preset);
            return { ...m, preset: nextPreset };
        });
    }

    function pick(k, v) {
        updatePreset(p => {
            const next = { ...p, [k]: v };
            applyPresetClasses(next);
            return next;
        });
    }

    function setDisplay(k, v) {
        updatePreset(p => {
            const nextDisp = { ...p.display, [k]: v };
            applyDisplayVars(nextDisp);
            return { ...p, display: nextDisp };
        });
    }

    function toggleDisplay(k) {
        setDisplay(k, !d[k]);
    }

    function toggleHidden(k) {
        updatePreset(p => {
            const nextHidden = { ...p.hidden };
            if (nextHidden[k]) delete nextHidden[k];
            else nextHidden[k] = true;
            setHiddenList(nextHidden);
            return { ...p, hidden: nextHidden };
        });
    }

    function setAllIcons(showAll) {
        updatePreset(p => {
            const nextHidden = {};
            if (!showAll) hideableList.forEach(k => { nextHidden[k.key] = true; });
            setHiddenList(nextHidden);
            return { ...p, hidden: nextHidden };
        });
    }

    function featureOn(k) {
        return !d.features || d.features[k] !== false;
    }

    function toggleFeature(k) {
        const nextFeatures = { ...(d.features || {}), [k]: !featureOn(k) };
        setDisplay('features', nextFeatures);
    }

    function setAllFeatures(on) {
        const nextFeatures = { ...(d.features || {}) };
        featureGroups.forEach(g => g.items.forEach(i => { nextFeatures[i.key] = on; }));
        setDisplay('features', nextFeatures);
    }

    function toggleHud() {
        setDisplay('hudOn', !hudIsOn);
    }

    function sliderBounds(key) {
        const lim = cfg.limits || {};
        if (key === 'opacity') return [lim.minOpacity || 30, 100, 5];
        if (key === 'compassOpacity') return [0, 100, 5];
        if (key === 'scale') return [lim.minScale || 70, lim.maxScale || 140, 5];
        if (key === 'ringWarn') return [Math.max(10, (d.ringBad ?? 25) + 5), 95, 5];
        if (key === 'ringBad') return [5, Math.min(90, (d.ringWarn ?? 50) - 5), 5];
        return [0, 100, 5];
    }

    function fillPct(key) {
        const [lo, hi] = sliderBounds(key);
        return ((Number(d[key] ?? lo) - lo) / Math.max(1, hi - lo)) * 100;
    }

    function stepDisplay(key, dir) {
        const [lo, hi, step] = sliderBounds(key);
        const cur = Number(d[key] ?? lo);
        setDisplay(key, Math.max(lo, Math.min(hi, cur + dir * step)));
    }

    function startSlide(e, key) {
        if (e.button !== 0) return;
        e.preventDefault();
        const el = e.currentTarget;
        const [lo, hi, step] = sliderBounds(key);
        const apply = (ev) => {
            const r = el.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width)));
            const val = Math.round((lo + frac * (hi - lo)) / step) * step;
            setDisplay(key, Math.max(lo, Math.min(hi, val)));
        };
        const up = () => {
            sliding = false;
            document.removeEventListener('mousemove', apply);
            document.removeEventListener('mouseup', up);
        };
        sliding = true;
        apply(e);
        document.addEventListener('mousemove', apply);
        document.addEventListener('mouseup', up);
    }

    function defaultColor(ck) {
        if (ck === 'bg.normal') return '#0a0908';
        if (ck === 'text.normal') return '#efeae0';
        if (ck === 'compass.normal') return '#ffffff';
        if (ck.startsWith('ring.')) {
            const pal = PALETTES[d.palette || 'default'] || RING_DEFAULTS;
            return pal[ck.slice(5)] || RING_DEFAULTS[ck.slice(5)] || '#ffffff';
        }
        const [elem, state] = ck.split('.');
        return cfg.iconColors?.[elem]?.[state] || DEFAULT_COLORS[state] || '#efeae0';
    }

    function colorOf(ck) {
        return d.colors?.[ck] || defaultColor(ck);
    }

    function isCustom(ck) {
        return !!(d.colors && d.colors[ck]);
    }

    function hasCustom(elem) {
        return isCustom(elem + '.normal') || isCustom(elem + '.alert');
    }

    function setColor(ck, hex) {
        const nextColors = { ...(d.colors || {}) };
        if (!hex) delete nextColors[ck];
        else nextColors[ck] = hex.toLowerCase();
        setDisplay('colors', nextColors);
    }

    function onHexInput(ck, val) {
        let v = String(val || '').trim();
        if (v && !v.startsWith('#')) v = '#' + v;
        if (HEX_RE.test(v)) setColor(ck, v);
    }

    function resetIconColors(elem) {
        const nextColors = { ...(d.colors || {}) };
        delete nextColors[elem + '.normal'];
        delete nextColors[elem + '.alert'];
        setDisplay('colors', nextColors);
    }

    function resetAllColors() {
        setDisplay('colors', {});
    }

    function flashBump(flag) {
        if (flag === 'X') bumpX = false; else bumpY = false;
        requestAnimationFrame(() => { if (flag === 'X') bumpX = true; else bumpY = true; });
        clearTimeout(bumpTimers[flag]);
        bumpTimers[flag] = setTimeout(() => { if (flag === 'X') bumpX = false; else bumpY = false; }, 180);
    }

    function nudge(dx, dy, big, key) {
        const step = big ? 20 : 4;
        const limX = Math.round(window.innerWidth * 0.9);
        const limY = Math.round(window.innerHeight * 0.9);
        updatePreset(p => {
            const next = {
                ...p,
                offsetX: Math.max(-limX, Math.min(limX, (p.offsetX || 0) + dx * step)),
                offsetY: Math.max(-limY, Math.min(limY, (p.offsetY || 0) + dy * step))
            };
            applyPresetClasses(next);
            return next;
        });
        if (key) pressed = key;
        flashBump(dx ? 'X' : 'Y');
    }

    function resetOffset() {
        updatePreset(p => {
            const next = { ...p, offsetX: 0, offsetY: 0 };
            applyPresetClasses(next);
            return next;
        });
    }

    function editIcons() {
        const payload = { ...preset, thenEdit: true };
        settingsMenuStore.update(m => ({ ...m, open: false }));
        pressed = null;
        nuiPost('savePreset', payload);
    }

    function resetPositions() {
        nuiPost('resetToDefault');
        updatePreset(p => {
            const nextDisp = { ...p.display, widescreenMode: 'auto' };
            const next = { ...p, offsetX: 0, offsetY: 0, display: nextDisp };
            applyDisplayVars(nextDisp);
            applyPresetClasses(next);
            return next;
        });
        resetDone = true;
        clearTimeout(resetTimer);
        resetTimer = setTimeout(() => { resetDone = false; }, 2500);
    }

    async function exportCode() {
        const data = { size: preset.size, align: preset.align, orientation: preset.orientation, offsetX: preset.offsetX || 0, offsetY: preset.offsetY || 0, hidden: preset.hidden, display: d };
        shareCode = SHARE_PREFIX + b64encode(JSON.stringify(data));
        shareError = false;
        shareMsg = '';
        await tick();
        if (shareOutEl) {
            shareOutEl.focus();
            shareOutEl.select();
            try { document.execCommand('copy'); } catch {}
            shareMsg = t('share_exported', 'Layout code ready, copy it and share it');
        }
    }

    function importCode() {
        const raw = importText.trim();
        try {
            if (!raw.startsWith(SHARE_PREFIX) || raw.length > 4000) throw new Error('prefix');
            const data = JSON.parse(b64decode(raw.slice(SHARE_PREFIX.length)));
            if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('shape');
            if (!sizes.includes(data.size) || !aligns.includes(data.align) || !orientations.includes(data.orientation)) throw new Error('enum');

            const known = new Set(HIDEABLE.map(k => k.key));
            const hidden = {};
            if (data.hidden && typeof data.hidden === 'object') {
                Object.keys(data.hidden).forEach(k => { if (known.has(k) && data.hidden[k] === true) hidden[k] = true; });
            }
            const src = (data.display && typeof data.display === 'object') ? data.display : {};
            const disp = { ...d };
            ['showPct', 'alwaysShow', 'voiceAlways', 'money'].forEach(k => { if (typeof src[k] === 'boolean') disp[k] = src[k]; });
            if (cfg.allowFeatures && src.features && typeof src.features === 'object' && !Array.isArray(src.features)) {
                const f = { ...(disp.features || {}) };
                FEATURE_GROUPS.forEach(g => g.items.forEach(i => { if (typeof src.features[i.key] === 'boolean') f[i.key] = src.features[i.key]; }));
                disp.features = f;
            }
            const lim = cfg.limits || {};
            disp.opacity = clampNum(src.opacity, lim.minOpacity || 30, 100, disp.opacity);
            disp.compassOpacity = clampNum(src.compassOpacity, 0, 100, disp.compassOpacity);
            disp.scale = clampNum(src.scale, lim.minScale || 70, lim.maxScale || 140, disp.scale);
            disp.ringBad = clampNum(src.ringBad, 5, 90, disp.ringBad);
            disp.ringWarn = clampNum(src.ringWarn, disp.ringBad + 5, 95, Math.max(disp.ringWarn, disp.ringBad + 5));
            if (cfg.allowMap) ['mapFoot', 'mapMount'].forEach(k => { if (['off', 'map', 'compass'].includes(src[k])) disp[k] = src[k]; });
            if (shapeKeys.includes(src.hudShape)) disp.hudShape = src.hudShape;
            if (cfg.allowColors) {
                if (PALETTES[src.palette]) disp.palette = src.palette;
                const colors = {};
                if (src.colors && typeof src.colors === 'object' && !Array.isArray(src.colors)) {
                    Object.keys(src.colors).slice(0, 128).forEach(k => {
                        if (/^[\w]+\.[A-Za-z]+$/.test(k) && k.length <= 32 && HEX_RE.test(src.colors[k])) colors[k] = String(src.colors[k]).toLowerCase();
                    });
                }
                disp.colors = colors;
            }

            const next = {
                ...preset,
                size: data.size,
                align: data.align,
                orientation: data.orientation,
                offsetX: clampNum(data.offsetX, -2000, 2000, 0),
                offsetY: clampNum(data.offsetY, -2000, 2000, 0),
                hidden,
                display: disp
            };
            settingsMenuStore.update(m => ({ ...m, preset: next }));
            applyPresetClasses(next);
            setHiddenList(hidden);
            applyDisplayVars(disp);
            importText = '';
            shareError = false;
            shareMsg = t('share_imported', 'Layout imported, press Apply to keep it');
        } catch {
            shareError = true;
            shareMsg = t('share_invalid', 'That layout code is not valid');
        }
    }

    function clampXY(x, y, w, h) {
        return { x: Math.round(Math.max(0, Math.min(x, window.innerWidth - w))), y: Math.round(Math.max(0, Math.min(y, window.innerHeight - h))) };
    }

    function clampPos() {
        if (!pos || !panelEl) return;
        const r = panelEl.getBoundingClientRect();
        pos = clampXY(pos.x, pos.y, r.width, r.height);
    }

    function startMove(e) {
        if (e.button !== 0 || e.target.closest('button') || !panelEl) return;
        e.preventDefault();
        const r = panelEl.getBoundingClientRect();
        const ox = e.clientX - r.left, oy = e.clientY - r.top;
        const move = (ev) => { pos = clampXY(ev.clientX - ox, ev.clientY - oy, r.width, r.height); };
        const up = () => {
            moving = false;
            document.removeEventListener('mousemove', move);
            document.removeEventListener('mouseup', up);
            if (pos) safeStorage.set(SETTINGS_POS_KEY, pos);
        };
        moving = true;
        pos = { x: Math.round(r.left), y: Math.round(r.top) };
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
    }

    function centerPanel(e) {
        if (e && e.target.closest('button')) return;
        pos = null;
        safeStorage.set(SETTINGS_POS_KEY, {});
    }

    function save() {
        if (sliding) return;
        const payload = { ...preset };
        settingsMenuStore.update(m => ({ ...m, open: false }));
        pressed = null;
        nuiPost('savePreset', payload);
    }

    function cancel() {
        settingsMenuStore.update(m => ({ ...m, open: false }));
        pressed = null;
        nuiPost('closePresetMenu');
    }

    const ARROWS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    function onKeyDown(e) {
        if (!open) return;
        if (e.key === 'Escape') return cancel();
        if (e.key === 'Enter') { if (e.target && e.target.tagName === 'INPUT') { e.target.blur(); return; } return save(); }
        const dir = ARROWS[e.key];
        if (!dir || tab !== 'layout') return;
        e.preventDefault();
        nudge(dir[0], dir[1], e.shiftKey, e.key);
    }
    function onKeyUp(e) { if (ARROWS[e.key]) pressed = null; }

    $: if (open) {
        shareCode = ''; importText = ''; shareMsg = ''; shareError = false; resetDone = false;
        tick().then(clampPos);
    }

    onMount(() => {
        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('keyup', onKeyUp);
        window.addEventListener('resize', clampPos);
    });
    onDestroy(() => {
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('resize', clampPos);
    });
</script>

<div id="preset-menu">
    {#if open}
        <div
            bind:this={panelEl}
            class="preset-panel settings-panel"
            class:moved={!!pos}
            class:moving={moving}
            style={pos ? `left: ${pos.x}px; top: ${pos.y}px` : ''}
        >
            <!-- svelte-ignore a11y-no-static-element-interactions -->
            <div class="preset-header settings-drag" on:mousedown={startMove} on:dblclick={centerPanel} title={t('set_drag_hint', 'Drag to move · double-click to centre')}>
                <span class="drag-grip"><i class="fa-solid fa-up-down-left-right"></i></span>
                <div class="preset-title">{t('settings_title', 'HUD Settings')}</div>
                <div class="preset-subtitle">{t('settings_subtitle', 'Customise your HUD')}</div>
                <button class="circle-btn preset-close" on:click={cancel}><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div class="ornament-divider"><span>&#10022;</span></div>

            <div class="settings-tabs">
                {#each tabs as tb (tb.key)}
                    <button class="settings-tab" class:active={tab === tb.key} on:click={() => tab = tb.key}>
                        <i class="fa-solid {tb.icon}"></i><span>{t('tab_' + tb.key, tb.key)}</span>
                    </button>
                {/each}
            </div>

            <div class="settings-body">
                {#if tab === 'layout'}
                    <div class="preset-section">
                        <div class="preset-label">{t('preset_size', 'Icon Size')}</div>
                        <div class="preset-options cols-3">
                            {#each sizes as sz}
                                <button class="preset-opt" class:active={preset.size === sz} on:click={() => pick('size', sz)}>
                                    <span class="size-dot dot-{sz}"></span>{t('preset_size_' + sz, sz)}
                                </button>
                            {/each}
                        </div>
                    </div>

                    <div class="preset-section">
                        <div class="preset-label">{t('preset_align', 'Position')}</div>
                        <div class="preset-screen">
                            {#each aligns as a}
                                <button class="screen-spot spot-{a}" class:active={preset.align === a} on:click={() => pick('align', a)} title={t('preset_align_' + a.replace('-', '_'), a)}>
                                    <span class="spot-bar {preset.orientation}"></span>
                                </button>
                            {/each}
                        </div>
                        <div class="preset-current">{t('preset_align_' + preset.align.replace('-', '_'), preset.align)}</div>
                    </div>

                    <div class="preset-section">
                        <div class="preset-label">{t('preset_orientation', 'Layout')}</div>
                        <div class="preset-options cols-2">
                            {#each orientations as o}
                                <button class="preset-opt" class:active={preset.orientation === o} on:click={() => pick('orientation', o)}>
                                    <i class="fa-solid {o === 'horizontal' ? 'fa-grip' : 'fa-grip-vertical'}"></i>{t('preset_orient_' + o, o)}
                                </button>
                            {/each}
                        </div>
                    </div>

                    <div class="preset-section">
                        <div class="preset-label">{t('set_widescreen', 'Widescreen Mode')}</div>
                        <div class="preset-options cols-3">
                            {#each ['auto', 'on', 'off'] as ws}
                                <button class="preset-opt" class:active={(d.widescreenMode || 'auto') === ws} on:click={() => setDisplay('widescreenMode', ws)}>
                                    {t('ws_' + ws, ws)}
                                </button>
                            {/each}
                        </div>
                        <div class="preset-current">{t('ws_detected', 'Detected')}: {vpInfo.w}&times;{vpInfo.h} ({vpInfo.ratio}) &middot; {t('ws_active', 'Active Layout')}: {vpInfo.widescreen ? t('ws_widescreen', 'Widescreen') : t('ws_standard', 'Standard (16:9)')}</div>
                    </div>

                    <div class="preset-section">
                        <div class="preset-label">{t('edge_offset', 'HUD Edge Offset')}</div>
                        <div class="offset-box">
                            <div class="arrow-pad">
                                <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                                <span class="key k-up" class:pressed={pressed === 'ArrowUp'} on:click={() => nudge(0, -1, false)}><i class="fa-solid fa-caret-up"></i></span>
                                <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                                <span class="key k-left" class:pressed={pressed === 'ArrowLeft'} on:click={() => nudge(-1, 0, false)}><i class="fa-solid fa-caret-left"></i></span>
                                <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                                <span class="key k-down" class:pressed={pressed === 'ArrowDown'} on:click={() => nudge(0, 1, false)}><i class="fa-solid fa-caret-down"></i></span>
                                <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                                <span class="key k-right" class:pressed={pressed === 'ArrowRight'} on:click={() => nudge(1, 0, false)}><i class="fa-solid fa-caret-right"></i></span>
                            </div>
                            <div class="offset-readout">
                                <div class="offset-val"><span>X</span><b class:bump={bumpX}>{fmt(preset.offsetX)}</b></div>
                                <div class="offset-val"><span>Y</span><b class:bump={bumpY}>{fmt(preset.offsetY)}</b></div>
                                <button class="wood-btn muted small" on:click={resetOffset} disabled={!preset.offsetX && !preset.offsetY}>{t('preset_offset_reset', 'Reset')}</button>
                            </div>
                        </div>
                        <div class="preset-current">{t('preset_offset_hint', 'Arrow keys to move · Shift for bigger steps')}</div>
                    </div>

                    <div class="preset-section">
                        <div class="preset-label">{t('set_share', 'Share Layout')}</div>
                        <div class="share-row">
                            <input class="cp-hex share-input" bind:this={shareOutEl} readonly value={shareCode} on:focus={(e) => e.currentTarget.select()}>
                            <button class="wood-btn muted small" on:click={exportCode}>{t('share_export', 'Export')}</button>
                        </div>
                        <div class="share-row">
                            <input class="cp-hex share-input" bind:value={importText} maxlength="4000" spellcheck="false" placeholder={t('share_paste', 'Paste a layout code')} on:keydown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); importCode(); } }}>
                            <button class="wood-btn small" on:click={importCode} disabled={!importText.trim()}>{t('share_import', 'Import')}</button>
                        </div>
                        {#if shareMsg}
                            <div class="preset-current share-msg" class:bad={shareError}>{shareMsg}</div>
                        {/if}
                    </div>
                {:else if tab === 'icons'}
                    <div class="preset-section">
                        <div class="preset-label">{t('preset_visibility', 'Show Icons')}</div>
                        <div class="bulk-row">
                            <button class="wood-btn muted small" on:click={() => setAllIcons(true)}><i class="fa-solid fa-eye"></i>&nbsp; {t('icons_show_all', 'Show All')}</button>
                            <button class="wood-btn muted small" on:click={() => setAllIcons(false)}><i class="fa-solid fa-eye-slash"></i>&nbsp; {t('icons_hide_all', 'Hide All')}</button>
                        </div>
                        <div class="preset-options cols-3">
                            {#each hideableList as k (k.key)}
                                <button class="preset-opt vis-opt" class:active={!preset.hidden[k.key]} on:click={() => toggleHidden(k.key)}>
                                    <i class="fa-solid {preset.hidden[k.key] ? 'fa-eye-slash' : 'fa-eye'}"></i>{stripEmoji(t(k.label, k.key))}
                                </button>
                            {/each}
                        </div>
                    </div>
                    <div class="preset-section">
                        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                        <div class="set-row" on:click={() => toggleDisplay('alwaysShow')}>
                            <span class="set-badge"><i class="fa-solid fa-thumbtack"></i></span>
                            <div class="set-text"><div class="set-name">{t('set_always_show', 'Always Show Icons')}</div><div class="set-desc">{t('set_always_show_desc', 'Keep icons on screen even when full')}</div></div>
                            <span class="switch" class:on={d.alwaysShow}><span class="knob"></span></span>
                        </div>
                    </div>
                    <div class="preset-section">
                        <div class="preset-label">{t('set_positions', 'Icon Positions')}</div>
                        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                        <div class="set-row" on:click={editIcons}>
                            <span class="set-badge"><i class="fa-solid fa-arrows-up-down-left-right"></i></span>
                            <div class="set-text"><div class="set-name">{t('set_edit', 'Drag & Resize Icons')}</div><div class="set-desc">{t('set_edit_desc', 'Saves, then lets you move each icon · ESC to finish')}</div></div>
                            <i class="fa-solid fa-chevron-right set-chev"></i>
                        </div>
                        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                        <div class="set-row" on:click={resetPositions}>
                            <span class="set-badge"><i class="fa-solid fa-rotate-left"></i></span>
                            <div class="set-text"><div class="set-name">{t('set_reset_pos', 'Reset Icon Positions')}</div><div class="set-desc" class:done={resetDone}>{resetDone ? t('set_reset_done', 'Positions reset') : t('reset_hud_desc', 'All HUD positions reset to default')}</div></div>
                        </div>
                    </div>
                {:else if tab === 'features'}
                    <div class="preset-section">
                        <div class="preset-label">{t('feat_group_general', 'General')}</div>
                        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                        <div class="set-row" on:click={toggleHud}>
                            <span class="set-badge"><i class="fa-solid fa-power-off"></i></span>
                            <div class="set-text"><div class="set-name">{t('feat_master', 'HUD Visible')}</div><div class="set-desc">{t('feat_master_desc', 'Turn the whole HUD on or off')}</div></div>
                            <span class="switch" class:on={hudIsOn}><span class="knob"></span></span>
                        </div>
                    </div>
                    <div class="bulk-row">
                        <button class="wood-btn muted small" on:click={() => setAllFeatures(true)}><i class="fa-solid fa-toggle-on"></i>&nbsp; {t('feat_all_on', 'All On')}</button>
                        <button class="wood-btn muted small" on:click={() => setAllFeatures(false)}><i class="fa-solid fa-toggle-off"></i>&nbsp; {t('feat_all_off', 'All Off')}</button>
                    </div>
                    {#each featureGroups as g (g.label)}
                        <div class="preset-section">
                            <div class="preset-label">{t(g.label, g.label)}</div>
                            {#each g.items as f (f.key)}
                                <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                                <div class="set-row" on:click={() => toggleFeature(f.key)}>
                                    <span class="set-badge"><i class="fa-solid {f.icon}"></i></span>
                                    <div class="set-text"><div class="set-name">{t(f.label, f.key)}</div><div class="set-desc">{t(f.desc, '')}</div></div>
                                    <span class="switch" class:on={featureOn(f.key)}><span class="knob"></span></span>
                                </div>
                            {/each}
                        </div>
                    {/each}
                {:else if tab === 'display'}
                    <div class="preset-section">
                        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                        <div class="set-row" on:click={() => toggleDisplay('showPct')}>
                            <span class="set-badge"><i class="fa-solid fa-percent"></i></span>
                            <div class="set-text"><div class="set-name">{t('set_show_pct', 'Show Percentages')}</div><div class="set-desc">{t('set_show_pct_desc', 'Values inside the circles')}</div></div>
                            <span class="switch" class:on={d.showPct}><span class="knob"></span></span>
                        </div>
                        {#if cfg.voiceEnabled}
                            <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                            <div class="set-row" on:click={() => toggleDisplay('voiceAlways')}>
                                <span class="set-badge"><i class="fa-solid fa-microphone"></i></span>
                                <div class="set-text"><div class="set-name">{t('set_voice_always', 'Voice Icon Always On')}</div><div class="set-desc">{t('set_voice_always_desc', 'Off = only while talking')}</div></div>
                                <span class="switch" class:on={d.voiceAlways}><span class="knob"></span></span>
                            </div>
                        {/if}
                        <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-static-element-interactions -->
                        <div class="set-row" on:click={() => toggleDisplay('money')}>
                            <span class="set-badge"><i class="fa-solid fa-money-bill"></i></span>
                            <div class="set-text"><div class="set-name">{t('set_money', 'Money Pop-ups')}</div><div class="set-desc">{t('set_money_desc', 'Cash, bloodmoney and bank changes')}</div></div>
                            <span class="switch" class:on={d.money}><span class="knob"></span></span>
                        </div>
                    </div>
                    {#each sliders as sl (sl.key)}
                        <div class="preset-section">
                            <div class="slider-head">
                                <span class="preset-label">{t(sl.label, sl.key)}</span>
                                <b class="set-val">{d[sl.key] ?? (sl.key === 'compassOpacity' ? 100 : 85)}%</b>
                            </div>
                            <div class="slider-wrap">
                                <button class="circle-btn small" on:click={() => stepDisplay(sl.key, -1)}><i class="fa-solid fa-minus"></i></button>
                                <!-- svelte-ignore a11y-no-static-element-interactions -->
                                <div class="slider" on:mousedown={(e) => startSlide(e, sl.key)}>
                                    <div class="slider-fill" style="width: {fillPct(sl.key)}%"></div>
                                    <div class="slider-knob" style="left: {fillPct(sl.key)}%"></div>
                                </div>
                                <button class="circle-btn small" on:click={() => stepDisplay(sl.key, 1)}><i class="fa-solid fa-plus"></i></button>
                            </div>
                        </div>
                    {/each}
                {:else if tab === 'map'}
                    {#each mapRows as m (m.key)}
                        <div class="preset-section">
                            <div class="preset-label"><i class="fa-solid {m.icon}"></i>&nbsp; {t(m.label, m.key)}</div>
                            <div class="preset-options cols-3">
                                {#each mapModes as mode (mode.key)}
                                    <button class="preset-opt" class:active={d[m.key] === mode.key} on:click={() => setDisplay(m.key, mode.key)}>
                                        <i class="fa-solid {mode.icon}"></i>{t('map_' + mode.key, mode.key)}
                                    </button>
                                {/each}
                            </div>
                        </div>
                    {/each}
                {:else if tab === 'colors'}
                    <div class="preset-section">
                        <div class="preset-label">{t('col_global', 'HUD Background Colour')}</div>
                        <div class="set-row static color-row">
                            <span class="set-badge" style="background: {colorOf('bg.normal')}"><i class="fa-solid fa-fill-drip"></i></span>
                            <div class="set-text">
                                <div class="set-name small">{t('col_global', 'HUD Background Colour')}</div>
                                <div class="set-desc">{t('col_global_desc', 'Changes the translucent background colour of all HUD elements')}</div>
                            </div>
                            <input class="cp-hex inline-hex" maxlength="7" spellcheck="false" value={colorOf('bg.normal').toUpperCase()} on:input={(e) => onHexInput('bg.normal', e.currentTarget.value)} placeholder="#0A0908">
                            <button class="circle-btn small" disabled={!isCustom('bg.normal')} on:click={() => setColor('bg.normal', null)}><i class="fa-solid fa-rotate-left"></i></button>
                        </div>
                        <div class="set-row static color-row">
                            <span class="set-badge" style="color: {colorOf('text.normal')}"><i class="fa-solid fa-font"></i></span>
                            <div class="set-text">
                                <div class="set-name small">{t('col_text', 'HUD Text Colour')}</div>
                                <div class="set-desc">{t('col_text_desc', 'Changes the text colour of Money, Time, ID, Job, Gang & values')}</div>
                            </div>
                            <input class="cp-hex inline-hex" maxlength="7" spellcheck="false" value={colorOf('text.normal').toUpperCase()} on:input={(e) => onHexInput('text.normal', e.currentTarget.value)} placeholder="#EFEAE0">
                            <button class="circle-btn small" disabled={!isCustom('text.normal')} on:click={() => setColor('text.normal', null)}><i class="fa-solid fa-rotate-left"></i></button>
                        </div>
                    </div>

                    <div class="preset-section">
                        <div class="preset-label">{t('set_palette', 'Colour Palette')}</div>
                        <div class="preset-options cols-3">
                            {#each palettes as p (p.key)}
                                <button class="preset-opt" class:active={(d.palette || 'default') === p.key} on:click={() => setDisplay('palette', p.key)}>
                                    <span class="pal-dots">
                                        {#each p.colors as c}
                                            <i style="background: {c}"></i>
                                        {/each}
                                    </span>{t('palette_' + p.key, p.key)}
                                </button>
                            {/each}
                        </div>
                    </div>

                    <div class="preset-section">
                        <div class="preset-label">{t('col_rings', 'Ring Colours')}</div>
                        <div class="set-row static">
                            <div class="ring-swatches">
                                {#each ringKeys as rk (rk)}
                                    <div class="ring-sw">
                                        <span class="sw-label">{t('col_' + rk, rk)}</span>
                                        <input class="cp-hex inline-hex small" maxlength="7" spellcheck="false" value={colorOf('ring.' + rk).toUpperCase()} on:input={(e) => onHexInput('ring.' + rk, e.currentTarget.value)} style="border-color: {colorOf('ring.' + rk)}">
                                    </div>
                                {/each}
                            </div>
                        </div>
                    </div>

                    <div class="preset-section">
                        <div class="preset-label">{t('col_icons', 'Icon Colours')}</div>
                        {#each colorList as ci (ci.key)}
                            <div class="set-row static color-row">
                                <span class="set-badge" style="color: {colorOf(ci.key + '.normal')}"><i class="fa-solid {ci.icon}"></i></span>
                                <div class="set-text"><div class="set-name small">{stripEmoji(t(ci.label, ci.key))}</div></div>
                                <div class="ring-sw">
                                    <span class="sw-label">{t('col_normal', 'Normal')}</span>
                                    <input class="cp-hex inline-hex small" maxlength="7" spellcheck="false" value={colorOf(ci.key + '.normal').toUpperCase()} on:input={(e) => onHexInput(ci.key + '.normal', e.currentTarget.value)} style="border-color: {colorOf(ci.key + '.normal')}">
                                </div>
                                <div class="ring-sw">
                                    <span class="sw-label">{t('col_alert', 'Alert')}</span>
                                    <input class="cp-hex inline-hex small" maxlength="7" spellcheck="false" value={colorOf(ci.key + '.alert').toUpperCase()} on:input={(e) => onHexInput(ci.key + '.alert', e.currentTarget.value)} style="border-color: {colorOf(ci.key + '.alert')}">
                                </div>
                                <button class="circle-btn small" disabled={!hasCustom(ci.key)} on:click={() => resetIconColors(ci.key)}><i class="fa-solid fa-rotate-left"></i></button>
                            </div>
                        {/each}
                    </div>
                    <button class="wood-btn muted full" on:click={resetAllColors} disabled={!Object.keys(d.colors || {}).length}>{t('col_reset_all', 'Reset All Colours')}</button>
                {/if}
            </div>

            <div class="preset-actions">
                <button class="wood-btn muted" on:click={cancel}>{t('preset_cancel', 'Cancel')}</button>
                <button class="wood-btn" on:click={save}>{t('preset_save', 'Apply')}</button>
            </div>
        </div>
    {/if}
</div>
