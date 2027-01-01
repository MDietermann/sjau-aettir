// The second abilities, one per class, on the key "Skill 1" (X). Every one is
// learned and improved in the class tree: b<place>_0 is the ability itself,
// b<place>_1 and b<place>_2 are its two upgrades.
const SECOND_WAIT = { // ticks from the key press until it is ready again
  guardian: 200, engineer: 240, ranger: 200, hive_commander: 240, cleric: 200, shapeshifter: 200, duelist: 160,
  runecaster: 100, illusionist: 360, voxelmancer: 280, rogue: 240, feastmaster: 400, berserker: 160, essencebound: 100
}
const BOSS_HEALTH = 100 // tricks and snares don't work on monsters with this much health

const RUSH = { far: 6, farther: 9, mostTicks: 40, speed: 0.6, damage: 4, push: 0.9, stunTicks: 20 }
const PLATE = { ticks: 400, longTicks: 800, size: 0.8, up: 1.35, push: 1.3, damage: 5 }
const SNARE = { ticks: 120, range: 2, holdTicks: 40, longHold: 80, damage: 4, back: 0.95, up: 0.45 }
const HONEY = { ticks: 120, longTicks: 200, range: 3, slow: 3, bait: 2, tag: 'modpack.honey_pot' }
const WARD = { ticks: 160, reach: 16, hearts: 1, moreHearts: 2 } // levels of Absorption, 4 health each, counted from 0
const WILD = { soonerWait: 150, howlRange: 10, howlTicks: 120, slamRange: 4, slamDamage: 6, diveReach: 20, diveTicks: 25, diveDamage: 8, heal: 6, moreHeal: 10, wilder: 1.5 }
const PARRY = { ticks: 20, damage: 8, moreDamage: 12, reach: 6 }
const RUNE_BOLT = { damage: 6, speed: 1.8, near: 2, slowTicks: 60, tag: 'modpack.rune_bolt' }
const TRICK = { ticks: 120, longTicks: 200, range: 8, sight: 12, betrayal: 1.5 }
const ICE_WALL = { ticks: 120, longTicks: 200, away: 2.5, width: 5, height: 3, damage: 3, slowTicks: 60 }
const STEP = { reach: 12, farReach: 20, strikeTicks: 60, strike: 1.4 }
const STEW = { ticks: 200, longTicks: 320, range: 5, every: 40, heal: 2 }
const AXE = { damage: 8, moreDamage: 12, speed: 0.9, reach: 16, pull: 0.9 }
const DRINK = { heal: 6, moreHeal: 10, ticks: 120 }

const SecondProjectile = Java.loadClass('net.minecraft.world.entity.projectile.Projectile')
const SecondItemParticle = Java.loadClass('net.minecraft.core.particles.ItemParticleOption')

const learned = (player, number) => {
  const own = classOf(player)
  return own !== null && hasSkill(player, 'b' + CLASS_SLOTS[own] + '_' + number)
}
const directionOf = player => {
  const turn = player.getYaw() * Math.PI / 180
  return { x: -Math.sin(turn), z: Math.cos(turn) }
}
function moveTo(entity, x, y, z) {
  entity.setDeltaMovement(new ClassVec(x, y, z))
  entity.hurtMarked = true // sends the movement to a player's own game
}
const tell = (player, text) => { player.displayClientMessage(Text.translate(text), true); return false }
const sound = (level, at, what, volume, pitch) => level.playSound(null, at.x, at.y, at.z, what, ClassSource.PLAYERS, volume, pitch)
function hurtFully(victim, source, damage) {
  victim.invulnerableTime = 0
  victim.attack(source, damage)
}

// Things that go on for a while after the key press. Each is a small object with
// its owner, a last tick, and what to do every tick and at the end. They all end
// when the owner dies, leaves, changes class or goes to another dimension.
// One owner has at most one of each name: a new one replaces the old one.
function startAct(player, name, ticks, act) {
  endAct(player, name)
  act.name = name
  act.owner = player
  act.id = String(player.uuid)
  act.level = player.level
  act.own = classOf(player)
  act.until = serverTime(player) + ticks
  classState.acts.push(act)
  return act
}
const actOf = (player, name) => classState.acts.filter(act => act.id === String(player.uuid) && act.name === name)[0] || null
function closeAct(act) {
  if (act.over) return
  act.over = true
  if (act.end) act.end()
}
function endAct(player, name) {
  const act = actOf(player, name)
  if (act === null) return
  classState.acts = classState.acts.filter(other => other !== act)
  closeAct(act)
}
ServerEvents.tick(event => {
  if (classState.acts.length === 0) return
  const now = event.server.getTickCount()
  // Acts can start or end others while they run, so look through a copy.
  classState.acts.slice().forEach(act => {
    if (act.over) return
    const owner = act.owner
    const going = now < act.until && owner.isAlive() && !owner.isRemoved() && owner.level === act.level && classOf(owner) === act.own
    try {
      if (!going || act.tick(now) === false) closeAct(act)
    } catch (error) { // one that fails must not stop the others
      console.error(act.name + ': ' + error)
      closeAct(act)
    }
  })
  classState.acts = classState.acts.filter(act => !act.over)
})

