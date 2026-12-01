<script>
    import {
        hudState,
        displayStore,
        hiddenStore,
        localesStore,
        configStore,
        customLayoutsStore,
        viewportStore,
        nuiPost,
        clampPct,
        coreClip,
        iconColor,
        ringClass,
        coreStateClass,
        elemStyleStr
    } from '../stores/hud.js';

    function needStateClass(v, invert, boosted) {
        return coreStateClass(v, v, invert, boosted, $displayStore, $configStore);
    }

    function elemStyle(key) {
        return elemStyleStr(key, $displayStore, $configStore, $customLayoutsStore, $viewportStore);
    }

    function ic(key, alert) {
        return iconColor(key, alert, $displayStore, $configStore);
    }

    function rc(v, invert, boosted) {
        return ringClass(v, invert, boosted, $displayStore);
    }

    $: s = $hudState;
    $: d = $displayStore;
    $: h = $hiddenStore;
    $: cfg = $configStore;
    $: loc = $localesStore;
    $: ringBad = d.ringBad ?? 25;
    $: edit = s.editMode;
    $: always = d.alwaysShow;
    $: showPct = d.showPct !== false;

    $: tempNum = parseFloat(String(s.temp ?? ''));
    $: tempStatus = s.tempStatus || '';
    $: tempPct = Number.isFinite(tempNum) ? Math.max(8, Math.min(100, ((tempNum + 15) / 60) * 100)) : 50;
    $: tempIcon = tempStatus === 'cold' ? 'fa-snowflake' : (tempStatus === 'hot' ? 'fa-fire-flame-curved' : 'fa-temperature-half');
    $: tempColor = tempStatus === 'cold' ? '#58a8e6' : (tempStatus === 'hot' ? '#e85d3f' : ic('temp', false));
    $: isOutlaw = (s.outlawstatus || 0) > 0;
    $: mountedOrNear = s.onHorse || s.nearHorse;
    $: horseInjured = mountedOrNear && s.horsehealth <= (cfg.horseInjuredBelow ?? 25);

    $: conditionClass = (() => {
        const c = s.combat?.condition;
        if (c === null || c === undefined) return '';
        if (c <= ringBad) return 'cond-bad';
        if (c <= (d.ringWarn ?? 50)) return 'cond-warn';
        return 'cond-good';
    })();

    const elemOn = (key) => !h[key] && cfg.hudElements?.[key] !== false;
    const show = (key, needed) => !h[key] && (edit || always || needed);

    $: vis = {
        health: show('health', s.health < 100 || s.healthCore < 100 || s.healthBoosted),
        stamina: show('stamina', s.stamina < 100 || s.staminaCore < 100 || s.staminaBoosted),
        deadeye: cfg.deadeyeEnabled && show('deadeye', s.deadeye < 100),
        hunger: show('hunger', s.hunger < 100 || s.wellfed),
        thirst: show('thirst', s.thirst < 100 || s.wellfed),
        cleanliness: show('cleanliness', s.cleanliness < 100),
        stress: show('stress', s.stress > 0),
        temp: show('temp', tempStatus !== ''),
        voice: cfg.voiceEnabled && !h.voice && (edit || d.voiceAlways || s.talking),
        mail: !h.mail && (edit || s.youhavemail),
        outlaw: !h.outlaw && (edit || isOutlaw),
        horse: !h.horse && (edit || s.onHorse || (s.nearHorse && (always || s.horsehealth < 100 || s.horsestamina < 100 || s.horseclean < 100 || s.horsehealthCore < 100 || s.horsestaminaCore < 100 || s.horsehealthBoosted || s.horsestaminaBoosted))),
        horsebond: cfg.bondEnabled && !h.horsebond && (edit || s.onHorse || (s.nearHorse && always)),
        horsehunger: cfg.horseNeedsEnabled && !h.horsehunger && (edit || (mountedOrNear && (always || (s.horsehunger !== null && s.horsehunger < 100)))),
        horsethirst: cfg.horseNeedsEnabled && !h.horsethirst && (edit || (mountedOrNear && (always || (s.horsethirst !== null && s.horsethirst < 100)))),
        ammo: cfg.ammoEnabled && !h.ammo && (edit || s.combat?.armed),
        weapon: cfg.weaponEnabled && !h.weapon && (edit || (s.combat?.armed && s.combat?.condition !== null)),
        wellfed: cfg.wellfedEnabled && !h.wellfed && (edit || s.wellfed),
        horseinjury: cfg.horseInjuryEnabled && !h.horseinjury && (edit || horseInjured),
        wagon_health: cfg.vehicleEnabled && !h.wagon_health && (edit || (s.inVehicle && s.mountType !== 'horse'))
    };
