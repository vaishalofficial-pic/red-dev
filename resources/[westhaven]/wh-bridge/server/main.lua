-- ============================================================================
-- West Haven — wh-bridge (Server-Side Only)
-- ============================================================================
-- Never trust the client: all permission, duty, moderation, and job-sync
-- calls happen strictly on the server over HTTP with X-WH-Secret.
-- ============================================================================

local RSGCore = exports['rsg-core']:GetCoreObject()

local BRIDGE_URL = GetConvar('wh_bridge_url', 'http://127.0.0.1:3001'):gsub('/+$', '')
local BRIDGE_SECRET = GetConvar('wh_bridge_secret', '')

local StaffDuty = {} -- [source] = { onDuty = bool, discordId = string }

local function GetDiscordId(src)
    for _, id in ipairs(GetPlayerIdentifiers(src)) do
        if id:sub(1, 8) == 'discord:' then
            return id:sub(9)
        end
    end
    return nil
end

local function GetLicense(src)
    for _, id in ipairs(GetPlayerIdentifiers(src)) do
        if id:sub(1, 8) == 'license:' then
            return id
        end
    end
    return nil
end

local function BridgeRequest(method, path, payload, cb)
    if BRIDGE_SECRET == '' then
        print('^1[wh-bridge] ERROR: wh_bridge_secret convar is not set in secrets.cfg^0')
        if cb then cb(500, nil) end
        return
    end

    local body = payload and json.encode(payload) or ''
    PerformHttpRequest(BRIDGE_URL .. path, function(statusCode, responseBody)
        local parsed = nil
        if responseBody and responseBody ~= '' then
            local ok, data = pcall(json.decode, responseBody)
            if ok then parsed = data end
        end
        if cb then cb(statusCode, parsed) end
    end, method, body, {
        ['Content-Type'] = 'application/json',
        ['X-WH-Secret'] = BRIDGE_SECRET
    })
end

local function ApplyAceGroups(discordId, aceGroups)
    local principal = 'identifier.discord:' .. discordId
    for _, grp in ipairs(Config.ManagedAceGroups) do
        ExecuteCommand(('remove_principal %s %s'):format(principal, grp))
    end
    if type(aceGroups) == 'table' then
        for _, grp in ipairs(aceGroups) do
            ExecuteCommand(('add_principal %s %s'):format(principal, grp))
        end
    end
end

local function NotifyPlayer(src, msg, kind)
    TriggerClientEvent('ox_lib:notify', src, {
        title = 'The Telegraph',
        description = msg,
        type = kind or 'inform'
    })
end

-- ============================================================================
-- 1. playerConnecting: Discord check, ban enforcement, ace group sync
-- ============================================================================
AddEventHandler('playerConnecting', function(name, _, deferrals)
    local src = source
    deferrals.defer()
    Wait(0)

    deferrals.update('Checking West Haven Telegraph records...')
    local discordId = GetDiscordId(src)
    if not discordId then
        deferrals.done('Discord must be running on your PC before launching RedM to join West Haven.')
        return
    end

    BridgeRequest('GET', '/api/bridge/connect-check?discordId=' .. discordId, nil, function(status, data)
        if status ~= 200 or not data or not data.ok then
            deferrals.done('Unable to reach West Haven Telegraph verification service. Please try again shortly.')
            return
        end

        if data.banned then
            local ban = data.ban or {}
            local expiry = ban.expires_at and ('Expires: ' .. tostring(ban.expires_at)) or 'Duration: Permanent'
            deferrals.done(('You are banned from West Haven.\nReason: %s\n%s'):format(ban.reason or 'No reason provided', expiry))
            return
        end

        ApplyAceGroups(discordId, data.aceGroups)
        deferrals.done()
    end)
end)

