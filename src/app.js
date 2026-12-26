import { FILTER_RULES, GAMES, MAX_TICKETS, choose, generate, longestRun, matchChance, matchedRules, ticketOdds } from './engine.js';
import * as stats from './stats.js';
import { history } from './history.js';

const $ = (id) => document.getElementById(id);

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('--')) node.style.setProperty(key, value);
    else if (key === 'class') node.className = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c !== null));
  return node;
}

const whole = (n) => Math.round(n).toLocaleString('en-US');
const percent = (share) => (share > 0 && share < 0.01 ? 'under 1%' : `${Math.round(share * 100)}%`);
const oneIn = (chance) => `1 in ${whole(1 / chance)}`;
const day = (iso) => new Date(`${iso}T00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const times = (n) => (n === 1 ? '1 time' : `${whole(n)} times`);
const inside = (value, [low, high]) => value >= low && value <= high;

const state = { game: GAMES[0], mode: 'smart', count: 1, filter: false, view: 'frequency', tickets: null, shown: 0 };
/** Pure Random is always one ticket. */
const ticketCount = () => (state.mode === 'smart' ? state.count : 1);
/** The ticket the statistics describe. */
const shownNumbers = () => state.tickets?.[state.shown];
function clearPick() {
  state.tickets = null;
  state.shown = 0;
  $('announce').textContent = '';
}
let past = history(state.game.id);

function table(head, rows) {
  const cell = (tag, value, i, extra = {}) => h(tag, { ...(i ? { class: 'num' } : {}), ...extra }, value);
  return [
    h('thead', {}, h('tr', {}, ...head.map((t, i) => cell('th', t, i, { scope: 'col' })))),
    h('tbody', {}, ...rows.map((row) => h('tr', {}, ...row.map((v, i) => (i ? cell('td', v, i) : cell('th', v, i, { scope: 'row' })))))),
  ];
}

const mine = (n) => Boolean(shownNumbers()?.includes(n));
const dot = (n) => h('span', { class: mine(n) ? 'dot mine' : 'dot' }, String(n));

// ---- Charts -------------------------------------------------------------

function legend(ref, observed) {
  return h('p', { class: 'legend' },
    h('span', {}, h('i', { class: 'key-bar' }), observed),
    h('span', {}, h('i', { class: 'key-ref' }), ref),
    state.tickets && state.view in { frequency: 1, gaps: 1, pairs: 1 }
      ? h('span', {}, h('i', { class: 'key-mine' }), ticketCount() > 1 ? `Ticket ${state.shown + 1}` : 'Your numbers') : null);
}

/** items: { label, value, ref, cap, tip: [strong, rest], node } */
function chart(kind, label, items, vars = {}) {
  const top = Math.max(...items.flatMap((d) => [d.value, d.ref])) || 1;
  const cells = items.map((d) => {
    const at = { '--v': d.value / top, '--r': d.ref / top };
    const plot = h('div', { class: 'plot' }, h('div', { class: 'bar' }), h('div', { class: 'ref' }));
    const cap = d.cap ? h('span', { class: 'cap' }, d.cap) : null;
    if (kind === 'pairs') return h('div', { class: 'cell', ...at }, d.node, plot, cap);
    if (cap) plot.append(cap);
    return h('div', { class: 'cell', ...at }, plot, h('span', { class: d.mine ? 'axis mine' : 'axis' }, d.label));
  });
  const box = h('div', { class: `chart ${kind}`, role: 'img', tabindex: '0', 'aria-label': label, ...vars }, ...cells);
  let active = -1;
  const show = (i) => {
    cells[active]?.classList.remove('active');
    active = i;
    const tip = $('tip');
    tip.hidden = i < 0;
    if (i < 0) return;
    cells[i].classList.add('active');
    tip.replaceChildren(h('strong', {}, items[i].tip[0]), items[i].tip[1]);
    const r = cells[i].getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2))}px`;
    tip.style.top = `${r.top - t.height - 4 > 8 ? r.top - t.height - 4 : r.bottom + 4}px`;
  };
  const over = (e) => show(cells.findIndex((c) => c.contains(e.target)));
  box.addEventListener('pointermove', over);
  box.addEventListener('pointerdown', over);
  box.addEventListener('pointerleave', () => show(-1));
  box.addEventListener('blur', () => show(-1));
  box.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (e.key === 'Escape') show(-1);
    if (!step) return;
    e.preventDefault();
    show(active < 0 ? 0 : (active + step + items.length) % items.length);
  });
  return box;
}

