// Keys and events for the Lokaburr's (Voxel's) worlds. What they do is in
// server_scripts/world_walker.js, so that it can be changed with /reload.
global.worldWalker = {
  // kept over /reload
  bags: {}, rifts: [], banished: [], dizzy: {}, waits: {}, fights: {}, lastWorld: {}, jobs: [],
  jump: null, bend: null, hurt: null, harmed: null, death: null, breaking: null, placing: null, using: null, touching: null, bursting: null
}
const WalkerEvents = global.worldWalker
const WalkerPriority = Java.loadClass('net.neoforged.bus.api.EventPriority')

if (Platform.isLoaded('neoorigins')) {
  NeoOrigins.registerActivePower('modpack:world_jump', { onUse: player => WalkerEvents.jump ? WalkerEvents.jump(player) : false })
  NeoOrigins.registerActivePower('modpack:world_bend', { onUse: player => WalkerEvents.bend ? WalkerEvents.bend(player) : false })

  // First, so that a hit that is refused costs nothing else.
  NativeEvents.onEvent(WalkerPriority.HIGHEST, 'net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent', event => {
    if (WalkerEvents.hurt) WalkerEvents.hurt(event)
  })
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Post', event => {
    if (WalkerEvents.harmed) WalkerEvents.harmed(event)
  })
  // Late, so that the abilities of the classes that prevent a death go first.
  NativeEvents.onEvent(WalkerPriority.LOW, 'net.neoforged.neoforge.event.entity.living.LivingDeathEvent', event => {
    if (WalkerEvents.death) WalkerEvents.death(event)
  })
  // Who may do what on an island.
  NativeEvents.onEvent('net.neoforged.neoforge.event.level.BlockEvent$BreakEvent', event => { if (WalkerEvents.breaking) WalkerEvents.breaking(event) })
  NativeEvents.onEvent('net.neoforged.neoforge.event.level.BlockEvent$EntityPlaceEvent', event => { if (WalkerEvents.placing) WalkerEvents.placing(event) })
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock', event => { if (WalkerEvents.using) WalkerEvents.using(event) })
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickItem', event => { if (WalkerEvents.using) WalkerEvents.using(event) })
  ;['PlayerInteractEvent$EntityInteract', 'PlayerInteractEvent$EntityInteractSpecific', 'AttackEntityEvent'].forEach(name => {
    NativeEvents.onEvent('net.neoforged.neoforge.event.entity.player.' + name, event => { if (WalkerEvents.touching) WalkerEvents.touching(event) })
  })
  NativeEvents.onEvent('net.neoforged.neoforge.event.level.ExplosionEvent$Detonate', event => { if (WalkerEvents.bursting) WalkerEvents.bursting(event) })
}
