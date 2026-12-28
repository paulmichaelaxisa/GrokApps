/* Chess Coach engine: rules, search, hints and plain-English strategy notes.
   Zero dependencies. Works in the browser (window.ChessCoach) and in Node
   (module.exports) so the same code is covered by test/chess.test.mjs. */
(function (global) {
  "use strict";

  var START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  var VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  var NAMES = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
  var MATE = 100000;

  /* Piece-square tables, from White's point of view, a8 first. */
  var PST = {
    p: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10,
        5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5,
        5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    n: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40,
        -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30,
        -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30,
        -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    b: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10,
        -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10,
        -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10,
        -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    r: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5,
        -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5,
        -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    q: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10,
        -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5,
        -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    k: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30,
        -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30,
        -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10,
        20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
    kEnd: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30,
        -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30,
        -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30,
        -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50]
  };

  var LEVELS = [
    { id: 1, name: "Learner", depth: 2, slack: 320, hints: true, coach: true,
      blurb: "Hints on every turn, with the idea behind each move explained." },
    { id: 2, name: "Casual", depth: 2, slack: 110, hints: false, coach: false,
      blurb: "A friendly game. Ask for a hint whenever you want one." },
    { id: 3, name: "Club", depth: 3, slack: 25, hints: false, coach: false,
      blurb: "Punishes loose moves. Bring a plan." },
    { id: 4, name: "Strong", depth: 4, slack: 0, hints: false, coach: false,
      blurb: "The best this phone engine can play. Good luck." }
  ];

  function colourOf(piece) { return piece === piece.toUpperCase() ? "w" : "b"; }
  function other(c) { return c === "w" ? "b" : "w"; }
  function fileOf(sq) { return sq % 8; }
  function rankOf(sq) { return Math.floor(sq / 8); } /* 0 = rank 8 */
  function sqName(sq) { return "abcdefgh"[fileOf(sq)] + (8 - rankOf(sq)); }
  function onBoard(f, r) { return f >= 0 && f < 8 && r >= 0 && r < 8; }

  function parseFen(fen) {
    var parts = (fen || START_FEN).trim().split(/\s+/);
    var rows = parts[0].split("/");
    var board = new Array(64).fill(null);
    for (var r = 0; r < 8; r++) {
      var f = 0;
      for (var i = 0; i < rows[r].length; i++) {
        var ch = rows[r][i];
        if (/\d/.test(ch)) f += Number(ch);
        else { board[r * 8 + f] = ch; f++; }
      }
    }
    var ep = -1;
    if (parts[3] && parts[3] !== "-") {
      ep = (8 - Number(parts[3][1])) * 8 + "abcdefgh".indexOf(parts[3][0]);
    }
    return {
      board: board,
      turn: parts[1] === "b" ? "b" : "w",
      castling: parts[2] && parts[2] !== "-" ? parts[2] : "",
      ep: ep,
      half: Number(parts[4] || 0),
      full: Number(parts[5] || 1)
    };
  }

  function toFen(s) {
    var out = [];
    for (var r = 0; r < 8; r++) {
      var empty = 0, row = "";
      for (var f = 0; f < 8; f++) {
        var p = s.board[r * 8 + f];
        if (!p) empty++;
        else { if (empty) row += empty; empty = 0; row += p; }
      }
      if (empty) row += empty;
      out.push(row);
    }
    return out.join("/") + " " + s.turn + " " + (s.castling || "-") + " " +
      (s.ep >= 0 ? sqName(s.ep) : "-") + " " + s.half + " " + s.full;
  }

  function positionKey(s) {
    return s.board.map(function (p) { return p || "."; }).join("") +
      s.turn + s.castling + s.ep;
  }

  function kingSq(board, colour) {
    var k = colour === "w" ? "K" : "k";
    for (var i = 0; i < 64; i++) if (board[i] === k) return i;
    return -1;
  }

  var KNIGHT = [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]];
  var KING = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  var DIAG = [[1,1],[1,-1],[-1,1],[-1,-1]];
  var STRAIGHT = [[1,0],[-1,0],[0,1],[0,-1]];

  function attacked(board, sq, by) {
    var f = fileOf(sq), r = rankOf(sq), i, nf, nr, p;
    /* pawns: a white pawn attacks from one rank below the target (higher r) */
    var pr = by === "w" ? r + 1 : r - 1;
    var pawn = by === "w" ? "P" : "p";
    for (i = -1; i <= 1; i += 2) {
      nf = f + i;
      if (onBoard(nf, pr) && board[pr * 8 + nf] === pawn) return true;
    }
    var knight = by === "w" ? "N" : "n";
    for (i = 0; i < 8; i++) {
      nf = f + KNIGHT[i][0]; nr = r + KNIGHT[i][1];
      if (onBoard(nf, nr) && board[nr * 8 + nf] === knight) return true;
    }
    var king = by === "w" ? "K" : "k";
    for (i = 0; i < 8; i++) {
      nf = f + KING[i][0]; nr = r + KING[i][1];
      if (onBoard(nf, nr) && board[nr * 8 + nf] === king) return true;
    }
    var sliders = [
      [DIAG, by === "w" ? "BQ" : "bq"],
      [STRAIGHT, by === "w" ? "RQ" : "rq"]
    ];
    for (var s = 0; s < 2; s++) {
      var dirs = sliders[s][0], pieces = sliders[s][1];
      for (i = 0; i < 4; i++) {
        nf = f; nr = r;
        while (true) {
          nf += dirs[i][0]; nr += dirs[i][1];
          if (!onBoard(nf, nr)) break;
          p = board[nr * 8 + nf];
          if (p) { if (pieces.indexOf(p) >= 0) return true; break; }
        }
      }
    }
    return false;
  }

  function inCheck(s, colour) {
    return attacked(s.board, kingSq(s.board, colour || s.turn), other(colour || s.turn));
  }

  function pseudoMoves(s) {
    var moves = [], board = s.board, turn = s.turn;
    function add(from, to, extra) {
      var m = { from: from, to: to, piece: board[from], captured: board[to] || null };
      if (extra) for (var k in extra) m[k] = extra[k];
      moves.push(m);
    }
    for (var sq = 0; sq < 64; sq++) {
      var piece = board[sq];
      if (!piece || colourOf(piece) !== turn) continue;
      var type = piece.toLowerCase(), f = fileOf(sq), r = rankOf(sq), i, nf, nr, target;
      if (type === "p") {
        var dir = turn === "w" ? -1 : 1;
        var startRank = turn === "w" ? 6 : 1;
        var promoRank = turn === "w" ? 0 : 7;
        var one = (r + dir) * 8 + f;
        if (onBoard(f, r + dir) && !board[one]) {
          if (r + dir === promoRank) {
            ["q", "r", "b", "n"].forEach(function (pr) { add(sq, one, { promo: pr }); });
          } else {
            add(sq, one);
            var two = (r + 2 * dir) * 8 + f;
            if (r === startRank && !board[two]) add(sq, two, { double: true });
          }
        }
        for (i = -1; i <= 1; i += 2) {
          nf = f + i; nr = r + dir;
          if (!onBoard(nf, nr)) continue;
          target = nr * 8 + nf;
          if (board[target] && colourOf(board[target]) !== turn) {
            if (nr === promoRank) {
              ["q", "r", "b", "n"].forEach(function (pr) { add(sq, target, { promo: pr }); });
            } else add(sq, target);
          } else if (target === s.ep) {
            add(sq, target, { ep: true, captured: turn === "w" ? "p" : "P" });
          }
        }
      } else if (type === "n" || type === "k") {
        var steps = type === "n" ? KNIGHT : KING;
        for (i = 0; i < 8; i++) {
          nf = f + steps[i][0]; nr = r + steps[i][1];
          if (!onBoard(nf, nr)) continue;
          target = nr * 8 + nf;
          if (!board[target] || colourOf(board[target]) !== turn) add(sq, target);
        }
        if (type === "k") addCastling(s, sq, add);
      } else {
        var dirs = type === "b" ? DIAG : type === "r" ? STRAIGHT : KING;
        for (i = 0; i < dirs.length; i++) {
          nf = f; nr = r;
          while (true) {
            nf += dirs[i][0]; nr += dirs[i][1];
            if (!onBoard(nf, nr)) break;
            target = nr * 8 + nf;
            if (!board[target]) add(sq, target);
            else {
              if (colourOf(board[target]) !== turn) add(sq, target);
              break;
            }
          }
        }
      }
    }
    return moves;
  }

  function addCastling(s, kingFrom, add) {
    var home = s.turn === "w" ? 60 : 4; /* e1 / e8 */
    if (kingFrom !== home || inCheck(s)) return;
    var enemy = other(s.turn);
    var sides = s.turn === "w"
      ? [{ right: "K", rook: 63, empty: [61, 62], safe: [61, 62], to: 62 },
         { right: "Q", rook: 56, empty: [57, 58, 59], safe: [58, 59], to: 58 }]
      : [{ right: "k", rook: 7, empty: [5, 6], safe: [5, 6], to: 6 },
         { right: "q", rook: 0, empty: [1, 2, 3], safe: [2, 3], to: 2 }];
    sides.forEach(function (side) {
      if (s.castling.indexOf(side.right) < 0) return;
      var rook = s.board[side.rook];
      if (!rook || rook.toLowerCase() !== "r" || colourOf(rook) !== s.turn) return;
      for (var i = 0; i < side.empty.length; i++) if (s.board[side.empty[i]]) return;
      for (var j = 0; j < side.safe.length; j++) {
        if (attacked(s.board, side.safe[j], enemy)) return;
      }
      add(kingFrom, side.to, { castle: side.right });
    });
  }

  function applyMove(s, m) {
    var board = s.board.slice();
    var piece = board[m.from];
    board[m.from] = null;
    if (m.ep) board[m.to + (s.turn === "w" ? 8 : -8)] = null;
    board[m.to] = m.promo
      ? (s.turn === "w" ? m.promo.toUpperCase() : m.promo)
      : piece;
    if (m.castle) {
      var rookMoves = { K: [63, 61], Q: [56, 59], k: [7, 5], q: [0, 3] };
      var rm = rookMoves[m.castle];
      board[rm[1]] = board[rm[0]];
      board[rm[0]] = null;
    }
    var castling = s.castling;
    function drop(ch) { castling = castling.replace(ch, ""); }
    if (piece === "K") { drop("K"); drop("Q"); }
    if (piece === "k") { drop("k"); drop("q"); }
    [[63, "K"], [56, "Q"], [7, "k"], [0, "q"]].forEach(function (pair) {
      if (m.from === pair[0] || m.to === pair[0]) drop(pair[1]);
    });
    return {
      board: board,
      turn: other(s.turn),
      castling: castling,
      ep: m.double ? (m.from + m.to) / 2 : -1,
      half: (piece.toLowerCase() === "p" || m.captured) ? 0 : s.half + 1,
      full: s.full + (s.turn === "b" ? 1 : 0)
    };
  }

  function legalMoves(s) {
    return pseudoMoves(s).filter(function (m) {
      var next = applyMove(s, m);
      return !attacked(next.board, kingSq(next.board, s.turn), next.turn);
    });
  }

  function insufficientMaterial(board) {
    var pieces = board.filter(Boolean).map(function (p) { return p.toLowerCase(); });
    var rest = pieces.filter(function (p) { return p !== "k"; });
    if (rest.length === 0) return true;
    if (rest.length === 1 && (rest[0] === "b" || rest[0] === "n")) return true;
    return false;
  }

  /* Game status for the side to move. repetitionCount is supplied by the UI. */
  function status(s, repetitionCount) {
    var moves = legalMoves(s);
    var check = inCheck(s);
    if (moves.length === 0) {
      if (check) return { over: true, result: s.turn === "w" ? "0-1" : "1-0",
        reason: "checkmate", winner: other(s.turn), check: true };
      return { over: true, result: "½-½", reason: "stalemate", check: false };
    }
    if (s.half >= 100) return { over: true, result: "½-½", reason: "fifty-move rule", check: check };
    if (insufficientMaterial(s.board)) {
      return { over: true, result: "½-½", reason: "insufficient material", check: check };
    }
    if ((repetitionCount || 1) >= 3) {
      return { over: true, result: "½-½", reason: "threefold repetition", check: check };
    }
    return { over: false, check: check };
  }

  function toSan(s, m) {
    if (m.castle) {
      var base = (m.castle === "K" || m.castle === "k") ? "O-O" : "O-O-O";
      return base + sanSuffix(s, m);
    }
    var type = m.piece.toLowerCase(), san = "";
    if (type === "p") {
      if (m.captured) san += "abcdefgh"[fileOf(m.from)] + "x";
      san += sqName(m.to);
      if (m.promo) san += "=" + m.promo.toUpperCase();
    } else {
      san += type.toUpperCase();
      var rivals = legalMoves(s).filter(function (x) {
        return x.to === m.to && x.from !== m.from && x.piece === m.piece;
      });
      if (rivals.length) {
        var sameFile = rivals.some(function (x) { return fileOf(x.from) === fileOf(m.from); });
        var sameRank = rivals.some(function (x) { return rankOf(x.from) === rankOf(m.from); });
        if (!sameFile) san += "abcdefgh"[fileOf(m.from)];
        else if (!sameRank) san += String(8 - rankOf(m.from));
        else san += sqName(m.from);
      }
      if (m.captured) san += "x";
      san += sqName(m.to);
    }
    return san + sanSuffix(s, m);
  }

  function sanSuffix(s, m) {
    var next = applyMove(s, m);
    if (!inCheck(next)) return "";
    return legalMoves(next).length === 0 ? "#" : "+";
  }

  function evaluate(s) {
    /* Centipawns from White's point of view. */
    var queens = 0, material = 0, i, p;
    for (i = 0; i < 64; i++) {
      p = s.board[i];
      if (!p) continue;
      if (p.toLowerCase() === "q") queens++;
      material += VALUES[p.toLowerCase()];
    }
    var endgame = queens === 0 || material < 2600;
    var score = 0;
    for (i = 0; i < 64; i++) {
      p = s.board[i];
      if (!p) continue;
      var type = p.toLowerCase();
      var table = type === "k" && endgame ? PST.kEnd : PST[type];
      if (colourOf(p) === "w") score += VALUES[type] + table[i];
      else score -= VALUES[type] + table[(7 - rankOf(i)) * 8 + fileOf(i)];
    }
    return score;
  }

  function orderMoves(moves) {
    return moves.sort(function (a, b) {
      return moveGuess(b) - moveGuess(a);
    });
  }
  function moveGuess(m) {
    var guess = 0;
    if (m.captured) guess += 10 * VALUES[m.captured.toLowerCase()] - VALUES[m.piece.toLowerCase()] / 10;
    if (m.promo) guess += VALUES[m.promo];
    return guess;
  }

  function quiescence(s, alpha, beta, ply) {
    var standPat = (s.turn === "w" ? 1 : -1) * evaluate(s);
    if (ply >= 8) return standPat;
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    var captures = orderMoves(legalMoves(s).filter(function (m) { return m.captured || m.promo; }));
    for (var i = 0; i < captures.length; i++) {
      var score = -quiescence(applyMove(s, captures[i]), -beta, -alpha, ply + 1);
      if (score >= beta) return beta;
      if (score > alpha) alpha = score;
    }
    return alpha;
  }

  function search(s, depth, alpha, beta, ply) {
    if (s.half >= 100 || insufficientMaterial(s.board)) return 0;
    if (depth === 0) return quiescence(s, alpha, beta, ply);
    var moves = orderMoves(legalMoves(s));
    if (moves.length === 0) return inCheck(s) ? -MATE + ply : 0;
    var best = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      var score = -search(applyMove(s, moves[i]), depth - 1, -beta, -alpha, ply + 1);
      if (score > best) best = score;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
    return best;
  }

  /* Score every legal move at the given depth, best first.
     Scores are from the mover's point of view. */
  function scoreMoves(s, depth) {
    return orderMoves(legalMoves(s)).map(function (m) {
      var next = applyMove(s, m);
      var score = depth <= 1
        ? -search(next, 0, -Infinity, Infinity, 1)
        : -search(next, depth - 1, -Infinity, Infinity, 1);
      return { move: m, score: score, san: toSan(s, m) };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  function bestMove(s, depth) {
    var scored = scoreMoves(s, depth || 3);
    return scored.length ? scored[0] : null;
  }

  function chooseAiMove(s, levelId, rng) {
    var level = LEVELS.filter(function (l) { return l.id === levelId; })[0] || LEVELS[0];
    var scored = scoreMoves(s, level.depth);
    if (!scored.length) return null;
    if (!level.slack) return scored[0];
    var random = rng || Math.random;
    var pool = scored.filter(function (x) { return x.score >= scored[0].score - level.slack; });
    /* Weight towards the better moves so Learner still plays sensible chess. */
    var weights = pool.map(function (x, i) { return 1 / (i + 1); });
    var total = weights.reduce(function (a, b) { return a + b; }, 0);
    var pick = random() * total;
    for (var i = 0; i < pool.length; i++) {
      pick -= weights[i];
      if (pick <= 0) return pool[i];
    }
    return pool[0];
  }

  function isEndgame(s) {
    var material = 0, queens = 0;
    s.board.forEach(function (p) {
      if (!p) return;
      material += VALUES[p.toLowerCase()];
      if (p.toLowerCase() === "q") queens++;
    });
    return queens === 0 || material < 2600;
  }

  function isPassedPawn(board, sq, colour) {
    var f = fileOf(sq), r = rankOf(sq);
    var enemyPawn = colour === "w" ? "p" : "P";
    for (var df = -1; df <= 1; df++) {
      var nf = f + df;
      if (nf < 0 || nf > 7) continue;
      var nr = r + (colour === "w" ? -1 : 1);
      while (nr >= 0 && nr < 8) {
        if (board[nr * 8 + nf] === enemyPawn) return false;
        nr += colour === "w" ? -1 : 1;
      }
    }
    return true;
  }

  /* Plain-English strategy note for a move, aimed at a learner. */
  function explainMove(s, m) {
    var next = applyMove(s, m);
    var type = m.piece.toLowerCase();
    var colour = s.turn;
    var reasons = [];
    var principle = "Improve your position";
    var replies = legalMoves(next);
    var givesCheck = inCheck(next);

    if (givesCheck && replies.length === 0) {
      return { principle: "Checkmate", text: "Checkmate — the king has no escape. Game over." };
    }
    if (m.castle) {
      principle = "King safety";
      reasons.push("Castling tucks your king behind its pawns and brings the rook into the game — two jobs in one move.");
    }
    if (m.promo) {
      principle = "Promotion";
      reasons.push("The pawn reaches the end and becomes a " + NAMES[m.promo] +
        ". Passed pawns are a long-term plan: push them and your opponent must spend pieces stopping them.");
    }
    if (m.captured) {
      var won = VALUES[m.captured.toLowerCase()];
      var risked = VALUES[type];
      principle = "Win material";
      if (won > risked + 50) {
        reasons.push("This wins the " + NAMES[m.captured.toLowerCase()] +
          " for less than it is worth. Count material after every capture: pawn 1, knight/bishop 3, rook 5, queen 9.");
      } else if (won >= risked - 50) {
        reasons.push("This trades your " + NAMES[type] + " for their " +
          NAMES[m.captured.toLowerCase()] + " — roughly equal, so look at what the trade leaves behind: open lines, better squares, fewer defenders.");
      } else {
        reasons.push("This gives up your " + NAMES[type] + " for their " +
          NAMES[m.captured.toLowerCase()] + ", so it only works because of what follows — usually a check, a fork, or a mate threat. Sacrifices need a concrete payoff.");
      }
    }
    if (givesCheck) {
      if (!m.captured) principle = "Create threats";
      reasons.push("Check forces your opponent to spend their move saving the king, so you gain time (a tempo) to improve another piece.");
    }
    if (inCheck(s) && !m.castle) {
      reasons.push("First job when in check: get out of it in a way that also improves something — block with a developing piece, or move the king towards safety, not into the open.");
    }
    var fromRank = rankOf(m.from), toFile = fileOf(m.to), toRank = rankOf(m.to);
    var backRank = colour === "w" ? 7 : 0;
    if ((type === "n" || type === "b") && fromRank === backRank && s.full <= 12) {
      principle = "Develop your pieces";
      reasons.push("Bringing the " + NAMES[type] + " out early fights for the centre and gets you closer to castling. In the opening, develop a new piece most moves and don't move the same piece twice without a reason.");
    }
    if (type === "p" && (toFile === 3 || toFile === 4) &&
        ((colour === "w" && toRank <= 4) || (colour === "b" && toRank >= 3))) {
      if (principle === "Improve your position") principle = "Control the centre";
      reasons.push("A central pawn claims space and opens lines for your bishops and queen. The centre squares (d4, e4, d5, e5) are the most valuable real estate on the board.");
    }
    if (type === "p" && isPassedPawn(next.board, m.to, colour) && !m.promo) {
      var advanced = colour === "w" ? toRank <= 3 : toRank >= 4;
      if (advanced) {
        if (principle === "Improve your position") principle = "Passed pawn";
        reasons.push("This pawn is now passed — no enemy pawn can stop it. Passed pawns must be pushed, and the threat ties down your opponent's pieces.");
      }
    }
    if (type === "r") {
      var fileClear = true;
      for (var r = 0; r < 8; r++) {
        var p = next.board[r * 8 + toFile];
        if (p && p.toLowerCase() === "p") { fileClear = false; break; }
      }
      var seventh = colour === "w" ? toRank === 1 : toRank === 6;
      if (seventh) {
        if (principle === "Improve your position") principle = "Rook on the seventh";
        reasons.push("A rook on the seventh rank attacks pawns from behind and boxes in the enemy king — one of the strongest squares a rook can reach.");
      } else if (fileClear) {
        if (principle === "Improve your position") principle = "Open file";
        reasons.push("The rook lands on an open file, where it controls the whole column. Rooks belong on open files, behind passed pawns, and doubled up when you can.");
      }
    }
    if (type === "k" && isEndgame(s) && !m.castle) {
      if (principle === "Improve your position") principle = "Activate your king";
      reasons.push("With few pieces left, the king stops hiding and becomes a fighting piece — march it towards the centre and the pawns.");
    }
    /* Threat created: the moved piece now attacks something valuable. */
    if (!m.captured && !givesCheck && type !== "k") {
      var threats = replies.length ? [] : [];
      next.board.forEach(function (p, sq) {
        if (p && colourOf(p) !== colour && p.toLowerCase() !== "k" &&
            VALUES[p.toLowerCase()] >= 300 &&
            attacked(next.board, sq, colour) &&
            !attacked(next.board, sq, other(colour))) {
          threats.push(NAMES[p.toLowerCase()] + " on " + sqName(sq));
        }
      });
      if (threats.length) {
        principle = "Create threats";
        reasons.push("This attacks the undefended " + threats[0] +
          ". A move that makes a threat your opponent must answer is how you take the initiative.");
      }
    }
    if (!reasons.length) {
      reasons.push("This improves your worst-placed piece and keeps your options open. " +
        "When there's no tactic, ask: which of my pieces is doing least, and where would it be happier?");
    }
    return { principle: principle, text: reasons.slice(0, 2).join(" ") };
  }

  /* Coach feedback after the learner's move, comparing it with the best move. */
  function coachFeedback(s, chosen, depth) {
    var scored = scoreMoves(s, depth || 3);
    if (!scored.length) return null;
    var mine = scored.filter(function (x) {
      return x.move.from === chosen.from && x.move.to === chosen.to &&
        (x.move.promo || null) === (chosen.promo || null);
    })[0];
    if (!mine) return null;
    var best = scored[0];
    var loss = best.score - mine.score;
    var note = explainMove(s, chosen);
    if (mine.san === best.san || loss <= 30) {
      return { grade: "great", san: mine.san, principle: note.principle,
        text: "Good move. " + note.text };
    }
    if (loss <= 110) {
      return { grade: "ok", san: mine.san, principle: note.principle,
        text: "Playable. " + note.text + " Slightly stronger was " + best.san + "." };
    }
    var bestNote = explainMove(s, best.move);
    return { grade: "mistake", san: mine.san, principle: bestNote.principle,
      text: "Careful — that gives ground away. Stronger was " + best.san + ". " + bestNote.text };
  }

  function perft(s, depth) {
    if (depth === 0) return 1;
    var moves = legalMoves(s), nodes = 0;
    for (var i = 0; i < moves.length; i++) nodes += perft(applyMove(s, moves[i]), depth - 1);
    return nodes;
  }

  var api = {
    START_FEN: START_FEN, VALUES: VALUES, NAMES: NAMES, LEVELS: LEVELS,
    parseFen: parseFen, toFen: toFen, positionKey: positionKey,
    legalMoves: legalMoves, applyMove: applyMove, status: status,
    inCheck: inCheck, attacked: attacked, toSan: toSan, sqName: sqName,
    evaluate: evaluate, scoreMoves: scoreMoves, bestMove: bestMove,
    chooseAiMove: chooseAiMove, explainMove: explainMove,
    coachFeedback: coachFeedback, perft: perft, colourOf: colourOf, other: other
  };

  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.ChessCoach = api;
})(typeof window !== "undefined" ? window : globalThis);