const byNumber = (label, items) =>
  chart('numbers', label, items, { '--wide': Math.ceil(items.length / 2), '--narrow': Math.ceil(items.length / 4) });

function splitView(takeaway, rows, labelOf, name) {
  const n = past.draws.length;
  return {
    takeaway,
    legend: ['Expected by chance', 'Share of past draws'],
    chart: chart('splits', `${takeaway} Full figures are in the table below.`, rows.map((r) => ({
      label: labelOf(r),
      value: r.count / n,
      ref: r.expected,
      cap: percent(r.count / n),
      tip: [`${percent(r.count / n)} of past draws`, `${name}: ${labelOf(r)}. Chance predicts ${percent(r.expected)}.`],
    })), { '--cols': rows.length }),
    table: [[name, 'Past draws', 'Share', 'Expected'], rows.map((r) => [labelOf(r), whole(r.count), percent(r.count / n), percent(r.expected)])],
  };
}

const commonest = (rows) => rows.reduce((a, b) => (b.count > a.count ? b : a));

const VIEWS = {
  frequency: ['Frequency', () => {
    const { rows, expected } = stats.frequency(past.draws, state.game.max);
    const most = commonest(rows);
    const least = rows.reduce((a, b) => (b.count < a.count ? b : a));
    const normal = inside(most.count, past.chance.most) && inside(least.count, past.chance.least);
    const even = stats.fairness(past.draws, state.game.max).p >= 0.05;
    const verdict = !normal ? 'One of these is just outside that range, which chance also does now and then.'
      : even ? 'This is what chance looks like.'
      : 'Both fit, but taken together this game’s numbers are less even than usual. See the evenness check below.';
    return {
      takeaway: `${most.n} came up most (${times(most.count)}) and ${least.n} least (${times(least.count)}). In simulated fair draws the top number lands between ${past.chance.most.join(' and ')}, and the bottom one between ${past.chance.least.join(' and ')}. ${verdict}`,
      legend: [`Expected: ${whole(expected)}`, 'Times drawn'],
      chart: byNumber('Times each number was drawn. Full figures are in the table below.', rows.map((r) => ({
        label: String(r.n), value: r.count, ref: expected, mine: mine(r.n),
        cap: r === most || r === least ? String(r.count) : '',
        tip: [times(r.count), `Number ${r.n}. Expected about ${whole(expected)}.`],
      }))),
      table: [['Number', 'Times drawn', 'Difference from expected'], rows.map((r) => [String(r.n), whole(r.count), (r.count - expected).toFixed(1)])],
    };
  }],
  gaps: ['Gaps', () => {
    const { rows, expected } = stats.gaps(past.draws, state.game.max);
    const longest = rows.reduce((a, b) => (b.current > a.current ? b : a));
    return {
      takeaway: `${longest.n} has waited longest: ${whole(longest.current)} draws. In simulated fair draws the longest wait is usually ${past.chance.wait.join(' to ')}. A long wait does not make a number due.`,
      legend: [`Average time between hits: ${expected.toFixed(1)} draws`, 'Draws since last seen'],
      chart: byNumber('Draws since each number last appeared. Full figures are in the table below.', rows.map((r) => ({
        label: String(r.n), value: r.current, ref: expected, mine: mine(r.n),
        cap: r === longest ? String(r.current) : '',
        tip: [r.current ? `${whole(r.current)} draws ago` : 'In the latest draw', `Number ${r.n}. Longest wait so far: ${r.longest ?? 'none'}.`],
      }))),
      table: [['Number', 'Draws since last seen', 'Average gap', 'Longest gap'], rows.map((r) => [String(r.n), whole(r.current), r.average?.toFixed(1) ?? 'None', String(r.longest ?? 'None')])],
    };
  }],
  pairs: ['Pairs', () => {
    const { rows, possible, expected } = stats.pairs(past.draws, state.game.max);
    const top = rows[0];
    return {
      takeaway: `${top.a} and ${top.b} came up together most: ${times(top.count)}. With ${whole(possible)} possible pairs, one always looks special. In simulated fair draws the top pair lands between ${past.chance.pair.join(' and ')}.`,
      legend: [`Average pair: ${expected.toFixed(1)}`, 'Times drawn together'],
      chart: chart('pairs', 'The ten most frequent pairs. Full figures are in the table below.', rows.slice(0, 10).map((r) => ({
        value: r.count, ref: expected, cap: String(r.count), node: h('span', {}, dot(r.a), ' ', dot(r.b)),
        tip: [times(r.count), `${r.a} and ${r.b} together. Average pair: ${expected.toFixed(1)}.`],
      }))),
      table: [['Pair', 'Times drawn together'], rows.slice(0, 50).map((r) => [`${r.a} and ${r.b}`, whole(r.count)])],
      tableName: 'Show the top 50 as a table',
    };
  }],
  odd: ['Odd and even', () => {
    const rows = stats.oddEven(past.draws, state.game.max);
    const top = commonest(rows);
    const why = rows.every((r) => r.expected <= top.expected) ? ', because more combinations have it' : '';
    return splitView(`${top.k} odd and ${6 - top.k} even is the most common split${why}. Each single combination is still equally likely.`, rows, (r) => `${r.k}`, 'Odd numbers in the draw');
  }],
  low: ['Low and high', () => {
    const { max } = state.game;
    const rows = stats.lowHigh(past.draws, max);
    const top = commonest(rows);
    const half = Math.floor(max / 2);
    return splitView(`Low means 1 to ${half}, high means ${half + 1} to ${max}. ${top.k} low and ${6 - top.k} high is the most common split.`, rows, (r) => `${r.k}`, 'Low numbers in the draw');
  }],
  sum: ['Sum', () => {
    const { bands, average, expected } = stats.sums(past.draws, state.game.max);
    return splitView(`The six numbers add up to ${average.toFixed(0)} on average. Chance predicts ${expected.toFixed(0)}.`, bands, bandLabel, 'Sum of the six numbers');
  }],
  consecutive: ['Consecutive', () => {
    const rows = stats.consecutive(past.draws, state.game.max);
    const some = 1 - rows[0].count / past.draws.length;
    return splitView(`${percent(some)} of past draws had at least two numbers in a row. Chance predicts ${percent(1 - rows[0].expected)}.`, rows, (r) => r.label, 'Longest run');
  }],
};

