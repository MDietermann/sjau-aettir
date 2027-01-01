// The strengths and the weakness that every origin has from the start, and the
// skills of the origin trees that need a script. Loaded after class_tree.js, which
// has most of the helpers and passes on every hit. Traits that only change an
// attribute, like faster mining, are in the origin pack (tools/origin_traits.py).
const TRAIT = {
  magic: 0.75, hearthFire: 0.5, waxFire: 1.5, homesick: 0.85, dark: 0.5, // factors for damage and healing
  hunger: 0.3, appetite: 0.25,
  healEvery: 80, sunEvery: 100,      // ticks for half a heart on farmland and in the sun
  grow: 5, growRange: 4,             // crops tried every second, and how far away
  moreGrow: 21, moreRange: 6,        // Living Soil: twice as many for the bigger field
  veinChance: 0.1, harvestChance: 0.2, lunchChance: 0.2, leftoverChance: 0.15, mealChance: 0.25, twinChance: 0.25, lookAwayChance: 0.15,
  caveHeight: 50, oreRange: 6, oreTicks: 80, oreWait: 300, mostOres: 40,
  tearTicks: 20, stillTicks: 60, forgetTicks: 60, angryTicks: 600,
  orbMana: 5, studyMana: 5, hearthRange: 5, hearthFriends: 8, hearthEvery: 60, hiveRange: 24, lunchFood: 2
}
const traitEvents = global.originTraits
const traitState = { eyes: {}, still: {}, webs: {}, ores: {}, forgot: {}, hitAnimals: {}, appetite: {}, halving: {} }

const EffectResult = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable$Result')
const TraitEffects = Java.loadClass('net.minecraft.world.effect.MobEffects')
const TraitAnimal = Java.loadClass('net.minecraft.world.entity.animal.Animal')
const TraitHashMap = Java.loadClass('java.util.HashMap')
const TraitItem = Java.loadClass('net.minecraft.world.entity.item.ItemEntity')
const TraitStates = Java.loadClass('net.minecraft.world.level.block.state.properties.BlockStateProperties')
const TraitStack = Java.loadClass('net.minecraft.world.item.ItemStack')
const TraitOccupancy = Java.loadClass('net.minecraft.world.entity.ai.village.poi.PoiManager$Occupancy')
const TraitComponents = Java.loadClass('net.minecraft.core.component.DataComponents')
const TraitData = Java.loadClass('net.minecraft.world.item.component.CustomData')
const TraitLore = Java.loadClass('net.minecraft.world.item.component.ItemLore')
const TraitTag = Java.loadClass('net.minecraft.nbt.CompoundTag')
const TraitList = Java.loadClass('java.util.List')

const FAR_WORLDS = ['minecraft:the_nether', 'minecraft:the_end']
// Whether a block has a tag. Looked up once for each block, because the ore sense asks about thousands.
const blockTag = id => {
  const known = new TraitHashMap()
  return state => {
    const block = state.getBlock()
    if (!known.containsKey(block)) known.put(block, state.getTags().anyMatch(tag => String(tag.location()) === id) ? 'yes' : 'no')
    return String(known.get(block)) === 'yes'
  }
}
const isOre = blockTag('c:ores'), isBookshelf = blockTag('c:bookshelves'), isBookPower = blockTag('minecraft:enchantment_power_provider'), isCampfire = blockTag('minecraft:campfires')
const isOrigin = (entity, name) => entity instanceof ClassServerPlayer && treeName(entity) === name
const isRipe = state => state.getBlock() instanceof CropBlock && state.getBlock().isMaxAge(state)
const giveMana = (player, amount) => {
  const mana = ArsCapabilities.getMana(player)
  if (mana) mana.addMana(amount)
}
// True if any block around the player fits, a few blocks up and down.
const blockNear = (player, range, fits) => player.level.getBlockStates(player.getBoundingBox().inflate(range, 2, range)).anyMatch(state => fits(state))

