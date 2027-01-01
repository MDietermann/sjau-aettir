// The Runecaster class. The Class Skill key draws a rune on the ground where
// you look. It bursts when a monster steps on it.
const RUNES = {
  ticks: 400,
  longTicks: 600,      // Lasting Ink
  armTicks: 10,        // before it can burst
  reach: 16,
  most: 2,
  more: 3,             // Third Rune
  trigger: 1.6,
  range: 3,
  damage: 8,
  bindTicks: 40,       // Binding Rune
  kindTicks: 160,      // Kind Rune
  waitTicks: 160,
  leash: 64
}
const RUNE_SIGNS = ['\u16a0', '\u16a2', '\u16a6', '\u16b1', '\u16ba', '\u16cf', '\u16c9', '\u16dc']

const runesOf = player => classState.runes[String(player.uuid)] || []

// A letter that lies flat on the ground.
const makeRune = (player, at) => spawnThing(player.level, 'minecraft:text_display', at.x(), at.y() + 0.03, at.z(), {
  text: '{"text":"' + RUNE_SIGNS[Math.floor(Math.random() * RUNE_SIGNS.length)] + '","color":"#b98cff"}',
  background: 0, brightness: { sky: 15, block: 15 },
  transformation: { translation: [-0.1, 0.0, 1.0], left_rotation: [-0.70710678, 0.0, 0.0, 0.70710678], scale: [8.0, 8.0, 8.0], right_rotation: [0.0, 0.0, 0.0, 1.0] }
})

function wipeRune(rune) {
  rune.level.sendParticles(ClassParticles.ENCHANT, rune.x, rune.y + 0.5, rune.z, 15, 0.6, 0.3, 0.6, 0.1)
  rune.sign.discard()
}

classState.rune = player => {
  if (classOf(player) !== 'runecaster') return false
  const eye = player.getEyePosition()
  const end = eye.add(player.getLookAngle().scale(RUNES.reach))
  const wall = clipBlocks(player.level, eye, end, player)
  // A little back from the wall, then down to the floor.
  const spot = wall.getType() === VoxelHitType.MISS ? end : wall.getLocation().subtract(player.getLookAngle().scale(0.1))
  const floor = floorBelow(player, spot.add(0, 0.2, 0), 8)
  if (floor === null) {
    player.displayClientMessage(Text.translate('There is no ground there to draw on.'), true)
    return false
  }
  const runes = runesOf(player)
  runes.push({ sign: makeRune(player, floor), level: player.level, x: floor.x(), y: floor.y(), z: floor.z(), armed: serverTime(player) + RUNES.armTicks, until: serverTime(player) + (hasSkill(player, 'p7_0') ? RUNES.longTicks : RUNES.ticks) })
  while (runes.length > (hasSkill(player, 'p7_3') ? RUNES.more : RUNES.most)) wipeRune(runes.shift())
  classState.runes[String(player.uuid)] = runes
  player.level.playSound(null, floor.x(), floor.y(), floor.z(), ClassSounds.ENCHANTMENT_TABLE_USE, ClassSource.PLAYERS, 1, 1.2)
  waitAfterKey(player, 'rune_draw', RUNES.waitTicks * readySooner(player, 7))
  return true
}

function burstRune(player, rune) {
  const level = rune.level
  livingNear(level, rune.x, rune.y, rune.z, RUNES.range).forEach(entity => {
    if (!isTarget(player, entity)) return
    entity.invulnerableTime = 0
    entity.attack(level.damageSources().indirectMagic(player, player), RUNES.damage * classPower(player, 7))
    if (hasSkill(player, 'p7_1')) entity.potionEffects.add('minecraft:slowness', RUNES.bindTicks, 9, false, true)
  })
  level.sendParticles(ClassParticles.WITCH, rune.x, rune.y + 0.4, rune.z, 50, 1.2, 0.5, 1.2, 0.1)
  level.sendParticles(ClassParticles.END_ROD, rune.x, rune.y + 0.2, rune.z, 25, 0.3, 0.2, 0.3, 0.15)
  level.playSound(null, rune.x, rune.y, rune.z, ClassSounds.EVOKER_CAST_SPELL, ClassSource.PLAYERS, 1, 1.3)
  wipeRune(rune)
}

function watchRune(player, rune, now) {
  if (now >= rune.until || rune.sign.isRemoved() || rune.level !== player.level || player.distanceToSqr(rune.x, rune.y, rune.z) > RUNES.leash * RUNES.leash) {
    wipeRune(rune)
    return false
  }
  if (now < rune.armed) return true
  const near = livingNear(rune.level, rune.x, rune.y, rune.z, RUNES.trigger)
  if (near.some(entity => isThreat(player, entity) || (entity instanceof ClassServerPlayer && isTarget(player, entity)))) {
    burstRune(player, rune)
    return false
  }
  if (hasSkill(player, 'p7_2')) near.forEach(entity => {
    if (entity instanceof ClassServerPlayer && (entity === player || isFriend(player, entity)) && now % 20 < 2) entity.potionEffects.add('minecraft:strength', RUNES.kindTicks, 0, true, true)
  })
  return true
}

function endRunes(player) {
  runesOf(player).forEach(wipeRune)
  delete classState.runes[String(player.uuid)]
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide()) return
  const runes = runesOf(player)
  if (runes.length === 0) return
  if (!player.isAlive() || classOf(player) !== 'runecaster') return endRunes(player)
  const now = serverTime(player)
  if (now % 2 === 0) classState.runes[String(player.uuid)] = runes.filter(rune => watchRune(player, rune, now))
})

PlayerEvents.loggedOut(event => endRunes(event.player))
