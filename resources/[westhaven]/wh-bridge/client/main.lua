-- ============================================================================
-- West Haven — wh-bridge Client GUI (ox_lib)
-- ============================================================================
-- /orgmenu : Business & Gang management GUI (hire, fire, promote, rename, logs)
-- /whadmin : Staff & Admin quick GUI (create business/gang, warn/kick/ban, duty)
-- ============================================================================

local function OpenOrgManageMenu(org)
    local canManage = org.rank_role == 'owner' or org.rank_role == 'coboss' or org.rank_role == 'manager'
    local opts = {}

    if canManage then
        opts[#opts + 1] = {
            title = 'Hire / Recruit Member',
            description = 'Grant Discord role & OOC channel access',
            icon = 'user-plus',
            onSelect = function()
                local input = lib.inputDialog('Hire / Recruit — ' .. org.name, {
                    { type = 'number', label = 'Player Server ID', required = true, min = 1 },
                    {
                        type = 'select',
                        label = 'Rank',
                        required = true,
                        default = 'member',
                        options = {
                            { value = 'member', label = 'Employee / Member' },
                            { value = 'manager', label = 'Manager (sees logs)' },
                            { value = 'coboss', label = 'Co-Boss (Owner only)' },
                        }
                    }
                })
                if not input then return end
                TriggerServerEvent('wh-bridge:server:orgAction', {
                    action = 'hire',
                    orgId = org.id,
                    targetSrc = tonumber(input[1]),
                    rank = input[2]
                })
            end
        }

        if type(org.members) == 'table' and #org.members > 0 then
            opts[#opts + 1] = {
                title = 'Promote / Demote Member',
                description = 'Change member rank (Manager/Co-Boss)',
                icon = 'arrow-up-right-dots',
                onSelect = function()
                    local memberOpts = {}
                    for _, m in ipairs(org.members) do
                        if m.rank_role ~= 'owner' then
                            memberOpts[#memberOpts + 1] = {
                                value = m.discord_id,
                                label = ('Discord %s (%s)'):format(m.discord_id, m.rank_role)
                            }
                        end
                    end
                    if #memberOpts == 0 then
                        lib.notify({ title = 'West Haven', description = 'No members to promote.', type = 'inform' })
                        return
                    end
                    local input = lib.inputDialog('Promote / Demote — ' .. org.name, {
                        { type = 'select', label = 'Member', required = true, options = memberOpts },
                        {
                            type = 'select',
                            label = 'New Rank',
                            required = true,
                            options = {
                                { value = 'member', label = 'Employee / Member' },
                                { value = 'manager', label = 'Manager' },
                                { value = 'coboss', label = 'Co-Boss' },
                            }
                        }
                    })
                    if not input then return end
                    TriggerServerEvent('wh-bridge:server:orgAction', {
                        action = 'promote',
                        orgId = org.id,
                        targetDiscordId = input[1],
                        rank = input[2]
                    })
                end
            }

            opts[#opts + 1] = {
                title = 'Fire / Remove Member',
                description = 'Revoke Discord role & OOC access',
                icon = 'user-minus',
                onSelect = function()
                    local memberOpts = {}
                    for _, m in ipairs(org.members) do
                        if m.rank_role ~= 'owner' then
                            memberOpts[#memberOpts + 1] = {
                                value = m.discord_id,
                                label = ('Discord %s (%s)'):format(m.discord_id, m.rank_role)
                            }
                        end
                    end
                    if #memberOpts == 0 then
                        lib.notify({ title = 'West Haven', description = 'No members to remove.', type = 'inform' })
                        return
                    end
                    local input = lib.inputDialog('Remove Member — ' .. org.name, {
                        { type = 'select', label = 'Member', required = true, options = memberOpts }
                    })
                    if not input then return end
                    TriggerServerEvent('wh-bridge:server:orgAction', {
                        action = 'fire',
                        orgId = org.id,
                        targetDiscordId = input[1]
                    })
                end
            }
        end

        if org.rank_role == 'owner' or org.rank_role == 'coboss' then
            opts[#opts + 1] = {
                title = 'Rename Organization',
                description = 'Updates Discord role, channels & registry',
                icon = 'pen-to-square',
                onSelect = function()
                    local input = lib.inputDialog('Rename — ' .. org.name, {
                        { type = 'input', label = 'New Name', required = true, min = 3, max = 64 }
                    })
                    if not input then return end
                    TriggerServerEvent('wh-bridge:server:orgAction', {
                        action = 'rename',
                        orgId = org.id,
                        name = input[1]
                    })
                end
            }
        end

        opts[#opts + 1] = {
            title = 'View Recent Business Logs',
            description = 'Last 10 recorded actions',
            icon = 'scroll',
            onSelect = function()
                local logOpts = {}
                if type(org.logs) == 'table' and #org.logs > 0 then
                    for _, l in ipairs(org.logs) do
                        logOpts[#logOpts + 1] = {
                            title = ('[%s]'):format(string.upper(l.action or 'LOG')),
                            description = l.summary or '',
                            disabled = true
                        }
                    end
                else
                    logOpts[#logOpts + 1] = { title = 'No logs recorded yet', disabled = true }
                end
                lib.registerContext({
                    id = 'wh_org_logs_menu',
                    title = org.name .. ' — Logs',
                    menu = 'wh_org_manage_menu',
                    options = logOpts
                })
                lib.showContext('wh_org_logs_menu')
            end
        }
    else
        opts[#opts + 1] = {
            title = ('Your Rank: %s'):format(org.rank_role or 'member'),
            description = 'Only Owners, Co-Bosses, and Managers can manage staff.',
            disabled = true
        }
    end

    lib.registerContext({
        id = 'wh_org_manage_menu',
        title = ('%s (%s)'):format(org.name, string.upper(org.org_type)),
        menu = 'wh_org_list_menu',
        options = opts
    })
    lib.showContext('wh_org_manage_menu')
end

RegisterCommand('orgmenu', function()
    local orgs = lib.callback.await('wh-bridge:server:getMyOrgs', false)
    if not orgs or #orgs == 0 then
        lib.notify({ title = 'The Telegraph', description = 'You do not belong to any registered business or gang.', type = 'inform' })
        return
    end

    local options = {}
    for _, org in ipairs(orgs) do
        options[#options + 1] = {
            title = org.name,
            description = ('Type: %s | Your Rank: %s'):format(org.org_type, org.rank_role),
            icon = org.org_type == 'business' and 'briefcase' or 'fire',
            onSelect = function()
                OpenOrgManageMenu(org)
            end
        }
    end

    lib.registerContext({
        id = 'wh_org_list_menu',
        title = 'West Haven — Businesses & Gangs',
        options = options
    })
    lib.showContext('wh_org_list_menu')
end, false)

-- ============================================================================
-- Admin & Staff In-Game GUI (/whadmin)
-- ============================================================================
RegisterCommand('whadmin', function()
    local access = lib.callback.await('wh-bridge:server:isStaff', false)
    if not access or not access.isStaff then
        lib.notify({ title = 'The Telegraph', description = 'Only Staff / Admins can open this menu.', type = 'error' })
        return
    end

    local options = {
        {
            title = 'Toggle Staff Duty',
            description = 'Start or end your logged staff duty session',
            icon = 'shield-halved',
            onSelect = function()
                ExecuteCommand('duty')
            end
        },
        {
            title = 'Sync My Discord Permissions',
            description = 'Refresh ace groups from Discord roles',
            icon = 'rotate',
            onSelect = function()
                ExecuteCommand('syncperms')
            end
        },
        {
            title = 'Moderate Player (Warn / Kick / Ban)',
            description = 'Syncs to Discord Wall of Shame & wh_moderation',
            icon = 'gavel',
            onSelect = function()
                local input = lib.inputDialog('West Haven Moderation', {
                    { type = 'number', label = 'Target Player Server ID', required = true, min = 1 },
                    {
                        type = 'select',
                        label = 'Action',
                        required = true,
                        options = {
                            { value = 'warn', label = 'Warn' },
                            { value = 'kick', label = 'Kick' },
                            { value = 'ban', label = 'Ban (Admin+)' },
                        }
                    },
                    { type = 'number', label = 'Ban Duration Minutes (0 = Permanent)', default = 1440, min = 0 },
                    { type = 'input', label = 'Internal Reason', required = true },
                    { type = 'input', label = 'Public Reason (Wall of Shame)', required = false }
                })
                if not input then return end
                TriggerServerEvent('wh-bridge:server:adminMod', {
                    targetSrc = tonumber(input[1]),
                    action = input[2],
                    durationMinutes = tonumber(input[3]) or 0,
                    reason = input[4],
                    publicReason = input[5]
                })
            end
        }
    }

    if access.isAdmin then
        options[#options + 1] = {
            title = 'Create Business (Role + OOC + Logs)',
            description = 'Auto-creates Discord role, channels, logs & registry',
            icon = 'store',
            onSelect = function()
                local input = lib.inputDialog('Create Business', {
                    { type = 'input', label = 'Business Name', required = true },
                    { type = 'number', label = 'Owner Server ID', required = true, min = 1 },
                    { type = 'input', label = 'RSG Job Name (optional, e.g. saloon)', required = false }
                })
                if not input then return end
                TriggerServerEvent('wh-bridge:server:orgAction', {
                    action = 'create',
                    orgType = 'business',
                    name = input[1],
                    targetSrc = tonumber(input[2]),
                    rsgKey = input[3]
                })
            end
        }
        options[#options + 1] = {
            title = 'Create Gang (Role + OOC + Registry)',
            description = 'Auto-creates Discord role, channels & registry',
            icon = 'skull-crossbones',
            onSelect = function()
                local input = lib.inputDialog('Create Gang', {
                    { type = 'input', label = 'Gang Name', required = true },
                    { type = 'number', label = 'Leader Server ID', required = true, min = 1 },
                    { type = 'input', label = 'RSG Gang Name (optional)', required = false }
                })
                if not input then return end
                TriggerServerEvent('wh-bridge:server:orgAction', {
                    action = 'create',
                    orgType = 'gang',
                    name = input[1],
                    targetSrc = tonumber(input[2]),
                    rsgKey = input[3]
                })
            end
        }
        options[#options + 1] = {
            title = 'Queue Player Compensation',
            description = 'Grant cash, bank, or item (logged to admin)',
            icon = 'coins',
            onSelect = function()
                local input = lib.inputDialog('Queue Compensation', {
                    { type = 'number', label = 'Target Server ID', required = true, min = 1 },
                    {
                        type = 'select',
                        label = 'Type',
                        required = true,
                        options = {
                            { value = 'cash', label = 'Cash' },
                            { value = 'bank', label = 'Bank' },
                            { value = 'item', label = 'Item' },
                        }
                    },
                    { type = 'input', label = 'Item Name (or cash/bank)', required = true, default = 'cash' },
                    { type = 'number', label = 'Amount', required = true, min = 1 },
                    { type = 'input', label = 'Reason / Ticket #', required = true }
                })
                if not input then return end
                TriggerServerEvent('wh-bridge:server:adminCompensate', {
                    targetSrc = tonumber(input[1]),
                    grantType = input[2],
                    itemOrAccount = input[3],
                    amount = tonumber(input[4]),
                    reason = input[5]
                })
            end
        }
    end

    lib.registerContext({
        id = 'wh_admin_menu',
        title = 'West Haven — Marshal & Admin GUI',
        options = options
    })
    lib.showContext('wh_admin_menu')
end, false)
