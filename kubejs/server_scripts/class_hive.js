// The Hive Commander class. The Class Skill key sends out the bees in the first row of
// the bee bag: they attack the monster you look at, or stay and guard you if you look at
// none. Every bee is a caught one. What it stings like and how long it stays out comes
// from its kind and its genes: config/modpack_bees.json, read by the mod modpackfixes.
const HIVE = {
  aim: 24,
  hunt: 10,            // how far they look for the next monster
  guardRange: 5,
  stingTicks: 40,      // each bee
  poisonTicks: 80,     // Angry Hive
  heal: 1,             // Royal Jelly, every two seconds
  speed: 0.55,
  waitTicks: 240,      // counted from the moment the last one is home
  glowing: 1.2, chainRange: 4, chainShare: 0.5, effectTicks: 60
}
const BeeBag = Java.loadClass('modpackfixes.bees.BeeBag')
const HiveSource = Java.loadClass('net.minecraft.world.damagesource.DamageSource')
const HiveKeys = Java.loadClass('net.minecraft.world.damagesource.DamageTypes')
const HiveRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')

const swarmOf = player => classState.swarms[String(player.uuid)]

// Lets the bee of one slot out. Null if it can't fly.
function callBee(player, number, slot, guard) {
  const turn = number / 5 * Math.PI * 2
  const caught = BeeBag.bee(player, slot)
  const bee = BeeBag.letOut(player, slot, new ClassVec(player.x + Math.cos(turn), player.y + 1.4, player.z + Math.sin(turn)))
  if (bee === null) return null
  bee.addTag(CLASS_BEE)
  const now = serverTime(player)
  return { entity: bee, slot: slot, caught: caught, sting: String(caught.kind().sting()), guard: guard, turn: turn, next: now + 10 + number * 7, until: now + caught.ticksOut() }
}
function sendHome(player, bee) {
  bee.entity.level.sendParticles(ClassParticles.POOF, bee.entity.x, bee.entity.y + 0.3, bee.entity.z, 5, 0.1, 0.1, 0.1, 0.02)
  BeeBag.bringHome(player, bee.slot, bee.entity)
}
const noBees = player => tell(player, 'No bee is ready. Catch bees with a bee cage and put them into your bee bag (O).')

// The monster the player looks at, or null.
function aimedTarget(player, range) {
  const eye = player.getEyePosition()
  const look = player.getLookAngle()
  let end = eye.add(look.scale(range))
  const wall = clipBlocks(player.level, eye, end, player)
  if (wall.getType() !== VoxelHitType.MISS) end = wall.getLocation()
  const area = player.getBoundingBox().expandTowards(look.scale(range)).inflate(1)
  const aimed = VoxelProjectiles.getEntityHitResult(player.level, player, eye, end, area, entity => entity instanceof ClassLiving && isTarget(player, entity), 0.6)
  return aimed ? aimed.getEntity() : null
}

classState.swarm = player => {
  if (classOf(player) !== 'hive_commander') return false
  const target = aimedTarget(player, HIVE.aim)
  const queen = actOf(player, 'queen')
  let swarm = swarmOf(player)
  // Pressed again while they are out, it only gives a new order. All bees follow the queen while she is here.
  if (!swarm && queen === null) {
    let bees = []
    Array.from(BeeBag.ready(player, false)).forEach(slot => {
      let bee = callBee(player, bees.length, slot, slot >= BeeBag.GUARDS)
      if (bee !== null) bees.push(bee)
    })
    if (bees.length === 0) return noBees(player)
    swarm = { bees: bees, level: player.level, target: null, intruder: null }
    classState.swarms[String(player.uuid)] = swarm
  }
  if (swarm) swarm.target = target
  if (queen !== null && target !== null) queen.court.target = target
  player.level.playSound(null, player.x, player.y, player.z, target ? ClassSounds.BEE_LOOP_AGGRESSIVE : ClassSounds.BEE_LOOP, ClassSource.PLAYERS, 1, 1)
  return true
}

function endSwarm(player) {
  const swarm = swarmOf(player)
  if (!swarm) return
  delete classState.swarms[String(player.uuid)]
  swarm.bees.forEach(bee => sendHome(player, bee))
  startCooldown(player, 'hive_order', HIVE.waitTicks * readySooner(player, 3))
}

const stingEffect = (victim, effect, ticks, level) => victim.potionEffects.add('minecraft:' + effect, ticks, level, false, true)
// What the sting of each kind does besides its damage.
const STINGS = {
  poison: (player, victim) => stingEffect(victim, 'poison', HIVE.effectTicks, 0),
  burn: (player, victim) => victim.setRemainingFireTicks(Math.max(victim.getRemainingFireTicks(), HIVE.effectTicks)),
  slow: (player, victim) => stingEffect(victim, 'slowness', HIVE.effectTicks, 1),
  weaken: (player, victim) => stingEffect(victim, 'weakness', HIVE.effectTicks, 0),
  hunger: (player, victim) => stingEffect(victim, 'weakness', HIVE.effectTicks, 0),
  wither: (player, victim) => stingEffect(victim, 'wither', HIVE.effectTicks, 0),
  glow: (player, victim) => stingEffect(victim, 'glowing', HIVE.effectTicks * 2, 0),
  freeze: (player, victim) => {
    stingEffect(victim, 'slowness', HIVE.effectTicks, 2)
    victim.setTicksFrozen(Math.max(victim.getTicksFrozen(), 200))
  },
  leech: player => player.heal(1),
  knock: (player, victim) => victim.knockback(0.7, player.x - victim.x, player.z - victim.z),
  lift: (player, victim) => { if (victim.maxHealth < BOSS_HEALTH) stingEffect(victim, 'levitation', 15, 1) },
  chain: (player, victim, source, damage) => {
    const next = nearestThreat(player, victim.x, victim.y, victim.z, HIVE.chainRange, victim)
    if (next === null) return
    player.level.sendParticles(ClassParticles.ELECTRIC_SPARK, next.x, next.y + next.getBbHeight() / 2, next.z, 8, 0.2, 0.3, 0.2, 0.05)
    hurtFully(next, source, damage * HIVE.chainShare)
  }
}

