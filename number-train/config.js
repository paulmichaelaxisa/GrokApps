/* Number Train — default grown-up settings (SPEC.md section 6).
 * A grown-up changes these in the panel (press and hold the sun, top right, for 3 s); choices are saved on
 * the device (localStorage "nt.settings") and override these defaults.
 *
 *   range    10 = numbers 1-10 (default; 1 carriage up to 5, 2 carriages for 6-10), 5 = numbers 1-5
 *   style    "tap" (default) or "drag" (Tap + Drag: cards can also be dragged onto the train)
 *   order    "seq" (1, 2, 3 ... default), "random", or "focus" (always the focus number)
 *   focus    the focus number, 1-10
 *   sound    "both" (Voice + Chime, default), "voice", "chime", "off"
 *   calm     calm mode: -6 dB, hops x1.3 slower, steam and stars only fade. Default off.
 *   haptics  gentle vibration on boarding and celebration. Default on.
 *   session  minutes before the train rolls home (0 = off, default). Invisible to Liam.
 *
 * ?dev=1 enables test hooks (window.NT) and URL overrides, e.g. ?dev=1&volcheck=0&start=8&rm=1
 */
window.NT_DEFAULTS = {
  range: 10,
  style: "tap",
  order: "seq",
  focus: 3,
  sound: "both",
  calm: false,
  haptics: true,
  session: 0,
};
