// Tasks of the quest book that FTB Quests can't check itself: origin, class, spent points, mastery
// ranks, kingdom and soldiers. Each gives a hidden advancement, modpack:quest/<name>, which the
// quest asks for. The names are in EVENTS in tools/quest_chapters.py.
const QUEST_LOOK = 40      // ticks between two looks at a player
const SOLDIER_RANGE = 48   // blocks around the player in which their soldiers count
const KingdomEvents = Java.loadClass('com.talhanation.recruits.FactionEvents')
const LandEvents = Java.loadClass('com.talhanation.recruits.ClaimEvents')
const Soldier = Java.loadClass('com.talhanation.recruits.entities.AbstractRecruitEntity')

function questDone(player, name) {
  const holder = advancementOf(player, 'modpack:quest/' + name)
  if (holder !== null && !player.getAdvancements().getOrStartProgress(holder).isDone()) player.getAdvancements().award(holder, 'done')
}
const questOpen = (player, name) => !hasAdvancement(player, 'modpack:quest/' + name)

function kingdomOf(player) {
  const team = player.getTeam()
  return team === null || !KingdomEvents.recruitsFactionManager ? null : KingdomEvents.recruitsFactionManager.getFactionByStringID(team.getName())
}
function ownsLand(kingdom) {
  let found = false
  LandEvents.recruitsClaimManager.getAllClaims().forEach(claim => {
    if (claim.getOwnerFaction() !== null && String(claim.getOwnerFaction().getStringID()) === String(kingdom.getStringID())) found = true
  })
  return found
}
const soldiersNear = player => player.level.getEntitiesOfClass(Soldier, player.getBoundingBox().inflate(SOLDIER_RANGE)).stream().filter(one => one.isOwnedBy(player)).count()

PlayerEvents.tick(event => {
  const player = event.player
  if (player.tickCount % QUEST_LOOK !== 7) return
  const own = treeName(player)
  if (own !== null) {
    questDone(player, 'origin')
    let tree = treeOf(own)
    if (questOpen(player, 'origin_points') && tree !== null && tree.getSpentPoints(player) > 0) questDone(player, 'origin_points')
    if (questOpen(player, 'rank5')) {
      let rank = masteryRank(player)
      ;[1, 3, 5].forEach(n => { if (rank >= n) questDone(player, 'rank' + n) })
    }
  }
  if (questOpen(player, 'class') && NeoOriginsAPI.getOrigin(player, 'neoorigins:class').isPresent()) questDone(player, 'class')
  if (questOpen(player, 'class_points')) {
    let classes = treeOf('classes')
    if (classes !== null && classes.getSpentPoints(player) > 0) questDone(player, 'class_points')
  }
  if (['faction', 'claim', 'allies'].some(name => questOpen(player, name))) {
    let kingdom = kingdomOf(player)
    if (kingdom) {
      questDone(player, 'faction')
      if (kingdom.getPlayers() > 1) questDone(player, 'allies')
      if (questOpen(player, 'claim') && ownsLand(kingdom)) questDone(player, 'claim')
    }
  }
  if (questOpen(player, 'recruit15')) {
    let soldiers = soldiersNear(player)
    ;[1, 5, 15].forEach(n => { if (soldiers >= n) questDone(player, 'recruit' + n) })
  }
})
