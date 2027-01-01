// Remembers whether this player has the admin role, for the client half of staff_lock.js.
NetworkEvents.dataReceived('modpack_admin_role', event => { global.adminRole.mine = event.data.getBoolean('on') })
