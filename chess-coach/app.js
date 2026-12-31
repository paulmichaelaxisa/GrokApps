/* Chess Coach UI. Engine lives in chess.js (window.ChessCoach). */
(function () {
  "use strict";
  var C = window.ChessCoach;
  /* Dark premium marble piece artwork, embedded in pieces.js as data URIs. */
  function pieceSvg(type, colour) {
    return '<img class="pc-' + type + '" alt="" draggable="false" src="' + window.CHESS_PIECES[colour + type] + '">';
  }

  var STORE_KEY = "chess-coach-v1";

  var els = {};
  ["status", "levels", "level-blurb", "board", "coach", "coach-title", "coach-text",
   "captured-top", "captured-bottom", "moves", "promo", "promo-choices", "coach-close",
   "btn-new", "btn-hint", "btn-undo", "btn-flip", "btn-side",
   "opp-name", "opp-sub", "you-sub", "eval-fill", "eval-num"].forEach(function (id) {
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
    els["opp-sub"].textContent = "Level " + game.level + " \u00b7 " + level().name;
    els["you-sub"].textContent = game.player === "w" ? "White" : "Black";
    (function () {
      var vals = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }, score = 0;
      game.state.board.forEach(function (pc) {
        if (pc) score += (C.colourOf(pc) === "w" ? 1 : -1) * vals[pc.toLowerCase()];
      });
      var mine = game.player === "w" ? score : -score;
      var pct = Math.max(4, Math.min(96, 50 + mine * 6));
      els["eval-fill"].style.height = pct + "%";
      els["eval-num"].textContent = (mine > 0 ? "+" : "") + mine.toFixed(1);
    })();
    els["btn-side"].innerHTML = '<span class="ctl-icon" aria-hidden="true">♟</span>' +
      (game.player === "w" ? "Play Black" : "Play White");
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
