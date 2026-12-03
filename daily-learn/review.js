/* Daily Learn 2.0.2: "Review later" list.
 * Wrong answers are saved; the boss quiz draws up to 40% of its questions from here;
 * an item clears after it is answered right twice. Stored locally only.
 *
 * Unapproved Remy rules (do not enable until Paul says so) — hooks are named below:
 *   - pick order: same-topic first, then oldest with fewest right answers
 *     (current: same-topic first, then oldest by added time; rights are ignored)
 *   - a wrong answer does not reset an item's right-count
 *     (current: a wrong answer resets rights to 0)
 *   - take = ceil(0.4 * bossLength)
 *     (current: max(1, floor(0.4 * n)))
 * The list is already global (one store across topics).
 */
(function (global) {
  "use strict";
  var KEY = "daily-learn-review-v1", CLEAR_AFTER = 2, MAX_ITEMS = 60, BOSS_SHARE = 0.4;
  var state = load();
  function load() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || "null"); if (v && v.items) return v; } catch (e) {}
    return { items: {} };
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function hash(str) { var x = 5381; for (var i = 0; i < str.length; i++) x = ((x << 5) + x + str.charCodeAt(i)) | 0; return (x >>> 0).toString(36); }
  function itemId(topicId, card) { return topicId + ":" + hash(JSON.stringify(card)); }
  // Every review item is stored as a self-contained, boss-ready card (quiz or order).
  function toReviewCard(card, detail) {
    if (card.type === "quiz") return { type: "quiz", q: card.q, choices: card.choices.slice(), correct: card.correct, why: card.why || "" };
    if (card.type === "swipe" && detail && detail.statement) {
      var st = detail.statement;
      return { type: "quiz", q: "True or false: " + st.text, choices: ["True", "False"], correct: st.answer ? 0 : 1, why: st.why || "" };
    }
    if (card.type === "order") return { type: "order", prompt: card.prompt, steps: card.steps.slice(), why: card.why || "" };
    return null;
  }
  function list() { return Object.keys(state.items).map(function (k) { return state.items[k]; }).sort(function (a, b) { return a.added - b.added; }); }
  /** How many review items to pull into a boss of length n. */
  function takeCount(n) {
    // Current: max(1, floor(0.4n)). Unapproved alternative: Math.ceil(n * BOSS_SHARE).
    return Math.min(list().length, Math.max(1, Math.floor(n * BOSS_SHARE)));
  }
  /** Choose review items for this boss. */
  function pickForBoss(topic, take) {
    // Current: same topic first (oldest first), then other topics (oldest first).
    // Unapproved alternative: within each group, sort by fewest rights, then oldest.
    var mine = list().filter(function (i) { return i.topicId === topic.id; });
    var other = list().filter(function (i) { return i.topicId !== topic.id; });
    return mine.concat(other).slice(0, take);
  }
  function topicShapeOf(topic) {
    if (!topic) return "question";
    if (topic.shape && global.DLAnim && global.DLAnim.shapeFor) {
      var s = global.DLAnim.shapeFor(topic.shape); if (s) return s;
    }
    if (global.DLAnim && global.DLAnim.shapeFor) {
      var s2 = global.DLAnim.shapeFor(topic.emoji || topic.shape); if (s2) return s2;
    }
    return "question";
  }
  var api = {
    CLEAR_AFTER: CLEAR_AFTER,
    /** Save a wrongly-answered card. Returns the item (or null if the card type can't be reviewed). */
    add: function (topic, card, detail) {
      var rc = toReviewCard(card, detail); if (!rc) return null;
      var id = itemId(topic.id, rc);
      var it = state.items[id];
      if (it) { it.rights = 0; it.misses = (it.misses || 0) + 1; if (!it.topicShape) it.topicShape = topicShapeOf(topic); }
      else {
        it = state.items[id] = { id: id, topicId: topic.id, topicTitle: topic.title, topicShape: topicShapeOf(topic), card: rc, rights: 0, misses: 1, added: Date.now() };
        var all = list(); while (all.length > MAX_ITEMS) { delete state.items[all.shift().id]; }
      }
      save(); return it;
    },
    /** Record an answer to a review item (from the boss quiz). Clears it after CLEAR_AFTER right answers. */
    answer: function (id, correct) {
      var it = state.items[id]; if (!it) return null;
      if (correct) { it.rights = (it.rights || 0) + 1; if (it.rights >= CLEAR_AFTER) { delete state.items[id]; save(); return { cleared: true }; } }
      else it.rights = 0; // current: reset. Unapproved alternative: leave rights unchanged.
      save(); return { cleared: false, rights: it.rights };
    },
    /** Build a boss deck: review items first (up to 40%, this topic preferred), then the topic's own boss questions. */
    bossDeck: function (topic, boss) {
      var n = boss.length;
      if (!list().length) return boss.slice();
      var take = takeCount(n);
      var picked = pickForBoss(topic, take).map(function (i) { return Object.assign({}, i.card, { reviewId: i.id, reviewFrom: i.topicId === topic.id ? "" : i.topicTitle }); });
      return picked.concat(boss.slice(0, Math.max(1, n - picked.length)));
    },
    count: function () { return list().length; },
    list: list,
    reload: function () { state = load(); return list(); },
    reset: function () { state = { items: {} }; save(); }
  };
  global.DLReview = api;
})(window);