const bandLabel = (b) => `${b.from}–${b.to}`;

// ---- Rendering ----------------------------------------------------------

function renderDraw() {
  const { game, mode, tickets } = state;
  const count = ticketCount();
  const smart = mode === 'smart';
  $('mode-note').textContent = smart
    ? count > 1
      ? `${count} secure random tickets that share no numbers, shown next to how past draws turned out.`
      : 'A secure random pick, shown next to how past draws turned out.'
    : 'A secure random pick. No history, no filters.';
  $('tickets').className = count > 1 ? 'several' : '';
  $('tickets').replaceChildren(...Array.from({ length: count }, (_, t) => {
    const name = `Ticket ${t + 1}`;
    const balls = Array.from({ length: 6 }, (_, i) => h('li', { '--i': i + t }, ...(tickets ? [String(tickets[t][i])] : [])));
    return h('div', {}, count > 1 ? h('p', {}, name) : null, h('ol', { class: 'balls', 'aria-label': count > 1 ? name : 'Your numbers' }, ...balls));
  }));
  $('pick').textContent = tickets ? 'Pick again' : count > 1 ? `Pick ${count} tickets` : 'Pick six numbers';
  $('copy').hidden = !tickets;
  $('copy').textContent = 'Copy';
  $('jackpot').textContent = count > 1
    ? `Jackpot chance: ${jackpot(game.max, count)} with ${count} different tickets, whichever numbers you play.`
    : `Jackpot chance: ${jackpot(game.max, 1)}, whichever six numbers you play.`;
  $('filter-fair').textContent = count > 1
    ? 'If any ticket matches, all of them are dealt again, so every set of tickets that is left stays equally likely.'
    : 'Every combination that is left stays equally likely to be picked.';
  for (const node of document.querySelectorAll('[data-smart]')) node.hidden = !smart;
  $('yours').hidden = !smart || !tickets;
  renderSetOdds(count);
}