// Called first for everything that hurts anyone, before armor. False if nothing is left of it.
function hitWithTraits(victim, attacker, event) {
  const source = event.source
  if (attacker instanceof ClassServerPlayer) {
    if (victim instanceof TraitAnimal) traitState.hitAnimals[String(victim.uuid)] = attacker.server.getTickCount() + TRAIT.angryTicks
    stopHiding(attacker)
    if (treeName(attacker) === 'cultivator' && FAR_WORLDS.includes(String(attacker.level.dimension))) event.setAmount(event.getAmount() * TRAIT.homesick)
  }
  if (!(victim instanceof ClassServerPlayer)) return true
  stopHiding(victim)
  const origin = treeName(victim)
  const fire = source.is(ClassDamageTags.IS_FIRE)
  if (origin === 'beekeeper' && attacker instanceof BeeClass) {
    event.setCanceled(true)
    return false
  }
  if (source.is(ClassDamageTags.IS_FALL) && hasSkill(victim, 'soft_fall') && victim.isShiftKeyDown()) {
    event.setCanceled(true)
    return false
  }
  if (origin === 'arcanist' && source.is(ClassMagicTags.IS_MAGIC)) event.setAmount(event.getAmount() * TRAIT.magic)
  if (origin === 'chef' && fire) event.setAmount(event.getAmount() * TRAIT.hearthFire)
  if (origin === 'beekeeper' && fire) event.setAmount(event.getAmount() * TRAIT.waxFire)
  if (attacker instanceof ClassMob && attacker.maxHealth < BOSS_HEALTH && hasSkill(victim, 'look_away') && Math.random() < TRAIT.lookAwayChance) {
    traitState.forgot[String(attacker.uuid)] = { player: String(victim.uuid), until: serverTime(victim) + TRAIT.forgetTicks }
    attacker.setTarget(null)
  }
  return true
}

// Called when a mob is about to go for something. True if it should leave it alone.
function leavesAlone(mob, target) {
  if (!(target instanceof ClassServerPlayer)) return false
  if (mob instanceof BeeClass && treeName(target) === 'beekeeper') return true
  const forgot = traitState.forgot[String(mob.uuid)]
  if (forgot === undefined) return false
  if (serverTime(target) >= forgot.until) {
    delete traitState.forgot[String(mob.uuid)]
    return false
  }
  return forgot.player === String(target.uuid)
}

// Called for all healing of a player.
function healWithTraits(player, event) {
  if (player.y < 0 && treeName(player) === 'druid') event.setAmount(event.getAmount() * TRAIT.dark)
}

traitEvents.effect = event => {
  const player = event.getEntity()
  if (!(player instanceof ClassServerPlayer)) return
  const effect = event.getEffectInstance()
  if (effect.is(TraitEffects.POISON) && treeName(player) === 'beekeeper') {
    event.setResult(EffectResult.DO_NOT_APPLY)
    if (hasSkill(player, 'hive')) player.server.scheduleInTicks(1, () => boost(player, 'minecraft:regeneration', 110, 0))
    return
  }
  const id = String(player.uuid)
  if (!effect.is(TraitEffects.MOVEMENT_SLOWDOWN) || effect.getDuration() < 2 || traitState.halving[id] || !hasSkill(player, 'slippery')) return
  event.setResult(EffectResult.DO_NOT_APPLY)
  const shorter = new ClassEffect(effect.getEffect(), Math.ceil(effect.getDuration() / 2), effect.getAmplifier(), effect.isAmbient(), effect.isVisible(), effect.showIcon())
  player.server.scheduleInTicks(1, () => {
    traitState.halving[id] = true
    try { player.addEffect(shorter) } finally { delete traitState.halving[id] }
  })
}

// Everything that a broken block drops, once more.
function dropTwice(event) {
  const drops = event.getDrops()
  listOf(drops).forEach(drop => drops.add(new TraitItem(event.getLevel(), drop.x, drop.y, drop.z, drop.item.copy())))
}
traitEvents.drops = event => {
  const player = event.getBreaker()
  if (!(player instanceof ClassServerPlayer)) return
  const state = event.getState()
  if (isRipe(state)) {
    if (hasSkill(player, 'second_harvest') && Math.random() < TRAIT.harvestChance) dropTwice(event)
    if (hasSkill(player, 'field_lunch') && Math.random() < TRAIT.lunchChance) player.getFoodData().eat(1, 0.5)
  } else if (hasSkill(player, 'rich_vein') && isOre(state) && Math.random() < TRAIT.veinChance) {
    // Not when the ore itself drops, or it could be placed and broken again and again.
    let itself = state.getBlock().asItem()
    if (!listOf(event.getDrops()).some(drop => drop.item.getItem() === itself)) dropTwice(event)
  }
}

