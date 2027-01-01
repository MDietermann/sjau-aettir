// The Lokaburr (Voxel) between the worlds: an island of their own in Ginnungagap,
// jumps and rifts to other worlds, and bending the world around them.
// Loaded after the class_*.js files, which have most of the helpers.
// Everything that must last is in the world's KubeJS data, under modpack_walkers
// and modpack_pocket_<player>. Never remove the dimension: players keep things there.
const WALK = {
  chargeTicks: 60, moveLimit: 0.7,
  homeWait: 1200, stepWait: 6000, riftWait: 1200, riftLevels: 3, riftTicks: 200, riftSize: 1.1,
  emergencyMs: 20 * 60 * 1000, emergencyHealth: 4,
  dizzyTicks: 200, fightTicks: 300, bossNear: 24, bossHunt: 64,
  sizes: [16, 32, 64, 96], floor: 99, top: 220, fallBelow: 40, outside: 24,
  banishReach: 16, banishTicks: 100, banishDamage: 6, banishWait: 400,
  bubbleTicks: 200, bubbleRange: 8, bubbleWait: 600,
  blocksPerTick: 2500
}
const HOME = 'modpack:ginnungagap'
const ISLES = { x: 200000, z: 200000, apart: 1024, columns: 64 } // far out, because kingdoms' claims count in every dimension
const walk = global.worldWalker

const WalkTransition = Java.loadClass('net.minecraft.world.level.portal.DimensionTransition')
const WalkTicket = Java.loadClass('net.minecraft.server.level.TicketType')
const WalkChunk = Java.loadClass('net.minecraft.world.level.ChunkPos')
const WalkHeights = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types')
const WalkBreak = Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$BreakEvent')
const WalkClaims = Java.loadClass('com.talhanation.recruits.ClaimEvents')
const WalkStack = Java.loadClass('net.minecraft.world.item.ItemStack')
const WalkContainer = Java.loadClass('net.minecraft.world.SimpleContainer')
const WalkMenu = Java.loadClass('net.minecraft.world.inventory.ChestMenu')
const WalkProvider = Java.loadClass('net.minecraft.world.SimpleMenuProvider')
const WalkTag = Java.loadClass('net.minecraft.nbt.CompoundTag')
const WalkBorder = Java.loadClass('net.minecraft.network.protocol.game.ClientboundInitializeBorderPacket')
const WalkBucket = Java.loadClass('net.minecraft.world.item.BucketItem')
const WalkAnimal = Java.loadClass('net.minecraft.world.entity.animal.Animal')
const WalkUuid = Java.loadClass('java.util.UUID')
const WalkProfile = Java.loadClass('net.minecraft.world.item.component.ResolvableProfile')
const WalkComponents = Java.loadClass('net.minecraft.core.component.DataComponents')
const WalkFell = Java.loadClass('net.minecraft.world.damagesource.DamageTypes')

const idOf = entity => String(entity.uuid)
const worldOf = entity => String(entity.level.dimension)
const isWalker = player => treeName(player) === 'voxel'
const isBuilder = player => player.isCreative() && player.hasPermissions(2) // operators may look after islands

// ---- What is remembered ----
let walkers = null
function saveWalkers(server) { server.persistentData.putString('modpack_walkers', JSON.stringify(walkers)) }
function remembered(server) {
  if (walkers === null) {
    const text = String(server.persistentData.getString('modpack_walkers'))
    walkers = text === '' ? { next: 0, players: {}, isles: [] } : JSON.parse(text)
  }
  return walkers
}
function memoryOf(player) {
  const all = remembered(player.server), id = idOf(player)
  if (!all.players[id]) all.players[id] = { worlds: {} }
  all.players[id].name = String(player.username)
  return all.players[id]
}
ServerEvents.loaded(event => { walkers = null; remembered(event.server) })

function levelOf(server, name) {
  let found = null
  server.getAllLevels().forEach(level => { if (String(level.dimension) === name) found = level })
  return found
}

// ---- Waits. Not on the key itself, which must open the menu and lead home at any time ----
function readyFor(player, what) {
  const left = (walk.waits[idOf(player) + what] || 0) - serverTime(player)
  if (left <= 0) return true
  player.displayClientMessage(Text.translate('Ready again in %s seconds.', String(Math.ceil(left / 20))), true)
  return false
}
const waitFor = (player, what, ticks) => { walk.waits[idOf(player) + what] = serverTime(player) + ticks }

// ---- Islands ----
const isleMiddle = number => ({ x: ISLES.x + number % ISLES.columns * ISLES.apart, z: ISLES.z + Math.floor(number / ISLES.columns) * ISLES.apart })
// The island whose square of the void this is: its number, or -1.
function isleAt(server, x, z) {
  const column = Math.round((x - ISLES.x) / ISLES.apart), row = Math.round((z - ISLES.z) / ISLES.apart)
  const number = row * ISLES.columns + column
  return column < 0 || row < 0 || column >= ISLES.columns || number >= remembered(server).isles.length ? -1 : number
}
const ownerAt = (server, x, z) => { const number = isleAt(server, x, z); return number < 0 ? null : remembered(server).isles[number] }
const wantedSize = player => WALK.sizes[hasSkill(player, 'endless_shore') ? 3 : hasSkill(player, 'wide_island') ? 2 : hasSkill(player, 'world_pocket') ? 1 : 0]

