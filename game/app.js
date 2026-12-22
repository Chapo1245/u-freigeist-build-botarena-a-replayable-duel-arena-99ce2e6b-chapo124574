// BotArena screens, all driven live by engine.js (no hard-coded results):
// Arena live duel, Replay from seed, Leaderboard round-robin,
// Version comparison, Developer page with JSON export/import.
import {
  builtinBots, taktikV2, botById, runDuel, runLeaderboard,
  compareVersions, exportDuelLog, importDuelLog, CAPACITY_PER_LEG,
} from './engine.js';

const q = new URLSearchParams(location.search);
const state = {
  screen: q.get('screen') ?? 'arena',
  a: q.get('a') ?? 'sprint',
  b: q.get('b') ?? 'taktik',
  seed: Number(q.get('seed') ?? 42),
  step: Number(q.get('step') ?? 41), // 1..60 across both legs
  playing: false,
};
const $app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const duel = () => runDuel(botById(state.a), botById(state.b), state.seed);
const flatEntries = (log) => log.legs.flatMap((leg) =>
  leg.entries.map((e) => ({ ...e, seatNames: leg.seats.map((id) => botById(id).name) })));

const SCREENS = [['arena', '⚔ Arena'], ['replay', '↺ Replay'], ['leaderboard', '🏆 Leaderboard'],
  ['version', '⇄ Versions'], ['developer', '{ } Developer']];
function renderTabs() {
  document.getElementById('tabs').innerHTML = SCREENS.map(([id, label]) =>
    `<button class="${state.screen === id ? 'on' : ''}" data-screen="${id}">${label}</button>`).join('');
  document.querySelectorAll('#tabs button').forEach((btn) =>
    btn.addEventListener('click', () => { state.screen = btn.dataset.screen; render(); }));
}

const rulesStrip = `<div class="rules">
  <span><b>30</b> delivery orders · size 1–5 · ceiling 8–28</span>
  <span><b>24</b> capacity per bot, each leg</span>
  <span>cost <b>3</b>/unit · bid integer &gt; cost, ≤ ceiling, or pass</span>
  <span><b>lowest</b> valid bid wins · equal bids → <b>Seat 1 priority</b></span>
  <span>winner earns <b>bid − cost</b></span>
  <span>same orders <b>twice, seats swapped</b></span></div>`;

function seedBar(log, extra = '') {
  const opts = (sel) => builtinBots.map((b) =>
    `<option value="${b.id}" ${b.id === sel ? 'selected' : ''}>${b.name}</option>`).join('');
  return `<div class="seedbar">
    <div><div class="lbl">Bot A</div><select id="selA">${opts(state.a)}</select></div>
    <div><div class="lbl">Bot B</div><select id="selB">${opts(state.b)}</select></div>
    <div><div class="lbl">Seed</div><input id="seedIn" type="number" value="${state.seed}" style="width:90px"></div>
    <div><div class="lbl">Duel-log hash</div><div class="big">#${log.hash}</div></div>
    <div style="margin-left:auto;text-align:right"><div class="lbl">Total (both legs)</div>
      <div class="big">${log.names[0]} ${log.totals[0]} — ${log.totals[1]} ${log.names[1]}</div></div>
    ${extra}</div>`;
}
function wireSeedBar() {
  const on = (id, fn) => document.getElementById(id)?.addEventListener('change', fn);
  on('selA', (e) => { state.a = e.target.value; render(); });
  on('selB', (e) => { state.b = e.target.value; render(); });
  on('seedIn', (e) => { state.seed = Number(e.target.value) || 1; render(); });
}

// Cumulative score/capacity for bots A and B after `step` orders (both legs).
function snapshotAt(log, step) {
  const entries = flatEntries(log);
  const cur = entries[Math.min(step, 60) - 1];
  const leg = cur.leg;
  const seatOf = (name) => cur.seatNames.indexOf(name);
  const prevLegScore = leg === 2
    ? [log.legs[0].score[0], log.legs[0].score[1]] : [0, 0];
  const score = log.names.map((name, i) =>
    (leg === 2 ? prevLegScore[i] : 0) + cur.scoreAfter[seatOf(name)]);
  const capacity = log.names.map((name) => cur.capacityAfter[seatOf(name)]);
  return { cur, entries, score, capacity };
}

