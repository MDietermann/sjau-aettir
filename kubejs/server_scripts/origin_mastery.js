// Mastery ranks: how far a player has come in the mod of their origin. Five ranks of
// three tasks, two of them finish a rank. The tasks are in tools/mastery.py, which writes
// origin_mastery_tasks.js and the advancements that show them.
// A rank lets the player use more points in both skill trees, and allows the second
// ability (rank 1) and the ultimate (rank 3). Points above the limit are kept back, never lost.
// This file also gives the experience for work with the mods that the skill mod can't count.
const MASTERY = {
  secondRank: 1, ultimateRank: 3, tasksForRank: 2,
  taskXp: 60, discoveryXp: 5,                          // a finished task, and every new item of the own mod
  worksEvery: 600, worksRange: 24, mostWorks: 5,       // ticks, blocks: 1 point for every kind of running machine or fed flower
  manaPerXp: 40, spellKill: 1.25, swarmKill: 1.5,
  shapeXp: 25, skillXp: 40, glyphXp: 15, newMealXp: 20, newCropXp: 40,
  killsPerChunk: 15, chunkTicks: 6000                  // like the skill mod's own limit against monster farms
}
const MASTERY_MODS = { tinkerer: 'create', arcanist: 'ars_nouveau', chef: 'farmersdelight', cultivator: 'mysticalagriculture', beekeeper: 'productivebees', druid: 'botania' }
// ranks: by player, the origin and rank from the last look. least: a rank everyone has at least, for tests.
const masteryState = { ranks: {}, least: 0, mana: {}, chunkKills: {} }

const HELD_POINTS = Java.loadClass('net.minecraft.resources.ResourceLocation').parse('modpack:above_mastery')
const SwarmStates = Java.loadClass('fr.skindeep.server.ServerPowerStates')
const SwarmSkills = Java.loadClass('fr.skindeep.server.SkillProgress')
const SpellDamage = Java.loadClass('com.hollingsworth.arsnouveau.api.util.DamageUtil$SpellDamageSource')
const KineticBlock = Java.loadClass('com.simibubi.create.content.kinetics.base.KineticBlockEntity')
const GivingFlower = Java.loadClass('velrondevs.botania.api.block_entity.GeneratingFlowerBlockEntity')
const WorkingFlower = Java.loadClass('velrondevs.botania.api.block_entity.FunctionalFlowerBlockEntity')
const MasteryCrop = Java.loadClass('com.blakebr0.mysticalagriculture.block.MysticalCropBlock')
const MasteryNbt = Java.loadClass('net.minecraft.nbt.CompoundTag')

ServerEvents.tags('item', event => {
  ['farmersdelight', 'mysticalagriculture'].forEach(mod => event.add('modpack:from_' + mod, '@' + mod))
})

// What a player has done in one mod: numbers by name, plus "seen", "done" and other lists as compounds.
function masteryData(player, origin) {
  const data = player.persistentData
  if (!data.contains('modpackMastery')) data.put('modpackMastery', new MasteryNbt())
  const all = data.getCompound('modpackMastery')
  if (!all.contains(origin)) all.put(origin, new MasteryNbt())
  return all.getCompound(origin)
}
const masteryCount = (player, name, amount) => {
  const own = treeName(player)
  if (own === null) return
  const data = masteryData(player, own)
  data.putInt(name, data.getInt(name) + amount)
}
// Adds a name to a list and counts it. True if it is new.
function masteryNew(player, origin, list, name) {
  const data = masteryData(player, origin)
  if (!data.contains(list + 'List')) data.put(list + 'List', new MasteryNbt())
  const known = data.getCompound(list + 'List')
  if (known.contains(name)) return false
  known.putBoolean(name, true)
  data.putInt(list, data.getInt(list) + 1)
  return true
}