// What an island is made of, from the top down. The last one goes on below.
const STYLES = {
  tree: { name: 'World Tree', icon: 'minecraft:oak_sapling', blocks: ['minecraft:grass_block', 'minecraft:dirt', 'minecraft:dirt', 'minecraft:rooted_dirt', 'minecraft:stone'] },
  ice: { name: 'Ice of Niflheim', icon: 'minecraft:packed_ice', blocks: ['minecraft:snow_block', 'minecraft:snow_block', 'minecraft:packed_ice', 'minecraft:packed_ice', 'minecraft:packed_ice'] },
  ember: { name: 'Embers of Muspelheim', icon: 'minecraft:magma_block', blocks: ['minecraft:blackstone', 'minecraft:blackstone', 'minecraft:basalt', 'minecraft:magma_block', 'minecraft:blackstone'] }
}
const layersOf = size => 4 + size / 16
const insetOf = layer => layer === 0 ? 0 : Math.floor(layer * layer / 3) + 1
const inIsle = (dx, dz, layer, size) => {
  const half = size / 2 - insetOf(layer)
  return layer < layersOf(size) && dx >= -half && dx < half && dz >= -half && dz < half
}
const styleBlock = (style, layer) => STYLES[style].blocks[Math.min(layer, 4)]

// Calls back for every block of an island of a size that a smaller one didn't have.
function buildLater(level, number, size, before, each) {
  const middle = isleMiddle(number), half = size / 2
  const job = { level: level, x: -half, middle: middle, run: () => {
    let done = 0
    while (job.x < half && done < WALK.blocksPerTick) {
      for (let z = -half; z < half; z++) for (let layer = 0; layer < layersOf(size); layer++) {
        if (!inIsle(job.x, z, layer, size) || (before > 0 && inIsle(job.x, z, layer, before))) continue
        each(BlockPosition.containing(middle.x + job.x, WALK.floor - layer, middle.z + z), layer)
        done++
      }
      job.x++
    }
    return job.x < half
  } }
  return job
}
const stateOf = id => Block.getBlock(id).defaultBlockState()

function plantTree(level, x, z) {
  const log = stateOf('minecraft:oak_log'), leaves = stateOf('minecraft:oak_leaves[persistent=true]'.split('[')[0])
  for (let y = 4; y <= 6; y++) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    if (Math.abs(dx) + Math.abs(dz) <= (y === 6 ? 2 : 3)) level.setBlock(BlockPosition.containing(x + dx, WALK.floor + y, z + dz), leaves, 3)
  }
  for (let y = 1; y <= 5; y++) level.setBlock(BlockPosition.containing(x, WALK.floor + y, z), log, 3)
}

// Makes the island if there is none, and lets it grow with the skills. Holes stay holes.
function tendIsle(player) {
  const server = player.server, all = remembered(server), memory = memoryOf(player), level = levelOf(server, HOME)
  if (memory.isle === undefined) {
    memory.isle = all.isles.length
    all.isles.push(idOf(player))
    memory.size = 0
    memory.style = 'tree'
    memory.guests = []
  }
  const size = wantedSize(player)
  if (size > memory.size) {
    let before = memory.size, style = memory.style
    let job = buildLater(level, memory.isle, size, before, (spot, layer) => { if (level.getBlockState(spot).isAir()) level.setBlock(spot, stateOf(styleBlock(style, layer)), 2) })
    if (before === 0) {
      while (job.run()) {}
      let middle = isleMiddle(memory.isle)
      plantTree(level, middle.x - 5, middle.z - 5)
    } else walk.jobs.push(job)
    memory.size = size
  }
  saveWalkers(server)
  return level
}

function changeStyle(player, style) {
  const memory = memoryOf(player), old = memory.style, level = levelOf(player.server, HOME)
  if (old === style) return
  // Only what is still there of the old ground changes, so nothing is made out of nothing.
  walk.jobs.push(buildLater(level, memory.isle, memory.size, 0, (spot, layer) => {
    const here = String(level.getBlock(spot).id), was = styleBlock(old, layer)
    if (here === was || (was === 'minecraft:grass_block' && here === 'minecraft:dirt')) level.setBlock(spot, stateOf(styleBlock(style, layer)), 2)
  }))
  memory.style = style
  saveWalkers(player.server)
}

ServerEvents.tick(event => {
  if (walk.jobs.length === 0) return
  try { if (!walk.jobs[0].run()) walk.jobs.shift() } catch (error) { console.error('island: ' + error); walk.jobs.shift() }
})

