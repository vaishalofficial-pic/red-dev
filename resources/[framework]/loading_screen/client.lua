local isShutdown = false

local function doShutdown()
    if isShutdown then return end
    isShutdown = true
    ShutdownLoadingScreen()
    ShutdownLoadingScreenNui()
end

-- Listen for shutdown event from character creator, character selection, or world spawn
RegisterNetEvent("vorp:loadingScreenShutdown", doShutdown)
RegisterNetEvent("vorpcharacter:characterCreatorReady", doShutdown)
RegisterNetEvent("vorpcharacter:characterSelectReady", doShutdown)

-- Fallback safety timer: if vorp_character doesn't trigger shutdown within 45s, shut down automatically
AddEventHandler("playerSpawned", function()
    SetTimeout(45000, function()
        doShutdown()
    end)
end)
