// The ultimates, one per class, on the key "Skill 2" (C). Learned at the outer
// edge of the class tree: u<place>_0 is the ultimate itself, u<place>_1 and
// u<place>_2 are its two upgrades. What lasts a while runs as an "act", see class_second.js.
const ULTIMATE_WAIT = { // ticks from the key press until it is ready again
  guardian: 2400, engineer: 2400, ranger: 2400, hive_commander: 2800, cleric: 3600, shapeshifter: 3000, duelist: 2400,
  runecaster: 2400, illusionist: 2800, voxelmancer: 2400, rogue: 2400, feastmaster: 3000, berserker: 3600, essencebound: 2800
}
const SHIELD_WALL = { ticks: 160, longTicks: 240, range: 4, shields: 12, taken: 0.6, damage: 4, push: 0.8 }
const BALLISTA = { ticks: 300, every: 40, fastEvery: 26, damage: 12, range: 28, speed: 2.5, burnSeconds: 5 }
const RAIN = { ticks: 100, reach: 32, range: 5, wideRange: 7, every: 10, damage: 2, burnSeconds: 3, tag: 'modpack.rain' }
const QUEEN = { ticks: 400, scale: 3, damage: 8, stingTicks: 30, reach: 2.2, callTicks: 80, fastCall: 50, hunt: 18, poisonTicks: 100 }
const MERCY = { range: 10, wideRange: 16, ticks: 200, longTicks: 300, health: 10 }
const FENRIR = { ticks: 300, longTicks: 440, heal: 3 }
const HOLMGANG = { ticks: 200, longTicks: 300, reach: 16, dealt: 1.3, taken: 0.5, heal: 10 }
const NINE = { first: 15, between: 4, damage: 8, moreDamage: 12, range: 3, mostHits: 3, bindTicks: 40 }
const ILLUSIONS = { ticks: 200, copies: 5, moreCopies: 8, away: 3, draw: 24, burst: 3, damage: 4, moreDamage: 8, tag: 'modpack.copy' }
const HAIL = { ticks: 160, longTicks: 240, cubes: 40, range: 6, damage: 4, every: 20, slowTicks: 40 }
const MARK = { ticks: 160, reach: 24, again: 0.5, deepAgain: 0.75, jump: 10 }
const TABLE = { range: 10, ticks: 400, longTicks: 600, heartTicks: 600, standTicks: 160 }
const ANGER = { ticks: 160, longTicks: 240, health: 2, speed: 0.6, heal: 8 }
const FALLEN = { ticks: 400, warriors: 2, more: 3, damage: 4, tierDamage: 1.5, heavy: 1.5, speed: 0.4, strikeTicks: 20, reach: 2, hunt: 16 }

const ANGER_SPEED = ClassId.parse('modpack:too_angry')
const ULTIMATE_USE = {}

const mastered = (player, number) => {
  const own = classOf(player)
  return own !== null && hasSkill(player, 'u' + CLASS_SLOTS[own] + '_' + number)
}

classState.ultimate = player => {
  const own = classOf(player)
  if (own === null) return false
  if (masteryRank(player) < MASTERY.ultimateRank) return tell(player, 'Your ultimate needs mastery rank 3. Your tasks are in the advancements (key L).')
  if (!mastered(player, 0)) return tell(player, 'You learn your ultimate at the edge of the class tree (K).')
  if (ULTIMATE_USE[own](player) === false) return false
  waitAfterKey(player, 'ultimate', ULTIMATE_WAIT[own])
  return true
}

function ring(level, particle, x, y, z, range, count) {
  for (let i = 0; i < count; i++) {
    let turn = i / count * Math.PI * 2
    level.sendParticles(particle, x + Math.cos(turn) * range, y, z + Math.sin(turn) * range, 1, 0, 0, 0, 0)
  }
}
const yawTo = (from, to) => Math.atan2(-(to.x() - from.x()), to.z() - from.z()) * 180 / Math.PI

