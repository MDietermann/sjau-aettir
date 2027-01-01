// The spell staffs from the draugr mod only work for magic classes and the admin role.
// The class check for the server is in server_scripts/staff_lock.js. Changes
// here need a game restart.
global.staffLock = {
  // What a class plays as, so chef_rogue counts as rogue. Add new magic classes here.
  classes: ['voxelmancer', 'illusionist', 'runecaster', 'cleric'],
  mayUse: null
}

StartupEvents.postInit(event => {
  const ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer')
  const PlayerClass = Java.loadClass('net.minecraft.world.entity.player.Player')
  const FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer')
  const ClientState = Platform.isClientEnvironment() ? Java.loadClass('com.cyberday1.neoorigins.client.ClientOriginState') : null
  const CLASS_LAYER = Java.loadClass('net.minecraft.resources.ResourceLocation').parse('neoorigins:class')
  const lock = global.staffLock

  const isStaff = stack => String(stack.id).startsWith('mebahelcreaturesdraugr:staff/')
  const isBlocked = player => {
    if (!(player instanceof PlayerClass) || player.isCreative() || player.isSpectator()) return false
    if (player instanceof ServerPlayer) return player instanceof FakePlayer || !global.adminRole.has(player) && (lock.mayUse === null || !lock.mayUse(player))
    // The player's own game: stops the casting pose and sounds before the server says no.
    if (ClientState === null || global.adminRole.mine) return false
    const id = String(ClientState.getOrigin(CLASS_LAYER)).replace('modpack:', '')
    return !lock.classes.some(name => id === name || id.endsWith('_' + name))
  }

  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickItem', event => {
    if (!isStaff(event.getItemStack()) || !isBlocked(event.getEntity())) return
    event.setCanceled(true)
    if (event.getEntity() instanceof ServerPlayer) event.getEntity().displayClientMessage(Text.translate('Only magic classes can use this staff.'), true)
  })
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingEntityUseItemEvent$Start', event => {
    if (isStaff(event.getItem()) && isBlocked(event.getEntity())) event.setCanceled(true)
  })
})
