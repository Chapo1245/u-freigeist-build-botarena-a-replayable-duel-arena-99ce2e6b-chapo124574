// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// Rules: 30 orders (size 1-5, ceiling 8-28), 24 capacity per bot per leg,
// cost 3/unit, integer bid > cost and <= ceiling or pass, lowest valid bid
// wins, ties go to the fixed seat priority (Seat 1), winner spends capacity
// and earns bid - cost. The same 30 orders are played twice, seats swapped.

export const ORDERS_PER_DUEL = 30;
export const CAPACITY_PER_LEG = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 0; // Seat 1 wins equal bids, always.

// Deterministic PRNG (mulberry32): same seed, same stream, everywhere.
export function seededRandom(seed) {
  let a = (seed >>> 0) || 1;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ordersFromSeed(seed) {
  const rand = seededRandom(seed * 2654435761);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
    });
  }
  return orders;
}

// ---- Bot interface -------------------------------------------------------
// A bot is { id, name, style, bid(state) } where state is everything the bot
// may see: { seed, leg, seat, orderIndex, ordersLeft, size, ceiling, cost,
// capacityLeft, myScore, rivalScore }. bid returns an integer bid or null
// to pass. The rival's hidden bid is never in the state (sealed bids).
export function botInterface(bot) {
  return typeof bot?.bid === 'function' && typeof bot?.name === 'string';
}

const clampBid = (bid, s) => (bid > s.cost && bid <= s.ceiling ? bid : null);

export const builtinBots = [
  {
    id: 'sprint', name: 'Sprint', style: 'Volume hunter — bids cost+2/unit, wins often, thin margin',
    bid: (s) => (s.size >= 4 && s.ordersLeft > 12 ? null : clampBid(Math.min(s.ceiling, s.cost + 2 * s.size), s)),
  },
  {
    id: 'marge', name: 'Marge', style: 'Margin keeper — bids cost+2/unit+4, passes thin orders',
    bid: (s) => (s.ceiling - s.cost >= 2 * s.size + 4 ? clampBid(Math.min(s.ceiling - 2, s.cost + 2 * s.size + 4), s) : null),
  },
  {
    id: 'taktik', name: 'Taktik v1', style: 'Adaptive — prices headroom + scarcity of capacity',
    bid: (s) => {
      const scarcity = s.capacityLeft / Math.max(1, s.ordersLeft);
      const headroom = s.ceiling - s.cost;
      if (headroom < 2 * s.size && s.ordersLeft > 8) return null;
      const markup = Math.max(2, Math.round(s.size * (scarcity < 0.8 ? 3.2 : 2.4) + headroom * 0.08));
      return clampBid(Math.min(s.ceiling, s.cost + markup), s);
    },
  },
  {
    id: 'zufall', name: 'Zufall-fix', style: 'Seeded pseudo-random — same seed, same bids',
    bid: (s) => {
      const rand = seededRandom(s.seed * 97 + s.leg * 131 + s.seat * 17 + s.orderIndex * 7919);
      if (rand() < 0.15) return null;
      const span = s.ceiling - s.cost;
      return span > 0 ? s.cost + 1 + Math.floor(rand() * span) : null;
    },
  },
];

// Version-comparison challenger: Taktik with a sharper scarcity curve.
export const taktikV2 = {
  id: 'taktik-v2', name: 'Taktik v2', style: 'Adaptive v2 — undercuts late, guards capacity early',
  bid: (s) => {
    const scarcity = s.capacityLeft / Math.max(1, s.ordersLeft);
    const headroom = s.ceiling - s.cost;
    const late = s.ordersLeft <= 8;
    if (headroom < 2 * s.size && s.ordersLeft > 6) return null;
    const markup = late ? Math.max(1, Math.round(s.size * 2.0))
      : Math.max(2, Math.round(s.size * (scarcity < 0.8 ? 3.4 : 2.6) + headroom * 0.05));
    return clampBid(Math.min(s.ceiling, s.cost + markup), s);
  },
};

export const botById = (id) => [...builtinBots, taktikV2].find((b) => b.id === id) ?? builtinBots[0];

function validBid(raw, order, capacityLeft) {
  const cost = COST_PER_UNIT * order.size;
  if (!Number.isInteger(raw)) return null;
  if (raw <= cost || raw > order.ceiling) return null;
  if (capacityLeft < order.size) return null;
  return raw;
}

export function whyOrderWon(entry) {
  const [a, b] = entry.bids;
  if (a === null && b === null) return 'No valid bid — order goes to nobody';
  if (b === null) return `${entry.names[0]} alone valid at ${a}`;
  if (a === null) return `${entry.names[1]} alone valid at ${b}`;
  if (a === b) return `Equal bids ${a} — Seat 1 priority decides`;
  const w = entry.winnerSeat;
  return `Lowest bid wins: ${entry.names[w]} ${entry.bids[w]} < ${entry.bids[1 - w]}`;
}

