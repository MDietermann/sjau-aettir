// Voxel (and the admin role) starts with Swarm form. Players unlock the rest of Skin Deep's skill
// tree with experience levels.
const OriginsAPI = Java.loadClass('com.cyberday1.neoorigins.api.NeoOriginsAPI')
const SkillProgress = Java.loadClass('fr.skindeep.server.SkillProgress')
const Ability = Java.loadClass('fr.skindeep.ability.Ability')
const JavaSet = Java.loadClass('java.util.Set')

PlayerEvents.tick(event => {
  const player = event.player
  if (player.tickCount % 20 !== 0) return

  const current = OriginsAPI.getOrigin(player, 'neoorigins:origin')
  const isVoxel = current.isPresent() && String(current.get()) === 'modpack:voxel'
  if (!isVoxel && !global.adminRole.has(player)) return

  if (!SkillProgress.INSTANCE.owned(player).contains(Ability.SWARM)) {
    SkillProgress.INSTANCE.grant(player, JavaSet.of(Ability.SWARM))
  }
})
