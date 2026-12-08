/* Beat Buddies — default settings.
 *
 * Each value is the DEFAULT for a parent setting. A grown-up can change any of them in the settings
 * panel (press and hold Pip on the Home screen for 3 s); the choice is saved on the device
 * (localStorage "bb.settings") and overrides these defaults.
 *
 *   sound        Web Audio synth voices. Default ON (music app; differs from the other GrokApps).
 *   volume       40-100 (% of the hard -12 dBFS cap). Default 70.
 *   soften       4 kHz low-pass on the master bus (soft highs for cochlear implants). Default ON.
 *   labels       note letters on keys/bubbles and instrument names on drum pads. Default ON
 *                (Paul's deliberate exception to the no-text rule).
 *   layout       "narrow" = 8 keys in one row (112 px wide), "big" = 4x2 big keys. Portrait always uses big keys.
 *   tempo        magic beat BPM: 60 / 72 / 84. Default 72. (The beat itself is off until Liam taps the toggle.)
 *   speed        sing-along speed: "slow" (demo tempo) or "normal". Default slow.
 *   help         sing-along glow + Pip pointing. Default ON.
 *   idle         seconds without a tap before the song plays on by itself (0 = off). Default 4.
 *   calm         calm mode: smaller ripples, no confetti / floor pulse, fades instead of bounces. Default OFF.
 *   session      minutes before Pip gets sleepy and the app eases back to Home (0 = off). Default 15.
 *   haptics      soft vibration tick on a hit. Default ON.
 *
 * `?dev=1` enables test hooks (window.BB) and lets you override values, e.g. ?dev=1&calib=0&idle=2
 */
window.BB_DEFAULTS = {
  sound: true,
  volume: 70,
  soften: true,
  labels: true,
  layout: "narrow",
  tempo: 72,
  speed: "slow",
  help: true,
  idle: 4,
  calm: false,
  session: 15,
  haptics: true,
};
