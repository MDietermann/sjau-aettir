// priority: 10
// Loaded before the other class_*.js files, which use classState.
// The shared class tree (category "classes", written by tools/class_tree.py).
// Puts every player on the start of their class and runs the keystones.
// Skills that need a script give the player the tag modpack.<skill id>.
const CLASS_SLOTS = { // place on the ring
  guardian: 0, engineer: 1, ranger: 2, hive_commander: 3, cleric: 4, shapeshifter: 5, duelist: 6,
  runecaster: 7, illusionist: 8, voxelmancer: 9, rogue: 10, feastmaster: 11, berserker: 12, essencebound: 13
}
// Every class in the picker, with what it plays as and the origin it belongs to.
// A class that two origins share has its own story for each of them.
const CLASS_IDS = {
  illusionist: ['illusionist', 'voxel'],
  voxelmancer: ['voxelmancer', 'voxel'],
  rogue: ['rogue', 'voxel'],
  chef_rogue: ['rogue', 'chef'],
  feastmaster: ['feastmaster', 'chef'],
  chef_berserker: ['berserker', 'chef'],
  engineer: ['engineer', 'tinkerer'],
  guardian: ['guardian', 'tinkerer'],
  ranger: ['ranger', 'tinkerer'],
  runecaster: ['runecaster', 'arcanist'],
  arcanist_illusionist: ['illusionist', 'arcanist'],
  duelist: ['duelist', 'arcanist'],
  essencebound: ['essencebound', 'cultivator'],
  cultivator_guardian: ['guardian', 'cultivator'],
  cultivator_berserker: ['berserker', 'cultivator'],
  hive_commander: ['hive_commander', 'beekeeper'],
  beekeeper_ranger: ['ranger', 'beekeeper'],
  cleric: ['cleric', 'beekeeper'],
  shapeshifter: ['shapeshifter', 'druid'],
  druid_cleric: ['cleric', 'druid'],
  druid_duelist: ['duelist', 'druid']
}

const classState = global.classTree
const ClassAttachments = Java.loadClass('com.cyberday1.neoorigins.attachment.OriginAttachments')
const ClassNetwork = Java.loadClass('com.cyberday1.neoorigins.network.NeoOriginsNetwork')
const ClassServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer')
const ClassDamageTags = Java.loadClass('net.minecraft.tags.DamageTypeTags')
const ClassMagicTags = Java.loadClass('net.neoforged.neoforge.common.Tags$DamageTypes')
const ClassAttributes = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes')
const ClassModifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier')
const ClassOperation = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation')
const ClassSlot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot')
const ClassEnemy = Java.loadClass('net.minecraft.world.entity.monster.Enemy')
const ClassNeutral = Java.loadClass('net.minecraft.world.entity.NeutralMob')
const ClassMob = Java.loadClass('net.minecraft.world.entity.Mob')
const ClassLiving = Java.loadClass('net.minecraft.world.entity.LivingEntity')
const ClassBox = Java.loadClass('net.minecraft.world.phys.AABB')
const ClassVec = Java.loadClass('net.minecraft.world.phys.Vec3')
const ClassEntityHit = Java.loadClass('net.minecraft.world.phys.EntityHitResult')
const ClassParticles = Java.loadClass('net.minecraft.core.particles.ParticleTypes')
const ClassSounds = Java.loadClass('net.minecraft.sounds.SoundEvents')
const ClassSource = Java.loadClass('net.minecraft.sounds.SoundSource')
const ClassId = Java.loadClass('net.minecraft.resources.ResourceLocation')
const EMPTY_HAND = ClassId.parse('modpack:empty_hand')

const countSkills = (player, ids) => ids.filter(id => hasSkill(player, id)).length
const serverTime = player => player.server.getTickCount()

const classOf = player => {
  const current = TreeOrigins.getOrigin(player, 'neoorigins:class')
  const name = current.isPresent() ? String(current.get()).replace('modpack:', '') : ''
  const entry = CLASS_IDS[name]
  return entry && entry[1] === treeName(player) ? entry[0] : null
}

// Starts the wait on a Class Skill once its effect is over, and shows it.
function startCooldown(player, power, ticks) {
  const data = player.getData(ClassAttachments.originData())
  data.setCooldownAtLeast('modpack:' + power, player.tickCount, Math.round(ticks))
  ClassNetwork.syncCooldownForPower(player, 'modpack:' + power, Math.round(ticks))
}