const SECOND_USE = {}

classState.second = player => {
  const own = classOf(player)
  if (own === null) return false
  if (masteryRank(player) < MASTERY.secondRank) return tell(player, 'Your second ability needs mastery rank 1. Your tasks are in the advancements (key L).')
  if (!learned(player, 0)) return tell(player, 'You learn your second ability in the class tree (K).')
  const wait = SECOND_USE[own](player)
  if (wait === false) return false
  waitAfterKey(player, 'second_ability', wait === true ? SECOND_WAIT[own] : wait)
  return true
}

const onFoot = player => player.getVehicle() === null || tell(player, 'You can\'t do that while you ride.')

// Guardian: Shield Rush
SECOND_USE.guardian = player => {
  if (!onFoot(player)) return false
  const way = directionOf(player)
  const hit = {}
  const from = player.position()
  const far = learned(player, 1) ? RUSH.farther : RUSH.far
  let last = 0, stuck = 0
  sound(player.level, player, ClassSounds.SHIELD_BLOCK, 1, 0.7)
  startAct(player, 'rush', RUSH.mostTicks, {
    tick: () => {
      // The player's own game does the moving, so look how far it got. It ends early at a wall.
      const now = player.position().subtract(from).horizontalDistance()
      stuck = now > last + 0.05 ? 0 : stuck + 1
      last = now
      if (now >= far || stuck > 8) {
        moveTo(player, way.x * 0.1, player.getDeltaMovement().y(), way.z * 0.1)
        return false
      }
      moveTo(player, way.x * RUSH.speed, Math.min(0, player.getDeltaMovement().y()), way.z * RUSH.speed)
      player.level.sendParticles(ClassParticles.CLOUD, player.x, player.y + 0.2, player.z, 2, 0.2, 0.1, 0.2, 0.01)
      player.level.getEntitiesOfClass(ClassLiving, player.getBoundingBox().inflate(0.9, 0.4, 0.9)).forEach(entity => {
        if (hit[String(entity.uuid)] || !isTarget(player, entity)) return
        hit[String(entity.uuid)] = true
        hurtFully(entity, player.level.damageSources().playerAttack(player), RUSH.damage)
        // To the side they already stand on.
        const side = (entity.x - player.x) * -way.z + (entity.z - player.z) * way.x >= 0 ? 1 : -1
        entity.knockback(RUSH.push, way.z * side - way.x * 0.4, -way.x * side - way.z * 0.4)
        if (learned(player, 2)) entity.potionEffects.add('minecraft:slowness', RUSH.stunTicks, 9, false, true)
        sound(player.level, entity, ClassSounds.SHIELD_BLOCK, 0.8, 1)
      })
    }
  })
  return true
}

// Engineer: Spring Plate
const plateShape = (size, y, high) => ({ translation: [-size / 2, y, -size / 2], left_rotation: [0.0, 0.0, 0.0, 1.0], scale: [size, high, size], right_rotation: [0.0, 0.0, 0.0, 1.0] })
SECOND_USE.engineer = player => {
  const way = directionOf(player)
  const eye = player.getEyePosition()
  const ahead = eye.add(way.x * 1.8, 0, way.z * 1.8)
  const free = clipBlocks(player.level, eye, ahead, player).getType() === VoxelHitType.MISS
  const at = floorBelow(player, free ? ahead : eye, 6)
  if (at === null) return tell(player, 'Your spring plate needs solid ground.')
  const level = player.level
  const parts = [
    spawnThing(level, 'minecraft:block_display', at.x(), at.y(), at.z(), { block_state: { Name: 'minecraft:piston', Properties: { facing: 'up' } }, transformation: plateShape(1.3, 0, 0.12) }),
    spawnThing(level, 'minecraft:block_display', at.x(), at.y(), at.z(), { block_state: { Name: 'minecraft:heavy_weighted_pressure_plate' }, transformation: plateShape(1.3, 0.12, 1.3) })
  ]
  const thrown = {}
  sound(level, { x: at.x(), y: at.y(), z: at.z() }, ClassSounds.PISTON_CONTRACT, 0.7, 1.3)
  startAct(player, 'plate', learned(player, 2) ? PLATE.longTicks : PLATE.ticks, {
    x: at.x(), y: at.y(), z: at.z(),
    tick: now => {
      const box = new ClassBox(at.x() - PLATE.size, at.y() - 0.1, at.z() - PLATE.size, at.x() + PLATE.size, at.y() + 0.5, at.z() + PLATE.size)
      level.getEntitiesOfClass(ClassLiving, box).forEach(entity => {
        const id = String(entity.uuid)
        if (thrown[id] > now) return
        const friend = entity instanceof ClassServerPlayer && !entity.isSpectator() && (entity === player || isFriend(player, entity))
        // Sneaking keeps you on the ground.
        if (friend ? entity.isShiftKeyDown() || !entity.onGround() : !isTarget(player, entity)) return
        thrown[id] = now + 20
        if (friend) {
          let move = entity.getDeltaMovement()
          moveTo(entity, move.x() * 1.5, PLATE.up, move.z() * 1.5)
          softLanding(entity)
        } else {
          let x = entity.x - at.x(), z = entity.z - at.z()
          let far = Math.sqrt(x * x + z * z)
          // One that stands right in the middle flies away from its owner.
          moveTo(entity, (far > 0.1 ? x / far : way.x) * PLATE.push, 0.55, (far > 0.1 ? z / far : way.z) * PLATE.push)
          if (learned(player, 1)) hurtFully(entity, level.damageSources().thrown(parts[0], player), PLATE.damage)
        }
        sound(level, { x: at.x(), y: at.y(), z: at.z() }, ClassSounds.PISTON_EXTEND, 0.8, 1.4)
        level.sendParticles(ClassParticles.CLOUD, at.x(), at.y() + 0.2, at.z(), 8, 0.3, 0.1, 0.3, 0.05)
      })
    },
    end: () => {
      level.sendParticles(ClassParticles.CLOUD, at.x(), at.y() + 0.2, at.z(), 8, 0.3, 0.1, 0.3, 0.02)
      parts.forEach(part => part.discard())
    }
  })
  return true
}
// The next landing doesn't hurt. The ground counts only a second later, because they still stand on it now.
const softLanding = player => { classState.landing[String(player.uuid)] = serverTime(player) + 20 }

