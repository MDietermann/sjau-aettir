// The Duelist class. The Class Skill key dashes forward and cuts everything on
// the way.
const DASH = {
  speed: 1.5,
  longSpeed: 2.0,      // Long Lunge
  ticks: 8,            // how long the dash can hit something
  damage: 5,
  waitTicks: 120,
  followTicks: 60,     // Follow Through
  follow: 1.5,
  againTicks: 60       // Blade Dance: how long the second dash stays ready
}

const waitForDash = player => waitAfterKey(player, 'duelist_dash', DASH.waitTicks * readySooner(player, 6))
const dashOf = player => {
  const id = String(player.uuid)
  if (!classState.dashes[id]) classState.dashes[id] = { until: 0, follow: 0, second: 0, hit: {}, cutting: false }
  return classState.dashes[id]
}

classState.dash = player => {
  if (classOf(player) !== 'duelist') return false
  const dash = dashOf(player)
  const now = serverTime(player)
  const turn = player.getYaw() * Math.PI / 180
  const speed = hasSkill(player, 'p6_0') ? DASH.longSpeed : DASH.speed
  player.setDeltaMovement(new ClassVec(-Math.sin(turn) * speed, 0.22, Math.cos(turn) * speed))
  player.hurtMarked = true // sends the movement to the player's own game
  dash.until = now + DASH.ticks
  dash.hit = {}
  if (hasSkill(player, 'p6_1')) dash.follow = now + DASH.ticks + DASH.followTicks
  player.level.playSound(null, player.x, player.y, player.z, ClassSounds.PLAYER_ATTACK_SWEEP, ClassSource.PLAYERS, 1, 1.3)
  if (dash.second === 0 && hasSkill(player, 'p6_3')) {
    dash.second = now + DASH.againTicks
    return true
  }
  dash.second = 0
  waitForDash(player)
  return true
}

function cutOnTheWay(player, dash) {
  player.level.sendParticles(ClassParticles.CLOUD, player.x, player.y + 0.4, player.z, 3, 0.2, 0.2, 0.2, 0.01)
  player.level.getEntitiesOfClass(ClassLiving, player.getBoundingBox().inflate(1.1, 0.5, 1.1)).forEach(entity => {
    if (dash.hit[String(entity.uuid)] || !isTarget(player, entity)) return
    dash.hit[String(entity.uuid)] = true
    entity.invulnerableTime = 0
    dash.cutting = true
    try {
      entity.attack(player.level.damageSources().playerAttack(player), DASH.damage * classPower(player, 6))
    } finally {
      dash.cutting = false
    }
    player.level.sendParticles(ClassParticles.SWEEP_ATTACK, entity.x, entity.y + 1, entity.z, 1, 0, 0, 0, 0)
  })
}

// Called for every hit a player lands. The dash itself doesn't use it up.
function hitAfterDash(player, event) {
  const dash = classState.dashes[String(player.uuid)]
  if (!dash || dash.cutting || event.source.immediate !== player || serverTime(player) >= dash.follow) return
  if (event.entity.invulnerableTime > 10) return
  dash.follow = 0
  event.setAmount(event.getAmount() * DASH.follow)
}

function killAfterDash(player) {
  if (!hasSkill(player, 'p6_2') || classOf(player) !== 'duelist') return
  // A tick later, after the wait that a dash itself starts.
  player.server.scheduleInTicks(2, () => readyNow(player, 'duelist_dash'))
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide()) return
  const dash = classState.dashes[String(player.uuid)]
  if (!dash) return
  if (!player.isAlive() || classOf(player) !== 'duelist') {
    delete classState.dashes[String(player.uuid)]
    return
  }
  const now = serverTime(player)
  if (now < dash.until) cutOnTheWay(player, dash)
  if (dash.second > 0 && now >= dash.second) { // the second dash was never used
    dash.second = 0
    waitForDash(player)
  }
})

PlayerEvents.loggedOut(event => { delete classState.dashes[String(event.player.uuid)] })
