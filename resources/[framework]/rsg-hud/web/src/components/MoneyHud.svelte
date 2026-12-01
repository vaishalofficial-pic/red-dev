<script>
    import { slide } from 'svelte/transition';
    import {
        moneyStore,
        hudState,
        displayStore,
        configStore,
        localesStore,
        customLayoutsStore,
        viewportStore,
        activeLayoutSlot,
        iconColor
    } from '../stores/hud.js';

    function formatMoney(v) {
        return '$' + Number(v || 0).toLocaleString();
    }

    $: editMode = $hudState.editMode;
    $: alwaysShow = $displayStore.alwaysShow;
    $: visible = $moneyStore.hudVisible || editMode;

    $: moneyStyle = (() => {
        const slot = $customLayoutsStore[activeLayoutSlot($displayStore, $viewportStore)] || { positions: {}, sizes: {} };
        const pxPerVh = Math.max(1, ($viewportStore.h || window.innerHeight) / 100);
        const parts = [`color:${iconColor('money', false, $displayStore, $configStore)}`];
        const mPos = slot.positions?.money;
        if (mPos && typeof mPos.rightVh === 'number' && typeof mPos.topVh === 'number') {
            parts.push(`position:absolute`, `right:${(mPos.rightVh * pxPerVh).toFixed(1)}px`, `top:${(mPos.topVh * pxPerVh).toFixed(1)}px`, `left:auto`, `bottom:auto`);
        }
        const mSize = slot.sizes?.money;
        if (typeof mSize === 'number') {
            const w = mSize * pxPerVh;
            parts.push(`width:${w.toFixed(1)}px`, `height:${w.toFixed(1)}px`, `transform:scale(${(w / 60).toFixed(4)})`, `transform-origin:center center`);
        }
        return parts.join(';');
    })();
</script>

<div
    id="money-container"
    class="draggable-element"
    class:hud-off={!$moneyStore.hudVisible && !editMode}
    class:edit-mode={editMode}
    data-element="money"
    style={moneyStyle}
>
    {#if visible}
        <div class="money-inner">
            {#if editMode}
                <div class="drag-handle">{$localesStore.money_hud_label || 'Money'}</div>
                <div class="resize-handle"></div>
            {/if}
            <div id="money-cash" class="money-chip">
                {#if alwaysShow || $moneyStore.showCash || editMode}
                    <div class="money-line" transition:slide|local={{ duration: 180 }}>
                        <i class="fa-solid fa-money-bill"></i>
                        <span class="money-value">{formatMoney($moneyStore.cash)}</span>
                    </div>
                {/if}
            </div>
            <div id="money-bloodmoney" class="money-chip money-chip-blood">
                {#if $moneyStore.showBloodmoney}
                    <div class="money-line" transition:slide|local={{ duration: 180 }}>
                        <i class="fa-solid fa-droplet"></i>
                        <span class="money-value">{formatMoney($moneyStore.bloodmoney)}</span>
                    </div>
                {/if}
            </div>
            <div id="money-bank" class="money-chip">
                {#if alwaysShow || $moneyStore.showBank || editMode}
                    <div class="money-line" transition:slide|local={{ duration: 180 }}>
                        <i class="fa-solid fa-building-columns"></i>
                        <span class="money-value">{formatMoney($moneyStore.bank)}</span>
                    </div>
                {/if}
            </div>
            {#if $moneyStore.showUpdate}
                <div id="money-change" class="money-chip money-chip-change">
                    <div class="money-line">
                        <span class="money-delta" class:money-delta-minus={$moneyStore.minus} class:money-delta-plus={!$moneyStore.minus}>
                            {$moneyStore.minus ? '-' : '+'}&nbsp;{formatMoney($moneyStore.amount)}
                        </span>
                    </div>
                </div>
            {/if}
        </div>
    {/if}
</div>
