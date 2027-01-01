// The Voxelmancer class (Voxel origin only). Cubes orbit the player, each one
// blocks an attack, and the Class Skill key throws them all.
//
// The orbiting cubes are block displays that ride the player, so they keep up
// at any speed. Riding entities are never saved with the world.
const VOXEL = {
  maxCubes: 6,
  growTicks: 60,      // one new cube every 3 seconds
  size: 0.28,
  radius: 1.25,
  turnTicks: 90,      // one full orbit
  stepTicks: 5,       // the game client animates between these updates
  height: -0.75,      // measured from the top of the head
  range: 32,
  speed: 1.4,         // blocks per tick
  damage: 3,          // per cube
  tag: 'modpack.voxel_cube'
}

const VoxelOrigins = Java.loadClass('com.cyberday1.neoorigins.api.NeoOriginsAPI')
const VoxelVec = Java.loadClass('net.minecraft.world.phys.Vec3')
const VoxelClip = Java.loadClass('net.minecraft.world.level.ClipContext')
const VoxelClipBlock = Java.loadClass('net.minecraft.world.level.ClipContext$Block')
const VoxelClipFluid = Java.loadClass('net.minecraft.world.level.ClipContext$Fluid')
const VoxelHitType = Java.loadClass('net.minecraft.world.phys.HitResult$Type')
const VoxelProjectiles = Java.loadClass('net.minecraft.world.entity.projectile.ProjectileUtil')
const VoxelArrow = Java.loadClass('net.minecraft.world.entity.projectile.AbstractArrow')
const VoxelLiving = Java.loadClass('net.minecraft.world.entity.LivingEntity')
const VoxelPlayer = Java.loadClass('net.minecraft.world.entity.player.Player')
const VoxelTamed = Java.loadClass('net.minecraft.world.entity.OwnableEntity')
const VoxelPassengers = Java.loadClass('net.minecraft.network.protocol.game.ClientboundSetPassengersPacket')
const VoxelParticle = Java.loadClass('net.minecraft.core.particles.BlockParticleOption')
const VoxelParticles = Java.loadClass('net.minecraft.core.particles.ParticleTypes')
const VoxelSounds = Java.loadClass('net.minecraft.sounds.SoundEvents')
const VoxelSoundSource = Java.loadClass('net.minecraft.sounds.SoundSource')
const VoxelBuiltIn = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries')

// Made in startup_scripts/voxelmancer_power.js, so that /reload doesn't lose
// track of cubes.
const voxelState = global.voxelmancer

const voxelHas = (player, layer, id) => {
  let current = VoxelOrigins.getOrigin(player, 'neoorigins:' + layer)
  return current.isPresent() && String(current.get()) === 'modpack:' + id
}
const isVoxelmancer = player => voxelHas(player, 'origin', 'voxel') && voxelHas(player, 'class', 'voxelmancer')
const orbitOf = player => {
  let id = String(player.uuid)
  if (!voxelState.orbits[id]) voxelState.orbits[id] = { cubes: [], grow: 0 }
  return voxelState.orbits[id]
}

// What the class tree changes. hasSkill and countSkills are in the other scripts.
const cubeLimit = player => VOXEL.maxCubes + (hasSkill(player, 'p9_0') ? 1 : 0)
const cubeGrowth = player => (hasSkill(player, 'p9_1') ? 45 : VOXEL.growTicks) * (1 - 0.05 * countSkills(player, ['q9_01', 'q9_11']))
const cubeDamage = player => (VOXEL.damage + (hasSkill(player, 'p9_2') ? 1 : 0)) * (1 + 0.1 * countSkills(player, ['q9_00', 'q9_10']))

function removeOrbit(player) {
  let id = String(player.uuid)
  let orbit = voxelState.orbits[id]
  if (!orbit) return
  orbit.cubes.forEach(cube => cube.entity.discard())
  delete voxelState.orbits[id]
}

// New cubes look like the block the player stands on.
function groundBlock(player) {
  let level = player.level
  let at = player.blockPosition().below()
  let state = level.getBlockState(at)
  return state.isCollisionShapeFullBlock(level, at) ? state : Block.getBlock('minecraft:amethyst_block').defaultBlockState()
}

function makeCube(level, x, y, z, state, transformation, extra) {
  let entity = level.createEntity('minecraft:block_display')
  entity.setPos(x, y, z)
  let nbt = { block_state: { Name: String(VoxelBuiltIn.BLOCK.getKey(state.getBlock())) }, transformation: transformation }
  Object.keys(extra).forEach(key => nbt[key] = extra[key])
  entity.mergeNbt(nbt)
  entity.spawn()
  // Tagged after spawning: a cube that arrives with the tag was left behind in
  // a saved chunk, and is refused below.
  entity.addTag(VOXEL.tag)
  return entity
}

