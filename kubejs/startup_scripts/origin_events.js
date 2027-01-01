// Events for the strengths, weaknesses and skills of the origins. What they do is
// in server_scripts/origin_traits.js, so that it can be changed with /reload.
global.originTraits = {
  effect: null, drops: null, trample: null, enchant: null, orb: null, seen: null, baby: null, boneMeal: null
}
const OriginEvents = global.originTraits
const OriginListeners = {
  effect: 'living.MobEffectEvent$Applicable', enchant: 'player.PlayerEnchantItemEvent', orb: 'player.PlayerXpEvent$PickupXp',
  seen: 'living.LivingEvent$LivingVisibilityEvent', baby: 'living.BabyEntitySpawnEvent', boneMeal: 'player.BonemealEvent'
}
Object.keys(OriginListeners).forEach(name => {
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.' + OriginListeners[name], event => { if (OriginEvents[name]) OriginEvents[name](event) })
})
NativeEvents.onEvent('net.neoforged.neoforge.event.level.BlockDropsEvent', event => { if (OriginEvents.drops) OriginEvents.drops(event) })
NativeEvents.onEvent('net.neoforged.neoforge.event.level.BlockEvent$FarmlandTrampleEvent', event => { if (OriginEvents.trample) OriginEvents.trample(event) })
