// Events for the mastery ranks. What they do is in server_scripts/origin_mastery.js.
global.mastery = { cast: null }
const MasteryEvents = global.mastery
if (Platform.isLoaded('ars_nouveau')) {
  NativeEvents.onEvent('com.hollingsworth.arsnouveau.api.event.SpellCastEvent', event => { if (MasteryEvents.cast) MasteryEvents.cast(event) })
}