-- ============================================================================
-- 2. Player Loaded: pending notifications, job sync, initial heartbeat
-- ============================================================================
RegisterNetEvent('RSGCore:Server:PlayerLoaded', function(Player)
    local src = Player and Player.PlayerData and Player.PlayerData.source or source
    local discordId = GetDiscordId(src)
    if not discordId then return end

    local citizenid = Player and Player.PlayerData and Player.PlayerData.citizenid or nil
    local jobName = Player and Player.PlayerData and Player.PlayerData.job and Player.PlayerData.job.name or nil

    BridgeRequest('POST', '/api/bridge/heartbeat', {
        discordId = discordId,
        citizenid = citizenid,
        license = GetLicense(src),
        addMinutes = 0
    })

    if jobName then
        BridgeRequest('POST', '/api/bridge/job-sync', {
            discordId = discordId,
            jobName = jobName
        })
        local onDuty = Player and Player.PlayerData and Player.PlayerData.job and Player.PlayerData.job.onduty or false
        local jobGrade = Player and Player.PlayerData and Player.PlayerData.job and Player.PlayerData.job.grade and Player.PlayerData.job.grade.name or nil
        local gangName = Player and Player.PlayerData and Player.PlayerData.gang and Player.PlayerData.gang.name or nil
        BridgeRequest('POST', '/api/bridge/job-duty', {
            discordId = discordId,
            name = GetPlayerName(src),
            jobName = jobName,
            jobGrade = jobGrade,
            onDuty = onDuty
        })
        BridgeRequest('POST', '/api/orgs/sync-member', {
            discordId = discordId,
            jobName = jobName,
            gangName = gangName
        })
    end

    -- Deliver queued Admin compensations safely server-side
    BridgeRequest('GET', '/api/bridge/pending-compensations/' .. discordId, nil, function(status, data)
        if status == 200 and data and type(data.compensations) == 'table' then
            local P = RSGCore.Functions.GetPlayer(src)
            if not P then return end
            for _, c in ipairs(data.compensations) do
                if c.grant_type == 'cash' or c.grant_type == 'bank' then
                    P.Functions.AddMoney(c.grant_type, tonumber(c.amount) or 0, 'wh-compensation: ' .. (c.reason or ''))
                elseif c.grant_type == 'item' then
                    P.Functions.AddItem(c.item_or_account, tonumber(c.amount) or 1)
                end
                NotifyPlayer(src, ('Received compensation: %sx %s (%s)'):format(c.amount, c.item_or_account, c.reason or 'Staff grant'), 'success')
            end
        end
    end)

    BridgeRequest('GET', '/api/tickets/pending-notifications/' .. discordId, nil, function(status, data)
        if status == 200 and data and type(data.notifications) == 'table' then
            for _, n in ipairs(data.notifications) do
                TriggerClientEvent('chat:addMessage', src, {
                    color = { 212, 175, 55 },
                    args = { '[The Telegraph] ' .. (n.title or 'Notice'), n.message or '' }
                })
            end
        end
    end)

    -- Localized welcome message
    BridgeRequest('GET', '/api/bridge/welcome-text?discordId=' .. discordId, nil, function(status, data)
        if status == 200 and data and data.message then
            NotifyPlayer(src, data.message, 'inform')
        end
    end)
end)

-- ============================================================================
-- 2b. Forward txAdmin Moderation Events to Bot
-- ============================================================================
local function ExtractDiscordFromIds(ids)
    if type(ids) ~= 'table' then return nil end
    for _, id in ipairs(ids) do
        if type(id) == 'string' and id:sub(1, 8) == 'discord:' then
            return id:sub(9)
        end
    end
    return nil
end

AddEventHandler('txAdmin:events:playerBanned', function(data)
    BridgeRequest('POST', '/api/moderation/txadmin', {
        eventType = 'banned',
        targetDiscordId = ExtractDiscordFromIds(data and data.targetids),
        staffName = data and data.author or 'txAdmin',
        reason = data and data.reason or 'Banned via txAdmin',
        durationMinutes = data and data.durationTranslated and nil or (data and data.expiration and math.floor((data.expiration - os.time()) / 60) or nil)
    })
end)

AddEventHandler('txAdmin:events:playerWarned', function(data)
    BridgeRequest('POST', '/api/moderation/txadmin', {
        eventType = 'warned',
        targetDiscordId = ExtractDiscordFromIds(data and data.targetIds),
        staffName = data and data.author or 'txAdmin',
        reason = data and data.reason or 'Warned via txAdmin'
    })
end)

AddEventHandler('txAdmin:events:playerKicked', function(data)
    BridgeRequest('POST', '/api/moderation/txadmin', {
        eventType = 'kicked',
        targetDiscordId = data and data.target and GetDiscordId(data.target) or nil,
        staffName = data and data.author or 'txAdmin',
        reason = data and data.reason or 'Kicked via txAdmin'
    })
end)

