// The Feastmaster class. The Class Skill key throws a dish that scalds monsters
// and strengthens the thrower and their friends where it lands.
const FEAST = {
  damage: 6,
  range: 3,
  bigRange: 5,         // Bigger Pot
  burnSeconds: 4,      // doubled by Extra Spicy
  buffTicks: 100,      // doubled by Hearty Portion
  waitTicks: 200,
  secondTicks: 60,     // Second Course: how long the second dish stays ready
  tag: 'modpack.dish'
}
const FEAST_DISHES = ['minecraft:mushroom_stew', 'farmersdelight:beef_stew', 'farmersdelight:vegetable_soup', 'farmersdelight:tomato_sauce']

const FeastLiving = Java.loadClass('net.minecraft.world.entity.LivingEntity')
const FeastBox = Java.loadClass('net.minecraft.world.phys.AABB')
const FeastParticles = Java.loadClass('net.minecraft.core.particles.ParticleTypes')
const FeastItemParticle = Java.loadClass('net.minecraft.core.particles.ItemParticleOption')
const FeastSounds = Java.loadClass('net.minecraft.sounds.SoundEvents')
const FeastSource = Java.loadClass('net.minecraft.sounds.SoundSource')

function throwDish(player) {
  const look = player.getLookAngle()
  const dish = player.level.createEntity('minecraft:snowball')
  dish.setItem(Item.of(FEAST_DISHES[Math.floor(Math.random() * FEAST_DISHES.length)]))
  dish.setPos(player.x, player.getEyeY() - 0.1, player.z)
  dish.setOwner(player)
  dish.addTag(FEAST.tag)
  dish.shoot(look.x(), look.y() + 0.05, look.z(), 1.3, 0)
  dish.spawn()
  player.level.playSound(null, player.x, player.y, player.z, FeastSounds.SPLASH_POTION_THROW, FeastSource.PLAYERS, 0.6, 0.8)
}

const waitForDish = player => waitAfterKey(player, 'feast_throw', FEAST.waitTicks * readySooner(player, 11))

classState.dish = player => {
  if (classOf(player) !== 'feastmaster') return false
  const id = String(player.uuid)
  throwDish(player)
  if (classState.seconds[id] === undefined && hasSkill(player, 'p11_3')) {
    classState.seconds[id] = serverTime(player) + FEAST.secondTicks
    return true
  }
  delete classState.seconds[id]
  waitForDish(player)
  return true
}

function splashDish(event) {
  const dish = event.getProjectile()
  if (!dish.getTags().contains(FEAST.tag)) return
  const owner = dish.getOwner()
  if (!(owner instanceof ClassServerPlayer)) return
  const at = event.getRayTraceResult().getLocation()
  const range = hasSkill(owner, 'p11_0') ? FEAST.bigRange : FEAST.range
  const damage = FEAST.damage * (1 + 0.1 * countSkills(owner, ['q11_00', 'q11_10']))
  const burn = FEAST.burnSeconds * (hasSkill(owner, 'p11_1') ? 2 : 1)
  const buff = FEAST.buffTicks * (hasSkill(owner, 'p11_2') ? 2 : 1)
  const level = dish.level
  dish.removeTag(FEAST.tag) // one splash per dish

  level.sendParticles(new FeastItemParticle(FeastParticles.ITEM, dish.getItem()), at.x(), at.y() + 0.2, at.z(), 25, 0.3, 0.2, 0.3, 0.12)
  level.sendParticles(FeastParticles.FLAME, at.x(), at.y() + 0.3, at.z(), 8 * range, range / 3, 0.2, range / 3, 0.02)
  level.playSound(null, at.x(), at.y(), at.z(), FeastSounds.GENERIC_EXTINGUISH_FIRE, FeastSource.PLAYERS, 0.5, 1.2)
  const box = new FeastBox(at.x() - range, at.y() - range, at.z() - range, at.x() + range, at.y() + range, at.z() + range)
  level.getEntitiesOfClass(FeastLiving, box).forEach(entity => {
    if (!entity.isAlive() || entity.isSpectator() || entity.getBoundingBox().distanceToSqr(at) > range * range) return
    if (isTarget(owner, entity)) {
      entity.attack(level.damageSources().thrown(dish, owner), damage)
      entity.igniteForSeconds(burn)
    } else if (entity === owner || (entity instanceof ClassServerPlayer && isFriend(owner, entity))) {
      entity.potionEffects.add('minecraft:regeneration', buff, 1, true, true)
      entity.potionEffects.add('minecraft:strength', buff, 0, true, true)
    }
  })
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide()) return
  const second = classState.seconds[String(player.uuid)]
  if (second === undefined || serverTime(player) < second) return
  // The second dish was never thrown.
  delete classState.seconds[String(player.uuid)]
  waitForDish(player)
})

PlayerEvents.loggedOut(event => { delete classState.seconds[String(event.player.uuid)] })