// Ranger: Leap Back
SECOND_USE.ranger = player => {
  if (!onFoot(player)) return false
  const at = floorBelow(player, player.position().add(0, 0.3, 0), 3)
  const way = directionOf(player)
  const level = player.level
  moveTo(player, -way.x * SNARE.back, SNARE.up, -way.z * SNARE.back)
  sound(level, player, ClassSounds.CROSSBOW_LOADING_END, 1, 1.4)
  if (at === null) return true
  const web = spawnThing(level, 'minecraft:block_display', at.x(), at.y(), at.z(), { block_state: { Name: 'minecraft:cobweb' }, transformation: plateShape(2.6, 0.02, 0.35) })
  const caught = {}
  startAct(player, 'snare', SNARE.ticks, {
    tick: () => {
      livingNear(level, at.x(), at.y(), at.z(), SNARE.range).forEach(entity => {
        if (caught[String(entity.uuid)] || !isTarget(player, entity)) return
        caught[String(entity.uuid)] = true
        holdFast(entity, learned(player, 2) ? SNARE.longHold : SNARE.holdTicks)
        if (learned(player, 1)) hurtFully(entity, level.damageSources().thrown(web, player), SNARE.damage)
        sound(level, entity, ClassSounds.CROSSBOW_HIT, 0.8, 0.7)
      })
    },
    end: () => web.discard()
  })
  return true
}
// Slowness this strong stops walking, and the jump effect below zero stops jumping.
function holdFast(entity, ticks) {
  entity.potionEffects.add('minecraft:slowness', ticks, 9, false, true)
  entity.setDeltaMovement(new ClassVec(0, Math.min(0, entity.getDeltaMovement().y()), 0))
}

// A thrown thing that does its work in landSecond, where it hits.
function throwThing(player, item, tag, speed, arc, heavy) {
  const look = player.getLookAngle()
  const thing = player.level.createEntity('minecraft:snowball')
  thing.setItem(Item.of(item))
  thing.setPos(player.x, player.getEyeY() - 0.1, player.z)
  thing.setOwner(player)
  thing.setNoGravity(!heavy)
  thing.addTag(tag)
  thing.shoot(look.x(), look.y() + arc, look.z(), speed, 0)
  thing.spawn()
}