traitEvents.trample = event => {
  if (event.getEntity() instanceof ClassServerPlayer && hasSkill(event.getEntity(), 'light_feet')) event.setCanceled(true)
}
traitEvents.enchant = event => {
  if (event.entity instanceof ClassServerPlayer && hasSkill(event.entity, 'old_letters')) event.entity.giveExperienceLevels(1)
}
traitEvents.orb = event => {
  if (event.entity instanceof ClassServerPlayer && hasSkill(event.entity, 'second_reading')) giveMana(event.entity, TRAIT.orbMana)
}
// How well a mob sees someone. Rabbits, foxes and cats run from what they see.
traitEvents.seen = event => {
  const animal = event.getLookingEntity()
  if (!(animal instanceof TraitAnimal) || !isOrigin(event.getEntity(), 'druid')) return
  const angry = traitState.hitAnimals[String(animal.uuid)]
  if (angry === undefined || angry < serverTime(event.getEntity())) event.modifyVisibility(0)
}
traitEvents.boneMeal = event => {
  const player = event.getPlayer()
  if (player instanceof ClassServerPlayer && !player.isCreative() && event.isValidBonemealTarget() && hasSkill(player, 'green_thumb') && Math.random() < TRAIT.mealChance) event.getStack().grow(1)
}
traitEvents.baby = event => {
  const player = event.getCausedByPlayer()
  const parent = event.getParentA(), other = event.getParentB()
  if (player instanceof ClassServerPlayer && parent instanceof BeeClass && treeName(player) === 'beekeeper') countBee(player, 'bred')
  if (!(player instanceof ClassServerPlayer) || !(parent instanceof TraitAnimal) || !hasSkill(player, parent instanceof BeeClass ? 'twin_brood' : 'twin_herd') || Math.random() >= TRAIT.twinChance) return
  player.server.scheduleInTicks(1, () => {
    const twin = parent.getBreedOffspring(parent.level, other)
    if (twin === null) return
    twin.setBaby(true)
    twin.setPos(parent.x, parent.y, parent.z)
    parent.level.addFreshEntityWithPassengers(twin)
    parent.level.sendParticles(ClassParticles.HEART, parent.x, parent.y + 1, parent.z, 6, 0.4, 0.4, 0.4, 0)
  })
}

// A cooked meal that went through the hands of a cook who knows "Packed Lunch".
const isPacked = stack => {
  const data = stack.get(TraitComponents.CUSTOM_DATA)
  return data !== null && data !== undefined && data.contains('modpack_lunch')
}
function packLunches(player) {
  const inventory = player.getInventory()
  const packed = []
  for (let i = 0; i < 36; i++) {
    let stack = inventory.getItem(i)
    if (stack.isEmpty() || !stack.hasTag('modpack:chef_food')) continue
    if (!isPacked(stack)) {
      let tag = new TraitTag()
      tag.putBoolean('modpack_lunch', true)
      stack.set(TraitComponents.CUSTOM_DATA, TraitData.of(tag))
      stack.set(TraitComponents.LORE, new TraitLore(TraitList.of(Text.translate('Packed Lunch: fills 2 points more').gold())))
      // Onto a stack that was packed before, so that the meals don't fill the bag.
      let place = packed.filter(other => other.count < other.maxStackSize && TraitStack.isSameItemSameComponents(other, stack))[0]
      if (place) {
        let moved = Math.min(stack.count, place.maxStackSize - place.count)
        place.grow(moved)
        stack.shrink(moved)
      }
    }
    if (!stack.isEmpty()) packed.push(stack)
  }
}

