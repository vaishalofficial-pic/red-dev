local RSGCore = exports['rsg-core']:GetCoreObject()

local showUI = false
local removeFlies -- forward declaration (defined in flies section)
local editMode = false
local vehMenuOpen = false
local vehLightsOn = false
local vehBraked = false
local vehLocked = false
local vehDoorsState = { false, false, false, false }
local lastBrakedVeh = 0

local VEHICLE_MODEL_NAMES = {
    [joaat('hotairballoon01')] = 'Hot Air Balloon',
    [joaat('rowboat')] = 'Rowboat',
    [joaat('rowboatSwamp')] = 'Swamp Rowboat',
    [joaat('rowboatSwamp02')] = 'Swamp Rowboat',
    [joaat('canoe')] = 'Canoe',
    [joaat('canoeTreeTrunk')] = 'Dugout Canoe',
    [joaat('pirogue')] = 'Pirogue',
    [joaat('pirogue2')] = 'Pirogue',
    [joaat('skiff')] = 'Skiff',
    [joaat('keelboat')] = 'Keelboat',
    [joaat('turbineboat')] = 'Steam Boat',
    [joaat('boatsteam02x')] = 'Steamboat',
    [joaat('trolley01x')] = 'Saint Denis Tram',
    [joaat('handcart')] = 'Rail Handcart',
    [joaat('stagecoach001x')] = 'Stagecoach',
    [joaat('stagecoach002x')] = 'Stagecoach',
    [joaat('stagecoach003x')] = 'Stagecoach',
    [joaat('stagecoach004x')] = 'Stagecoach',
    [joaat('stagecoach004_2x')] = 'Stagecoach',
    [joaat('stagecoach005x')] = 'Stagecoach',
    [joaat('stagecoach006x')] = 'Stagecoach',
    [joaat('coach2')] = 'Coach',
    [joaat('coach3')] = 'Coach',
    [joaat('coach4')] = 'Coach',
    [joaat('coach5')] = 'Coach',
    [joaat('coach6')] = 'Coach',
    [joaat('wagonarmoured01x')] = 'Armoured Stagecoach',
    [joaat('policewagon01x')] = 'Law Wagon',
    [joaat('policewagongatling01x')] = 'Gatling Wagon',
    [joaat('bountywagon01x')] = 'Bounty Wagon',
    [joaat('huntercart01')] = 'Hunting Wagon',
    [joaat('supplywagon')] = 'Supply Wagon',
    [joaat('chuckwagon000x')] = 'Chuck Wagon',
    [joaat('chuckwagon002x')] = 'Chuck Wagon',
    [joaat('oilwagon01x')] = 'Oil Wagon',
    [joaat('oilwagon02x')] = 'Oil Wagon',
    [joaat('buggy01x')] = 'Buggy',
    [joaat('buggy02x')] = 'Buggy',
    [joaat('buggy03x')] = 'Buggy',
}
local temperature = '0'
local temp = 0   -- display value (in Config.TempFormat units)
local tempC = 0  -- internal value in celsius (used for damage checks)
local outlawstatus = 0
local tempStatus = nil -- 'cold' | 'hot' | nil (temp feature only)
local updateTempStatus -- forward declaration
local checkLowNeeds -- forward declaration (defined in warnings section)

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end
local function round2(v) v = tonumber(v) or 0; return math.floor(v * 100 + 0.5) / 100 end
local UNARMED = `WEAPON_UNARMED`

local NATIVE_SET_HUD_ICON = 0xC116E6DF68DCE667
local NATIVE_GET_ATTRIBUTE_RANK = 0x147149F2E909323C

local function getDirt(ped)
    return Citizen.InvokeNative(NATIVE_GET_ATTRIBUTE_RANK, ped, 16, Citizen.ResultAsInteger())
end

local function isDead()
    local playerData = RSGCore.Functions.GetPlayerData()
    return playerData and playerData.metadata and playerData.metadata['isdead']
end

------------------------------------------------
-- send locales + icon colors to NUI
------------------------------------------------
local localeKeys = {
    'edit_mode_on_title', 'edit_mode_on_desc', 'edit_mode_off_desc', 'reset_hud_title', 'reset_hud_desc',
    'money_hud_label', 'voice_label', 'outlaw_label', 'temp_label', 'health_label', 'stamina_label', 'hunger_label', 'thirst_label',
    'clean_label', 'stress_label', 'mail_label', 'horse_health_label', 'horse_stamina_label', 'horse_clean_label',
    'preset_title', 'preset_subtitle', 'preset_size', 'preset_align', 'preset_orientation', 'preset_save', 'preset_cancel',
    'preset_size_small', 'preset_size_medium', 'preset_size_large',
    'preset_align_bottom_left', 'preset_align_bottom_center', 'preset_align_bottom_right',
    'preset_align_top_left', 'preset_align_top_center', 'preset_align_top_right',
    'preset_orient_horizontal', 'preset_orient_vertical',
    'preset_offset', 'preset_offset_hint', 'preset_offset_reset',
    'deadeye_label', 'horse_bond_label', 'horse_hunger_label', 'horse_thirst_label', 'preset_visibility',
    'settings_title', 'settings_subtitle', 'tab_layout', 'tab_icons', 'tab_display', 'tab_map',
    'set_show_pct', 'set_show_pct_desc', 'set_always_show', 'set_always_show_desc', 'set_voice_always', 'set_voice_always_desc',
    'set_money', 'set_money_desc', 'set_opacity', 'set_scale', 'set_ring_warn', 'set_ring_bad', 'set_map_foot', 'set_map_mount', 'map_off', 'map_map', 'map_compass',
    'set_positions', 'set_edit', 'set_edit_desc', 'set_reset_pos', 'set_reset_done', 'set_drag_hint', 'set_saved',
    'clock_label', 'compass_label', 'ammo_label', 'weapon_label', 'wellfed_label', 'horse_injury_label', 'compass_dirs',
    'set_palette', 'palette_default', 'palette_redgreen', 'palette_blueyellow',
    'set_share', 'share_export', 'share_import', 'share_paste', 'share_exported', 'share_imported', 'share_invalid',
    'tab_features', 'feat_master', 'feat_master_desc', 'feat_group_general', 'feat_group_alerts', 'feat_group_sounds', 'feat_group_effects',
    'feat_low_needs', 'feat_low_needs_desc', 'feat_stress_warn', 'feat_stress_warn_desc', 'feat_temp_warn', 'feat_temp_warn_desc',
    'feat_wellfed_notice', 'feat_wellfed_notice_desc', 'feat_warning_sound', 'feat_warning_sound_desc', 'feat_heartbeat', 'feat_heartbeat_desc',
    'feat_pain_sound', 'feat_pain_sound_desc', 'feat_stress_shake', 'feat_stress_shake_desc', 'feat_flies', 'feat_flies_desc',
    'feat_damage_fx', 'feat_damage_fx_desc', 'feat_all_on', 'feat_all_off', 'icons_show_all', 'icons_hide_all',
    'tab_colors', 'col_icons', 'col_rings', 'col_normal', 'col_alert', 'col_good', 'col_warn', 'col_bad', 'col_default', 'col_reset_all', 'col_pick_hint',
    'wagon_health_label', 'vehicle_info_label'
}

------------------------------------------------
-- hud layout presets (saved per player in client KVP)
------------------------------------------------
local PRESET_KVP = 'rsghud_preset'
local VALID_PRESET = {
    size = { small = true, medium = true, large = true },
    align = { ['bottom-left'] = true, ['bottom-center'] = true, ['bottom-right'] = true, ['top-left'] = true, ['top-center'] = true, ['top-right'] = true },
    orientation = { horizontal = true, vertical = true },
}
local LAYOUT_KEYS = { 'size', 'align', 'orientation', 'offsetX', 'offsetY' }
local MAP_MODES = { off = true, map = true, compass = true }
local HUD_SHAPES = { rounded = true, sharp = true, square = true, circle = true }
-- per-player on/off switches (/hudsettings > Features). They only ever turn OFF things the server config has enabled.
local FEATURE_KEYS = { 'lowNeeds', 'stressWarn', 'tempWarn', 'wellFedNotice', 'warningSound', 'heartbeat', 'painSound', 'stressShake', 'flies', 'damageFx' }
local PALETTES = { default = true, redgreen = true, blueyellow = true } -- colourblind-safe ring palettes (colours live in the NUI)
-- icons a player can hide from the settings panel
local HIDEABLE = { health = true, stamina = true, deadeye = true, hunger = true, thirst = true, cleanliness = true, stress = true, temp = true, voice = true, mail = true, outlaw = true, horse = true, horsebond = true, horsehunger = true, horsethirst = true,
    clock = true, compass = true, ammo = true, weapon = true, wellfed = true, horseinjury = true, playerid = true, job = true, gang = true,
    wagon_health = true, vehicle_info = true }

local function sanitiseHidden(list)
    local out = {}
    if type(list) == 'table' then
        for k, v in pairs(list) do
            if HIDEABLE[k] and v == true then out[k] = true end
        end
    end
    return out
end

local function clampOffset(v)
    return math.floor(math.max(-2000, math.min(2000, tonumber(v) or 0)))
end

local function clampInt(v, lo, hi, def)
    v = tonumber(v)
    if not v then return def end
    return math.floor(math.max(lo, math.min(hi, v)) + 0.5)
end

local function defaultFeatures()
    local f = {}
    for _, key in ipairs(FEATURE_KEYS) do f[key] = true end
    return f
end

local function sanitiseFeatures(list)
    local out = defaultFeatures()
    if type(list) == 'table' then
        for _, key in ipairs(FEATURE_KEYS) do
            if type(list[key]) == 'boolean' then out[key] = list[key] end
        end
    end
    return out
end

local LAYOUT_MODES = { auto = true, on = true, off = true }

