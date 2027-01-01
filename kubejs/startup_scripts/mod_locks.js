// Locks that the ProgressiveStages files can't express. Changes here need a
// game restart.
StartupEvents.postInit(event => {
  const NeoOriginsAPI = Java.loadClass('com.cyberday1.neoorigins.api.NeoOriginsAPI')
  const ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer')
  const FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer')

  // Fake players are machines, such as spell turrets. Only the right origin can
  // place those, so they are let through. Creative players and the admin role skip every lock.
  const isBlocked = (entity, originId) => {
    if (!(entity instanceof ServerPlayer) || entity instanceof FakePlayer) return false
    if (entity.isCreative() || entity.isSpectator() || global.adminRole.has(entity)) return false
    const current = NeoOriginsAPI.getOrigin(entity, 'neoorigins:origin')
    return !current.isPresent() || String(current.get()) !== originId
  }

  // Spells can also come from enchanted vanilla gear, so stop the cast itself.
  if (Platform.isLoaded('ars_nouveau')) {
    NativeEvents.onEvent('com.hollingsworth.arsnouveau.api.event.SpellCastEvent', event => {
      if (isBlocked(event.getEntity(), 'modpack:arcanist')) event.setCanceled(true)
    })
  }

  // Bees and magical creatures accept vanilla items, which no item lock covers.
  const CREATURE_OWNERS = {
    'ars_nouveau': 'modpack:arcanist',
    'productivebees': 'modpack:beekeeper'
  }
  const guardCreature = event => {
    // KubeJS gives an entity's type as its id, such as "minecraft:pig".
    const owner = CREATURE_OWNERS[String(event.getTarget().type).split(':')[0]]
    if (owner && isBlocked(event.getEntity(), owner)) event.setCanceled(true)
  }
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$EntityInteract', guardCreature)
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$EntityInteractSpecific', guardCreature)
})