// ---- Safe places ----
const BAD_FLOORS = ['minecraft:magma_block', 'minecraft:cactus', 'minecraft:campfire', 'minecraft:soul_campfire', 'minecraft:fire', 'minecraft:soul_fire', 'minecraft:powder_snow', 'minecraft:sweet_berry_bush', 'minecraft:wither_rose', 'minecraft:nether_portal', 'minecraft:end_portal']
const isBad = (level, spot) => BAD_FLOORS.includes(String(level.getBlock(spot).id))
function canStand(level, spot) {
  const below = spot.below(), above = spot.above()
  if (level.getBlockState(below).getCollisionShape(level, below).isEmpty() || isBad(level, below) || isBad(level, spot)) return false
  return [spot, above].every(at => level.getBlockState(at).getCollisionShape(level, at).isEmpty() && level.getBlockState(at).getFluidState().isEmpty())
}
// Whether this player could dig here, which is what a kingdom's claim forbids to strangers.
function isFree(player, level, spot) {
  if (String(level.dimension) === HOME) return true
  const event = new WalkBreak(level, spot, level.getBlockState(spot), player)
  new WalkClaims().onBlockBreakEvent(event)
  return !event.isCanceled()
}
const NEAR_SPOTS = []
for (let x = -6; x <= 6; x++) for (let y = -6; y <= 6; y++) for (let z = -6; z <= 6; z++) NEAR_SPOTS.push([x, y, z, x * x + y * y * 1.5 + z * z])
NEAR_SPOTS.sort((a, b) => a[3] - b[3])
function safeNear(player, level, at) {
  const from = BlockPosition.containing(at.x, at.y + 0.1, at.z)
  for (let i = 0; i < NEAR_SPOTS.length; i++) {
    let spot = from.offset(NEAR_SPOTS[i][0], NEAR_SPOTS[i][1], NEAR_SPOTS[i][2])
    if (canStand(level, spot) && isFree(player, level, spot)) return i === 0 ? { x: at.x, y: Math.max(at.y, spot.getY()), z: at.z } : { x: spot.getX() + 0.5, y: spot.getY(), z: spot.getZ() + 0.5 }
  }
  return null
}
// The nearest place that belongs to nobody, outside of a kingdom.
function safeOutside(player, level, at) {
  for (let far = 1; far <= 24; far++) for (let side = 0; side < 8; side++) {
    let x = at.x + Math.round(Math.cos(side * Math.PI / 4) * far * 16), z = at.z + Math.round(Math.sin(side * Math.PI / 4) * far * 16)
    if (!isFree(player, level, BlockPosition.containing(x, at.y, z))) continue
    let high = level.dimensionType().hasCeiling() ? at.y : level.getChunk(x >> 4, z >> 4).getHeight(WalkHeights.MOTION_BLOCKING_NO_LEAVES, x & 15, z & 15) + 1
    let found = safeNear(player, level, { x: x, y: high, z: z })
    if (found !== null) return found
  }
  return null
}
function lastResort(player) {
  const bed = player.findRespawnPositionAndUseSpawnBlock(true, WalkTransition.DO_NOTHING)
  if (String(bed.newLevel().dimension) !== HOME) return { level: bed.newLevel(), x: bed.pos().x(), y: bed.pos().y(), z: bed.pos().z() }
  const level = player.server.overworld(), spawn = level.getSharedSpawnPos()
  const high = level.getChunk(spawn).getHeight(WalkHeights.MOTION_BLOCKING_NO_LEAVES, spawn.getX() & 15, spawn.getZ() & 15) + 1
  return { level: level, x: spawn.getX() + 0.5, y: high, z: spawn.getZ() + 0.5 }
}
// Where a jump to a remembered place ends up.
function landingAt(player, place) {
  const level = place ? levelOf(player.server, place.world) : null
  if (level === null) return lastResort(player)
  const found = safeNear(player, level, place) || (isFree(player, level, BlockPosition.containing(place.x, place.y, place.z)) ? null : safeOutside(player, level, place))
  return found === null ? lastResort(player) : { level: level, x: found.x, y: found.y, z: found.z, yaw: place.yaw }
}
function homeOf(player, memory) {
  const level = levelOf(player.server, HOME), middle = isleMiddle(memory.isle)
  const at = { x: middle.x + 0.5, y: WALK.floor + 1, z: middle.z + 0.5 }
  let found = safeNear(player, level, at)
  if (found === null) { // everything in the middle is gone or built over
    let half = memory.size / 2
    for (let x = -half; x < half && found === null; x += 4) for (let z = -half; z < half && found === null; z += 4) found = safeNear(player, level, { x: at.x + x, y: at.y, z: at.z + z })
  }
  if (found === null) {
    level.setBlock(BlockPosition.containing(at.x, WALK.top, at.z), stateOf('minecraft:end_stone'), 3)
    found = { x: at.x, y: WALK.top + 1, z: at.z }
  }
  return { level: level, x: found.x, y: found.y, z: found.z }
}
const placeOf = player => ({ world: worldOf(player), x: Number(player.x), y: Number(player.y), z: Number(player.z), yaw: Number(player.getYaw()) })

// ---- Jumping ----
const CUBES = Java.loadClass('net.minecraft.core.particles.BlockParticleOption')
function fallApart(level, x, y, z, count) {
  level.sendParticles(new CUBES(ClassParticles.BLOCK, stateOf('minecraft:slime_block')), x, y + 1, z, count, 0.3, 0.6, 0.3, 0.1)
  level.sendParticles(ClassParticles.REVERSE_PORTAL, x, y + 1, z, count, 0.3, 0.6, 0.3, 0.05)
}
function showBorder(player) {
  // Other dimensions copy the overworld's border, which may be far smaller than the way to the islands.
  if (worldOf(player) !== HOME) return
  const border = player.level.getWorldBorder()
  if (border.getSize() < 5.0e7 || border.getCenterX() !== 0 || border.getCenterZ() !== 0) { border.setCenter(0, 0); border.setSize(5.9999968e7) }
  player.connection.send(new WalkBorder(border))
}
function sendTo(entity, target) {
  const player = entity instanceof ClassServerPlayer
  if (entity.isPassenger()) entity.stopRiding()
  fallApart(entity.level, entity.x, entity.y, entity.z, 40)
  if (player) walk.lastWorld[idOf(entity)] = String(target.level.dimension) // so that the tick below knows it was us
  const moved = entity.changeDimension(new WalkTransition(target.level, new ClassVec(target.x, target.y, target.z), ClassVec.ZERO, target.yaw === undefined ? entity.getYaw() : target.yaw, entity.pitch, WalkTransition.DO_NOTHING))
  if (moved === null) return null
  moved.fallDistance = 0
  fallApart(target.level, target.x, target.y, target.z, 40)
  sound(target.level, target, ClassSounds.CHORUS_FRUIT_TELEPORT, 0.8, 0.7)
  if (player) showBorder(moved)
  return moved
}
function makeDizzy(player) {
  walk.dizzy[idOf(player)] = serverTime(player) + WALK.dizzyTicks
  abilityEffect(player, 'minecraft:weakness', WALK.dizzyTicks, 0)
}
function goHome(player) {
  const memory = memoryOf(player)
  tendIsle(player)
  memory.back = placeOf(player)
  saveWalkers(player.server)
  sendTo(player, homeOf(player, memory))
}
// Back to where someone came from. Also throws out guests.
function goBack(player) {
  const memory = memoryOf(player), place = memory.back
  delete memory.back
  saveWalkers(player.server)
  sendTo(player, landingAt(player, place))
}