</script>

<div id="minimap-cluster">
    {#if vis.health}
        <div class="stat-row draggable-element stat-circle stat-core {coreStateClass(s.health, s.healthCore, false, s.healthBoosted, d, cfg)}" class:edit-mode={edit} data-element="health" style={elemStyle('health')}>
            {#if edit}<div class="drag-handle">{loc.health_label || 'Health'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36">
                <circle class="ring-track" cx="18" cy="18" r="15.5" />
                <circle class="ring-fill {rc(s.health, false, s.healthBoosted)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.health)} 100" />
            </svg>
            <div class="stat-circle-inner">
                <span class="stat-icon core-glyph" style="color: {ic('health', s.healthCore <= ringBad)}">
                    <i class="fa-solid fa-heart core-bg"></i>
                    <i class="fa-solid fa-heart core-fg" style="clip-path: {coreClip(s.healthCore)}"></i>
                </span>
                {#if showPct}<span class="stat-pct">{Math.round(s.health)}%</span>{/if}
            </div>
        </div>
    {/if}

    {#if vis.stamina}
        <div class="stat-row draggable-element stat-circle stat-core {coreStateClass(s.stamina, s.staminaCore, false, s.staminaBoosted, d, cfg)}" class:edit-mode={edit} data-element="stamina" style={elemStyle('stamina')}>
            {#if edit}<div class="drag-handle">{loc.stamina_label || 'Stamina'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36">
                <circle class="ring-track" cx="18" cy="18" r="15.5" />
                <circle class="ring-fill {rc(s.stamina, false, s.staminaBoosted)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.stamina)} 100" />
            </svg>
            <div class="stat-circle-inner">
                <span class="stat-icon core-glyph" style="color: {ic('stamina', s.staminaCore <= ringBad)}">
                    <i class="fa-solid fa-bolt core-bg"></i>
                    <i class="fa-solid fa-bolt core-fg" style="clip-path: {coreClip(s.staminaCore)}"></i>
                </span>
                {#if showPct}<span class="stat-pct">{Math.round(s.stamina)}%</span>{/if}
            </div>
        </div>
    {/if}

    {#if vis.deadeye}
        <div class="stat-row draggable-element stat-circle stat-core stat-core-only {coreStateClass(s.deadeye, s.deadeye, false, false, d, cfg)}" class:edit-mode={edit} data-element="deadeye" style={elemStyle('deadeye')}>
            {#if edit}<div class="drag-handle">{loc.deadeye_label || 'Dead Eye'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36">
                <circle class="ring-track" cx="18" cy="18" r="15.5" />
            </svg>
            <div class="stat-circle-inner">
                <span class="stat-icon core-glyph" style="color: {ic('deadeye', s.deadeye <= ringBad)}">
                    <i class="fa-solid fa-eye core-bg"></i>
                    <i class="fa-solid fa-eye core-fg" style="clip-path: {coreClip(s.deadeye)}"></i>
                </span>
                {#if showPct}<span class="stat-pct">{Math.round(s.deadeye)}%</span>{/if}
            </div>
        </div>
    {/if}

    {#if vis.horse && elemOn('horse_health')}
        <div class="stat-row draggable-element stat-circle stat-core horse-stat {coreStateClass(s.horsehealth, s.horsehealthCore, false, s.horsehealthBoosted, d, cfg)}" class:edit-mode={edit} data-element="horse-health" style={elemStyle('horse-health')}>
            {#if edit}<div class="drag-handle">{loc.horse_health_label || 'Horse HP'}</div><div class="resize-handle"></div>{/if}
            <span class="horse-tag"><i class="fa-solid fa-horse-head"></i></span>
            <svg class="stat-ring" viewBox="0 0 36 36">
                <circle class="ring-track" cx="18" cy="18" r="15.5" />
                <circle class="ring-fill {rc(s.horsehealth, false, s.horsehealthBoosted)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.horsehealth)} 100" />
            </svg>
            <div class="stat-circle-inner">
                <span class="stat-icon core-glyph" style="color: {ic('horse_health', s.horsehealthCore <= ringBad)}">
                    <i class="fa-solid fa-heart core-bg"></i>
                    <i class="fa-solid fa-heart core-fg" style="clip-path: {coreClip(s.horsehealthCore)}"></i>
                </span>
                {#if showPct}<span class="stat-pct">{Math.round(s.horsehealth)}%</span>{/if}
            </div>
        </div>
    {/if}

    {#if vis.horse && elemOn('horse_stamina')}
        <div class="stat-row draggable-element stat-circle stat-core horse-stat {coreStateClass(s.horsestamina, s.horsestaminaCore, false, s.horsestaminaBoosted, d, cfg)}" class:edit-mode={edit} data-element="horse-stamina" style={elemStyle('horse-stamina')}>
            {#if edit}<div class="drag-handle">{loc.horse_stamina_label || 'Horse SP'}</div><div class="resize-handle"></div>{/if}
            <span class="horse-tag"><i class="fa-solid fa-horse-head"></i></span>
            <svg class="stat-ring" viewBox="0 0 36 36">
                <circle class="ring-track" cx="18" cy="18" r="15.5" />
                <circle class="ring-fill {rc(s.horsestamina, false, s.horsestaminaBoosted)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.horsestamina)} 100" />
            </svg>
            <div class="stat-circle-inner">
                <span class="stat-icon core-glyph" style="color: {ic('horse_stamina', s.horsestaminaCore <= ringBad)}">
                    <i class="fa-solid fa-bolt core-bg"></i>
                    <i class="fa-solid fa-bolt core-fg" style="clip-path: {coreClip(s.horsestaminaCore)}"></i>
                </span>
                {#if showPct}<span class="stat-pct">{Math.round(s.horsestamina)}%</span>{/if}
            </div>
        </div>
    {/if}

    {#if vis.hunger}
        <div class="stat-row draggable-element stat-circle stat-need {needStateClass(s.hunger, false, s.wellfed)}" class:edit-mode={edit} data-element="hunger" style={elemStyle('hunger')}>
            {#if edit}<div class="drag-handle">{loc.hunger_label || 'Hunger'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36"><circle class="ring-track" cx="18" cy="18" r="15.5" /><circle class="ring-fill {rc(s.hunger, false, s.wellfed)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.hunger)} 100" /></svg>
            <div class="stat-circle-inner"><span class="stat-icon" style="color: {ic('hunger', s.hunger <= ringBad)}"><i class="fa-solid fa-drumstick-bite"></i></span>{#if showPct}<span class="stat-pct">{Math.round(s.hunger)}%</span>{/if}</div>
        </div>
    {/if}

    {#if vis.thirst}
        <div class="stat-row draggable-element stat-circle stat-need {needStateClass(s.thirst, false, s.wellfed)}" class:edit-mode={edit} data-element="thirst" style={elemStyle('thirst')}>
            {#if edit}<div class="drag-handle">{loc.thirst_label || 'Thirst'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36"><circle class="ring-track" cx="18" cy="18" r="15.5" /><circle class="ring-fill {rc(s.thirst, false, s.wellfed)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.thirst)} 100" /></svg>
            <div class="stat-circle-inner"><span class="stat-icon" style="color: {ic('thirst', s.thirst <= ringBad)}"><i class="fa-solid fa-droplet"></i></span>{#if showPct}<span class="stat-pct">{Math.round(s.thirst)}%</span>{/if}</div>
        </div>
    {/if}

    {#if vis.cleanliness}
        <div class="stat-row draggable-element stat-circle stat-need {needStateClass(s.cleanliness, false, false)}" class:edit-mode={edit} data-element="cleanliness" style={elemStyle('cleanliness')}>
            {#if edit}<div class="drag-handle">{loc.clean_label || 'Clean'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36"><circle class="ring-track" cx="18" cy="18" r="15.5" /><circle class="ring-fill {rc(s.cleanliness, false, false)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.cleanliness)} 100" /></svg>
            <div class="stat-circle-inner"><span class="stat-icon" style="color: {ic('cleanliness', s.cleanliness <= ringBad)}"><i class="fa-solid fa-pump-soap"></i></span>{#if showPct}<span class="stat-pct">{Math.round(s.cleanliness)}%</span>{/if}</div>
        </div>
    {/if}

    {#if vis.stress}
        <div class="stat-row draggable-element stat-circle stat-need {needStateClass(s.stress, true, false)}" class:edit-mode={edit} data-element="stress" style={elemStyle('stress')}>
            {#if edit}<div class="drag-handle">{loc.stress_label || 'Stress'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36"><circle class="ring-track" cx="18" cy="18" r="15.5" /><circle class="ring-fill {rc(s.stress, true, false)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.stress)} 100" /></svg>
            <div class="stat-circle-inner"><span class="stat-icon" style="color: {ic('stress', s.stress >= (100 - ringBad))}"><i class="fa-solid fa-brain"></i></span>{#if showPct}<span class="stat-pct">{Math.round(s.stress)}%</span>{/if}</div>
        </div>
    {/if}

    {#if vis.temp}
        <div class="stat-row draggable-element stat-circle stat-need stat-temp-circle" class:temp-alert={!!tempStatus} class:edit-mode={edit} data-element="temp" style={elemStyle('temp')}>
            {#if edit}<div class="drag-handle">{loc.temp_label || 'Temp'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36"><circle class="ring-track" cx="18" cy="18" r="15.5" /><circle class="ring-fill {tempStatus ? 'stat-bad' : 'stat-good'}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {tempPct} 100" /></svg>
            <div class="stat-circle-inner"><span class="stat-icon" style="color: {tempColor}"><i class="fa-solid {tempIcon}"></i></span><span class="stat-pct stat-temp-val">{s.temp}</span></div>
        </div>
    {/if}

    {#if vis.horse && elemOn('horse_clean')}
        <div class="stat-row draggable-element stat-circle stat-need horse-stat {needStateClass(s.horseclean, false, false)}" class:edit-mode={edit} data-element="horse-clean" style={elemStyle('horse-clean')}>
            {#if edit}<div class="drag-handle">{loc.horse_clean_label || 'Horse Clean'}</div><div class="resize-handle"></div>{/if}
            <span class="horse-tag"><i class="fa-solid fa-horse-head"></i></span>
            <svg class="stat-ring" viewBox="0 0 36 36"><circle class="ring-track" cx="18" cy="18" r="15.5" /><circle class="ring-fill {rc(s.horseclean, false, false)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.horseclean)} 100" /></svg>
            <div class="stat-circle-inner"><span class="stat-icon" style="color: {ic('horse_clean', s.horseclean <= ringBad)}"><i class="fa-solid fa-pump-soap"></i></span>{#if showPct}<span class="stat-pct">{Math.round(s.horseclean)}%</span>{/if}</div>
        </div>
    {/if}

    {#if vis.horsebond}
        <div class="stat-row draggable-element stat-circle stat-need horse-stat" class:edit-mode={edit} data-element="horse-bond" style={elemStyle('horse-bond')}>
            <span class="horse-tag"><i class="fa-solid fa-horse-head"></i></span>
            {#if edit}<div class="drag-handle">{loc.horse_bond_label || 'Bonding'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36"><circle class="ring-track" cx="18" cy="18" r="15.5" /><circle class="ring-fill {rc(s.horsebond, false, true)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.horsebond)} 100" /></svg>
            <div class="stat-circle-inner"><span class="stat-icon" style="color: {ic('horse_bond', false)}"><i class="fa-solid fa-handshake-angle"></i></span>{#if showPct}<span class="stat-pct">{Math.round(s.horsebond)}%</span>{/if}</div>
        </div>
    {/if}

    {#if vis.horsehunger}
        <div class="stat-row draggable-element stat-circle stat-need horse-stat" class:edit-mode={edit} data-element="horse-hunger" style={elemStyle('horse-hunger')}>
            <span class="horse-tag"><i class="fa-solid fa-horse-head"></i></span>
            {#if edit}<div class="drag-handle">{loc.horse_hunger_label || 'Horse Hunger'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36"><circle class="ring-track" cx="18" cy="18" r="15.5" /><circle class="ring-fill {rc(s.horsehunger ?? 0, false, false)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.horsehunger ?? 0)} 100" /></svg>
            <div class="stat-circle-inner"><span class="stat-icon" style="color: {ic('horse_hunger', (s.horsehunger ?? 0) <= ringBad)}"><i class="fa-solid fa-wheat-awn"></i></span>{#if showPct}<span class="stat-pct">{s.horsehunger === null ? '--' : Math.round(s.horsehunger) + '%'}</span>{/if}</div>
        </div>
    {/if}

    {#if vis.horsethirst}
        <div class="stat-row draggable-element stat-circle stat-need horse-stat" class:edit-mode={edit} data-element="horse-thirst" style={elemStyle('horse-thirst')}>
            <span class="horse-tag"><i class="fa-solid fa-horse-head"></i></span>
            {#if edit}<div class="drag-handle">{loc.horse_thirst_label || 'Horse Thirst'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36"><circle class="ring-track" cx="18" cy="18" r="15.5" /><circle class="ring-fill {rc(s.horsethirst ?? 0, false, false)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.horsethirst ?? 0)} 100" /></svg>
            <div class="stat-circle-inner"><span class="stat-icon" style="color: {ic('horse_thirst', (s.horsethirst ?? 0) <= ringBad)}"><i class="fa-solid fa-droplet"></i></span>{#if showPct}<span class="stat-pct">{s.horsethirst === null ? '--' : Math.round(s.horsethirst) + '%'}</span>{/if}</div>
        </div>
    {/if}

    {#if vis.voice}
        <div class="mini-badge voice-inline draggable-element" class:talking={s.talking} class:edit-mode={edit} data-element="voice" style="{elemStyle('voice')}; color: {ic('voice', s.talking)}">
            {#if edit}<div class="drag-handle">{loc.voice_label || 'Voice'}</div><div class="resize-handle"></div>{/if}
            <i class="fa-solid fa-microphone"></i>
        </div>
    {/if}

    {#if vis.mail}
        <div class="mini-badge draggable-element" class:hasmail={s.youhavemail} class:edit-mode={edit} data-element="mail" style="{elemStyle('mail')}; color: {ic('mail', s.youhavemail)}">
            {#if edit}<div class="drag-handle">{loc.mail_label || 'Mail'}</div><div class="resize-handle"></div>{/if}
            <i class="fa-regular fa-envelope"></i>
        </div>
    {/if}

    {#if vis.outlaw}
        <div class="mini-badge draggable-element" class:outlaw={isOutlaw} class:edit-mode={edit} data-element="outlaw" style="{elemStyle('outlaw')}; color: {ic('outlaw', isOutlaw)}">
            {#if edit}<div class="drag-handle">{loc.outlaw_label || 'Outlaw'}</div><div class="resize-handle"></div>{/if}
            <i class="fa-solid fa-mask"></i>
        </div>
    {/if}

    {#if vis.ammo}
        <div class="mini-badge badge-compact draggable-element" class:ammo-empty={s.combat?.armed && s.combat?.clip <= 0} class:edit-mode={edit} data-element="ammo" style="{elemStyle('ammo')}; color: {ic('ammo', s.combat?.armed && s.combat?.clip <= 0)}">
            {#if edit}<div class="drag-handle">{loc.ammo_label || 'Ammo'}</div><div class="resize-handle"></div>{/if}
            <i class="fa-solid fa-bullseye"></i><span class="badge-text">{s.combat?.clip ?? 0}<small>/{s.combat?.reserve ?? 0}</small></span>
        </div>
    {/if}

    {#if vis.weapon}
        <div class="mini-badge badge-compact draggable-element {conditionClass}" class:edit-mode={edit} data-element="weapon" style="{elemStyle('weapon')}; color: {ic('weapon', s.combat?.condition !== null && s.combat?.condition <= ringBad)}">
            {#if edit}<div class="drag-handle">{loc.weapon_label || 'Weapon'}</div><div class="resize-handle"></div>{/if}
            <i class="fa-solid fa-gun"></i><span class="badge-text">{s.combat?.condition === null || s.combat?.condition === undefined ? '--' : s.combat.condition + '%'}</span>
        </div>
    {/if}

    {#if vis.wellfed}
        <div class="mini-badge draggable-element wellfed" class:edit-mode={edit} data-element="wellfed" style="{elemStyle('wellfed')}; color: {ic('wellfed', false)}">
            {#if edit}<div class="drag-handle">{loc.wellfed_label || 'Well Fed'}</div><div class="resize-handle"></div>{/if}
            <i class="fa-solid fa-utensils"></i>
        </div>
    {/if}

    {#if vis.horseinjury}
        <div class="mini-badge draggable-element horse-injury" class:edit-mode={edit} data-element="horseinjury" style="{elemStyle('horseinjury')}; color: {ic('horseinjury', true)}">
            {#if edit}<div class="drag-handle">{loc.horse_injury_label || 'Horse Injured'}</div><div class="resize-handle"></div>{/if}
            <i class="fa-solid fa-kit-medical"></i>
        </div>
    {/if}

    {#if vis.wagon_health}
        <div class="stat-row draggable-element stat-circle stat-need {needStateClass(s.vehHealth, false, false)}" class:edit-mode={edit} data-element="wagon-health" style={elemStyle('wagon-health')}>
            {#if edit}<div class="drag-handle">{loc.wagon_health_label || 'Wagon Health'}</div><div class="resize-handle"></div>{/if}
            <svg class="stat-ring" viewBox="0 0 36 36"><circle class="ring-track" cx="18" cy="18" r="15.5" /><circle class="ring-fill {rc(s.vehHealth, false, false)}" cx="18" cy="18" r="15.5" style="stroke-dasharray: {clampPct(s.vehHealth)} 100" /></svg>
            <div class="stat-circle-inner">
                <span class="stat-icon" style="color: {ic('wagon_health', s.vehHealth <= ringBad)}"><i class="fa-solid fa-shield-halved"></i></span>
                {#if showPct}<span class="stat-pct">{Math.round(s.vehHealth)}%</span>{/if}
            </div>
        </div>
    {/if}
</div>