-- server defaults for the per-player display settings
local function defaultDisplay()
    return {
        hudOn = true,
        features = defaultFeatures(),
        showPct = Config.ShowPercentages == true,
        alwaysShow = false,
        voiceAlways = Config.VoiceAlwaysVisible ~= false,
        money = true,
        opacity = 100,
        compassOpacity = 100,
        scale = 100,
        widescreenMode = 'auto',
        mapFoot = Config.OnFootMinimap and 'map' or (Config.OnFootCompass and 'compass' or 'off'),
        mapMount = Config.MountMinimap and (Config.MountCompass and 'compass' or 'map') or 'off',
        colors = {},
        palette = 'default',
        ringWarn = clampInt(Config.RingWarnAt, 10, 95, 50), -- ring turns orange at or below this %
        ringBad = clampInt(Config.RingBadAt, 5, 90, 30),    -- ring turns red at or below this %
    }
end

-- player colour overrides: { ['health.normal'] = '#rrggbb', ['ring.good'] = '#rrggbb', ... }
local function sanitiseColors(c)
    local out, n = {}, 0
    if type(c) ~= 'table' or not Config.AllowPlayerColors then return out end
    for k, v in pairs(c) do
        if type(k) == 'string' and type(v) == 'string' and #k <= 32 and k:match('^[%w_]+%.%a+$') and v:match('^#%x%x%x%x%x%x$') then
            out[k] = v:lower()
            n = n + 1
            if n >= 128 then break end
        end
    end
    return out
end

local function sanitiseDisplay(d)
    local out = defaultDisplay()
    if type(d) ~= 'table' then return out end
    out.colors = sanitiseColors(d.colors)
    if Config.AllowPlayerFeatures ~= false then
        if type(d.hudOn) == 'boolean' then out.hudOn = d.hudOn end
        out.features = sanitiseFeatures(d.features)
    end
    if Config.AllowPlayerColors and PALETTES[d.palette] then out.palette = d.palette end
    for _, key in ipairs({ 'showPct', 'alwaysShow', 'voiceAlways', 'money' }) do
        if type(d[key]) == 'boolean' then out[key] = d[key] end
    end
    local lim = Config.SettingsLimits or {}
    out.opacity = clampInt(d.opacity, lim.minOpacity or 30, 100, out.opacity)
    out.compassOpacity = clampInt(d.compassOpacity, 0, 100, out.compassOpacity)
    out.scale = clampInt(d.scale, lim.minScale or 70, lim.maxScale or 140, out.scale)
    out.ringBad = clampInt(d.ringBad, 5, 90, out.ringBad)
    out.ringWarn = clampInt(d.ringWarn, out.ringBad + 5, 95, math.max(out.ringWarn, out.ringBad + 5))
    if LAYOUT_MODES[d.widescreenMode] then out.widescreenMode = d.widescreenMode end
    if HUD_SHAPES[d.hudShape] then out.hudShape = d.hudShape end
    if Config.AllowPlayerMinimap then
        if MAP_MODES[d.mapFoot] then out.mapFoot = d.mapFoot end
        if MAP_MODES[d.mapMount] then out.mapMount = d.mapMount end
    end
    return out
end

local cachedPreset = nil
local serverDefault = nil -- layout an admin pushed with /pushhuddefault; used until the player saves their own
local LAYOUT_VERSION = 3

local function getPreset()
    if cachedPreset then return cachedPreset end
    local def = Config.DefaultPreset or {}
    local preset = { layoutVersion = LAYOUT_VERSION, size = def.size or 'medium', align = def.align or 'bottom-left', orientation = def.orientation or 'horizontal', offsetX = 0, offsetY = 0 }
    local raw = GetResourceKvpString(PRESET_KVP)
    local saved = raw and json.decode(raw)
    if type(saved) ~= 'table' then saved = serverDefault end
    local migrated = false
    if type(saved) == 'table' then
        if saved.layoutVersion == LAYOUT_VERSION then
            for key, valid in pairs(VALID_PRESET) do
                if valid[saved[key]] then preset[key] = saved[key] end
            end
            preset.offsetX = clampOffset(saved.offsetX)
            preset.offsetY = clampOffset(saved.offsetY)
        else
            -- one-time migration to v3 default layout
            migrated = true
        end
        preset.hidden = sanitiseHidden(saved.hidden)
    end
    preset.hidden = preset.hidden or {}
    preset.display = sanitiseDisplay(type(saved) == 'table' and saved.display or nil)
    if migrated and raw then
        SetResourceKvp(PRESET_KVP, json.encode(preset))
    end
    cachedPreset = preset
    return preset
end

local function storePreset(preset)
    SetResourceKvp(PRESET_KVP, json.encode(preset))
    cachedPreset = nil
end

-- true unless the player switched this feature off in /hudsettings > Features
local function featureOn(key)
    if Config.AllowPlayerFeatures == false then return true end
    local f = getPreset().display.features
    return not f or f[key] ~= false
end

-- false while the player has hidden the whole HUD (/togglehud)
local function hudOn()
    return Config.AllowPlayerFeatures == false or getPreset().display.hudOn ~= false
end

local function sendPreset(clearCustom)
    SendNUIMessage({ action = 'applyPreset', preset = getPreset(), clearCustom = clearCustom == true })
end

local function sendConfigToNUI()
    local locales = {}
    for _, key in ipairs(localeKeys) do
        locales[key] = locale(key)
    end
    local lim = Config.SettingsLimits or {}
    SendNUIMessage({ action = 'setLocales', locales = locales })
    SendNUIMessage({ action = 'setConfig', iconColors = Config.IconColors, voiceEnabled = Config.ShowVoice == true,
        deadeyeEnabled = Config.ShowDeadEye == true, bondEnabled = Config.ShowHorseBonding == true, horseNeedsEnabled = Config.ShowHorseNeeds == true,
        allowMap = Config.AllowPlayerMinimap == true, allowColors = Config.AllowPlayerColors == true, allowFeatures = Config.AllowPlayerFeatures ~= false,
        features = {
            lowNeeds = (Config.LowNeedWarning or 0) > 0,
            stressWarn = true,
            tempWarn = Config.TempFeature == true,
            wellFedNotice = Config.ServerNeeds == true and ((Config.DecayModifiers or {}).wellFed or {}).enabled == true and (Config.DecayModifiers or {}).enabled == true,
            warningSound = Config.WarningSound == true,
            heartbeat = (Config.LowHealthHeartbeat or 0) > 0 and Config.HeartbeatSound ~= nil,
            painSound = Config.DoHealthDamage == true and Config.DoHealthPainSound == true,
            stressShake = true,
            flies = Config.FlyEffect == true,
            damageFx = Config.DoHealthDamage == true and Config.DoHealthDamageFx == true,
        },
        badges = { clock = Config.ShowClock == true, compass = Config.ShowCompass == true, ammo = Config.ShowAmmo == true, weapon = Config.ShowWeaponCondition == true,
            horseinjury = Config.ShowHorseInjury == true, wellfed = Config.ServerNeeds == true and ((Config.DecayModifiers or {}).wellFed or {}).enabled == true and (Config.DecayModifiers or {}).enabled == true,
            playerid = Config.ShowPlayerId ~= false, job = Config.ShowJob ~= false, gang = Config.ShowGang ~= false,
            vehicle = Config.ShowVehicleHud ~= false },
        vehicleSpeedUnit = Config.VehicleSpeedUnit or 'mph',
        horseInjuredBelow = tonumber(Config.HorseInjuredBelow) or 25,
        clock24h = Config.Clock24h == true,
        localTimeFormat = Config.LocalTimeFormat or 'auto',
        ringCriticalAt = tonumber(Config.RingCriticalAt) or 15,
        hudElements = Config.HudElements or {},
        minimapAnchor = Config.MinimapAnchor or {},
        defaultElementLayout = Config.DefaultElementLayout or {},
        compassStyle = Config.CompassStyle or {},
        alwaysShowMoney = Config.AlwaysShowMoney ~= false,
        limits = { minOpacity = lim.minOpacity or 30, minScale = lim.minScale or 70, maxScale = lim.maxScale or 140 } })
    sendPreset(false)
end

-- admin-pushed default layout (applies only while the player has no saved layout of their own)
local function fetchDefaultLayout()
    RSGCore.Functions.TriggerCallback('hud:server:getDefaultLayout', function(layout)
        serverDefault = type(layout) == 'table' and layout or nil
        cachedPreset = nil
        if not GetResourceKvpString(PRESET_KVP) then sendPreset(false) end
    end)
end

-- NUI tells us when it has loaded (avoids the old fixed Wait(1000) race)
RegisterNUICallback('nuiReady', function(_, cb)
    sendConfigToNUI()
    fetchDefaultLayout()
    lastPayload = nil
    cb('ok')
end)

------------------------------------------------
-- hide ui
------------------------------------------------
RegisterNetEvent('HideAllUI', function()
    showUI = not showUI
end)

------------------------------------------------
-- hide native hud cores
------------------------------------------------
local function applyNativeHides()
    local hides = {
        { Config.HidePlayerHealthNative,  4,  5 },  -- health / core
        { Config.HidePlayerStaminaNative, 0,  1 },  -- stamina / core
        { Config.HidePlayerDeadEyeNative, 2,  3 },  -- deadeye / core
        { Config.HideHorseHealthNative,   6,  7 },  -- horse health / core
        { Config.HideHorseStaminaNative,  8,  9 },  -- horse stamina / core
        { Config.HideHorseCourageNative,  10, 11 }, -- horse courage / core
    }
    for _, h in ipairs(hides) do
        if h[1] then
            Citizen.InvokeNative(NATIVE_SET_HUD_ICON, h[2], 2)
            Citizen.InvokeNative(NATIVE_SET_HUD_ICON, h[3], 2)
        end
    end
end

CreateThread(applyNativeHides)

------------------------------------------------
-- login / logout
------------------------------------------------
local bankBalance = 0

local function refreshBankBalance()
    if not LocalPlayer.state.isLoggedIn then return end
    RSGCore.Functions.TriggerCallback('hud:server:getBankBalance', function(total)
        bankBalance = round2(tonumber(total) or 0)
    end)
end

CreateThread(function()
    while true do
        if Config.AlwaysShowMoney ~= false and LocalPlayer.state.isLoggedIn then
            refreshBankBalance()
        end
        Wait(10000)
    end
end)

RegisterNetEvent('RSGCore:Client:OnPlayerLoaded', function()
    showUI = true
    applyNativeHides()
    refreshBankBalance()
end)

