// The Cleric class. The Class Skill key heals the Cleric and their friends
// nearby, and burns the undead.
const BLESSING = {
  heal: 6,
  undead: 6,           // damage to undead monsters
  range: 6,
  wideRange: 9,        // Wide Blessing
  waitTicks: 300,
  steadyWait: 225,     // Steady Faith
  heartTicks: 200      // Second Chance
}

function cleanse(player) {
  listOf(player.getActiveEffects()).forEach(effect => {
    if (!effect.getEffect().value().isBeneficial()) player.removeEffect(effect.getEffect())
  })
}

classState.bless = player => {
  if (classOf(player) !== 'cleric') return false
  const range = hasSkill(player, 'p4_0') ? BLESSING.wideRange : BLESSING.range
  const power = classPower(player, 4)
  const level = player.level
  friendsNear(player, range).forEach(friend => {
    if (hasSkill(player, 'p4_1')) cleanse(friend)
    friend.heal(BLESSING.heal * power)
    if (hasSkill(player, 'p4_3')) friend.potionEffects.add('minecraft:absorption', BLESSING.heartTicks, 0, true, true)
    level.sendParticles(ClassParticles.HEART, friend.x, friend.y + 1.8, friend.z, 6, 0.4, 0.3, 0.4, 0)
  })
  livingNear(level, player.x, player.y, player.z, range).forEach(entity => {
    if (!entity.isInvertedHealAndHarm() || !isTarget(player, entity)) return
    entity.attack(level.damageSources().indirectMagic(player, player), BLESSING.undead * power)
    level.sendParticles(ClassParticles.END_ROD, entity.x, entity.y + 1, entity.z, 10, 0.3, 0.6, 0.3, 0.04)
  })
  for (let i = 0; i < 40; i++) {
    let turn = i / 40 * Math.PI * 2
    level.sendParticles(ClassParticles.END_ROD, player.x + Math.cos(turn) * range, player.y + 0.2, player.z + Math.sin(turn) * range, 1, 0, 0.1, 0, 0.01)
  }
  level.playSound(null, player.x, player.y, player.z, ClassSounds.BEACON_POWER_SELECT, ClassSource.PLAYERS, 0.8, 1.4)
  waitAfterKey(player, 'cleric_heal', (hasSkill(player, 'p4_2') ? BLESSING.steadyWait : BLESSING.waitTicks) * readySooner(player, 4))
  return true
}