// The same for skills that start waiting right when the key is pressed. A tick
// later, because the origins mod shows its own short wait right after a key press.
const waitAfterKey = (player, power, ticks) => player.server.scheduleInTicks(1, () => startCooldown(player, power, ticks))

// Ends the wait at once.
function readyNow(player, power) {
  player.getData(ClassAttachments.originData()).setCooldown('modpack:' + power, player.tickCount, 0)
  ClassNetwork.syncCooldownForPower(player, 'modpack:' + power, 0)
}

// What the wait shrinks to with the two "ready 5% sooner" skills of a class.
const readySooner = (player, slot) => 1 - 0.05 * countSkills(player, ['q' + slot + '_01', 'q' + slot + '_11'])
// What the two "10% stronger" or "10% longer" skills of a class add.
const classPower = (player, slot) => 1 + 0.1 * countSkills(player, ['q' + slot + '_00', 'q' + slot + '_10'])

// Gives an effect without particles, but with its icon, so you can see how long an ability lasts.
const ClassEffect = Java.loadClass('net.minecraft.world.effect.MobEffectInstance')
function abilityEffect(player, effect, ticks, level) {
  player.addEffect(new ClassEffect(effect, ticks, level, true, false, true))
}

function syncClassTree(player) {
  const tree = treeOf('classes')
  if (tree === null) return
  const own = classOf(player)
  // While someone picks a new class they have none. Their skills stay saved.
  if (own === null) {
    if (tree.isUnlocked(player)) tree.lock(player)
    return
  }
  if (!tree.isUnlocked(player)) tree.unlock(player)
  const open = slot => String(tree.getSkill('s' + slot).get().getState(player)) === 'UNLOCKED'
  const changed = Object.keys(CLASS_SLOTS).some(name => name !== own && open(CLASS_SLOTS[name]))
  if (!changed && open(CLASS_SLOTS[own])) return
  if (changed) {
    tree.resetSkills(player)
    player.tell(Text.translate('Your class has changed, so you have all your class skill points back.'))
  }
  tree.getSkill('s' + CLASS_SLOTS[own]).get().unlock(player)
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide()) return
  if (player.tickCount % 20 === 0) syncClassTree(player)
  if (player.tickCount % 10 === 0) emptyHand(player)
  if (hasSkill(player, 'k5')) noChestplate(player)
  const hungrier = (hasSkill(player, 'k11') ? 1 : 0) + (treeName(player) === 'chef' ? TRAIT.hunger : 0)
  if (hungrier > 0) moreHunger(player, hungrier)
})

// Duelist keystone, "Empty Hand"
function emptyHand(player) {
  const speed = player.getAttribute(ClassAttributes.ATTACK_SPEED)
  const wanted = hasSkill(player, 'k6') && player.getOffhandItem().isEmpty()
  if (wanted === speed.hasModifier(EMPTY_HAND)) return
  if (wanted) speed.addTransientModifier(new ClassModifier(EMPTY_HAND, 0.25, ClassOperation.ADD_MULTIPLIED_BASE))
  else speed['removeModifier(net.minecraft.resources.ResourceLocation)'](EMPTY_HAND)
}

classState.shield = event => {
  if (event.entity instanceof ClassServerPlayer && hasSkill(event.entity, 'k6')) event.setBlocked(false)
}

// Shapeshifter keystone, "Wild Blood". Elytra are not chestplates.
function noChestplate(player) {
  const worn = player.getItemBySlot(ClassSlot.CHEST)
  if (worn.isEmpty() || !worn.hasTag('minecraft:chest_armor')) return
  player.setItemSlot(ClassSlot.CHEST, Item.of('minecraft:air'))
  player.give(worn)
  player.displayClientMessage(Text.translate('Fenrisblóð (Fenrir\'s Blood): you can\'t wear a chestplate.'), true)
}

// Feastmaster keystone, "Gourmet", and the Chef's weakness. Adds a share of the hunger once more.
const exhaustionBefore = {}
function moreHunger(player, share) {
  const id = String(player.uuid)
  const food = player.getFoodData()
  const now = food.getExhaustionLevel()
  const before = exhaustionBefore[id]
  // It drops by 4 whenever a food point is used up.
  if (before !== undefined && now > before) food.addExhaustion((now - before) * share)
  exhaustionBefore[id] = food.getExhaustionLevel()
}