// Guardian: Shield Wall
ULTIMATE_USE.guardian = player => {
  const level = player.level
  const at = floorBelow(player, player.position().add(0, 0.3, 0), 6)
  if (at === null) return tell(player, 'Your shield wall needs solid ground.')
  const x = at.x(), y = at.y(), z = at.z()
  const shields = []
  for (let i = 0; i < SHIELD_WALL.shields; i++) {
    let turn = i / SHIELD_WALL.shields * Math.PI * 2
    let shield = spawnThing(level, 'minecraft:item_display', x + Math.cos(turn) * SHIELD_WALL.range, y + 0.9, z + Math.sin(turn) * SHIELD_WALL.range, {
      item: { id: 'minecraft:shield', count: 1 }, item_display: 'none',
      transformation: { translation: [0.0, 0.0, 0.0], left_rotation: [0.0, 0.0, 0.0, 1.0], scale: [1.9, 1.9, 1.9], right_rotation: [0.0, 0.0, 0.0, 1.0] }
    })
    shield.setYaw(turn * 180 / Math.PI - 90)
    shields.push(shield)
  }
  sound(level, player, ClassSounds.SHIELD_BLOCK, 1.5, 0.6)
  sound(level, player, ClassSounds.BELL_BLOCK, 1, 0.5)
  const middle = new ClassVec(x, y + 1, z)
  const pushed = {}
  startAct(player, 'shield wall', mastered(player, 1) ? SHIELD_WALL.longTicks : SHIELD_WALL.ticks, {
    covers: entity => entity.level === level && Math.pow(entity.x - x, 2) + Math.pow(entity.z - z, 2) <= SHIELD_WALL.range * SHIELD_WALL.range && Math.abs(entity.y - y) < 4,
    tick: now => {
      level.getEntitiesOfClass(SecondProjectile, new ClassBox(x - 9, y - 3, z - 9, x + 9, y + 7, z + 9)).forEach(shot => {
        const shooter = shot.getOwner()
        if (shot.isRemoved() || shot.onGround() || shooter === player || (shooter instanceof ClassServerPlayer && isFriend(player, shooter))) return
        const from = shot.position()
        const to = from.add(shot.getDeltaMovement())
        // Only what comes in from outside.
        if (from.distanceTo(middle) <= SHIELD_WALL.range - 0.5 || shot.getDeltaMovement().dot(middle.subtract(from)) <= 0 || closestTo(middle, from, to) > SHIELD_WALL.range) return
        level.sendParticles(ClassParticles.CRIT, shot.x, shot.y, shot.z, 8, 0.1, 0.1, 0.1, 0.2)
        sound(level, shot, ClassSounds.SHIELD_BLOCK, 0.8, 1.2)
        shot.discard()
      })
      if (!mastered(player, 2)) return
      livingNear(level, x, y, z, SHIELD_WALL.range + 0.6).forEach(entity => {
        const id = String(entity.uuid)
        if (pushed[id] > now || !isTarget(player, entity)) return
        pushed[id] = now + 20
        hurtFully(entity, level.damageSources().thorns(player), SHIELD_WALL.damage)
        entity.knockback(SHIELD_WALL.push, x - entity.x, z - entity.z)
      })
    },
    end: () => shields.forEach(shield => {
      level.sendParticles(ClassParticles.CLOUD, shield.x, shield.y, shield.z, 4, 0.1, 0.2, 0.1, 0.01)
      shield.discard()
    })
  })
  return true
}
// How near the way from one point to another comes to a third.
function closestTo(point, from, to) {
  const way = to.subtract(from)
  const length = way.lengthSqr()
  const part = length === 0 ? 0 : Math.max(0, Math.min(1, point.subtract(from).dot(way) / length))
  return from.add(way.scale(part)).distanceTo(point)
}