function botCard(log, snap, i) {
  const bot = botById(log.bots[i]);
  const seat = snap.cur.seatNames.indexOf(log.names[i]);
  const bid = snap.cur.bids[seat];
  const won = snap.cur.winnerSeat === seat;
  return `<div class="bot ${i === 0 ? 'a' : 'b'} ${won ? 'winner' : ''}">
    <h2>${esc(bot.name)} ${won ? '<span class="wintag">★ WINS ORDER</span>' : ''}</h2>
    <div class="style">${esc(bot.style)} · Seat ${seat + 1}${seat === 0 ? ' (tie priority)' : ''}</div>
    <div class="row"><span>Score</span><span class="score">${snap.score[i]}</span></div>
    <div class="row"><span>Capacity left</span><b>${snap.capacity[i]} / ${CAPACITY_PER_LEG} units</b></div>
    <div class="capbar"><i style="width:${(snap.capacity[i] / CAPACITY_PER_LEG) * 100}%"></i></div>
    <div class="row"><span>Sealed bid, order ${snap.cur.order}</span>
      <span class="bidchip">${bid === null ? 'PASS' : bid + ' pts'}</span></div>
    <div class="row"><span>Profit if won</span><b>${won ? '+' + snap.cur.profit : '—'}</b></div></div>`;
}

function orderStrip(log, step) {
  const entries = flatEntries(log);
  const leg = step > 30 ? 2 : 1;
  return `<div class="strip">${entries.filter((e) => e.leg === leg).map((e) => {
    const played = (leg - 1) * 30 + e.order <= step;
    const cls = !played || e.winnerSeat === null ? '' : (e.seatNames[e.winnerSeat] === log.names[0] ? 'wa' : 'wb');
    const cur = (leg - 1) * 30 + e.order === step ? 'cur' : '';
    return `<div class="${cls} ${cur}" title="Order ${e.order}">${e.order}</div>`;
  }).join('')}</div>`;
}

function controls() {
  return `<div class="controls">
    <button class="btn" id="prev">◀ Step back</button>
    <button class="btn" id="play">${state.playing ? '❚❚ Pause' : '▶ Play'}</button>
    <button class="btn" id="next">Step forward ▶</button>
    <button class="btn" id="restart">↺ Restart</button></div>`;
}
let timer = null;
function wireControls() {
  const go = (d) => { state.step = Math.max(1, Math.min(60, state.step + d)); render(); };
  document.getElementById('prev')?.addEventListener('click', () => go(-1));
  document.getElementById('next')?.addEventListener('click', () => go(1));
  document.getElementById('restart')?.addEventListener('click', () => { state.step = 1; render(); });
  document.getElementById('play')?.addEventListener('click', () => {
    state.playing = !state.playing;
    clearInterval(timer);
    if (state.playing) timer = setInterval(() => {
      if (state.step >= 60) { state.playing = false; clearInterval(timer); }
      else state.step++;
      render();
    }, 650);
    render();
  });
}

function logTable(log, step, rows = 8) {
  const entries = flatEntries(log).slice(0, step).slice(-rows).reverse();
  return `<table><tr><th>Leg</th><th>Order</th><th>Size</th><th>Ceiling</th>
    <th>${esc(log.names[0])} bid</th><th>${esc(log.names[1])} bid</th><th>Winner</th><th>Why</th></tr>
    ${entries.map((e) => {
      const bidOf = (name) => e.bids[e.seatNames.indexOf(name)] ?? 'pass';
      const winner = e.winnerSeat === null ? 'nobody' : `${e.seatNames[e.winnerSeat]} +${e.profit}`;
      return `<tr class="${(e.leg - 1) * 30 + e.order === step ? 'cur' : ''}">
        <td>${e.leg}</td><td>#${e.order}</td><td>${e.size} units</td><td>${e.ceiling}</td>
        <td>${bidOf(log.names[0])}</td><td>${bidOf(log.names[1])}</td><td><b>${esc(winner)}</b></td>
        <td>${esc(e.why)}</td></tr>`;
    }).join('')}</table>`;
}

function renderArena() {
  const log = duel();
  const snap = snapshotAt(log, state.step);
  $app.innerHTML = `${rulesStrip}${seedBar(log)}
    <div class="versus">${botCard(log, snap, 0)}
      <div class="order"><div class="no">Leg ${snap.cur.leg} of 2 · seats ${snap.cur.leg === 1 ? 'as drawn' : 'swapped'} · order ${snap.cur.order} / 30</div>
        <div class="main">📦 ${snap.cur.size} units · ceiling ${snap.cur.ceiling} pts</div>
        <div>cost ${snap.cur.cost} pts (3 × ${snap.cur.size}) · valid bid ${snap.cur.cost + 1}–${snap.cur.ceiling}</div>
        <div class="why">${esc(snap.cur.why)}</div>${controls()}</div>
      ${botCard(log, snap, 1)}</div>
    ${orderStrip(log, state.step)}
    <h3>Order log <span class="sub">— sealed bids revealed after each order · step ${state.step} / 60</span></h3>
    ${logTable(log, state.step)}`;
  wireSeedBar(); wireControls();
}

