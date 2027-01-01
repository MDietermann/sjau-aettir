// Class Skill keys and events for the class tree. What they do is in
// the server_scripts class_*.js files, so that it can be changed with /reload. voxelmancer_power.js has the Voxelmancer's.
global.classTree = {
  // what is going on right now, by player
  hidden: {}, decoys: {}, rage: {}, seconds: {}, taunts: {}, turrets: {}, swarms: {}, forms: {}, landing: {}, dashes: {}, runes: {}, essence: {}, tricked: {}, acts: [], mercy: {},
  // the Class Skills
  hide: null, decoy: null, dish: null, roar: null, taunt: null, turret: null, volley: null, swarm: null, bless: null, shift: null, dash: null, rune: null, burst: null,
  // the second ability of every class
  second: null,
  // the ultimate of every class
  ultimate: null,
  // the Beekeeper's bee bag, and bees that come home to a hive
  beeBag: null, beeHome: null,
  // events
  impact: null, hit: null, heal: null, shield: null, target: null, untouchable: null, touch: null, death: null, hurtDone: null
}

const ClassEvents = global.classTree
const ClassEventPriority = Java.loadClass('net.neoforged.bus.api.EventPriority')

if (Platform.isLoaded('neoorigins')) {
  let CLASS_POWERS = {
    rogue_hide: 'hide', illusion_decoy: 'decoy', feast_throw: 'dish', berserk_rage: 'roar', guard_taunt: 'taunt',
    engineer_turret: 'turret', ranger_volley: 'volley', hive_order: 'swarm', cleric_heal: 'bless', shape_change: 'shift',
    duelist_dash: 'dash', rune_draw: 'rune', essence_burst: 'burst',
    second_ability: 'second', ultimate: 'ultimate', bee_bag: 'beeBag'
  }
  Object.keys(CLASS_POWERS).forEach(power => {
    NeoOrigins.registerActivePower('modpack:' + power, { onUse: player => ClassEvents[CLASS_POWERS[power]] ? ClassEvents[CLASS_POWERS[power]](player) : false })
  })

  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.ProjectileImpactEvent', event => {
    if (ClassEvents.impact) ClassEvents.impact(event)
  })
  // Before the Voxelmancer's cubes, so that a hit that does nothing costs no cube.
  NativeEvents.onEvent(ClassEventPriority.HIGH, 'net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent', event => {
    if (ClassEvents.hit) ClassEvents.hit(event)
  })
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingDeathEvent', event => {
    if (ClassEvents.death) ClassEvents.death(event)
  })
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Post', event => {
    if (ClassEvents.hurtDone) ClassEvents.hurtDone(event)
  })
  // Last, so that everything that changes the healing has been counted.
  NativeEvents.onEvent(ClassEventPriority.LOWEST, 'net.neoforged.neoforge.event.entity.living.LivingHealEvent', event => {
    if (ClassEvents.heal) ClassEvents.heal(event)
  })
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingShieldBlockEvent', event => {
    if (ClassEvents.shield) ClassEvents.shield(event)
  })
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.living.LivingChangeTargetEvent', event => {
    if (ClassEvents.target) ClassEvents.target(event)
  })
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.EntityInvulnerabilityCheckEvent', event => {
    if (ClassEvents.untouchable) ClassEvents.untouchable(event)
  })
  // Right and left clicks on entities: wrenches on turrets, and nobody catches a commanded bee.
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$EntityInteract', event => {
    if (ClassEvents.touch) ClassEvents.touch(event)
  })
  NativeEvents.onEvent('net.neoforged.neoforge.event.entity.player.AttackEntityEvent', event => {
    if (ClassEvents.touch) ClassEvents.touch(event)
  })
  // A bee of any hive of Productive Bees comes out again after its work.
  NativeEvents.onEvent('cy.jdkdigital.productivelib.event.BeeReleaseEvent', event => {
    if (ClassEvents.beeHome) ClassEvents.beeHome(event)
  })
}