// Engineer: Ballista
ULTIMATE_USE.engineer = player => {
  const way = directionOf(player)
  const eye = player.getEyePosition()
  const ahead = eye.add(way.x * 2.2, 0, way.z * 2.2)
  const free = clipBlocks(player.level, eye, ahead, player).getType() === VoxelHitType.MISS
  const at = floorBelow(player, free ? ahead : eye, 6)
  if (at === null) return tell(player, 'Your ballista needs solid ground.')
  const level = player.level
  const flat = (x, y, z, sx, sy, sz) => ({ translation: [x - sx / 2, y, z - sz / 2], left_rotation: [0.0, 0.0, 0.0, 1.0], scale: [sx, sy, sz], right_rotation: [0.0, 0.0, 0.0, 1.0] })
  const part = (block, shape) => spawnThing(level, 'minecraft:block_display', at.x(), at.y(), at.z(), { block_state: { Name: block }, transformation: shape, teleport_duration: 4 })
  const base = [part('minecraft:stripped_dark_oak_log', flat(0, 0, 0, 0.4, 0.9, 0.4)), part('minecraft:dark_oak_planks', flat(0, 0, 0, 1.3, 0.2, 1.3))]
  const head = [part('minecraft:stripped_spruce_log', flat(0, 0.9, 0.1, 0.3, 0.3, 2.2)), part('minecraft:dark_oak_planks', flat(0, 0.95, 0.9, 2.4, 0.18, 0.2)), part('minecraft:iron_block', flat(0, 1.2, 0.9, 0.36, 0.1, 0.36))]
  head.forEach(piece => piece.setYaw(player.getYaw()))
  const muzzle = new ClassVec(at.x(), at.y() + 1.15, at.z())
  let next = serverTime(player) + 15
  sound(level, player, ClassSounds.ANVIL_PLACE, 0.7, 0.7)
  startAct(player, 'ballista', BALLISTA.ticks, {
    tick: now => {
      if (now % 2 !== 0) return
      const seen = livingNear(level, muzzle.x(), muzzle.y(), muzzle.z(), BALLISTA.range).filter(entity => isThreat(player, entity) && clipBlocks(level, muzzle, entity.getEyePosition(), player).getType() === VoxelHitType.MISS)
      const target = seen.sort((a, b) => a.distanceToSqr(muzzle) - b.distanceToSqr(muzzle))[0]
      if (!target) return
      const goal = target.getBoundingBox().getCenter()
      const yaw = yawTo(muzzle, goal)
      head.forEach(piece => piece.setYaw(yaw))
      if (now < next) return
      next = now + (mastered(player, 1) ? BALLISTA.fastEvery : BALLISTA.every)
      fireBallista(player, muzzle, goal.subtract(muzzle).normalize(), now)
    },
    end: () => {
      level.sendParticles(ClassParticles.CLOUD, at.x(), at.y() + 0.8, at.z(), 25, 0.6, 0.5, 0.6, 0.02)
      base.concat(head).forEach(piece => piece.discard())
    }
  })
  return true
}
function fireBallista(player, muzzle, way, now) {
  const level = player.level
  const bolt = spawnThing(level, 'minecraft:item_display', muzzle.x(), muzzle.y(), muzzle.z(), {
    item: { id: 'minecraft:arrow', count: 1 }, item_display: 'none', teleport_duration: 1,
    // The picture of the arrow points up and to the right; this lays it along the way it flies.
    transformation: { translation: [0.0, 0.0, 0.0], left_rotation: [0.0, -0.70710678, 0.0, 0.70710678], scale: [2.6, 2.6, 2.6], right_rotation: [0.0, 0.0, -0.38268343, 0.92387953] }
  })
  bolt.setYaw(yawTo(ClassVec.ZERO, way))
  bolt.setPitch(-Math.asin(way.y()) * 180 / Math.PI)
  const hit = {}
  let flown = 0
  sound(level, bolt, ClassSounds.CROSSBOW_SHOOT, 1.5, 0.6)
  startAct(player, 'ballista bolt ' + now, 40, {
    tick: () => {
      const from = bolt.position()
      const to = from.add(way.scale(BALLISTA.speed))
      const wall = clipBlocks(level, from, to, player)
      const stop = wall.getType() !== VoxelHitType.MISS
      const end = stop ? wall.getLocation() : to
      level.getEntitiesOfClass(ClassLiving, new ClassBox(from.x(), from.y(), from.z(), end.x(), end.y(), end.z()).inflate(1)).forEach(entity => {
        if (hit[String(entity.uuid)] || !isTarget(player, entity) || closestTo(entity.getBoundingBox().getCenter(), from, end) > 0.6 + entity.getBbWidth() / 2) return
        hit[String(entity.uuid)] = true
        hurtFully(entity, level.damageSources().thrown(bolt, player), BALLISTA.damage)
        if (mastered(player, 2)) entity.igniteForSeconds(BALLISTA.burnSeconds)
        entity.knockback(0.8, -way.x(), -way.z())
      })
      bolt.setPos(end.x(), end.y(), end.z())
      level.sendParticles(ClassParticles.CRIT, end.x(), end.y(), end.z(), 3, 0.1, 0.1, 0.1, 0.05)
      flown += BALLISTA.speed
      return !stop && flown < BALLISTA.range + 4
    },
    end: () => bolt.discard()
  })
}

// Ranger: Rain of Arrows
ULTIMATE_USE.ranger = player => {
  const level = player.level
  const eye = player.getEyePosition()
  const aimed = aimedTarget(player, RAIN.reach)
  let spot = aimed ? aimed.position() : eye.add(player.getLookAngle().scale(RAIN.reach))
  if (!aimed) {
    let wall = clipBlocks(level, eye, spot, player)
    if (wall.getType() !== VoxelHitType.MISS) spot = wall.getLocation().subtract(player.getLookAngle().scale(0.1))
  }
  const at = floorBelow(player, spot.add(0, 0.3, 0), 30)
  if (at === null) return tell(player, 'There is no ground there for your arrows.')
  const range = mastered(player, 1) ? RAIN.wideRange : RAIN.range
  let last = null
  sound(level, player, ClassSounds.ARROW_SHOOT, 1.5, 0.5)
  startAct(player, 'rain', RAIN.ticks + 1, {
    x: at.x(), y: at.y(), z: at.z(),
    tick: now => {
      for (let i = 0; i < 2; i++) {
        let turn = Math.random() * Math.PI * 2, far = Math.sqrt(Math.random()) * range
        let arrow = level.createEntity('minecraft:arrow')
        arrow.mergeNbt({ pickup: 2 })
        arrow.setPos(at.x() + Math.cos(turn) * far, at.y() + 11, at.z() + Math.sin(turn) * far)
        arrow.setOwner(player)
        arrow.addTag(RAIN.tag)
        arrow.shoot(0, -1, 0, 1.6, 0)
        arrow.spawn()
        last = arrow
      }
      if (now % 20 === 0) ring(level, ClassParticles.CRIT, at.x(), at.y() + 0.2, at.z(), range, 30)
      if (now % RAIN.every !== 0) return
      sound(level, { x: at.x(), y: at.y(), z: at.z() }, ClassSounds.ARROW_HIT, 0.8, 1.1)
      livingNear(level, at.x(), at.y(), at.z(), range).forEach(entity => {
        if (!isTarget(player, entity)) return
        hurtFully(entity, level.damageSources().thrown(last, player), RAIN.damage)
        if (mastered(player, 2)) entity.igniteForSeconds(RAIN.burnSeconds)
      })
    }
  })
  return true
}
// Called for everything that a projectile hits. The arrows are only there to be seen.
function landRain(event) {
  const arrow = event.getProjectile()
  if (!arrow.getTags().contains(RAIN.tag)) return
  event.setCanceled(true)
  arrow.discard()
}