const jackpot = (max, count) => `${count} in ${whole(choose(max, 6))}`;

function renderSetOdds(count) {
  $('set').hidden = count < 2;
  if (count < 2) return;
  const { max } = state.game;
  const odds = ticketOdds(max, count);
  const exact = (share) => `${(share * 100).toFixed(2)}%`;
  $('set-title').textContent = `${count} tickets in one draw`;
  $('set-note').textContent = `${percent(1 - odds.spread)} of the time, none of them wins a prize. A prize takes 3 or more matches.`;
  $('set-odds').replaceChildren(...table(['', 'No shared numbers', 'Separate random picks'], [
    ['At least one prize', exact(odds.spread), exact(odds.unrelated)],
    ['Jackpot', jackpot(max, count), jackpot(max, count)],
    ['Average winning tickets', odds.winners.toFixed(3), odds.winners.toFixed(3)],
  ]));
}

function renderYours() {
  const { game: { max } } = state;
  const numbers = shownNumbers();
  if (!numbers) return;
  $('which').hidden = ticketCount() < 2;
  $('shown').replaceChildren(...state.tickets.map((_, t) => radio('shown', t, `Ticket ${t + 1}`, t === state.shown)));
  const { draws } = past;
  const counts = stats.frequency(draws, max).rows;
  const waits = stats.gaps(draws, max).rows;
  $('yours-numbers').replaceChildren(...table(['Number', 'Times drawn', 'Draws since last seen'],
    numbers.map((n) => [dot(n), whole(counts[n - 1].count), whole(waits[n - 1].current)])));

  const share = (count) => percent(count / draws.length);
  const odd = stats.oddCount(numbers);
  const low = stats.lowCount(numbers, max);
  const total = stats.total(numbers);
  const { bands } = stats.sums(draws, max);
  const band = bands.find((b) => total >= b.from && total <= b.to);
  const run = longestRun(numbers);
  $('yours-shape').replaceChildren(...table(['This pick', 'Past draws like it'], [
    [`${odd} odd, ${6 - odd} even`, share(stats.oddEven(draws, max)[odd].count)],
    [`${low} low, ${6 - low} high`, share(stats.lowHigh(draws, max)[low].count)],
    [`Adds up to ${total}`, `${share(band.count)} (${bandLabel(band)})`],
    [run === 1 ? 'No numbers in a row' : `${run} numbers in a row`, share(stats.consecutive(draws, max)[Math.min(run, 4) - 1].count)],
  ]));
}

function renderView() {
  const view = VIEWS[state.view][1]();
  $('tip').hidden = true;
  $('view').replaceChildren(
    h('p', { class: 'takeaway' }, view.takeaway),
    legend(...view.legend),
    view.chart,
    h('details', {}, h('summary', {}, view.tableName ?? 'Show as a table'),
      h('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Figures' }, h('table', {}, ...table(...view.table)))),
  );
}

