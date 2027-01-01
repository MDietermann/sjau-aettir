// The key press and hits on players arrive here. What they do is in
// server_scripts/voxelmancer.js, so that it can be changed with /reload.
const VoxelServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer')

global.voxelmancer = { orbits: {}, flying: [], throwCubes: null, blockHit: null }

if (Platform.isLoaded('neoorigins')) {
  NeoOrigins.registerActivePower('modpack:voxel_throw', {
    onUse: player => global.voxelmancer.throwCubes ? global.voxelmancer.throwCubes(player) : false
  })

  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent', event => {
    if (event.entity instanceof VoxelServerPlayer && global.voxelmancer.blockHit) global.voxelmancer.blockHit(event)
  })
}
