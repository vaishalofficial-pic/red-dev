<script>
    import { onMount, onDestroy } from 'svelte';
    import {
        hudState,
        displayStore,
        hiddenStore,
        configStore,
        localesStore,
        nuiPost,
        iconColor,
        ringClass
    } from '../stores/hud.js';

    let focusedIdx = 0;

    $: s = $hudState;
    $: d = $displayStore;
    $: h = $hiddenStore;
    $: cfg = $configStore;
    $: loc = $localesStore;
    $: edit = s.editMode;

    $: menuOpen = s.vehMenuOpen && !edit;
    $: visible = cfg.vehicleEnabled && !h.vehicle_info && menuOpen;

    $: isHorse = s.mountType === 'horse';
    $: isBalloon = s.mountType === 'balloon';
    $: isBoat = s.mountType === 'boat';
    $: isTrain = s.mountType === 'train';
    $: canBrake = !isBalloon && !isTrain;
    $: seatLabel = isHorse ? (s.vehSeat === -1 ? 'Rider' : 'Passenger') : (s.vehSeat === -1 ? 'Driver' : `Seat ${(s.vehSeat ?? 0) + 2}`);
    $: speedUnit = cfg.vehicleSpeedUnit || 'mph';
    $: seatList = (s.vehSeatList && s.vehSeatList.length)
        ? s.vehSeatList
        : (edit ? [
            { idx: -1, num: 1, occupied: true, mine: true },
            { idx: 0, num: 2, occupied: false, mine: false },
            { idx: 1, num: 3, occupied: false, mine: false },
            { idx: 2, num: 4, occupied: false, mine: false }
        ] : []);

    $: doors = Array.isArray(s.vehDoors) ? s.vehDoors : [];
    $: hasDoors = !isHorse && s.vehHasDoors && doors.length > 0;
    $: hasLights = !isHorse && s.vehHasLights;
    $: anyDoorOpen = doors.some(dr => dr.open);

    $: hasInventory = !!s.vehHasInventory;
    $: titleText = s.mountName || (isHorse ? 'Horse' : 'Wagon');

    $: titleIcon = isHorse ? 'fa-horse' : (isBalloon ? 'fa-fire' : (isBoat ? 'fa-sailboat' : (isTrain ? 'fa-train' : 'fa-caravan')));

    $: actionItems = [
        ...seatList.slice(0, 8).map(seat => ({
            id: `seat-${seat.idx}`,
            kind: 'seat',
            seat,
            disabled: seat.mine || seat.occupied
        })),
        ...(hasInventory ? [{ id: 'inventory', kind: 'inventory' }] : []),
        ...(hasLights ? [{ id: 'lights', kind: 'lights' }] : []),
        ...(hasDoors ? [{ id: 'lock', kind: 'lock' }] : []),
        ...(canBrake ? [{ id: 'brake', kind: 'brake' }] : []),
        ...(hasDoors ? [{ id: 'doorsAll', kind: 'doorsAll' }] : []),
        { id: 'exit', kind: 'exit' },
        ...(hasDoors ? doors.map((dr, i) => ({ id: `door-${dr.idx}`, kind: 'door', doorIndex: dr.idx, open: dr.open })) : [])
    ];

    function closeMenu() {
        hudState.update(st => ({ ...st, vehMenuOpen: false }));
        nuiPost('vehicleAction', { type: 'close' });
    }

    function runAction(item) {
        if (!item || item.disabled) return;
        if (item.kind === 'seat') {
            nuiPost('vehicleAction', { type: 'seat', seatNum: item.seat.num });
        } else if (item.kind === 'lights') {
            nuiPost('vehicleAction', { type: 'lights' });
        } else if (item.kind === 'lock') {
            nuiPost('vehicleAction', { type: 'lock' });
        } else if (item.kind === 'brake') {
            nuiPost('vehicleAction', { type: 'brake' });
        } else if (item.kind === 'doorsAll') {
            nuiPost('vehicleAction', { type: 'doorsAll' });
        } else if (item.kind === 'door') {
            nuiPost('vehicleAction', { type: 'door', doorIndex: item.doorIndex });
        } else if (item.kind === 'inventory') {
            hudState.update(st => ({ ...st, vehMenuOpen: false }));
            nuiPost('vehicleAction', { type: 'inventory' });
        } else if (item.kind === 'exit') {
            nuiPost('vehicleAction', { type: 'exit' });
        }
    }

    function onKeyDown(e) {
        if (!menuOpen) return;
        const k = e.key;

        if (k === 'Escape' || k.toLowerCase() === 'z') {
            e.preventDefault();
            closeMenu();
            return;
        }

        if (k === 'ArrowRight' || k === 'ArrowDown') {
            e.preventDefault();
            focusedIdx = (focusedIdx + 1) % Math.max(1, actionItems.length);
        } else if (k === 'ArrowLeft' || k === 'ArrowUp') {
            e.preventDefault();
            focusedIdx = (focusedIdx - 1 + actionItems.length) % Math.max(1, actionItems.length);
        } else if (k === 'Enter' || k === ' ') {
            e.preventDefault();
            runAction(actionItems[focusedIdx]);
        }
    }

    $: if (focusedIdx >= actionItems.length) {
        focusedIdx = Math.max(0, actionItems.length - 1);
    }

    $: if (menuOpen) {
        focusedIdx = 0;
    }

    onMount(() => document.addEventListener('keydown', onKeyDown));
    onDestroy(() => document.removeEventListener('keydown', onKeyDown));