// The bosses of the Vikings mod have little health, but the way to Valhalla leads past them.
const VIKING_BOSSES = /^vikings:(odin|ragnarokk|thor|loki|freya|tyr|gh|redfish)$/
const isBoss = mob => (mob instanceof ClassEnemy && mob.maxHealth >= BOSS_HEALTH) || VIKING_BOSSES.test(String(mob.type))
function mayJump(player) {
  if (player.isPassenger()) return tell(player, 'You can\'t do that while you ride.')
  if (player.isSpectator()) return false
  if (worldOf(player) === HOME) return true
  if ((walk.fights[idOf(player)] || 0) > serverTime(player)) return tell(player, 'Not in the middle of a fight with another player.')
  const near = livingNear(player.level, player.x, player.y, player.z, WALK.bossHunt).some(mob => isBoss(mob) && (mob.getTarget() === player || mob.distanceToSqr(player) < WALK.bossNear * WALK.bossNear))
  return near ? tell(player, 'Something strong holds you in this world.') : true
}
// Stands still for three seconds, then does it. A hit or a step breaks it off.
function charge(player, then) {
  const from = player.position()
  const began = serverTime(player)
  sound(player.level, player, ClassSounds.PORTAL_TRIGGER, 0.25, 1.6)
  startAct(player, 'worldjump', WALK.chargeTicks + 20, {
    tick: now => {
      if (player.position().distanceTo(from) > WALK.moveLimit) { tell(player, 'You moved, and the jump is broken off.'); return false }
      const part = (now - began) / WALK.chargeTicks
      fallApart(player.level, player.x, player.y - 0.3, player.z, 1 + Math.floor(part * 8))
      if (part < 1) return
      // After this act has ended, because the jump ends them all.
      player.server.scheduleInTicks(1, () => { if (player.isAlive() && !player.isRemoved()) then() })
      return false
    }
  })
  tell(player, 'Stand still ...')
}

const WORLD_NAMES = { 'minecraft:overworld': ['Midgard (Overworld)', 'minecraft:grass_block'], 'minecraft:the_nether': ['The Nether', 'minecraft:netherrack'], 'minecraft:the_end': ['The End', 'minecraft:end_stone'], 'vikings:valhalla': ['Valhalla', 'vikings:hardcloud'] }
const NO_WORLDS = /^(modpack:ginnungagap|neoorigins:personal_space|minecraft:server_.*_test_level|ars_nouveau:.*)$/
function worldName(world) {
  if (WORLD_NAMES[world]) return Text.translate(WORLD_NAMES[world][0])
  return Text.string(world.split(':')[1].split('_').map(word => word.charAt(0).toUpperCase() + word.substring(1)).join(' '))
}

walk.jump = player => {
  if (!isWalker(player)) return false
  if (player.isShiftKeyDown()) { openWorlds(player); return true }
  if (actOf(player, 'worldjump') !== null || !mayJump(player)) return false
  if (worldOf(player) === HOME) {
    charge(player, () => goBack(player))
    return true
  }
  if (!readyFor(player, 'home')) return false
  charge(player, () => {
    if (!mayJump(player) || worldOf(player) === HOME) return
    waitFor(player, 'home', WALK.homeWait)
    goHome(player)
    makeDizzy(player)
  })
  return true
}
function stepTo(player, world) {
  const memory = memoryOf(player)
  if (!memory.worlds[world] || !hasSkill(player, 'world_step') || !mayJump(player) || !readyFor(player, 'step')) return
  charge(player, () => {
    if (!mayJump(player)) return
    waitFor(player, 'step', WALK.stepWait)
    if (worldOf(player) === HOME) { delete memory.back; saveWalkers(player.server) }
    sendTo(player, landingAt(player, memory.worlds[world]))
    makeDizzy(player)
  })
}

