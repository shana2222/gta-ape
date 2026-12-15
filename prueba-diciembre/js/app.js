// Prueba APE · Diciembre — página independiente del juego.
// Inicio → activación (sin nota) → ruta → 5 ejercicios (4 criterios de 0,5 c/u) → entrega y PDF.
import { buildExam, ACTIVATION, DIAG_TOPICS, ROUTES, ROUTE_KEYS, routeFromActivation, examScore, controlCode, normName, critPts } from './exam-content.js';
import { renderMbsim, renderPorts, renderPinwire, renderMltrain } from './sim-ui.js';
import { Interpreter, PyError } from './python-mini.js';

const KEY = 'gtaape.prueba-dic.v2';
const KEY_THEME = 'gtaape.prueba-dic.theme';
const load = (k, f) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? f; } catch { return f; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };

/* ---------------- utilidades de DOM ---------------- */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) { if (c === null || c === undefined || c === false) continue; el.append(c instanceof Node ? c : document.createTextNode(String(c))); }
  return el;
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmt = (n) => n.toLocaleString('es-UY', { minimumFractionDigits: n % 1 ? 1 : 0, maximumFractionDigits: 2 });
function highlight(code) {
  return esc(code).split('\n').map((line) => {
    const hashIdx = (() => { let q = null; for (let i = 0; i < line.length; i++) { const c = line[i]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '#') return i; } return -1; })();
    let codePart = hashIdx >= 0 ? line.slice(0, hashIdx) : line;
    const comment = hashIdx >= 0 ? `<span class="tk-com">${line.slice(hashIdx)}</span>` : '';
    codePart = codePart.replace(/(&quot;.*?&quot;|'.*?')|\b(if|elif|else|while|for|in|and|or|not|import|def|return|True|False|None)\b|\b(print|input|int|float|str|len|round)\b(?=\()|\b(\d+(?:\.\d+)?)\b/g,
      (m, s, kw, fn, n) => (s ? `<span class="tk-str">${s}</span>` : kw ? `<span class="tk-kw">${kw}</span>` : fn ? `<span class="tk-fn">${fn}</span>` : `<span class="tk-num">${n}</span>`));
    return codePart + comment;
  }).join('\n');
}
function showToast(msg) {
  let t = document.getElementById('sqlc-toast');
  if (!t) { t = h('div', { id: 'sqlc-toast', class: 'sqlc-toast', role: 'status' }); document.body.append(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(showToast.timer); showToast.timer = setTimeout(() => t.classList.remove('show'), 2800);
}
function askConfirm(message, { okText = 'Sí', cancelText = 'Cancelar' } = {}) {
  return new Promise((resolve) => {
    const cancel = h('button', { type: 'button', class: 'sqlc-btn' }, cancelText);
    const ok = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary' }, okText);
    const box = h('div', { class: 'sqlc-confirm', role: 'alertdialog', 'aria-modal': 'true' }, h('div', { class: 'sqlc-confirm-card' }, h('p', {}, message), h('div', { class: 'sqlc-confirm-actions' }, cancelText ? cancel : null, ok)));
    const finish = (v) => { box.remove(); resolve(v); };
    cancel.addEventListener('click', () => finish(false)); ok.addEventListener('click', () => finish(true));
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(false); });
    ui.root.append(box);
    setTimeout(() => (cancelText ? cancel : ok).focus(), 20);
  });
}
function applyTheme() { const t = load(KEY_THEME, null); if (t) ui.root.setAttribute('data-theme', t); else ui.root.removeAttribute('data-theme'); }
function toggleTheme() {
  const t = ui.root.getAttribute('data-theme');
  const dark = t ? t === 'dark' : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true);
  save(KEY_THEME, dark ? 'light' : 'dark'); applyTheme();
}