// One playing of the 30 orders: seatBots[0] sits in Seat 1 (tie priority).
export function runLeg(orders, seatBots, seed, leg) {
  const capacity = [CAPACITY_PER_LEG, CAPACITY_PER_LEG];
  const score = [0, 0];
  const entries = orders.map((order, i) => {
    const cost = COST_PER_UNIT * order.size;
    const raw = seatBots.map((bot, seat) => bot.bid({
      seed, leg, seat, orderIndex: order.index, ordersLeft: ORDERS_PER_DUEL - i,
      size: order.size, ceiling: order.ceiling, cost,
      capacityLeft: capacity[seat], myScore: score[seat], rivalScore: score[1 - seat],
    }));
    const bids = raw.map((r, seat) => validBid(r, order, capacity[seat]));
    let winnerSeat = null;
    if (bids[0] !== null && bids[1] !== null) winnerSeat = bids[0] <= bids[1] ? TIE_PRIORITY_SEAT : 1;
    else if (bids[0] !== null) winnerSeat = 0;
    else if (bids[1] !== null) winnerSeat = 1;
    let profit = 0;
    if (winnerSeat !== null) {
      profit = bids[winnerSeat] - cost;
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    const entry = {
      leg, order: order.index, size: order.size, ceiling: order.ceiling, cost,
      names: seatBots.map((b) => b.name), bids, winnerSeat, profit,
      capacityAfter: [...capacity], scoreAfter: [...score],
    };
    entry.why = whyOrderWon(entry);
    return entry;
  });
  return { leg, seats: seatBots.map((b) => b.id), entries, score, capacityLeft: capacity };
}

// Full duel: same orders twice, seats swapped, higher total wins.
export function runDuel(botA, botB, seed) {
  const orders = ordersFromSeed(seed);
  const leg1 = runLeg(orders, [botA, botB], seed, 1);
  const leg2 = runLeg(orders, [botB, botA], seed, 2);
  const totals = [leg1.score[0] + leg2.score[1], leg1.score[1] + leg2.score[0]];
  const log = {
    game: 'BotArena', seed, bots: [botA.id, botB.id], names: [botA.name, botB.name],
    orders, legs: [leg1, leg2], totals,
    winner: totals[0] === totals[1] ? 'draw' : totals[0] > totals[1] ? botA.name : botB.name,
  };
  log.hash = duelLogHash(log);
  return log;
}

// Short stable hash of the canonical duel log (FNV-1a, 8 hex chars).
export function duelLogHash(log) {
  const canonical = JSON.stringify([log.seed, log.bots, log.legs.map((l) =>
    l.entries.map((e) => [e.size, e.ceiling, e.bids, e.winnerSeat, e.profit]))]);
  let h = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function exportDuelLog(log) {
  return JSON.stringify({ ...log, exportedBy: 'BotArena exportDuelLog' }, null, 2);
}

export function importDuelLog(json) {
  const log = JSON.parse(json);
  if (log.game !== 'BotArena' || !Array.isArray(log.legs)) throw new Error('Not a BotArena duel log');
  const rerun = runDuel(botById(log.bots[0]), botById(log.bots[1]), log.seed);
  return { log, verified: rerun.hash === log.hash, rerunHash: rerun.hash };
}

// Round-robin: every pair, both seat orders inside each duel, 3 seeds.
export function runLeaderboard(seeds = [11, 42, 77]) {
  const table = new Map(builtinBots.map((b) => [b.id,
    { bot: b, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0 }]));
  const duels = [];
  for (let i = 0; i < builtinBots.length; i++) {
    for (let j = i + 1; j < builtinBots.length; j++) {
      for (const seed of seeds) {
        const log = runDuel(builtinBots[i], builtinBots[j], seed);
        duels.push(log);
        const [ra, rb] = [table.get(log.bots[0]), table.get(log.bots[1])];
        ra.played++; rb.played++;
        ra.scoreSum += log.totals[0]; rb.scoreSum += log.totals[1];
        if (log.totals[0] === log.totals[1]) { ra.draws++; rb.draws++; ra.points++; rb.points++; }
        else if (log.totals[0] > log.totals[1]) { ra.wins++; rb.losses++; ra.points += 3; }
        else { rb.wins++; ra.losses++; rb.points += 3; }
      }
    }
  }
  const rows = [...table.values()]
    .map((r) => ({ ...r, avgScore: (r.scoreSum / r.played).toFixed(1) }))
    .sort((a, b) => b.points - a.points || b.avgScore - a.avgScore);
  return { rows, duels, seeds };
}

// Version X vs Y: same 3 opponents, same seeds; list changed orders.
export function compareVersions(botX, botY, opponents, seeds = [42, 7, 99]) {
  const matches = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0;
  for (const opp of opponents) {
    for (const seed of seeds) {
      const logX = runDuel(botX, opp, seed);
      const logY = runDuel(botY, opp, seed);
      totalX += logX.totals[0]; totalY += logY.totals[0];
      if (logX.totals[0] > logX.totals[1]) winsX++;
      if (logY.totals[0] > logY.totals[1]) winsY++;
      matches.push({ opponent: opp.name, seed, x: logX.totals, y: logY.totals, hashX: logX.hash, hashY: logY.hash });
      for (let leg = 0; leg < 2; leg++) {
        for (let o = 0; o < ORDERS_PER_DUEL; o++) {
          const ex = logX.legs[leg].entries[o], ey = logY.legs[leg].entries[o];
          const xWon = ex.winnerSeat !== null && ex.names[ex.winnerSeat] === botX.name;
          const yWon = ey.winnerSeat !== null && ey.names[ey.winnerSeat] === botY.name;
          const xProfit = xWon ? ex.profit : 0, yProfit = yWon ? ey.profit : 0;
          if (xWon !== yWon || xProfit !== yProfit) {
            changedOrders.push({
              opponent: opp.name, seed, leg: leg + 1, order: ex.order,
              size: ex.size, ceiling: ex.ceiling,
              x: xWon ? `won +${xProfit}` : 'lost/pass', y: yWon ? `won +${yProfit}` : 'lost/pass',
            });
          }
        }
      }
    }
  }
  return { botX, botY, matches, changedOrders, totalX, totalY, winsX, winsY, seeds };
}
