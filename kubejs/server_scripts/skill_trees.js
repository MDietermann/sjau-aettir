// Each origin has one skill tree in kubejs/data/modpack/puffish_skills, written
// by skill_trees.py. A tree is locked for everyone who isn't that origin.
// This file also gives the experience that Pufferfish's Skills can't count
// itself, and runs some of the special skills. The others are in origin_traits.js.
const TREE_ORIGINS = ['tinkerer', 'voxel', 'arcanist', 'chef', 'cultivator', 'beekeeper', 'druid']
const RESPEC_COST = 10 // vanilla levels

const TreeOrigins = Java.loadClass('com.cyberday1.neoorigins.api.NeoOriginsAPI')
const SkillsAPI = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI')
const ResourceId = Java.loadClass('net.minecraft.resources.ResourceLocation')
const CropBlock = Java.loadClass('net.minecraft.world.level.block.CropBlock')
const BeeClass = Java.loadClass('net.minecraft.world.entity.animal.Bee')
const BlockPosition = Java.loadClass('net.minecraft.core.BlockPos')
const ItemRegistry = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ITEM
const ArsCapabilities = Java.loadClass('com.hollingsworth.arsnouveau.setup.registry.CapabilityRegistry')

const treeOf = name => SkillsAPI.getCategory(ResourceId.parse('modpack:' + name)).orElse(null)
const treeName = player => {
  const current = TreeOrigins.getOrigin(player, 'neoorigins:origin')
  const id = current.isPresent() ? String(current.get()) : ''
  return id.startsWith('modpack:') ? id.substring(8) : null
}
const hasSkill = (player, tag) => player.getTags().contains('modpack.' + tag)
const giveXp = (player, origin, amount) => {
  if (treeName(player) !== origin) return
  const tree = treeOf(origin)
  if (tree !== null && tree.isUnlocked(player)) tree.getExperience().get().addTotal(player, amount)
}
const boost = (player, effect, ticks, level) => {
  if (!player.hasEffect(effect)) player.potionEffects.add(effect, ticks, level, true, false)
}

// Items made by each origin's mod, used to give experience for crafting them.
ServerEvents.tags('item', event => {
  ['create', 'ars_nouveau', 'productivebees', 'botania'].forEach(mod => event.add('modpack:from_' + mod, '@' + mod))
})

PlayerEvents.tick(event => {
  const player = event.player
  if (player.tickCount % 20 !== 0) return

  const own = treeName(player)
  TREE_ORIGINS.forEach(name => {
    const tree = treeOf(name)
    if (tree === null) return
    if (name === own && !tree.isUnlocked(player)) tree.unlock(player)
    if (name !== own && tree.isUnlocked(player)) tree.lock(player)
  })

  if (own === 'chef') countMeals(player)
  if (hasSkill(player, 'deep_shift') && player.y < 0) abilityEffect(player, TraitEffects.DIG_SPEED, 60, 0)
  if (hasSkill(player, 'rooted')) growRoots(player)
})

// Cooking pots count as crafting in the statistics but nowhere else.
function countMeals(player) {
  let total = 0
  Ingredient.of('#modpack:chef_food').itemIds.forEach(id => {
    total += player.stats.getItemsCrafted(ItemRegistry.get(ResourceId.parse(id)))
  })
  const data = player.persistentData
  const before = data.contains('modpackMeals') ? data.getInt('modpackMeals') : total
  data.putInt('modpackMeals', total)
  if (total <= before) return
  masteryCount(player, 'cooked', total - before)
  giveXp(player, 'chef', (total - before) * 2)
}

function growRoots(player) {
  const ground = player.level.getBlock(player.blockPosition().below())
  const rooted = ground.hasTag('minecraft:dirt') && ground.id !== 'minecraft:dirt'
  if (rooted && player.level.isDay() && player.level.canSeeSky(player.blockPosition())) {
    // Regeneration heals every 50 ticks, so a shorter effect would do nothing.
    boost(player, 'minecraft:regeneration', 110, 0)
  }
}

function growCrops(player, range, count) {
  const level = player.level
  const at = player.blockPosition()
  for (let i = 0; i < count; i++) {
    let spot = new BlockPosition(at.x + Math.floor(Math.random() * (range * 2 + 1)) - range, at.y + Math.floor(Math.random() * 3) - 1, at.z + Math.floor(Math.random() * (range * 2 + 1)) - range)
    let block = level.getBlock(spot)
    if (block.hasTag('minecraft:crops')) block.blockState.randomTick(level, spot, level.random)
  }
}

// Honey taken from any full hive or nest by hand.
BlockEvents.rightClicked(event => {
  if (!event.block.hasTag('minecraft:beehives') || String(event.block.properties.honey_level) !== '5') return
  const bottle = event.item.id === 'minecraft:glass_bottle'
  if (!bottle && !event.item.hasTag('c:tools/shear')) return
  giveXp(event.player, 'beekeeper', 10)
  if (hasSkill(event.player, 'full_jars')) event.player.give(bottle ? 'minecraft:honey_bottle' : 'minecraft:honeycomb')
})

EntityEvents.death(event => {
  const player = event.source.player
  if (!player || !event.entity.isMonster() || !hasSkill(player, 'mana_harvest')) return
  const mana = ArsCapabilities.getMana(player)
  if (mana) mana.addMana(50)
})

EntityEvents.afterHurt('minecraft:player', event => {
  const player = event.entity
  if (!hasSkill(player, 'scatter') || player.health <= 0 || player.health > player.maxHealth * 0.3) return
  const data = player.persistentData
  const now = player.level.time
  if (data.contains('modpackScatter') && now - data.getLong('modpackScatter') < 1200) return
  data.putLong('modpackScatter', now)
  player.potionEffects.add('minecraft:speed', 100, 1, true, false)
  player.potionEffects.add('minecraft:resistance', 100, 1, true, false)
})

ItemEvents.foodEaten(event => {
  const eater = event.player
  if (!eater || !hasSkill(eater, 'family_table')) return
  eater.level.players.forEach(other => {
    if (other === eater || other.uuid.equals(eater.uuid) || other.distanceToSqr(eater) > 64) return
    other.getFoodData().eat(3, 0.5)
    other.potionEffects.add('minecraft:regeneration', 110, 0, true, false)
  })
})

ServerEvents.commandRegistry(event => {
  const Commands = event.commands
  event.register(Commands.literal('respec').requires(source => source.isPlayer()).executes(context => {
    const player = context.source.getPlayerOrException()
    const tree = treeOf(treeName(player))
    if (tree === null || tree.getSpentPoints(player) === 0) {
      player.tell(Text.translate('You have no skill points to take back.'))
      return 0
    }
    if (!player.isCreative() && player.experienceLevel < RESPEC_COST) {
      player.tell(Text.translate('Resetting your skills costs %s experience levels.', String(RESPEC_COST)))
      return 0
    }
    if (!player.isCreative()) player.giveExperienceLevels(-RESPEC_COST)
    tree.resetSkills(player)
    player.tell(Text.translate('Your skills are reset and you have all your points back.'))
    return 1
  }))
})
