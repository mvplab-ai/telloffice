// The window in the hero: a small TellOffice that replays three runs.
// No model runs here. The step names are the labels of the real agent tools.
(() => {
  const root = document.getElementById('replay');
  if (!root) return;
  const $ = id => document.getElementById(id);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(r => setTimeout(r, still ? 0 : ms));
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const words = s => s.trim().split(/\s+/).length;
  const money = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' });
  const CHECK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.5 5 9l4.5-5.5"/></svg>';

  const page = $('tw-page'), docPane = $('tw-doc'), sheetPane = $('tw-sheet'), runs = $('tw-runs'), quiet = $('tw-quiet');
  const input = $('tw-input'), form = $('tw-form'), chips = [...$('tw-chips').querySelectorAll('button')], send = form.querySelector('.tw-send'), scope = $('tw-scope');
  const grid = $('tw-grid'), chart = $('tw-chart'), fx = $('tw-fx'), ref = $('tw-ref'), sheetEmpty = $('tw-sheet-empty');
  const applied = new Set(), again = $('tw-again'), firstPage = page.innerHTML;
  let busy = false;

  // Start again: the file and the Activity list go back to how the page loaded.
  again.addEventListener('click', () => {
    if (busy) return;
    page.innerHTML = firstPage; wipeSheet(); runs.replaceChildren(); quiet.hidden = false; applied.clear(); again.hidden = true; tab('doc'); docPane.scrollTo({ top: 0 }); sync();
  });

  /* ---------- tabs ---------- */
  function tab(name) {
    root.dataset.tab = name;
    docPane.hidden = name !== 'doc'; sheetPane.hidden = name !== 'sheet';
    for (const b of root.querySelectorAll('.tw-tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
    scope.textContent = name === 'doc' ? 'Whole doc' : 'Whole sheet'; scope.classList.remove('part');
    input.placeholder = name === 'doc' ? 'Tell the agent what to write or change' : 'Tell the agent what to build or change in this sheet';
  }
  for (const b of root.querySelectorAll('.tw-tabs button')) b.addEventListener('click', () => { if (!busy) tab(b.dataset.tab); });

  /* ---------- typing ---------- */
  async function type(node, text, ms = 14) {
    if (still) { node.append(text); return; }
    const t = document.createTextNode(''); node.append(t); node.classList.add('tw-caret');
    for (const ch of text) { t.data += ch; await wait(ch === ' ' ? ms * 1.6 : ms); }
    node.classList.remove('tw-caret');
  }
  const bottom = () => docPane.scrollTo({ top: docPane.scrollHeight });

  /* ---------- the Activity list ---------- */
  function startRun(asked) {
    quiet.hidden = true;
    const li = el('li', 'tw-run busy'), st = el('span', 'st'), b = el('b', null, 'Reading the instruction');
    st.innerHTML = CHECK;
    const ask = el('span', 'ask', `You asked: “${asked}”`);
    li.append(st, b, ask); runs.prepend(li);
    return { li, step: async (label, ms = 650) => { b.textContent = label; await wait(ms); } };
  }
  function endRun(run, summary, { keep, undo, key }) {
    const row = el('div', 'row'), when = el('span', 'when', 'just now');
    const keepB = el('button', 'tw-b keep', 'Keep'), undoB = el('button', 'tw-b', 'Undo');
    keepB.type = undoB.type = 'button';
    run.li.classList.remove('busy'); run.li.querySelector('b').textContent = summary;
    const undone = () => { undo(); applied.delete(key); run.li.classList.add('undone'); row.replaceChildren(el('span', 'when', 'Undone. The file is as it was.')); again.hidden = false; sync(); };
    keepB.addEventListener('click', () => { keep(); row.replaceChildren(when, el('span', 'kept', 'Kept')); again.hidden = false; });
    undoB.addEventListener('click', undone);
    row.append(when, keepB, undoB); run.li.append(row);
  }
  function note(text) {
    quiet.hidden = true;
    const li = el('li', 'tw-run'), st = el('span', 'st'), b = el('b', null, text);
    st.innerHTML = CHECK; li.append(st, b);
    const more = el('span', 'ask'), a = el('a', null, 'Install TellOffice');
    a.href = '/docs/get-started/install/'; more.append(a, ' to give the agent your own instruction.');
    li.append(more); runs.prepend(li);
  }
  function sync() {
    for (const c of chips) c.disabled = busy || applied.has(c.dataset.run);
    send.disabled = busy;
  }

  /* ---------- run 1: add a section to the doc ---------- */
  const RISKS = [
    ['The roaster cannot fill the first orders:', ' agree a second supplier before 1 April.'],
    ['Delivery costs more than we planned:', ' limit free delivery to the first box.'],
    ['People cancel after one box:', ' send a short survey with the second box.'],
  ];
  async function risks(run) {
    tab('doc');
    await run.step('Reading the document', 800);
    await run.step('Writing', 150);
    const h = el('h3', 'new'), ul = el('ul', 'new');
    page.append(h); bottom(); await type(h, 'Risks', 40);
    page.append(ul);
    for (const [lead, rest] of RISKS) {
      const li = el('li'), b = el('b'); ul.append(li); li.append(b); bottom();
      await type(b, lead, 11); await type(li, rest, 11); bottom();
    }
    return { summary: 'Added a Risks section with three risks and how to reduce each.', keep: () => { h.classList.remove('new'); ul.classList.remove('new'); }, undo: () => { h.remove(); ul.remove(); } };
  }

  /* ---------- run 2: rewrite one selected paragraph ---------- */
  const SHORT = 'We launch the monthly coffee subscription on 14 April, after two months of tests with customers.';
  async function shorter(run) {
    tab('doc');
    const p = $('tw-intro'), before = p.textContent;
    docPane.scrollTo({ top: 0 });
    p.classList.add('picked'); scope.textContent = '1 paragraph selected'; scope.classList.add('part');
    await run.step('Reading the document', 900);
    await run.step('Rewriting', 200);
    p.classList.add('gone'); await wait(260);
    p.textContent = ''; p.classList.remove('gone', 'picked'); p.classList.add('new');
    await type(p, SHORT, 13);
    scope.textContent = 'Whole doc'; scope.classList.remove('part');
    return { summary: `Shortened the first paragraph from ${words(before)} words to ${words(SHORT)}.`, keep: () => p.classList.remove('new'), undo: () => { p.textContent = before; p.classList.remove('new'); } };
  }

  /* ---------- run 3: build a sheet with formulas and a chart ---------- */
  const COLS = ['A', 'B', 'C', 'D', 'E'], ROWS = 9;
  const ITEMS = [['Packaging design', 1800, 1], ['Product photos', 950, 1], ['Sample boxes', 12.5, 120], ['Paid social, per day', 40, 30], ['Welcome email setup', 300, 1]];
  const cells = new Map(); // "B2" -> { td, raw }
  function buildGrid() {
    if (grid.rows.length) return;
    const head = grid.insertRow(); head.insertCell().className = 'h n';
    for (const c of COLS) { const td = head.insertCell(); td.className = 'h'; td.textContent = c; }
    for (let r = 1; r <= ROWS; r++) {
      const tr = grid.insertRow(), n = tr.insertCell(); n.className = 'n'; n.textContent = r;
      for (const c of COLS) { const td = tr.insertCell(), id = c + r; cells.set(id, { td, raw: '' }); td.addEventListener('click', () => pick(id)); }
    }
  }
  function wipeSheet() {
    for (const c of cells.values()) { c.td.textContent = ''; c.td.className = ''; c.raw = ''; }
    chart.hidden = true; sheetEmpty.hidden = false; ref.textContent = 'A1'; fx.textContent = '';
  }
  function pick(id) {
    for (const c of cells.values()) c.td.classList.remove('on');
    const c = cells.get(id); c.td.classList.add('on'); ref.textContent = id; fx.textContent = c.raw;
  }
  function put(id, raw, shown, cls = '') {
    const c = cells.get(id); c.raw = String(raw); c.td.textContent = shown ?? raw; c.td.className = `new ${cls}`; pick(id);
  }
  async function budget(run) {
    tab('sheet'); buildGrid(); sheetEmpty.hidden = true;
    await run.step('Reading the sheet', 700);
    await run.step('Filling cells', 100);
    for (const [i, t] of ['Item', 'Cost', 'Units', 'Total'].entries()) { put(COLS[i] + 1, t, t, 'head'); await wait(70); }
    for (const [i, [name, cost, units]] of ITEMS.entries()) {
      const r = i + 2;
      put('A' + r, name); await wait(90); put('B' + r, cost, String(cost), 'r'); await wait(60); put('C' + r, units, String(units), 'r'); await wait(60);
    }
    const last = ITEMS.length + 1, sumRow = last + 1;
    await run.step('Filling a formula down', 100);
    let total = 0;
    for (const [i, [, cost, units]] of ITEMS.entries()) { const r = i + 2; total += cost * units; put('D' + r, `=B${r}*C${r}`, String(cost * units), 'r'); await wait(170); }
    put('A' + sumRow, 'Total', 'Total', 'total'); for (const c of ['B', 'C']) cells.get(c + sumRow).td.className = 'new total';
    put('D' + sumRow, `=SUM(D2:D${last})`, String(total), 'r total'); await wait(350);
    await run.step('Formatting cells', 100);
    for (const [i, [, cost, units]] of ITEMS.entries()) { const r = i + 2; cells.get('B' + r).td.textContent = money.format(cost); cells.get('D' + r).td.textContent = money.format(cost * units); await wait(60); }
    cells.get('D' + sumRow).td.textContent = money.format(total);
    await run.step('Drawing a chart', 250);
    const title = el('h4', null, 'Cost by item'), bars = el('div', 'tw-bars'), names = el('div', 'tw-bar-names');
    const top = Math.max(...ITEMS.map(([, c, u]) => c * u));
    const sticks = ITEMS.map(([name, c, u]) => { const i = el('i'); i.title = `${name}: ${money.format(c * u)}`; bars.append(i); names.append(el('span', null, name.split(/[ ,]/)[0])); return [i, (c * u) / top]; });
    chart.replaceChildren(title, bars, names); chart.hidden = false; chart.className = 'tw-chart new';
    await wait(60); for (const [i, share] of sticks) i.style.height = Math.round(share * 100) + '%';
    await wait(500);
    const clear = () => { for (const c of cells.values()) c.td.classList.remove('new'); chart.classList.remove('new'); };
    return { summary: `Built a launch budget with ${ITEMS.length} costs, a total for each line, a sum of ${money.format(total)} and a chart.`, keep: clear, undo: wipeSheet };
  }

  /* ---------- starting a run ---------- */
  const SCRIPTS = {
    risks: { ask: 'Add a short Risks section with three risks and how we reduce each', go: risks },
    budget: { ask: 'Make a budget for this launch with a total, and draw a chart', go: budget },
    shorter: { ask: 'Make this paragraph much shorter', go: shorter },
  };
  async function play(key) {
    if (busy || applied.has(key)) return;
    busy = true; sync();
    const s = SCRIPTS[key];
    input.value = '';
    if (still) input.value = s.ask; else for (const ch of s.ask) { input.value += ch; await wait(13); }
    await wait(260); input.value = '';
    const run = startRun(s.ask);
    const done = await s.go(run);
    applied.add(key); endRun(run, done.summary, { ...done, key });
    busy = false; sync();
  }
  for (const c of chips) c.addEventListener('click', () => play(c.dataset.run));
  form.addEventListener('submit', e => {
    e.preventDefault();
    const q = input.value.trim().toLowerCase(); if (!q || busy) return;
    const key = /risk/.test(q) ? 'risks' : /budget|sheet|cost|chart/.test(q) ? 'budget' : /short|tight|brief|concise/.test(q) ? 'shorter' : null;
    input.value = '';
    if (key && !applied.has(key)) play(key); else note(key ? 'That run is already in the file. Undo it to play it again.' : 'This replay knows three instructions: the Risks section, the budget, and the shorter paragraph.');
  });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });

  // One run plays by itself, the first time the window is in view. People who asked for less motion start it themselves.
  sync();
  if (!still && 'IntersectionObserver' in window) {
    const seen = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { seen.disconnect(); setTimeout(() => play('risks'), 900); } }, { threshold: 0.3 });
    seen.observe(root);
  }
})();