/* ---------------- editor de Python (sin pegar) ---------------- */
function pythonWorkspace({ initial, onCode, onPaste, onVerify, file = 'programa.py' }) {
  const editor = h('textarea', { class: 'apec-editor', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', wrap: 'off', 'aria-label': 'Editor de código Python. Tab inserta sangría. Ctrl+Enter ejecuta.' });
  editor.value = initial;
  const gutter = h('div', { class: 'apec-gutter', 'aria-hidden': 'true' });
  const sync = () => { gutter.textContent = Array.from({ length: Math.max(editor.value.split('\n').length, 1) }, (_, i) => i + 1).join('\n'); gutter.scrollTop = editor.scrollTop; };
  editor.addEventListener('input', () => { sync(); onCode(editor.value); });
  editor.addEventListener('scroll', () => { gutter.scrollTop = editor.scrollTop; });
  const block = (e) => { e.preventDefault(); onPaste(); };
  editor.addEventListener('paste', block); editor.addEventListener('drop', block);
  editor.addEventListener('beforeinput', (e) => { if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') block(e); });
  sync();
  const consoleEl = h('div', { class: 'apec-console', 'aria-live': 'polite' }, h('div', { class: 'apec-console-hint' }, 'Acá vas a ver lo que muestra tu programa.'));
  const write = (text, cls = '') => {
    consoleEl.querySelector('.apec-console-hint')?.remove();
    let last = consoleEl.lastElementChild;
    if (!last || !last.classList.contains('apec-con-out') || last.dataset.cls !== cls) { last = h('pre', { class: `apec-con-out ${cls}`, 'data-cls': cls }); consoleEl.append(last); }
    last.textContent += text; consoleEl.scrollTop = consoleEl.scrollHeight;
  };
  const showError = (err) => { consoleEl.append(h('pre', { class: 'apec-con-err' }, err.toPython())); if (err.hint) consoleEl.append(h('div', { class: 'apec-con-hint' }, `💡 ${err.hint}`)); consoleEl.scrollTop = consoleEl.scrollHeight; };
  const askInput = () => new Promise((resolve) => {
    const inp = h('input', { type: 'text', class: 'apec-con-input', 'aria-label': 'Escribe la respuesta y aprieta Enter', autocomplete: 'off' });
    const ok = h('button', { type: 'button', class: 'sqlc-btn apec-con-enter' }, '↵');
    const row = h('div', { class: 'apec-con-inrow' }, inp, ok);
    consoleEl.append(row);
    const send = () => { const v = inp.value; row.remove(); write(`${v}\n`, 'echo'); resolve(v); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
    ok.addEventListener('click', send);
    setTimeout(() => inp.focus(), 20);
  });
  let running = false;
  const runBtn = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-run' }, '▶ Ejecutar');
  const verifyBtn = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary' }, '✔ Verificar (gasta 1 intento)');
  const run = async () => {
    if (running) return;
    running = true; runBtn.disabled = true;
    consoleEl.querySelector('.apec-console-hint')?.remove();
    consoleEl.append(h('div', { class: 'apec-con-sep' }, '▶ programa.py'));
    const it = new Interpreter({ write: (t, kind) => write(t, kind === 'prompt' ? 'prompt' : ''), input: askInput });
    try { await it.run(editor.value); consoleEl.append(h('div', { class: 'apec-con-end' }, '— fin del programa —')); } catch (e) { showError(e instanceof PyError ? e : new PyError('RuntimeError', String(e?.message || e))); }
    running = false; runBtn.disabled = false;
  };
  runBtn.addEventListener('click', run);
  verifyBtn.addEventListener('click', async () => { if (running) return; verifyBtn.disabled = true; try { await onVerify(editor.value); } finally { if (!verifyBtn.dataset.locked) verifyBtn.disabled = false; } });
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const s0 = editor.selectionStart;
      if (e.shiftKey) { const ls = editor.value.lastIndexOf('\n', s0 - 1) + 1; if (editor.value.slice(ls, ls + 4) === '    ') { editor.setRangeText('', ls, ls + 4, 'preserve'); editor.selectionStart = editor.selectionEnd = Math.max(ls, s0 - 4); } }
      else editor.setRangeText('    ', s0, editor.selectionEnd, 'end');
      editor.dispatchEvent(new Event('input')); return;
    }
    if (e.key === 'Enter') {
      const s = editor.selectionStart; const ls = editor.value.lastIndexOf('\n', s - 1) + 1; const line = editor.value.slice(ls, s);
      let ind = /^ */.exec(line)[0]; if (/:\s*$/.test(line)) ind += '    ';
      e.preventDefault(); editor.setRangeText(`\n${ind}`, s, editor.selectionEnd, 'end'); editor.dispatchEvent(new Event('input'));
    }
  });
  const box = h('div', { class: 'apec-ide' },
    h('div', { class: 'apec-ide-title' }, h('span', {}, `🐍 ${file}`), h('span', { class: 'apec-ide-keys' }, 'Tab: sangría · Ctrl+Enter: ejecutar · no se puede pegar')),
    h('div', { class: 'apec-editor-wrap' }, gutter, editor),
    h('div', { class: 'apec-toolbar' }, runBtn, verifyBtn, h('button', { type: 'button', class: 'sqlc-btn', onclick: () => consoleEl.replaceChildren() }, 'Limpiar')),
    consoleEl);
  return { box };
}

/* ---------------- estado ---------------- */
let st = null;
let exam = null;
let ui = null;
let view = 'start';
let leave = [];
let enterAt = 0;
let hiddenAt = 0;
const fresh = () => ({ name: '', group: '', startedAt: null, finishedAt: null, route: null, activation: null, routeLog: [], results: {}, code: {}, tabs: { count: 0, ms: 0 }, pastes: 0, current: 0, offers: 0 });
const persist = () => save(KEY, st);
const res = (id) => { st.results[id] = st.results[id] || { tries: 0, best: [false, false, false, false], last: null, locked: false, help: {}, timeMs: 0, expr: { text: '', oral: false }, ext: '' }; return st.results[id]; };
const durText = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };

function runLeave() {
  if (view === 'task' && enterAt && exam) { res(exam.exercises[st.current].id).timeMs += Date.now() - enterAt; enterAt = 0; persist(); }
  const fns = leave; leave = [];
  fns.forEach((f) => { try { f(); } catch { /* nada */ } });
}
document.addEventListener('visibilitychange', () => {
  if (!st?.startedAt || st.finishedAt) return;
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (hiddenAt) { st.tabs.count += 1; st.tabs.ms += Date.now() - hiddenAt; hiddenAt = 0; persist(); }
});

function buildUi() {
  const root = h('div', { class: 'apec-root apex-root', id: 'apex-root', 'aria-labelledby': 'apex-title' });
  const subtitle = h('div', { class: 'apec-subtitle' });
  const routeBtn = h('span', { class: 'sqlc-chip', title: 'Ruta asignada por el diagnóstico inicial' });
  const header = h('header', { class: 'apec-header' },
    h('div', { class: 'apec-brand' }, h('span', { class: 'apec-logo', 'aria-hidden': 'true' }, '📝'), h('div', { class: 'apec-brand-text' }, h('h1', { id: 'apex-title', class: 'apec-title' }, 'Prueba APE · Diciembre'), subtitle)),
    h('div', { class: 'apec-header-actions' }, routeBtn, h('button', { type: 'button', class: 'sqlc-icon-btn', title: 'Tema claro u oscuro', 'aria-label': 'Cambiar tema claro u oscuro', onclick: toggleTheme }, '🌓')));
  const tabs = h('nav', { class: 'apec-tabs', 'aria-label': 'Ejercicios de la prueba' });
  const body = h('main', { class: 'apec-body' });
  root.append(header, tabs, body);
  document.body.append(root);
  ui = { root, subtitle, routeBtn, tabs, body };
  applyTheme();
}

/* ---------------- render ---------------- */
function render() {
  runLeave();
  ui.body.replaceChildren(); ui.body.scrollTop = 0;
  ui.subtitle.textContent = st.name ? `${st.name} · ${st.group}${st.finishedAt ? ' · entregada' : ''}` : `9no · Ciencias de la Computación · ${exam?.exercises.length ?? 6} ejercicios · 10 puntos`;
  ui.routeBtn.hidden = !st.route || Boolean(st.finishedAt);
  if (st.route) ui.routeBtn.textContent = `${ROUTES[st.route].icon} Ruta: ${ROUTES[st.route].name}`;
  renderTabs();
  ({ start: renderStart, activation: renderActivation, route: renderRoute, task: renderTask, final: renderFinal }[view] || renderStart)();
}

const exOf = (id) => exam.exercises.find((x) => x.id === id);
const scoreOf = (id) => (st.results[id]?.best || []).filter(Boolean).length * critPts(exOf(id));
const fmtPts = (n) => n.toLocaleString('es-UY', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
function renderTabs() {
  ui.tabs.replaceChildren();
  ui.tabs.hidden = !exam || !['task', 'final'].includes(view);
  if (ui.tabs.hidden) return;
  exam.exercises.forEach((e, i) => {
    const r = st.results[e.id];
    const cls = r?.locked ? (scoreOf(e.id) === 2 ? 'done' : 'missed') : '';
    ui.tabs.append(h('button', { type: 'button', class: `apec-tab ${cls} ${view === 'task' && st.current === i ? 'current' : ''}`,
      onclick: () => { if (st.finishedAt) return; runLeave(); st.current = i; persist(); view = 'task'; render(); } },
    `${e.icon} ${e.n}. ${e.short}`, r?.tries ? ` · ${fmtPts(scoreOf(e.id))}/${e.points}` : ''));
  });
  ui.tabs.append(h('button', { type: 'button', class: `apec-tab ${view === 'final' ? 'current' : ''}`, onclick: () => { runLeave(); view = 'final'; render(); } }, st.finishedAt ? '📊 Resultado' : '📤 Entregar'));
}

function renderStart() {
  const nameIn = h('input', { type: 'text', class: 'apex-input', value: st.name || '', placeholder: 'Nombre y apellido', 'aria-label': 'Nombre y apellido', autocomplete: 'off' });
  const groupIn = h('input', { type: 'text', class: 'apex-input', value: st.group || '', placeholder: 'Grupo (ej: 9no 3)', 'aria-label': 'Grupo', autocomplete: 'off' });
  const fb = h('p', { class: 'apec-feedback', role: 'status' });
  const go = () => {
    const name = nameIn.value.trim().replace(/\s+/g, ' ');
    if (normName(name).split(' ').filter(Boolean).length < 2) { fb.className = 'apec-feedback fail'; fb.textContent = 'Escribe tu nombre y tu apellido (por lo menos dos palabras).'; nameIn.focus(); return; }
    if (!groupIn.value.trim()) { fb.className = 'apec-feedback fail'; fb.textContent = 'Escribe tu grupo.'; groupIn.focus(); return; }
    st.name = name; st.group = groupIn.value.trim(); st.startedAt = new Date().toISOString();
    exam = buildExam(st.name);
    persist();
    view = 'activation'; render();
  };
  ui.body.append(h('div', { class: 'apex-card' },
    h('div', { class: 'apec-kicker' }, 'Evaluación final del APE · 9no · Ciencias de la Computación'),
    h('h2', {}, 'Prueba de diciembre'),
    h('div', { class: 'apec-rich', html: `<p>Son <b>6 ejercicios</b>, cada uno con <b>4 criterios</b>. Del 1 al 4 valen <b>1 punto</b> cada uno; el 5 y el 6 valen <b>3 puntos</b>: <b>en total, 10</b>.</p>
      <table class="apec-table apex-map"><tbody>
        <tr><th>🔌 1</th><td>Periféricos: conectar y clasificar en entrada o salida</td><td>1 punto</td></tr>
        <tr><th>🟩 2</th><td>Dado con bloques · la placa micro:bit</td><td>1 punto</td></tr>
        <tr><th>🚦 3</th><td>Semáforo con 2 LED · circuito y programa en bloques</td><td>1 punto</td></tr>
        <tr><th>🤖 4</th><td>Corregir el sesgo de una IA · entrenar y programar una alarma</td><td>1 punto</td></tr>
        <tr><th>💰 5</th><td>Ahorro para el viaje · Python con variables y cálculos</td><td>3 puntos</td></tr>
        <tr><th>♻️ 6</th><td><b>Integrador:</b> la cinta de reciclaje inteligente (proceso computacional + IA + Python)</td><td>3 puntos</td></tr>
      </tbody></table>
      <ul><li>Cada ejercicio tiene <b>3 verificaciones</b>. Probar y ejecutar no gasta intentos. Vale tu <b>mejor verificación</b>.</li>
      <li>Al verificar ves qué criterios lograste. No te dice la solución.</li>
      <li>Algunos datos <b>dependen de tu nombre</b>: la prueba de tu compañero es distinta.</li>
      <li>Se guarda sola en este navegador. En el editor de código <b>no se puede pegar</b>. El PDF final muestra cómo trabajaste.</li></ul>` }),
    h('div', { class: 'apex-form' }, h('label', {}, 'Nombre y apellido', nameIn), h('label', {}, 'Grupo', groupIn)),
    h('p', { class: 'apec-muted' }, 'Después de empezar, el nombre queda fijo porque tus datos dependen de él.'),
    fb, h('div', { class: 'apec-row' }, h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: go }, 'Comenzar ▶'))));
  [nameIn, groupIn].forEach((x) => x.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }));
  setTimeout(() => nameIn.focus(), 30);
}