ItemEvents.foodEaten(event => {
  const eater = event.player
  if (!eater || !hasSkill(eater, 'k11')) return
  const food = event.item.getFoodProperties(eater)
  if (food) eater.getFoodData().eat(food)
})

// Every hit on anything, before armor. Runs before the Voxelmancer's cubes.
classState.hit = event => {
  const victim = event.entity
  const source = event.source
  const attacker = source.actual
  if (!hitWithTraits(victim, attacker, event)) return
  if (victim instanceof ClassServerPlayer) {
    // Voxelmancer keystone, "Loose Pieces"
    if (source.immediate !== null && attacker !== victim && hasSkill(victim, 'k9')) {
      if (event.getAmount() < 3) return event.setCanceled(true)
      if (event.getAmount() > 8) event.setAmount(event.getAmount() * 1.25)
    }
    // Runecaster keystone, "Spellbound"
    if (hasSkill(victim, 'k7') && !source.is(ClassDamageTags.BYPASSES_INVULNERABILITY)) {
      event.setAmount(event.getAmount() * (source.is(ClassMagicTags.IS_MAGIC) ? 0.6 : 1.15))
    }
  }
  if (stopFall(victim, event) || parryHit(victim, event)) return
  hurtInRage(victim, event)
  hurtInTaunt(victim, event)
  hitWhileTricked(attacker, event)
  hurtNearUltimate(victim, attacker, event)
  if (!(attacker instanceof ClassServerPlayer) || attacker === victim) return
  const beeSting = source.immediate !== null && source.immediate.getTags().contains(CLASS_BEE)
  // Hive Commander, "One of Many". The bees' own bonus is counted in class_hive.js.
  if (hasSkill(attacker, 'k3') && !beeSting) event.setAmount(event.getAmount() * 0.7)
  if (hasSkill(attacker, 'k8')) event.setAmount(event.getAmount() * 0.8) // Illusionist, "Nobody"
  hitInRage(attacker, event)
  hitWithVolley(attacker, event)
  hitInForm(attacker, event)
  hitAfterDash(attacker, event)
  hitAfterStep(attacker, event)
  hitFromHiding(attacker, event)
  hitNearDecoy(attacker, victim)
}

const isFriend = (player, other) => {
  if (!player.getTeam() && !other.getTeam()) return true
  return player.getTeam() !== null && player.getTeam().isAlliedTo(other.getTeam())
}

// Whom a Class Skill may hurt: monsters, anything that attacks its owner, and
// players who can be fought and aren't on the same team.
function isTarget(owner, entity) {
  if (entity === owner || !entity.isAlive() || entity.isSpectator()) return false
  if (entity instanceof ClassServerPlayer) return !isFriend(owner, entity) && owner.canHarmPlayer(entity)
  return entity instanceof ClassEnemy || (entity instanceof ClassMob && entity.getTarget() === owner)
}
// The same for skills that aim by themselves: they leave calm endermen and piglins alone.
function isThreat(owner, entity) {
  if (entity instanceof ClassServerPlayer || !isTarget(owner, entity)) return false
  return !(entity instanceof ClassNeutral) || entity.getTarget() !== null
}
const listOf = found => {
  const list = []
  found.forEach(entry => { list.push(entry) })
  return list
}
// Everything alive in a circle around a point.
function livingNear(level, x, y, z, range) {
  const box = new ClassBox(x - range, y - range, z - range, x + range, y + range, z + range)
  const middle = new ClassVec(x, y, z)
  return listOf(level.getEntitiesOfClass(ClassLiving, box)).filter(entity => entity.isAlive() && !entity.isSpectator() && entity.getBoundingBox().distanceToSqr(middle) <= range * range)
}
// The player and their friends within a range.
const friendsNear = (player, range) => listOf(player.level.players).filter(other => other.isAlive() && !other.isSpectator() && other.distanceToSqr(player) <= range * range && (other === player || isFriend(player, other)))

