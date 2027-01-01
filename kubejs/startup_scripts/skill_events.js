// Events for the skill trees that KubeJS only offers to startup scripts.
// Changes here need a game restart.
StartupEvents.postInit(event => {
  const SkillsAPI = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI')
  const ResourceId = Java.loadClass('net.minecraft.resources.ResourceLocation')
  const ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer')
  const Bee = Java.loadClass('net.minecraft.world.entity.animal.Bee')

  const giveXp = (player, tree, amount) => {
    SkillsAPI.getCategory(ResourceId.parse('modpack:' + tree)).ifPresent(category => {
      if (category.isUnlocked(player)) category.getExperience().get().addTotal(player, amount)
    })
  }

  // Beekeepers learn from breeding bees.
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.BabyEntitySpawnEvent', event => {
    const player = event.getCausedByPlayer()
    if (player instanceof ServerPlayer && event.getParentA() instanceof Bee) giveXp(player, 'beekeeper', 15)
  })
})
