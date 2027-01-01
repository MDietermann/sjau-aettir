// The Engineer class. The Class Skill key puts up a turret that shoots at
// monsters by itself.
const TURRET = {
  ticks: 300,
  range: 14,
  fireTicks: 20,
  fastTicks: 14,       // Better Bearings
  damage: 4,
  boltSpeed: 1.8,
  push: 0.7,           // Heavy Bolts
  repairTicks: 100,    // Field Repairs: what each turn of the wrench adds,
  repairs: 3,          // and how often it works on one turret
  waitTicks: 300,      // counted from the moment the last turret stops
  leash: 48,           // it stops when its owner is further away
  boltTag: 'modpack.turret_bolt'
}

const turretsOf = player => classState.turrets[String(player.uuid)]

// The block displays turn with their entity, so the shape has to be centred on it.
const turretShape = (size, y) => ({ translation: [-size / 2, y, -size / 2], left_rotation: [0.0, 0.0, 0.0, 1.0], scale: [size, size, size], right_rotation: [0.0, 0.0, 0.0, 1.0] })

function buildTurret(player, at) {
  const level = player.level
  const head = spawnThing(level, 'minecraft:block_display', at.x(), at.y(), at.z(), { block_state: { Name: 'minecraft:dispenser', Properties: { facing: 'south' } }, transformation: turretShape(0.6, 0.65), teleport_duration: 3 })
  head.setYaw(player.getYaw())
  const post = spawnThing(level, 'minecraft:block_display', at.x(), at.y(), at.z(), { block_state: { Name: 'minecraft:spruce_fence' }, transformation: turretShape(0.8, 0) })
  const body = spawnThing(level, 'minecraft:interaction', at.x(), at.y(), at.z(), { width: 0.8, height: 1.3, response: true })
  level.playSound(null, at.x(), at.y(), at.z(), ClassSounds.ANVIL_PLACE, ClassSource.PLAYERS, 0.4, 1.4)
  const now = serverTime(player)
  return { head: head, parts: [head, post, body], until: now + TURRET.ticks, next: now + 10, repairs: 0, x: at.x(), y: at.y(), z: at.z() }
}

classState.turret = player => {
  if (classOf(player) !== 'engineer') return false
  const id = String(player.uuid)
  const own = classState.turrets[id] || { list: [], placed: 0, level: player.level }
  if (own.placed >= (hasSkill(player, 'p1_3') ? 2 : 1)) return false
  // Two steps ahead, or right here if there is a wall in the way.
  const turn = player.getYaw() * Math.PI / 180
  const eye = player.getEyePosition()
  const ahead = eye.add(-Math.sin(turn) * 2, 0, Math.cos(turn) * 2)
  const free = clipBlocks(player.level, eye, ahead, player).getType() === VoxelHitType.MISS
  const floor = floorBelow(player, free ? ahead : eye, 6)
  if (floor === null) {
    player.displayClientMessage(Text.translate('Your turret needs solid ground.'), true)
    return false
  }
  own.list.push(buildTurret(player, floor))
  own.placed++
  classState.turrets[id] = own
  return true
}

function dropTurret(turret, level) {
  level.sendParticles(ClassParticles.CLOUD, turret.x, turret.y + 0.7, turret.z, 15, 0.3, 0.4, 0.3, 0.02)
  turret.parts.forEach(part => part.discard())
}

function endTurrets(player) {
  const own = turretsOf(player)
  if (!own) return
  delete classState.turrets[String(player.uuid)]
  own.list.forEach(turret => dropTurret(turret, own.level))
  startCooldown(player, 'engineer_turret', TURRET.waitTicks * readySooner(player, 1))
}

