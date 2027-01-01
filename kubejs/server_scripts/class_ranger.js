// The Ranger class. The Class Skill key fires a fan of arrows, without a bow
// and without using up any.
const VOLLEY = {
  arrows: 5,
  moreArrows: 7,       // More Arrows
  spread: 5,           // degrees between two arrows
  speed: 2.5,
  damage: 3,           // per arrow
  waitTicks: 200,
  quickWait: 150,      // Quick Quiver
  slowTicks: 60,       // Pinning Shot
  stormTicks: 8,       // Arrow Storm: ticks until the second volley
  tag: 'modpack.volley'
}

function fireVolley(player) {
  const count = hasSkill(player, 'p2_0') ? VOLLEY.moreArrows : VOLLEY.arrows
  for (let i = 0; i < count; i++) {
    let arrow = player.level.createEntity('minecraft:arrow')
    arrow.mergeNbt({ pickup: 2 }) // can't be picked up
    arrow.setPos(player.x, player.getEyeY() - 0.1, player.z)
    arrow.setOwner(player)
    arrow.setBaseDamage((VOLLEY.damage - 0.1) / VOLLEY.speed) // the game rounds speed times damage up
    arrow.shootFromRotation(player, player.getPitch(), player.getYaw() + (i - (count - 1) / 2) * VOLLEY.spread, 0, VOLLEY.speed, 0.5)
    arrow.addTag(VOLLEY.tag)
    arrow.spawn()
  }
  player.level.playSound(null, player.x, player.y, player.z, ClassSounds.ARROW_SHOOT, ClassSource.PLAYERS, 1, 0.8)
}

classState.volley = player => {
  if (classOf(player) !== 'ranger') return false
  fireVolley(player)
  if (hasSkill(player, 'p2_3')) player.server.scheduleInTicks(VOLLEY.stormTicks, () => { if (player.isAlive() && !player.isRemoved()) fireVolley(player) })
  waitAfterKey(player, 'ranger_volley', (hasSkill(player, 'p2_2') ? VOLLEY.quickWait : VOLLEY.waitTicks) * readySooner(player, 2))
  return true
}

// Called for everything that a projectile hits, just before it does.
function landVolley(event) {
  const arrow = event.getProjectile()
  if (!arrow.getTags().contains(VOLLEY.tag)) return
  const hit = event.getRayTraceResult()
  if (!(hit instanceof ClassEntityHit)) return arrow.discard()
  const victim = hit.getEntity()
  const owner = arrow.getOwner()
  if (!(owner instanceof ClassServerPlayer) || !(victim instanceof ClassLiving) || !isTarget(owner, victim)) return event.setCanceled(true)
  victim.invulnerableTime = 0 // or only the first arrow of a volley would count
  if (hasSkill(owner, 'p2_1')) victim.potionEffects.add('minecraft:slowness', VOLLEY.slowTicks, 1, false, true)
}

// Called for every hit a player lands.
function hitWithVolley(player, event) {
  const arrow = event.source.immediate
  if (arrow !== null && arrow.getTags().contains(VOLLEY.tag)) event.setAmount(event.getAmount() * classPower(player, 2))
}