RegisterNetEvent('RSGCore:Client:OnPlayerUnload', function()
    showUI = false
    removeFlies()
end)

-- resource restarted while already logged in
CreateThread(function()
    if LocalPlayer.state.isLoggedIn then
        showUI = true
    end
end)

------------------------------------------------
-- needs
------------------------------------------------
local function updateNeed(key, value, reduce)
    if reduce then
        value = (LocalPlayer.state[key] or (key == 'stress' and 0 or 100)) - value
    end

    value = clamp(round2(value), 0, 100)
    if LocalPlayer.state[key] ~= value then
        LocalPlayer.state:set(key, value, true)
    end
end

local function setNeed(key, value, offset)
    value = tonumber(value)
    if not value then return end
    updateNeed(key, value - (offset or 0))
end

RegisterNetEvent('hud:client:UpdateNeeds', function(newHunger, newThirst, newCleanliness)
    setNeed('hunger', newHunger)
    setNeed('thirst', newThirst)
    setNeed('cleanliness', newCleanliness, getDirt(PlayerPedId()))
end)

RegisterNetEvent('hud:client:UpdateHunger', function(v) setNeed('hunger', v) end)
RegisterNetEvent('hud:client:UpdateThirst', function(v) setNeed('thirst', v) end)
RegisterNetEvent('hud:client:UpdateStress', function(v) setNeed('stress', v) end)
RegisterNetEvent('hud:client:UpdateCleanliness', function(v) setNeed('cleanliness', v, getDirt(PlayerPedId())) end)

------------------------------------------------
-- stress
------------------------------------------------
local STRESS_NOTIFY_COOLDOWN = 30000
local lastStressNotify = { gain = 0, relieve = 0 }

-- serverApplied: the server export already wrote the value, we only show the notification
local function updateStress(amount, isGain, serverApplied)
    amount = tonumber(amount)
    if not amount or amount <= 0 then return end

    if not serverApplied then
        local playerData = RSGCore.Functions.GetPlayerData()
        if not playerData or not playerData.metadata or playerData.metadata['isdead'] then return end
        if isGain and playerData.job and playerData.job.type == 'leo' then return end -- law doesn't gain stress

        local current = LocalPlayer.state.stress or 0
        local newStress = round2(clamp(current + (isGain and amount or -amount), 0, 100))
        if newStress == current then return end
        LocalPlayer.state:set('stress', newStress, true)
    end

    -- throttle notifications so shooting/speeding doesn't spam the feed
    local key = isGain and 'gain' or 'relieve'
    local now = GetGameTimer()
    if featureOn('stressWarn') and now - lastStressNotify[key] >= STRESS_NOTIFY_COOLDOWN then
        lastStressNotify[key] = now
        RSGCore.Functions.Notify({ title = locale(isGain and 'stress_gain' or 'stress_relief'), type = 'inform', duration = 4000 })
    end
end

RegisterNetEvent('hud:client:GainStress', function(amount, serverApplied)
    updateStress(amount, true, serverApplied == true)
end)

RegisterNetEvent('hud:client:RelieveStress', function(amount, serverApplied)
    updateStress(amount, false, serverApplied == true)
end)

local function getRangeValue(list, level, key, default)
    for _, v in ipairs(list) do -- ipairs: ranges share edges (60 is in two), so order must be deterministic
        if level >= v.min and level <= v.max then
            return v[key]
        end
    end
    return default
end

-- stress gained while speeding (vehicle or mount)
CreateThread(function()
    while true do
        Wait(10000)
        local ped = PlayerPedId()
        local vehicle = IsPedOnMount(ped) and GetMount(ped) or (IsPedInAnyVehicle(ped, false) and GetVehiclePedIsIn(ped, false)) or 0
        if LocalPlayer.state.isLoggedIn and vehicle ~= 0 then
            local speed = GetEntitySpeed(vehicle) * 2.237 -- mph
            if speed >= Config.MinimumSpeed then
                updateStress(math.random(1, 3), true)
            end
        end
    end
end)

-- stress gained while shooting (fast loop only while armed)
CreateThread(function()
    while true do
        local ped = PlayerPedId()
        local _, weapon = GetCurrentPedWeapon(ped, true, 0, true)
        if LocalPlayer.state.isLoggedIn and weapon and weapon ~= UNARMED then
            if IsPedShooting(ped) and math.random() < Config.StressChance then
                updateStress(math.random(1, 3), true)
            end
            Wait(0) -- IsPedShooting is only true for the frame the shot fires
        else
            Wait(1000)
        end
    end
end)