</script>

{#if visible}
    <div
        id="vehicle-hud-wrap"
        class:menu-open={menuOpen}
        style="color: {iconColor('vehicle_info', false, d, cfg)}"
    >
        {#if menuOpen}
            <div class="vehicle-menu-panel">
                <div class="vm-header">
                    <div class="vm-title" style="color: {iconColor('vehicle_info', false, d, cfg)}">
                        <i class="fa-solid {titleIcon}"></i>
                        <span>{titleText}</span>
                    </div>
                    <div class="vm-stats">
                        {#if !isHorse}
                            <span class="vm-hp {ringClass(s.vehHealth, false, false, d)}">
                                <i class="fa-solid fa-shield-halved"></i> {Math.round(s.vehHealth)}%
                            </span>
                            {#if isBalloon}
                                <span class="vm-spd">{s.vehAltitude ?? 0} <small>m</small></span>
                            {/if}
                            <span class="vm-spd">{s.vehSpeed ?? 0} <small>{speedUnit}</small></span>
                        {/if}
                        <button type="button" class="vm-close" title="Close (Z / ESC)" on:click={closeMenu}>
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                </div>

                {#if seatList.length > 0}
                    <div class="vm-section">
                        <div class="vm-sec-label">Seats</div>
                        <div class="vm-seats-grid">
                            {#each seatList.slice(0, 8) as seat, i (seat.idx)}
                                <button
                                    type="button"
                                    class="vm-btn vm-seat"
                                    data-kind="seat"
                                    class:mine={seat.mine}
                                    class:occupied={seat.occupied && !seat.mine}
                                    class:kb-focus={focusedIdx === i}
                                    title={seat.idx === -1 ? (isHorse ? 'Rider' : 'Driver') : (isHorse ? 'Passenger' : `Seat ${seat.num}`)}
                                    on:click={() => runAction({ kind: 'seat', seat, disabled: seat.mine || seat.occupied })}
                                >
                                    <i class="fa-solid {seat.idx === -1 ? (isHorse ? 'fa-horse' : 'fa-caravan') : 'fa-chair'}"></i>
                                    <span>{seat.idx === -1 ? (isHorse ? 'Rider' : 'Drv') : `S${seat.num}`}</span>
                                </button>
                            {/each}
                        </div>
                    </div>
                {/if}

                <div class="vm-section">
                    <div class="vm-sec-label">Controls</div>
                    <div class="vm-actions-grid">
                        {#if hasInventory}
                            <button
                                type="button"
                                class="vm-btn"
                                data-kind="inventory"
                                class:kb-focus={actionItems[focusedIdx]?.id === 'inventory'}
                                title={isHorse ? 'Saddlebag' : 'Storage'}
                                on:click={() => runAction({ kind: 'inventory' })}
                            >
                                <i class="fa-solid fa-box-open"></i>
                                <span>{isHorse ? 'Bag' : 'Stash'}</span>
                            </button>
                        {/if}

                        {#if hasLights}
                            <button
                                type="button"
                                class="vm-btn"
                                data-kind="lights"
                                class:active={s.vehLightsOn}
                                class:kb-focus={actionItems[focusedIdx]?.id === 'lights'}
                                title="Lights"
                                on:click={() => runAction({ kind: 'lights' })}
                            >
                                <i class="fa-solid fa-lightbulb"></i>
                                <span>Lights</span>
                            </button>
                        {/if}

                        {#if hasDoors}
                            <button
                                type="button"
                                class="vm-btn"
                                data-kind="lock"
                                class:active={s.vehLocked}
                                class:kb-focus={actionItems[focusedIdx]?.id === 'lock'}
                                title="Doors Lock"
                                on:click={() => runAction({ kind: 'lock' })}
                            >
                                <i class="fa-solid {s.vehLocked ? 'fa-lock' : 'fa-lock-open'}"></i>
                                <span>{s.vehLocked ? 'Locked' : 'Lock'}</span>
                            </button>
                        {/if}

                        {#if canBrake}
                            <button
                                type="button"
                                class="vm-btn"
                                data-kind="brake"
                                class:active={s.vehBraked}
                                class:kb-focus={actionItems[focusedIdx]?.id === 'brake'}
                                title={isHorse ? 'Halt' : (isBoat ? 'Anchor' : 'Brake')}
                                on:click={() => runAction({ kind: 'brake' })}
                            >
                                <i class="fa-solid fa-anchor"></i>
                                <span>{isHorse ? 'Halt' : (isBoat ? 'Anchor' : 'Brake')}</span>
                            </button>
                        {/if}

                        {#if hasDoors}
                            <button
                                type="button"
                                class="vm-btn"
                                data-kind="doors"
                                class:active={anyDoorOpen}
                                class:kb-focus={actionItems[focusedIdx]?.id === 'doorsAll'}
                                title="All Doors"
                                on:click={() => runAction({ kind: 'doorsAll' })}
                            >
                                <i class="fa-solid fa-door-open"></i>
                                <span>Doors</span>
                            </button>
                            {#each doors as dr, di (dr.idx)}
                                <button
                                    type="button"
                                    class="vm-btn vm-door-btn"
                                    data-kind="doors"
                                    class:active={dr.open}
                                    class:kb-focus={actionItems[focusedIdx]?.id === `door-${dr.idx}`}
                                    title={`Door ${di + 1}`}
                                    on:click={() => runAction({ kind: 'door', doorIndex: dr.idx })}
                                >
                                    <i class="fa-solid {dr.open ? 'fa-door-open' : 'fa-door-closed'}"></i>
                                    <span>D{di + 1}</span>
                                </button>
                            {/each}
                        {/if}

                        <button
                            type="button"
                            class="vm-btn vm-danger"
                            data-kind="exit"
                            class:kb-focus={actionItems[focusedIdx]?.id === 'exit'}
                            title={isHorse ? 'Dismount' : 'Exit Vehicle'}
                            on:click={() => runAction({ kind: 'exit' })}
                        >
                            <i class="fa-solid fa-person-walking-arrow-right"></i>
                            <span>{isHorse ? 'Off' : 'Exit'}</span>
                        </button>
                    </div>
                </div>
            </div>
        {/if}
    </div>
{/if}
