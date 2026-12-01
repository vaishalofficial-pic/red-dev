<script>
    import { onMount, onDestroy } from 'svelte';
    import MoneyHud from './components/MoneyHud.svelte';
    import Compass from './components/Compass.svelte';
    import MinimapCluster from './components/MinimapCluster.svelte';
    import VehicleMenu from './components/VehicleMenu.svelte';
    import SettingsMenu from './components/SettingsMenu.svelte';
    import {
        hudState,
        moneyStore,
        displayStore,
        hiddenStore,
        localesStore,
        configStore,
        customLayoutsStore,
        viewportStore,
        settingsMenuStore,
        HEX_RE,
        nuiPost,
        applyDisplayVars,
        applyPresetClasses,
        setHiddenList,
        iconColor,
        topRightStyleStr,
        updateLocalClockNow,
        hudDrag
    } from './stores/hud.js';

    let moneyUpdateTimer = null;
    let clockTimer = null;

    function setQuickDisplay(key, val) {
        displayStore.update(d => {
            const next = { ...d, [key]: val };
            applyDisplayVars(next);
            return next;
        });
    }

    function setQuickHex(ck, val) {
        let v = String(val || '').trim();
        if (v && !v.startsWith('#')) v = '#' + v;
        if (!HEX_RE.test(v)) return;
        displayStore.update(d => {
            const next = { ...d, colors: { ...(d.colors || {}), [ck]: v.toLowerCase() } };
            applyDisplayVars(next);
            return next;
        });
    }

    function handleMessage({ data }) {
        if (!data || !data.action) return;
        const a = data.action;

        if (a === 'setLocales') {
            localesStore.set(data.locales || {});
        } else if (a === 'setConfig') {
            const b = data.badges || {};
            configStore.update(c => ({
                ...c,
                allowMap: data.allowMap === true,
                allowColors: data.allowColors === true,
                allowFeatures: data.allowFeatures !== false,
                featuresAvail: (data.features && !Array.isArray(data.features)) ? data.features : c.featuresAvail,
                iconColors: data.iconColors || c.iconColors,
                voiceEnabled: data.voiceEnabled === true,
                deadeyeEnabled: data.deadeyeEnabled === true,
                bondEnabled: data.bondEnabled === true,
                horseNeedsEnabled: data.horseNeedsEnabled === true,
                clockEnabled: b.clock === true,
                compassEnabled: b.compass === true,
                ammoEnabled: b.ammo === true,
                weaponEnabled: b.weapon === true,
                wellfedEnabled: b.wellfed === true,
                horseInjuryEnabled: b.horseinjury === true,
                playerIdEnabled: b.playerid !== false,
                jobEnabled: b.job !== false,
                gangEnabled: b.gang !== false,
                vehicleEnabled: b.vehicle !== false,
                vehicleSpeedUnit: data.vehicleSpeedUnit || c.vehicleSpeedUnit,
                horseInjuredBelow: data.horseInjuredBelow ?? c.horseInjuredBelow,
                clock24h: data.clock24h === true,
                localTimeFormat: data.localTimeFormat || c.localTimeFormat,
                ringCriticalAt: data.ringCriticalAt ?? c.ringCriticalAt,
                hudElements: data.hudElements || c.hudElements,
                limits: data.limits ? { ...c.limits, ...data.limits } : c.limits
            }));
        } else if (a === 'hudtick') {
            hudState.update(s => ({
                ...s,
                show: data.show !== undefined ? !!data.show : s.show,
                health: data.health ?? s.health,
                healthCore: data.healthCore ?? s.healthCore,
                healthBoosted: !!data.healthBoosted,
                stamina: data.stamina ?? s.stamina,
                staminaCore: data.staminaCore ?? s.staminaCore,
                staminaBoosted: !!data.staminaBoosted,
                deadeye: data.deadeye ?? s.deadeye,
                hunger: data.hunger ?? s.hunger,
                thirst: data.thirst ?? s.thirst,
                cleanliness: data.cleanliness ?? s.cleanliness,
                stress: data.stress ?? s.stress,
                temp: data.temp ?? s.temp,
                tempStatus: data.tempStatus !== undefined ? data.tempStatus : s.tempStatus,
                talking: !!data.talking,
                youhavemail: !!data.youhavemail,
                outlawstatus: data.outlawstatus ?? s.outlawstatus,
                onHorse: data.onHorse !== undefined ? !!data.onHorse : s.onHorse,
                nearHorse: data.nearHorse !== undefined ? !!data.nearHorse : s.nearHorse,
                horsehealth: data.horsehealth ?? s.horsehealth,
                horsehealthCore: data.horsehealthCore ?? s.horsehealthCore,
                horsehealthBoosted: !!data.horsehealthBoosted,
                horsestamina: data.horsestamina ?? s.horsestamina,
                horsestaminaCore: data.horsestaminaCore ?? s.horsestaminaCore,
                horsestaminaBoosted: !!data.horsestaminaBoosted,
                horseclean: data.horseclean ?? s.horseclean,
                horsebond: data.horsebond ?? s.horsebond,
                horsehunger: data.horsehunger !== undefined ? data.horsehunger : s.horsehunger,
                horsethirst: data.horsethirst !== undefined ? data.horsethirst : s.horsethirst,
                wellfed: !!data.wellfed,
                inVehicle: data.inVehicle !== undefined ? !!data.inVehicle : s.inVehicle,
                mountType: data.mountType !== undefined ? data.mountType : s.mountType,
                mountName: data.mountName !== undefined ? data.mountName : s.mountName,
                vehHasInventory: data.vehHasInventory !== undefined ? !!data.vehHasInventory : s.vehHasInventory,
                vehHealth: data.vehHealth ?? s.vehHealth,
                vehSpeed: data.vehSpeed ?? s.vehSpeed,
                vehAltitude: data.vehAltitude ?? s.vehAltitude,
                vehSeat: data.vehSeat !== undefined ? data.vehSeat : s.vehSeat,
                vehSeats: data.vehSeats ?? s.vehSeats,
                vehSeatList: Array.isArray(data.vehSeatList) ? data.vehSeatList : (data.inVehicle === false ? [] : s.vehSeatList),
                vehDoors: Array.isArray(data.vehDoors) ? data.vehDoors : (data.inVehicle === false ? [] : s.vehDoors),
                vehHasDoors: data.vehHasDoors !== undefined ? !!data.vehHasDoors : s.vehHasDoors,
                vehHasLights: data.vehHasLights !== undefined ? !!data.vehHasLights : s.vehHasLights,
                vehLightsOn: data.vehLightsOn !== undefined ? !!data.vehLightsOn : s.vehLightsOn,
                vehBraked: data.vehBraked !== undefined ? !!data.vehBraked : s.vehBraked,
                vehLocked: data.vehLocked !== undefined ? !!data.vehLocked : s.vehLocked,
                playerId: data.playerId !== undefined ? data.playerId : s.playerId,
                jobLabel: data.jobLabel !== undefined ? data.jobLabel : s.jobLabel,
                jobGrade: data.jobGrade !== undefined ? data.jobGrade : s.jobGrade,
                jobDuty: !!data.jobDuty,
                gangLabel: data.gangLabel !== undefined ? data.gangLabel : s.gangLabel,
                gangGrade: data.gangGrade !== undefined ? data.gangGrade : s.gangGrade,
                mapMode: data.mapMode ?? s.mapMode,
                heading: data.heading !== undefined ? Number(data.heading) : s.heading
            }));
            moneyStore.update(m => ({
                ...m,
                hudVisible: data.show !== undefined ? !!data.show : m.hudVisible,
                cash: data.cash !== undefined ? data.cash : m.cash,
                bank: data.bank !== undefined ? data.bank : m.bank,
            }));
        } else if (a === 'vehicleMenu') {
            hudState.update(s => ({ ...s, vehMenuOpen: !!data.open }));
        } else if (a === 'combat') {
            hudState.update(s => ({
                ...s,
                combat: {
                    armed: !!data.armed,
                    clip: data.clip ?? 0,
                    reserve: data.reserve ?? 0,
                    condition: data.condition ?? null
                }
            }));
        } else if (a === 'compass') {
            if (data.heading !== undefined) {
                hudState.update(s => ({ ...s, heading: Number(data.heading) }));
            }
        } else if (a === 'toggleEditMode') {
            hudDrag.toggleEditMode(!!data.enabled);
        } else if (a === 'applyPreset' && data.preset) {
            const p = data.preset;
            applyPresetClasses(p);
            setHiddenList(p.hidden);
            applyDisplayVars(p.display);
            if (data.clearCustom) hudDrag.clearStatLayout();
        } else if (a === 'openPresetMenu') {
            const p = data.preset || {};
            displayStore.update(cur => {
                const disp = { ...cur, ...(p.display || {}) };
                disp.colors = (disp.colors && !Array.isArray(disp.colors)) ? { ...disp.colors } : {};
                settingsMenuStore.set({
                    open: true,
                    preset: {
                        size: p.size || 'medium',
                        align: p.align || 'bottom-center',
                        orientation: p.orientation || 'horizontal',
                        offsetX: p.offsetX || 0,
                        offsetY: p.offsetY || 0,
                        hidden: { ...(p.hidden || {}) },
                        display: disp
                    }
                });
                return cur;
            });
        } else if (a === 'closePresetMenu') {
            settingsMenuStore.update(m => ({ ...m, open: false }));
        } else if (a === 'resetPositions') {
            hudDrag.resetToDefaults();
        } else if (a === 'show') {
            moneyStore.update(m => ({
                ...m,
                cash: data.cash ?? m.cash,
                bank: data.bank ?? m.bank,
                bloodmoney: data.bloodmoney ?? m.bloodmoney,
                showCash: data.type === 'cash' ? true : m.showCash,
                showBank: data.type === 'bank' ? true : m.showBank,
                showBloodmoney: data.type === 'bloodmoney' ? true : m.showBloodmoney
            }));
            setTimeout(() => {
                moneyStore.update(m => ({
                    ...m,
                    showCash: data.type === 'cash' ? false : m.showCash,
                    showBank: data.type === 'bank' ? false : m.showBank,
                    showBloodmoney: data.type === 'bloodmoney' ? false : m.showBloodmoney
                }));
            }, 3500);
        } else if (a === 'update') {
            clearTimeout(moneyUpdateTimer);
            moneyStore.update(m => ({
                ...m,
                cash: data.cash ?? m.cash,
                bank: data.bank ?? m.bank,
                bloodmoney: data.bloodmoney ?? m.bloodmoney,
                amount: data.amount ?? 0,
                minus: !!data.minus,
                showUpdate: true,
                showCash: data.type === 'cash' ? true : m.showCash,
                showBank: data.type === 'bank' ? true : m.showBank,
                showBloodmoney: data.type === 'bloodmoney' ? true : m.showBloodmoney
            }));
            moneyUpdateTimer = setTimeout(() => {
                moneyStore.update(m => ({
                    ...m,
                    showUpdate: false,
                    showCash: false,
                    showBank: false,
                    showBloodmoney: false
                }));
            }, 3500);
        }
    }

    function handleResize() {
        viewportStore.set({ w: window.innerWidth, h: window.innerHeight });
    }

    onMount(() => {
        updateLocalClockNow();
        clockTimer = setInterval(updateLocalClockNow, 15000);
        hudDrag.init();
        window.addEventListener('message', handleMessage);
        window.addEventListener('resize', handleResize);
        nuiPost('nuiReady');
    });

    onDestroy(() => {
        clearInterval(clockTimer);
        clearTimeout(moneyUpdateTimer);
        hudDrag.destroy();
        window.removeEventListener('message', handleMessage);
        window.removeEventListener('resize', handleResize);
    });

    $: s = $hudState;
    $: d = $displayStore;
    $: h = $hiddenStore;
    $: cfg = $configStore;
    $: loc = $localesStore;
    $: editMode = s.editMode;
    $: showPct = d.showPct !== false;

    $: visClock = cfg.clockEnabled && !h.clock && (editMode || !!s.localClockText);
    $: visPlayerId = cfg.playerIdEnabled && !h.playerid && (editMode || s.playerId !== null);
    $: visJob = cfg.jobEnabled && !h.job && (editMode || !!s.jobLabel);
    $: visGang = cfg.gangEnabled && !h.gang && (editMode || (!!s.gangLabel && s.gangLabel !== 'none'));

    $: jobText = s.jobLabel ? (s.jobGrade ? `${s.jobLabel} · ${s.jobGrade}` : s.jobLabel) : '--';
    $: gangText = (s.gangLabel && s.gangLabel !== 'none') ? (s.gangGrade ? `${s.gangLabel} · ${s.gangGrade}` : s.gangLabel) : '--';