ItemEvents.foodEaten(event => {
  const eater = event.player
  if (!eater) return
  const food = event.item.getFoodProperties(eater)
  if (!food) return
  if (isPacked(event.item)) eater.getFoodData().eat(TRAIT.lunchFood, 0.5)
  if (treeName(eater) === 'chef') {
    // Small foods add up until they make a whole point.
    let id = String(eater.uuid)
    let more = (traitState.appetite[id] || 0) + food.nutrition() * TRAIT.appetite
    eater.getFoodData().eat(Math.floor(more + 0.001), 0.5)
    traitState.appetite[id] = more - Math.floor(more + 0.001)
  }
  if (!hasSkill(eater, 'leftovers') || eater.isCreative() || Math.random() >= TRAIT.leftoverChance) return
  const kept = event.item.copyWithCount(1)
  const empty = food.usingConvertsTo().orElse(null)
  eater.server.scheduleInTicks(1, () => {
    if (empty !== null) { // the empty bowl goes back to the food that was kept
      let inventory = eater.getInventory()
      let slot = inventory.findSlotMatchingItem(empty)
      if (slot >= 0) inventory.removeItem(slot, 1)
    }
    eater.give(kept)
    eater.displayClientMessage(Text.translate('Leftovers: you kept some for later.'), true)
  })
})

// Sees in the dark. The effect is longer than it needs to be, because it flickers near its end.
function seeInTheDark(player, id) {
  const deep = player.y < 0 || (hasSkill(player, 'cat_eyes') && player.y < TRAIT.caveHeight && !player.level.canSeeSky(player.blockPosition()))
  if (deep && treeName(player) === 'tinkerer') {
    traitState.eyes[id] = true
    player.addEffect(new ClassEffect(TraitEffects.NIGHT_VISION, 300, 0, true, false, false))
  } else if (traitState.eyes[id]) {
    delete traitState.eyes[id]
    // One from a potion is longer or not ambient, and stays.
    const effect = player.getEffect(TraitEffects.NIGHT_VISION)
    if (effect && effect.isAmbient() && effect.getDuration() <= 300) player.removeEffect(TraitEffects.NIGHT_VISION)
  }
}

function senseOres(player, id) {
  const now = serverTime(player)
  if (!player.isShiftKeyDown() || now < (traitState.ores[id] || 0) || player.level.canSeeSky(player.blockPosition())) return
  const level = player.level, at = player.blockPosition(), range = TRAIT.oreRange
  const found = []
  for (let x = -range; x <= range; x++) for (let y = -range; y <= range; y++) for (let z = -range; z <= range; z++) {
    let spot = at.offset(x, y, z)
    let state = level.getBlockState(spot)
    if (isOre(state) && x * x + y * y + z * z <= range * range) found.push({ spot: spot, id: String(level.getBlock(spot).id), far: x * x + y * y + z * z })
  }
  traitState.ores[id] = now + (found.length > 0 ? TRAIT.oreWait : 20)
  if (found.length === 0) return
  const signs = found.sort((a, b) => a.far - b.far).slice(0, TRAIT.mostOres).map(ore => spawnThing(level, 'minecraft:block_display', ore.spot.x, ore.spot.y, ore.spot.z, {
    block_state: { Name: ore.id }, Glowing: true, glow_color_override: 16763972,
    transformation: { translation: [0.02, 0.02, 0.02], left_rotation: [0.0, 0.0, 0.0, 1.0], scale: [0.96, 0.96, 0.96], right_rotation: [0.0, 0.0, 0.0, 1.0] }
  }))
  sound(level, player, ClassSounds.AMETHYST_BLOCK_CHIME, 1, 0.7)
  player.server.scheduleInTicks(TRAIT.oreTicks, () => signs.forEach(sign => sign.discard()))
}

function stopHiding(player) {
  const id = String(player.uuid)
  if (traitState.still[id] !== undefined && traitState.still[id].hidden) player.removeEffect(TraitEffects.INVISIBILITY)
  delete traitState.still[id]
}
function standStill(player, id) {
  const now = serverTime(player)
  const before = traitState.still[id]
  const still = player.isShiftKeyDown() && player.onGround()
  if (!still || before === undefined || before.at.distanceToSqr(player.position()) > 0.0025) {
    if (before !== undefined) stopHiding(player)
    if (still) traitState.still[id] = { at: player.position(), since: now, hidden: false }
    return
  }
  if (now - before.since < TRAIT.stillTicks) return
  before.hidden = true
  abilityEffect(player, TraitEffects.INVISIBILITY, 25, 0)
}