AddEventHandler('txAdmin:events:actionRevoked', function(data)
    if data and data.actionType == 'ban' then
        BridgeRequest('POST', '/api/moderation/txadmin', {
            eventType = 'revoked',
            targetDiscordId = ExtractDiscordFromIds(data.playerIds),
            staffName = data.revokedBy or 'txAdmin'
        })
    end
end)

AddEventHandler('txAdmin:events:scheduledRestart', function(data)
    BridgeRequest('POST', '/api/status/txadmin-restart', {
        type = 'scheduled',
        secondsRemaining = data and data.secondsRemaining or 60
    })
end)

AddEventHandler('txAdmin:events:serverShuttingDown', function(data)
    BridgeRequest('POST', '/api/status/txadmin-restart', {
        type = 'shutdown',
        message = data and data.message or nil
    })
end)

-- ============================================================================
-- 3. Job Sync (Lawman / Doctor)
-- ============================================================================
AddEventHandler('RSGCore:Server:OnJobUpdate', function(src, job)
    local discordId = GetDiscordId(src)
    if not discordId then return end
    BridgeRequest('POST', '/api/bridge/job-sync', {
        discordId = discordId,
        jobName = job and job.name or nil
    })
    BridgeRequest('POST', '/api/bridge/job-duty', {
        discordId = discordId,
        name = GetPlayerName(src),
        jobName = job and job.name or nil,
        jobGrade = job and job.grade and job.grade.name or nil,
        onDuty = job and job.onduty or false
    })
    BridgeRequest('POST', '/api/orgs/sync-member', {
        discordId = discordId,
        jobName = job and job.name or nil
    })
end)

AddEventHandler('RSGCore:Server:OnGangUpdate', function(src, gang)
    local discordId = GetDiscordId(src)
    if not discordId then return end
    BridgeRequest('POST', '/api/orgs/sync-member', {
        discordId = discordId,
        gangName = gang and gang.name or nil
    })
end)

-- ============================================================================
-- 3b. Batched RSG Log Forwarding -> POST /api/logs
-- ============================================================================
local LogQueue = {}
local CategoryMap = {
    joinleave = 'joins',
    death = 'deaths',
    playerdeath = 'deaths',
    money = 'money',
    banking = 'money',
    inventory = 'items',
    drop = 'items',
    admin = 'admin',
    anticheat = 'anticheat'
}

RegisterNetEvent('rsg-log:server:CreateLog', function(name, title, color, message)
    local cat = CategoryMap[string.lower(tostring(name or ''))]
    if not cat then return end
    LogQueue[#LogQueue + 1] = {
        category = cat,
        title = tostring(title or name),
        description = tostring(message or ''),
        action = tostring(name or cat)
    }
end)

CreateThread(function()
    while true do
        Wait(5000)
        if #LogQueue > 0 then
            local batch = LogQueue
            LogQueue = {}
            BridgeRequest('POST', '/api/logs', { events = batch })
        end
    end
end)

-- ============================================================================
-- 4. Commands: /syncperms, /duty, /report, /reply
-- ============================================================================
RegisterCommand('syncperms', function(src)
    if src == 0 then
        for _, pid in ipairs(GetPlayers()) do
            local dId = GetDiscordId(tonumber(pid))
            if dId then
                BridgeRequest('GET', '/api/bridge/connect-check?discordId=' .. dId, nil, function(st, data)
                    if st == 200 and data and data.ok then ApplyAceGroups(dId, data.aceGroups) end
                end)
            end
        end
        print('[wh-bridge] Synced perms for all online players.')
        return
    end

    local discordId = GetDiscordId(src)
    if not discordId then return end
    BridgeRequest('GET', '/api/bridge/connect-check?discordId=' .. discordId, nil, function(st, data)
        if st == 200 and data and data.ok then
            ApplyAceGroups(discordId, data.aceGroups)
            NotifyPlayer(src, 'Your Discord permissions have been refreshed.', 'success')
        else
            NotifyPlayer(src, 'Failed to refresh permissions.', 'error')
        end
    end)
end, false)