const advancementOf = (player, id) => player.server.getAdvancements().get(ResourceId.parse(id))
const hasAdvancement = (player, id) => {
  const holder = advancementOf(player, id)
  return holder !== null && player.getAdvancements().getOrStartProgress(holder).isDone()
}
// The advancement screen opens on the player's own tasks next time.
function openMasteryTab(player) {
  const root = advancementOf(player, 'modpack:mastery/' + treeName(player) + '/root')
  // A moment later, because a new tab reaches the player's game only at the end of the tick.
  if (root !== null) player.server.scheduleInTicks(5, () => { if (!player.isRemoved()) player.getAdvancements().setSelectedTab(root) })
}
function showAdvancement(player, id, wanted) {
  const holder = advancementOf(player, 'modpack:mastery/' + id)
  if (holder === null) return
  const done = player.getAdvancements().getOrStartProgress(holder).isDone()
  if (wanted && !done) {
    player.getAdvancements().award(holder, 'done')
    openMasteryTab(player) // so that they see what was just done
  }
  if (!wanted && done) player.getAdvancements().revoke(holder, 'done')
}

function taskFulfilled(player, data, check) {
  const kind = check.substring(0, check.indexOf(':')), rest = check.substring(check.indexOf(':') + 1)
  if (kind === 'adv') return hasAdvancement(player, rest)
  if (kind === 'has') return data.contains('seenList') && data.getCompound('seenList').contains(rest)
  const cut = rest.lastIndexOf(':')
  return (kind === 'data' ? player.persistentData : data).getInt(rest.substring(0, cut)) >= Number(rest.substring(cut + 1))
}

// An origin without tasks has no limits.
function masteryRank(player) {
  const own = treeName(player)
  if (own === null || MASTERY_TASKS[own] === undefined) return 5
  const known = masteryState.ranks[String(player.uuid)]
  const rank = known && known.origin === own ? known.rank : lookAtMastery(player, own)
  return Math.max(rank, masteryState.least)
}

// Checks all tasks, shows them, and returns the rank.
function lookAtMastery(player, own) {
  const id = String(player.uuid)
  const before = masteryState.ranks[id]
  const data = masteryData(player, own)
  if (!data.contains('doneList')) data.put('doneList', new MasteryNbt())
  const finished = data.getCompound('doneList')
  Object.keys(MASTERY_TASKS).forEach(origin => {
    if (origin === own || !hasAdvancement(player, 'modpack:mastery/' + origin + '/root')) return
    // Someone who changed their origin no longer sees the old tasks. What was done stays saved.
    showAdvancement(player, origin + '/root', false)
    for (let n = 1; n <= 5; n++) {
      showAdvancement(player, origin + '/r' + n, false)
      for (let i = 1; i <= 3; i++) showAdvancement(player, origin + '/r' + n + '_' + i, false)
    }
  })
  showAdvancement(player, own + '/root', true)
  let rank = data.getInt('granted'), open = true
  MASTERY_TASKS[own].forEach((tasks, index) => {
    const name = 'r' + (index + 1)
    const done = tasks.filter((check, i) => {
      const task = name + '_' + (i + 1)
      if (!finished.contains(task)) {
        if (!taskFulfilled(player, data, check)) return false
        finished.putBoolean(task, true)
        giveXp(player, own, MASTERY.taskXp)
      }
      showAdvancement(player, own + '/' + task, true)
      return true
    }).length
    open = open && done >= MASTERY.tasksForRank
    if (open) rank = Math.max(rank, index + 1)
  })
  for (let n = 1; n <= 5; n++) showAdvancement(player, own + '/r' + n, n <= rank)
  masteryState.ranks[id] = { origin: own, rank: rank }
  const told = data.getInt('toldRank')
  if (!data.contains('toldRank')) player.tell(Text.translate('Your progress now depends on the mod of your origin. Your tasks are in the advancements (key L).').gold())
  if (rank > told) player.tell(Text.translate('You have reached mastery rank %s! You can use more skill points now.', String(rank)).gold())
  if (rank !== told || !data.contains('toldRank')) data.putInt('toldRank', rank)
  return rank
}

