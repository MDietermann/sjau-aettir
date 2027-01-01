ItemEvents.modifyTooltips(event => {
  event.add(/^mebahelcreaturesdraugr:staff\//, Text.translate('Only magic classes can use this staff.').gold())
})
