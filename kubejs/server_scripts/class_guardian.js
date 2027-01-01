// The Guardian class. The Class Skill key taunts: monsters nearby go for the
// Guardian and nobody else until it is over.
const GUARD = {
  ticks: 120,
  range: 10,
  farRange: 14,        // Louder Call
  waitTicks: 300,      // counted from the end of the taunt
  hitSaves: 20,        // Hold the Line: every hit shortens the wait,
  mostSaved: 120,      // but only so far
  shelterRange: 8,
  shelter: 0.7         // Shelter
}

const inTaunt = player => classState.taunts[String(player.uuid)] !== undefined
const tauntRange = player => hasSkill(player, 'p0_0') ? GUARD.farRange : GUARD.range

function drawTaunted(player) {
  livingNear(player.level, player.x, player.y, player.z, tauntRange(player)).forEach(mob => {
    if (mob instanceof ClassMob && mob instanceof ClassEnemy && mob.getTarget() !== player) mob.setTarget(player)
  })
}

classState.taunt = player => {
  if (inTaunt(player) || classOf(player) !== 'guardian') return false
  const ticks = Math.round(GUARD.ticks * classPower(player, 0))
  classState.taunts[String(player.uuid)] = { player: player, until: serverTime(player) + ticks, saved: 0 }
  abilityEffect(player, 'minecraft:absorption', ticks, 0)
  if (hasSkill(player, 'p0_3')) abilityEffect(player, 'minecraft:resistance', ticks, 0)
  drawTaunted(player)
  player.level.playSound(null, player.x, player.y, player.z, ClassSounds.BELL_BLOCK, ClassSource.PLAYERS, 1.5, 0.6)
  player.level.sendParticles(ClassParticles.ANGRY_VILLAGER, player.x, player.y + 1.5, player.z, 12, 1.2, 0.6, 1.2, 0)
  return true
}

function endTaunt(player) {
  const taunt = classState.taunts[String(player.uuid)]
  if (!taunt) return
  delete classState.taunts[String(player.uuid)]
  player.removeEffect('minecraft:absorption')
  if (hasSkill(player, 'p0_3')) player.removeEffect('minecraft:resistance')
  startCooldown(player, 'guard_taunt', GUARD.waitTicks * readySooner(player, 0) - taunt.saved)
}

// True if the monster has to stay with a Guardian instead of this target.
function keepsTaunted(mob, target) {
  if (!(mob instanceof ClassEnemy)) return false
  const near = Object.keys(classState.taunts).map(id => classState.taunts[id].player)
    .filter(player => player.isAlive() && player.level === mob.level && mob.distanceToSqr(player) <= Math.pow(tauntRange(player) + 1, 2))
  return near.length > 0 && near.indexOf(target) < 0
}

// Called for everything that hurts anyone.
function hurtInTaunt(victim, event) {
  if (!(victim instanceof ClassServerPlayer) || event.source.is(ClassDamageTags.BYPASSES_INVULNERABILITY)) return
  const own = classState.taunts[String(victim.uuid)]
  if (own) {
    if (hasSkill(victim, 'p0_1') && event.source.actual !== null && event.source.actual !== victim) own.saved = Math.min(GUARD.mostSaved, own.saved + GUARD.hitSaves)
    return
  }
  const sheltered = Object.keys(classState.taunts).some(id => {
    let guard = classState.taunts[id].player
    return hasSkill(guard, 'p0_2') && guard.level === victim.level && guard.distanceToSqr(victim) <= GUARD.shelterRange * GUARD.shelterRange && isFriend(guard, victim)
  })
  if (sheltered) event.setAmount(event.getAmount() * GUARD.shelter)
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide() || !inTaunt(player)) return
  if (!player.isAlive() || serverTime(player) >= classState.taunts[String(player.uuid)].until || classOf(player) !== 'guardian') return endTaunt(player)
  if (player.tickCount % 10 === 0) drawTaunted(player)
})

PlayerEvents.loggedOut(event => endTaunt(event.player))