function renderGame() {
  const { game: { id, max, name } } = state;
  const { draws, from, to, holes } = past;
  $('coverage').textContent = `${name} ${id}: ${whole(draws.length)} draws, ${day(from)} to ${day(to)}. Later draws are not included.`;
  $('missing').textContent = holes.length
    ? `Missing from the ${id} record: draws between ${holes.map(([a, b]) => `${day(a)} and ${day(b)}`).join(', and between ')}. Gaps around those dates are counted a little short.`
    : '';
  $('missing').hidden = !holes.length;

  const { skipped, all } = stats.skippedByFilter(max, draws, (d) => matchedRules(d));
  $('filter-count').textContent = `Skips ${whole(skipped)} of ${whole(all)} combinations (${((100 * skipped) / all).toFixed(1)}%):`;

  const test = stats.backtest(draws, max);
  const usual = test.usual.map((v) => v.toFixed(2));
  $('replay').textContent = `We replayed ${whole(test.tested)} past draws. Before each one we backed six numbers using only the draws before it, then counted the matches.`;
  $('backtest').replaceChildren(...table(['Numbers backed', 'Average matches per draw'], [
    ['Six most drawn (hot)', test.hot.toFixed(2)],
    ['Six longest unseen (overdue)', test.overdue.toFixed(2)],
    ['Any six numbers, by chance', test.expected.toFixed(2)],
  ]));
  const outside = [['hot', test.hot], ['overdue', test.overdue]]
    .filter(([, score]) => !inside(score, test.usual))
    .map(([name, score]) => `the ${name} numbers did ${score > test.usual[1] ? 'better' : 'worse'} than that`);
  $('backtest-result').textContent = `Luck alone usually gives ${usual.join(' to ')}. ${outside.length ? `Here ${outside.join(' and ')}, which luck also does about 1 time in 20.` : 'Neither method did better or worse than that.'}`;

  const { p } = stats.fairness(draws, max);
  $('fairness').textContent = p >= 0.05
    ? `Yes, as far as this data can tell. A fair game would look at least this uneven about ${percent(p)} of the time (chi-square test, p = ${p.toFixed(2)}).`
    : `Less evenly than usual. A fair game would look this uneven only about 1 time in ${whole(1 / p / 10) * 10} (chi-square test, p = ${p.toFixed(3)}). Chance can cause this, and it is not proof of a problem.${test.hot <= test.usual[1] ? ' Backing the hot numbers above still gave no clear edge.' : ''}`;

  $('odds').replaceChildren(...table(['Numbers matched', 'Chance'],
    [6, 5, 4, 3].map((hits) => [hits === 6 ? '6 (jackpot)' : String(hits), oneIn(matchChance(max, hits))])));
}

function render() {
  renderDraw();
  renderYours();
  renderView();
}

// ---- Events -------------------------------------------------------------

const radio = (name, value, text, checked, extra = {}) => {
  const input = h('input', { type: 'radio', name, value, ...extra });
  input.checked = checked;
  return h('label', {}, input, h('span', {}, text));
};
$('games').append(...GAMES.map((g) => radio('game', g.id, g.id, g === state.game, { 'aria-label': `${g.name} ${g.id}` })));
$('counts').append(...Array.from({ length: MAX_TICKETS }, (_, i) => radio('count', i + 1, String(i + 1), i + 1 === state.count)));
$('views').append(...Object.entries(VIEWS).map(([id, [name]]) => radio('view', id, name, id === state.view)));
$('filter-rules').append(...FILTER_RULES.map((r) => h('li', {}, r.label)));

$('controls').addEventListener('submit', (e) => e.preventDefault());
$('controls').addEventListener('change', (e) => {
  if (e.target.name === 'game') {
    state.game = GAMES.find((g) => g.id === e.target.value);
    past = history(state.game.id);
    renderGame();
  } else if (e.target.name === 'count') state.count = Number(e.target.value);
  else state.mode = e.target.value;
  clearPick(); // A pick belongs to the settings that made it.
  render();
});
$('filter').addEventListener('change', (e) => {
  state.filter = e.target.checked;
  clearPick();
  render();
});
$('views').addEventListener('change', (e) => {
  state.view = e.target.value;
  renderView();
});
$('which').addEventListener('change', (e) => {
  state.shown = Number(e.target.value);
  renderYours();
  renderView();
  $('shown').querySelector(':checked').focus(); // The choices were just redrawn.
});
$('pick').addEventListener('click', () => {
  try {
    const { tickets } = generate({
      max: state.game.max,
      mode: state.mode,
      count: ticketCount(),
      filter: state.filter,
      past: new Set(past.draws.map((d) => d.join('-'))),
    });
    state.tickets = tickets;
    state.shown = 0;
    render();
    $('announce').textContent = tickets.length > 1
      ? tickets.map((t, i) => `Ticket ${i + 1}: ${t.join(', ')}`).join('. ')
      : `Your numbers: ${tickets[0].join(', ')}`;
  } catch (error) {
    $('jackpot').textContent = `${error.message} Update your browser and try again.`;
  }
});
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(state.tickets.map((t) => t.join(' ')).join('\n'));
    $('copy').textContent = 'Copied';
  } catch {
    $('copy').textContent = 'Copy blocked';
  }
});
addEventListener('scroll', () => ($('tip').hidden = true), { passive: true });

// Browsers can restore old form choices on reload; start from a known state.
$('filter').checked = false;
document.querySelector('[name="mode"][value="smart"]').checked = true;
renderGame();
render();
