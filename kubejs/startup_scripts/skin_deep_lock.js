// Only the Voxel origin and the admin role get Skin Deep's abilities. Skin Deep asks every gate
// on the server twice a second and tells the client the result.
// This is a startup script because gates can't be removed: a server script
// would add another one on every /reload.
StartupEvents.postInit(event => {
  if (!Platform.isLoaded('skindeep')) return

  const NeoOriginsAPI = Java.loadClass('com.cyberday1.neoorigins.api.NeoOriginsAPI')
  const PlayerAbilities = Java.loadClass('fr.skindeep.server.PlayerAbilities')

  PlayerAbilities.addGate((player, ability) => {
    // Right after a jump between worlds they are too dizzy for Skin Deep's own transfer.
    const dizzy = global.worldWalker && global.worldWalker.dizzy[String(player.uuid)]
    if (dizzy && String(ability.id()) === 'transfer' && player.server.tickCount < dizzy) return false
    if (global.adminRole.has(player)) return true
    const current = NeoOriginsAPI.getOrigin(player, 'neoorigins:origin')
    return current.isPresent() && String(current.get()) === 'modpack:voxel'
  })
})