// Keeps points back that the rank doesn't allow yet. Points that are already spent stay spent.
function holdPoints(player, name, cap, own) {
  const tree = treeOf(name)
  if (tree === null || !tree.isUnlocked(player)) return
  const held = -tree.getPoints(player, HELD_POINTS)
  const earned = tree.getPointsTotal(player) + held
  const wanted = Math.max(0, Math.min(earned - cap, earned - tree.getSpentPoints(player)))
  if (wanted === held) return
  tree.setPointsSilently(player, HELD_POINTS, -wanted)
  if (held === 0 && wanted > 0) player.tell(Text.translate('You have earned more skill points than your mastery rank lets you use. They wait for you until the next rank. Your tasks are in the advancements (key L).'))
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide() || player.tickCount % 20 !== 0) return
  const own = treeName(player)
  if (own === null) return
  if (own === 'voxel') watchSwarm(player)
  if (MASTERY_MODS[own]) discoverItems(player, own)
  if (MASTERY_TASKS[own] === undefined) {
    holdPoints(player, own, 999, own)
    return holdPoints(player, 'classes', 999, own)
  }
  if (own === 'arcanist') watchGlyphs(player)
  if (player.tickCount % MASTERY.worksEvery === 0) {
    const works = own === 'tinkerer' ? worksNear(player, runsMachine) : own === 'druid' ? worksNear(player, feedsFlower) : 0
    if (works > 0) giveXp(player, own, Math.min(MASTERY.mostWorks, works))
  }
  lookAtMastery(player, own)
  const rank = masteryRank(player)
  holdPoints(player, own, MASTERY_CAPS.origin[rank], own)
  holdPoints(player, 'classes', MASTERY_CAPS['class'][rank], own)
})
PlayerEvents.loggedOut(event => {
  delete masteryState.ranks[String(event.player.uuid)]
  delete masteryState.mana[String(event.player.uuid)]
})

// Every item of the own mod counts once.
function discoverItems(player, own) {
  const items = player.getInventory()
  const mod = MASTERY_MODS[own] + ':'
  for (let i = 0; i < items.getContainerSize(); i++) {
    let stack = items.getItem(i)
    if (stack.isEmpty()) continue
    let id = String(stack.id)
    if (id.startsWith(mod) && masteryNew(player, own, 'seen', id)) giveXp(player, own, MASTERY.discoveryXp)
  }
}

// Different kinds of machines or flowers at work around the player.
function worksNear(player, works) {
  const kinds = {}
  const level = player.level, at = player.blockPosition()
  const range = MASTERY.worksRange
  for (let x = (at.x - range) >> 4; x <= (at.x + range) >> 4; x++) {
    for (let z = (at.z - range) >> 4; z <= (at.z + range) >> 4; z++) {
      if (!level.hasChunk(x, z)) continue
      level.getChunk(x, z).getBlockEntities().values().forEach(entity => {
        if (works(entity) && entity.getBlockPos().distSqr(at) <= range * range) kinds[String(entity.getBlockState().getBlock().getDescriptionId())] = true
      })
    }
  }
  return Object.keys(kinds).length
}
// Shafts and cogwheels only pass the turning on. A machine takes strength out of the network.
const runsMachine = entity => entity instanceof KineticBlock && entity.getSpeed() !== 0 && entity.calculateStressApplied() > 0
const feedsFlower = entity => (entity instanceof GivingFlower || entity instanceof WorkingFlower) && entity.getMana() > 0

// Voxel: time in swarm form, learned shapes and bought skills
function inSwarm(player) {
  const state = SwarmStates.get(player) // null until the player's game has told its first form
  return state !== null && state.swarm()
}
function watchSwarm(player) {
  const data = masteryData(player, 'voxel')
  if (inSwarm(player)) data.putInt('changed', data.getInt('changed') + 1)
  risen(player, data, 'forms', SwarmSkills.INSTANCE.forms(player).size(), MASTERY.shapeXp)
  if (!data.contains('skills')) data.putInt('skills', 1) // every Voxel starts with Swarm Form
  risen(player, data, 'skills', SwarmSkills.INSTANCE.owned(player).size(), MASTERY.skillXp)
}
// Arcanist: learned glyphs
function watchGlyphs(player) {
  const book = ArsCapabilities.getPlayerDataCap(player)
  if (book) risen(player, masteryData(player, 'arcanist'), 'glyphs', book.getKnownGlyphs().size(), MASTERY.glyphXp)
}
// A number that only ever goes up. Losing something and getting it again gives nothing.
function risen(player, data, name, now, xp) {
  const before = data.getInt(name)
  if (now <= before) return
  data.putInt(name, now)
  giveXp(player, treeName(player), (now - before) * xp)
}