function renderReplay() {
  const log = duel();
  const snap = snapshotAt(log, state.step);
  $app.innerHTML = `${rulesStrip}
    <div class="panel" style="display:flex;gap:44px;align-items:center">
      <div><div class="lbl" style="color:#9fb3cc;letter-spacing:2px">REPLAY SEED</div><div class="huge">${log.seed}</div></div>
      <div><div class="lbl" style="color:#9fb3cc;letter-spacing:2px">DUEL-LOG HASH</div><div class="huge">#${log.hash}</div></div>
      <div style="font-size:19px;line-height:1.5">${esc(log.names[0])} <b>${log.totals[0]}</b> — <b>${log.totals[1]}</b> ${esc(log.names[1])}<br>
        <span style="color:#9fb3cc">Same seed + same bots = identical log, every run.<br>Winner: <b style="color:#ffd34d">${esc(log.winner)}</b></span></div>
      <div style="margin-left:auto">${controls()}</div></div>
    <div class="cols"><div>
      <h3>Step ${state.step} / 60 — leg ${snap.cur.leg}, order ${snap.cur.order}
        <span class="sub">why this order was won or lost</span></h3>
      <div class="panel" style="font-size:19px;line-height:1.65">
        📦 <b>${snap.cur.size} units</b>, ceiling <b>${snap.cur.ceiling}</b>, cost <b>${snap.cur.cost}</b><br>
        ${snap.cur.seatNames.map((n, seat) =>
          `${esc(n)} (Seat ${seat + 1}) bid <b>${snap.cur.bids[seat] ?? 'PASS'}</b>`).join(' · ')}<br>
        <span style="color:#ffd34d;font-weight:700">${esc(snap.cur.why)}</span><br>
        Capacity after: ${snap.cur.seatNames.map((n, seat) => `${esc(n)} ${snap.cur.capacityAfter[seat]}`).join(' · ')} ·
        Leg score: ${snap.cur.scoreAfter.join(' — ')}</div>
      ${orderStrip(log, state.step)}</div>
    <div><h3>Full replay log</h3>${logTable(log, state.step, 11)}</div></div>`;
  wireControls();
}

function renderLeaderboard() {
  const { rows, seeds, duels } = runLeaderboard();
  const medals = ['🥇', '🥈', '🥉', '4.'];
  $app.innerHTML = `${rulesStrip}
    <h3>🏆 Round-robin leaderboard <span class="sub">— every pair, both seat orders (2 legs per duel), seeds ${seeds.join(', ')} · 3 pts win / 1 draw / 0 loss</span></h3>
    <table><tr><th>#</th><th>Bot</th><th>Style</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>League points</th><th>Avg score / duel</th></tr>
    ${rows.map((r, i) => `<tr><td class="medal">${medals[i]}</td><td><b style="font-size:19px">${esc(r.bot.name)}</b></td>
      <td style="color:#9fb3cc">${esc(r.bot.style)}</td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td>
      <td>${r.losses}</td><td><b style="font-size:20px;color:#ffd34d">${r.points}</b></td><td>${r.avgScore}</td></tr>`).join('')}
    </table>
    <h3 style="margin-top:16px">All 18 duels <span class="sub">— seed + hash, each replayable exactly</span></h3>
    <div class="cols"><table><tr><th>Duel</th><th>Seed</th><th>Score</th><th>Hash</th></tr>
    ${duels.slice(0, 9).map((d) => `<tr><td>${esc(d.names[0])} vs ${esc(d.names[1])}</td><td>${d.seed}</td><td><b>${d.totals[0]} — ${d.totals[1]}</b></td><td>#${d.hash}</td></tr>`).join('')}</table>
    <table><tr><th>Duel</th><th>Seed</th><th>Score</th><th>Hash</th></tr>
    ${duels.slice(9).map((d) => `<tr><td>${esc(d.names[0])} vs ${esc(d.names[1])}</td><td>${d.seed}</td><td><b>${d.totals[0]} — ${d.totals[1]}</b></td><td>#${d.hash}</td></tr>`).join('')}</table></div>
    <div class="cols" style="margin-top:14px"><div class="panel">
      <h3>How to read it</h3><p style="line-height:1.6;color:#c9dcf2">Capacity is the real currency: 24 units against
      ~90 units of demand. Winning cheap early orders starves a bot late — the adaptive bot prices that scarcity,
      the volume bot does not. Every duel above replays exactly from its seed.</p></div>
    <div class="panel"><h3>Deterministic</h3><p style="line-height:1.6;color:#c9dcf2">No clock, no network, no
      Math.random: orders and Zufall-fix bids derive only from the seed, so this table is identical on every load.</p></div></div>`;
}

function developerPanel(log) {
  return `<div class="panel"><h3>{ } Developer — bot interface &amp; duel-log JSON</h3>
    <div class="cols"><pre>// A bot is one function: visible state in, bid or pass out.
const myBot = {
  id: 'my-bot', name: 'MyBot',
  bid(state) {           // state: seed, leg, seat, orderIndex,
    // ordersLeft, size, ceiling, cost, capacityLeft,
    // myScore, rivalScore  (rival bid stays sealed)
    return state.cost + 2 * state.size;  // integer, or null = pass
  },
};
// Register it in builtinBots (engine.js) and it joins
// the arena, leaderboard and version comparison.</pre>
    <div><div style="display:flex;gap:9px;margin-bottom:9px">
      <button class="btn" id="exportBtn">⬇ Export duel log (JSON)</button>
      <button class="btn" id="importBtn">⬆ Import &amp; verify</button></div>
      <textarea id="logJson" placeholder="Exported duel-log JSON appears here — paste one back and Import re-runs the seed to verify its hash."></textarea>
      <div id="importMsg" style="margin-top:8px;color:#ffd34d;font-weight:600"></div></div></div></div>`;
}
function wireDeveloper(log) {
  document.getElementById('exportBtn')?.addEventListener('click', () => {
    document.getElementById('logJson').value = exportDuelLog(log);
  });
  document.getElementById('importBtn')?.addEventListener('click', () => {
    const msg = document.getElementById('importMsg');
    try {
      const r = importDuelLog(document.getElementById('logJson').value);
      msg.textContent = r.verified
        ? `✓ Verified: re-running seed ${r.log.seed} reproduces hash #${r.rerunHash}`
        : `✗ Hash mismatch: log says #${r.log.hash}, re-run gives #${r.rerunHash}`;
    } catch (e) { msg.textContent = '✗ ' + e.message; }
  });
}