function sting(player, bee, victim, attacking) {
  // Everything in the tree that helps tamed animals helps these bees too.
  const tamed = player.getAttribute(HiveRegistries.ATTRIBUTE.getHolder(ClassId.parse('puffish_attributes:tamed_damage')).get())
  let damage = (bee.damage || bee.caught.stingDamage(player, BeeBag.skills(player))) * classPower(player, 3) * stingInHoney(player, victim)
  if (tamed) tamed.getModifiers().forEach(modifier => { damage *= 1 + modifier.amount() })
  if (victim.hasEffect('minecraft:glowing')) damage *= HIVE.glowing
  // Magic goes through armor. The bee is the one that hits, so a kill counts for the player.
  const kind = bee.sting === 'pierce' ? player.level.damageSources().source(HiveKeys.INDIRECT_MAGIC) : player.level.damageSources().sting(bee.entity)
  const source = new HiveSource(kind.typeHolder(), bee.entity, player)
  hurtFully(victim, source, damage)
  if (STINGS[bee.sting] && victim.isAlive()) STINGS[bee.sting](player, victim, source, damage)
  if (bee.poison) victim.potionEffects.add('minecraft:poison', bee.poison, 1, false, true)
  else if (attacking && hasSkill(player, 'p3_2')) victim.potionEffects.add('minecraft:poison', HIVE.poisonTicks, 0, false, true)
}

const nearestThreat = (player, x, y, z, range, except) => {
  const at = new ClassVec(x, y, z)
  return livingNear(player.level, x, y, z, range).filter(entity => entity !== except && isThreat(player, entity)).sort((a, b) => a.distanceToSqr(at) - b.distanceToSqr(at))[0] || null
}

function flyBee(player, swarm, bee, now) {
  const attacking = !bee.guard && swarm.target !== null
  const prey = attacking ? swarm.target : swarm.intruder
  const from = bee.entity.position()
  const angle = bee.turn + now / 12
  // Around the victim they move in a small circle, around the player in a wide one.
  const goal = prey ? prey.getBoundingBox().getCenter().add(Math.cos(angle) * 0.7, 0.3, Math.sin(angle) * 0.7)
    : new ClassVec(player.x + Math.cos(angle) * 1.7, player.y + 1.5 + Math.sin(angle * 2) * 0.2, player.z + Math.sin(angle) * 1.7)
  const way = goal.subtract(from)
  const far = way.length()
  if (far > 40) bee.entity.setPos(goal.x(), goal.y(), goal.z())
  else if (far > 0.05) {
    let to = from.add(way.scale(Math.min(1, HIVE.speed / far)))
    bee.entity.setPos(to.x(), to.y(), to.z())
  }
  const face = prey ? prey.getBoundingBox().getCenter().subtract(from) : way
  const yaw = Math.atan2(-face.x(), face.z()) * 180 / Math.PI
  bee.entity.setYaw(yaw)
  bee.entity.setYHeadRot(yaw)
  bee.entity.yBodyRot = yaw
  if (!prey || now < bee.next || far > (bee.reach || 1.2)) return
  bee.next = now + (bee.wait || HIVE.stingTicks)
  sting(player, bee, prey, attacking)
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide()) return
  const swarm = swarmOf(player)
  if (!swarm) return
  const now = serverTime(player)
  if (!player.isAlive() || classOf(player) !== 'hive_commander' || swarm.level !== player.level) return endSwarm(player)
  // Tired bees fly home one by one.
  swarm.bees = swarm.bees.filter(bee => {
    if (now < bee.until) return true
    sendHome(player, bee)
    return false
  })
  if (swarm.bees.length === 0) return endSwarm(player)
  if (swarm.target !== null && (!swarm.target.isAlive() || swarm.target.level !== player.level)) swarm.target = nearestThreat(player, swarm.target.x, swarm.target.y, swarm.target.z, HIVE.hunt)
  if (now % 5 === 0 || (swarm.intruder && !swarm.intruder.isAlive())) swarm.intruder = nearestThreat(player, player.x, player.y + 1, player.z, HIVE.guardRange)
  swarm.bees.forEach(bee => flyBee(player, swarm, bee, now))
  if (now % 40 === 0 && hasSkill(player, 'p3_1') && swarm.bees.some(bee => bee.guard || swarm.target === null)) player.heal(HIVE.heal)
})

PlayerEvents.loggedOut(event => endSwarm(event.player))
