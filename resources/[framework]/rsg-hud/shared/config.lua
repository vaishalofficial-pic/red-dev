Config = {}

Config.AutoDatabase = true -- create the database table on start; false = import install.sql yourself

----------------------------------
-- needs settings
----------------------------------
Config.StatusInterval = 5000 -- how often to update hunger/thirst status in milliseconds
Config.HungerRate = 0.01 -- Rate at which hunger goes down.
Config.ThirstRate = 0.01 -- Rate at which thirst goes down.

-- server-owned needs: the server decays hunger/thirst/stress and reverts client state bag tampering
Config.ServerNeeds = true
Config.MaxStressReliefPerMinute = 50 -- max stress a client may remove per minute (smoking, drinking, etc.); more is reverted
Config.MaxNeedGainPerMinute = 150 -- max hunger/thirst a client may add per minute (eating/drinking); more is reverted

----------------------------------
-- warnings
----------------------------------
Config.LowNeedWarning = 20       -- notify when hunger/thirst drops to this value (0 = off)
Config.LowHealthHeartbeat = 25   -- play a heartbeat below this health % (0 = off)
Config.HeartbeatSound = { name = 'Heartbeat', set = 'RDRO_Sniper_Tension_Sounds' } -- rdr3_discoveries audio/frontend_soundsets
Config.WarningSound = true       -- play rsg-core's warning notification sound with the low hunger / thirst and high stress warnings
Config.HighStressWarning = 80    -- notify when stress reaches this value (0 = off)

----------------------------------
-- decay modifiers (needs Config.ServerNeeds = true)
----------------------------------
-- The client only reports what it is doing (running, swimming, hot/cold weather). The server picks the multiplier from
-- this table and never lets a reported value go below 1.0, so a modified client can only make itself hungrier, not less hungry.
Config.DecayModifiers = {
    enabled = true,
    maxMultiplier = 3.0, -- hunger/thirst decay can never be multiplied by more than this
    activity = {         -- hunger and thirst decay multiplier while doing this
        run = 1.25,
        sprint = 2.0,
        swim = 1.5,
        gallop = 1.5,    -- riding fast
    },
    environment = {      -- uses Config.MinTemp / Config.MaxTemp (celsius), works even if Config.TempFeature is off
        hot  = { thirst = 1.75, hunger = 1.0 },
        cold = { thirst = 1.0,  hunger = 1.5 },
    },
    -- "well fed" buff: while hunger AND thirst are both at or above `minimum`, both fade slower (the server decides this)
    wellFed = { enabled = true, minimum = 80, decayMultiplier = 0.5 },
}

----------------------------------
-- stress settings
----------------------------------
Config.StressChance = 0.1 -- Default: 10% -- Percentage Stress Chance When Shooting (0-1)
Config.MinimumStress = 50 -- Minimum Stress Level For Screen Shaking
Config.MinimumSpeed = 100 -- Going Over This Speed Will Cause Stress
Config.StressDecayRate = 0.01 -- Rate at which stress goes down.

----------------------------------
-- hud player display settings
----------------------------------
Config.HidePlayerHealthNative  = true
Config.HidePlayerStaminaNative = true
Config.HidePlayerDeadEyeNative = true

----------------------------------
-- hud horse display settings
----------------------------------
Config.HideHorseHealthNative  = true
Config.HideHorseStaminaNative = true
Config.HideHorseCourageNative = true

----------------------------------
-- extra icons
----------------------------------
Config.ShowDeadEye = true      -- deadeye core circle
Config.ShowHorseBonding = true -- horse bonding level circle
Config.ShowHorseNeeds = true   -- horse hunger + thirst circles (needs rsg-stables, own active horse only)
Config.ShowNearHorse = true    -- also show horse health/stamina when on foot near your active horse
Config.NearHorseDistance = 8.0 -- max distance (meters) to show horse stats while dismounted