</script>

<div id="main-container">
    <MoneyHud />

    <div id="ui-container">
        {#if editMode}
            <div id="edit-bar">
                <span class="edit-bar-hint">
                    <i class="fa-solid fa-up-down-left-right"></i>
                    {loc.edit_bar_hint || 'Drag & resize elements · ENTER to save · ESC to cancel unsaved changes'}
                </span>
                <div class="edit-bar-actions">
                    <label class="edit-bar-ctrl" title="HUD Opacity">
                        <span>HUD</span>
                        <input type="range" min="30" max="100" step="5" value={d.opacity} on:input={(e) => setQuickDisplay('opacity', Number(e.currentTarget.value))}>
                    </label>
                    <label class="edit-bar-ctrl" title="Compass Opacity">
                        <span>Compass</span>
                        <input type="range" min="0" max="100" step="5" value={d.compassOpacity ?? 100} on:input={(e) => setQuickDisplay('compassOpacity', Number(e.currentTarget.value))}>
                    </label>
                    <label class="edit-bar-ctrl" title="HUD Background Hex">
                        <span>BG</span>
                        <input type="text" class="edit-bar-hex" maxlength="7" spellcheck="false" placeholder="#0A0908" value={(d.colors?.['bg.normal'] || '#0a0908').toUpperCase()} on:input={(e) => setQuickHex('bg.normal', e.currentTarget.value)}>
                    </label>
                    <label class="edit-bar-ctrl" title="HUD Text Hex">
                        <span>Text</span>
                        <input type="text" class="edit-bar-hex" maxlength="7" spellcheck="false" placeholder="#EFEAE0" value={(d.colors?.['text.normal'] || '#efeae0').toUpperCase()} on:input={(e) => setQuickHex('text.normal', e.currentTarget.value)}>
                    </label>
                    <label class="edit-bar-ctrl" title="Compass Hex">
                        <span>Compass</span>
                        <input type="text" class="edit-bar-hex" maxlength="7" spellcheck="false" placeholder="#FFFFFF" value={(d.colors?.['compass.normal'] || '#ffffff').toUpperCase()} on:input={(e) => setQuickHex('compass.normal', e.currentTarget.value)}>
                    </label>
                    <button class="wood-btn muted small" id="edit-reset-btn" on:click={() => hudDrag.resetToDefaults()}>{loc.edit_reset || 'Reset to Server Default'}</button>
                    <button class="wood-btn muted small" id="edit-cancel-btn" on:click={() => hudDrag.cancelEdits()}>{loc.edit_cancel || 'Cancel'}</button>
                    <button class="wood-btn small" id="edit-save-btn" on:click={() => hudDrag.saveEdits()}>{loc.edit_save || 'Save'}</button>
                </div>
            </div>
        {/if}

        {#if s.show || editMode}
            <div id="playerHud" class:no-pct={!showPct} class="map-mode-{s.mapMode}">
                <Compass />

                {#if visClock}
                    <div id="top-clock" class="meta-chip draggable-element" class:edit-mode={editMode} data-element="clock" style={topRightStyleStr('clock', d, $customLayoutsStore, $viewportStore, `color:${iconColor('clock', false, d, cfg)}`)}>
                        {#if editMode}<div class="drag-handle">{loc.clock_local_label || loc.clock_label || 'Local Time'}</div><div class="resize-handle"></div>{/if}
                        <i class="fa-regular fa-clock"></i>
                        <span class="meta-val">{s.localClockText}</span>
                        {#if s.localTzLabel}<span class="meta-tz">{s.localTzLabel}</span>{/if}
                    </div>
                {/if}

                {#if visPlayerId}
                    <div id="top-playerid" class="meta-chip draggable-element" class:edit-mode={editMode} data-element="playerid" style={topRightStyleStr('playerid', d, $customLayoutsStore, $viewportStore, `color:${iconColor('playerid', false, d, cfg)}`)}>
                        {#if editMode}<div class="drag-handle">{loc.playerid_label || 'Player ID'}</div><div class="resize-handle"></div>{/if}
                        <i class="fa-solid fa-id-badge"></i>
                        <span class="meta-val">ID {s.playerId ?? '--'}</span>
                    </div>
                {/if}

                {#if visJob}
                    <div id="top-job" class="meta-chip draggable-element" class:job-onduty={s.jobDuty} class:edit-mode={editMode} data-element="job" style={topRightStyleStr('job', d, $customLayoutsStore, $viewportStore, `color:${iconColor('job', s.jobDuty, d, cfg)}`)}>
                        {#if editMode}<div class="drag-handle">{loc.job_label || 'Job'}</div><div class="resize-handle"></div>{/if}
                        <i class="fa-solid fa-briefcase"></i>
                        <span class="meta-val">{jobText}</span>
                        {#if s.jobDuty}<span class="duty-dot"></span>{/if}
                    </div>
                {/if}

                {#if visGang}
                    <div id="top-gang" class="meta-chip draggable-element" class:edit-mode={editMode} data-element="gang" style={topRightStyleStr('gang', d, $customLayoutsStore, $viewportStore, `color:${iconColor('gang', false, d, cfg)}`)}>
                        {#if editMode}<div class="drag-handle">{loc.gang_label || 'Gang'}</div><div class="resize-handle"></div>{/if}
                        <i class="fa-solid fa-users"></i>
                        <span class="meta-val">{gangText}</span>
                    </div>
                {/if}

                <MinimapCluster />
                <VehicleMenu />
            </div>
        {/if}
    </div>

    <SettingsMenu />
</div>
