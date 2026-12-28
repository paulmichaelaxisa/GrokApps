# Chess Coach

Phone-first chess against an on-device engine, with four difficulty levels:

| Level | Name | What it does |
| --- | --- | --- |
| 1 | Learner | Shows a hint on every turn and explains the strategy behind it. After your move the coach grades it and explains the idea; after its own move it explains what it was trying to do. Plays beatable, sensible chess. |
| 2 | Casual | Friendly game, hint on request. |
| 3 | Club | Punishes loose moves. |
| 4 | Strong | Full-depth search, no deliberate mistakes. |

Full rules: castling (including through-check), en passant (including the
pinned-pawn case), promotion with piece choice, checkmate, stalemate,
fifty-move, insufficient material and threefold repetition draws. Captured
pieces, material difference, move list in SAN, undo, flip board, play as
White or Black. The game in progress is saved on the device and restored on
launch. Works fully offline; no network permission in the Android wrapper.

Zero-build static PWA like the other GrokApps: `index.html`, `styles.css`,
`app.js` (UI) and `chess.js` (rules, search, hints and strategy notes — no
dependencies, also loadable from Node for tests).

## Tests

```bash
node --test test/chess.test.mjs
```

Covers perft move-generation counts (start position and Kiwipete), castling
and en-passant legality, promotion, mate/stalemate detection, SAN, mate-in-one
at every level, and the Level 1 hint/coach explanations.

Android wrapper: [`../android/chess-coach/`](../android/chess-coach/)
(package `com.paulaxisa.chesscoach`).