function aimTurret(player, turret, now) {
  const level = player.level
  const muzzle = new ClassVec(turret.x, turret.y + 0.95, turret.z)
  let target = null
  let best = TURRET.range * TURRET.range
  livingNear(level, turret.x, turret.y + 1, turret.z, TURRET.range).forEach(entity => {
    let far = entity.distanceToSqr(muzzle)
    if (far > best || !isThreat(player, entity)) return
    if (clipBlocks(level, muzzle, entity.getEyePosition(), player).getType() !== VoxelHitType.MISS) return
    best = far
    target = entity
  })
  if (target === null) return
  const way = target.getBoundingBox().getCenter().subtract(muzzle)
  turret.head.setYaw(Math.atan2(-way.x(), way.z()) * 180 / Math.PI)
  if (now < turret.next) return
  turret.next = now + (hasSkill(player, 'p1_0') ? TURRET.fastTicks : TURRET.fireTicks)
  const bolt = level.createEntity('minecraft:snowball')
  const front = muzzle.add(way.normalize().scale(0.5))
  bolt.setItem(Item.of('minecraft:iron_nugget'))
  bolt.setPos(front.x(), front.y(), front.z())
  bolt.setOwner(player)
  bolt.setNoGravity(true)
  bolt.addTag(TURRET.boltTag)
  bolt.shoot(way.x(), way.y(), way.z(), TURRET.boltSpeed, 0)
  bolt.spawn()
  level.playSound(null, turret.x, turret.y, turret.z, ClassSounds.DISPENSER_LAUNCH, ClassSource.PLAYERS, 0.8, 1.2)
  level.sendParticles(ClassParticles.SMOKE, front.x(), front.y(), front.z(), 3, 0.05, 0.05, 0.05, 0.01)
}

// Called for everything that a projectile hits, just before it does.
function hitWithBolt(event) {
  const bolt = event.getProjectile()
  if (!bolt.getTags().contains(TURRET.boltTag)) return
  const hit = event.getRayTraceResult()
  if (!(hit instanceof ClassEntityHit)) return
  const victim = hit.getEntity()
  const owner = bolt.getOwner()
  if (!(owner instanceof ClassServerPlayer) || !(victim instanceof ClassLiving) || !isTarget(owner, victim)) return event.setCanceled(true)
  bolt.removeTag(TURRET.boltTag)
  victim.invulnerableTime = 0
  victim.attack(bolt.level.damageSources().thrown(bolt, owner), TURRET.damage * classPower(owner, 1))
  const way = bolt.getDeltaMovement()
  if (hasSkill(owner, 'p1_2')) victim.knockback(TURRET.push, -way.x(), -way.z())
}

// "Field Repairs": a click on your own turret with a wrench keeps it running longer.
function wrenchTurret(player, part) {
  const own = turretsOf(player)
  if (!own || !hasSkill(player, 'p1_1') || String(player.getMainHandItem().id) !== 'create:wrench') return
  const turret = own.list.filter(one => one.parts.indexOf(part) >= 0)[0]
  if (!turret || turret.repairs >= TURRET.repairs || turret.wrenched === serverTime(player)) return
  turret.repairs++
  turret.wrenched = serverTime(player) // one click can count as two events
  turret.until += TURRET.repairTicks
  player.level.playSound(null, turret.x, turret.y, turret.z, ClassSounds.ANVIL_USE, ClassSource.PLAYERS, 0.4, 1.6)
  player.level.sendParticles(ClassParticles.HAPPY_VILLAGER, turret.x, turret.y + 1, turret.z, 8, 0.4, 0.4, 0.4, 0)
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide()) return
  const own = turretsOf(player)
  if (!own) return
  if (!player.isAlive() || classOf(player) !== 'engineer' || own.level !== player.level) return endTurrets(player)
  const now = serverTime(player)
  own.list = own.list.filter(turret => {
    if (now < turret.until && !turret.head.isRemoved() && player.distanceToSqr(turret.x, turret.y, turret.z) < TURRET.leash * TURRET.leash) return true
    dropTurret(turret, own.level)
    return false
  })
  if (own.list.length === 0) return endTurrets(player)
  if (now % 2 === 0) own.list.forEach(turret => aimTurret(player, turret, now))
})

PlayerEvents.loggedOut(event => endTurrets(event.player))