function renderActivation() {
  const picks = [];
  const fb = h('p', { class: 'apec-feedback', role: 'status' });
  const n = ACTIVATION.length;
  ui.body.append(h('div', { class: 'apex-card' },
    h('div', { class: 'apec-kicker' }, 'Diagnóstico inicial · no lleva nota'), h('h2', {}, `${n} preguntas para empezar`),
    h('p', { class: 'apec-muted' }, 'Con tus respuestas se arma la forma en que vas a hacer la prueba. Responde lo que sabes, sin buscar: aquí no hay nota y equivocarte no te baja puntos.'),
    ...ACTIVATION.map((q, qi) => {
      const order = shuffle(q.options.map((_, i) => i));
      const row = h('div', { class: 'apec-cl-opts', role: 'radiogroup', 'aria-label': q.q });
      const draw = () => row.replaceChildren(...order.map((i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(picks[qi] === i), class: `apec-pill ${picks[qi] === i ? 'on' : ''}`, onclick: () => { picks[qi] = i; draw(); } }, q.options[i])));
      draw();
      return h('div', { class: 'apex-q' }, h('p', {}, h('b', {}, `${qi + 1}. `), q.q), q.code ? h('pre', { class: 'apex-q-code' }, q.code) : null, row);
    }),
    fb, h('div', { class: 'apec-row' }, h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: () => {
      const missing = ACTIVATION.map((_, i) => i).filter((i) => picks[i] === undefined);
      if (missing.length) { fb.className = 'apec-feedback fail'; fb.textContent = `Te falta responder: ${missing.map((i) => i + 1).join(', ')}. Si no sabes, elige la que te parezca.`; return; }
      const d = routeFromActivation(picks);
      st.activation = { answers: picks, right: d.right, total: d.total, byTopic: d.byTopic, suggested: d.route, at: new Date().toISOString() };
      setRoute(d.route, 'diagnóstico inicial');
      view = 'route'; render();
    } }, 'Terminar el diagnóstico ▶'))));
}

