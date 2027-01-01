// The stage locks stop players using another origin's items, but not wearing
// them, and armour and Curios trinkets work just by being worn. This moves such
// gear back to the inventory once a second.
const ItemEnforcer = Java.loadClass('com.enviouse.progressivestages.server.enforcement.ItemEnforcer')
const CuriosApi = Java.loadClass('top.theillusivec4.curios.api.CuriosApi')
const EquipmentSlot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot')
const EmptyStack = Java.loadClass('net.minecraft.world.item.ItemStack').EMPTY
const ARMOUR_SLOTS = [EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET]

function takeOff(player, stack, clearSlot) {
  if (stack.isEmpty() || ItemEnforcer.canUseItem(player, stack)) return
  const removed = stack.copy()
  clearSlot()
  player.getInventory().placeItemBackInInventory(removed)
  ItemEnforcer.notifyLockedWithCooldown(player, removed.getItem())
}

PlayerEvents.tick(event => {
  const player = event.player
  if (player.tickCount % 20 !== 0) return

  ARMOUR_SLOTS.forEach(slot => {
    takeOff(player, player.getItemBySlot(slot), () => player.setItemSlot(slot, EmptyStack))
  })

  const curios = CuriosApi.getCuriosInventory(player)
  if (!curios.isPresent()) return
  const worn = curios.get().getEquippedCurios()
  for (let i = 0; i < worn.getSlots(); i++) {
    let index = i
    takeOff(player, worn.getStackInSlot(index), () => worn.setStackInSlot(index, EmptyStack))
  }
})
