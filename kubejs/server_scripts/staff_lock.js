// Tells startup_scripts/staff_lock.js whether a player's class may use the draugr spell staffs.
global.staffLock.mayUse = player => global.staffLock.classes.includes(classOf(player))