RegisterCommand('duty', function(src)
    if src == 0 then return end
    if not IsPlayerAceAllowed(src, 'command.kick')
        and not IsPlayerAceAllowed(src, 'rsgcore.helper')
        and not IsPlayerAceAllowed(src, 'rsgcore.mod')
        and not IsPlayerAceAllowed(src, 'rsgcore.admin')
        and not IsPlayerAceAllowed(src, 'rsgcore.headadmin')
        and not IsPlayerAceAllowed(src, 'rsgcore.god')
        and not IsPlayerAceAllowed(src, 'group.mod')
        and not IsPlayerAceAllowed(src, 'group.admin')
        and not IsPlayerAceAllowed(src, 'group.god') then
        NotifyPlayer(src, 'Only staff can toggle admin duty.', 'error')
        return
    end

    local discordId = GetDiscordId(src)
    if not discordId then return end

    local state = StaffDuty[src]
    local nextState = not (state and state.onDuty)
    StaffDuty[src] = { onDuty = nextState, discordId = discordId }

    BridgeRequest('POST', '/api/bridge/duty', {
        discordId = discordId,
        staffName = GetPlayerName(src),
        onDuty = nextState
    })

    NotifyPlayer(src, nextState and 'You are now ON STAFF DUTY.' or 'You are now OFF STAFF DUTY.', nextState and 'success' or 'inform')
end, false)

AddEventHandler('playerDropped', function()
    local src = source
    local state = StaffDuty[src]
    if state and state.onDuty then
        BridgeRequest('POST', '/api/bridge/duty', {
            discordId = state.discordId,
            staffName = GetPlayerName(src),
            onDuty = false
        })
    end
    StaffDuty[src] = nil
end)

RegisterCommand('report', function(src, args)
    if src == 0 then return end
    local discordId = GetDiscordId(src)
    if not discordId then return end

    local full = table.concat(args, ' ')
    if full == '' then
        NotifyPlayer(src, 'Usage: /report <subject> | <description>', 'error')
        return
    end

    local subject, desc = full:match('^(.-)%s*|%s*(.+)$')
    if not subject then
        subject = 'In-Game Report'
        desc = full
    end

    local Player = RSGCore.Functions.GetPlayer(src)
    local citizenid = Player and Player.PlayerData and Player.PlayerData.citizenid or nil

    BridgeRequest('POST', '/api/tickets/ingame-report', {
        discordId = discordId,
        citizenid = citizenid,
        subject = subject,
        description = desc
    }, function(st, data)
        if st == 200 and data and data.ok then
            NotifyPlayer(src, ('Telegram %s opened! Use /reply <message> to respond.'):format(data.ticketNumber), 'success')
        else
            NotifyPlayer(src, 'Could not open telegram. Please try on Discord.', 'error')
        end
    end)
end, false)

RegisterCommand('reply', function(src, args)
    if src == 0 then return end
    local discordId = GetDiscordId(src)
    local msg = table.concat(args, ' ')
    if not discordId or msg == '' then
        NotifyPlayer(src, 'Usage: /reply <message>', 'error')
        return
    end

    BridgeRequest('POST', '/api/tickets/ingame-reply', {
        discordId = discordId,
        message = msg
    }, function(st, data)
        if st == 200 and data and data.ok then
            NotifyPlayer(src, ('Reply sent to %s.'):format(data.ticketNumber), 'success')
        else
            NotifyPlayer(src, 'No open telegram found to reply to.', 'error')
        end
    end)
end, false)

-- ============================================================================
-- 5. Background Threads: Poll Discord Kicks/Bans & Playtime Heartbeat
-- ============================================================================
CreateThread(function()
    while true do
        Wait((Config.ModerationPollSeconds or 30) * 1000)
        BridgeRequest('GET', '/api/moderation/pending-actions', nil, function(st, data)
            if st ~= 200 or not data or type(data.actions) ~= 'table' then return end
            for _, act in ipairs(data.actions) do
                for _, pid in ipairs(GetPlayers()) do
                    local src = tonumber(pid)
                    local dId = GetDiscordId(src)
                    local Player = RSGCore.Functions.GetPlayer(src)
                    local cid = Player and Player.PlayerData and Player.PlayerData.citizenid or nil
                    if (act.target_discord_id and dId == act.target_discord_id) or (act.target_citizenid and cid == act.target_citizenid) then
                        DropPlayer(src, ('[%s] %s'):format(string.upper(act.action), act.reason or 'Moderated via Discord'))
                    end
                end
            end
        end)
    end
end)

