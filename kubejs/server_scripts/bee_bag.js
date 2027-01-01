// The Beekeeper's bee bag: its key, and the experience for work with bees. The bag itself, with its
// slots, strengths and drawbacks, is in the mod modpackfixes; the numbers of every bee are in
// config/modpack_bees.json (tools/bees.py). class_hive.js and class_ultimate.js let the bees fly.
const BEES = {
  newKind: 40, bestGene: 15, work: 1, // experience
  workRange: 48,                      // how near a hive its keeper must be
  senseRange: 32, senseTicks: 100, senseWait: 300
}
// Kept in the player's data, also for other scripts.
const BEE_COUNTS = { kinds: 'modpackBeeKinds', genes: 'modpackBeeGenes', bred: 'modpackBeesBred', kills: 'modpackBeeKills', work: 'modpackBeeWork' }
const beesSensed = {}

const beeCount = (player, name) => player.persistentData.contains(BEE_COUNTS[name]) ? player.persistentData.getInt(BEE_COUNTS[name]) : 0
const countBee = (player, name) => player.persistentData.putInt(BEE_COUNTS[name], beeCount(player, name) + 1)

classState.beeBag = player => {
  BeeBag.open(player)
  return true
}

// Experience for every new kind of bee and for every best gene that is new for a kind.
function readBag(player) {
  const bag = BeeBag.of(player)
  const kinds = bag.species(), genes = bag.bestGenes()
  const newKinds = kinds - beeCount(player, 'kinds'), newGenes = genes - beeCount(player, 'genes')
  if (newKinds > 0) {
    giveXp(player, 'beekeeper', newKinds * BEES.newKind)
    player.displayClientMessage(Text.translate('A new kind of bee! You know %s now.', String(kinds)).gold(), true)
    sound(player.level, player, ClassSounds.PLAYER_LEVELUP, 0.5, 1.6)
  }
  if (newGenes > 0) giveXp(player, 'beekeeper', newGenes * BEES.bestGene)
  if (newKinds !== 0) player.persistentData.putInt(BEE_COUNTS.kinds, kinds)
  if (newGenes !== 0) player.persistentData.putInt(BEE_COUNTS.genes, genes)
}

// "Good Nose": wild bees around you glow.
function senseBees(player) {
  const id = String(player.uuid)
  const now = serverTime(player)
  if (!player.isShiftKeyDown() || now < (beesSensed[id] || 0)) return
  const bees = livingNear(player.level, player.x, player.y, player.z, BEES.senseRange).filter(entity => entity instanceof BeeClass && !entity.getTags().contains(CLASS_THING))
  beesSensed[id] = now + (bees.length > 0 ? BEES.senseWait : 20)
  bees.forEach(bee => bee.potionEffects.add('minecraft:glowing', BEES.senseTicks, 0, false, false))
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.level.isClientSide() || player.tickCount % 10 !== 0 || treeName(player) !== 'beekeeper') return
  readBag(player)
  if (hasSkill(player, 'bee_sense')) senseBees(player)
})

// A bee brought its harvest home. Its keepers nearby learn from it.
classState.beeHome = event => {
  if (String(event.getBeeState()) !== 'HONEY_DELIVERED') return
  const bee = event.getBee()
  bee.level.players.forEach(player => {
    if (treeName(player) !== 'beekeeper' || player.distanceToSqr(bee) > BEES.workRange * BEES.workRange) return
    countBee(player, 'work')
    giveXp(player, 'beekeeper', BEES.work)
  })
}

// Kills by a caught bee. Other kills teach a Beekeeper nothing about bees.
EntityEvents.death(event => {
  const player = event.source.player, bee = event.source.immediate
  if (!player || !bee || player === event.entity || !bee.getTags().contains(CLASS_BEE) || treeName(player) !== 'beekeeper') return
  countBee(player, 'kills')
  giveXp(player, 'beekeeper', Math.round(3 + event.entity.maxHealth / 20))
})

PlayerEvents.loggedOut(event => { delete beesSensed[String(event.player.uuid)] })
