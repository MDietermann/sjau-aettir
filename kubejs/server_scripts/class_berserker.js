// The Berserker class. The Class Skill key starts a rage: more melee damage and
// speed, but every hit on you hurts more.
const RAGE = {
  ticks: 160,
  longerTicks: 80,     // Long Rage
  waitTicks: 400,      // counted from the end of the rage
  damage: 1.3,
  taken: 1.25,
  toughTaken: 1.1,     // Tough Hide
  heal: 1              // Red Mist
}
const RAGE_STEADY = ClassId.parse('modpack:unstoppable')

const RageParticles = Java.loadClass('net.minecraft.core.particles.ParticleTypes')
const RageSounds = Java.loadClass('net.minecraft.sounds.SoundEvents')
const RageSource = Java.loadClass('net.minecraft.sounds.SoundSource')

const inRage = entity => classState.rage[String(entity.uuid)] !== undefined

classState.roar = player => {
  if (inRage(player) || classOf(player) !== 'berserker') return false
  const ticks = Math.round((RAGE.ticks + (hasSkill(player, 'p12_0') ? RAGE.longerTicks : 0)) * (1 + 0.1 * countSkills(player, ['q12_00', 'q12_10'])))
  classState.rage[String(player.uuid)] = serverTime(player) + ticks
  abilityEffect(player, 'minecraft:speed', ticks, 0)
  if (hasSkill(player, 'p12_3')) {
    const steady = player.getAttribute(ClassAttributes.KNOCKBACK_RESISTANCE)
    if (!steady.hasModifier(RAGE_STEADY)) steady.addTransientModifier(new ClassModifier(RAGE_STEADY, 1, ClassOperation.ADD_VALUE))
  }
  player.level.playSound(null, player.x, player.y, player.z, RageSounds.RAVAGER_ROAR, RageSource.PLAYERS, 0.7, 1.2)
  return true
}

function endRage(player) {
  if (!inRage(player)) return
  delete classState.rage[String(player.uuid)]
  player.removeEffect('minecraft:speed')
  player.getAttribute(ClassAttributes.KNOCKBACK_RESISTANCE)['removeModifier(net.minecraft.resources.ResourceLocation)'](RAGE_STEADY)
  startCooldown(player, 'berserk_rage', RAGE.waitTicks * (1 - 0.05 * countSkills(player, ['q12_01', 'q12_11'])))
}

// Called for every hit a player lands. Only their own blows count, not arrows or spells.
function hitInRage(player, event) {
  if (!inRage(player) || event.source.immediate !== player) return
  if (hasSkill(player, 'p12_1') && event.entity.invulnerableTime <= 10) player.heal(RAGE.heal)
  event.setAmount(event.getAmount() * RAGE.damage)
}

// Called for everything that hurts anyone.
function hurtInRage(victim, event) {
  if (!inRage(victim) || event.source.is(ClassDamageTags.BYPASSES_INVULNERABILITY)) return
  event.setAmount(event.getAmount() * (hasSkill(victim, 'p12_2') ? RAGE.toughTaken : RAGE.taken))
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide() || !inRage(player)) return
  if (!player.isAlive() || serverTime(player) >= classState.rage[String(player.uuid)] || classOf(player) !== 'berserker') return endRage(player)
  if (player.tickCount % 5 === 0) player.level.sendParticles(RageParticles.ANGRY_VILLAGER, player.x, player.y + 1.6, player.z, 1, 0.35, 0.3, 0.35, 0)
})

PlayerEvents.loggedOut(event => endRage(event.player))