// Hive Commander: Honey Pot
SECOND_USE.hive_commander = player => {
  throwThing(player, 'minecraft:honey_bottle', HONEY.tag, 1.1, 0.08, true)
  sound(player.level, player, ClassSounds.SPLASH_POTION_THROW, 0.6, 0.7)
  return true
}
function spillHoney(player, at) {
  const level = player.level
  const floor = floorBelow(player, at.add(0, 0.3, 0), 6)
  if (floor === null) return
  // Three flat slabs look rounder than one.
  const puddle = [[5.4, 3.2, 0.05], [3.2, 5.4, 0.06], [4.5, 4.5, 0.07]].map(size => spawnThing(level, 'minecraft:block_display', floor.x(), floor.y(), floor.z(), {
    block_state: { Name: 'minecraft:honey_block' },
    transformation: { translation: [-size[0] / 2, 0.0, -size[1] / 2], left_rotation: [0.0, 0.0, 0.0, 1.0], scale: [size[0], size[2], size[1]], right_rotation: [0.0, 0.0, 0.0, 1.0] }
  }))
  sound(level, { x: floor.x(), y: floor.y(), z: floor.z() }, ClassSounds.HONEY_BLOCK_PLACE, 1.2, 0.8)
  startAct(player, 'honey', learned(player, 1) ? HONEY.longTicks : HONEY.ticks, {
    covers: entity => Math.abs(entity.y - floor.y()) < 1.5 && Math.pow(entity.x - floor.x(), 2) + Math.pow(entity.z - floor.z(), 2) <= HONEY.range * HONEY.range,
    tick: now => {
      if (now % 5 === 0) livingNear(level, floor.x(), floor.y(), floor.z(), HONEY.range).forEach(entity => {
        if (isTarget(player, entity)) entity.potionEffects.add('minecraft:slowness', 10, HONEY.slow, false, false)
      })
      if (now % 10 === 0) level.sendParticles(ClassParticles.FALLING_HONEY, floor.x(), floor.y() + 0.4, floor.z(), 4, 1.5, 0.2, 1.5, 0)
    },
    end: () => puddle.forEach(part => part.discard())
  })
}
// Sweet Bait: called for every sting of a commanded bee.
function stingInHoney(player, victim) {
  const honey = actOf(player, 'honey')
  return honey !== null && learned(player, 2) && honey.covers(victim) ? HONEY.bait : 1
}

// Cleric: Ward
SECOND_USE.cleric = player => {
  const eye = player.getEyePosition()
  const look = player.getLookAngle()
  let end = eye.add(look.scale(WARD.reach))
  const wall = clipBlocks(player.level, eye, end, player)
  if (wall.getType() !== VoxelHitType.MISS) end = wall.getLocation()
  const aimed = VoxelProjectiles.getEntityHitResult(player.level, player, eye, end, player.getBoundingBox().expandTowards(look.scale(WARD.reach)).inflate(1), entity => entity instanceof ClassServerPlayer && entity !== player && !entity.isSpectator() && isFriend(player, entity), 0.8)
  const warded = [aimed ? aimed.getEntity() : player]
  if (aimed && learned(player, 2)) warded.push(player)
  warded.forEach(friend => {
    abilityEffect(friend, 'minecraft:absorption', WARD.ticks, learned(player, 1) ? WARD.moreHearts : WARD.hearts)
    for (let i = 0; i < 24; i++) {
      let turn = i / 24 * Math.PI * 2
      player.level.sendParticles(ClassParticles.END_ROD, friend.x + Math.cos(turn) * 0.9, friend.y + 0.2 + i % 3 * 0.7, friend.z + Math.sin(turn) * 0.9, 1, 0, 0, 0, 0)
    }
    sound(player.level, friend, ClassSounds.BEACON_ACTIVATE, 0.7, 1.8)
  })
  return true
}

// The enemy closest to where the player looks. In flight nobody can aim exactly.
function nearestToAim(player, range) {
  const eye = player.getEyePosition()
  const look = player.getLookAngle()
  const straight = entity => entity.getBoundingBox().getCenter().subtract(eye).normalize().dot(look)
  return livingNear(player.level, player.x, player.y, player.z, range)
    .filter(entity => isTarget(player, entity) && straight(entity) > 0.8 && clipBlocks(player.level, eye, entity.getEyePosition(), player).getType() === VoxelHitType.MISS)
    .sort((a, b) => straight(b) - straight(a))[0] || null
}

// Shapeshifter: Wild Move, a different one for every form
SECOND_USE.shapeshifter = player => {
  const form = formOf(player)
  const level = player.level
  const power = learned(player, 2) ? WILD.wilder : 1
  if (form === 'wolf' || form === 'fenrir') {
    friendsNear(player, WILD.howlRange).forEach(friend => {
      friend.potionEffects.add('minecraft:speed', WILD.howlTicks, 1, true, true)
      if (learned(player, 2)) friend.potionEffects.add('minecraft:strength', WILD.howlTicks, 0, true, true)
    })
    sound(level, player, ClassSounds.WOLF_HOWL, 1.5, 1)
    level.sendParticles(ClassParticles.NOTE, player.x, player.y + 1.4, player.z, 8, 0.8, 0.4, 0.8, 1)
  } else if (form === 'bear') {
    livingNear(level, player.x, player.y, player.z, WILD.slamRange).forEach(entity => {
      if (!isTarget(player, entity)) return
      hurtFully(entity, level.damageSources().playerAttack(player), WILD.slamDamage * power)
      entity.knockback(0.8, player.x - entity.x, player.z - entity.z)
    })
    sound(level, player, ClassSounds.GENERIC_EXPLODE.value(), 0.6, 0.7)
    level.sendParticles(ClassParticles.CAMPFIRE_COSY_SMOKE, player.x, player.y + 0.2, player.z, 25, 2, 0.1, 2, 0.01)
  } else if (form === 'hawk') {
    let prey = aimedTarget(player, WILD.diveReach) || nearestToAim(player, WILD.diveReach)
    if (prey === null) return tell(player, 'Look at an enemy to dive at it.')
    sound(level, player, ClassSounds.PHANTOM_SWOOP, 1, 1.3)
    startAct(player, 'dive', WILD.diveTicks, {
      tick: () => {
        if (!prey.isAlive() || formOf(player) !== 'hawk') return false
        const way = prey.getBoundingBox().getCenter().subtract(player.position())
        if (way.length() < 2.2) {
          hurtFully(prey, level.damageSources().playerAttack(player), WILD.diveDamage * power)
          level.sendParticles(ClassParticles.CRIT, prey.x, prey.y + 1, prey.z, 12, 0.3, 0.4, 0.3, 0.2)
          // Up again, so that the hawk stays in the air.
          moveTo(player, way.x() * 0.1, 0.8, way.z() * 0.1)
          return false
        }
        let step = way.normalize().scale(1.1)
        moveTo(player, step.x(), step.y(), step.z())
      }
    })
  } else {
    if (player.health >= player.maxHealth) return tell(player, 'You are not hurt.')
    player.heal(learned(player, 2) ? WILD.moreHeal : WILD.heal)
    level.sendParticles(ClassParticles.HEART, player.x, player.y + 1.8, player.z, 5, 0.4, 0.3, 0.4, 0)
    sound(level, player, ClassSounds.AZALEA_LEAVES_PLACE, 1, 0.8)
  }
  return learned(player, 1) ? WILD.soonerWait : true
}