-- stress screen effects
CreateThread(function()
    while true do
        local stress = LocalPlayer.state.stress or 0
        local range = getRangeValue(Config.EffectInterval, stress, 'timeout')
        local sleep = range and math.random(range[1], range[2]) or 10000

        if LocalPlayer.state.isLoggedIn and stress >= Config.MinimumStress and not isDead() then
            local intensity = getRangeValue(Config.Intensity['shake'], stress, 'intensity', 0.05)
            if featureOn('stressShake') then ShakeGameplayCam('SMALL_EXPLOSION_SHAKE', intensity) end

            if stress >= 100 then
                local ped = PlayerPedId()
                local fallRepeat = math.random(2, 4)
                local ragdollTimeout = fallRepeat * 1750

                if not IsPedRagdoll(ped) and IsPedOnFoot(ped) and not IsPedSwimming(ped) then
                    SetPedToRagdollWithFall(ped, ragdollTimeout, ragdollTimeout, 1, GetEntityForwardVector(ped), 1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
                end

                Wait(500)
                for _ = 1, fallRepeat do
                    Wait(750)
                    DoScreenFadeOut(200)
                    Wait(1000)
                    DoScreenFadeIn(200)
                    if featureOn('stressShake') then ShakeGameplayCam('SMALL_EXPLOSION_SHAKE', intensity) end
                end
            end
        end
        Wait(sleep)
    end
end)

------------------------------------------------
-- flies when not clean (Config.MinCleanliness)
------------------------------------------------
local FLIES_DICT = 'scr_mg_cleaning_stalls'
local FLIES_NAME = 'scr_mg_stalls_manure_flies'
local fliesHandle = false

removeFlies = function()
    if fliesHandle then
        if Citizen.InvokeNative(0x9DD5AFF561E88F2A, fliesHandle) then -- DoesParticleFxLoopedExist
            Citizen.InvokeNative(0x459598F579C98929, fliesHandle, false) -- RemoveParticleFx
        end
        fliesHandle = false
    end
end

local function updateFlies(clean)
    if LocalPlayer.state.isBathingActive then
        removeFlies()
        return
    end

    -- drop a stale handle if the effect died on its own
    if fliesHandle and not Citizen.InvokeNative(0x9DD5AFF561E88F2A, fliesHandle) then
        fliesHandle = false
    end

    if clean >= Config.MinCleanliness then
        removeFlies()
        return
    end

    if fliesHandle then return end

    local dict = joaat(FLIES_DICT)
    if not Citizen.InvokeNative(0x65BB72F29138F5D6, dict) then -- HasNamedPtfxAssetLoaded
        Citizen.InvokeNative(0xF2B2353BBC0D4E8F, dict)         -- RequestNamedPtfxAsset
        local timeout = GetGameTimer() + 3000
        while not Citizen.InvokeNative(0x65BB72F29138F5D6, dict) and GetGameTimer() < timeout do
            Wait(0)
        end
    end

    if not Citizen.InvokeNative(0x65BB72F29138F5D6, dict) then
        print('^3[rsg-hud] could not load ptfx dictionary: ' .. FLIES_DICT .. '^7')
        return
    end

    local bone = IsPedMale(PlayerPedId()) and 413 or 464
    Citizen.InvokeNative(0xA10DB07FC234DD12, FLIES_DICT) -- UseParticleFxAsset
    fliesHandle = Citizen.InvokeNative(0x9C56621462FFE7A6, FLIES_NAME, PlayerPedId(), 0.2, 0.0, -0.4, 0.0, 0.0, 0.0, bone, 1.0, 0, 0, 0) -- StartNetworkedParticleFxLoopedOnEntityBone
end

------------------------------------------------
-- temperature
------------------------------------------------
local clothingWarmth = {
    { 0x9925C067, 'WearingHat' },
    { 0x2026C46D, 'WearingShirt' },
    { 0x1D4C528A, 'WearingPants' },
    { 0x777EC6EF, 'WearingBoots' },
    { 0xE06D30CE, 'WearingCoat' },
    { 0x662AC34,  'WearingOpenCoat' },
    { 0xEABE0032, 'WearingGloves' },
    { 0x485EE834, 'WearingVest' },
    { 0xAF14310B, 'WearingPoncho' },
    { 0xA0E3AB7F, 'WearingSkirt' },
    { 0x3107499B, 'WearingChaps' },
}

local function getWarmth(ped)
    if Config.EnableNoWarmthJobs and Config.NoWarmthJobs then
        local playerData = RSGCore.Functions.GetPlayerData()
        local jobType = playerData and playerData.job and playerData.job.type
        if jobType then
            for _, exempt in pairs(Config.NoWarmthJobs) do
                if jobType == exempt then return 0 end
            end
        end
    end

    local total = 0
    for _, item in ipairs(clothingWarmth) do
        if Citizen.InvokeNative(0xFB4891BD7578CDC1, ped, item[1]) == 1 then
            total = total + (Config[item[2]] or 0)
        end
    end
    return total
end

-- temporary warmth from other resources (hot soup, cold drinks); negative values cool
local extraWarmth = {}
local function getExtraWarmth()
    local now, total = GetGameTimer(), 0
    for i = #extraWarmth, 1, -1 do
        if extraWarmth[i].untilTime <= now then table.remove(extraWarmth, i) else total = total + extraWarmth[i].amount end
    end
    return total
end

---@param amount number degrees celsius added to the body temperature
---@param duration number seconds it lasts
exports('AddWarmth', function(amount, duration)
    amount, duration = tonumber(amount), tonumber(duration)
    if not amount or not duration or duration <= 0 then return false end
    extraWarmth[#extraWarmth + 1] = { amount = math.max(-15, math.min(15, amount)), untilTime = GetGameTimer() + duration * 1000 }
    return true
end)

CreateThread(function()
    while true do
        Wait(1000)
        if LocalPlayer.state.isLoggedIn then
            -- everything is calculated in celsius; fahrenheit is display only
            local ped = PlayerPedId()
            tempC = GetTemperatureAtCoords(GetEntityCoords(ped)) + (Config.TempFeature and getWarmth(ped) or 0) + getExtraWarmth()

            if Config.TempFormat == 'fahrenheit' then
                temp = math.floor(tempC * 9 / 5 + 32)
                temperature = temp .. '°F'
            else
                temp = math.floor(tempC)
                temperature = temp .. '°C'
            end
            updateTempStatus()
        end
    end
end)

exports('GetCurrentTemperature', function()
    return temp
end)

------------------------------------------------
-- outlaw status
------------------------------------------------
CreateThread(function()
    while true do
        if LocalPlayer.state.isLoggedIn then
            RSGCore.Functions.TriggerCallback('hud:server:getoutlawstatus', function(result)
                outlawstatus = tonumber(result) or 0
            end)
        end
        Wait(30000)
    end
end)

exports('GetOutlawStatus', function()
    return outlawstatus or 0
end)

------------------------------------------------
-- warnings: low hunger/thirst + temperature status
------------------------------------------------
local lowWarned = { hunger = false, thirst = false }
local stressWarned = false

checkLowNeeds = function(state)
    local limit = Config.LowNeedWarning or 0
    local warnSound = Config.WarningSound == true and featureOn('warningSound')
    if limit > 0 and featureOn('lowNeeds') then
        for key in pairs(lowWarned) do
            local v = state[key] or 100
            if v <= limit and not lowWarned[key] then
                lowWarned[key] = true
                RSGCore.Functions.Notify({ title = locale('low_need_title'), description = locale('low_' .. key), type = 'warning', duration = 5000, id = 'rsghud_low_' .. key, sound = warnSound })
            elseif v > limit + 5 then
                lowWarned[key] = false -- hysteresis so it doesn't flicker on the boundary
            end
        end
    end

    local highStress = Config.HighStressWarning or 0
    if highStress > 0 and featureOn('stressWarn') then
        local stress = state.stress or 0
        if stress >= highStress and not stressWarned then
            stressWarned = true
            RSGCore.Functions.Notify({ title = locale('low_need_title'), description = locale('high_stress'), type = 'warning', duration = 5000, id = 'rsghud_high_stress', sound = warnSound })
        elseif stress < highStress - 5 then
            stressWarned = false
        end
    end
end

local lastTempStatus = nil

updateTempStatus = function()
    if Config.TempFeature then
        tempStatus = (tempC < Config.MinTemp and 'cold') or (tempC > Config.MaxTemp and 'hot') or nil
    else
        tempStatus = nil
    end
    if tempStatus ~= lastTempStatus then
        lastTempStatus = tempStatus
        if tempStatus and featureOn('tempWarn') then
            RSGCore.Functions.Notify({ title = locale('temp_status_title'), description = locale('temp_' .. tempStatus), type = 'warning', duration = 5000, id = 'rsghud_temp', sound = Config.WarningSound == true and featureOn('warningSound') })
        end
    end
end

-- heartbeat at low health
CreateThread(function()
    local snd = Config.HeartbeatSound
    while true do
        local sleep = 2000
        local limit = Config.LowHealthHeartbeat or 0
        if limit > 0 and snd and featureOn('heartbeat') and LocalPlayer.state.isLoggedIn and not isDead() then
            local ped = PlayerPedId()
            local maxHealth = GetEntityMaxHealth(ped)
            if maxHealth > 0 and GetEntityHealth(ped) / maxHealth * 100 <= limit then
                PlaySoundFrontend(snd.name, snd.set, true, 0)
                sleep = 1200
            end
        end
        Wait(sleep)
    end
end)

local DOWNED_FX = 'MP_Downed'

local function setDamageFx(active)
    local running = Citizen.InvokeNative(0x4A123E85D7C4CA0B, DOWNED_FX) -- AnimpostfxIsRunning
    local want = active and Config.DoHealthDamageFx and featureOn('damageFx')
    if want and not running then
        Citizen.InvokeNative(0x4102732DF6B4005F, DOWNED_FX, 0, true) -- AnimpostfxPlay
    elseif not want and running then
        Citizen.InvokeNative(0xB4FD7446BAB2F394, DOWNED_FX) -- AnimpostfxStop
    end
end

CreateThread(function()
    repeat Wait(100) until LocalPlayer.state.isLoggedIn

    while true do
        Wait(Config.StatusInterval)

        if LocalPlayer.state.isLoggedIn and not isDead() then
            local state = LocalPlayer.state
            local ped = PlayerPedId()

            -- cleanliness follows the ped's dirt level
            updateNeed('cleanliness', 100 - getDirt(ped))

            if Config.FlyEffect then
                if featureOn('flies') then updateFlies(state.cleanliness or 100) else removeFlies() end
            end

            if Config.DoHealthDamage then
                local hurt, painType = false, 9

                if (state.hunger or 100) <= 0 or (state.thirst or 100) <= 0 then
                    hurt = true
                    -- hunger/thirst damage is random
                    SetEntityHealth(ped, math.max(0, GetEntityHealth(ped) - math.random(5, 10)))
                    if Config.DoHealthPainSound and featureOn('painSound') then PlayPain(ped, 9, 1, true, true) end
                end

                local extreme = tempStatus ~= nil
                local dirty = (state.cleanliness or 100) <= 0

                -- cold / heatstroke drains the stamina core first, health only once it's empty
                if extreme and not dirty then
                    local core = Citizen.InvokeNative(0x36731AC041289BB1, ped, 1, Citizen.ResultAsInteger()) -- _GET_ATTRIBUTE_CORE_VALUE (stamina)
                    if core and core > 0 then
                        Citizen.InvokeNative(0xC6258F41D86676E0, ped, 1, math.max(0, core - (Config.TempStaminaDrain or 10))) -- _SET_ATTRIBUTE_CORE_VALUE
                        extreme = false
                    end
                end

                if extreme or dirty then
                    hurt = true
                    if dirty and not extreme then painType = 12 end
                    if Config.DoHealthPainSound and featureOn('painSound') then
                        PlayPain(ped, painType, 1, true, true)
                    end
                    SetEntityHealth(ped, math.max(0, GetEntityHealth(ped) - Config.RemoveHealth))
                end

                setDamageFx(hurt)
            end

            if not Config.ServerNeeds then -- otherwise the server decays these
                updateNeed('hunger', Config.HungerRate, true)
                updateNeed('thirst', Config.ThirstRate, true)
                updateNeed('stress', Config.StressDecayRate, true)
            end

            checkLowNeeds(state)
        else
            setDamageFx(false) -- don't carry the downed effect through death / respawn
        end
    end
end)

------------------------------------------------
-- player hud (only sends to NUI when something changed)
------------------------------------------------
local lastPayload = nil

local function samePayload(a, b)
    if not a then return false end
    for k, v in pairs(b) do
        if a[k] ~= v then return false end
    end
    for k in pairs(a) do
        if b[k] == nil then return false end
    end
    return true
end

local function round(v)
    return math.floor(v + 0.5)
end

------------------------------------------------
-- horse hunger / thirst (from rsg-stables, own active horse only)
------------------------------------------------
local function getHorseNeeds(horse)
    if GetResourceState('rsg-stables') ~= 'started' then return nil, nil end
    local ok, needs = pcall(function() return exports['rsg-stables']:GetActiveHorseNeeds() end)
    if not ok or type(needs) ~= 'table' or needs.entity ~= horse then return nil, nil end
    return round(math.max(0, math.min(100, tonumber(needs.hunger) or 100))),
           round(math.max(0, math.min(100, tonumber(needs.thirst) or 100)))
end

local currentMapMode = 'map'
local lastMountedHorse = 0

local function isMapOrUiAppOpen()
    local okMap, mapActive = pcall(Citizen.InvokeNative, 0x25B7A0206BDFAC76, `MAP`, Citizen.ResultAsInteger()) -- IsUiappActiveByHash
    if okMap and mapActive and mapActive ~= 0 then return true end
    local okPause, pauseActive = pcall(Citizen.InvokeNative, 0x25B7A0206BDFAC76, `PAUSE_MENU`, Citizen.ResultAsInteger())
    if okPause and pauseActive and pauseActive ~= 0 then return true end
    return false
end

local INPUT_OPEN_WHEEL_MENU = 0xAC4BD4F1

local function isWheelOpen()
    return IsControlPressed(0, INPUT_OPEN_WHEEL_MENU) or IsDisabledControlPressed(0, INPUT_OPEN_WHEEL_MENU)
end

-- true while the HUD should be drawn (shared by every NUI feed below)
local function hudAllowed()
    return LocalPlayer.state.isLoggedIn and showUI and hudOn() and not IsCinematicCamRendering()
        and not LocalPlayer.state.isBathingActive and not LocalPlayer.state.inClothingStore
        and not IsPauseMenuActive() and not isMapOrUiAppOpen() and not isWheelOpen()
        and not IsScreenFadedOut() and not IsScreenFadingOut()
end

local function getNearbyHorse(ped)
    if not Config.ShowNearHorse then return 0 end
    local horse = lastMountedHorse
    if (not horse or horse == 0 or not DoesEntityExist(horse)) and GetResourceState('rsg-stables') == 'started' then
        local ok, needs = pcall(function() return exports['rsg-stables']:GetActiveHorseNeeds() end)
        if ok and type(needs) == 'table' and needs.entity then
            horse = needs.entity
        end
    end
    if not horse or horse == 0 or not DoesEntityExist(horse) or IsEntityDead(horse) then
        return 0
    end
    local maxDist = tonumber(Config.NearHorseDistance) or 8.0
    if #(GetEntityCoords(ped) - GetEntityCoords(horse)) <= maxDist then
        return horse
    end
    return 0
end

CreateThread(function()
    while true do
        Wait(500)
        local payload

        if hudAllowed() then

            local ped = PlayerPedId()
            local mounted = IsPedOnMount(ped) and true or false
            local currentMount = mounted and GetMount(ped) or 0
            if currentMount and currentMount ~= 0 then
                lastMountedHorse = currentMount
            end
            local horse = (currentMount ~= 0) and currentMount or getNearbyHorse(ped)
            local nearHorse = (not mounted) and horse ~= 0
            local horsehealth, horsehealthCore, horsestamina, horsestaminaCore, horseclean, horsebond = 0, 0, 0, 0, 0, 0
            local horsehunger, horsethirst = nil, nil

            if horse ~= 0 then
                local maxHealth = Citizen.InvokeNative(0x4700A416E8324EF3, horse, Citizen.ResultAsInteger())
                local maxStamina = Citizen.InvokeNative(0xCB42AFE2B613EE55, horse, Citizen.ResultAsFloat())
                horseclean = 100 - getDirt(horse)
                horsehealthCore = clamp(round(Citizen.InvokeNative(0x36731AC041289BB1, horse, 0, Citizen.ResultAsInteger()) or 0), 0, 100)
                horsestaminaCore = clamp(round(Citizen.InvokeNative(0x36731AC041289BB1, horse, 1, Citizen.ResultAsInteger()) or 0), 0, 100)
                if Config.ShowHorseNeeds then
                    horsehunger, horsethirst = getHorseNeeds(horse)
                end
                if Config.ShowHorseBonding then
                    local maxBond = Citizen.InvokeNative(0x704674A0535A471D, horse, 7, Citizen.ResultAsInteger()) -- GET_MAX_ATTRIBUTE_RANK (PA_Bonding)
                    if maxBond and maxBond > 0 then
                        horsebond = round(Citizen.InvokeNative(0xA4C8E23E29040DE0, horse, 7, Citizen.ResultAsInteger()) / maxBond * 100) -- GET_ATTRIBUTE_RANK
                    end
                end
                if maxHealth and maxHealth > 0 then
                    horsehealth = round(Citizen.InvokeNative(0x82368787EA73C0F7, horse) / maxHealth * 100)
                end
                if maxStamina and maxStamina > 0 then
                    horsestamina = round(Citizen.InvokeNative(0x775A1CA7893AA8B5, horse, Citizen.ResultAsFloat()) / maxStamina * 100)
                end
            end

            local maxHealth = GetEntityMaxHealth(ped)
            local rawHealth = GetEntityHealth(ped)
            local healthPct = maxHealth > 0 and round(rawHealth / maxHealth * 100) or 0
            local healthCore = clamp(round(Citizen.InvokeNative(0x36731AC041289BB1, ped, 0, Citizen.ResultAsInteger()) or 0), 0, 100)
            local staminaPct = round(Citizen.InvokeNative(0x0FF421E467373FCF, PlayerId(), Citizen.ResultAsFloat()))
            local staminaCore = clamp(round(Citizen.InvokeNative(0x36731AC041289BB1, ped, 1, Citizen.ResultAsInteger()) or 0), 0, 100)
            local pData = RSGCore.Functions.GetPlayerData()
            local pMoney = (pData and pData.money) or {}
            local pJob = (pData and pData.job) or {}
            local pGang = (pData and pData.gang) or {}
            local jobLabel = pJob.label or ''
            local jobGrade = (pJob.grade and pJob.grade.name) or ''
            local gangName = pGang.name or 'none'
            local gangLabel = (gangName ~= 'none' and pGang.label) or ''
            local gangGrade = (gangName ~= 'none' and pGang.grade and pGang.grade.name) or ''

            local veh = GetVehiclePedIsIn(ped, false)
            local inVehicle = veh ~= 0 and DoesEntityExist(veh)
            local inMount = inVehicle or mounted
            local mountType = mounted and 'horse' or 'none'
            local mountName = ''
            local vehHasInventory = false
            local vehHealth, vehSpeed, vehAltitude, vehSeat, vehSeats = 100, 0, 0, -1, 1
            local vehSeatList, vehDoors = nil, nil
            local vehHasDoors, vehHasLights = false, false

            if inVehicle then
                local modelHash = GetEntityModel(veh)
                if modelHash == `hotairballoon01` then
                    mountType = 'balloon'
                elseif IsThisModelABoat and IsThisModelABoat(modelHash) then
                    mountType = 'boat'
                elseif IsThisModelATrain and IsThisModelATrain(modelHash) then
                    mountType = 'train'
                else
                    mountType = 'vehicle'
                end

                if GetResourceState('rsg-wagons') == 'started' then
                    local ok, wInfo = pcall(function() return exports['rsg-wagons']:GetActiveWagonInfo() end)
                    if ok and type(wInfo) == 'table' and wInfo.entity == veh then
                        mountName = wInfo.name or ''
                        vehHasInventory = wInfo.netId ~= nil
                    end
                end
                if mountName == '' then
                    mountName = VEHICLE_MODEL_NAMES[modelHash]
                        or (mountType == 'balloon' and 'Hot Air Balloon')
                        or (mountType == 'boat' and 'Boat')
                        or (mountType == 'train' and 'Train / Tram')
                        or 'Wagon'
                end
                vehAltitude = math.max(0, math.floor((GetEntityHeightAboveGround and GetEntityHeightAboveGround(veh)) or 0))
                local maxVh = GetEntityMaxHealth(veh)
                vehHealth = clamp(math.floor((GetEntityHealth(veh) / math.max(1, maxVh)) * 100 + 0.5), 0, 100)
                local rawSpd = GetEntitySpeed(veh) or 0.0
                vehSpeed = math.floor(rawSpd * (Config.VehicleSpeedUnit == 'kmh' and 3.6 or 2.236936) + 0.5)
                local maxPass = GetVehicleMaxNumberOfPassengers(veh) or 0
                vehSeats = maxPass + 1
                vehSeatList = {}
                for si = -1, maxPass - 1 do
                    local occ = GetPedInVehicleSeat(veh, si)
                    local isMine = (occ == ped)
                    if isMine then vehSeat = si end
                    vehSeatList[#vehSeatList + 1] = {
                        idx = si,
                        num = si + 2,
                        occupied = (occ ~= 0 and DoesEntityExist(occ)),
                        mine = isMine,
                    }
                end

                local doorBoneSets = {
                    { idx = 0, bones = { 'door_dside_f', 'carriage_door_lf' } },
                    { idx = 1, bones = { 'door_pside_f', 'carriage_door_rf' } },
                    { idx = 2, bones = { 'door_dside_r', 'carriage_door_lr' } },
                    { idx = 3, bones = { 'door_pside_r', 'carriage_door_rr' } },
                }
                vehDoors = {}
                for _, db in ipairs(doorBoneSets) do
                    local hasBone = false
                    for _, bn in ipairs(db.bones) do
                        if GetEntityBoneIndexByName(veh, bn) ~= -1 then
                            hasBone = true
                            break
                        end
                    end
                    if hasBone then
                        vehHasDoors = true
                        local openNative = Citizen.InvokeNative(0xE979BB5602AD3402, veh, db.idx)
                        vehDoors[#vehDoors + 1] = {
                            idx = db.idx,
                            open = (openNative == 1 or openNative == true) or (vehDoorsState[db.idx + 1] == true),
                        }
                    end
                end

                for _, lbn in ipairs({ 'headlight_l', 'headlight_r', 'taillight_l', 'taillight_r', 'lantern_l', 'lantern_r', 'extralight_1', 'extralight_2' }) do
                    if GetEntityBoneIndexByName(veh, lbn) ~= -1 then
                        vehHasLights = true
                        break
                    end
                end
            elseif mounted and horse ~= 0 then
                if GetResourceState('rsg-stables') == 'started' then
                    local ok, hInfo = pcall(function() return exports['rsg-stables']:GetActiveHorseNeeds() end)
                    if ok and type(hInfo) == 'table' and hInfo.entity == horse then
                        mountName = hInfo.name or ''
                        vehHasInventory = hInfo.dbId ~= nil
                    end
                end
                if mountName == '' then
                    mountName = 'Horse'
                end
                vehHealth = clamp(horsehealth, 0, 100)
                local rawSpd = GetEntitySpeed(horse) or 0.0
                vehSpeed = math.floor(rawSpd * (Config.VehicleSpeedUnit == 'kmh' and 3.6 or 2.236936) + 0.5)
                vehSeats = 2
                local mainRider = Citizen.InvokeNative(0xB676EFDA03DADA52, horse, true) -- _GET_RIDER_OF_MOUNT
                local amRider = (mainRider == ped)
                vehSeat = amRider and -1 or 0
                vehSeatList = {
                    { idx = -1, num = 1, occupied = (mainRider ~= 0 and DoesEntityExist(mainRider)), mine = amRider },
                    { idx = 0,  num = 2, occupied = (not amRider), mine = (not amRider) },
                }
            end

            payload = {
                action = 'hudtick',
                show = true,
                inVehicle = inMount,
                mountType = mountType,
                mountName = mountName,
                vehHasInventory = vehHasInventory,
                vehHealth = vehHealth,
                vehSpeed = vehSpeed,
                vehAltitude = vehAltitude,
                vehSeat = vehSeat,
                vehSeats = vehSeats,
                vehSeatList = vehSeatList,
                vehDoors = vehDoors,
                vehHasDoors = vehHasDoors,
                vehHasLights = vehHasLights,
                vehLightsOn = vehLightsOn == true,
                vehBraked = vehBraked == true,
                vehLocked = vehLocked == true,
                mapMode = currentMapMode,
                cash = round2(pMoney.cash or 0),
                bank = bankBalance,
                playerId = GetPlayerServerId(PlayerId()),
                jobLabel = jobLabel,
                jobGrade = jobGrade,
                jobDuty = pJob.onduty == true,
                gangLabel = gangLabel,
                gangGrade = gangGrade,
                health = clamp(healthPct, 0, 100),
                healthBoosted = maxHealth > 0 and rawHealth > maxHealth,
                healthCore = healthCore,
                stamina = clamp(staminaPct, 0, 100),
                staminaBoosted = staminaPct > 100,
                staminaCore = staminaCore,
                thirst = LocalPlayer.state.thirst or 100,
                hunger = LocalPlayer.state.hunger or 100,
                cleanliness = LocalPlayer.state.cleanliness or 100,
                stress = LocalPlayer.state.stress or 0,
                talking = Config.ShowVoice and Citizen.InvokeNative(0x33EEF97F, PlayerId()) and true or false, -- NetworkIsPlayerTalking
                temp = temperature,
                onHorse = mounted,
                nearHorse = nearHorse,
                horsehealth = clamp(horsehealth, 0, 100),
                horsehealthBoosted = horsehealth > 100,
                horsehealthCore = horsehealthCore,
                horsestamina = clamp(horsestamina, 0, 100),
                horsestaminaBoosted = horsestamina > 100,
                horsestaminaCore = horsestaminaCore,
                horseclean = horseclean,
                horsebond = horsebond,
                horsehunger = horsehunger,
                horsethirst = horsethirst,
                deadeye = Config.ShowDeadEye and clamp(round(Citizen.InvokeNative(0x36731AC041289BB1, ped, 2, Citizen.ResultAsInteger()) or 0), 0, 100) or 0, -- _GET_ATTRIBUTE_CORE_VALUE (deadeye)
                tempStatus = tempStatus or false,
                youhavemail = (LocalPlayer.state.telegramUnreadMessages or 0) > 0,
                outlawstatus = outlawstatus,
                wellfed = LocalPlayer.state.rsghud_wellfed == true,
                hour = Config.ShowClock and GetClockHours() or nil,
                minute = Config.ShowClock and GetClockMinutes() or nil,
            }
        else
            payload = { action = 'hudtick', show = false }
        end

        if not samePayload(lastPayload, payload) then
            lastPayload = payload
            SendNUIMessage(payload)
        end
    end
end)

------------------------------------------------
-- activity / weather report for the server's decay modifiers
-- (the server only ever uses these to make decay faster, never slower, so lying gains nothing)
------------------------------------------------
local NATIVE_IS_PED_SPRINTING = 0x57E457CD2C0FC168
local NATIVE_IS_PED_RUNNING = 0xC5286FFC176F28A2

local function nativeBool(hash, ped)
    return Citizen.InvokeNative(hash, ped, Citizen.ResultAsInteger()) ~= 0
end

CreateThread(function()
    local lastAct, lastEnv
    while true do
        Wait(1000)
        local dm = Config.DecayModifiers
        if Config.ServerNeeds and dm and dm.enabled and LocalPlayer.state.isLoggedIn then
            local ped = PlayerPedId()
            local act = 'idle'
            if IsPedSwimming(ped) then
                act = 'swim'
            elseif IsPedOnMount(ped) then
                local mount = GetMount(ped)
                act = (mount ~= 0 and GetEntitySpeed(mount) > 8.0) and 'gallop' or 'mounted'
            elseif nativeBool(NATIVE_IS_PED_SPRINTING, ped) then
                act = 'sprint'
            elseif nativeBool(NATIVE_IS_PED_RUNNING, ped) then
                act = 'run'
            end
            local env = (tempC > Config.MaxTemp and 'hot') or (tempC < Config.MinTemp and 'cold') or 'none'

            if act ~= lastAct then lastAct = act; LocalPlayer.state:set('rsghud_act', act, true) end
            if env ~= lastEnv then lastEnv = env; LocalPlayer.state:set('rsghud_env', env, true) end
        end
    end
end)

-- "well fed" buff is decided by the server (state bag), we only tell the player when it changes
local prevWellFed = nil
local lastWellFedNotify = 0
AddStateBagChangeHandler('rsghud_wellfed', ('player:%s'):format(GetPlayerServerId(PlayerId())), function(_, _, value)
    if type(value) ~= 'boolean' then return end
    if prevWellFed == nil then prevWellFed = value return end -- first value after login / restart: no notification
    if value == prevWellFed then return end
    prevWellFed = value
    if not featureOn('wellFedNotice') then return end
    local now = GetGameTimer()
    if now - lastWellFedNotify < 30000 then return end
    lastWellFedNotify = now
    RSGCore.Functions.Notify({
        title = locale('wellfed_title'),
        description = locale(value and 'wellfed_on' or 'wellfed_off'),
        type = value and 'success' or 'inform',
        duration = 4000,
        id = 'rsghud_wellfed',
    })
end)

------------------------------------------------
-- smooth compass strip feed (throttled when hidden/disabled)
------------------------------------------------
CreateThread(function()
    local lastHeading = nil
    local wasWheelOpen = false
    local minDelta = tonumber(Config.CompassMinDelta) or 0.25
    while true do
        local wheel = isWheelOpen()
        if wheel ~= wasWheelOpen then
            wasWheelOpen = wheel
            if wheel then
                lastPayload = { action = 'hudtick', show = false }
                SendNUIMessage(lastPayload)
            else
                lastPayload = nil
            end
        end

        if Config.ShowCompass == true and hudAllowed() then
            -- camera yaw is counter-clockwise, compass bearing is clockwise (0=N, 90=E, 180=S, 270=W)
            local heading = math.floor(((360.0 - GetGameplayCamRot(2).z) % 360.0) * 10 + 0.5) / 10
            if not lastHeading then
                lastHeading = heading
                SendNUIMessage({ action = 'compass', heading = heading })
            else
                local diff = math.abs(heading - lastHeading)
                if diff > 180.0 then diff = 360.0 - diff end
                if diff >= minDelta then
                    lastHeading = heading
                    SendNUIMessage({ action = 'compass', heading = heading })
                end
            end
            Wait(tonumber(Config.CompassUpdateMs) or 33)
        else
            Wait(wheel and 33 or (Config.ShowCompass == true and 500 or 2000))
        end
    end
end)

------------------------------------------------
-- weapon (ammo / condition) feed
------------------------------------------------
CreateThread(function()
    local lastCombat = nil
    while true do
        local wantCombat = Config.ShowAmmo == true or Config.ShowWeaponCondition == true
        Wait(wantCombat and 200 or 2000)

        if wantCombat and hudAllowed() then
            local ped = PlayerPedId()
            local combat = { action = 'combat', armed = false, hasAmmo = false, clip = 0, reserve = 0 }
            local _, weapon = GetCurrentPedWeapon(ped, true, 0, true)
            if weapon and weapon ~= UNARMED then
                combat.armed = true

                if Config.ShowAmmo then
                    local _, _, clip = pcall(GetAmmoInClip, ped, weapon)                -- BOOL GET_AMMO_IN_CLIP(ped, int* ammo, hash)
                    local _, total = pcall(GetAmmoInPedWeapon, ped, weapon)              -- int GET_AMMO_IN_PED_WEAPON(ped, hash)
                    local _, maxClip = pcall(GetMaxAmmoInClip, ped, weapon, true)        -- int GET_MAX_AMMO_IN_CLIP(ped, hash, p2)
                    clip, total, maxClip = tonumber(clip) or 0, tonumber(total) or 0, tonumber(maxClip) or 0
                    combat.hasAmmo = maxClip > 0 or total > 0
                    combat.clip = clip
                    combat.reserve = math.max(0, total - clip) -- total includes the loaded clip
                end

                if Config.ShowWeaponCondition then
                    local okObj, obj = pcall(GetCurrentPedWeaponEntityIndex, ped, 0)     -- weapon object in the right hand
                    if okObj and obj and obj ~= 0 and DoesEntityExist(obj) then
                        local okDeg, degradation = pcall(GetWeaponDegradation, obj)      -- 0.0 good .. 1.0 poor
                        if okDeg and tonumber(degradation) then
                            combat.condition = clamp(round((1.0 - degradation) * 100), 0, 100)
                        end
                    end
                end
            end
            if not samePayload(lastCombat, combat) then
                lastCombat = combat
                SendNUIMessage(combat)
            end
        elseif lastCombat and lastCombat.armed then
            lastCombat = { action = 'combat', armed = false, hasAmmo = false, clip = 0, reserve = 0 }
            SendNUIMessage(lastCombat)
        end
    end
end)

------------------------------------------------
-- minimap
------------------------------------------------
local lastInterior = nil
local MAP_TYPE = { off = 0, map = 1, compass = 3 }

-- uses each player's saved choice from the settings panel (server defaults from Config)
CreateThread(function()
    while true do
        Wait(500)
        local mapType = 0
        local modeName = 'off'
        local ped = PlayerPedId()
        local d = getPreset().display

        if showUI and hudOn() then
            if IsPedOnMount(ped) or IsPedInAnyVehicle(ped, false) or LocalPlayer.state.telegramIsBirdPostApproaching then
                modeName = d.mapMount or 'off'
                mapType = MAP_TYPE[modeName] or 0
            else
                modeName = d.mapFoot or 'off'
                mapType = MAP_TYPE[modeName] or 0
                if mapType == 1 then
                    local inside = GetInteriorFromEntity(ped) ~= 0
                    if inside ~= lastInterior then
                        lastInterior = inside
                        SetRadarConfigType(inside and 0xDF5DB58C or 0x25B517BF, 0) -- zoom in inside interiors
                    end
                end
            end
        end

        currentMapMode = modeName
        SetMinimapType(mapType)
    end
end)

------------------------------------------------
-- money hud
------------------------------------------------
local accountTypes = { cash = true, bloodmoney = true, bank = true }

RegisterNetEvent('hud:client:ShowAccounts', function(type, amount)
    if not LocalPlayer.state.isLoggedIn then return end
    if not accountTypes[type] or not amount then return end
    local val = round2(tonumber(amount) or 0)
    if type == 'bank' then bankBalance = val end
    SendNUIMessage({ action = 'show', type = type, [type] = val })
end)

RegisterNetEvent('hud:client:OnMoneyChange', function(type, amount, isMinus)
    if not LocalPlayer.state.isLoggedIn then return end
    local playerData = RSGCore.Functions.GetPlayerData()
    if not playerData or not playerData.money then return end
    if type == 'bank' then refreshBankBalance() end

    SendNUIMessage({
        action = 'update',
        cash = round2(playerData.money.cash or 0),
        bloodmoney = round2(playerData.money.bloodmoney or 0),
        bank = bankBalance,
        amount = round2(tonumber(amount) or 0),
        minus = isMinus and true or false,
        type = type,
    })
end)

------------------------------------------------
-- hud edit mode
------------------------------------------------
local presetOpen = false
local uiFocus = false

-- all NUI focus goes through here so push-to-talk keeps working while the UI is open
local function applyNuiFocus(enable)
    uiFocus = enable
    if enable then
        SetNuiFocus(true, true)
        SetNuiFocusKeepInput(Config.AllowPushToTalkWhileOpen == true)
    else
        SetNuiFocusKeepInput(false)
        SetNuiFocus(false, false)
    end
end

local function runPttWhitelist()
    DisableAllControlActions(0)
    DisableAllControlActions(1)
    DisableAllControlActions(2)
    local list = Config.PushToTalkControls
    if list then
        for i = 1, #list do
            local c = list[i]
            EnableControlAction(0, c, true)
            EnableControlAction(1, c, true)
            EnableControlAction(2, c, true)
        end
    end
end

CreateThread(function()
    while true do
        if uiFocus and Config.AllowPushToTalkWhileOpen then
            Wait(0)
            runPttWhitelist()
        else
            Wait(250)
        end
    end
end)

local function setEditMode(enabled)
    if enabled and (presetOpen or not LocalPlayer.state.isLoggedIn) then return end -- settings panel owns NUI focus
    if enabled == editMode then return end
    editMode = enabled
    SendNUIMessage({ action = 'toggleEditMode', enabled = enabled })
    applyNuiFocus(enabled)

    RSGCore.Functions.Notify({
        title = locale('edit_mode_on_title'),
        description = locale(enabled and 'edit_mode_on_desc' or 'edit_mode_off_desc'),
        type = enabled and 'success' or 'inform',
        duration = enabled and 5000 or 3000
    })
end

RegisterNetEvent('hud:client:ToggleEditMode', function()
    setEditMode(not editMode)
end)

RegisterCommand('togglehudpct', function()
    local preset = json.decode(json.encode(getPreset()))
    preset.display.showPct = not preset.display.showPct
    storePreset(preset)
    sendPreset(false)
end, false)

local function resetHudToDefault()
    local preset = json.decode(json.encode(getPreset()))
    preset.offsetX = 0
    preset.offsetY = 0
    preset.display.widescreenMode = 'auto'
    storePreset(preset)
    sendPreset(false)
    SendNUIMessage({ action = 'resetPositions' })
    RSGCore.Functions.Notify({
        title = locale('reset_hud_title'),
        description = locale('reset_hud_desc'),
        type = 'success',
        duration = 3000
    })
end

RegisterCommand('resethud', resetHudToDefault, false)
RegisterNUICallback('resetToDefault', function(_, cb)
    resetHudToDefault()
    cb('ok')
end)

-- admin default layout: the server asks the admin's client for its current layout and validates it again
RegisterNetEvent('hud:client:SendDefaultLayout', function()
    TriggerServerEvent('hud:server:setDefaultLayout', getPreset())
end)

RegisterNetEvent('hud:client:DefaultLayoutChanged', fetchDefaultLayout)

-- drops this player's own saved layout so the server default (or Config.DefaultPreset) applies again
RegisterCommand('resethudlayout', function()
    DeleteResourceKvp(PRESET_KVP)
    cachedPreset = nil
    sendPreset(true)
    RSGCore.Functions.Notify({ title = locale('settings_title'), description = locale('layout_reset_done'), type = 'success', duration = 3000 })
end, false)

local function setPresetMenu(open)
    presetOpen = open
    applyNuiFocus(open)
    SendNUIMessage({ action = open and 'openPresetMenu' or 'closePresetMenu', preset = getPreset() })
end

local function toggleSettings()
    if editMode then return end
    if not presetOpen and not LocalPlayer.state.isLoggedIn then return end
    if presetOpen then
        setPresetMenu(false)
        sendPreset(false) -- revert any live preview
    else
        setPresetMenu(true)
    end
end

local registered = {}
for _, cmd in ipairs({ Config.SettingsCommand or 'hudsettings', Config.PresetCommand or 'hudpreset', 'edithud' }) do
    if cmd and cmd ~= '' and not registered[cmd] then
        registered[cmd] = true
        RegisterCommand(cmd, toggleSettings, false)
    end
end

exports('OpenSettings', function() if not presetOpen then toggleSettings() end end)

------------------------------------------------
-- show / hide the whole HUD (/togglehud, saved per player)
------------------------------------------------
local function toggleHud()
    if Config.AllowPlayerFeatures == false or editMode or presetOpen then return end
    local preset = json.decode(json.encode(getPreset()))
    preset.display.hudOn = preset.display.hudOn == false -- flips: hidden -> shown, shown -> hidden
    storePreset(preset)
    sendPreset(false)
    RSGCore.Functions.Notify({
        title = locale('settings_title'),
        description = preset.display.hudOn and locale('hud_toggle_on') or locale('hud_toggle_off', Config.ToggleHudCommand or 'togglehud'),
        type = 'inform', duration = 3000, id = 'rsghud_toggle',
    })
end

local toggleHudCommand = Config.ToggleHudCommand
if toggleHudCommand and toggleHudCommand ~= '' then
    RegisterCommand(toggleHudCommand, toggleHud, false)
    TriggerEvent('chat:addSuggestion', '/' .. toggleHudCommand, locale('cmd_togglehud_help'))
end

exports('ToggleHud', toggleHud)

------------------------------------------------
-- rebindable keys (players change them in the game's key settings)
------------------------------------------------
local function registerKey(name, descKey, defaultKey, onPress)
    if not Config.UseKeyMapping or defaultKey == nil then return end
    if RSGCore.Functions.RegisterKey then
        RSGCore.Functions.RegisterKey(name, locale(descKey), defaultKey, onPress)
    else -- older rsg-core without RegisterKey: plain key mapping, ignored while a NUI has focus
        RegisterCommand('+' .. name, function() if LocalPlayer.state.isLoggedIn and not uiFocus then onPress() end end, false)
        RegisterCommand('-' .. name, function() end, false)
        RegisterKeyMapping('+' .. name, locale(descKey), 'keyboard', defaultKey)
    end
end

registerKey('rsghud_settings', 'key_settings', Config.SettingsKey, toggleSettings)
registerKey('rsghud_toggle', 'key_toggle_hud', Config.ToggleHudKey, toggleHud)

RegisterNUICallback('savePreset', function(data, cb)
    data = type(data) == 'table' and data or {}
    local preset = { layoutVersion = LAYOUT_VERSION, size = data.size, align = data.align, orientation = data.orientation,
        offsetX = clampOffset(data.offsetX), offsetY = clampOffset(data.offsetY),
        hidden = sanitiseHidden(data.hidden), display = sanitiseDisplay(data.display) }
    for key, valid in pairs(VALID_PRESET) do
        if not valid[preset[key]] then cb('invalid') return end
    end
    -- only a layout change replaces custom drag/resize of the stat icons
    local old, layoutChanged = getPreset(), false
    for _, k in ipairs(LAYOUT_KEYS) do
        if old[k] ~= preset[k] then layoutChanged = true break end
    end
    storePreset(preset)
    setPresetMenu(false)
    sendPreset(layoutChanged)
    if data.thenEdit then
        setEditMode(true)
    else
        RSGCore.Functions.Notify({ title = locale('settings_title'), description = locale('set_saved'), type = 'success', duration = 3000 })
    end
    cb('ok')
end)

RegisterNUICallback('closePresetMenu', function(_, cb)
    if presetOpen then
        setPresetMenu(false)
        sendPreset(false) -- revert any live preview
    end
    cb('ok')
end)

-- ESC or Cancel pressed in edit mode
RegisterNUICallback('disableEditMode', function(_, cb)
    if editMode then setEditMode(false) end
    cb('ok')
end)

RegisterNUICallback('saveEditMode', function(data, cb)
    if type(data) == 'table' then
        local preset = json.decode(json.encode(getPreset()))
        if type(data.offsetX) == 'number' then preset.offsetX = clampOffset(data.offsetX) end
        if type(data.offsetY) == 'number' then preset.offsetY = clampOffset(data.offsetY) end
        if data.widescreenMode and LAYOUT_MODES[data.widescreenMode] then
            preset.display.widescreenMode = data.widescreenMode
        end
        if data.hudShape and HUD_SHAPES[data.hudShape] then
            preset.display.hudShape = data.hudShape
        end
        if type(data.opacity) == 'number' then
            local lim = Config.SettingsLimits or {}
            preset.display.opacity = clampInt(data.opacity, lim.minOpacity or 30, 100, preset.display.opacity)
        end
        if type(data.compassOpacity) == 'number' then
            preset.display.compassOpacity = clampInt(data.compassOpacity, 0, 100, preset.display.compassOpacity)
        end
        if type(data.colors) == 'table' then
            preset.display.colors = sanitiseColors(data.colors)
        end
        storePreset(preset)
        sendPreset(false)
    end
    if editMode then setEditMode(false) end
    RSGCore.Functions.Notify({ title = locale('settings_title'), description = locale('set_saved'), type = 'success', duration = 3000 })
    cb('ok')
end)

------------------------------------------------
-- exports (for external scripts)
------------------------------------------------
local NEEDS = { hunger = true, thirst = true, cleanliness = true, stress = true }

exports('GetNeeds', function()
    local s = LocalPlayer.state
    return { hunger = s.hunger or 100, thirst = s.thirst or 100, cleanliness = s.cleanliness or 100, stress = s.stress or 0 }
end)

exports('GetNeed', function(key)
    if not NEEDS[key] then return nil end
    return LocalPlayer.state[key] or (key == 'stress' and 0 or 100)
end)

-- set a need to an absolute value (0-100)
exports('SetNeed', function(key, value)
    value = tonumber(value)
    if not NEEDS[key] or not value then return false end
    updateNeed(key, value)
    return true
end)

-- add (positive) or remove (negative) from a need
exports('AddNeed', function(key, amount)
    amount = tonumber(amount)
    if not NEEDS[key] or not amount then return false end
    updateNeed(key, (LocalPlayer.state[key] or (key == 'stress' and 0 or 100)) + amount)
    return true
end)

exports('GainStress', function(amount) updateStress(amount, true) end)
exports('RelieveStress', function(amount) updateStress(amount, false) end)

exports('SetHudVisible', function(visible) showUI = visible and true or false end)
exports('IsHudVisible', function() return showUI end)
exports('ToggleEditMode', function(enabled)
    if enabled == nil then enabled = not editMode end
    setEditMode(enabled and true or false)
end)
exports('IsEditMode', function() return editMode end)

------------------------------------------------
-- vehicle / wagon interaction menu & seat switcher (Z key + /seat command)
------------------------------------------------
local function setVehicleMenuOpen(open)
    vehMenuOpen = open == true
    SendNUIMessage({ action = 'vehicleMenu', open = vehMenuOpen })
    applyNuiFocus(vehMenuOpen)
end

local function switchVehicleSeat(targetSeat)
    local ped = PlayerPedId()
    if IsPauseMenuActive() or editMode then return end

    if IsPedOnMount(ped) then
        local horse = GetMount(ped)
        if horse == 0 or not DoesEntityExist(horse) then return end
        local mainRider = Citizen.InvokeNative(0xB676EFDA03DADA52, horse, true)
        local amRider = (mainRider == ped)
        local targetIdx = targetSeat and (tonumber(targetSeat) - 2) or (amRider and 0 or -1)
        if targetIdx == -1 and (mainRider == 0 or mainRider == ped) then
            Citizen.InvokeNative(0x028F76B6E78246EB, ped, horse, -1, true) -- SET_PED_ONTO_MOUNT
        elseif targetIdx == 0 then
            Citizen.InvokeNative(0x028F76B6E78246EB, ped, horse, 0, true)
        end
        return
    end

    if not IsPedInAnyVehicle(ped, false) then return end
    local veh = GetVehiclePedIsIn(ped, false)
    if veh == 0 or not DoesEntityExist(veh) then return end

    if GetEntityModel(veh) == `hotairballoon01` then
        local alt = (GetEntityHeightAboveGround and GetEntityHeightAboveGround(veh)) or 0
        if alt > 3.0 then
            RSGCore.Functions.Notify({ title = 'Hot Air Balloon', description = 'Land the balloon first before changing seats!', type = 'error', duration = 3500 })
            return
        end
    end

    local maxPass = GetVehicleMaxNumberOfPassengers(veh) or 0
    if maxPass <= 0 then return end

    if targetSeat ~= nil then
        local idx = tonumber(targetSeat)
        if not idx then return end
        local seatIdx = idx - 2 -- 1 => -1 (driver), 2 => 0 (passenger), etc.
        if seatIdx >= -1 and seatIdx < maxPass and IsVehicleSeatFree(veh, seatIdx) then
            SetPedIntoVehicle(ped, veh, seatIdx)
        end
        return
    end

    local currentSeat = -1
    for si = -1, maxPass - 1 do
        if GetPedInVehicleSeat(veh, si) == ped then
            currentSeat = si
            break
        end
    end

    local totalSeats = maxPass + 1
    for step = 1, totalSeats do
        local candidate = ((currentSeat + 1 + step) % totalSeats) - 1
        if candidate ~= currentSeat and IsVehicleSeatFree(veh, candidate) then
            SetPedIntoVehicle(ped, veh, candidate)
            return
        end
    end
end

if Config.SeatSwitchCommand and Config.SeatSwitchCommand ~= '' then
    RegisterCommand(Config.SeatSwitchCommand, function(_, args)
        switchVehicleSeat(args and args[1])
    end, false)
end

RegisterNUICallback('switchSeat', function(data, cb)
    if data and data.seatNum ~= nil then
        switchVehicleSeat(data.seatNum)
    else
        switchVehicleSeat()
    end
    cb('ok')
end)

RegisterNUICallback('vehicleAction', function(data, cb)
    local ped = PlayerPedId()
    local veh = GetVehiclePedIsIn(ped, false)
    local mounted = IsPedOnMount(ped)
    local horse = mounted and GetMount(ped) or 0
    local targetEnt = (veh ~= 0 and DoesEntityExist(veh)) and veh or ((horse ~= 0 and DoesEntityExist(horse)) and horse or 0)
    local act = data and data.type

    if act == 'close' then
        setVehicleMenuOpen(false)
        cb('ok')
        return
    end

    if targetEnt == 0 then
        setVehicleMenuOpen(false)
        cb('ok')
        return
    end

    if act == 'seat' then
        switchVehicleSeat(data.seatNum)
    elseif act == 'lights' and veh ~= 0 then
        vehLightsOn = not vehLightsOn
        Citizen.InvokeNative(0x629F06A6A1D5D5C4, veh, vehLightsOn and 2 or 1) -- SET_VEHICLE_LIGHTS
    elseif act == 'lock' and veh ~= 0 then
        vehLocked = not vehLocked
        SetVehicleDoorsLocked(veh, vehLocked and 2 or 1)
    elseif act == 'brake' then
        vehBraked = not vehBraked
        if vehBraked then
            lastBrakedVeh = targetEnt
            if veh ~= 0 and BringVehicleToHalt then BringVehicleToHalt(veh, 2.5, 1, false) end
            FreezeEntityPosition(targetEnt, true)
        else
            FreezeEntityPosition(targetEnt, false)
            lastBrakedVeh = 0
        end
    elseif act == 'door' and veh ~= 0 then
        local di = tonumber(data.doorIndex) or 0
        local slot = di + 1
        local openNative = Citizen.InvokeNative(0xE979BB5602AD3402, veh, di)
        local isOpen = (openNative == 1 or openNative == true) or (vehDoorsState[slot] == true)
        if isOpen then
            vehDoorsState[slot] = false
            Citizen.InvokeNative(0x6A3C24B91FD0EA09, veh, di, false)
        else
            vehDoorsState[slot] = true
            Citizen.InvokeNative(0x550CE392A4672412, veh, di, false, false)
        end
    elseif act == 'doorsAll' and veh ~= 0 then
        local anyOpen = false
        for di = 0, 3 do
            local slot = di + 1
            local openNative = Citizen.InvokeNative(0xE979BB5602AD3402, veh, di)
            if (openNative == 1 or openNative == true) or (vehDoorsState[slot] == true) then
                anyOpen = true
                break
            end
        end
        for di = 0, 3 do
            local slot = di + 1
            if anyOpen then
                vehDoorsState[slot] = false
                Citizen.InvokeNative(0x6A3C24B91FD0EA09, veh, di, false)
            else
                vehDoorsState[slot] = true
                Citizen.InvokeNative(0x550CE392A4672412, veh, di, false, false)
            end
        end
    elseif act == 'inventory' then
        setVehicleMenuOpen(false)
        if veh ~= 0 and GetResourceState('rsg-wagons') == 'started' then
            local ok, wInfo = pcall(function() return exports['rsg-wagons']:GetActiveWagonInfo() end)
            if ok and type(wInfo) == 'table' and wInfo.entity == veh and wInfo.netId then
                TriggerServerEvent('rsg-wagons:server:openStorage', wInfo.netId)
            end
        elseif mounted and horse ~= 0 and GetResourceState('rsg-stables') == 'started' then
            local ok, hInfo = pcall(function() return exports['rsg-stables']:GetActiveHorseNeeds() end)
            if ok and type(hInfo) == 'table' and hInfo.entity == horse and hInfo.dbId then
                TriggerServerEvent('rsg-stables:server:openHorseInventory', hInfo.dbId, NetworkGetNetworkIdFromEntity(horse))
            end
        end
    elseif act == 'exit' then
        if veh ~= 0 and GetEntityModel(veh) == `hotairballoon01` then
            local alt = (GetEntityHeightAboveGround and GetEntityHeightAboveGround(veh)) or 0
            if alt > 3.0 then
                RSGCore.Functions.Notify({ title = 'Hot Air Balloon', description = 'Land the balloon first before exiting!', type = 'error', duration = 3500 })
                cb('ok')
                return
            end
        end
        if vehBraked then
            FreezeEntityPosition(targetEnt, false)
            vehBraked = false
            lastBrakedVeh = 0
        end
        setVehicleMenuOpen(false)
        if veh ~= 0 and TaskLeaveVehicle then
            TaskLeaveVehicle(ped, veh, 0)
        elseif mounted and TaskDismountAnimal then
            TaskDismountAnimal(ped, 0, 0, 0, 0, 0)
        end
    end
    cb('ok')
end)

if Config.SeatSwitchKey then
    CreateThread(function()
        while true do
            local ped = PlayerPedId()
            if IsPedInAnyVehicle(ped, false) or IsPedOnMount(ped) then
                DisableControlAction(0, Config.SeatSwitchKey, true)
                DisableControlAction(2, Config.SeatSwitchKey, true)
                DisableControlAction(0, `INPUT_VEH_SHUFFLE`, true)
                DisableControlAction(2, `INPUT_VEH_SHUFFLE`, true)
                if IsDisabledControlJustPressed(0, Config.SeatSwitchKey) and not IsPauseMenuActive() and not editMode and not uiFocus and not vehMenuOpen then
                    setVehicleMenuOpen(true)
                end
                Wait(0)
            else
                if vehMenuOpen then
                    setVehicleMenuOpen(false)
                end
                if lastBrakedVeh ~= 0 and DoesEntityExist(lastBrakedVeh) then
                    FreezeEntityPosition(lastBrakedVeh, false)
                    lastBrakedVeh = 0
                    vehBraked = false
                end
                Wait(300)
            end
        end
    end)
end

------------------------------------------------
-- cleanup
------------------------------------------------
AddEventHandler('onResourceStop', function(resource)
    if resource ~= GetCurrentResourceName() then return end
    removeFlies()
    setDamageFx(false)
    StopGameplayCamShaking(true)
    SetMinimapType(1)
    if lastBrakedVeh ~= 0 and DoesEntityExist(lastBrakedVeh) then
        FreezeEntityPosition(lastBrakedVeh, false)
    end
    if uiFocus then applyNuiFocus(false) end
end)
