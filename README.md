# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Chapo1245/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b-chapo124574/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Chapo1245/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b-chapo124574/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two autonomous bot strategies duel over **30 sealed-bid delivery orders**
(size 1–5 units, price ceiling 8–28 points). Each bot starts every leg with
**24 capacity units**; cost is **3 points per unit**. A bid is an integer
above cost and at or below the ceiling, or a pass. The **lowest valid bid
wins** — equal bids go to the fixed **Seat 1 priority** — and the winner
spends the capacity and earns **bid − cost**. An order with no valid bid goes
to nobody. The same 30 orders are played **twice with seats swapped**; the
higher total wins, equal totals draw.

## Open the app

Static files, no build step, no network. Serve the folder and open the game:

```sh
python3 -m http.server 8000
# then open http://localhost:8000/game/index.html
```

Screens: **Arena** (live duel, play/pause/step), **Replay** (reopen any duel
from its seed, step order by order with why each order was won or lost, seed
and duel-log hash shown large), **Leaderboard** (round-robin of all built-in
bots, both seat orders, W/D/L, 3-1-0 league points, average score),
**Versions** (Taktik v1 vs v2 against the same 3 opponents on the same seeds,
with every changed order listed), **Developer** (bot interface + JSON
export/import of a full duel log, hash-verified on import).

Built-in bots: **Sprint** (volume), **Marge** (margin), **Taktik v1**
(adaptive), **Zufall-fix** (seeded pseudo-random). All deterministic: the
same seed and bots always produce the identical duel log and hash.

## Bot interface

A bot is a JavaScript object with one function. It sees only the visible
state — never the rival's sealed bid — and returns an integer bid or `null`
to pass:

```js
const myBot = {
  id: 'my-bot',
  name: 'MyBot',
  style: 'What this bot does',
  bid(state) {
    // state: { seed, leg, seat, orderIndex, ordersLeft, size, ceiling,
    //          cost, capacityLeft, myScore, rivalScore }
    return state.cost + 2 * state.size; // integer bid, or null to pass
  },
};
```

## Add a bot

1. Write `bid(state)` as above.
2. Add the bot to `builtinBots` in `game/engine.js`.
3. It appears in the arena pickers, the round-robin leaderboard and the
   version comparison. Duels stay deterministic and hash-verifiable:
   `exportDuelLog(log)` / `importDuelLog(json)` in `game/engine.js` round-trip
   a full duel, and import re-runs the seed to verify the hash.

## Layout

- `game/index.html` — page shell and styles
- `game/engine.js` — deterministic duel engine, bots, leaderboard, version
  comparison, log export/import
- `game/app.js` — the five screens, driven live by the engine
- `main.ts` — Node 22 entry program: writes `game/`, `screenshots/` and
  `dossier.json` to `/output` using make.fun's `buildDossier`
- `screenshots/` — real captures of the running app

MIT licensed; see `LICENSE`.

<sub>Entered on [make.fun](https://make.fun/?ref=wtacm6ft&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>