// Duelist: Parry
SECOND_USE.duelist = player => {
  startAct(player, 'parry', PARRY.ticks, {
    tick: () => { player.level.sendParticles(ClassParticles.CRIT, player.x, player.y + 1.1, player.z, 2, 0.4, 0.4, 0.4, 0) }
  })
  sound(player.level, player, ClassSounds.TRIDENT_RETURN, 1, 1.5)
  return true
}
// Called for everything that hurts anyone. True if the hit was parried.
function parryHit(victim, event) {
  const source = event.source
  if (!(victim instanceof ClassServerPlayer) || source.immediate === null || source.actual === victim || victim.invulnerableTime > 10) return false
  if (actOf(victim, 'parry') === null || source.is(ClassDamageTags.BYPASSES_INVULNERABILITY)) return false
  event.setCanceled(true)
  endAct(victim, 'parry')
  sound(victim.level, victim, ClassSounds.ANVIL_LAND, 0.4, 1.8)
  victim.level.sendParticles(ClassParticles.SWEEP_ATTACK, victim.x, victim.y + 1.1, victim.z, 1, 0, 0, 0, 0)
  if (learned(victim, 2)) readyNow(victim, 'duelist_dash')
  const attacker = source.actual
  if (!(attacker instanceof ClassLiving) || attacker.distanceToSqr(victim) > PARRY.reach * PARRY.reach || (attacker instanceof ClassServerPlayer && !isTarget(victim, attacker))) return true
  // A tick later, once this hit is over.
  victim.server.scheduleInTicks(1, () => {
    if (attacker.isAlive() && victim.isAlive()) hurtFully(attacker, victim.level.damageSources().playerAttack(victim), learned(victim, 1) ? PARRY.moreDamage : PARRY.damage)
  })
  return true
}

// Runecaster: Rune Bolt
SECOND_USE.runecaster = player => {
  throwThing(player, 'minecraft:amethyst_shard', RUNE_BOLT.tag, RUNE_BOLT.speed, 0, false)
  sound(player.level, player, ClassSounds.ILLUSIONER_CAST_SPELL, 0.7, 1.6)
  return true
}
function burstAt(player, at) {
  const runes = runesOf(player)
  const near = runes.filter(rune => at.distanceToSqr(new ClassVec(rune.x, rune.y, rune.z)) <= RUNE_BOLT.near * RUNE_BOLT.near)
  if (near.length === 0) return
  const going = learned(player, 1) ? runes : near
  classState.runes[String(player.uuid)] = runes.filter(rune => going.indexOf(rune) < 0)
  going.forEach(rune => burstRune(player, rune))
}

// Called for everything that a projectile hits, just before it does.
function landSecond(event) {
  const thing = event.getProjectile()
  const bolt = thing.getTags().contains(RUNE_BOLT.tag)
  if (!bolt && !thing.getTags().contains(HONEY.tag)) return
  const owner = thing.getOwner()
  const hit = event.getRayTraceResult()
  const victim = hit instanceof ClassEntityHit ? hit.getEntity() : null
  if (!(owner instanceof ClassServerPlayer) || (victim !== null && !(victim instanceof ClassLiving && isTarget(owner, victim)))) return event.setCanceled(true)
  thing.removeTag(bolt ? RUNE_BOLT.tag : HONEY.tag)
  if (!bolt) return spillHoney(owner, hit.getLocation())
  const at = hit.getLocation()
  thing.level.sendParticles(ClassParticles.WITCH, at.x(), at.y(), at.z(), 12, 0.2, 0.2, 0.2, 0.1)
  if (victim !== null) {
    hurtFully(victim, thing.level.damageSources().indirectMagic(thing, owner), RUNE_BOLT.damage)
    if (learned(owner, 2)) victim.potionEffects.add('minecraft:slowness', RUNE_BOLT.slowTicks, 1, false, true)
  }
  burstAt(owner, at)
}

