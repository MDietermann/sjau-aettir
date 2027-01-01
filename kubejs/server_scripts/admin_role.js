// /adminrole on|off for yourself, /adminrole <player> on|off for others. Only for
// operators of level 3 or higher and the server console. What the role opens is in
// origin_stages.js, voxel_skills.js, mod_locks.js, skin_deep_lock.js and staff_lock.js.
const tellAdminRole = player => player.sendData('modpack_admin_role', { on: global.adminRole.has(player) })

function setAdminRole(source, player, on) {
  player.persistentData.putBoolean('modpackAdminRole', on)
  tellAdminRole(player)
  player.tell(on ? Text.translate('You have the admin role: you can use the mods of every origin.') : Text.translate('You no longer have the admin role.'))
  const name = player.getGameProfile().getName()
  source.sendSuccess(() => on ? Text.translate('%s now has the admin role.', name) : Text.translate('%s no longer has the admin role.', name), true)
  return 1
}

ServerEvents.commandRegistry(event => {
  const Commands = event.commands, Arguments = event.arguments
  const onOff = (node, playerOf) => {
    ;['on', 'off'].forEach(word => {
      node.then(Commands.literal(word).executes(context => setAdminRole(context.source, playerOf(context), word === 'on')))
    })
    return node
  }
  event.register(onOff(Commands.literal('adminrole').requires(source => source.hasPermission(3)), context => context.source.getPlayerOrException())
    .then(onOff(Commands.argument('player', Arguments.PLAYER.create(event)), context => Arguments.PLAYER.getResult(context, 'player'))))
})

PlayerEvents.loggedIn(event => tellAdminRole(event.player))
