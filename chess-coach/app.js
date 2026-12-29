/* Chess Coach UI. Engine lives in chess.js (window.ChessCoach). */
(function () {
  "use strict";
  var C = window.ChessCoach;
  /* Friendly 3D-style pieces drawn as SVG: soft gradients, rounded shapes,
     a gold collar and a ground shadow. Gradients are defined once in
     index.html (#grad-white / #grad-black / #grad-gold). */
  function pieceSvg(type, colour) {
    var fill = colour === "w" ? "url(#grad-white)" : "url(#grad-black)";
    var line = colour === "w" ? "#8a6a3b" : "#0d1420";
    var detail = colour === "w" ? "#b98d4f" : "#5b7ba6";
    var base =
      '<ellipse cx="50" cy="90" rx="31" ry="6.5" fill="rgba(0,0,0,.28)"/>' +
      '<path d="M27 84 Q50 75 73 84 L70 90 Q50 97 30 90 Z" fill="' + fill + '"/>' +
      '<path d="M31 79 Q50 71 69 79 L71 84 Q50 76 29 84 Z" fill="url(#grad-gold)"/>';
    var body = {
      p: '<path d="M37 52 Q50 45 63 52 L68 78 Q50 86 32 78 Z"/>' +
         '<ellipse cx="50" cy="53" rx="14" ry="5" fill="url(#grad-gold)"/>' +
         '<circle cx="50" cy="35" r="16.5"/>' +
         '<ellipse cx="44" cy="29" rx="6" ry="4" fill="rgba(255,255,255,.55)" stroke="none"/>',
      r: '<path d="M34 46 L66 46 L69 78 Q50 86 31 78 Z"/>' +
         '<path d="M28 24 h11 v9 h7 v-9 h8 v9 h7 v-9 h11 v24 Q50 54 28 48 Z"/>' +
         '<ellipse cx="50" cy="50" rx="19" ry="5" fill="url(#grad-gold)"/>',
      n: '<path d="M33 80 L35 60 Q28 47 37 36 L44 18 L52 27 Q69 30 74 45 L75 52 L61 50 ' +
         'Q68 60 68 80 Q50 87 33 80 Z"/>' +
         '<path d="M44 18 Q38 34 40 50 Q34 38 37 30 Q40 22 44 18 Z" fill="' + detail + '"/>' +
         '<circle cx="55" cy="39" r="3.2" fill="' + line + '" stroke="none"/>' +
         '<circle cx="69" cy="48" r="2.2" fill="' + line + '" stroke="none"/>' +
         '<path d="M35 66 Q50 59 67 66 L68 73 Q50 66 34 73 Z" fill="url(#grad-gold)"/>',
      b: '<path d="M50 15 Q68 35 66 55 Q64 71 50 73 Q36 71 34 55 Q32 35 50 15 Z"/>' +
         '<circle cx="50" cy="13" r="6.5" fill="url(#grad-gold)"/>' +
         '<path d="M41 44 L60 30" stroke="' + line + '" stroke-width="5" stroke-linecap="round" fill="none"/>' +
         '<ellipse cx="50" cy="72" rx="17" ry="5.5" fill="url(#grad-gold)"/>' +
         '<path d="M36 76 Q50 70 64 76 L67 80 Q50 86 33 80 Z"/>',
      q: '<path d="M27 72 L22 33 L37 47 L45 24 L53 45 L63 27 L71 47 L78 33 L73 72 Q50 80 27 72 Z"/>' +
         '<circle cx="22" cy="30" r="6" fill="url(#grad-gold)"/>' +
         '<circle cx="45" cy="20" r="6.5" fill="url(#grad-gold)"/>' +
         '<circle cx="78" cy="30" r="6" fill="url(#grad-gold)"/>' +
         '<circle cx="50" cy="58" r="7" fill="url(#grad-gold)"/>' +
         '<ellipse cx="50" cy="72" rx="21" ry="5.5" fill="url(#grad-gold)"/>',
      k: '<path d="M29 72 L26 40 Q26 30 36 34 L43 38 L45 28 L55 28 L57 38 L64 34 Q74 30 74 40 L71 72 Q50 80 29 72 Z"/>' +
         '<path d="M47 8 h6 v7 h7 v6 h-7 v9 h-6 v-9 h-7 v-6 h7 Z" fill="url(#grad-gold)"/>' +
         '<circle cx="50" cy="56" r="7" fill="url(#grad-gold)"/>' +
         '<ellipse cx="50" cy="72" rx="20" ry="5.5" fill="url(#grad-gold)"/>'
    }[type];
    return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
      '<g fill="' + fill + '" stroke="' + line + '" stroke-width="2.6" ' +
      'stroke-linejoin="round" stroke-linecap="round">' + body + base + "</g></svg>";
  }
  var STORE_KEY = "chess-coach-v1";

  var els = {};
  ["status", "levels", "level-blurb", "board", "coach", "coach-title", "coach-text",
   "captured-top", "captured-bottom", "moves", "promo", "promo-choices", "coach-close",
   "btn-new", "btn-hint", "btn-undo", "btn-flip", "btn-side"].forEach(function (id) {
    els[id] = document.getElementById(id);
  });

  var game = null;

  function freshGame(level, playerColour) {
    return {
      state: C.parseFen(C.START_FEN),
      history: [],          /* {move, san, fenBefore} */
      level: level || 1,
      player: playerColour || "w",
      flipped: playerColour === "b",
      selected: null,
      hint: null,           /* {from,to,san} */
      thinking: false,
      over: false,
      hintPending: false
    };
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        level: game.level,
        player: game.player,
        flipped: game.flipped,
        moves: game.history.map(function (h) {
          return { from: h.move.from, to: h.move.to, promo: h.move.promo || null };
        })
      }));
    } catch (e) { /* private mode etc: play on without saving */ }
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var data = JSON.parse(raw);
      var g = freshGame(data.level, data.player);
      g.flipped = !!data.flipped;
      (data.moves || []).forEach(function (saved) {
        var move = C.legalMoves(g.state).filter(function (m) {
          return m.from === saved.from && m.to === saved.to &&
            (m.promo || null) === (saved.promo || null);
        })[0];
        if (!move) throw new Error("saved game does not replay");
        g.history.push({ move: move, san: C.toSan(g.state, move), fenBefore: C.toFen(g.state) });
        g.state = C.applyMove(g.state, move);
      });
      return g;
    } catch (e) {
      return null;
    }
  }

  function level() {
    return C.LEVELS.filter(function (l) { return l.id === game.level; })[0];
  }

  function repetitionCount() {
    var key = C.positionKey(game.state), count = 1, s = C.parseFen(C.START_FEN);
    game.history.forEach(function (h) {
      s = C.applyMove(s, h.move);
      if (C.positionKey(s) === key) count++;
    });
    return count;
  }

  function capturedBy(colour) {
    var start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    var enemy = C.other(colour);
    game.state.board.forEach(function (p) {
      if (p && C.colourOf(p) === enemy && p.toLowerCase() !== "k") start[p.toLowerCase()]--;
    });
    var taken = [];
    ["q", "r", "b", "n", "p"].forEach(function (t) {
      for (var i = 0; i < start[t]; i++) taken.push(t);
    });
    return taken;
  }

  function materialDiff() {
    var score = 0;
    game.state.board.forEach(function (p) {
      if (p) score += (C.colourOf(p) === "w" ? 1 : -1) * C.VALUES[p.toLowerCase()];
    });
    return score / 100;
  }

  function renderCaptured(el, colour) {
    var taken = capturedBy(colour);
    var enemy = C.other(colour);
    var diff = materialDiff() * (colour === "w" ? 1 : -1);
    el.innerHTML = taken.map(function (t) {
      return '<span class="cap-piece">' + pieceSvg(t, enemy) + "</span>";
    }).join("") + (diff > 0 ? ' <span class="diff">+' + diff + "</span>" : "");
  }

  function renderLevels() {
    els.levels.innerHTML = "";
    C.LEVELS.forEach(function (l) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("aria-pressed", String(l.id === game.level));
      btn.innerHTML = "Level " + l.id + "<small>" + l.name + "</small>";
      btn.addEventListener("click", function () {
        if (game.level === l.id) return;
        game.level = l.id;
        game.hint = null;
        save();
        render();
        coach("Level " + l.id + " — " + l.name, l.blurb);
        maybeAutoHint();
      });
      els.levels.appendChild(btn);
    });
    els["level-blurb"].textContent = level().blurb;
  }

  function squareOrder() {
    var order = [];
    for (var r = 0; r < 8; r++) {
      for (var f = 0; f < 8; f++) {
        order.push(game.flipped ? (7 - r) * 8 + (7 - f) : r * 8 + f);
      }
    }
    return order;
  }

  function legalFrom(sq) {
    return C.legalMoves(game.state).filter(function (m) { return m.from === sq; });
  }

  function renderBoard() {
    var board = els.board;
    board.innerHTML = "";
    var last = game.history[game.history.length - 1];
    var st = C.status(game.state, repetitionCount());
    game.over = st.over;
    var checkSq = st.check
      ? game.state.board.indexOf(game.state.turn === "w" ? "K" : "k")
      : -1;
    var targets = game.selected !== null ? legalFrom(game.selected) : [];

    squareOrder().forEach(function (sq, idx) {
      var f = sq % 8, r = Math.floor(sq / 8);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sq " + ((f + r) % 2 === 0 ? "light" : "dark");
      btn.dataset.sq = sq;
      btn.setAttribute("role", "gridcell");
      var piece = game.state.board[sq];
      btn.setAttribute("aria-label", C.sqName(sq) + (piece
        ? " " + (C.colourOf(piece) === "w" ? "white " : "black ") + C.NAMES[piece.toLowerCase()]
        : " empty"));
      if (last && (sq === last.move.from || sq === last.move.to)) btn.classList.add("last");
      if (sq === game.selected) btn.classList.add("selected");
      if (game.hint && sq === game.hint.from) btn.classList.add("hint-from");
      if (game.hint && sq === game.hint.to) btn.classList.add("hint-to");
      if (sq === checkSq) btn.classList.add("check");

      var target = targets.filter(function (m) { return m.to === sq; })[0];
      if (target) {
        var mark = document.createElement("span");
        mark.className = target.captured ? "ring" : "dot";
        btn.appendChild(mark);
      }
      if (piece) {
        var span = document.createElement("span");
        span.className = "piece p" + C.colourOf(piece);
        span.innerHTML = pieceSvg(piece.toLowerCase(), C.colourOf(piece));
        btn.appendChild(span);
      }
      if (idx % 8 === 0) {
        var rank = document.createElement("span");
        rank.className = "coord rank";
        rank.textContent = 8 - r;
        btn.appendChild(rank);
      }
      if (idx >= 56) {
        var file = document.createElement("span");
        file.className = "coord file";
        file.textContent = "abcdefgh"[f];
        btn.appendChild(file);
      }
      btn.addEventListener("click", function () { onSquare(sq); });
      board.appendChild(btn);
    });

    var topColour = game.flipped ? "w" : "b";
    renderCaptured(els["captured-top"], topColour);
    renderCaptured(els["captured-bottom"], C.other(topColour));
    renderMoves();
    renderStatus(st);
    els["btn-side"].textContent = game.player === "w" ? "Play Black" : "Play White";
    els["btn-undo"].disabled = game.history.length === 0 || game.thinking;
    els["btn-hint"].disabled = game.over || game.thinking || game.state.turn !== game.player;
  }

  function renderMoves() {
    var html = "";
    for (var i = 0; i < game.history.length; i += 2) {
      html += "<li><span class=\"w\">" + game.history[i].san + "</span>" +
        (game.history[i + 1] ? "<span class=\"b\">" + game.history[i + 1].san + "</span>" : "") +
        "</li>";
    }
    els.moves.innerHTML = html;
  }

  function renderStatus(st) {
    var text;
    if (st.over) {
      if (st.reason === "checkmate") {
        text = (st.winner === game.player ? "Checkmate — you win! 🎉" : "Checkmate — the coach wins.");
      } else {
        text = "Draw — " + st.reason + ".";
      }
    } else if (game.thinking) {
      text = "Coach is thinking…";
    } else if (game.state.turn === game.player) {
      text = (st.check ? "Check! " : "") + "Your move";
    } else {
      text = "Coach to move";
    }
    els.status.textContent = text;
  }

  function render() {
    renderLevels();
    renderBoard();
  }

  function coach(title, text, grade) {
    els.coach.hidden = false;
    els["coach-title"].textContent = title;
    els["coach-text"].textContent = text;
    els.coach.className = grade || "";
  }

  function isPlayerTurn() {
    return !game.over && !game.thinking && game.state.turn === game.player;
  }

  function onSquare(sq) {
    if (!isPlayerTurn()) return;
    var piece = game.state.board[sq];
    if (game.selected !== null) {
      var candidates = legalFrom(game.selected).filter(function (m) { return m.to === sq; });
      if (candidates.length > 1) { askPromotion(candidates); return; }
      if (candidates.length === 1) { playPlayerMove(candidates[0]); return; }
    }
    if (piece && C.colourOf(piece) === game.player) {
      game.selected = game.selected === sq ? null : sq;
    } else {
      game.selected = null;
    }
    renderBoard();
  }

  function askPromotion(candidates) {
    els["promo-choices"].innerHTML = "";
    candidates.forEach(function (m) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.innerHTML = pieceSvg(m.promo, game.player);
      btn.setAttribute("aria-label", "Promote to " + C.NAMES[m.promo]);
      btn.addEventListener("click", function () {
        els.promo.hidden = true;
        playPlayerMove(m);
      });
      els["promo-choices"].appendChild(btn);
    });
    els.promo.hidden = false;
  }

  function buzz(pattern) {
    if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) {} }
  }

  function playPlayerMove(move) {
    var before = game.state;
    var san = C.toSan(before, move);
    var feedback = level().coach ? C.coachFeedback(before, move, 3) : null;
    game.history.push({ move: move, san: san, fenBefore: C.toFen(before) });
    game.state = C.applyMove(before, move);
    game.selected = null;
    game.hint = null;
    buzz(15);
    save();
    renderBoard();
    if (feedback) {
      coach("Coach — " + feedback.principle, san + ". " + feedback.text, feedback.grade);
    }
    afterMove(feedback);
  }

  function afterMove(playerFeedback) {
    var st = C.status(game.state, repetitionCount());
    if (st.over) { finishGame(st); return; }
    if (game.state.turn !== game.player) {
      game.thinking = true;
      renderBoard();
      setTimeout(function () { playAiMove(playerFeedback); }, 350);
    } else {
      maybeAutoHint();
    }
  }

  function playAiMove(playerFeedback) {
    var choice = C.chooseAiMove(game.state, game.level);
    game.thinking = false;
    if (!choice) { renderBoard(); return; }
    var before = game.state;
    game.history.push({ move: choice.move, san: choice.san, fenBefore: C.toFen(before) });
    game.state = C.applyMove(before, choice.move);
    buzz(choice.move.captured ? [20, 40, 20] : 10);
    save();
    renderBoard();
    if (level().coach) {
      var note = C.explainMove(before, choice.move);
      var prefix = playerFeedback ? els["coach-text"].textContent + " " : "";
      coach("Coach — " + note.principle,
        prefix + "I played " + choice.san + ". " + note.text,
        playerFeedback ? playerFeedback.grade : "");
    }
    var st = C.status(game.state, repetitionCount());
    if (st.over) { finishGame(st); return; }
    game.hintPending = level().hints;
  }

  function finishGame(st) {
    game.over = true;
    renderBoard();
    if (st.reason === "checkmate") {
      coach("Game over", st.winner === game.player
        ? "Checkmate — beautifully played. Try the next level up, or flip sides and win with Black."
        : "Checkmate. Look back through the moves: the turning point is usually the first move where a piece was left undefended. Undo a few moves and try again, or drop a level for hints.");
    } else {
      coach("Game over", "Draw by " + st.reason + ". A fair result — start a new game whenever you're ready.");
    }
  }

  function showHint() {
    if (!isPlayerTurn()) return;
    var best = C.bestMove(game.state, Math.max(3, level().depth));
    if (!best) return;
    game.hint = { from: best.move.from, to: best.move.to, san: best.san };
    var note = C.explainMove(game.state, best.move);
    coach("Hint — " + note.principle,
      "Try " + best.san + " (" + C.sqName(best.move.from) + " → " + C.sqName(best.move.to) + "). " + note.text);
    renderBoard();
  }

  function maybeAutoHint() {
    if (level().hints && isPlayerTurn()) {
      setTimeout(function () { if (isPlayerTurn()) showHint(); }, 250);
    }
  }

  function newGame(playerColour) {
    var colour = playerColour || game.player;
    game = freshGame(game.level, colour);
    save();
    render();
    coach("New game — Level " + game.level,
      "You are " + (colour === "w" ? "White" : "Black") + ". " + level().blurb +
      (colour === "w" ? " A good first move claims the centre: e4 or d4." : " I'll open — watch how the first moves fight for the centre."));
    if (game.state.turn !== game.player) afterMove(null);
    else maybeAutoHint();
  }

  els["coach-close"].addEventListener("click", function () {
    els.coach.hidden = true;
    if (game.hint) { game.hint = null; renderBoard(); }
    /* Closing the post-move feedback is what brings up the next hint,
       so the feedback stays readable for as long as the player wants. */
    if (game.hintPending && isPlayerTurn()) {
      game.hintPending = false;
      showHint();
    }
  });
  els["btn-new"].addEventListener("click", function () { newGame(); });
  els["btn-hint"].addEventListener("click", showHint);
  els["btn-flip"].addEventListener("click", function () {
    game.flipped = !game.flipped;
    save();
    renderBoard();
  });
  els["btn-side"].addEventListener("click", function () {
    newGame(game.player === "w" ? "b" : "w");
  });
  els["btn-undo"].addEventListener("click", function () {
    if (game.thinking || !game.history.length) return;
    /* Undo back to the player's previous turn (usually two half-moves). */
    do {
      var last = game.history.pop();
      game.state = C.parseFen(last.fenBefore);
    } while (game.history.length && game.state.turn !== game.player);
    game.selected = null;
    game.hint = null;
    game.hintPending = false;
    game.over = false;
    save();
    renderBoard();
    coach("Coach", "Taken back. Look for a move that improves a piece, makes a threat, or keeps your king safe — then commit to it.");
    maybeAutoHint();
  });

  game = load() || freshGame(1, "w");
  render();
  if (game.history.length) {
    coach("Welcome back", "Your saved game is back on the board at Level " + game.level + ". " +
      (game.state.turn === game.player ? "Your move." : "Coach to move."));
  }
  var st = C.status(game.state, repetitionCount());
  if (st.over) finishGame(st);
  else if (game.state.turn !== game.player) afterMove(null);
  else maybeAutoHint();
})();