// ---- Rifts ----
// The shift that keeps the middle in place has to turn along with the shape.
const riftShape = turn => ({ translation: [-0.6 * Math.cos(turn) - 0.05 * Math.sin(turn), 0.0, 0.6 * Math.sin(turn) - 0.05 * Math.cos(turn)], left_rotation: [0.0, Math.sin(turn / 2), 0.0, Math.cos(turn / 2)], scale: [1.2, 2.4, 0.1], right_rotation: [0.0, 0.0, 0.0, 1.0] })
function holdChunk(level, end) {
  level.getChunkSource().addRegionTicket(WalkTicket.PORTAL, new WalkChunk(BlockPosition.containing(end.x, end.y, end.z)), 3, BlockPosition.containing(end.x, end.y, end.z))
}
function openRift(player, world) {
  const memory = memoryOf(player)
  if (!hasSkill(player, 'world_rift') || !mayJump(player) || !readyFor(player, 'rift')) return
  if (world === worldOf(player) || (world !== HOME && !memory.worlds[world])) return
  if (!player.isCreative() && player.experienceLevel < WALK.riftLevels) return player.displayClientMessage(Text.translate('A rift costs %s experience levels.', String(WALK.riftLevels)), true)
  const way = directionOf(player)
  const here = safeNear(player, player.level, { x: player.x + way.x * 2, y: player.y, z: player.z + way.z * 2 })
  if (here === null) return tell(player, 'There is no room for a rift here.')
  let there
  if (world === HOME) {
    tendIsle(player)
    there = homeOf(player, memory)
  } else there = landingAt(player, memory.worlds[world])
  if (String(there.level.dimension) !== world) return tell(player, 'There is no safe place on the other side.')
  if (!player.isCreative()) player.giveExperienceLevels(-WALK.riftLevels)
  waitFor(player, 'rift', WALK.riftWait)
  const ends = [{ level: player.level, x: here.x, y: here.y, z: here.z }, { level: there.level, x: there.x, y: there.y, z: there.z }]
  const turn = Math.atan2(way.x, way.z)
  ends.forEach(end => {
    holdChunk(end.level, end)
    end.level.getChunk(Math.floor(end.x) >> 4, Math.floor(end.z) >> 4)
    end.things = [0, 0.5, -0.5].map(more => spawnThing(end.level, 'minecraft:block_display', end.x, end.y, end.z, { block_state: { Name: 'minecraft:nether_portal', Properties: { axis: 'x' } }, brightness: { sky: 15, block: 15 }, transformation: riftShape(turn + more) }))
    sound(end.level, end, ClassSounds.END_PORTAL_SPAWN, 0.4, 1.5)
  })
  walk.rifts.push({ owner: idOf(player), ends: ends, until: serverTime(player) + WALK.riftTicks, passed: {} })
}
function mayPass(rift, entity, to) {
  const world = String(to.level.dimension)
  if (entity instanceof ClassServerPlayer) {
    if (entity.isSpectator() || !entity.isAlive()) return false
    if (world !== HOME && !memoryOf(entity).worlds[world]) return tell(entity, 'You must find your own way into this world first.')
    if (worldOf(entity) !== HOME && !mayJump(entity)) return false
    return isFree(entity, to.level, BlockPosition.containing(to.x, to.y, to.z)) || tell(entity, 'The land on the other side belongs to a kingdom.')
  }
  return entity instanceof WalkAnimal && !entity.isPassenger() && !entity.isVehicle() && !entity.getTags().contains(CLASS_THING) && !entity.getTags().contains(CLASS_BEE)
}
function throughRift(rift, entity, to) {
  const id = idOf(entity)
  rift.passed[id] = { end: to, seen: false, since: serverTime(entity) }
  if (entity instanceof ClassServerPlayer) {
    let memory = memoryOf(entity)
    if (String(to.level.dimension) === HOME) memory.back = placeOf(entity)
    else delete memory.back
    saveWalkers(entity.server)
    if (id === rift.owner) makeDizzy(entity)
  }
  sendTo(entity, { level: to.level, x: to.x, y: to.y, z: to.z })
}
function tickRift(rift, now) {
  rift.ends.forEach((end, side) => {
    if (now % 2 === 0) end.level.sendParticles(ClassParticles.REVERSE_PORTAL, end.x, end.y + 1.2, end.z, 4, 0.3, 0.7, 0.3, 0.02)
    const box = new ClassBox(end.x - WALK.riftSize, end.y - 0.5, end.z - WALK.riftSize, end.x + WALK.riftSize, end.y + 2.4, end.z + WALK.riftSize)
    const inside = listOf(end.level.getEntitiesOfClass(ClassLiving, box))
    // Whoever has just arrived must step out before the rift takes them again. The world needs a moment to show
    // them at the other end, so they only count as gone once they were seen there, or after two seconds.
    Object.keys(rift.passed).forEach(id => {
      const pass = rift.passed[id]
      if (pass.end !== end) return
      if (inside.some(entity => idOf(entity) === id)) pass.seen = true
      else if (pass.seen || now > pass.since + 40) delete rift.passed[id]
    })
    inside.forEach(entity => {
      if (rift.passed[idOf(entity)]) return
      const to = rift.ends[1 - side]
      if (mayPass(rift, entity, to)) throughRift(rift, entity, to)
    })
  })
}
function closeRift(rift) {
  rift.ends.forEach(end => {
    end.things.forEach(thing => thing.discard())
    end.level.sendParticles(ClassParticles.REVERSE_PORTAL, end.x, end.y + 1, end.z, 40, 0.3, 0.8, 0.3, 0.1)
  })
}

// ---- The pocket ----
const pocketKey = id => 'modpack_pocket_' + id
function pocketOf(player) {
  const id = idOf(player)
  if (walk.bags[id]) return walk.bags[id]
  const server = player.server, goods = []
  const saved = server.persistentData.getCompound(pocketKey(id))
  for (let i = 0; i < 54; i++) goods.push(WalkStack.parseOptional(server.registryAccess(), saved.getCompound('slot' + i)))
  const bag = new WalkContainer(goods) // Rhino reads a bare 54 as an item, so it gets the list of all 54 places
  bag.addListener(() => {
    const tag = new WalkTag()
    for (let i = 0; i < 54; i++) if (!bag.getItem(i).isEmpty()) tag.put('slot' + i, bag.getItem(i).save(server.registryAccess()))
    server.persistentData.put(pocketKey(id), tag)
  })
  walk.bags[id] = bag
  return bag
}
function openPocket(player) {
  const bag = pocketOf(player)
  let big = hasSkill(player, 'endless_shore')
  // Without that skill, as after a reset, whatever lies in the lower half stays in reach.
  for (let i = 27; i < 54; i++) if (!bag.getItem(i).isEmpty()) big = true
  player.openMenu(new WalkProvider((id, inventory, who) => big ? WalkMenu.sixRows(id, inventory, bag) : WalkMenu.threeRows(id, inventory, bag), Text.translate('World Pocket')))
}