// Illusionist: Mind Trick
SECOND_USE.illusionist = player => {
  const level = player.level
  const fooled = livingNear(level, player.x, player.y, player.z, TRICK.range).filter(mob => mob instanceof ClassMob && mob instanceof ClassEnemy && mob.maxHealth < BOSS_HEALTH && isThreat(player, mob))
  if (fooled.length === 0) return tell(player, 'There is no one here to trick.')
  endAct(player, 'trick')
  const foeOf = {}
  const aim = () => fooled.forEach(mob => {
    if (!mob.isAlive()) return
    const id = String(mob.uuid)
    if (!foeOf[id] || !foeOf[id].isAlive()) {
      foeOf[id] = livingNear(level, mob.x, mob.y, mob.z, TRICK.sight).filter(other => other !== mob && other instanceof ClassEnemy && other instanceof ClassMob).sort((a, b) => a.distanceToSqr(mob) - b.distanceToSqr(mob))[0] || null
      classState.tricked[id] = { foe: foeOf[id], betrayal: learned(player, 2) }
    }
    if (mob.getTarget() !== foeOf[id]) mob.setTarget(foeOf[id])
    level.sendParticles(ClassParticles.WITCH, mob.x, mob.getEyeY() + 0.5, mob.z, 2, 0.2, 0.1, 0.2, 0)
  })
  startAct(player, 'trick', learned(player, 1) ? TRICK.longTicks : TRICK.ticks, {
    tick: now => { if (now % 5 === 0) aim() },
    end: () => fooled.forEach(mob => {
      delete classState.tricked[String(mob.uuid)]
      if (mob.isAlive()) mob.setTarget(null)
    })
  })
  aim()
  sound(level, player, ClassSounds.ILLUSIONER_PREPARE_BLINDNESS, 1, 1.2)
  return true
}
// True if a tricked monster has to leave this target alone.
const keepsTricked = (mob, target) => {
  const trick = classState.tricked[String(mob.uuid)]
  return trick !== undefined && trick.foe !== target
}
// Called for everything that hurts anyone.
function hitWhileTricked(attacker, event) {
  const trick = attacker === null ? undefined : classState.tricked[String(attacker.uuid)]
  if (trick && trick.betrayal && event.entity instanceof ClassEnemy) event.setAmount(event.getAmount() * TRICK.betrayal)
}

// Voxelmancer: Ice Wall. It stands along the blocks, so it can have the size of a plain box.
SECOND_USE.voxelmancer = player => {
  const orbit = voxelState.orbits[String(player.uuid)]
  if (!orbit || orbit.cubes.length === 0) return tell(player, 'You need at least one cube for a wall.')
  const way = directionOf(player)
  const alongX = Math.abs(way.z) > Math.abs(way.x) // which way the wall runs
  const front = alongX ? Math.sign(way.z) : Math.sign(way.x)
  const level = player.level
  const x = player.x + (alongX ? 0 : front * ICE_WALL.away), y = player.y, z = player.z + (alongX ? front * ICE_WALL.away : 0)
  const half = ICE_WALL.width / 2
  const box = alongX ? new ClassBox(x - half, y, z - 0.4, x + half, y + ICE_WALL.height, z + 0.4) : new ClassBox(x - 0.4, y, z - half, x + 0.4, y + ICE_WALL.height, z + half)
  orbit.cubes.forEach(cube => {
    voxelBurst(level, cube.entity.x, player.y + 1, cube.entity.z, cube.state)
    cube.entity.discard()
  })
  orbit.cubes = []
  orbit.grow = 0
  orbit.sync = 3
  const blocks = []
  for (let i = 0; i < ICE_WALL.width; i++) {
    for (let high = 0; high < ICE_WALL.height; high++) {
      let side = i - (ICE_WALL.width - 1) / 2
      blocks.push(spawnThing(level, 'minecraft:block_display', x + (alongX ? side : 0), y + high, z + (alongX ? 0 : side), {
        block_state: { Name: (i * 2 + high) % 5 === 0 ? 'minecraft:packed_ice' : 'minecraft:ice' }, transformation: plateShape(0.94, 0.03, 0.94)
      }))
    }
  }
  sound(level, { x: x, y: y, z: z }, ClassSounds.GLASS_PLACE, 1.2, 0.6)
  const bitten = {}
  startAct(player, 'wall', learned(player, 1) ? ICE_WALL.longTicks : ICE_WALL.ticks, {
    box: box,
    tick: () => {
      level.getEntitiesOfClass(SecondProjectile, box.inflate(4)).forEach(shot => {
        const shooter = shot.getOwner()
        if (shot.isRemoved() || shooter === player || (shooter instanceof ClassServerPlayer && isFriend(player, shooter))) return
        const from = shot.position()
        if (!box.contains(from) && !box.clip(from, from.add(shot.getDeltaMovement())).isPresent()) return
        if (shot.onGround() || shot.getDeltaMovement().length() < 0.05) return
        level.sendParticles(ClassParticles.ITEM_SNOWBALL, shot.x, shot.y, shot.z, 10, 0.2, 0.2, 0.2, 0.05)
        sound(level, shot, ClassSounds.GLASS_HIT, 1, 0.8)
        shot.discard()
      })
      level.getEntitiesOfClass(ClassLiving, box.inflate(0.1)).forEach(entity => {
        if (!isTarget(player, entity)) return
        const away = (alongX ? entity.z - z : entity.x - x) >= 0 ? 1 : -1
        const move = entity.getDeltaMovement()
        moveTo(entity, alongX ? move.x() : away * 0.35, move.y(), alongX ? away * 0.35 : move.z())
        if (!learned(player, 2) || bitten[String(entity.uuid)]) return
        bitten[String(entity.uuid)] = true
        hurtFully(entity, level.damageSources().indirectMagic(player, player), ICE_WALL.damage)
        entity.potionEffects.add('minecraft:slowness', ICE_WALL.slowTicks, 1, false, true)
      })
    },
    end: () => {
      blocks.forEach(block => {
        level.sendParticles(ClassParticles.ITEM_SNOWBALL, block.x, block.y + 0.5, block.z, 5, 0.3, 0.3, 0.3, 0.02)
        block.discard()
      })
      sound(level, { x: x, y: y, z: z }, ClassSounds.GLASS_BREAK, 0.8, 0.8)
    }
  })
  return true
}

