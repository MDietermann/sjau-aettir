// The Shapeshifter class. The Class Skill key changes the player into a wolf,
// into a bear while sneaking, or into a hawk while in the air. How the forms
// look and that hawks can glide is in the origin pack (powers/form_*.json),
// which reads the score that is set here.
const SHAPE = {
  ticks: 400,          // for all forms together
  waitTicks: 300,      // counted from the change back
  change: 4,           // Wild Heart: health, once per form
  leap: 0.95,
  highLeap: 1.35,      // Hawk
  dive: 1.3            // melee damage of a hawk in the air
}
const SHAPE_SCORE = 'modpack.form'
const SHAPE_STATS = ClassId.parse('modpack:animal_form')
// [attribute, amount, amount with its upgrade, operation]
const SHAPES = {
  wolf: { score: 1, skill: 'p5_0', sound: ClassSounds.WOLF_GROWL, stats: [[ClassAttributes.MOVEMENT_SPEED, 0.3, 0.45, 'base'], [ClassAttributes.ATTACK_DAMAGE, 0.15, 0.15, 'base']] },
  bear: { score: 2, skill: 'p5_1', sound: ClassSounds.POLAR_BEAR_WARNING, stats: [[ClassAttributes.MAX_HEALTH, 8, 14, 'add'], [ClassAttributes.ARMOR, 4, 4, 'add'], [ClassAttributes.KNOCKBACK_RESISTANCE, 0.5, 0.5, 'add'], [ClassAttributes.ATTACK_DAMAGE, 0.25, 0.25, 'base'], [ClassAttributes.MOVEMENT_SPEED, -0.1, -0.1, 'base']] },
  hawk: { score: 3, skill: 'p5_2', sound: ClassSounds.PARROT_FLY, stats: [] },
  // The ultimate, see class_ultimate.js.
  fenrir: { score: 4, skill: 'u5_1', sound: ClassSounds.WOLF_HOWL, stats: [[ClassAttributes.MAX_HEALTH, 20, 30, 'add'], [ClassAttributes.ATTACK_DAMAGE, 8, 12, 'add'], [ClassAttributes.MOVEMENT_SPEED, 0.3, 0.3, 'base'], [ClassAttributes.KNOCKBACK_RESISTANCE, 0.5, 0.5, 'add'], [ClassAttributes.ENTITY_INTERACTION_RANGE, 1, 1, 'add']] }
}

const formOf = player => {
  const shape = classState.forms[String(player.uuid)]
  return shape ? shape.form : null
}

const showForm = (player, score) => player.server.runCommandSilent('scoreboard players set ' + player.username + ' ' + SHAPE_SCORE + ' ' + score)

function takeForm(player, shape, form) {
  Object.keys(SHAPES).forEach(name => SHAPES[name].stats.forEach(stat => player.getAttribute(stat[0])['removeModifier(net.minecraft.resources.ResourceLocation)'](SHAPE_STATS)))
  shape.form = form
  if (form !== null) {
    let upgraded = hasSkill(player, SHAPES[form].skill)
    SHAPES[form].stats.forEach(stat => {
      player.getAttribute(stat[0]).addTransientModifier(new ClassModifier(SHAPE_STATS, stat[upgraded ? 2 : 1], stat[3] === 'add' ? ClassOperation.ADD_VALUE : ClassOperation.ADD_MULTIPLIED_BASE))
    })
    if (!shape.seen[form]) {
      // Extra health starts full, but only once, or changing back and forth would heal.
      let extra = SHAPES[form].stats.filter(stat => stat[0] === ClassAttributes.MAX_HEALTH)[0]
      if (extra) player.setHealth(Math.min(player.maxHealth, player.health + extra[upgraded ? 2 : 1]))
      if (hasSkill(player, 'p5_3')) player.heal(SHAPE.change)
      shape.seen[form] = true
    }
  }
  if (player.health > player.maxHealth) player.setHealth(player.maxHealth)
  showForm(player, form === null ? 0 : SHAPES[form].score)
  player.level.sendParticles(ClassParticles.POOF, player.x, player.y + 0.8, player.z, 25, 0.4, 0.6, 0.4, 0.03)
}

function leap(player) {
  const turn = player.getYaw() * Math.PI / 180
  player.setDeltaMovement(new ClassVec(-Math.sin(turn) * 0.6, hasSkill(player, 'p5_2') ? SHAPE.highLeap : SHAPE.leap, Math.cos(turn) * 0.6))
  player.hurtMarked = true
  // Spreads the wings at the top of the leap. Jumping does the same later on.
  player.server.scheduleInTicks(14, () => { if (formOf(player) === 'hawk' && !player.onGround() && !player.isInWater()) player.startFallFlying() })
}

classState.shift = player => {
  if (classOf(player) !== 'shapeshifter') return false
  const id = String(player.uuid)
  const form = !player.onGround() && !player.isInWater() && player.getVehicle() === null ? 'hawk' : player.isShiftKeyDown() ? 'bear' : 'wolf'
  const shape = classState.forms[id]
  if (shape && (shape.form === form || shape.form === 'fenrir')) {
    endForm(player)
    return true
  }
  const now = shape || { form: null, until: serverTime(player) + Math.round(SHAPE.ticks * classPower(player, 5)), seen: {} }
  classState.forms[id] = now
  takeForm(player, now, form)
  if (form === 'hawk') {
    classState.landing[id] = serverTime(player)
    leap(player)
  }
  player.level.playSound(null, player.x, player.y, player.z, SHAPES[form].sound, ClassSource.PLAYERS, 1, 1)
  return true
}

function endForm(player) {
  const shape = classState.forms[String(player.uuid)]
  if (!shape) return
  if (player.isFallFlying()) player.stopFallFlying()
  takeForm(player, shape, null)
  delete classState.forms[String(player.uuid)]
  waitAfterKey(player, 'shape_change', SHAPE.waitTicks * readySooner(player, 5))
}

// Called for everything that hurts anyone. A hawk lands softly, also when the form ends in the air.
function stopFall(victim, event) {
  if (!classState.landing[String(victim.uuid)]) return false
  if (!event.source.is(ClassDamageTags.IS_FALL) && String(event.source.getType()) !== 'flyIntoWall') return false
  event.setCanceled(true)
  return true
}

// Called for every hit a player lands.
function hitInForm(player, event) {
  if (formOf(player) === 'hawk' && !player.onGround() && event.source.immediate === player) event.setAmount(event.getAmount() * SHAPE.dive)
  if (formOf(player) === 'fenrir' && event.source.immediate === player) player.heal(FENRIR.heal)
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide()) return
  const id = String(player.uuid)
  const shape = classState.forms[id]
  if (shape && (!player.isAlive() || classOf(player) !== 'shapeshifter' || serverTime(player) >= shape.until)) endForm(player)
  // The game can count the fall a tick after the player touches the ground, so wait until it has.
  if (classState.landing[id] && serverTime(player) >= classState.landing[id] && formOf(player) !== 'hawk' && ((player.onGround() && player.fallDistance === 0) || player.isInWater() || !player.isAlive())) delete classState.landing[id]
})

// The score stays when the server stops, the form doesn't.
PlayerEvents.loggedIn(event => {
  event.server.runCommandSilent('scoreboard objectives add ' + SHAPE_SCORE + ' dummy') // does nothing if it is there
  showForm(event.player, 0)
})
PlayerEvents.loggedOut(event => {
  endForm(event.player)
  delete classState.landing[String(event.player.uuid)]
})