const cubeShape = (x, y, z, turn, size) => {
  // Turning happens around a corner, so move the cube back by its turned half.
  let half = size / 2
  let cos = Math.cos(turn)
  let sin = Math.sin(turn)
  return {
    translation: [x - half * (cos + sin), y - half, z - half * (cos - sin)],
    left_rotation: [0.0, Math.sin(turn / 2), 0.0, Math.cos(turn / 2)],
    scale: [size, size, size],
    right_rotation: [0.0, 0.0, 0.0, 1.0]
  }
}

// Where cube number i of n is on the orbit at a given time.
function orbitSpot(time, i, n) {
  let angle = (time % VOXEL.turnTicks) / VOXEL.turnTicks * Math.PI * 2 + i / n * Math.PI * 2
  return {
    x: Math.cos(angle) * VOXEL.radius,
    y: VOXEL.height + Math.sin(angle * 2 + i) * 0.12,
    z: Math.sin(angle) * VOXEL.radius,
    turn: -angle
  }
}

function voxelBurst(level, x, y, z, state) {
  level.sendParticles(new VoxelParticle(VoxelParticles.BLOCK, state), x, y, z, 14, 0.12, 0.12, 0.12, 0.05)
  level.playSound(null, x, y, z, state.getSoundType().getBreakSound(), VoxelSoundSource.PLAYERS, 0.7, 1.4)
}

PlayerEvents.tick(event => {
  let player = event.player
  if (player.level.isClientSide()) return
  if (!player.isAlive() || player.isSpectator() || !isVoxelmancer(player)) return removeOrbit(player)

  let orbit = orbitOf(player)
  let time = player.level.time
  let before = orbit.cubes.length
  // Changing dimension or some teleports drop the cubes. They grow back.
  orbit.cubes = orbit.cubes.filter(cube => {
    if (!cube.entity.isRemoved() && cube.entity.getVehicle() === player && cube.entity.level === player.level) return true
    cube.entity.discard()
    return false
  })
  let changed = orbit.cubes.length !== before

  if (orbit.cubes.length >= cubeLimit(player)) orbit.grow = 0
  else if (++orbit.grow >= cubeGrowth(player)) {
    orbit.grow = 0
    let state = groundBlock(player)
    let spot = orbitSpot(time, orbit.cubes.length, orbit.cubes.length + 1)
    let entity = makeCube(player.level, player.x, player.y + player.bbHeight, player.z, state, cubeShape(spot.x, spot.y, spot.z, spot.turn, 0.01), {})
    entity.startRiding(player, true)
    orbit.cubes.push({ entity: entity, state: state })
    changed = true
  }

  // The game tells everyone else who rides a player, but not that player.
  if (changed) orbit.sync = 3
  if (orbit.sync > 0 && --orbit.sync === 0) player.connection.send(new VoxelPassengers(player))

  if (time % VOXEL.stepTicks === 0) {
    orbit.cubes.forEach((cube, i) => {
      let spot = orbitSpot(time + VOXEL.stepTicks, i, orbit.cubes.length)
      cube.entity.mergeNbt({
        transformation: cubeShape(spot.x, spot.y, spot.z, spot.turn, VOXEL.size),
        start_interpolation: 0,
        interpolation_duration: VOXEL.stepTicks
      })
    })
  }
})

// A cube takes any attack or projectile. Falling, fire, hunger and the like
// still hurt, and a raised shield is used first. Called for every hit on a
// player before anything else happens, so a blocked hit doesn't push you either.
voxelState.blockHit = event => {
  let player = event.entity
  let orbit = voxelState.orbits[String(player.uuid)]
  if (!orbit || orbit.cubes.length === 0) return
  let source = event.source
  if (source.immediate === null || source.actual === player) return
  if (player.invulnerableTime > 10 || player.isDamageSourceBlocked(source)) return

  let cube = orbit.cubes.pop()
  cube.entity.discard()
  orbit.sync = 3
  let from = source.immediate
  let dx = from.x - player.x
  let dz = from.z - player.z
  let far = Math.max(0.01, Math.sqrt(dx * dx + dz * dz))
  voxelBurst(player.level, player.x + dx / far * 0.8, player.y + 1.1, player.z + dz / far * 0.8, cube.state)
  event.setCanceled(true)
  if (from instanceof VoxelArrow && source.actual && hasSkill(player, 'p9_3')) returnArrow(player, from, source.actual)
}