// ---- The menu ----
const later = (player, what) => { player.closeMenu(); player.server.scheduleInTicks(1, () => { if (player.isAlive() && !player.isRemoved()) what() }) }
function sign(icon, name, lines) {
  const stack = Item.of(icon)
  stack.set(WalkComponents.CUSTOM_NAME, name.italic(false))
  if (lines && lines.length > 0) stack.set(WalkComponents.LORE, new TraitLore(TraitList.of.apply(TraitList, [lines.map(line => line.gray().italic(false))])))
  return stack
}
function put(gui, x, y, stack, left, right) {
  gui.slot(x, y, slot => {
    slot.item = stack
    if (left) slot.leftClicked = () => left()
    if (right) slot.rightClicked = () => right()
  })
}
function openWorlds(player) {
  const memory = memoryOf(player), here = worldOf(player)
  const step = hasSkill(player, 'world_step'), rift = hasSkill(player, 'world_rift')
  if (memory.isle === undefined) tendIsle(player)
  const worlds = Object.keys(memory.worlds).filter(world => levelOf(player.server, world) !== null).slice(0, 18)
  player.openChestGUI(Text.translate('Between the Worlds'), 4, gui => {
    worlds.forEach((world, i) => {
      const lines = [world === here ? Text.translate('You are here') : step ? Text.translate('Left click: jump there') : Text.translate('Learn "World Step" to jump there')]
      if (world !== here && rift) lines.push(Text.translate('Right click: open a rift'))
      put(gui, i % 9, Math.floor(i / 9), sign(WORLD_NAMES[world] ? WORLD_NAMES[world][1] : 'minecraft:ender_eye', worldName(world).aqua(), lines),
        world !== here && step ? () => later(player, () => stepTo(player, world)) : null,
        world !== here && rift ? () => later(player, () => openRift(player, world)) : null)
    })
    put(gui, 0, 3, sign('minecraft:end_stone', Text.translate('Your Island').gold(), [Text.translate('Size: %s blocks', String(memory.size)), rift ? Text.translate('Right click: open a rift') : Text.translate('Learn "World Rift" to bring guests')]),
      null, rift && here !== HOME ? () => later(player, () => openRift(player, HOME)) : null)
    put(gui, 2, 3, sign('minecraft:lodestone', Text.translate('Set Anchor').gold(), [Text.translate('Jumps to this world lead here')]), () => later(player, () => setAnchor(player)))
    put(gui, 4, 3, sign('minecraft:ender_chest', Text.translate('World Pocket').gold(), [hasSkill(player, 'world_pocket') ? Text.translate('Left click: open it') : Text.translate('Learn "World Pocket" to use it')]),
      hasSkill(player, 'world_pocket') ? () => later(player, () => openPocket(player)) : null)
    put(gui, 6, 3, sign(STYLES[memory.style].icon, Text.translate('Ground of the Island').gold(), [Text.translate(STYLES[memory.style].name), Text.translate('Left click: change it')]),
      () => later(player, () => { const all = Object.keys(STYLES); changeStyle(player, all[(all.indexOf(memory.style) + 1) % all.length]); openWorlds(player) }))
    put(gui, 8, 3, sign('minecraft:player_head', Text.translate('Guests').gold(), [Text.translate('Choose who may build and open chests')]), () => later(player, () => openGuests(player)))
  })
}
function setAnchor(player) {
  const world = worldOf(player)
  if (NO_WORLDS.test(world)) return tell(player, 'Your island needs no anchor.')
  const place = safeNear(player, player.level, player)
  if (place === null) return tell(player, 'There is no safe place for an anchor here.')
  memoryOf(player).worlds[world] = { world: world, x: Number(place.x), y: Number(place.y), z: Number(place.z), yaw: Number(player.getYaw()) }
  saveWalkers(player.server)
  sound(player.level, player, ClassSounds.LODESTONE_COMPASS_LOCK, 1, 1)
  tell(player, 'Your anchor holds here.')
}
function openGuests(player) {
  const memory = memoryOf(player), all = remembered(player.server)
  const found = {}
  memory.guests.forEach(id => { found[id] = all.players[id] ? all.players[id].name : id })
  player.server.getPlayerList().getPlayers().forEach(other => { if (other !== player) found[idOf(other)] = String(other.username) })
  const ids = Object.keys(found).slice(0, 27)
  player.openChestGUI(Text.translate('Guests'), 3, gui => {
    ids.forEach((id, i) => {
      const may = memory.guests.includes(id)
      const head = sign('minecraft:player_head', Text.string(found[id]).aqua(), [may ? Text.translate('May build and open chests') : Text.translate('May only look around'), Text.translate('Left click: change it')])
      const online = player.server.getPlayerList().getPlayer(WalkUuid.fromString(id))
      if (online !== null) head.set(WalkComponents.PROFILE, new WalkProfile(online.getGameProfile()))
      put(gui, i % 9, Math.floor(i / 9), head, () => later(player, () => {
        memory.guests = may ? memory.guests.filter(other => other !== id) : memory.guests.concat([id])
        saveWalkers(player.server)
        openGuests(player)
      }))
    })
    if (ids.length === 0) put(gui, 4, 1, sign('minecraft:barrier', Text.translate('Nobody else is here right now').red(), []))
  })
}