function renderRoute() {
  const k = st.route;
  ui.body.append(h('div', { class: 'apex-card' },
    h('div', { class: 'apec-kicker' }, 'Resultado del diagnóstico'),
    h('h2', {}, `Vas a hacer la prueba en la ruta ${ROUTES[k].icon} ${ROUTES[k].name}`),
    h('p', {}, ROUTES[k].desc),
    h('p', {}, 'Todas las rutas tienen ', h('b', {}, 'los mismos ejercicios, los mismos criterios y la misma nota'), '. Lo que cambia es cómo se presenta cada consigna.'),
    h('p', { class: 'apec-muted' }, 'Si durante la prueba los ejercicios te salen muy fácil o te cuestan mucho, la ruta se ajusta sola y te avisa.'),
    h('div', { class: 'apec-row' }, h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: () => { view = 'task'; render(); } }, 'Empezar la prueba ▶'))));
}

function setRoute(k, why) {
  if (st.route !== k) st.routeLog.push({ at: new Date().toISOString(), from: st.route, to: k, ex: st.route ? exam.exercises[st.current].id : null, why });
  st.route = k; persist();
}

/* ---------------- un ejercicio ---------------- */
const SIMS = { mbsim: renderMbsim, ports: renderPorts, pinwire: renderPinwire, mltrain: renderMltrain };

