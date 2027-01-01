// The Illusionist class. The Class Skill key leaves a decoy: an armor stand with
// the player's head and gear. Monsters nearby go for it instead of the player.
const ILLUSION = {
  decoyTicks: 120,
  longerTicks: 60,     // Lasting Image
  stepTicks: 10,       // each Vivid Detail and Painted Shadow
  waitTicks: 240,      // counted from the moment the decoy fades
  range: 12,
  loudRange: 20,       // Loud Double
  tag: 'modpack.decoy'
}

const DecoyMob = Java.loadClass('net.minecraft.world.entity.Mob')
const DecoyEnemy = Java.loadClass('net.minecraft.world.entity.monster.Enemy')
const DecoySlot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot')
const DecoyComponents = Java.loadClass('net.minecraft.core.component.DataComponents')
const DecoyProfile = Java.loadClass('net.minecraft.world.item.component.ResolvableProfile')
const DecoyParticles = Java.loadClass('net.minecraft.core.particles.ParticleTypes')
const DecoyBody = Java.loadClass('net.minecraft.world.phys.AABB')

const decoyOf = player => classState.decoys[String(player.uuid)]
const DECOY_CLOTHES = [
  [DecoySlot.CHEST, 'minecraft:leather_chestplate[dyed_color={rgb:5921370,show_in_tooltip:false}]'],
  [DecoySlot.LEGS, 'minecraft:leather_leggings[dyed_color={rgb:3947600,show_in_tooltip:false}]'],
  [DecoySlot.FEET, 'minecraft:leather_boots[dyed_color={rgb:2763306,show_in_tooltip:false}]']
]

function makeDecoy(player, x, y, z) {
  const stand = player.level.createEntity('minecraft:armor_stand')
  stand.mergeNbt({ ShowArms: true, NoBasePlate: true, DisabledSlots: 4144959, Pose: { LeftArm: [-10.0, 0.0, -6.0], RightArm: [-25.0, 0.0, 6.0], LeftLeg: [12.0, 0.0, 0.0], RightLeg: [-12.0, 0.0, 0.0] } })
  stand.setPos(x, y, z)
  stand.setYaw(player.getYaw())
  const head = Item.of('minecraft:player_head')
  head.set(DecoyComponents.PROFILE, new DecoyProfile(player.getGameProfile()))
  stand.setItemSlot(DecoySlot.HEAD, head)
  DECOY_CLOTHES.forEach(piece => {
    const worn = player.getItemBySlot(piece[0])
    stand.setItemSlot(piece[0], worn.isEmpty() ? Item.of(piece[1]) : worn.copy())
  })
  stand.setItemSlot(DecoySlot.MAINHAND, player.getMainHandItem().copy())
  stand.setItemSlot(DecoySlot.OFFHAND, player.getOffhandItem().copy())
  stand.setCustomName(player.getName())
  stand.setCustomNameVisible(true)
  stand.spawn()
  // Tagged after spawning: one that arrives with the tag was left in a saved chunk.
  stand.addTag(ILLUSION.tag)
  return stand
}

const decoyPuff = stand => stand.level.sendParticles(DecoyParticles.CLOUD, stand.x, stand.y + 1, stand.z, 20, 0.25, 0.5, 0.25, 0.02)

function endDecoy(player) {
  const decoy = decoyOf(player)
  if (!decoy) return
  delete classState.decoys[String(player.uuid)]
  decoy.stands.forEach(stand => {
    decoyPuff(stand)
    stand.discard()
  })
  startCooldown(player, 'illusion_decoy', ILLUSION.waitTicks * (1 - 0.05 * countSkills(player, ['q8_01', 'q8_11'])))
}

function swapWithDecoy(player, decoy) {
  const stand = decoy.stands[0]
  if (stand.isRemoved()) return false
  const x = player.x, y = player.y, z = player.z, turn = player.getYaw()
  decoyPuff(stand)
  player.teleportTo(stand.x, stand.y, stand.z)
  stand.setPos(x, y, z)
  stand.setYaw(turn)
  decoyPuff(stand)
  decoy.swapped = true
  return true
}