global.mastery.cast = event => {
  const player = event.entity
  if (!(player instanceof ClassServerPlayer) || treeName(player) !== 'arcanist') return
  if (player.isCreative()) return
  const cost = event.spell.getCost()
  masteryCount(player, 'spells', 1)
  const id = String(player.uuid)
  const spent = (masteryState.mana[id] || 0) + cost
  const xp = Math.floor(spent / MASTERY.manaPerXp)
  masteryState.mana[id] = spent - xp * MASTERY.manaPerXp
  if (xp > 0) giveXp(player, 'arcanist', xp)
}

// Kills in swarm form and with spells.
EntityEvents.death(event => {
  const player = event.source.actual
  const victim = event.entity
  if (!(player instanceof ClassServerPlayer) || player === victim) return
  const own = treeName(player)
  if (own === 'arcanist' && String(victim.type) === 'ars_nouveau:wilden_boss') masteryCount(player, 'chimeras', 1)
  if (!victim.isMonster()) return
  const swarm = own === 'voxel' && inSwarm(player)
  if (!swarm && !(own === 'arcanist' && event.source instanceof SpellDamage)) return
  if (swarm) masteryCount(player, 'changedKills', 1)
  if (tooManyKills(player, victim)) return
  giveXp(player, own, Math.round((swarm ? MASTERY.swarmKill : MASTERY.spellKill) * (5 + victim.maxHealth / 20)))
})
function tooManyKills(player, victim) {
  const now = player.server.getTickCount()
  const key = String(player.uuid) + String(victim.level.dimension) + (victim.blockPosition().x >> 4) + ',' + (victim.blockPosition().z >> 4)
  const known = masteryState.chunkKills[key]
  if (known === undefined || now >= known.until) {
    // The list is short-lived, so clear what is over now and then.
    Object.keys(masteryState.chunkKills).forEach(old => { if (now >= masteryState.chunkKills[old].until) delete masteryState.chunkKills[old] })
    masteryState.chunkKills[key] = { until: now + MASTERY.chunkTicks, count: 1 }
    return false
  }
  return ++known.count > MASTERY.killsPerChunk
}

// Cultivator: ripe crops of Mystical Agriculture. Sickles and scythes also report every crop as broken.
function harvestMystical(player, state) {
  const block = state.getBlock()
  if (!(player instanceof ClassServerPlayer) || treeName(player) !== 'cultivator' || !(block instanceof MasteryCrop) || !block.isMaxAge(state)) return
  masteryCount(player, 'crops', 1)
  giveXp(player, 'cultivator', 2 + block.getCrop().getTier().getValue())
  if (masteryNew(player, 'cultivator', 'cropKinds', String(block.getDescriptionId()) + String(block.getCrop().getId()))) giveXp(player, 'cultivator', MASTERY.newCropXp)
}
BlockEvents.broken(event => { if (event.player) harvestMystical(event.player, event.block.blockState) })

// Chef: different meals
ItemEvents.foodEaten(event => {
  const player = event.player
  if (!(player instanceof ClassServerPlayer) || treeName(player) !== 'chef' || !event.item.hasTag('modpack:chef_food')) return
  if (masteryNew(player, 'chef', 'meals', String(event.item.id))) giveXp(player, 'chef', MASTERY.newMealXp)
})

// /mastery shows the own rank. Operators can give someone a rank, for example for an older character: /mastery <player> <rank>
ServerEvents.commandRegistry(event => {
  const Commands = event.commands, Arguments = event.arguments
  event.register(Commands.literal('mastery').requires(source => source.isPlayer() || source.hasPermission(2)).executes(context => {
    const player = context.source.getPlayerOrException()
    openMasteryTab(player)
    player.tell(Text.translate('Your mastery rank is %s of 5. Your tasks are in the advancements (key L).', String(masteryRank(player))))
    return 1
  }).then(Commands.argument('player', Arguments.PLAYER.create(event)).requires(source => source.hasPermission(2))
    .then(Commands.argument('rank', Arguments.INTEGER.create(event)).executes(context => {
      const player = Arguments.PLAYER.getResult(context, 'player')
      const own = treeName(player)
      if (own === null || MASTERY_TASKS[own] === undefined) return 0
      masteryData(player, own).putInt('granted', Math.max(0, Math.min(5, Arguments.INTEGER.getResult(context, 'rank'))))
      lookAtMastery(player, own)
      return 1
    }))))
})