// ---- Rules on the islands ----
function mayBuild(player, x, y, z) {
  if (isBuilder(player)) return true
  const owner = ownerAt(player.server, x, z)
  if (owner === null) return false
  const memory = remembered(player.server).players[owner]
  if (owner !== idOf(player) && !memory.guests.includes(idOf(player))) return false
  const middle = isleMiddle(memory.isle), half = memory.size / 2
  return x >= middle.x - half && x < middle.x + half && z >= middle.z - half && z < middle.z + half && y <= WALK.top
}
const inHome = level => !level.isClientSide() && String(level.dimension) === HOME
walk.breaking = event => {
  const at = event.getPos(), player = event.getPlayer()
  if (inHome(event.getLevel()) && !mayBuild(player, at.getX(), at.getY(), at.getZ())) event.setCanceled(true)
}
walk.placing = event => {
  if (!inHome(event.getLevel())) return
  const at = event.getPos(), player = event.getEntity()
  // A waystone would let everybody in without a rift.
  if (String(event.getLevel().getBlock(at).id).startsWith('waystones:')) {
    if (player instanceof ClassServerPlayer) tell(player, 'Waystones find no way to your island.')
    return event.setCanceled(true)
  }
  if (player instanceof ClassServerPlayer && !mayBuild(player, at.getX(), at.getY(), at.getZ())) {
    tell(player, 'You can\'t build here.')
    event.setCanceled(true)
  }
}
walk.using = event => {
  const player = event.getEntity()
  if (!(player instanceof ClassServerPlayer) || !inHome(player.level)) return
  const at = event.getPos(), item = event.getItemStack().getItem()
  if (event.getHitVec === undefined && !(item instanceof WalkBucket)) return // food, bows and the like
  if (!mayBuild(player, at.getX(), at.getY(), at.getZ())) event.setCanceled(true)
}
walk.touching = event => {
  const player = event.getEntity(), target = event.getTarget()
  if (!(player instanceof ClassServerPlayer) || !inHome(player.level) || target instanceof ClassServerPlayer) return
  if (!mayBuild(player, target.x, target.y, target.z)) event.setCanceled(true)
}
walk.bursting = event => { if (inHome(event.getLevel())) event.getAffectedBlocks().clear() }

// Nobody gets hurt in Ginnungagap. /kill still works.
walk.hurt = event => {
  const victim = event.entity
  if (victim instanceof ClassServerPlayer && inHome(victim.level) && !event.source.is(WalkFell.GENERIC_KILL)) event.setCanceled(true)
}
walk.harmed = event => {
  const victim = event.entity, attacker = event.source.actual
  if (!(victim instanceof ClassServerPlayer) || event.getNewDamage() <= 0) return
  if (actOf(victim, 'worldjump') !== null) { endAct(victim, 'worldjump'); tell(victim, 'You were hit, and the jump is broken off.') }
  if (attacker instanceof ClassServerPlayer && attacker !== victim) [victim, attacker].forEach(one => { walk.fights[idOf(one)] = serverTime(one) + WALK.fightTicks })
}
walk.death = event => {
  const player = event.entity
  if (!(player instanceof ClassServerPlayer) || !isWalker(player) || !hasSkill(player, 'void_child') || event.source.is(WalkFell.GENERIC_KILL)) return
  const memory = memoryOf(player)
  if (worldOf(player) === HOME || Date.now() < (memory.saved || 0) + WALK.emergencyMs || !mayJump(player)) return
  event.setCanceled(true)
  memory.saved = Date.now()
  player.setHealth(WALK.emergencyHealth)
  player.removeAllEffects()
  player.clearFire()
  abilityEffect(player, 'minecraft:resistance', 40, 4)
  player.server.scheduleInTicks(1, () => {
    if (!player.isAlive() || player.isRemoved() || worldOf(player) === HOME) return
    goHome(player)
    makeDizzy(player)
    tell(player, 'You slipped out of the world just before the end.')
  })
}

// ---- Bending ----
const BENDS = {
  banish: { skill: 'banish', name: 'Banish' },
  frost: { skill: 'frost_fire', name: 'Breath of Niflheim' },
  fire: { skill: 'frost_fire', name: 'Breath of Muspelheim' },
  empty: { skill: 'void_child', name: 'Breath of Ginnungagap' }
}
walk.bend = player => {
  if (!isWalker(player)) return false
  const known = Object.keys(BENDS).filter(name => hasSkill(player, BENDS[name].skill))
  if (known.length === 0) return tell(player, 'You learn to bend the world in your origin tree (K).')
  const memory = memoryOf(player)
  if (!known.includes(memory.bend)) memory.bend = known[0]
  if (player.isShiftKeyDown()) {
    memory.bend = known[(known.indexOf(memory.bend) + 1) % known.length]
    saveWalkers(player.server)
    player.displayClientMessage(Text.translate(BENDS[memory.bend].name).aqua(), true)
    return true
  }
  const way = memory.bend
  if (!readyFor(player, way)) return false
  if (way === 'banish') {
    if (!banish(player)) return false
    waitFor(player, way, WALK.banishWait)
  } else {
    breathe(player, way)
    waitFor(player, way, WALK.bubbleWait)
  }
  return true
}