// Hive Commander: The Queen. The first bee in the bag grows, the others join her one by one, those from the storage too.
ULTIMATE_USE.hive_commander = player => {
  const level = player.level
  endSwarm(player)
  const crown = Array.from(BeeBag.ready(player, true))[0]
  if (crown === undefined) return noBees(player)
  const queen = callBee(player, 0, crown, false)
  if (queen === null) return noBees(player)
  queen.entity.getAttribute(ClassAttributes.SCALE).setBaseValue(QUEEN.scale)
  queen.damage = QUEEN.damage
  queen.wait = QUEEN.stingTicks
  queen.reach = QUEEN.reach
  queen.poison = mastered(player, 2) ? QUEEN.poisonTicks : 0
  const court = { target: aimedTarget(player, HIVE.aim), intruder: null }
  const bees = [queen]
  const began = serverTime(player)
  const every = mastered(player, 1) ? QUEEN.fastCall : QUEEN.callTicks
  sound(level, player, ClassSounds.BEE_LOOP_AGGRESSIVE, 1.5, 0.5)
  startAct(player, 'queen', QUEEN.ticks, {
    bees: bees, court: court,
    tick: now => {
      if (court.target === null || !court.target.isAlive()) court.target = now % 5 === 0 ? nearestThreat(player, player.x, player.y + 1, player.z, QUEEN.hunt) : null
      if (now > began && (now - began) % every === 0) {
        let next = Array.from(BeeBag.ready(player, true))[0]
        let bee = next === undefined ? null : callBee(player, bees.length, next, false)
        if (bee !== null) bees.push(bee)
      }
      bees.forEach(bee => flyBee(player, court, bee, now))
    },
    end: () => bees.forEach(bee => sendHome(player, bee))
  })
  return true
}

// Cleric: Valkyrie's Mercy
ULTIMATE_USE.cleric = player => {
  const level = player.level
  const range = mastered(player, 1) ? MERCY.wideRange : MERCY.range
  const ticks = mastered(player, 2) ? MERCY.longTicks : MERCY.ticks
  const saved = friendsNear(player, range)
  saved.forEach(friend => {
    friend.setHealth(friend.maxHealth)
    classState.mercy[String(friend.uuid)] = serverTime(player) + ticks
    level.sendParticles(ClassParticles.END_ROD, friend.x, friend.y + 1.2, friend.z, 14, 0.6, 0.8, 0.6, 0.03)
    friend.displayClientMessage(Text.translate('A valkyrie watches over you.'), true)
  })
  ring(level, ClassParticles.END_ROD, player.x, player.y + 0.2, player.z, range, 60)
  sound(level, player, ClassSounds.BEACON_ACTIVATE, 1.5, 1.3)
  startAct(player, 'mercy', ticks, {
    tick: now => {
      if (now % 10 === 0) saved.forEach(friend => { if (classState.mercy[String(friend.uuid)]) friend.level.sendParticles(ClassParticles.END_ROD, friend.x, friend.y + 2.3, friend.z, 2, 0.25, 0.05, 0.25, 0) })
    }
  })
  return true
}

// Called when a player is about to die. The void and /kill always win.
classState.death = event => {
  const player = event.entity
  if (!(player instanceof ClassServerPlayer) || event.source.is(ClassDamageTags.BYPASSES_INVULNERABILITY)) return
  if (actOf(player, 'anger') !== null) {
    event.setCanceled(true)
    player.setHealth(ANGER.health)
    return
  }
  const id = String(player.uuid)
  const until = classState.mercy[id]
  if (until === undefined) return
  delete classState.mercy[id]
  if (serverTime(player) >= until) return
  event.setCanceled(true)
  player.setHealth(Math.min(player.maxHealth, MERCY.health))
  player.level.sendParticles(ClassParticles.TOTEM_OF_UNDYING, player.x, player.y + 1, player.z, 60, 0.4, 0.8, 0.4, 0.3)
  sound(player.level, player, ClassSounds.TOTEM_USE, 0.8, 1.2)
}

// Shapeshifter: Fenrir. The form itself is with the others in class_shapeshifter.js.
ULTIMATE_USE.shapeshifter = player => {
  const id = String(player.uuid)
  const before = classState.forms[id]
  if (before && player.isFallFlying()) player.stopFallFlying()
  const shape = before || { seen: {} }
  shape.until = serverTime(player) + (mastered(player, 2) ? FENRIR.longTicks : FENRIR.ticks)
  shape.seen.fenrir = false // it always starts with full extra health
  classState.forms[id] = shape
  takeForm(player, shape, 'fenrir')
  sound(player.level, player, ClassSounds.WOLF_HOWL, 2, 0.5)
  sound(player.level, player, ClassSounds.RAVAGER_ROAR, 1, 0.7)
  return true
}

