Config = {}

-- Non-secret bridge settings (URL & secret live in secrets.cfg convars)
Config.ModerationPollSeconds = 30
Config.HeartbeatMinutes = 5

-- Ace groups managed by wh-bridge (removed before re-applying on /syncperms)
Config.ManagedAceGroups = {
    'rsgcore.god',
    'rsgcore.headadmin',
    'rsgcore.developer',
    'rsgcore.admin',
    'rsgcore.mod',
    'rsgcore.helper',
    'group.god',
    'group.admin',
    'group.mod'
}

-- Jobs that sync to Discord Lawman / Doctor roles
Config.SyncedJobs = {
    law = true,
    sheriff = true,
    police = true,
    doctor = true,
    medic = true,
    ems = true
}