// Rogue: Shadow Step
SECOND_USE.rogue = player => {
  if (!onFoot(player)) return false
  const victim = aimedTarget(player, learned(player, 1) ? STEP.farReach : STEP.reach)
  if (victim === null) return tell(player, 'Look at an enemy to step behind it.')
  const level = player.level
  const turn = victim.getYHeadRot() * Math.PI / 180
  const far = victim.getBbWidth() / 2 + 0.9
  // Right behind it, else to its sides, else on the side the player comes from.
  const spot = [Math.PI, Math.PI * 0.7, Math.PI * 1.3, Math.PI / 2, Math.PI * 1.5, 0].map(angle => ({ x: victim.x - Math.sin(turn + angle) * far, y: victim.y, z: victim.z + Math.cos(turn + angle) * far }))
    .filter(at => level.noCollision(new ClassBox(at.x - 0.3, at.y + 0.1, at.z - 0.3, at.x + 0.3, at.y + 1.8, at.z + 0.3)))
    .filter(at => clipBlocks(level, victim.getEyePosition(), new ClassVec(at.x, at.y + 1, at.z), player).getType() === VoxelHitType.MISS)[0]
  if (!spot) return tell(player, 'There is no room behind it.')
  level.sendParticles(ClassParticles.LARGE_SMOKE, player.x, player.y + 1, player.z, 20, 0.3, 0.6, 0.3, 0.02)
  const yaw = Math.atan2(-(victim.x - spot.x), victim.z - spot.z) * 180 / Math.PI
  player.connection.teleport(spot.x, spot.y, spot.z, yaw, 10)
  level.sendParticles(ClassParticles.LARGE_SMOKE, spot.x, spot.y + 1, spot.z, 20, 0.3, 0.6, 0.3, 0.02)
  sound(level, spot, ClassSounds.ENDERMAN_TELEPORT, 0.5, 0.6)
  if (learned(player, 2)) startAct(player, 'cold blade', STEP.strikeTicks, { tick: () => {} })
  return true
}
// Called for every hit a player lands.
function hitAfterStep(player, event) {
  if (event.source.immediate !== player || event.entity.invulnerableTime > 10 || actOf(player, 'cold blade') === null) return
  endAct(player, 'cold blade')
  event.setAmount(event.getAmount() * STEP.strike)
}