// Duelist: Holmgang
ULTIMATE_USE.duelist = player => {
  const rival = aimedTarget(player, HOLMGANG.reach)
  if (rival === null) return tell(player, 'Look at an enemy to challenge it.')
  const level = player.level
  if (rival instanceof ClassMob) rival.setTarget(player)
  sound(level, player, ClassSounds.RAID_HORN.value(), 2, 1)
  startAct(player, 'holmgang', mastered(player, 1) ? HOLMGANG.longTicks : HOLMGANG.ticks, {
    rival: rival,
    tick: now => {
      if (rival.isRemoved() || rival.level !== level) return false
      if (!rival.isAlive()) {
        if (mastered(player, 2)) {
          player.heal(HOLMGANG.heal)
          readyNow(player, 'duelist_dash')
          readyNow(player, 'second_ability')
        }
        level.sendParticles(ClassParticles.TOTEM_OF_UNDYING, player.x, player.y + 1, player.z, 30, 0.4, 0.6, 0.4, 0.2)
        return false
      }
      if (now % 4 === 0) level.sendParticles(ClassParticles.FLAME, rival.x, rival.y + rival.getBbHeight() + 0.5, rival.z, 2, 0.1, 0.1, 0.1, 0)
      if (now % 20 === 0) ring(level, ClassParticles.FLAME, rival.x, rival.y + 0.1, rival.z, 1.2, 14)
    }
  })
  return true
}

// Runecaster: Nine Runes
ULTIMATE_USE.runecaster = player => {
  const level = player.level
  const runes = []
  for (let i = 0; i < 9; i++) {
    // Three close by, six further out.
    let far = i < 3 ? 2 : 5
    let turn = (i < 3 ? i / 3 : (i - 3) / 6) * Math.PI * 2 + player.getYaw() * Math.PI / 180
    let at = floorBelow(player, new ClassVec(player.x + Math.cos(turn) * far, player.y + 1.5, player.z + Math.sin(turn) * far), 8)
    if (at !== null) runes.push({ sign: makeRune(player, at), level: level, x: at.x(), y: at.y(), z: at.z() })
  }
  if (runes.length === 0) return tell(player, 'There is no ground here to draw on.')
  const hits = {}
  let next = serverTime(player) + NINE.first
  sound(level, player, ClassSounds.EVOKER_PREPARE_SUMMON, 1.2, 1.2)
  startAct(player, 'nine runes', 200, {
    tick: now => {
      if (now < next) return
      next = now + NINE.between
      const rune = runes.shift()
      livingNear(level, rune.x, rune.y, rune.z, NINE.range).forEach(entity => {
        const id = String(entity.uuid)
        if (!isTarget(player, entity) || hits[id] >= NINE.mostHits) return
        hits[id] = (hits[id] || 0) + 1
        hurtFully(entity, level.damageSources().indirectMagic(player, player), mastered(player, 1) ? NINE.moreDamage : NINE.damage)
        if (mastered(player, 2)) entity.potionEffects.add('minecraft:slowness', NINE.bindTicks, 9, false, true)
      })
      level.sendParticles(ClassParticles.WITCH, rune.x, rune.y + 0.4, rune.z, 40, 1.2, 0.5, 1.2, 0.1)
      level.sendParticles(ClassParticles.END_ROD, rune.x, rune.y + 0.2, rune.z, 20, 0.3, 0.2, 0.3, 0.15)
      sound(level, rune, ClassSounds.EVOKER_CAST_SPELL, 1, 1.5)
      wipeRune(rune)
      return runes.length > 0
    },
    end: () => runes.forEach(wipeRune)
  })
  return true
}

// Illusionist: Grand Illusion
ULTIMATE_USE.illusionist = player => {
  const level = player.level
  const count = mastered(player, 1) ? ILLUSIONS.moreCopies : ILLUSIONS.copies
  const copies = []
  for (let i = 0; i < count; i++) {
    let turn = i / count * Math.PI * 2
    let x = player.x + Math.cos(turn) * ILLUSIONS.away, z = player.z + Math.sin(turn) * ILLUSIONS.away
    let at = floorBelow(player, new ClassVec(x, player.y + 1.5, z), 6)
    if (at === null || !level.noCollision(new ClassBox(x - 0.3, at.y() + 0.1, z - 0.3, x + 0.3, at.y() + 1.8, z + 0.3))) continue
    let copy = makeDecoy(player, x, at.y(), z)
    copy.setYaw(turn * 180 / Math.PI - 90)
    copy.addTag(ILLUSIONS.tag)
    decoyPuff(copy)
    copies.push(copy)
  }
  if (copies.length === 0) return tell(player, 'There is no room here for your copies.')
  abilityEffect(player, 'minecraft:invisibility', ILLUSIONS.ticks, 0)
  const draw = () => level.getEntitiesOfClass(ClassMob, player.getBoundingBox().inflate(ILLUSIONS.draw)).forEach(mob => {
    if (!(mob instanceof ClassEnemy)) return
    const target = mob.getTarget()
    if (target !== null && target !== player) return
    const near = copies.filter(copy => !copy.isRemoved()).sort((a, b) => a.distanceToSqr(mob) - b.distanceToSqr(mob))[0]
    mob.setTarget(near || null)
  })
  sound(level, player, ClassSounds.ILLUSIONER_MIRROR_MOVE, 1.5, 0.8)
  startAct(player, 'illusions', ILLUSIONS.ticks, {
    copies: copies,
    tick: now => { if (now % 10 === 0) draw() },
    end: () => {
      player.removeEffect('minecraft:invisibility')
      copies.forEach(copy => {
        if (copy.isRemoved()) return
        decoyPuff(copy)
        copy.discard()
      })
    }
  })
  draw()
  return true
}
const isVanished = player => actOf(player, 'illusions') !== null
// Called for everything that hits a copy.
function hitCopy(copy, source) {
  const act = classState.acts.filter(one => one.copies && one.copies.indexOf(copy) >= 0)[0]
  if (!act || source.actual === act.owner || source.actual === null) return
  // A tick later, once this hit is over.
  act.owner.server.scheduleInTicks(1, () => {
    if (copy.isRemoved()) return
    const level = copy.level
    livingNear(level, copy.x, copy.y + 1, copy.z, ILLUSIONS.burst).forEach(entity => {
      if (isTarget(act.owner, entity)) hurtFully(entity, level.damageSources().indirectMagic(act.owner, act.owner), mastered(act.owner, 2) ? ILLUSIONS.moreDamage : ILLUSIONS.damage)
    })
    level.sendParticles(ClassParticles.WITCH, copy.x, copy.y + 1, copy.z, 30, 0.5, 0.7, 0.5, 0.2)
    sound(level, copy, ClassSounds.GLASS_BREAK, 1, 1.2)
    copy.discard()
  })
}

