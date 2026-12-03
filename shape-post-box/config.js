/* Shape Post Box — feature flags.
 *
 * Each flag is the DEFAULT for that setting. When `parentGate` is true, a grown-up can change
 * sound / haptics / level2 / hint in the settings panel (hold the top-right corner for 2 s) and the
 * choice is saved on the device (localStorage "spb.settings"), overriding these defaults.
 * When `parentGate` is false there is no panel and these values are used as they are.
 *
 *   sound       soft synthesised chimes (WebAudio). Default OFF. Event hooks: see SOUND_EVENTS in app.js.
 *   haptics     navigator.vibrate on a correct drop / lid pop. Default ON.
 *   parentGate  invisible top-right hold-2s zone + icon-only settings panel. Default ON.
 *   level2      Level 2: all 5 shapes (star + heart), 3 holes per round. Default OFF, parent switch only
 *               (there is no automatic unlock).
 *   hint        animated hand hint after idle. Default ON.
 *
 * `?dev=1` in the URL lets you override flags for testing, e.g. ?dev=1&sound=1&haptics=0&level2=1
 */
window.SPB_FLAGS = {
  sound: false,
  haptics: true,
  parentGate: true,
  level2: false,
  hint: true,
};
