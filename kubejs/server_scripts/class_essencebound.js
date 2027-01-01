// The Essencebound class. Kills charge five tiers of essence, and the Class
// Skill key lets it all out in one blast.
const ESSENCE = {
  kills: 3,            // per tier
  richKills: 2,        // Rich Soil
  bossHealth: 100,     // monsters with this much health count
  bossKills: 5,        // as this many
  fadeTicks: 600,      // one kill is lost after this long without another
  keptTicks: 1200,     // Kept Harvest
  damage: 4,
  tierDamage: 3,
  range: 3,
  tierRange: 0.5,
  ripeRange: 2,        // Ripe Burst
  bloomHeal: 8,        // Supreme Bloom
  waitTicks: 60
}
const ESSENCE_TIERS = ['Inferium', 'Prudentium', 'Tertium', 'Imperium', 'Supremium']
const ESSENCE_COLOURS = [0x5c8a2f, 0x2f8a5c, 0xc07a2a, 0x2a86c0, 0xc02a2a]
const EssenceDust = Java.loadClass('net.minecraft.core.particles.DustParticleOptions')
const EssenceColour = Java.loadClass('org.joml.Vector3f')
const essenceDust = tier => {
  const c = ESSENCE_COLOURS[tier - 1]
  return new EssenceDust(new EssenceColour((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255), 1.3)
}

const killsPerTier = player => hasSkill(player, 'p13_0') ? ESSENCE.richKills : ESSENCE.kills
const essenceTier = player => {
  const charge = classState.essence[String(player.uuid)]
  return charge ? Math.min(5, Math.floor(charge.kills / killsPerTier(player) + 0.001)) : 0
}

function showEssence(player) {
  const tier = essenceTier(player)
  player.displayClientMessage(Text.translate(tier > 0 ? ESSENCE_TIERS[tier - 1] : 'No essence yet').append(' ' + '\u25c6'.repeat(tier) + '\u25c7'.repeat(5 - tier)), true)
}

// Called for everything a player kills.
function gatherEssence(player, victim) {
  if (classOf(player) !== 'essencebound' || !(victim instanceof ClassEnemy)) return
  const id = String(player.uuid)
  const charge = classState.essence[id] || { kills: 0, fade: 0 }
  const worth = (victim.maxHealth >= ESSENCE.bossHealth ? ESSENCE.bossKills : 1) * (1 + 0.05 * countSkills(player, ['q13_01', 'q13_11']))
  charge.kills = Math.min(5 * killsPerTier(player), charge.kills + worth)
  charge.fade = serverTime(player) + (hasSkill(player, 'p13_1') ? ESSENCE.keptTicks : ESSENCE.fadeTicks)
  classState.essence[id] = charge
  showEssence(player)
}

classState.burst = player => {
  if (classOf(player) !== 'essencebound') return false
  const tier = essenceTier(player)
  if (tier === 0) {
    showEssence(player)
    return false
  }
  delete classState.essence[String(player.uuid)]
  const level = player.level
  const range = ESSENCE.range + ESSENCE.tierRange * tier + (hasSkill(player, 'p13_2') ? ESSENCE.ripeRange : 0)
  const damage = (ESSENCE.damage + ESSENCE.tierDamage * tier) * classPower(player, 13)
  livingNear(level, player.x, player.y + 1, player.z, range).forEach(entity => {
    if (!isTarget(player, entity)) return
    entity.invulnerableTime = 0
    entity.attack(level.damageSources().indirectMagic(player, player), damage)
    entity.knockback(0.6, player.x - entity.x, player.z - entity.z)
  })
  if (tier === 5 && hasSkill(player, 'p13_3')) friendsNear(player, range).forEach(friend => friend.heal(ESSENCE.bloomHeal))
  const dust = essenceDust(tier)
  for (let ring = 1; ring <= range; ring++) {
    for (let i = 0; i < ring * 10; i++) {
      let turn = i / (ring * 10) * Math.PI * 2
      level.sendParticles(dust, player.x + Math.cos(turn) * ring, player.y + 0.3, player.z + Math.sin(turn) * ring, 1, 0.1, 0.2, 0.1, 0)
    }
  }
  level.playSound(null, player.x, player.y, player.z, ClassSounds.PLAYER_ATTACK_STRONG, ClassSource.PLAYERS, 1, 0.5)
  level.playSound(null, player.x, player.y, player.z, ClassSounds.CHORUS_FLOWER_GROW, ClassSource.PLAYERS, 1, 0.7)
  waitAfterKey(player, 'essence_burst', ESSENCE.waitTicks)
  return true
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide()) return
  const id = String(player.uuid)
  const charge = classState.essence[id]
  if (!charge) return
  if (!player.isAlive() || classOf(player) !== 'essencebound') {
    delete classState.essence[id]
    return
  }
  if (serverTime(player) >= charge.fade) {
    charge.kills -= 1
    charge.fade = serverTime(player) + (hasSkill(player, 'p13_1') ? ESSENCE.keptTicks : ESSENCE.fadeTicks)
    if (charge.kills <= 0) delete classState.essence[id]
    showEssence(player)
  }
  const tier = essenceTier(player)
  if (tier > 0 && player.tickCount % 8 === 0) player.level.sendParticles(essenceDust(tier), player.x, player.y + 0.9, player.z, tier, 0.4, 0.5, 0.4, 0)
})

PlayerEvents.loggedOut(event => { delete classState.essence[String(event.player.uuid)] })