// Voxelmancer: Hailstorm
ULTIMATE_USE.voxelmancer = player => {
  const level = player.level
  const cubes = []
  for (let i = 0; i < HAIL.cubes; i++) {
    let size = 0.25 + (i % 4) * 0.08
    cubes.push({
      far: 1.8 + (i * 7 % HAIL.cubes) / HAIL.cubes * (HAIL.range - 1.8), turn: i * 2.4, high: 0.2 + (i * 11 % 25) / 10, speed: 0.16 + (i % 3) * 0.03,
      entity: spawnThing(level, 'minecraft:block_display', player.x, player.y + 1, player.z, {
        block_state: { Name: i % 3 === 0 ? 'minecraft:blue_ice' : i % 3 === 1 ? 'minecraft:packed_ice' : 'minecraft:snow_block' }, transformation: turretShape(size, 0), teleport_duration: 2
      })
    })
  }
  const began = serverTime(player)
  sound(level, player, ClassSounds.BREEZE_SHOOT, 1.2, 0.6)
  startAct(player, 'hail', (mastered(player, 1) ? HAIL.longTicks : HAIL.ticks) + 1, {
    tick: now => {
      if (now % 2 === 0) cubes.forEach(cube => {
        const turn = cube.turn + (now - began) * cube.speed
        cube.entity.setPos(player.x + Math.cos(turn) * cube.far, player.y + cube.high, player.z + Math.sin(turn) * cube.far)
        cube.entity.setYaw((now * 12) % 360 - 180)
      })
      if (now === began || (now - began) % HAIL.every !== 0) return
      sound(level, player, ClassSounds.GLASS_HIT, 1.2, 1.4)
      livingNear(level, player.x, player.y + 1, player.z, HAIL.range).forEach(entity => {
        if (!isTarget(player, entity)) return
        hurtFully(entity, level.damageSources().thrown(cubes[0].entity, player), HAIL.damage)
        level.sendParticles(ClassParticles.ITEM_SNOWBALL, entity.x, entity.y + 1, entity.z, 8, 0.3, 0.4, 0.3, 0.1)
        if (mastered(player, 2)) entity.potionEffects.add('minecraft:slowness', HAIL.slowTicks, 2, false, true)
      })
    },
    end: () => cubes.forEach(cube => {
      level.sendParticles(ClassParticles.ITEM_SNOWBALL, cube.entity.x, cube.entity.y, cube.entity.z, 3, 0.1, 0.1, 0.1, 0.05)
      cube.entity.discard()
    })
  })
  return true
}

// Rogue: Death Mark
ULTIMATE_USE.rogue = player => {
  const victim = aimedTarget(player, MARK.reach)
  if (victim === null) return tell(player, 'Look at an enemy to mark it.')
  sound(player.level, player, ClassSounds.WITHER_AMBIENT, 0.5, 1.6)
  const mark = {
    victim: victim, dealt: 0,
    tick: now => {
      const marked = mark.victim
      if (!marked.isAlive() || marked.isRemoved()) {
        if (!mastered(player, 2)) return false
        let next = livingNear(player.level, marked.x, marked.y, marked.z, MARK.jump).filter(entity => entity !== marked && isThreat(player, entity)).sort((a, b) => a.distanceToSqr(marked) - b.distanceToSqr(marked))[0]
        if (!next) return false
        mark.victim = next
        mark.dealt = 0
        return
      }
      if (now % 3 === 0) marked.level.sendParticles(ClassParticles.SOUL, marked.x, marked.y + marked.getBbHeight() + 0.4, marked.z, 1, 0.15, 0.05, 0.15, 0)
    },
    end: () => {
      const marked = mark.victim
      if (mark.dealt <= 0 || !marked.isAlive() || !player.isAlive() || player.isRemoved()) return
      const again = mark.dealt * (mastered(player, 1) ? MARK.deepAgain : MARK.again)
      mark.closing = true
      // Magic, because the armor was already counted the first time.
      hurtFully(marked, marked.level.damageSources().indirectMagic(player, player), again)
      marked.level.sendParticles(ClassParticles.SCULK_SOUL, marked.x, marked.y + 1, marked.z, 25, 0.4, 0.7, 0.4, 0.05)
      sound(marked.level, marked, ClassSounds.WITHER_HURT, 0.7, 0.8)
    }
  }
  startAct(player, 'mark', MARK.ticks, mark)
  return true
}
// Called after everything that hurt anyone.
classState.hurtDone = event => {
  const attacker = event.source.actual
  if (!(attacker instanceof ClassServerPlayer) || classState.acts.length === 0) return
  const mark = actOf(attacker, 'mark')
  if (mark !== null && !mark.closing && mark.victim === event.entity) mark.dealt += event.getNewDamage()
}