function renderTask() {
  const e = exam.exercises[st.current];
  const r = res(e.id);
  const route = st.route;
  enterAt = Date.now();

  const crit = h('ul', { class: 'apex-crit', 'aria-live': 'polite' });
  const drawCrit = () => crit.replaceChildren(...e.criteria.map((c, i) => {
    const got = r.best[i]; const lastFail = r.last && !r.last[i];
    return h('li', { class: got ? 'ok' : lastFail ? 'fail' : '' }, h('span', { 'aria-hidden': 'true' }, got ? '✔' : lastFail ? '✖' : '○'), h('span', {}, c), h('b', {}, got ? `+${fmtPts(critPts(e))}` : fmtPts(critPts(e))));
  }));
  drawCrit();
  const triesEl = h('p', { class: 'apex-tries' });
  const drawTries = () => {
    triesEl.className = `apex-tries ${r.locked ? 'done' : ''}`;
    triesEl.textContent = r.locked ? `Ejercicio cerrado · ${fmtPts(scoreOf(e.id))} de ${e.points} ${e.points === 1 ? 'punto' : 'puntos'} · ${r.tries} ${r.tries === 1 ? 'verificación' : 'verificaciones'}`
      : `Puntaje: ${fmtPts(scoreOf(e.id))} de ${e.points} · Verificaciones: ${r.tries} de ${e.maxTries} (probar no gasta)`;
  };
  drawTries();
  const fb = h('div', { class: 'apec-feedback', role: 'status', 'aria-live': 'polite' });

  const helpBox = (label, html, key) => {
    const d = h('details', { class: 'apex-help' }, h('summary', {}, label), h('div', { class: 'apec-rich', html }));
    d.addEventListener('toggle', () => { if (d.open && !r.help[key]) { r.help[key] = true; persist(); } });
    return d;
  };
  const consigna = route === 'desafio'
    ? [h('div', { class: 'apec-rich apex-challenge', html: e.challenge }), h('div', { class: 'apex-data' }, h('small', {}, '📋 Lo que tiene que hacer'), h('div', { class: 'apec-rich', html: e.prompt }))]
    : route === 'guia'
      ? [h('div', { class: 'apec-rich apec-prompt', html: e.prompt }), h('div', { class: 'apex-steps' }, h('small', {}, '🧭 Paso a paso'), h('ol', {}, e.steps.map((s) => h('li', { html: s })))), helpBox('👀 Ver un ejemplo parecido (de otro tema)', e.example, 'example')]
      : [h('div', { class: 'apec-rich apec-prompt', html: e.prompt }), helpBox('💡 Pista (opcional)', e.hint, 'hint')];

  const exprText = h('textarea', { class: 'apec-answer', rows: '2', placeholder: 'Explica cómo lo resolviste en dos frases (opcional)', 'aria-label': 'Explica cómo lo resolviste (opcional)' });
  exprText.value = r.expr.text || '';
  exprText.addEventListener('input', () => { r.expr.text = exprText.value; persist(); });
  const oral = h('input', { type: 'checkbox' }); oral.checked = Boolean(r.expr.oral);
  oral.addEventListener('change', () => { r.expr.oral = oral.checked; persist(); });
  const expr = h('details', { class: 'apex-help' }, h('summary', {}, '✍️ Explicar mi solución (opcional, no suma ni resta)'), exprText, h('label', { class: 'apex-check' }, oral, ' Prefiero explicarlo oralmente a mi docente'));
  let ext = null;
  if (route === 'desafio') {
    const ta = h('textarea', { class: 'apec-answer', rows: '2', placeholder: 'Tu respuesta (opcional)', 'aria-label': e.extension });
    ta.value = r.ext || ''; ta.addEventListener('input', () => { r.ext = ta.value; persist(); });
    ext = h('div', { class: 'apex-ext' }, h('small', {}, '🚀 Extra sin nota'), h('p', {}, e.extension), ta);
  }
  const closeBtn = r.locked ? null : h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-ghost', disabled: r.tries ? null : true, title: 'Cierra el ejercicio con tu mejor verificación', onclick: async () => {
    if (!(await askConfirm(`¿Cerrar el ejercicio ${e.n} con ${fmtPts(scoreOf(e.id))} de ${e.points} ${e.points === 1 ? 'punto' : 'puntos'}? Después no se puede volver a verificar.`, { okText: 'Cerrar ejercicio' }))) return;
    r.locked = true; r.lockedAt = new Date().toISOString(); persist(); render(); offerTransition();
  } }, '🔒 Cerrar con este puntaje');
  const left = h('section', { class: 'apec-act-left' },
    h('div', { class: 'apec-kicker' }, `Ejercicio ${e.n} de ${exam.exercises.length} · ${e.points} ${e.points === 1 ? 'punto' : 'puntos'} · ${e.topic}`),
    h('h2', { class: 'apex-h' }, `${e.icon} ${e.title}`), h('span', { class: 'apex-route-tag' }, `${ROUTES[route].icon} ${ROUTES[route].name}`),
    ...consigna,
    h('div', { class: 'apex-critbox' }, h('small', {}, `🎯 Criterios (${fmtPts(critPts(e))} cada uno)`), crit), triesEl, fb, ext, expr,
    h('div', { class: 'apec-act-actions' },
      h('button', { type: 'button', class: 'sqlc-btn', disabled: st.current === 0 ? true : null, onclick: () => move(-1) }, '◀ Anterior'),
      h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-success', onclick: () => move(1) }, st.current === exam.exercises.length - 1 ? 'Ir a entregar ▶' : 'Siguiente ▶'), closeBtn));
  const work = h('div', { class: 'apec-work' });
  ui.body.append(h('div', { class: `apec-activity ${e.type === 'python' ? 'apec-split' : 'apec-sim apec-sim-wide'}` }, left, work));

  if (r.locked) {
    work.append(h('div', { class: 'apex-locked' }, h('p', {}, `🔒 Ejercicio cerrado con ${fmtPts(scoreOf(e.id))} de ${e.points} ${e.points === 1 ? 'punto' : 'puntos'}.`),
      e.type === 'python' && st.code[e.id] ? h('pre', { class: 'apec-code', html: highlight(st.code[e.id]) }) : null,
      h('p', { class: 'apec-muted' }, 'Tu explicación todavía se puede editar.')));
    return;
  }

  const ctx = { work, done: false, attempt: () => r.tries, onLeave: (fn) => leave.push(fn) };
  const verdict = async (_c, ok, msg, detail) => {
    if (r.locked) return;
    if (!detail) { fb.className = 'apec-feedback fail'; fb.innerHTML = `<div>🔎 ${msg}${/no se cuenta/.test(msg || '') ? '' : '<br><small>(no se contó como verificación)</small>'}</div>`; return; }
    const got = await e.evaluate(detail);
    r.tries += 1;
    r.last = got;
    r.attempts = [...(r.attempts || []), { at: new Date().toISOString(), got, route }];
    if (got.filter(Boolean).length >= r.best.filter(Boolean).length) r.best = got;
    if (r.best.every(Boolean) || r.tries >= e.maxTries) { r.locked = true; r.lockedAt = new Date().toISOString(); }
    r.route = route;
    persist();
    drawCrit(); drawTries(); renderTabs();
    const n = got.filter(Boolean).length;
    fb.className = `apec-feedback ${n === 4 ? 'ok' : 'fail'}`;
    fb.innerHTML = `<div>${n === 4 ? '✔ <b>¡Lograste los 4 criterios!</b>' : `Esta verificación logró <b>${n} de 4</b> criterios (mira la lista: ✖ es lo que hay que revisar).`}${r.locked ? '<br><small>El ejercicio quedó cerrado con tu mejor verificación.</small>' : `<br><small>Te ${e.maxTries - r.tries === 1 ? 'queda 1 verificación' : `quedan ${e.maxTries - r.tries} verificaciones`}.</small>`}</div>`;
    if (r.locked) { work.querySelectorAll('.sqlc-btn-primary, .sqlc-btn-success').forEach((b) => { b.disabled = true; b.dataset.locked = '1'; }); closeBtn?.remove(); offerTransition(); }
    else if (closeBtn) closeBtn.disabled = false;
  };

  if (e.type === 'python') {
    work.append(pythonWorkspace({
      initial: st.code[e.id] ?? e.starter,
      file: e.integrador ? 'robot.py' : 'ahorro.py',
      onCode: (v) => { st.code[e.id] = v; persist(); },
      onPaste: () => { st.pastes += 1; persist(); showToast('📋 En la prueba no se puede pegar: escribe tu código.'); },
      onVerify: (code) => verdict(ctx, null, '', code),
    }).box);
  } else {
    SIMS[e.type](e, ctx, { verdict, highlight, saveCode: (id, v) => { st.code[id] = v; persist(); }, loadCode: (id) => st.code[id] ?? null, onPaste: () => { st.pastes += 1; persist(); showToast('📋 En la prueba no se puede pegar: escribe tu código.'); } });
  }
}

function move(d) {
  runLeave();
  const n = st.current + d;
  if (n >= exam.exercises.length) { view = 'final'; render(); return; }
  st.current = Math.max(0, n); persist(); render();
}

/* ajuste automático de ruta: 2 ejercicios seguidos con 4/4 al primer intento y sin ayudas → sube; 2 seguidos con 2/4 o menos, o con ayudas → más guía. No lo decide el estudiante. */
async function offerTransition() {
  const closed = exam.exercises.map((e) => st.results[e.id]).filter((r) => r?.locked).sort((a, b) => String(a.lockedAt).localeCompare(String(b.lockedAt)));
  if (closed.length < 2 || closed.length < st.offers + 2) return;
  const [a, b] = closed.slice(-2);
  const used = (r) => r.help.hint || r.help.example;
  const pts = (r) => r.best.filter(Boolean).length;
  const i = ROUTE_KEYS.indexOf(st.route);
  let to = null; let why = '';
  if (pts(a) === 4 && pts(b) === 4 && a.tries === 1 && b.tries === 1 && !used(a) && !used(b) && i < 2) { to = ROUTE_KEYS[i + 1]; why = 'Resolviste dos ejercicios completos al primer intento y sin ayudas.'; }
  else if (((pts(a) <= 2 && pts(b) <= 2) || (used(a) && used(b))) && i > 0) { to = ROUTE_KEYS[i - 1]; why = 'Los últimos dos ejercicios te costaron o usaste ayudas.'; }
  if (!to) return;
  st.offers = closed.length;
  setRoute(to, i < ROUTE_KEYS.indexOf(to) ? 'ajuste automático: le fue muy bien' : 'ajuste automático: le costó');
  await askConfirm(`${why} Desde ahora sigues en la ruta «${ROUTES[to].name}». La nota no cambia: los ejercicios y los criterios son los mismos.`, { okText: 'Entendido', cancelText: null });
  render();
}

/* ---------------- entrega ---------------- */
function summary() {
  return h('table', { class: 'apec-table apex-summary' }, h('tbody', {}, exam.exercises.map((e) => {
    const r = st.results[e.id];
    return h('tr', {}, h('th', {}, `${e.icon} ${e.n}. ${e.title}`), h('td', {}, e.criteria.map((c, i) => h('span', { class: `apex-dot ${r?.best?.[i] ? 'ok' : r?.tries ? 'fail' : ''}` }, r?.best?.[i] ? '✔' : r?.tries ? '✖' : '·', ' ', c))), h('td', { class: 'apex-pts' }, `${fmtPts(scoreOf(e.id))}/${e.points}`));
  })));
}
function renderFinal() {
  const sc = examScore(st.results, exam.exercises);
  const card = h('div', { class: 'apex-card' });
  if (!st.finishedAt) {
    const pending = exam.exercises.filter((e) => !st.results[e.id]?.tries).length;
    card.append(h('div', { class: 'apec-kicker' }, 'Entregar la prueba'), h('h2', {}, `Llevas ${fmt(sc.grade)} de 10 puntos`),
      pending ? h('p', { class: 'apec-feedback fail' }, `Te ${pending === 1 ? 'falta 1 ejercicio' : `faltan ${pending} ejercicios`} sin verificar. Si entregas ahora, valen 0.`) : h('p', { class: 'apec-feedback ok' }, `Verificaste los ${exam.exercises.length} ejercicios. Cuenta tu mejor verificación de cada uno.`),
      summary(),
      h('div', { class: 'apec-row' },
        h('button', { type: 'button', class: 'sqlc-btn', onclick: () => { view = 'task'; render(); } }, '◀ Volver a la prueba'),
        h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: async () => {
          if (!(await askConfirm(`¿Entregar la prueba con ${fmt(sc.grade)} de 10? Después no se puede cambiar.`, { okText: 'Entregar' }))) return;
          exam.exercises.forEach((e) => { res(e.id).locked = true; });
          st.finishedAt = new Date().toISOString(); persist(); render();
        } }, '📤 Entregar prueba')));
  } else {
    const dur = new Date(st.finishedAt) - new Date(st.startedAt);
    card.append(h('div', { class: 'apec-kicker' }, 'Prueba entregada'),
      h('div', { class: 'apex-score' }, h('div', {}, h('b', {}, fmt(sc.grade)), h('small', {}, 'nota sobre 10')), h('div', {}, h('b', {}, `${sc.ok}/${sc.total}`), h('small', {}, 'criterios logrados')), h('div', {}, h('b', {}, durText(dur)), h('small', {}, 'desde que empezaste'))),
      summary(),
      h('p', {}, 'Descarga el PDF y súbelo a CREA: tiene tu nota, cómo trabajaste en cada ejercicio y tus explicaciones.'),
      h('div', { class: 'apec-row' }, h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: async (ev) => {
        const b = ev.currentTarget; b.disabled = true; b.textContent = 'Armando el PDF…';
        try { const { downloadExamPdf } = await import('./pdf.js'); const fn = await downloadExamPdf({ st, exam, score: sc, control: controlCode(exam.seed, exam.trap, st.code[exam.exercises.find((x) => x.integrador).id]) }); showToast(`📄 Descargado: ${fn}`); } catch (err) { showToast(`No se pudo armar el PDF: ${err.message}`); } finally { b.disabled = false; b.textContent = '📄 Descargar PDF para CREA'; }
      } }, '📄 Descargar PDF para CREA')));
  }
  ui.body.append(card);
}

/* ---------------- arranque ---------------- */
st = { ...fresh(), ...load(KEY, {}) };
if (st.startedAt && st.name) exam = buildExam(st.name);
buildUi();
view = st.finishedAt ? 'final' : !st.startedAt ? 'start' : !st.route ? 'activation' : 'task';
render();
