// The Rogue class. The Class Skill key hides you, and monsters can't aim at you
// until you hit something or the time is up.
const ROGUE = {
  hideTicks: 120,
  longerTicks: 60,     // Longer Shadows
  stepTicks: 10,       // each Held Breath and Dark Cloak
  waitTicks: 240,      // counted from the moment you reappear
  backstab: 1.6,
  againTicks: 80       // Vanishing Act
}

const RogueMob = Java.loadClass('net.minecraft.world.entity.Mob')
const RogueMemory = Java.loadClass('net.minecraft.world.entity.ai.memory.MemoryModuleType')
const RogueParticles = Java.loadClass('net.minecraft.core.particles.ParticleTypes')

const isHidden = entity => classState.hidden[String(entity.uuid)] !== undefined

function hideRogue(player, ticks, wait) {
  classState.hidden[String(player.uuid)] = { until: serverTime(player) + ticks, wait: wait }
  abilityEffect(player, 'minecraft:invisibility', ticks, 0)
  if (hasSkill(player, 'p10_2')) abilityEffect(player, 'minecraft:speed', ticks, 1)
  player.level.sendParticles(RogueParticles.LARGE_SMOKE, player.x, player.y + 1, player.z, 25, 0.3, 0.6, 0.3, 0.02)
  player.level.getEntitiesOfClass(RogueMob, player.getBoundingBox().inflate(48)).forEach(mob => {
    if (mob.getTarget() !== player) return
    mob.setTarget(null)
    mob.getBrain().eraseMemory(RogueMemory.ATTACK_TARGET)
    mob.getNavigation().stop()
  })
}

function showRogue(player) {
  const hidden = classState.hidden[String(player.uuid)]
  if (!hidden) return
  delete classState.hidden[String(player.uuid)]
  player.removeEffect('minecraft:invisibility')
  if (hasSkill(player, 'p10_2')) player.removeEffect('minecraft:speed')
  if (hidden.wait) startCooldown(player, 'rogue_hide', ROGUE.waitTicks * (1 - 0.05 * countSkills(player, ['q10_01', 'q10_11'])))
}

classState.hide = player => {
  if (isHidden(player) || classOf(player) !== 'rogue') return false
  const extra = (hasSkill(player, 'p10_0') ? ROGUE.longerTicks : 0) + ROGUE.stepTicks * countSkills(player, ['q10_00', 'q10_10'])
  hideRogue(player, ROGUE.hideTicks + extra, true)
  return true
}

// Called for every hit a player lands.
const hidingHits = {}
function hitFromHiding(player, event) {
  if (!isHidden(player)) return
  if (event.entity.invulnerableTime <= 10 && hasSkill(player, 'p10_1')) event.setAmount(event.getAmount() * ROGUE.backstab)
  hidingHits[String(player.uuid)] = { victim: String(event.entity.uuid), time: serverTime(player) }
  showRogue(player)
}

function killFromHiding(player, victim) {
  const hit = hidingHits[String(player.uuid)]
  if (!hit || hit.victim !== String(victim.uuid) || hit.time !== serverTime(player)) return
  if (hasSkill(player, 'p10_3')) hideRogue(player, ROGUE.againTicks, false)
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide()) return
  const hidden = classState.hidden[String(player.uuid)]
  if (hidden && (!player.isAlive() || classOf(player) !== 'rogue' || serverTime(player) >= hidden.until)) showRogue(player)
})

PlayerEvents.loggedOut(event => {
  showRogue(event.player)
  delete hidingHits[String(event.player.uuid)]
})