// Things that the classes put into the world. The tag is given after spawning:
// one that arrives with it was left behind in a saved chunk, and is refused.
const CLASS_THING = 'modpack.class_thing'
const CLASS_BEE = 'modpack.class_bee'
;['minecraft:block_display', 'minecraft:item_display', 'minecraft:text_display', 'minecraft:interaction', 'minecraft:bee', 'minecraft:armor_stand'].forEach(type => {
  EntityEvents.spawned(type, event => {
    if (event.entity.getTags().contains(CLASS_THING)) event.cancel()
  })
})
function spawnThing(level, type, x, y, z, nbt) {
  const thing = level.createEntity(type)
  thing.mergeNbt(nbt)
  thing.setPos(x, y, z)
  thing.spawn()
  thing.addTag(CLASS_THING)
  return thing
}
// The floor below a point, or null if there is none within a few blocks.
function floorBelow(player, from, depth) {
  const hit = clipBlocks(player.level, from, from.subtract(0, depth, 0), player)
  return hit.getType() === VoxelHitType.MISS ? null : hit.getLocation()
}

classState.touch = event => {
  if (!event.getTarget().getTags().contains(CLASS_THING)) return
  event.setCanceled(true)
  if (event.entity instanceof ClassServerPlayer) wrenchTurret(event.entity, event.getTarget())
}

classState.impact = event => {
  if (event.getProjectile().level.isClientSide()) return
  splashDish(event)
  hitWithBolt(event)
  landVolley(event)
  landSecond(event)
  landRain(event)
}

classState.target = event => {
  const target = event.getNewAboutToBeSetTarget()
  const mob = event.entity
  if (target instanceof ClassServerPlayer && mob instanceof ClassEnemy && isVanished(target)) return event.setCanceled(true)
  if (target !== null && leavesAlone(mob, target)) return event.setCanceled(true)
  if (target !== null && keepsTricked(mob, target)) return event.setCanceled(true)
  if (target instanceof ClassServerPlayer && (isHidden(target) || decoyCovers(target, mob))) return event.setCanceled(true)
  if (target !== null && keepsTaunted(mob, target)) event.setCanceled(true)
}

// Cleric keystone, "Shared Breath"
let sharingBreath = false
classState.heal = event => {
  const player = event.entity
  if (player instanceof ClassServerPlayer) healWithTraits(player, event)
  if (sharingBreath || !(player instanceof ClassServerPlayer) || !hasSkill(player, 'k4')) return
  const share = Math.min(event.getAmount(), player.maxHealth - player.health) / 2
  if (share <= 0) return
  sharingBreath = true
  try {
    player.level.players.forEach(other => {
      if (other.uuid.equals(player.uuid) || !other.isAlive() || other.distanceToSqr(player) > 64) return
      if (isFriend(player, other)) other.heal(share)
    })
  } finally {
    sharingBreath = false
  }
}

EntityEvents.death(event => {
  const player = event.source.player
  if (!player || player === event.entity) return
  // Essencebound keystone, "Slow Harvest". Not counted as healing, or it would be halved too.
  if (hasSkill(player, 'k13') && player.isAlive()) player.setHealth(Math.min(player.maxHealth, player.health + 4))
  killFromHiding(player, event.entity)
  killAfterDash(player)
  gatherEssence(player, event.entity)
})

PlayerEvents.loggedOut(event => { delete exhaustionBefore[String(event.player.uuid)] })

// /respec class, next to /respec for the origin's tree
ServerEvents.commandRegistry(event => {
  const Commands = event.commands
  event.register(Commands.literal('respec').then(Commands.literal('class').executes(context => {
    const player = context.source.getPlayerOrException()
    const tree = treeOf('classes')
    if (tree === null || !tree.isUnlocked(player) || tree.getSpentPoints(player) === 0) {
      player.tell(Text.translate('You have no class skill points to take back.'))
      return 0
    }
    if (!player.isCreative() && player.experienceLevel < RESPEC_COST) {
      player.tell(Text.translate('Resetting your class skills costs %s experience levels.', String(RESPEC_COST)))
      return 0
    }
    if (!player.isCreative()) player.giveExperienceLevels(-RESPEC_COST)
    tree.resetSkills(player)
    syncClassTree(player)
    player.tell(Text.translate('Your class skills are reset and you have all your points back.'))
    return 1
  })))
})