classState.decoy = player => {
  if (classOf(player) !== 'illusionist') return false
  const active = decoyOf(player)
  if (active) return hasSkill(player, 'p8_2') && !active.swapped && swapWithDecoy(player, active)

  const stands = [makeDecoy(player, player.x, player.y, player.z)]
  if (hasSkill(player, 'p8_3')) {
    // The second one stands two blocks to the right, or to the left if that is blocked.
    let turn = player.getYaw() * Math.PI / 180
    let free = [-2, 2].map(far => ({ x: player.x + Math.cos(turn) * far, z: player.z + Math.sin(turn) * far }))
      .filter(at => player.level.noCollision(new DecoyBody(at.x - 0.3, player.y + 0.1, at.z - 0.3, at.x + 0.3, player.y + 1.8, at.z + 0.3)))[0]
    if (free) stands.push(makeDecoy(player, free.x, player.y, free.z))
  }
  const extra = (hasSkill(player, 'p8_0') ? ILLUSION.longerTicks : 0) + ILLUSION.stepTicks * countSkills(player, ['q8_00', 'q8_10'])
  classState.decoys[String(player.uuid)] = { stands: stands, until: serverTime(player) + ILLUSION.decoyTicks + extra, swapped: false, angry: {} }
  stands.forEach(decoyPuff)
  drawMonsters(player)
  return true
}

function drawMonsters(player) {
  const decoy = decoyOf(player)
  const range = hasSkill(player, 'p8_1') ? ILLUSION.loudRange : ILLUSION.range
  decoy.stands.forEach((stand, i) => {
    stand.level.getEntitiesOfClass(DecoyMob, stand.getBoundingBox().inflate(range)).forEach(mob => {
      if (!(mob instanceof DecoyEnemy) || decoy.angry[String(mob.uuid)] || mob.distanceToSqr(stand) > range * range) return
      const target = mob.getTarget()
      if (target !== null && target !== player) return
      // With two decoys the monsters split up.
      mob.setTarget(decoy.stands[Math.abs(mob.id) % decoy.stands.length])
    })
  })
}

// True while a monster should not notice the player because of the decoy.
function decoyCovers(player, mob) {
  const decoy = decoyOf(player)
  if (!decoy || !(mob instanceof DecoyEnemy) || decoy.angry[String(mob.uuid)]) return false
  const range = hasSkill(player, 'p8_1') ? ILLUSION.loudRange : ILLUSION.range
  return decoy.stands.some(stand => stand.level === mob.level && mob.distanceToSqr(stand) <= range * range)
}

// A monster the player hits sees through the trick.
function hitNearDecoy(player, victim) {
  const decoy = decoyOf(player)
  if (!decoy || decoy.angry[String(victim.uuid)]) return
  decoy.angry[String(victim.uuid)] = true
  if (victim instanceof DecoyMob && decoy.stands.indexOf(victim.getTarget()) >= 0) victim.setTarget(player)
}

classState.untouchable = event => {
  const stand = event.getEntity()
  if (!stand.getTags().contains(ILLUSION.tag)) return
  event.setInvulnerable(true)
  if (stand.getTags().contains(ILLUSIONS.tag)) hitCopy(stand, event.getSource())
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide()) return
  const decoy = decoyOf(player)
  if (!decoy) return
  if (!player.isAlive() || classOf(player) !== 'illusionist' || serverTime(player) >= decoy.until || decoy.stands[0].level !== player.level) endDecoy(player)
  else if (player.tickCount % 10 === 0) drawMonsters(player)
})

PlayerEvents.loggedOut(event => endDecoy(event.player))

EntityEvents.spawned('minecraft:armor_stand', event => {
  if (event.entity.getTags().contains(ILLUSION.tag)) event.cancel()
})