function banish(player) {
  const victim = aimedTarget(player, WALK.banishReach)
  if (victim === null || !(victim instanceof ClassMob) || !(victim instanceof ClassEnemy)) return tell(player, 'Look at a monster to banish it.')
  if (isBoss(victim) || victim.isPassenger() || victim.isVehicle() || victim.getTags().contains(CLASS_THING)) return tell(player, 'This one holds on to its world.')
  if (worldOf(player) === HOME) return tell(player, 'There is nowhere to banish it to.')
  const home = levelOf(player.server, HOME)
  const prison = { x: ISLES.x - 5000 + walk.banished.length * 32, y: 240, z: ISLES.z - 5000 }
  holdChunk(home, prison)
  const back = { level: victim.level, x: victim.x, y: victim.y, z: victim.z }
  const gone = sendTo(victim, { level: home, x: prison.x, y: prison.y, z: prison.z })
  if (gone === null) return false
  gone.setNoGravity(true)
  walk.banished.push({ mob: gone, hadGravity: !victim.isNoGravity(), back: back, owner: player, until: serverTime(player) + WALK.banishTicks })
  return true
}
function bringBack(entry, hurt) {
  const mob = entry.mob, at = entry.back
  if (mob.isRemoved()) return
  mob.setNoGravity(!entry.hadGravity)
  mob.setDeltaMovement(ClassVec.ZERO)
  const moved = sendTo(mob, at)
  if (moved !== null && hurt) hurtFully(moved, at.level.damageSources().indirectMagic(entry.owner, entry.owner), WALK.banishDamage)
}

function breathe(player, way) {
  const particle = { frost: ClassParticles.SNOWFLAKE, fire: ClassParticles.FLAME, empty: ClassParticles.REVERSE_PORTAL }[way]
  sound(player.level, player, { frost: ClassSounds.PLAYER_HURT_FREEZE, fire: ClassSounds.FIRECHARGE_USE, empty: ClassSounds.BEACON_ACTIVATE }[way], 1, 0.7)
  startAct(player, 'breath', WALK.bubbleTicks, {
    tick: now => {
      const level = player.level
      if (now % 5 === 0) {
        ring(level, particle, player.x, player.y + 0.2, player.z, WALK.bubbleRange, 40)
        level.sendParticles(particle, player.x, player.y + 1.5, player.z, 12, WALK.bubbleRange / 2, 1.5, WALK.bubbleRange / 2, 0.01)
      }
      if (now % 10 !== 0) return
      livingNear(level, player.x, player.y, player.z, WALK.bubbleRange).forEach(entity => {
        if (!isTarget(player, entity)) return
        if (way === 'frost') {
          abilityEffect(entity, 'minecraft:slowness', 30, 2)
          if (entity.canFreeze()) entity.setTicksFrozen(entity.getTicksRequiredToFreeze() + 40)
        } else if (way === 'fire') {
          if (now % 20 === 0) hurtFully(entity, level.damageSources().indirectMagic(player, player), 1)
          entity.setRemainingFireTicks(Math.max(entity.getRemainingFireTicks(), 60))
        } else if (!isBoss(entity)) abilityEffect(entity, 'minecraft:levitation', 15, 0)
      })
      if (way !== 'empty') return
      friendsNear(player, WALK.bubbleRange).forEach(friend => {
        abilityEffect(friend, 'minecraft:jump_boost', 25, 3)
        abilityEffect(friend, 'minecraft:slow_falling', 25, 0)
      })
    }
  })
}

// ---- Every tick ----
ServerEvents.tick(event => {
  const now = event.server.getTickCount()
  if (walk.rifts.length > 0) walk.rifts = walk.rifts.filter(rift => {
    try {
      if (now < rift.until) { tickRift(rift, now); return true }
    } catch (error) { console.error('rift: ' + error) }
    closeRift(rift)
    return false
  })
  if (walk.banished.length > 0) walk.banished = walk.banished.filter(entry => {
    if (now < entry.until) return true
    bringBack(entry, true)
    return false
  })
})
// Nothing may be left behind when the server stops.
ServerEvents.unloaded(event => {
  walk.banished.forEach(entry => bringBack(entry, false))
  walk.rifts.forEach(closeRift)
  walk.banished = []
  walk.rifts = []
  while (walk.jobs.length > 0) if (!walk.jobs[0].run()) walk.jobs.shift()
  walk.bags = {}
  walk.waits = {}
  walk.fights = {}
  walk.dizzy = {}
  walk.lastWorld = {}
})

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide() || !player.isAlive()) return
  const id = idOf(player), world = worldOf(player)
  if (walk.lastWorld[id] !== world) {
    let came = walk.lastWorld[id]
    walk.lastWorld[id] = world
    if (world === HOME) showBorder(player)
    // Left by a way of its own, so the old place no longer counts.
    if (came === HOME) { delete memoryOf(player).back; saveWalkers(player.server) }
  }
  if (player.tickCount % 10 !== 0) return
  if (world !== HOME) {
    let memory = memoryOf(player)
    if (memory.worlds[world] || NO_WORLDS.test(world) || !player.onGround()) return
    memory.worlds[world] = placeOf(player)
    saveWalkers(player.server)
    return
  }
  if (isBuilder(player) || player.isSpectator()) return
  const owner = ownerAt(player.server, player.x, player.z), own = owner === id
  if (own ? !isWalker(player) : owner === null || player.server.getPlayerList().getPlayer(WalkUuid.fromString(owner)) === null) return goBack(player)
  const memory = remembered(player.server).players[owner], middle = isleMiddle(memory.isle), most = memory.size / 2 + WALK.outside
  if (own && wantedSize(player) > memory.size) tendIsle(player)
  if (player.y > WALK.fallBelow && Math.abs(player.x - middle.x) < most && Math.abs(player.z - middle.z) < most) return
  if (own) sendTo(player, homeOf(player, memory))
  else goBack(player) // guests leave by jumping off the edge
})
PlayerEvents.loggedOut(event => { delete walk.lastWorld[idOf(event.player)] })
