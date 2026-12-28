import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const C = require("../chess.js");

function sanList(state) {
  return C.legalMoves(state).map((m) => C.toSan(state, m));
}
function play(state, san) {
  const move = C.legalMoves(state).find((m) => C.toSan(state, m) === san);
  assert.ok(move, `move ${san} should be legal`);
  return C.applyMove(state, move);
}

test("perft: start position", () => {
  const s = C.parseFen(C.START_FEN);
  assert.equal(C.perft(s, 1), 20);
  assert.equal(C.perft(s, 2), 400);
  assert.equal(C.perft(s, 3), 8902);
});

test("perft: Kiwipete (castling, pins, promotions nearby)", () => {
  const s = C.parseFen("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1");
  assert.equal(C.perft(s, 2), 2039);
  assert.equal(C.perft(s, 3), 97862);
});

test("FEN round-trips", () => {
  for (const fen of [
    C.START_FEN,
    "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
    "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
  ]) {
    assert.equal(C.toFen(C.parseFen(fen)), fen);
  }
});

test("castling through check is illegal, the other side is fine", () => {
  // Black rook on f8 covers f1, so O-O is illegal but O-O-O is allowed.
  const s = C.parseFen("5rk1/8/8/8/8/8/8/R3K2R w KQ - 0 1");
  const sans = sanList(s);
  assert.ok(!sans.includes("O-O"));
  assert.ok(sans.includes("O-O-O"));
});

test("en passant capture that exposes the king is illegal", () => {
  // bxc6 e.p. would open the 5th rank from the rook on h5 to the king on a5.
  const s = C.parseFen("8/8/8/KPp4r/8/8/8/7k w - c6 0 1");
  assert.ok(!sanList(s).includes("bxc6"));
});

test("promotion offers all four pieces", () => {
  const s = C.parseFen("8/P7/8/8/8/8/k6K/8 w - - 0 1");
  const sans = sanList(s);
  for (const san of ["a8=Q+", "a8=R+", "a8=B", "a8=N"]) assert.ok(sans.includes(san), san);
});

test("checkmate and stalemate are detected", () => {
  let s = C.parseFen(C.START_FEN);
  for (const san of ["f3", "e5", "g4", "Qh4#"]) s = play(s, san);
  const mate = C.status(s);
  assert.equal(mate.over, true);
  assert.equal(mate.reason, "checkmate");
  assert.equal(mate.winner, "b");

  const stale = C.status(C.parseFen("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1"));
  assert.equal(stale.over, true);
  assert.equal(stale.reason, "stalemate");
});

test("SAN disambiguates knights", () => {
  const s = C.parseFen("8/8/8/8/8/5N2/8/1N2K2k w - - 0 1");
  const sans = sanList(s);
  assert.ok(sans.includes("Nbd2"));
  assert.ok(sans.includes("Nfd2"));
});

test("engine finds mate in one at every level", () => {
  const s = C.parseFen("6k1/5ppp/8/8/8/8/8/R6K w - - 0 1");
  for (const level of C.LEVELS) {
    assert.equal(C.chooseAiMove(s, level.id, () => 0).san, "Ra8#");
  }
});

test("engine takes a free queen", () => {
  const s = C.parseFen("4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1");
  assert.equal(C.bestMove(s, 3).san, "Rxd5");
});

test("Level 1 hints come with a strategy explanation", () => {
  const s = C.parseFen(C.START_FEN);
  const best = C.bestMove(s, 3);
  const note = C.explainMove(s, best.move);
  assert.ok(note.principle.length > 0);
  assert.ok(note.text.length > 40);
  assert.equal(C.LEVELS[0].hints, true);
  assert.equal(C.LEVELS[0].coach, true);
});

test("coach praises a good move and flags hanging the queen", () => {
  const start = C.parseFen(C.START_FEN);
  const e4 = C.legalMoves(start).find((m) => C.toSan(start, m) === "e4");
  assert.equal(C.coachFeedback(start, e4, 3).grade, "great");

  // Qh5?? walks into gxh5... actually pawn on g6 captures the queen.
  const s = C.parseFen("4k3/8/6p1/8/8/8/8/3QK3 w - - 0 1");
  const qh5 = C.legalMoves(s).find((m) => C.toSan(s, m) === "Qh5");
  const feedback = C.coachFeedback(s, qh5, 3);
  assert.equal(feedback.grade, "mistake");
  assert.match(feedback.text, /Stronger was/);
});

test("a full Level 1 vs Level 3 game terminates legally", () => {
  let s = C.parseFen(C.START_FEN);
  let seed = 42;
  const rng = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let ply = 0; ply < 300 && !C.status(s).over; ply++) {
    const choice = C.chooseAiMove(s, s.turn === "w" ? 1 : 3, rng);
    assert.ok(choice, "a move should exist while the game is live");
    s = C.applyMove(s, choice.move);
  }
});