// Feastmaster: Stew Pot
SECOND_USE.feastmaster = player => {
  const at = floorBelow(player, player.position().add(0, 0.5, 0), 4)
  if (at === null) return tell(player, 'Your pot needs solid ground.')
  const way = directionOf(player)
  const level = player.level
  const x = at.x() + way.x, y = at.y(), z = at.z() + way.z
  const parts = [
    spawnThing(level, 'minecraft:block_display', x, y, z, { block_state: { Name: 'minecraft:campfire', Properties: { lit: 'true' } }, transformation: plateShape(0.9, 0, 0.7) }),
    spawnThing(level, 'minecraft:block_display', x, y, z, { block_state: { Name: 'farmersdelight:cooking_pot' }, transformation: plateShape(1, 0.4, 1) })
  ]
  const began = serverTime(player)
  sound(level, { x: x, y: y, z: z }, ClassSounds.LANTERN_PLACE, 1, 0.7)
  startAct(player, 'stew', (learned(player, 1) ? STEW.longTicks : STEW.ticks) + 1, {
    tick: now => {
      if (now % 8 === 0) level.sendParticles(ClassParticles.CAMPFIRE_COSY_SMOKE, x, y + 1.1, z, 1, 0.1, 0.1, 0.1, 0.005)
      if (now === began || (now - began) % STEW.every !== 0) return
      const pot = new ClassVec(x, y, z)
      listOf(level.players).forEach(friend => {
        if (!friend.isAlive() || friend.isSpectator() || friend.distanceToSqr(pot) > STEW.range * STEW.range || (friend !== player && !isFriend(player, friend))) return
        friend.heal(STEW.heal)
        if (learned(player, 2)) friend.potionEffects.add('minecraft:resistance', STEW.every + 10, 0, true, true)
        level.sendParticles(ClassParticles.HEART, friend.x, friend.y + 1.8, friend.z, 2, 0.3, 0.2, 0.3, 0)
      })
      sound(level, { x: x, y: y, z: z }, ClassSounds.BUBBLE_COLUMN_BUBBLE_POP, 1, 0.8)
    },
    end: () => parts.forEach(part => part.discard())
  })
  return true
}

// Berserker: Axe Throw
SECOND_USE.berserker = player => {
  const level = player.level
  const held = player.getMainHandItem()
  const shown = held.hasTag('minecraft:axes') ? String(held.id) : 'minecraft:iron_axe'
  let way = player.getLookAngle()
  const start = player.getEyePosition().add(way.scale(0.6))
  const axe = spawnThing(level, 'minecraft:item_display', start.x(), start.y(), start.z(), { item: { id: shown, count: 1 }, item_display: 'fixed', teleport_duration: 1, transformation: { translation: [0.0, 0.0, 0.0], left_rotation: [0.0, 0.70710678, 0.0, 0.70710678], scale: [1.0, 1.0, 1.0], right_rotation: [0.0, 0.0, 0.0, 1.0] } })
  axe.setYaw(player.getYaw())
  const hit = {}
  let flown = 0, back = false
  sound(level, player, ClassSounds.TRIDENT_THROW.value(), 1, 0.8)
  startAct(player, 'axe', 80, {
    tick: now => {
      const from = axe.position()
      const home = player.getEyePosition().subtract(from)
      if (back) {
        if (home.length() < 1.2) {
          sound(level, player, ClassSounds.ITEM_PICKUP, 0.6, 0.8)
          return false
        }
        way = home.normalize()
      }
      let to = from.add(way.scale(AXE.speed))
      if (!back) {
        let wall = clipBlocks(level, from, to, player)
        flown += AXE.speed
        if (wall.getType() !== VoxelHitType.MISS) {
          to = from
          back = true
          sound(level, axe, ClassSounds.TRIDENT_HIT_GROUND, 0.7, 1.2)
        } else if (flown >= AXE.reach) back = true
      }
      axe.setPos(to.x(), to.y(), to.z())
      axe.setPitch((now * 40) % 360 - 180)
      level.getEntitiesOfClass(ClassLiving, new ClassBox(from.x(), from.y(), from.z(), to.x(), to.y(), to.z()).inflate(0.5)).forEach(entity => {
        if (hit[String(entity.uuid)] || !isTarget(player, entity) || (back && !inRage(player))) return
        hit[String(entity.uuid)] = true
        hurtFully(entity, level.damageSources().thrown(axe, player), learned(player, 1) ? AXE.moreDamage : AXE.damage)
        sound(level, entity, ClassSounds.PLAYER_ATTACK_CRIT, 1, 0.8)
        if (learned(player, 2)) {
          let pull = player.position().subtract(entity.position()).normalize()
          moveTo(entity, pull.x() * AXE.pull, 0.3, pull.z() * AXE.pull)
        }
        if (!inRage(player)) back = true
      })
    },
    end: () => axe.discard()
  })
  return true
}

// Essencebound: Drink Essence
SECOND_USE.essencebound = player => {
  const tier = essenceTier(player)
  if (tier === 0) return tell(player, 'You need at least one tier of essence.')
  const charge = classState.essence[String(player.uuid)]
  charge.kills = Math.max(0, charge.kills - killsPerTier(player))
  if (charge.kills <= 0) delete classState.essence[String(player.uuid)]
  player.heal(learned(player, 1) ? DRINK.moreHeal : DRINK.heal)
  abilityEffect(player, 'minecraft:strength', DRINK.ticks, 0)
  if (learned(player, 2)) abilityEffect(player, 'minecraft:resistance', DRINK.ticks, 0)
  player.level.sendParticles(essenceDust(tier), player.x, player.y + 1, player.z, 30, 0.4, 0.7, 0.4, 0)
  sound(player.level, player, ClassSounds.GENERIC_DRINK, 1, 0.8)
  showEssence(player)
  return true
}
