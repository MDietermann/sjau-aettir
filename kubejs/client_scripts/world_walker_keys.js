// The Lokaburr's two keys and the quest book's. NeoOrigins puts its two on N and B, which the map and other mods use,
// FTB Quests has none. options.txt only reaches new installs, so older ones get O, P and F6 here, unless the player
// chose keys of their own.
ClientEvents.loggedIn(event => {
  const Mapping = Java.loadClass('net.minecraft.client.KeyMapping')
  const Input = Java.loadClass('com.mojang.blaze3d.platform.InputConstants')
  const options = Client.options
  const keys = {}
  options.keyMappings.forEach(key => { keys[String(key.getName())] = key })
  const move = (name, key) => {
    if (!keys[name] || !keys[name].isDefault()) return false
    keys[name].setKey(Input.getKey(key))
    return true
  }
  const jump = move('key.neoorigins.skill_3', 'key.keyboard.o')
  const bend = move('key.neoorigins.skill_4', 'key.keyboard.p')
  const book = move('key.ftbquests.quests', 'key.keyboard.f6')
  if (jump) move('key.neoorigins.view_info', 'key.keyboard.unknown')
  if (bend) move('key.socialInteractions', 'key.keyboard.unknown')
  if (jump || bend || book) {
    Mapping.resetMapping()
    options.save()
  }
})
