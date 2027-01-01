// The admin role: a player who has it may use the mods of every origin and keeps
// their own origin. Operators give it with /adminrole, see server_scripts/admin_role.js.
global.adminRole = {
  has: player => player.persistentData.getBoolean('modpackAdminRole'),
  // Whether the player of this game has the role on the server they are on. Only used by the client.
  mine: false
}