function tearWebs(player, id) {
  const spots = [player.blockPosition(), player.blockPosition().above()].filter(spot => String(player.level.getBlock(spot).id) === 'minecraft:cobweb')
  if (spots.length === 0) {
    delete traitState.webs[id]
    return
  }
  const now = serverTime(player)
  if (traitState.webs[id] === undefined) traitState.webs[id] = now
  if (now - traitState.webs[id] < TRAIT.tearTicks) return
  spots.forEach(spot => player.level.destroyBlock(spot, false, player))
}

const isHot = state => (isCampfire(state) || state.getBlock() === HEARTH_STOVE) && String(state.getOptionalValue(TraitStates.LIT).orElse(null)) === 'true'
const HEARTH_STOVE = Block.getBlock('farmersdelight:stove')

// Things that belong to one origin, once a second.
const EVERY_SECOND = {
  tinkerer: (player, id) => seeInTheDark(player, id),
  chef: (player, id, turn) => {
    if (hasSkill(player, 'packed_lunch')) packLunches(player)
    if (turn % (TRAIT.hearthEvery / 20) === 0 && hasSkill(player, 'warm_hearth') && blockNear(player, TRAIT.hearthRange, isHot)) {
      friendsNear(player, TRAIT.hearthFriends).forEach(friend => friend.heal(1))
    }
  },
  arcanist: (player, id, turn) => {
    if (turn % 2 === 0 && hasSkill(player, 'quiet_study') && blockNear(player, 4, state => isBookshelf(state) || isBookPower(state) || state.getBlock() === STUDY_TABLE)) giveMana(player, TRAIT.studyMana * 2)
  },
  cultivator: (player, id, turn) => {
    if (hasSkill(player, 'living_soil')) growCrops(player, TRAIT.moreRange, TRAIT.moreGrow)
    else growCrops(player, TRAIT.growRange, TRAIT.grow)
    if (turn % (TRAIT.healEvery / 20) === 0 && String(player.level.getBlock(BlockPosition.containing(player.x, player.y - 0.1, player.z)).id).endsWith('farmland')) player.heal(1)
  },
  beekeeper: player => {
    if (hasSkill(player, 'bee_line') && player.level.getPoiManager().getCountInRange(isHive, player.blockPosition(), TRAIT.hiveRange, TraitOccupancy.ANY) > 0) abilityEffect(player, TraitEffects.MOVEMENT_SPEED, 50, 0)
  },
  druid: (player, id, turn) => {
    if (turn % (TRAIT.sunEvery / 20) === 0 && player.level.isDay() && player.level.canSeeSky(player.blockPosition())) player.heal(1)
    if (hasSkill(player, 'rain_walker') && player.level.isRainingAt(player.blockPosition().above())) abilityEffect(player, TraitEffects.MOVEMENT_SPEED, 50, 0)
  }
}
const isHive = kind => kind.tags().anyMatch(tag => String(tag.location()) === 'minecraft:bee_home')
const STUDY_TABLE = Block.getBlock('minecraft:enchanting_table')

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide() || !player.isAlive()) return
  const id = String(player.uuid)
  if (player.tickCount % 5 === 0) {
    if (hasSkill(player, 'stand_still')) standStill(player, id)
    if (hasSkill(player, 'slippery')) tearWebs(player, id)
    if (hasSkill(player, 'ore_sense')) senseOres(player, id)
  }
  if (player.tickCount % 20 !== 0) return
  const origin = treeName(player)
  if (origin !== 'tinkerer' && traitState.eyes[id]) seeInTheDark(player, id)
  if (EVERY_SECOND[origin]) EVERY_SECOND[origin](player, id, player.tickCount / 20)
})

// Forget old animals and monsters now and then.
ServerEvents.tick(event => {
  const now = event.server.getTickCount()
  if (now % 1200 !== 0) return
  Object.keys(traitState.hitAnimals).forEach(id => { if (traitState.hitAnimals[id] < now) delete traitState.hitAnimals[id] })
  Object.keys(traitState.forgot).forEach(id => { if (traitState.forgot[id].until < now) delete traitState.forgot[id] })
})
PlayerEvents.loggedOut(event => {
  const id = String(event.player.uuid)
  ;['eyes', 'still', 'webs', 'ores', 'appetite'].forEach(kind => { delete traitState[kind][id] })
})