----------------------------------
-- extra badges & new RDR2 HUD elements (every player can still hide each one in /hudsettings > Icons)
----------------------------------
Config.ShowClock = true            -- local PC time + timezone badge
Config.ShowPlayerId = true         -- server player ID badge (#ID)
Config.ShowJob = true              -- current job + grade + duty status badge
Config.ShowGang = true             -- current gang + grade badge (hidden when 'none')
Config.LocalTimeFormat = 'auto'    -- 'auto' (follow PC/browser 12h/24h) | '12h' | '24h'
Config.Clock24h = false            -- legacy fallback when LocalTimeFormat is not 'auto'
Config.ShowCompass = true          -- top-center horizontal sliding compass strip
Config.CompassUpdateMs = 33        -- compass update interval in ms while HUD is visible (33 = ~30fps, 16 = ~60fps)
Config.CompassMinDelta = 0.25      -- minimum degree change before sending compass NUI update
Config.ShowAmmo = true             -- ammo in clip / reserve while holding a firearm or bow
Config.ShowWeaponCondition = true  -- condition % of the weapon in hand (0-100, from the game's weapon degradation)
Config.ShowHorseInjury = true      -- injured horse badge while mounted and the horse's health is low
Config.HorseInjuredBelow = 25      -- horse health % at or below which the injured badge shows
Config.ShowVehicleHud = true       -- wagon/vehicle HUD (wagon health circle + seat & speed badge)
Config.VehicleSpeedUnit = 'mph'    -- 'mph' or 'kmh'
Config.SeatSwitchKey = 0x26E9DC00  -- Z key (INPUT_MULTIPLAYER_INFO) to cycle seats while in a vehicle/wagon (false = off)
Config.SeatSwitchCommand = 'seat'  -- /seat or /seat <number> command ('' = off)

----------------------------------
-- bank balance command (uses rsg-banking v3 total balance when started)
----------------------------------
Config.BankCommand = 'bank'
Config.AlwaysShowMoney = true -- true = always show Cash & Bank at top-right, false = flash only on command/change

----------------------------------
-- voice icon settings
----------------------------------
Config.ShowVoice = false          -- true = show the voice icon on the HUD, false = voice icon disabled
Config.VoiceAlwaysVisible = true  -- true = always visible, false = only when talking
Config.ShowPercentages = false    -- default for the % under circle icons (players change it in /hudsettings or /togglehudpct, saved per player)

----------------------------------
-- hud settings panel (players change with /hudsettings, saved per player in client KVP)
----------------------------------
Config.SettingsCommand = 'hudsettings' -- opens the HUD settings window
Config.PresetCommand = 'hudpreset'     -- old command name, opens the same window
Config.AllowPlayerMinimap = true       -- let players choose minimap / compass / off (on foot + mounted); false = server Config only
Config.AllowPlayerColors = true        -- let players recolour icons + rings with the colour picker; false = Config.IconColors only
Config.AllowPlayerFeatures = true      -- let players turn alerts, sounds and screen effects on/off (/hudsettings > Features) and hide the whole HUD (/togglehud); false = server Config only
Config.ToggleHudCommand = 'togglehud'  -- shows / hides the whole HUD for the player (saved per player)

-- keys (default keys only, players can rebind them in the game's key settings; '' = unbound until the player binds one)
Config.UseKeyMapping = true            -- true = rsg-core RegisterKey / RegisterKeyMapping, false = commands only
Config.SettingsKey = 'F9'              -- opens the HUD settings window (Esc closes it)
Config.ToggleHudKey = ''               -- shows / hides the whole HUD
-- default ring colour thresholds (players can change these in /hudsettings > Display)
Config.RingWarnAt = 50           -- ring/core turns warning/low below this %
Config.RingBadAt = 30            -- ring/core turns red at or below this %
Config.RingCriticalAt = 15       -- subtle pulse animation at or below this % (or >= 100 - RingCriticalAt for stress)

----------------------------------
-- RDR2 minimap-anchored layout & element defaults
----------------------------------
Config.HudElements = {
    health = true,
    stamina = true,
    deadeye = true,
    hunger = true,
    thirst = true,
    cleanliness = true,
    stress = true,
    temp = true,
    horse_health = true,
    horse_stamina = true,
    horse_clean = true,
    clock = true,
    compass = true,
    playerid = true,
    job = true,
    gang = true,
}

Config.MinimapAnchor = {
    offsetX = 0, -- horizontal nudge (px) for the bottom-left minimap cluster
    offsetY = 0, -- vertical nudge (px) for the bottom-left minimap cluster
    coreSize = 36, -- upper-arc core circle diameter (px) at 1080p
    needSize = 27, -- lower/right-edge need circle diameter (px) at 1080p
    widescreenShiftVh = 2.0, -- extra horizontal shift (vh) in widescreen mode
}

-- Default element layout anchored to bottom-left (1920x1080 reference, 1080p vh units)
-- Uniform 3.33vh (36px at 1080p) circles in clean concentric arcs around the minimap
Config.DefaultElementLayout = {
    -- Inner ring: 3 player cores (134°, 112°, 90°) + 5 player needs (64°, 42°, 20°, -2°, -24°)
    ['health']        = { xVh = 7.04,  yVh = 25.83, sizeVh = 3.33 },
    ['stamina']       = { xVh = 11.91, yVh = 28.99, sizeVh = 3.33 },
    ['deadeye']       = { xVh = 17.60, yVh = 30.10, sizeVh = 3.33 },
    ['hunger']        = { xVh = 24.26, yVh = 28.56, sizeVh = 3.33 },
    ['thirst']        = { xVh = 28.89, yVh = 25.07, sizeVh = 3.33 },
    ['cleanliness']   = { xVh = 31.88, yVh = 20.10, sizeVh = 3.33 },
    ['stress']        = { xVh = 32.79, yVh = 14.37, sizeVh = 3.33 },
    ['temp']          = { xVh = 31.49, yVh = 8.72,  sizeVh = 3.33 },
    -- Outer ring: horse cores (130°, 110°) + horse needs (56°, 36°, 16°, -4°)
    ['horse-health']  = { xVh = 5.00,  yVh = 29.91, sizeVh = 3.33 },
    ['horse-stamina'] = { xVh = 10.90, yVh = 33.32, sizeVh = 3.33 },
    ['horse-hunger']  = { xVh = 28.56, yVh = 31.15, sizeVh = 3.33 },
    ['horse-thirst']  = { xVh = 33.46, yVh = 26.42, sizeVh = 3.33 },
    ['horse-clean']   = { xVh = 36.44, yVh = 20.30, sizeVh = 3.33 },
    ['horse-bond']    = { xVh = 37.15, yVh = 13.53, sizeVh = 3.33 },
    -- Contextual badges (bottom-right beside minimap) & top-right clock
    ['mail']          = { xVh = 35.80, yVh = 4.00,  sizeVh = 3.33 },
    ['outlaw']        = { xVh = 40.00, yVh = 4.00,  sizeVh = 3.33 },
    ['voice']         = { xVh = 44.20, yVh = 4.00,  sizeVh = 3.33 },
    ['wellfed']       = { xVh = 36.20, yVh = 8.40,  sizeVh = 3.33 },
    ['horseinjury']   = { xVh = 40.20, yVh = 8.40,  sizeVh = 3.33 },
    ['ammo']          = { xVh = 45.50, yVh = 8.40,  sizeVh = 2.41 },
    ['weapon']        = { xVh = 52.50, yVh = 8.40,  sizeVh = 2.41 },
    ['wagon-health']  = { xVh = 42.20, yVh = 13.40, sizeVh = 3.33 },
    ['vehicle-info']  = { xVh = 53.00, yVh = 13.40, sizeVh = 2.41 },
    ['clock']         = { rightVh = 2.20, topVh = 28.20, sizeVh = 2.41 },
}

Config.CompassStyle = {
    width = 300,  -- compass strip width (px)
    top = 86,     -- distance from top of screen (px) - clears top-center notifications
    pxPerDeg = 2.6, -- horizontal spacing per degree
}

Config.SettingsLimits = {
    minOpacity = 30, -- lowest HUD opacity a player may pick (%)
    minScale = 70,   -- smallest icon scale (%)
    maxScale = 140,  -- biggest icon scale (%)
}

-- While NUI is open, block game controls but allow push-to-talk.
Config.AllowPushToTalkWhileOpen = true
Config.PushToTalkControls = {
    0x4BC9DABB, -- INPUT_PUSH_TO_TALK
}
-- admin default layout: an admin sets their own layout with /pushhuddefault and it becomes the default for every player
-- who has not saved a layout of their own (/clearhuddefault removes it, /resethudlayout drops your own saved layout)
Config.AdminPermission = 'admin'
Config.PushDefaultCommand = 'pushhuddefault'
Config.ClearDefaultCommand = 'clearhuddefault'
Config.DefaultPreset = {
    size = 'medium',           -- 'small' | 'medium' | 'large'
    align = 'bottom-left',     -- 'bottom-left' | 'bottom-center' | 'bottom-right' | 'top-left' | 'top-center' | 'top-right'
    orientation = 'horizontal' -- 'horizontal' | 'vertical'
}

----------------------------------
-- minimap / compass settings (server defaults; players can override when Config.AllowPlayerMinimap = true)
----------------------------------
Config.OnFootMinimap = true -- set to true/false to disable/enable minimap when on foot
Config.OnFootCompass = false -- true = have the minimap set to a compass instead of off or normal minimap
Config.MountMinimap = true  -- set to false if you want to disable the minimap when on mount
Config.MountCompass  = false -- set to true if you want to have a compass instead of normal minimap while on a mount

----------------------------------
-- turn health damage on/off
----------------------------------
Config.DoHealthDamage = true

----------------------------------
-- turn screen effect on/off
----------------------------------
Config.DoHealthDamageFx = false

----------------------------------
-- turn health damage sound on/off
----------------------------------
Config.DoHealthPainSound = true

----------------------------------
-- temp settings (only one setting)
----------------------------------
Config.TempFormat = 'celsius'
--Config.TempFormat = 'fahrenheit'

----------------------------------
-- temp feature (does damage to player if too hot or cold)
----------------------------------
Config.TempFeature = false
Config.TempStaminaDrain = 10 -- cold/heatstroke drains this much stamina core per StatusInterval before health is hit

----------------------------------
-- warmth add while wearing, in °C (temp feature must be enabled)
----------------------------------
Config.WearingHat      = 0
Config.WearingShirt    = 0
Config.WearingPants    = 0
Config.WearingBoots    = 0
Config.WearingCoat     = 15
Config.WearingOpenCoat = 15
Config.WearingGloves   = 0
Config.WearingVest     = 0
Config.WearingPoncho   = 0
Config.WearingSkirt    = 0
Config.WearingChaps    = 0

----------------------------------
-- job type warmth exemptions (temp feature must be enabled)
----------------------------------
Config.EnableNoWarmthJobs = true  -- set to true/false to enable/disable the feature

Config.NoWarmthJobs = {
    'leo',      -- Law enforcement (sheriff, deputy, marshal, etc.)
    'medic',    -- Medical jobs (doctor, surgeon, etc.)
    -- add more job types here
}

----------------------------------
-- warmth limit before impacts health, always in °C regardless of TempFormat (temp feature must be enabled)
----------------------------------
Config.MinTemp = -5
Config.MaxTemp = 55

----------------------------------
-- cleanliness limit before impacts health
----------------------------------
Config.FlyEffect = true -- toggle flies on/off
Config.MinCleanliness = 30

----------------------------------
-- amount of health to remove if min/max temp reached
----------------------------------
Config.RemoveHealth = 1

----------------------------------
-- stress settings
----------------------------------
Config.Intensity = {
    ["shake"] = {
        [1] = {
            min = 50,
            max = 60,
            intensity = 0.12,
        },
        [2] = {
            min = 60,
            max = 70,
            intensity = 0.17,
        },
        [3] = {
            min = 70,
            max = 80,
            intensity = 0.22,
        },
        [4] = {
            min = 80,
            max = 90,
            intensity = 0.28,
        },
        [5] = {
            min = 90,
            max = 100,
            intensity = 0.32,
        },
    }
}

Config.EffectInterval = {
    [1] = {
        min = 50,
        max = 60,
        timeout = { 50000, 60000 } -- ms, random between min/max each cycle
    },
    [2] = {
        min = 60,
        max = 70,
        timeout = { 40000, 50000 } -- ms, random between min/max each cycle
    },
    [3] = {
        min = 70,
        max = 80,
        timeout = { 30000, 40000 } -- ms, random between min/max each cycle
    },
    [4] = {
        min = 80,
        max = 90,
        timeout = { 20000, 30000 } -- ms, random between min/max each cycle
    },
    [5] = {
        min = 90,
        max = 100,
        timeout = { 15000, 20000 } -- ms, random between min/max each cycle
    }
}

----------------------------------
-- HUD icon colors configuration
----------------------------------
Config.IconColors = {
    -- Player Status Icons (RDR2 leather & gold: semantic icon colours + low-value red)
    ['ring'] = {
        normal = '#ede8dc',      -- Off-white RDR2 ring
        warn = '#d9a441',        -- Amber/gold warning
        low = '#d94b43',         -- Red when low
        boosted = '#e5b84b'      -- Gold when fortified/boosted
    },
    ['voice'] = {
        normal = '#efeae0',      -- Off-white when not talking
        active = '#e85d56'       -- Red when talking
    },
    ['health'] = {
        normal = '#e86b63',      -- Soft crimson red
        low = '#ff3b30'          -- Bright red when low health
    },
    ['stamina'] = {
        normal = '#f0c45a',      -- Warm stamina gold
        low = '#d94b43'          -- Red when low stamina
    },
    ['hunger'] = {
        normal = '#d99b52',      -- Warm food amber
        low = '#d94b43'          -- Red when low hunger
    },
    ['thirst'] = {
        normal = '#6bb6e8',      -- Clean water blue
        low = '#d94b43'          -- Red when low thirst
    },
    ['cleanliness'] = {
        normal = '#8fd3c8',      -- Fresh aqua/teal
        low = '#d94b43'          -- Red when dirty
    },
    ['deadeye'] = {
        normal = '#e08a4b',      -- Dead Eye burnt amber
        low = '#d94b43'
    },
    ['stress'] = {
        normal = '#c48be8',      -- Muted violet
        low = '#d94b43'          -- Red when high stress
    },
    ['temp'] = {
        cold = '#6bb6e8',        -- Icy blue when cold
        hot = '#e88c4a',         -- Warm orange when hot
        normal = '#efeae0'       -- Off-white when normal
    },
    ['mail'] = {
        normal = '#efeae0',      -- Off-white when no mail
        hasmail = '#e5b84b'      -- Gold highlight when has mail
    },
    ['outlaw'] = {
        normal = '#efeae0',      -- Off-white when not outlaw
        active = '#d94b43'       -- Red when outlaw
    },
    ['compass'] = {
        normal = '#ffffff',      -- White compass by default
        active = '#ffffff'
    },
    ['clock'] = {
        normal = '#efeae0',
        active = '#e5b84b'
    },
    ['playerid'] = {
        normal = '#efeae0',
        active = '#e5b84b'
    },
    ['job'] = {
        normal = '#efeae0',
        active = '#6fbf73'
    },
    ['gang'] = {
        normal = '#efeae0',
        active = '#e5b84b'
    },
    ['money'] = {
        normal = '#efeae0',
        active = '#e5b84b'
    },
    ['ammo'] = {
        normal = '#efeae0',
        active = '#d94b43'
    },
    ['weapon'] = {
        normal = '#efeae0',
        active = '#d94b43'
    },
    ['wellfed'] = {
        normal = '#e5b84b',
        active = '#e5b84b'
    },
    ['horseinjury'] = {
        normal = '#d94b43',
        active = '#d94b43'
    },
    ['wagon_health'] = {
        normal = '#e5b84b',
        low = '#d94b43'
    },
    ['vehicle_info'] = {
        normal = '#efeae0',
        active = '#e5b84b'
    },

    -- Horse Status Icons
    ['horse_health'] = {
        normal = '#e88c84',      -- Soft coral red for horse health
        low = '#ff3b30'          -- Bright red when low
    },
    ['horse_stamina'] = {
        normal = '#ebd07a',      -- Warm gold for horse stamina
        low = '#d94b43'          -- Red when low
    },
    ['horse_bond'] = {
        normal = '#e5b84b',      -- Gold for bonding
        low = '#efeae0'
    },
    ['horse_clean'] = {
        normal = '#8fd3c8',      -- Fresh aqua for horse cleanliness
        low = '#d94b43'          -- Red when dirty
    },
    ['horse_hunger'] = {
        normal = '#d99b52',      -- Warm amber for horse hunger
        low = '#d94b43'          -- Red when hungry
    },
    ['horse_thirst'] = {
        normal = '#6bb6e8',      -- Water blue for horse thirst
        low = '#d94b43'          -- Red when thirsty
    }
}