function renderVersion() {
  const opponents = [botById('sprint'), botById('marge'), botById('zufall')];
  const vc = compareVersions(botById('taktik'), taktikV2, opponents);
  const diff = vc.totalY - vc.totalX;
  const log = duel();
  $app.innerHTML = `${rulesStrip}
    <h3>⇄ Version comparison <span class="sub">— Taktik v1 (X) vs Taktik v2 (Y), same 3 opponents, same seeds ${vc.seeds.join(', ')}</span></h3>
    <div class="seedbar">
      <div><div class="lbl">X · Taktik v1 total</div><div class="big">${vc.totalX} pts · ${vc.winsX}/9 wins</div></div>
      <div><div class="lbl">Y · Taktik v2 total</div><div class="big">${vc.totalY} pts · ${vc.winsY}/9 wins</div></div>
      <div style="margin-left:auto;text-align:right"><div class="lbl">Difference Y − X</div>
        <div class="big ${diff >= 0 ? 'pos' : 'neg'}">${diff >= 0 ? '+' : ''}${diff} pts</div></div></div>
    <div class="cols"><div><h3>Match by match</h3>
      <table><tr><th>Opponent</th><th>Seed</th><th>X v1</th><th>Y v2</th><th>Δ own score</th></tr>
      ${vc.matches.map((m) => `<tr><td><b>${esc(m.opponent)}</b></td><td>${m.seed}</td>
        <td>${m.x[0]} — ${m.x[1]}</td><td>${m.y[0]} — ${m.y[1]}</td>
        <td class="${m.y[0] - m.x[0] >= 0 ? 'pos' : 'neg'}">${m.y[0] - m.x[0] >= 0 ? '+' : ''}${m.y[0] - m.x[0]}</td></tr>`).join('')}
      </table></div>
    <div><h3>Orders where the result changed <span class="sub">(${vc.changedOrders.length} of 540)</span></h3>
      <table><tr><th>Vs</th><th>Seed/Leg/#</th><th>Order</th><th>X v1</th><th>Y v2</th></tr>
      ${vc.changedOrders.slice(0, 6).map((c) => `<tr><td>${esc(c.opponent)}</td>
        <td>${c.seed}/L${c.leg}/#${c.order}</td><td>${c.size}u · ceil ${c.ceiling}</td>
        <td>${c.x}</td><td>${c.y}</td></tr>`).join('')}
      </table></div></div>
    <div style="margin-top:14px">${developerPanel(log)}</div>`;
  wireDeveloper(log);
}

function renderDeveloper() {
  const log = duel();
  $app.innerHTML = `${rulesStrip}${seedBar(log)}${developerPanel(log)}
    <div class="panel"><h3>Add your bot in 3 steps</h3>
    <p style="line-height:1.7;color:#c9dcf2">1. Write <code>bid(state)</code> returning an integer bid or
    <code>null</code> to pass. &nbsp;2. Add it to <code>builtinBots</code> in <code>game/engine.js</code>.
    &nbsp;3. It appears in the arena pickers, the round-robin leaderboard and version comparison — same seed,
    same duel, hash-verified.</p></div>`;
  wireSeedBar(); wireDeveloper(log);
}

function render() {
  renderTabs();
  ({ arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard,
     version: renderVersion, developer: renderDeveloper })[state.screen]();
}
render();