// "Return to Sender". The arrow bounces off first, so it is sent back a tick later.
function returnArrow(player, arrow, shooter) {
  player.server.scheduleInTicks(1, () => {
    if (arrow.isRemoved() || !shooter.isAlive() || arrow.level !== shooter.level) return
    arrow.setOwner(player)
    let way = shooter.getEyePosition().subtract(arrow.position())
    arrow.shoot(way.x(), way.y() + way.horizontalDistance() * 0.1, way.z(), 1.6, 1)
  })
}

const canVoxelHit = (owner, entity) => {
  if (entity === owner || !(entity instanceof VoxelLiving) || !entity.isAlive() || entity.isSpectator()) return false
  if (owner.getTeam() && owner.getTeam().isAlliedTo(entity.getTeam())) return false
  if (entity instanceof VoxelTamed && String(entity.getOwnerUUID()) === String(owner.uuid)) return false
  return !(entity instanceof VoxelPlayer) || owner.canHarmPlayer(entity)
}

function clipBlocks(level, from, to, entity) {
  return level.clip(new VoxelClip(from, to, VoxelClipBlock.COLLIDER, VoxelClipFluid.NONE, entity))
}

voxelState.throwCubes = player => {
  let orbit = voxelState.orbits[String(player.uuid)]
  if (!orbit || orbit.cubes.length === 0) return false

  let level = player.level
  let eye = player.getEyePosition()
  let look = player.getLookAngle()
  let end = eye.add(look.scale(VOXEL.range))
  let wall = clipBlocks(level, eye, end, player)
  if (wall.getType() !== VoxelHitType.MISS) end = wall.getLocation()
  let area = player.getBoundingBox().expandTowards(look.scale(VOXEL.range)).inflate(1)
  let aimed = VoxelProjectiles.getEntityHitResult(level, player, eye, end, area, entity => canVoxelHit(player, entity), 0.6)
  let target = aimed ? aimed.getEntity() : null

  let time = level.time
  let damage = cubeDamage(player)
  orbit.cubes.forEach((cube, i) => {
    let spot = orbitSpot(time, i, orbit.cubes.length)
    cube.entity.discard()
    let x = player.x + spot.x
    let y = player.y + player.bbHeight + spot.y
    let z = player.z + spot.z
    let entity = makeCube(level, x, y, z, cube.state, cubeShape(0, 0, 0, spot.turn, VOXEL.size), { teleport_duration: 1 })
    voxelState.flying.push({
      entity: entity, state: cube.state, owner: player, target: target, damage: damage,
      dir: end.subtract(new VoxelVec(x, y, z)).normalize(), wait: i * 2, age: 0
    })
  })
  orbit.cubes = []
  orbit.grow = 0
  orbit.sync = 3
  level.playSound(null, player.x, player.y + 1, player.z, VoxelSounds.BREEZE_SHOOT, VoxelSoundSource.PLAYERS, 0.6, 1.3)
  return true
}

// Moves one thrown cube. Returns false once it is gone.
function flyCube(cube) {
  let entity = cube.entity
  if (entity.isRemoved()) return false
  if (cube.wait-- > 0) return true
  let level = entity.level
  let from = entity.position()
  if (cube.target && cube.target.isAlive() && cube.target.level === level) {
    cube.dir = cube.target.getBoundingBox().getCenter().subtract(from).normalize()
  }
  let to = from.add(cube.dir.scale(VOXEL.speed))
  let wall = clipBlocks(level, from, to, entity)
  let stopped = wall.getType() !== VoxelHitType.MISS
  if (stopped) to = wall.getLocation()

  let area = entity.getBoundingBox().expandTowards(to.subtract(from)).inflate(1)
  let hit = VoxelProjectiles.getEntityHitResult(level, entity, from, to, area, other => canVoxelHit(cube.owner, other), 0.3)
  if (hit) {
    let victim = hit.getEntity()
    victim.invulnerableTime = 0 // or only the first cube of a throw would count
    victim.attack(level.damageSources().thrown(entity, cube.owner), cube.damage)
    to = hit.getLocation()
  }
  if (hit || stopped || ++cube.age * VOXEL.speed > VOXEL.range) {
    voxelBurst(level, to.x(), to.y(), to.z(), cube.state)
    entity.discard()
    return false
  }
  entity.setPos(to.x(), to.y(), to.z())
  return true
}

ServerEvents.tick(event => {
  if (voxelState.flying.length > 0) voxelState.flying = voxelState.flying.filter(flyCube)
})

PlayerEvents.loggedOut(event => removeOrbit(event.player))

EntityEvents.spawned('minecraft:block_display', event => {
  if (event.entity.getTags().contains(VOXEL.tag)) event.cancel()
})