CreateThread(function()
    while true do
        Wait((Config.HeartbeatMinutes or 5) * 60 * 1000)
        for _, pid in ipairs(GetPlayers()) do
            local src = tonumber(pid)
            local dId = GetDiscordId(src)
            if dId then
                local Player = RSGCore.Functions.GetPlayer(src)
                local cid = Player and Player.PlayerData and Player.PlayerData.citizenid or nil
                BridgeRequest('POST', '/api/bridge/heartbeat', {
                    discordId = dId,
                    citizenid = cid,
                    license = GetLicense(src),
                    addMinutes = Config.HeartbeatMinutes or 5
                })
            end
        end
    end
end)

-- ============================================================================
-- 6. In-Game GUI Callbacks & Server Handlers (/orgmenu & /whadmin)
-- ============================================================================
local function IsCallerStaff(src)
    return IsPlayerAceAllowed(src, 'rsgcore.helper')
        or IsPlayerAceAllowed(src, 'rsgcore.mod')
        or IsPlayerAceAllowed(src, 'rsgcore.admin')
        or IsPlayerAceAllowed(src, 'rsgcore.headadmin')
        or IsPlayerAceAllowed(src, 'rsgcore.god')
        or IsPlayerAceAllowed(src, 'group.mod')
        or IsPlayerAceAllowed(src, 'group.admin')
        or IsPlayerAceAllowed(src, 'group.god')
end

local function IsCallerAdmin(src)
    return IsPlayerAceAllowed(src, 'rsgcore.admin')
        or IsPlayerAceAllowed(src, 'rsgcore.headadmin')
        or IsPlayerAceAllowed(src, 'rsgcore.god')
        or IsPlayerAceAllowed(src, 'group.admin')
        or IsPlayerAceAllowed(src, 'group.god')
end

lib.callback.register('wh-bridge:server:isStaff', function(src)
    return {
        isStaff = IsCallerStaff(src),
        isAdmin = IsCallerAdmin(src)
    }
end)

lib.callback.register('wh-bridge:server:getMyOrgs', function(src)
    local discordId = GetDiscordId(src)
    if not discordId then return {} end
    local p = promise.new()
    BridgeRequest('GET', '/api/orgs/for-player/' .. discordId, nil, function(st, data)
        if st == 200 and data and data.ok then
            p:resolve(data.orgs or {})
        else
            p:resolve({})
        end
    end)
    return Citizen.Await(p)
end)

RegisterNetEvent('wh-bridge:server:orgAction', function(payload)
    local src = source
    local actorDiscordId = GetDiscordId(src)
    if not actorDiscordId or type(payload) ~= 'table' then return end

    if payload.action == 'create' and not IsCallerAdmin(src) then
        NotifyPlayer(src, 'Admin+ required.', 'error')
        return
    end

    local targetDiscordId = payload.targetDiscordId
    if payload.targetSrc then
        targetDiscordId = GetDiscordId(tonumber(payload.targetSrc))
        if not targetDiscordId then
            NotifyPlayer(src, 'Target player does not have Discord linked.', 'error')
            return
        end
    end

    BridgeRequest('POST', '/api/orgs/gui-action', {
        action = payload.action,
        actorDiscordId = actorDiscordId,
        orgId = payload.orgId,
        orgType = payload.orgType,
        name = payload.name,
        rsgKey = payload.rsgKey,
        targetDiscordId = targetDiscordId,
        rank = payload.rank
    }, function(st, data)
        if st == 200 and data and data.ok then
            NotifyPlayer(src, 'Organization updated and synced to Discord.', 'success')
        else
            NotifyPlayer(src, (data and data.error) or 'Action failed.', 'error')
        end
    end)
end)

