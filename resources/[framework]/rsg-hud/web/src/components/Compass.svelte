<script>
    import {
        hudState,
        displayStore,
        localesStore,
        hiddenStore,
        configStore,
        customLayoutsStore,
        viewportStore,
        CARDINAL_DIRS,
        activeLayoutSlot
    } from '../stores/hud.js';

    const PX_PER_DEG = 1.6;
    const COMPASS_LABELS = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };

    const compassTicks = (() => {
        const ticks = [];
        for (let deg = -120; deg <= 480; deg += 5) {
            const norm = ((deg % 360) + 360) % 360;
            const label = COMPASS_LABELS[norm] || '';
            const kind = norm % 90 === 0 ? 'cardinal' : (norm % 45 === 0 ? 'inter' : (norm % 15 === 0 ? 'major' : 'minor'));
            ticks.push({ key: deg, x: (deg + 360) * PX_PER_DEG, label, kind });
        }
        return ticks;
    })();

    $: visible = $configStore.compassEnabled && !$hiddenStore.compass && ($hudState.editMode || $hudState.mapMode === 'compass');
    $: h = ((Number($hudState.heading || 0) % 360) + 360) % 360;
    $: degText = Math.round(h) + '°';
    $: dirText = CARDINAL_DIRS[Math.round(h / 45) % 8];
    $: trackStyle = `transform: translateX(${(-(h + 360) * PX_PER_DEG).toFixed(2)}px)`;

    $: containerStyle = (() => {
        const slot = $customLayoutsStore[activeLayoutSlot($displayStore, $viewportStore)] || { positions: {}, sizes: {} };
        const pxPerVh = Math.max(1, ($viewportStore.h || window.innerHeight) / 100);
        const parts = [`opacity: ${($displayStore.compassOpacity ?? 100) / 100}`];
        const pos = slot.positions?.compass;
        if (pos && typeof pos.offsetXVh === 'number' && typeof pos.topVh === 'number') {
            const cx = ($viewportStore.w || window.innerWidth) / 2 + pos.offsetXVh * pxPerVh;
            const topPx = pos.topVh * pxPerVh;
            parts.push(`left: ${cx.toFixed(1)}px`, `top: ${topPx.toFixed(1)}px`, `transform: translateX(-50%)`);
        }
        const sz = slot.sizes?.compass;
        if (typeof sz === 'number') {
            parts.push(`width: ${(sz * pxPerVh).toFixed(1)}px`, `max-width: none`);
        }
        return parts.join('; ');
    })();
</script>

{#if visible}
    <div
        id="top-compass"
        class="draggable-element"
        class:edit-mode={$hudState.editMode}
        data-element="compass"
        style={containerStyle}
    >
        {#if $hudState.editMode}
            <div class="drag-handle">{$localesStore.compass_label || 'Compass'}</div>
            <div class="resize-handle"></div>
        {/if}
        <div class="compass-strip-col">
            <div class="compass-viewport">
                <div class="compass-track" style={trackStyle}>
                    {#each compassTicks as tick (tick.key)}
                        <div class="compass-tick {tick.kind}" style="left: {tick.x}px">
                            <span class="tick-mark"></span>
                            {#if tick.label}
                                <span class="tick-label">{tick.label}</span>
                            {/if}
                        </div>
                    {/each}
                </div>
            </div>
            <div class="compass-pointer"></div>
        </div>
        <div class="compass-readout">
            <span class="compass-deg">{degText}</span>
            <span class="compass-dir">{dirText}</span>
        </div>
    </div>
{/if}
