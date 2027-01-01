// Each origin owns one stage, and the stage unlocks that origin's mod.
// To add an origin, add a line here and a file in config/progressivestages/stages.
const ORIGIN_STAGES = {
  'modpack:tinkerer': 'modpack:create',
  'modpack:arcanist': 'modpack:ars_nouveau',
  'modpack:chef': 'modpack:farmersdelight',
  'modpack:cultivator': 'modpack:mysticalagriculture',
  'modpack:beekeeper': 'modpack:productivebees',
  'modpack:druid': 'modpack:botania'
}

const NeoOriginsAPI = Java.loadClass('com.cyberday1.neoorigins.api.NeoOriginsAPI')

// Compared once a second instead of on origin events, because
// "/neoorigins reset" changes the origin without firing one.
PlayerEvents.tick(event => {
  const player = event.player
  if (player.tickCount % 20 !== 0) return

  const current = NeoOriginsAPI.getOrigin(player, 'neoorigins:origin')
  let originId = current.isPresent() ? String(current.get()) : null

  // Packs up to 0.2.2 also offered every origin under a second id, such as
  // "modpack:origins/voxel", which no lock recognised. Move those players over.
  if (originId !== null && originId.startsWith('modpack:origins/')) {
    originId = originId.replace('modpack:origins/', 'modpack:')
    NeoOriginsAPI.setOrigin(player, 'neoorigins:origin', originId)
  }

  const admin = global.adminRole.has(player)
  Object.keys(ORIGIN_STAGES).forEach(id => {
    const stage = ORIGIN_STAGES[id]
    const owned = ProgressiveStages.has(player, stage)
    const mine = admin || id === originId
    if (mine && !owned) ProgressiveStages.grant(player, stage)
    if (!mine && owned) ProgressiveStages.revoke(player, stage)
  })
})