RegisterNetEvent('wh-bridge:server:adminMod', function(payload)
    local src = source
    if not IsCallerStaff(src) or type(payload) ~= 'table' then return end
    if payload.action == 'ban' and not IsCallerAdmin(src) then
        NotifyPlayer(src, 'Admin+ required for bans.', 'error')
        return
    end

    local targetSrc = tonumber(payload.targetSrc)
    local targetDiscordId = targetSrc and GetDiscordId(targetSrc) or nil
    local TargetPlayer = targetSrc and RSGCore.Functions.GetPlayer(targetSrc) or nil
    local targetCid = TargetPlayer and TargetPlayer.PlayerData and TargetPlayer.PlayerData.citizenid or nil

    if not targetDiscordId and not targetCid then
        NotifyPlayer(src, 'Target player not online.', 'error')
        return
    end

    BridgeRequest('POST', '/api/moderation/action', {
        action = payload.action,
        targetDiscordId = targetDiscordId,
        targetCitizenId = targetCid,
        staffDiscordId = GetDiscordId(src),
        staffName = GetPlayerName(src),
        reason = payload.reason,
        publicReason = payload.publicReason,
        durationMinutes = payload.durationMinutes
    }, function(st, data)
        if st == 200 and data and data.ok then
            NotifyPlayer(src, ('Issued %s (%s).'):format(payload.action, data.caseNumber or 'OK'), 'success')
            if (payload.action == 'kick' or payload.action == 'ban') and targetSrc then
                DropPlayer(targetSrc, ('[%s] %s'):format(string.upper(payload.action), payload.publicReason or payload.reason))
            end
        else
            NotifyPlayer(src, 'Moderation failed.', 'error')
        end
    end)
end)

RegisterNetEvent('wh-bridge:server:adminCompensate', function(payload)
    local src = source
    if not IsCallerAdmin(src) or type(payload) ~= 'table' then return end
    local targetSrc = tonumber(payload.targetSrc)
    local P = targetSrc and RSGCore.Functions.GetPlayer(targetSrc) or nil
    if not P then
        NotifyPlayer(src, 'Target player not online.', 'error')
        return
    end

    if payload.grantType == 'cash' or payload.grantType == 'bank' then
        P.Functions.AddMoney(payload.grantType, tonumber(payload.amount) or 0, 'wh-admin: ' .. (payload.reason or ''))
    elseif payload.grantType == 'item' then
        P.Functions.AddItem(payload.itemOrAccount, tonumber(payload.amount) or 1)
    end
    NotifyPlayer(src, 'Compensation delivered.', 'success')
    NotifyPlayer(targetSrc, ('Admin granted %sx %s (%s)'):format(payload.amount, payload.itemOrAccount, payload.reason or 'Grant'), 'success')

    BridgeRequest('POST', '/api/logs', {
        category = 'admin',
        title = 'IN-GAME ADMIN COMPENSATION',
        description = ('Admin %s granted %sx %s (%s) to %s. Reason: %s'):format(
            GetPlayerName(src), payload.amount, payload.itemOrAccount, payload.grantType, GetPlayerName(targetSrc), payload.reason or ''
        )
    })
end)

-- ============================================================================
-- 7. Hook rsg-gangs Native GUI Events -> Org Logs & Bounty Board
-- ============================================================================
AddEventHandler('rsg-gangs:server:depositMoney', function(amount)
    local src = source
    local P = RSGCore.Functions.GetPlayer(src)
    local gangName = P and P.PlayerData and P.PlayerData.gang and P.PlayerData.gang.name or nil
    if not gangName then return end
    BridgeRequest('POST', '/api/orgs/log', {
        rsgKey = gangName,
        actorDiscordId = GetDiscordId(src),
        actorName = GetPlayerName(src),
        action = 'deposit',
        summary = ('Deposited **$%s** into gang treasury.'):format(tostring(amount))
    })
end)

AddEventHandler('rsg-gangs:server:withdrawMoney', function(amount)
    local src = source
    local P = RSGCore.Functions.GetPlayer(src)
    local gangName = P and P.PlayerData and P.PlayerData.gang and P.PlayerData.gang.name or nil
    if not gangName then return end
    BridgeRequest('POST', '/api/orgs/log', {
        rsgKey = gangName,
        actorDiscordId = GetDiscordId(src),
        actorName = GetPlayerName(src),
        action = 'withdraw',
        summary = ('Withdrew **$%s** from gang treasury.'):format(tostring(amount))
    })
end)

AddEventHandler('rsg-gangs:server:postBounty', function(amount, targetType, targetId)
    local src = source
    BridgeRequest('POST', '/api/roleplay/bounty', {
        targetName = ('%s (%s)'):format(tostring(targetId or 'Unknown'), tostring(targetType or 'outlaw')),
        crime = 'Gang / Frontier Bounty',
        reward = '$' .. tostring(amount or 0),
        issuedBy = GetPlayerName(src)
    })
end)