// Feastmaster: Valhalla's Table
ULTIMATE_USE.feastmaster = player => {
  const level = player.level
  const ticks = mastered(player, 1) ? TABLE.longTicks : TABLE.ticks
  friendsNear(player, TABLE.range).forEach(friend => {
    friend.getFoodData().eat(20, 1)
    friend.potionEffects.add('minecraft:strength', ticks, 0, true, true)
    friend.potionEffects.add('minecraft:speed', ticks, 0, true, true)
    friend.potionEffects.add('minecraft:resistance', ticks, 0, true, true)
    if (mastered(player, 2)) friend.potionEffects.add('minecraft:absorption', TABLE.heartTicks, 1, true, true)
    level.sendParticles(ClassParticles.HAPPY_VILLAGER, friend.x, friend.y + 1, friend.z, 12, 0.4, 0.6, 0.4, 0)
  })
  sound(level, player, ClassSounds.RAID_HORN.value(), 1.5, 1.4)
  sound(level, player, ClassSounds.PLAYER_BURP, 1, 0.8)
  // The table itself is only there to be seen.
  const way = directionOf(player)
  const at = floorBelow(player, player.position().add(way.x * 2.5, 1, way.z * 2.5), 5)
  if (at === null) return true
  const parts = []
  const yaw = player.getYaw()
  const put = (block, x, y, size, high) => {
    const part = spawnThing(level, 'minecraft:block_display', at.x(), at.y(), at.z(), { block_state: block, transformation: { translation: [x - size / 2, y, -size / 2], left_rotation: [0.0, 0.0, 0.0, 1.0], scale: [size, high, size], right_rotation: [0.0, 0.0, 0.0, 1.0] } })
    part.setYaw(yaw)
    parts.push(part)
  }
  ;[-1, 0, 1].forEach(x => put({ Name: 'minecraft:spruce_planks' }, x, 0.7, 1, 0.12))
  ;[-1.3, 1.3].forEach(x => put({ Name: 'minecraft:spruce_log' }, x, 0, 0.25, 0.7))
  put({ Name: 'farmersdelight:roast_chicken_block' }, 0, 0.82, 0.9, 0.9)
  put({ Name: 'minecraft:cake' }, -1, 0.82, 0.7, 0.7)
  put({ Name: 'farmersdelight:honey_glazed_ham_block' }, 1, 0.82, 0.9, 0.9)
  startAct(player, 'table', TABLE.standTicks, { tick: () => {}, end: () => parts.forEach(part => part.discard()) })
  return true
}

// Berserker: Too Angry to Die. What happens at a deadly blow is in classState.death.
ULTIMATE_USE.berserker = player => {
  const level = player.level
  const speed = player.getAttribute(ClassAttributes.ATTACK_SPEED)
  const calm = () => speed['removeModifier(net.minecraft.resources.ResourceLocation)'](ANGER_SPEED)
  sound(level, player, ClassSounds.RAVAGER_ROAR, 1.5, 0.7)
  startAct(player, 'anger', mastered(player, 1) ? ANGER.longTicks : ANGER.ticks, {
    tick: now => {
      if (now % 5 !== 0) return
      calm()
      speed.addTransientModifier(new ClassModifier(ANGER_SPEED, ANGER.speed * (1 - player.health / player.maxHealth), ClassOperation.ADD_MULTIPLIED_BASE))
      level.sendParticles(ClassParticles.ANGRY_VILLAGER, player.x, player.y + 1.7, player.z, 1, 0.4, 0.3, 0.4, 0)
      level.sendParticles(ClassParticles.LAVA, player.x, player.y + 0.8, player.z, 1, 0.3, 0.4, 0.3, 0)
    },
    end: () => {
      calm()
      if (mastered(player, 2) && player.isAlive()) player.heal(ANGER.heal)
    }
  })
  return true
}

