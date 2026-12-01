-- removes challenge events / notifications
local IgnoredEvents = {
    [joaat('EVENT_CHALLENGE_GOAL_COMPLETE')] = true,
    [joaat('EVENT_CHALLENGE_REWARD')] = true,
    [joaat('EVENT_CHALLENGE_GOAL_UPDATE')] = true,
    [joaat('EVENT_DAILY_CHALLENGE_STREAK_COMPLETED')] = true,
}

CreateThread(function()
    while true do
        Wait(10)
        for i = 0, GetNumberOfEvents(0) - 1 do
            if IgnoredEvents[GetEventAtIndex(0, i)] then
                Citizen.InvokeNative(0x6035E8FBCA32AC5E)
            end
        end
    end
end)

-- stop auto-shuffle into the driver seat (re-applied on every character load, the ped changes)
local function applyNoShuffle()
    local ped = PlayerPedId()
    if Config.StopAutoShuffle then
        SetPedConfigFlag(ped, 65, true) -- PCF_PreventAutoShuffleToDriversSeat
    end
    if Config.DisableManualSeatShuffle then
        SetPedConfigFlag(ped, 184, true) -- PCF_DisableSeatShuffle
    end
end
applyNoShuffle()
RegisterNetEvent('RSGCore:Client:OnPlayerLoaded', function()
    Wait(1000)
    applyNoShuffle()
end)

if Config.DisableManualSeatShuffle then
    CreateThread(function()
        while true do
            local ped = PlayerPedId()
            if IsPedInAnyVehicle(ped, false) then
                DisableControlAction(0, 0x26E9DC00, true)
                DisableControlAction(2, 0x26E9DC00, true)
                DisableControlAction(0, `INPUT_VEH_SHUFFLE`, true)
                DisableControlAction(2, `INPUT_VEH_SHUFFLE`, true)
                Wait(0)
            else
                Wait(300)
            end
        end
    end)
end
