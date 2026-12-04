/* Hop Hop — feature flags.
 *
 * Each flag is the DEFAULT for that setting. When `parentGate` is true, a grown-up can change
 * sound / haptics / hint in the settings panel (hold the top-right corner for 2 s) and the
 * choice is saved on the device (localStorage "hh.settings"), overriding these defaults.
 * When `parentGate` is false there is no panel and these values are used as they are.
 *
 *   sound       soft synthesised chimes (WebAudio). Default OFF. Event hooks: see SOUND_EVENTS in app.js.
 *   haptics     navigator.vibrate: ~25 ms on a jump, ~30 ms when a star lands in the jar, a longer
 *               pattern on the celebration, none on a bump. Default ON.
 *   parentGate  invisible top-right hold-2s zone + icon-only settings panel. Default ON.
 *   hint        animated tap hint (hand + ring) after idle. Default ON.
 *
 * `?dev=1` in the URL lets you override flags for testing, e.g. ?dev=1&sound=1&haptics=0&hint=0
 */
window.HH_FLAGS = {
  sound: false,
  haptics: true,
  parentGate: true,
  hint: true,
};