// Essencebound: Call the Einherjar. Two armor stands that glide and strike.
ULTIMATE_USE.essencebound = player => {
  const level = player.level
  const tier = essenceTier(player)
  const damage = (FALLEN.damage + FALLEN.tierDamage * tier) * (mastered(player, 2) ? FALLEN.heavy : 1)
  const count = mastered(player, 1) ? FALLEN.more : FALLEN.warriors
  const gear = [['HEAD', 'minecraft:iron_helmet'], ['CHEST', 'minecraft:chainmail_chestplate'], ['LEGS', 'minecraft:chainmail_leggings'], ['FEET', 'minecraft:iron_boots'], ['MAINHAND', 'minecraft:iron_axe'], ['OFFHAND', 'minecraft:shield']]
  const warriors = []
  for (let i = 0; i < count; i++) {
    let turn = player.getYaw() * Math.PI / 180 + (i - (count - 1) / 2) * 1.2 + Math.PI / 2
    let stand = spawnThing(level, 'minecraft:armor_stand', player.x + Math.cos(turn) * 1.8, player.y + 0.1, player.z + Math.sin(turn) * 1.8, { ShowArms: true, NoBasePlate: true, NoGravity: true, Invulnerable: true, Marker: true, DisabledSlots: 4144959, Pose: { LeftArm: [-50.0, 30.0, 0.0], RightArm: [-40.0, 0.0, 0.0] } })
    gear.forEach(piece => stand.setItemSlot(ClassSlot[piece[0]], Item.of(piece[1])))
    stand.setYaw(player.getYaw())
    stand.setGlowing(true)
    level.sendParticles(ClassParticles.SOUL_FIRE_FLAME, stand.x, stand.y + 1, stand.z, 30, 0.3, 0.8, 0.3, 0.03)
    warriors.push({ stand: stand, turn: turn, next: 0, down: 0 })
  }
  sound(level, player, ClassSounds.RAID_HORN.value(), 2, 0.8)
  startAct(player, 'einherjar', FALLEN.ticks, {
    warriors: warriors, damage: damage,
    tick: now => {
      const foes = now % 5 === 0 ? livingNear(level, player.x, player.y + 1, player.z, FALLEN.hunt).filter(entity => isThreat(player, entity)) : null
      warriors.forEach((warrior, i) => {
        const stand = warrior.stand
        // Each takes the nearest one, but they split up when there are enough.
        if (foes !== null) warrior.foe = foes.sort((a, b) => a.distanceToSqr(stand) - b.distanceToSqr(stand))[Math.min(i, foes.length - 1)] || null
        const foe = warrior.foe && warrior.foe.isAlive() ? warrior.foe : null
        const goal = foe ? foe.position() : new ClassVec(player.x + Math.cos(warrior.turn) * 1.8, player.y, player.z + Math.sin(warrior.turn) * 1.8)
        const way = goal.add(0, 0.1, 0).subtract(stand.position())
        const far = way.length()
        const stop = foe ? foe.getBbWidth() / 2 + 1 : 0.2
        if (far > 40) stand.setPos(goal.x(), goal.y(), goal.z())
        else if (far > stop) {
          let to = stand.position().add(way.scale(Math.min(FALLEN.speed, far - stop) / far))
          stand.setPos(to.x(), to.y(), to.z())
        }
        if (foe || far > 0.5) stand.setYaw(yawTo(ClassVec.ZERO, way))
        if (now % 6 === 0) level.sendParticles(ClassParticles.SOUL_FIRE_FLAME, stand.x, stand.y + 0.2, stand.z, 1, 0.2, 0.1, 0.2, 0.005)
        if (warrior.down === now) stand.setRightArmPose(ARM_UP)
        if (!foe || now < warrior.next || far > stop + FALLEN.reach - 1) return
        warrior.next = now + FALLEN.strikeTicks
        warrior.down = now + 6
        stand.setRightArmPose(ARM_DOWN)
        hurtFully(foe, level.damageSources().thrown(stand, player), damage)
        sound(level, stand, ClassSounds.PLAYER_ATTACK_SWEEP, 0.7, 0.8)
      })
    },
    end: () => warriors.forEach(warrior => {
      level.sendParticles(ClassParticles.SOUL, warrior.stand.x, warrior.stand.y + 1, warrior.stand.z, 15, 0.3, 0.6, 0.3, 0.03)
      warrior.stand.discard()
    })
  })
  return true
}
const ArmPose = Java.loadClass('net.minecraft.core.Rotations')
const ARM_UP = new ArmPose(-40, 0, 0)
const ARM_DOWN = new ArmPose(-110, 0, 0)

// Called for everything that hurts anyone, before armor.
function hurtNearUltimate(victim, attacker, event) {
  if (classState.acts.length === 0 || event.source.is(ClassDamageTags.BYPASSES_INVULNERABILITY)) return
  if (attacker instanceof ClassServerPlayer) {
    let duel = actOf(attacker, 'holmgang')
    if (duel !== null && duel.rival === victim) event.setAmount(event.getAmount() * HOLMGANG.dealt)
  }
  if (!(victim instanceof ClassServerPlayer)) return
  const own = actOf(victim, 'holmgang')
  if (own !== null && attacker !== null && attacker !== own.rival && attacker !== victim) event.setAmount(event.getAmount() * HOLMGANG.taken)
  if (classState.acts.some(act => act.name === 'shield wall' && act.covers(victim) && (act.owner === victim || isFriend(act.owner, victim)))) event.setAmount(event.getAmount() * SHIELD_WALL.taken)
}

PlayerEvents.loggedOut(event => { delete classState.mercy[String(event.player.uuid)] })
