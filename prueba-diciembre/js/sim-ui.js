// Interfaz de los simuladores de placas y circuitos (micro:bit, conectores, corriente, cables y protoboard).
import { MicrobitSim, patternOf } from './microbit-sim.js';
import { PyError, codeWithoutComments } from './python-mini.js';
import { solveCircuit } from './circuit-sim.js';
import { trainModel } from './ml-sim.js';
import { blocksToPython } from './blocks-gen.js';
import { createWorkspace } from './blocks.js';
import { Interpreter } from './python-mini.js';

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

/* ======================================================================
   EDITOR (mismo comportamiento que el de Python: Tab, Enter con sangría, Ctrl+Enter)
   ====================================================================== */
function codeEditor({ value, readonly = false, onInput = () => {}, onRun = () => {}, highlight, onPaste = null }) {
  if (readonly) {
    return { box: h('div', { class: 'apec-codeview' }, h('div', { class: 'apec-codeview-title' }, '📄 programa cargado en la placa'), h('pre', { class: 'apec-code', html: highlight(value) })), get value() { return value; } };
  }
  const editor = h('textarea', { class: 'apec-editor', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', wrap: 'off', 'aria-label': 'Programa de la micro:bit en Python. Tab inserta sangría. Ctrl+Enter carga el programa.' });
  editor.value = value;
  const gutter = h('div', { class: 'apec-gutter', 'aria-hidden': 'true' });
  const sync = () => { gutter.textContent = Array.from({ length: Math.max(1, editor.value.split('\n').length) }, (_, i) => i + 1).join('\n'); gutter.scrollTop = editor.scrollTop; };
  editor.addEventListener('input', () => { sync(); onInput(editor.value); });
  editor.addEventListener('scroll', () => { gutter.scrollTop = editor.scrollTop; });
  if (onPaste) {
    const block = (e) => { e.preventDefault(); onPaste(); };
    editor.addEventListener('paste', block);
    editor.addEventListener('drop', block);
    editor.addEventListener('beforeinput', (e) => { if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') block(e); });
  }
  editor.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onRun(); return; }
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = editor.selectionStart;
      if (e.shiftKey) {
        const ls = editor.value.lastIndexOf('\n', s - 1) + 1;
        if (editor.value.slice(ls, ls + 4) === '    ') { editor.setRangeText('', ls, ls + 4, 'preserve'); editor.selectionStart = editor.selectionEnd = Math.max(ls, s - 4); }
      } else editor.setRangeText('    ', s, editor.selectionEnd, 'end');
      editor.dispatchEvent(new Event('input'));
      return;
    }
    if (e.key === 'Enter') {
      const s = editor.selectionStart;
      const ls = editor.value.lastIndexOf('\n', s - 1) + 1;
      const line = editor.value.slice(ls, s);
      let ind = /^ */.exec(line)[0];
      if (/:\s*$/.test(line)) ind += '    ';
      e.preventDefault();
      editor.setRangeText(`\n${ind}`, s, editor.selectionEnd, 'end');
      editor.dispatchEvent(new Event('input'));
    }
  });
  sync();
  const box = h('div', { class: 'apec-editor-wrap apec-editor-wrap-sm' }, gutter, editor);
  return { box, editor, get value() { return editor.value; }, set value(v) { editor.value = v; sync(); } };
}

/* ======================================================================
   MICRO:BIT
   ====================================================================== */
function microbitBoard({ sensors = [], pins = false, onTrigger, onTemp, onExtLight, onLight }) {
  const cells = [];
  const matrix = h('div', { class: 'apec-microbit', role: 'img', 'aria-label': 'Matriz de LED de la micro:bit' });
  for (let y = 0; y < 5; y++) {
    const row = h('div', { class: 'apec-mb-row' });
    for (let x = 0; x < 5; x++) { const c = h('span', { class: 'apec-led sim' }); cells.push(c); row.append(c); }
    matrix.append(row);
  }
  const btn = (k, label, extra = '') => h('button', { type: 'button', class: `apec-mb-btn ${extra}`, 'aria-label': label, onclick: () => onTrigger(k) }, k === 'SHAKE' ? '🤚 Sacudir' : k);
  const bA = btn('A', 'Botón A'); const bB = btn('B', 'Botón B');
  const extLed = pins ? h('div', { class: 'apec-ext-led', 'aria-live': 'polite' }, h('span', { class: 'apec-ext-bulb' }), h('small', {}, 'LED en P0')) : null;
  const shown = h('div', { class: 'apec-mb-shown', 'aria-live': 'polite' }, 'La placa está apagada. Carga un programa.');
  const tempVal = h('b', {}, '21 °C');
  const temp = sensors.includes('temperature') ? h('label', { class: 'apec-mb-sensor' }, '🌡️ Temperatura ', tempVal,
    h('input', { type: 'range', min: '-5', max: '45', value: '21', 'aria-label': 'Temperatura del ambiente', oninput: (e) => { tempVal.textContent = `${e.target.value} °C`; onTemp(Number(e.target.value)); } })) : null;
  const lightVal = h('b', {}, '128');
  const lightCtl = sensors.includes('light') ? h('label', { class: 'apec-mb-sensor' }, '🔆 Nivel de luz ', lightVal,
    h('input', { type: 'range', min: '0', max: '255', value: '128', 'aria-label': 'Luz que recibe el sensor de la placa (0 a 255)', oninput: (e) => { lightVal.textContent = e.target.value; onLight?.(Number(e.target.value)); } })) : null;
  const extVal = h('b', {}, '70 %');
  const ext = sensors.includes('ext-light') ? h('label', { class: 'apec-mb-sensor' }, '🔆 Luz sobre el sensor (P1) ', extVal,
    h('input', { type: 'range', min: '0', max: '100', value: '70', 'aria-label': 'Luz que recibe el sensor externo', oninput: (e) => { extVal.textContent = `${e.target.value} %`; onExtLight?.(Number(e.target.value)); } })) : null;
  const board = h('div', { class: 'apec-mb-sim' },
    h('div', { class: 'apec-mb-face' }, bA, matrix, bB,
      h('div', { class: 'apec-mb-pins', 'aria-hidden': 'true' }, h('span', {}, '0'), h('span', {}, '1'), h('span', {}, '2'), h('span', {}, '3V'), h('span', {}, 'GND'))),
    h('div', { class: 'apec-mb-side' }, btn('SHAKE', 'Sacudir la placa', 'shake'), temp, lightCtl, ext, extLed),
    shown);
  const update = (sim) => {
    sim.leds.flat().forEach((v, i) => cells[i].classList.toggle('on', Boolean(v)));
    bA.classList.toggle('held', Boolean(sim.held.A));
    bB.classList.toggle('held', Boolean(sim.held.B));
    if (extLed) { const v = sim.pins.P0; extLed.classList.toggle('on', v > 0); extLed.style.setProperty('--glow', String(v)); }
    const last = sim.lastShown();
    if (sim.error) shown.textContent = '⚠️ La placa se detuvo por un error (míralo abajo).';
    else if (last) shown.textContent = `Última salida: ${last.kind === 'icon' ? `ícono ${last.value}` : last.kind === 'number' ? `número ${last.value}` : last.kind === 'string' ? `texto "${last.value}"` : last.value}`;
    else shown.textContent = 'Programa cargado. Usa las entradas de la placa.';
  };
  return { board, update, reset: () => { cells.forEach((c) => c.classList.remove('on')); shown.textContent = 'La placa está apagada. Carga un programa.'; extLed?.classList.remove('on'); } };
}

export function renderMbsim(p, ctx, { verdict, highlight, saveCode, loadCode }) {
  const log = h('div', { class: 'apec-console apec-console-sm', 'aria-live': 'polite' }, h('div', { class: 'apec-console-hint' }, 'Acá aparecen los errores del programa.'));
  let sim = null;
  let temp = 21;
  let extLight = 70;
  let light = 128;
  const showErr = (err) => {
    log.querySelector('.apec-console-hint')?.remove();
    log.append(h('pre', { class: 'apec-con-err' }, err.toPython()));
    if (err.hint) log.append(h('div', { class: 'apec-con-hint' }, `💡 ${err.hint}`));
    log.scrollTop = log.scrollHeight;
  };
  const board = microbitBoard({ sensors: p.sensors || [], pins: p.pins, onTrigger: (k) => sim?.trigger(k), onTemp: (v) => { temp = v; sim?.setTemperature(v); }, onExtLight: (v) => { extLight = v; sim?.setExtLight(v); }, onLight: (v) => { light = v; sim?.setLight(v); } });
  const goalsBox = p.goals ? h('ul', { class: 'apec-mb-goals' }) : null;
  const drawGoals = () => {
    if (!goalsBox) return;
    goalsBox.replaceChildren(...p.goals.map((g) => {
      const ok = sim && g.done(sim);
      return h('li', { class: ok ? 'ok' : '' }, h('span', { 'aria-hidden': 'true' }, ok ? '✅' : '⬜'), h('span', {}, h('b', {}, g.text), ok ? h('small', {}, ` · Entrada: ${g.input} → Salida: ${g.output}`) : ''));
    }));
  };
  let explored = false;
  const onChange = (s) => {
    board.update(s);
    if (p.goals) {
      drawGoals();
      if (!explored && p.goals.every((g) => g.done(s))) { explored = true; verdict(ctx, true, ''); }
    }
  };
  const start = async (code) => {
    sim?.stop();
    log.querySelectorAll('.apec-con-err, .apec-con-hint, .apec-con-sep').forEach((x) => x.remove());
    sim = new MicrobitSim({ realtime: true, onChange, onLog: (t, err) => { if (err) showErr(err); } });
    sim.setTemperature(temp);
    sim.setExtLight(extLight);
    sim.setLight(light);
    sim.inputsUsed.clear();
    const ok = await sim.load(code);
    if (ok) { sim.startForever(); log.append(h('div', { class: 'apec-con-sep ok' }, '▶ programa cargado en la placa')); }
    board.update(sim);
    drawGoals();
  };

  if (p.mode === 'explore') {
    const code = p.blocks ? blocksToPython(p.blocks).code : p.code;
    const view = p.blocks ? blocksView(p.blocks, ctx, highlight) : codeEditor({ value: p.code, readonly: true, highlight }).box;
    ctx.work.append(h('div', { class: 'apec-mb-layout' }, board.board, h('div', {}, goalsBox, view)));
    start(code);
    if (ctx.done) explored = true;
    ctx.onLeave(() => sim?.stop());
    return;
  }

  // ---- editor: bloques (placas) o texto ----
  let getCode;
  let editorBox;
  const pyView = h('pre', { class: 'apec-code apec-blocks-py', hidden: true });
  const warnBox = h('div', { class: 'apec-blocks-warn', 'aria-live': 'polite' });
  if (p.blocks !== undefined || p.blockStarter) {
    let area = null;
    const holder = h('div', { class: 'apec-blockly', 'aria-label': 'Área de bloques. Arrastra bloques desde las categorías de la izquierda.' }, h('p', { class: 'apec-muted apec-blockly-loading' }, 'Cargando los bloques…'));
    const saved = loadCode(p.id);
    let state = p.blockStarter || null;
    try { if (saved) state = JSON.parse(saved); } catch { /* bloques viejos */ }
    const refreshPy = () => {
      if (!area) return;
      const r = blocksToPython(area.save());
      pyView.textContent = r.code;
      warnBox.textContent = r.warnings.length ? `⚠️ ${r.warnings[0]}` : '';
    };
    getCode = () => (area ? blocksToPython(area.save()).code : '');
    editorBox = h('div', { class: 'apec-ide' },
      h('div', { class: 'apec-ide-title' }, h('span', {}, '🧩 Bloques (MakeCode)'), h('span', { class: 'apec-ide-keys' }, 'Arrastra desde las categorías · rueda: desplazar')),
      holder, warnBox);
    createWorkspace(holder, { state, only: p.toolbox || null, onChange: () => { if (area) { saveCode(p.id, JSON.stringify(area.save())); refreshPy(); } } })
      .then((a) => { area = a; holder.querySelector('.apec-blockly-loading')?.remove(); refreshPy(); a.resize(); })
      .catch(() => { holder.replaceChildren(h('p', { class: 'apec-feedback fail' }, 'No se pudieron cargar los bloques. Recarga la página.')); });
    const ro = new ResizeObserver(() => area?.resize());
    ro.observe(holder);
    ctx.onLeave(() => { ro.disconnect(); area?.dispose(); });
  } else {
    const ed = codeEditor({ value: loadCode(p.id) ?? p.starter ?? '', onInput: (v) => saveCode(p.id, v), onRun: () => start(ed.value), highlight });
    getCode = () => ed.value;
    editorBox = h('div', { class: 'apec-ide' }, h('div', { class: 'apec-ide-title' }, h('span', {}, '🟩 main.py (MakeCode Python)'), h('span', { class: 'apec-ide-keys' }, 'Tab: sangría · Ctrl+Enter: cargar')), ed.box);
  }
  const target = p.target ? h('div', { class: 'apec-mb-target' }, h('small', {}, '🎯 Objetivo'), h('div', { class: 'apec-mini-matrix', 'aria-label': 'Figura objetivo' },
    patternOf(p.target).replace(/\//g, '').split('').map((c) => h('i', { class: c === '#' ? 'on' : '' })))) : null;
  const runBtn = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-run', onclick: () => start(getCode()) }, '▶ Cargar en la placa');
  const stopBtn = h('button', { type: 'button', class: 'sqlc-btn', onclick: () => { sim?.stop(); board.reset(); } }, '■ Apagar');
  const pyBtn = p.blocks !== undefined || p.blockStarter ? h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-ghost', 'aria-pressed': 'false', onclick: (e) => { pyView.hidden = !pyView.hidden; e.currentTarget.setAttribute('aria-pressed', String(!pyView.hidden)); e.currentTarget.textContent = pyView.hidden ? '🐍 Ver en Python' : '🐍 Ocultar Python'; } }, '🐍 Ver en Python') : null;
  const verifyBtn = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: async () => {
    verifyBtn.disabled = true;
    try {
      const code = getCode();
      if (/___/.test(codeWithoutComments(code))) { verdict(ctx, false, 'Todavía quedan espacios <code>___</code> sin completar.'); return; }
      if (!codeWithoutComments(code).trim()) { verdict(ctx, false, 'Todavía no hay bloques adentro de "al iniciar", "para siempre" o de un evento.'); return; }
      if (p.grade) { await verdict(ctx, null, '', { code }); start(code); return; }
      const test = new MicrobitSim({ realtime: false, seed: 11, charMs: 400 });
      let firstErr = null;
      test.onLog = (t, err) => { if (err && !firstErr) firstErr = err; };
      test.setTemperature(21);
      await test.load(code);
      if (firstErr) { showErr(firstErr); verdict(ctx, false, 'El programa tiene un error. Mira el mensaje en rojo y la pista 💡.'); return; }
      const res = await p.check(test);
      if (firstErr) { showErr(firstErr); verdict(ctx, false, 'El programa da un error cuando se usa la placa. Mira el mensaje en rojo.'); return; }
      if (res !== true) { verdict(ctx, false, `Probé tu programa en una placa de prueba y ${res}`); return; }
      const clean = codeWithoutComments(code);
      const miss = (p.require || []).find((r) => !r.re.test(clean));
      if (miss) { verdict(ctx, false, miss.msg); return; }
      verdict(ctx, true, '');
      start(code);
    } catch (e) {
      showErr(e instanceof PyError ? e : new PyError('RuntimeError', String(e?.message || e)));
    } finally { verifyBtn.disabled = false; }
  } }, '✔ Verificar');
  editorBox.append(h('div', { class: 'apec-toolbar' }, runBtn, verifyBtn, stopBtn, pyBtn), pyView, log);
  ctx.work.append(h('div', { class: 'apec-mb-layout apec-mb-layout-blocks' }, h('div', { class: 'apec-mb-col' }, board.board, target), editorBox));
  ctx.onLeave(() => sim?.stop());
}

/** Programa de bloques de solo lectura (con respaldo en texto si no cargan los bloques). */
const escHtml = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
export function blocksView(state, ctx, highlight = escHtml, title = '🧩 Programa cargado en la placa') {
  const holder = h('div', { class: 'apec-blockly apec-blockly-ro', 'aria-label': `Programa en bloques: ${blocksToPython(state).events.join(', ')}` });
  const pre = h('pre', { class: 'apec-code', hidden: true, html: highlight(blocksToPython(state).code) });
  const btn = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-ghost apec-ro-py', onclick: () => { pre.hidden = !pre.hidden; btn.textContent = pre.hidden ? '🐍 Ver en Python' : '🐍 Ocultar Python'; } }, '🐍 Ver en Python');
  createWorkspace(holder, { state, readOnly: true }).then((a) => { ctx?.onLeave?.(() => a.dispose()); }).catch(() => { holder.hidden = true; pre.hidden = false; });
  return h('div', { class: 'apec-codeview' }, h('div', { class: 'apec-codeview-title' }, h('span', {}, title), btn), holder, pre);
}

/* ======================================================================
   CONECTORES
   ====================================================================== */
const PORT_ICON = { usb: '▭ USB', hdmi: '⏢ HDMI', bt: 'ᛒ Bluetooth', pin: '◉ Pines' };
export function renderPorts(p, ctx, { verdict }) {
  const conn = {};
  const io = {};
  if (ctx.done) p.devices.forEach((d) => { conn[d.id] = p.ports.find((pt) => pt.type === d.port && !Object.values(conn).includes(pt.id))?.id; });
  let selected = null;
  const msg = h('p', { class: 'apec-circuit-result', 'aria-live': 'polite' }, 'Toca un dispositivo para elegirlo.');
  const devBox = h('div', { class: 'apec-ports-devices', role: 'group', 'aria-label': 'Dispositivos' });
  const pcBox = h('div', { class: 'apec-ports-pc' });
  const mbBox = h('div', { class: 'apec-ports-mb' });
  const draw = () => {
    devBox.replaceChildren(...p.devices.map((d) => {
      const c = conn[d.id];
      const tile = h('button', { type: 'button', class: `apec-dev ${c ? (p.checkButton ? 'linked' : 'ok') : ''} ${selected === d.id ? 'sel' : ''}`, 'aria-pressed': String(selected === d.id), onclick: () => { if (c) { delete conn[d.id]; msg.textContent = `Desconectaste: ${d.name}.`; } else { selected = selected === d.id ? null : d.id; msg.textContent = selected ? `Ahora toca el conector donde va: ${d.name}.` : 'Toca un dispositivo para elegirlo.'; } draw(); } },
        h('span', { class: 'apec-dev-icon', 'aria-hidden': 'true' }, d.icon), h('b', {}, d.name),
        c ? h('small', { class: p.checkButton ? '' : 'apec-dev-works' }, p.checkButton ? `🔗 en ${p.ports.find((x) => x.id === c)?.label || c} · toca para soltar` : `✔ ${d.works} · ${d.io}`) : h('small', {}, 'Sin conectar'));
      if (!p.classify) return tile;
      const seg = d.noClassify ? h('small', { class: 'apex-io-skip' }, 'Entrada y salida (no se clasifica)')
        : h('div', { class: 'apex-io', role: 'radiogroup', 'aria-label': `${d.name}: ¿entrada o salida?` }, [['in', '⬅ Entrada'], ['out', 'Salida ➡']].map(([v, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(io[d.id] === v), class: `apex-io-opt ${io[d.id] === v ? 'on' : ''}`, onclick: () => { io[d.id] = v; draw(); } }, l)));
      return h('div', { class: `apex-dev-card ${io[d.id] ? 'classified' : ''}` }, tile, seg);
    }));
    const portBtn = (pt) => {
      const owner = p.devices.find((d) => conn[d.id] === pt.id);
      return h('button', { type: 'button', class: `apec-port ${pt.type} ${owner ? 'busy' : ''}`, onclick: () => {
        if (!selected) { msg.textContent = 'Primero toca un dispositivo.'; return; }
        const d = p.devices.find((x) => x.id === selected);
        if (owner) { msg.textContent = `Ese conector ya está ocupado por: ${owner.name}.`; return; }
        if (p.checkButton) { conn[d.id] = pt.id; selected = null; msg.textContent = `${d.name} conectado en ${pt.label}.`; draw(); return; }
        if (d.port !== pt.type) { msg.textContent = `✖ ${d.name} no va en ${pt.label}. ${p.fail}`; ctx.attempt(); return; }
        conn[d.id] = pt.id; selected = null;
        msg.textContent = `✔ ${d.name} conectado en ${pt.label}: ${d.works}.`;
        draw();
        if (p.devices.every((x) => conn[x.id])) verdict(ctx, true, '');
      } }, h('span', { class: 'apec-port-shape', 'aria-hidden': 'true' }, PORT_ICON[pt.type]), h('small', {}, owner ? `${owner.icon} ${pt.label}` : pt.label));
    };
    pcBox.replaceChildren(h('div', { class: 'apec-ports-title' }, '💻 Ceibalita'), h('div', { class: 'apec-ports-row' }, p.ports.filter((x) => x.where === 'pc').map(portBtn)));
    mbBox.replaceChildren(h('div', { class: 'apec-ports-title' }, '🟩 micro:bit'), h('div', { class: 'apec-ports-row' }, p.ports.filter((x) => x.where === 'mb').map(portBtn)));
  };
  draw();
  // modo prueba: se conecta sin aviso y se comprueba todo junto
  const typeOf = (id) => p.ports.find((x) => x.id === id)?.type;
  const checkBtn = p.checkButton ? h('div', { class: 'apec-sim-actions' }, h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: () => {
    const left = p.devices.filter((d) => !conn[d.id]).length;
    if (left) { verdict(ctx, false, `Todavía no conectaste ${left === 1 ? '1 dispositivo' : `${left} dispositivos`} (no se cuenta como intento).`); return; }
    const noIo = p.classify ? p.devices.filter((d) => !d.noClassify && !io[d.id]).length : 0;
    if (noIo) { verdict(ctx, false, `Te falta marcar si ${noIo === 1 ? '1 dispositivo es' : `${noIo} dispositivos son`} de entrada o de salida (no se cuenta como intento).`); return; }
    if (p.grade) { verdict(ctx, null, '', { conn: { ...conn }, io: { ...io }, portType: Object.fromEntries(p.ports.map((x) => [x.id, x.type])) }); return; }
    const right = p.devices.filter((d) => typeOf(conn[d.id]) === d.port).length;
    verdict(ctx, right === p.devices.length, `${right} de ${p.devices.length} dispositivos están bien conectados.`);
  } }, p.classify ? '✔ Comprobar' : '✔ Comprobar conexiones')) : null;
  ctx.work.append(devBox, h('div', { class: 'apec-ports-hw' }, pcBox, mbBox), msg, checkBtn);
}

/* ======================================================================
   LABORATORIO DE CORRIENTE (ley de Ohm)
   ====================================================================== */
const VOLTS = [1.5, 3, 9];
const OHMS = [0, 47, 100, 220, 330, 470, 1000, 2200];
export function currentFor(v, r) {
  if (v <= 2) return 0;
  if (r === 0) return Infinity;
  return ((v - 2) / r) * 1000; // mA
}
export function renderOhm(p, ctx, { verdict }) {
  const goalV = p.volts ?? 9;
  const minTries = p.minTries ?? 4;
  let vi = 1; let ri = 3;
  if (ctx.done) { vi = 2; ri = 5; }
  const tried = new Set();
  const amp = h('div', { class: 'apec-amp', 'aria-live': 'polite' });
  const state = h('p', { class: 'apec-circuit-result' });
  const formula = h('p', { class: 'apec-ohm-formula' });
  const svgBox = h('div', { class: 'apec-circuit-svg apec-ohm-svg' });
  const goal1 = h('li', {}); const goal2 = h('li', {});
  const draw = () => {
    const v = VOLTS[vi]; const r = OHMS[ri]; const i = currentFor(v, r);
    tried.add(`${vi}-${ri}`);
    const burnt = i > 30; const hot = i > 20 && !burnt; const lit = i > 0 && !burnt;
    const bright = Math.min(1, i / 20);
    amp.innerHTML = `<span>🔌 Amperímetro</span><b>${i === Infinity ? '∞' : i.toFixed(1)} mA</b>`;
    formula.innerHTML = v <= 2 ? `La pila de ${v} V no alcanza para el LED (necesita unos 2 V).` : r === 0 ? 'Sin resistencia nada frena la corriente: I = (V − 2) ÷ 0 → ¡muchísima!' : `I = (${v} V − 2 V) ÷ ${r} Ω = <b>${i.toFixed(1)} mA</b>`;
    state.textContent = burnt ? '💥 ¡Demasiada corriente! El LED se quema.' : hot ? '🔥 El LED brilla mucho y se calienta: más de 20 mA.' : i >= 10 ? '✅ El LED brilla bien y seguro (entre 10 y 20 mA).' : i > 0 ? '🔅 El LED brilla poquito: pasa poca corriente.' : '⚫ El LED está apagado.';
    const flow = i === 0 ? 0 : Math.max(0.25, Math.min(3, 3 - Math.min(i, 40) / 15));
    svgBox.innerHTML = `<svg viewBox="0 0 340 170" role="img" aria-label="Circuito: pila de ${v} voltios, resistencia de ${r} ohmios y LED">
      <path id="ohm-loop" d="M40 120 V40 H300 V120 Z" fill="none" stroke="currentColor" stroke-width="3"/>
      ${i > 0 ? `<path d="M40 120 V40 H300 V120 Z" fill="none" stroke="#00dcf0" stroke-width="3" stroke-dasharray="6 14" class="apec-flow-dash" style="animation-duration:${flow}s"/>` : ''}
      <rect x="20" y="60" width="40" height="50" rx="5" fill="rgba(255,176,0,.25)" stroke="currentColor" stroke-width="2.5"/>
      <text x="40" y="91" text-anchor="middle" font-size="13" font-weight="800" fill="currentColor">${v} V</text>
      <rect x="130" y="28" width="80" height="24" rx="4" fill="${r === 0 ? 'rgba(255,255,255,.1)' : 'rgba(210,153,34,.5)'}" stroke="currentColor" stroke-width="2"/>
      <text x="170" y="45" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor">${r === 0 ? 'cable' : `${r} Ω`}</text>
      <g transform="translate(300 82)">
        ${lit ? `<circle r="${18 + 18 * bright}" fill="rgba(255,60,60,${0.15 + 0.35 * bright})"/>` : ''}
        <path d="M-13 -12 L13 -12 L0 12 Z" fill="${burnt ? '#333' : lit ? `rgba(255,${60 - 30 * bright},${60 - 30 * bright},${0.45 + 0.55 * bright})` : 'rgba(255,64,64,.25)'}" stroke="currentColor" stroke-width="2.5"/>
        <path d="M-13 14 H13" stroke="currentColor" stroke-width="3"/>
      </g>
      ${burnt ? '<text x="300" y="58" text-anchor="middle" font-size="22">💥</text>' : ''}
      <text x="300" y="150" text-anchor="middle" font-size="12" fill="currentColor">LED</text>
    </svg>`;
    goal1.innerHTML = `${tried.size >= minTries ? '✅' : '⬜'} Explorar: ${Math.min(tried.size, minTries)} de ${minTries} combinaciones`;
    goal1.hidden = minTries <= 1;
    goal2.hidden = Boolean(p.hideGoal);
    state.hidden = Boolean(p.hideGoal);
    goal2.innerHTML = `${v === goalV && i >= 10 && i <= 20 ? '✅' : '⬜'} Pila de ${goalV} V con el LED entre 10 y 20 mA`;
  };
  const voltBox = h('div', { class: 'apec-cl-opts', role: 'radiogroup', 'aria-label': 'Pila' });
  const drawVolts = () => voltBox.replaceChildren(...VOLTS.map((v, i) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(vi === i), class: `apec-pill ${vi === i ? 'on' : ''}`, onclick: () => { vi = i; drawVolts(); draw(); } }, `🔋 ${v} V`)));
  drawVolts();
  const rLabel = h('b', {});
  const slider = h('input', { type: 'range', min: '0', max: String(OHMS.length - 1), value: String(ri), 'aria-label': 'Resistencia', oninput: (e) => { ri = Number(e.target.value); rLabel.textContent = OHMS[ri] === 0 ? 'sin resistencia' : `${OHMS[ri]} Ω`; draw(); } });
  rLabel.textContent = `${OHMS[ri]} Ω`;
  draw();
  const check = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: () => {
    const i = currentFor(VOLTS[vi], OHMS[ri]);
    if (tried.size < minTries) { verdict(ctx, false, `Primero explora: prueba al menos ${minTries} combinaciones de pila y resistencia (llevas ${tried.size}).`); return; }
    if (VOLTS[vi] !== goalV) { verdict(ctx, false, `El reto es con la pila de ${goalV} V. Elígela y ajusta la resistencia.`); return; }
    verdict(ctx, i >= 10 && i <= 20, p.fail);
  } }, '✔ Comprobar');
  ctx.work.append(h('div', { class: 'apec-sim-grid2' },
    h('div', { class: 'apec-sim-col' }, svgBox, amp, formula, state),
    h('div', { class: 'apec-sim-col' },
      h('fieldset', { class: 'apec-fieldset' }, h('legend', {}, 'Pila'), voltBox),
      h('fieldset', { class: 'apec-fieldset' }, h('legend', {}, 'Resistencia: ', rLabel), slider),
      h('ul', { class: 'apec-mb-goals' }, goal1, goal2), h('div', { class: 'apec-sim-actions' }, check))));
}

/* ======================================================================
   CABLEADO LIBRE (esquema)
   ====================================================================== */
const TERMS = {
  'B+': { x: 60, y: 70, label: '+' }, 'B-': { x: 60, y: 210, label: '−' },
  S1: { x: 190, y: 40, label: '' }, S2: { x: 280, y: 40, label: '' },
  R1: { x: 380, y: 40, label: '' }, R2: { x: 500, y: 40, label: '' },
  LA: { x: 560, y: 120, label: 'ánodo (pata larga)' }, LK: { x: 560, y: 220, label: 'cátodo' },
};
export function renderWires(p, ctx, { verdict }) {
  let wires = ctx.done ? [['B+', 'S1'], ['S2', 'R1'], ['R2', 'LA'], ['LK', 'B-']] : [];
  let swClosed = true;
  let pick = null;
  let okClosed = false; let okOpen = false;
  const result = h('p', { class: 'apec-circuit-result', 'aria-live': 'polite' }, 'Toca dos puntos para tender un cable.');
  const box = h('div', { class: 'apec-circuit-svg apec-wires' });
  const solve = (closed) => solveCircuit({ links: wires, comps: [{ type: 'R', a: 'R1', b: 'R2' }, { type: 'LED', a: 'LA', b: 'LK' }, { type: 'SW', a: 'S1', b: 'S2', closed }], pos: 'B+', neg: 'B-' });
  const draw = (lit = null) => {
    const svg = svgEl('svg', { viewBox: '0 0 640 270', role: 'img', 'aria-label': `Esquema para cablear. Cables: ${wires.length}. Interruptor ${swClosed ? 'cerrado' : 'abierto'}.` });
    // componentes
    svg.innerHTML = `
      <rect x="35" y="90" width="50" height="100" rx="8" fill="rgba(255,176,0,.18)" stroke="currentColor" stroke-width="2.5"/>
      <text x="60" y="130" text-anchor="middle" font-size="26" font-weight="900" fill="#ffb000">+</text>
      <text x="60" y="170" text-anchor="middle" font-size="26" font-weight="900" fill="#ffb000">−</text>
      <text x="60" y="250" text-anchor="middle" font-size="12" fill="currentColor">Pila 3 V</text>
      <path d="M60 90 V78 M60 190 V202" stroke="currentColor" stroke-width="3"/>
      <path d="M190 40 ${swClosed ? 'L280 40' : 'L268 14'}" stroke="currentColor" stroke-width="4" stroke-linecap="round" class="apec-sw-lever"/>
      <text x="235" y="72" text-anchor="middle" font-size="12" fill="currentColor">Interruptor (${swClosed ? 'cerrado' : 'abierto'})</text>
      <path d="M380 40 h14 l8 -12 l12 24 l12 -24 l12 24 l12 -24 l12 24 l8 -12 h10" fill="none" stroke="currentColor" stroke-width="3"/>
      <text x="440" y="74" text-anchor="middle" font-size="12" fill="currentColor">Resistencia 220 Ω</text>
      <g transform="translate(560 170)">
        ${lit === 'on' ? '<circle r="36" fill="rgba(255,60,60,.4)"/>' : ''}
        <path d="M-16 -22 L16 -22 L0 6 Z" fill="${lit === 'on' ? '#ff4040' : lit === 'burnt' ? '#333' : 'rgba(255,64,64,.3)'}" stroke="currentColor" stroke-width="2.5"/>
        <path d="M-16 8 H16" stroke="currentColor" stroke-width="3"/>
        <path d="M0 -22 V-50 M0 8 V50" stroke="currentColor" stroke-width="3"/>
      </g>
      ${lit === 'burnt' ? '<text x="600" y="150" font-size="24">💥</text>' : ''}
      ${lit === 'short' ? '<text x="100" y="140" font-size="24">🔥</text>' : ''}
      <text x="560" y="262" text-anchor="middle" font-size="12" fill="currentColor">LED</text>`;
    // cables
    wires.forEach(([a, b], i) => {
      const A = TERMS[a]; const B = TERMS[b];
      const midY = Math.min(A.y, B.y) - 0;
      const path = svgEl('path', { d: `M${A.x} ${A.y} C ${A.x} ${midY + 60}, ${B.x} ${midY + 60}, ${B.x} ${B.y}`, class: 'apec-wire', tabindex: '0', role: 'button', 'aria-label': `Cable de ${a} a ${b}. Toca para quitarlo.` });
      const remove = () => { wires.splice(i, 1); result.textContent = 'Quitaste un cable.'; draw(); };
      path.addEventListener('click', remove);
      path.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); remove(); } });
      svg.append(path);
    });
    // terminales
    for (const [id, t] of Object.entries(TERMS)) {
      const g = svgEl('g', { class: `apec-term ${pick === id ? 'sel' : ''}`, tabindex: '0', role: 'button', 'aria-label': `Punto ${id === 'B+' ? 'positivo de la pila' : id === 'B-' ? 'negativo de la pila' : id.startsWith('S') ? 'del interruptor' : id.startsWith('R') ? 'de la resistencia' : t.label}` });
      g.append(svgEl('circle', { cx: t.x, cy: t.y, r: 26, class: 'apec-term-hit' }));
      g.append(svgEl('circle', { cx: t.x, cy: t.y, r: 12, class: 'apec-term-dot' }));
      if (t.label && id.startsWith('L')) { const tx = svgEl('text', { x: t.x - 20, y: t.y + 4, 'font-size': 12, fill: 'currentColor', 'text-anchor': 'end' }); tx.textContent = t.label; g.append(tx); }
      const act = () => {
        if (!pick) { pick = id; result.textContent = 'Ahora toca el otro punto del cable.'; draw(); return; }
        if (pick === id) { pick = null; draw(); return; }
        if (!wires.some(([a, b]) => (a === pick && b === id) || (a === id && b === pick))) wires.push([pick, id]);
        pick = null; okClosed = false; okOpen = false;
        result.textContent = `Cables: ${wires.length}. Cuando termines, toca ⚡ Probar.`;
        draw();
      };
      g.addEventListener('click', act);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
      svg.append(g);
    }
    // el interruptor también se puede tocar
    const hit = svgEl('rect', { x: 200, y: 10, width: 70, height: 36, fill: 'transparent', style: 'cursor:pointer' });
    hit.addEventListener('click', () => toggleSw());
    svg.append(hit);
    box.replaceChildren(svg);
  };
  const swBtn = h('button', { type: 'button', class: 'sqlc-btn' });
  const setSwLabel = () => { swBtn.textContent = swClosed ? '🔘 Abrir interruptor' : '🔘 Cerrar interruptor'; };
  const toggleSw = () => { swClosed = !swClosed; setSwLabel(); draw(); result.textContent = `Interruptor ${swClosed ? 'cerrado' : 'abierto'}. Toca ⚡ Probar.`; };
  swBtn.addEventListener('click', toggleSw);
  setSwLabel();
  const test = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: () => {
    const r = solve(swClosed);
    draw(r.status);
    result.textContent = r.message;
    if (r.status === 'on' && swClosed) okClosed = true;
    if (swClosed && r.status !== 'on') { verdict(ctx, false, p.fail); okClosed = false; return; }
    if (!swClosed) {
      const closed = solve(true);
      if (closed.status === 'on' && r.status === 'open') okOpen = true;
      else if (r.status === 'on') { result.textContent = '⚠️ El LED sigue prendido con el interruptor abierto: el interruptor no está en el camino de la corriente.'; verdict(ctx, false, 'El interruptor tiene que estar en el camino de la corriente, para poder cortarla.'); return; }
    }
    if (okClosed && okOpen) { verdict(ctx, true, ''); return; }
    if (okClosed) result.textContent += ' Ahora abre el interruptor y prueba de nuevo: el LED se tiene que apagar.';
    else if (okOpen) result.textContent += ' Ahora cierra el interruptor y prueba de nuevo.';
  } }, '⚡ Probar');
  const clear = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-ghost', onclick: () => { wires = []; pick = null; okClosed = okOpen = false; result.textContent = 'Sin cables.'; draw(); } }, 'Quitar todos los cables');
  draw(ctx.done ? 'on' : null);
  ctx.work.append(box, result, h('div', { class: 'apec-row' }, test, swBtn, clear));
}

/* ======================================================================
   CONECTAR A LA PLACA (LED y sensor externo: polos, energía y tierra)
   ====================================================================== */
const PADS = { P0: 110, P1: 210, P2: 310, '3V': 420, GND: 530 };
const LEDS = {
  led: { name: 'LED rojo', color: '#ff4040', dim: 'rgba(255,64,64,.3)', x: 150, pin: 'P0', res: '100', plus: 'L+', minus: 'L-' },
  led2: { name: 'LED verde', color: '#2ee66b', dim: 'rgba(46,230,107,.28)', x: 380, pin: 'P1', res: '10', plus: 'V+', minus: 'V-' },
};
const PART_TERMS = {
  'L+': { x: 140, y: 170, part: 'led', label: '+ pata larga', color: '#e5484d', anchor: 'end', lx: -12 },
  'L-': { x: 178, y: 158, part: 'led', label: '− pata corta', color: '#9aa7b4', anchor: 'start', lx: 12 },
  'V+': { x: 370, y: 170, part: 'led2', label: '+ pata larga', color: '#e5484d', anchor: 'end', lx: -12 },
  'V-': { x: 408, y: 158, part: 'led2', label: '− pata corta', color: '#9aa7b4', anchor: 'start', lx: 12 },
};
const RES_NAME = { 10: '10 Ω', 100: '100 Ω', '10k': '10 kΩ' };

/** Revisa las conexiones a la placa. wires: [[pata, pin]] · parts: ['led'] o ['led','led2'] · res: { led: '100', led2: '10' } */
export function checkPinWiring(wires, parts, power, res = {}, pinMap = null) {
  const at = (t) => [...new Set(wires.filter(([a]) => a === t).map(([, b]) => b))];
  for (const k of parts) {
    const L = { ...LEDS[k], pin: pinMap?.[k] || LEDS[k].pin };
    for (const t of [L.plus, L.minus]) if (at(t).length > 1) return { ok: false, msg: `Una pata del ${L.name} tiene dos cables a lugares distintos. Cada pata va a un solo lugar.` };
    const a = at(L.plus)[0] || null; const c = at(L.minus)[0] || null;
    if (!a || !c) return { ok: false, msg: `Al ${L.name} le falta un cable en la ${!a ? 'pata larga (+)' : 'pata corta (−)'}.` };
    if (a === c) return { ok: false, msg: `Las dos patas del ${L.name} están en el mismo lugar: la corriente no pasa por el LED.` };
    if (a === 'GND' && c !== 'GND') return { ok: false, msg: `El ${L.name} está al revés: la pata larga (+) va al pin ${L.pin} y la pata corta (−) a GND.` };
    if (c !== 'GND') return { ok: false, msg: `La pata corta (−) del ${L.name} tiene que ir a la tierra: GND.` };
    if (a === '3V') return { ok: false, msg: `Así el ${L.name} queda prendido siempre: está conectado directo a 3V y el programa no lo puede manejar. Conecta la pata larga al pin ${L.pin}.` };
    if (a !== L.pin) return { ok: false, msg: `El programa maneja el ${L.name} desde el pin ${L.pin}: conecta ahí su pata larga (+).` };
    const r = res[k];
    if (!r) return { ok: false, msg: `Falta elegir la resistencia del ${L.name}.` };
    if (r !== L.res) {
      if (r === '10k') return { ok: false, msg: `Con 10 kΩ casi no pasa corriente y el ${L.name} apenas se ve. El kit indica ${RES_NAME[L.res]} (10 kΩ es para el LDR).` };
      return { ok: false, msg: k === 'led' ? 'Para un LED rojo el kit indica una resistencia de 100 Ω. La de 10 Ω es para los LED verde y azul: con el rojo pasa demasiada corriente.' : 'Para un LED verde el kit indica una resistencia de 10 Ω (la de 100 Ω es para el rojo): con 100 Ω el verde brilla muy poco.' };
    }
  }
  if (!power) return { ok: false, msg: 'Las conexiones están bien, pero la placa no tiene energía. Conecta el USB (o la pila) para darle energía.' };
  return { ok: true, msg: parts.includes('led2') ? `✔ ¡Funciona! Rojo en ${pinMap?.led || 'P0'} con 100 Ω, verde en ${pinMap?.led2 || 'P1'} con 10 Ω y las dos patas cortas comparten el GND (tierra común).` : '✔ LED bien conectado: resistencia de 100 Ω, pata larga en P0, pata corta en GND. ¡Y la placa tiene energía!' };
}

export function renderPinwire(p, ctx, { verdict, saveCode, loadCode }) {
  if (p.editable) { renderPinwireProgram(p, ctx, { verdict, saveCode, loadCode }); return; }
  const parts = p.parts;
  const solved = { led: [['L+', 'P0'], ['L-', 'GND']], led2: [['V+', 'P1'], ['V-', 'GND']] };
  let wires = ctx.done ? parts.flatMap((k) => solved[k]) : [];
  let power = Boolean(ctx.done);
  let pick = null;
  const res = ctx.done ? Object.fromEntries(parts.map((k) => [k, LEDS[k].res])) : {};
  let phase = false;
  let timer = null;
  let passed = Boolean(ctx.done);
  const box = h('div', { class: 'apec-circuit-svg apec-wires apec-pinwire' });
  const result = h('p', { class: 'apec-circuit-result', 'aria-live': 'polite' }, 'Toca una pata del LED y después el pin de la placa donde va.');
  const status = () => checkPinWiring(wires, parts, power, res);
  const lit = (k) => {
    const st = status();
    if (!st.ok) return power && st.msg.includes('directo a 3V') && st.msg.includes(LEDS[k].name);
    if (p.program === 'semaforo') return k === 'led' ? phase : !phase;
    return phase;
  };
  const draw = () => {
    const svg = svgEl('svg', { viewBox: '0 0 640 350', role: 'img', 'aria-label': `Conexiones: ${wires.map(([a, b]) => `${LEDS[PART_TERMS[a].part].name} ${PART_TERMS[a].label} a ${b}`).join(', ') || 'ninguna'}. Placa ${power ? 'con' : 'sin'} energía.` });
    const ledSvg = (k) => {
      const L = LEDS[k]; const on = lit(k); const r = res[k];
      return `<g transform="translate(${L.x} 60)">
        ${on ? `<circle cx="0" cy="10" r="44" fill="${L.color}" opacity=".35"/>` : ''}
        <path d="M-22 40 V8 a22 22 0 0 1 44 0 V40 Z" fill="${on ? L.color : L.dim}" stroke="currentColor" stroke-width="2.5"/>
        <rect x="-27" y="38" width="54" height="8" rx="2" fill="${L.dim}" stroke="currentColor" stroke-width="2"/>
        <path d="M-10 46 V110 M28 46 V98" stroke="rgb(160,165,175)" stroke-width="4"/>
        ${r ? `<rect x="-17" y="62" width="14" height="30" rx="5" fill="rgb(222,196,140)" stroke="rgb(120,90,40)" stroke-width="1.5"/><path d="M-17 70 h14 M-17 77 h14 M-17 84 h14" stroke="${r === '100' ? 'rgb(140,70,20)' : r === '10' ? 'rgb(20,20,20)' : 'rgb(200,30,30)'}" stroke-width="2"/><text x="-24" y="82" font-size="11" text-anchor="end" fill="currentColor">${RES_NAME[r]}</text>` : ''}
        <text x="0" y="-22" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor">${L.name}</text>
      </g>`;
    };
    svg.innerHTML = `
      <rect x="40" y="246" width="560" height="96" rx="16" fill="rgb(28,30,38)" stroke="rgb(10,12,16)" stroke-width="3"/>
      <text x="320" y="272" text-anchor="middle" font-size="13" font-weight="800" fill="rgb(200,205,215)">micro:bit</text>
      <g transform="translate(62 262)">${power ? '<text font-size="20">🔌</text><text x="26" y="-2" font-size="11" fill="rgb(126,231,135)">USB</text>' : '<text font-size="11" y="4" fill="rgb(150,150,160)">sin energía</text>'}</g>
      ${parts.map(ledSvg).join('')}`;
    for (const [name, x] of Object.entries(PADS)) {
      const g = svgEl('g', { class: `apec-term apec-pad ${pick?.id === name ? 'sel' : ''}`, tabindex: '0', role: 'button', 'aria-label': `Conector ${name} de la placa` });
      g.append(svgEl('rect', { x: x - 30, y: 292, width: 60, height: 44, rx: 6, class: 'apec-pad-rect' }));
      const t = svgEl('text', { x, y: 320, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 900, class: 'apec-pad-text' }); t.textContent = name; g.append(t);
      const act = () => onPick(name, 'pad');
      g.addEventListener('click', act);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
      svg.append(g);
    }
    wires.forEach(([term, pad], i) => {
      const A = PART_TERMS[term]; const x2 = PADS[pad];
      const path = svgEl('path', { d: `M${A.x} ${A.y} C ${A.x} ${A.y + 80}, ${x2} 200, ${x2} 294`, class: 'apec-wire', style: `stroke:${A.color}`, tabindex: '0', role: 'button', 'aria-label': `Cable de ${LEDS[A.part].name} ${A.label} a ${pad}. Toca para quitarlo.` });
      const remove = () => { wires.splice(i, 1); result.textContent = 'Quitaste un cable.'; draw(); };
      path.addEventListener('click', remove);
      path.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); remove(); } });
      svg.append(path);
    });
    for (const [id, t] of Object.entries(PART_TERMS)) {
      if (!parts.includes(t.part)) continue;
      const g = svgEl('g', { class: `apec-term ${pick?.id === id ? 'sel' : ''}`, tabindex: '0', role: 'button', 'aria-label': `${LEDS[t.part].name}: ${t.label}` });
      g.append(svgEl('circle', { cx: t.x, cy: t.y, r: 24, class: 'apec-term-hit' }));
      g.append(svgEl('circle', { cx: t.x, cy: t.y, r: 11, class: 'apec-term-dot', style: `fill:${t.color}` }));
      const tx = svgEl('text', { x: t.x + t.lx, y: t.y + 4, 'font-size': 12, fill: 'currentColor', 'text-anchor': t.anchor, 'font-weight': 700 });
      tx.textContent = t.label; g.append(tx);
      const act = () => onPick(id, 'term');
      g.addEventListener('click', act);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
      svg.append(g);
    }
    box.replaceChildren(svg);
  };
  const onPick = (id, kind) => {
    if (!pick) { pick = { id, kind }; result.textContent = kind === 'pad' ? `Elegiste ${id}. Ahora toca la pata del LED.` : 'Ahora toca el pin de la placa (P0, P1, P2, 3V o GND).'; draw(); return; }
    if (pick.kind === kind) { pick = pick.id === id ? null : { id, kind }; draw(); return; }
    const term = kind === 'term' ? id : pick.id; const pad = kind === 'pad' ? id : pick.id;
    wires = wires.filter(([t]) => t !== term);
    wires.push([term, pad]);
    pick = null;
    result.textContent = `Conectaste la ${PART_TERMS[term].label} del ${LEDS[PART_TERMS[term].part].name} a ${pad}.`;
    draw();
  };
  const resCtls = parts.map((k) => {
    const L = LEDS[k];
    const boxR = h('div', { class: 'apec-cl-opts', role: 'radiogroup', 'aria-label': `Resistencia para el ${L.name}` });
    const drawR = () => boxR.replaceChildren(...[['10', '10 Ω'], ['100', '100 Ω'], ['10k', '10 kΩ']].map(([v, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(res[k] === v), class: `apec-pill ${res[k] === v ? 'on' : ''}`, onclick: () => { res[k] = v; drawR(); draw(); } }, l)));
    drawR();
    return h('fieldset', { class: 'apec-fieldset' }, h('legend', {}, `〰️ Resistencia del ${L.name}`), boxR);
  });
  const powerBtn = h('button', { type: 'button', class: 'sqlc-btn' });
  const setPowerLabel = () => { powerBtn.textContent = power ? '🔌 Desconectar energía' : '🔌 Dar energía (USB)'; powerBtn.classList.toggle('sqlc-btn-run', !power); };
  powerBtn.addEventListener('click', () => { power = !power; setPowerLabel(); draw(); });
  setPowerLabel();
  const test = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: () => {
    const st = status();
    result.textContent = p.grade ? (st.ok ? '✔ ¡El circuito funciona!' : '✖ Todavía no funciona como pide el programa.') : st.msg;
    draw();
    if (p.grade) { verdict(ctx, null, '', { wires: wires.map((w) => [...w]), power, res: { ...res }, ok: st.ok }); return; }
    if (!st.ok) { verdict(ctx, false, st.msg); return; }
    if (!passed) { passed = true; verdict(ctx, true, ''); }
  } }, '⚡ Probar conexiones');
  const clear = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-ghost', onclick: () => { wires = []; pick = null; result.textContent = 'Sin cables.'; draw(); } }, 'Quitar cables');
  timer = setInterval(() => { phase = !phase; if (status().ok) draw(); }, p.program === 'semaforo' ? 1000 : 500);
  ctx.onLeave(() => clearInterval(timer));
  draw();
  const progView = p.programBlocks ? blocksView(p.programBlocks, ctx, undefined, '📄 Programa que ya tiene la placa') : h('div', { class: 'apec-codeview' }, h('pre', { class: 'apec-code' }, p.programText || ''));
  progView.classList.add('apec-pinwire-prog');
  ctx.work.append(h('div', { class: 'apec-sim-grid2' },
    h('div', { class: 'apec-sim-col' }, box, h('div', { class: 'apec-sim-actions' }, powerBtn, test, clear), result),
    h('div', { class: 'apec-sim-col' }, ...resCtls, progView)));
}


/** Semáforo de la prueba: el estudiante arma el circuito Y programa los LED con bloques. Los LED se prenden según su circuito y su programa. */
function renderPinwireProgram(p, ctx, { verdict, saveCode, loadCode }) {
  const parts = p.parts;
  const pinMap = p.pinMap || {};
  let wires = [];
  let power = false;
  let pick = null;
  const res = {};
  let sim = null;
  const box = h('div', { class: 'apec-circuit-svg apec-wires apec-pinwire' });
  const result = h('p', { class: 'apec-circuit-result', 'aria-live': 'polite' }, 'Toca una pata del LED y después el pin de la placa donde va.');
  const log = h('div', { class: 'apec-console apec-console-sm', 'aria-live': 'polite' }, h('div', { class: 'apec-console-hint' }, 'Toca ▶ Cargar en la placa para ver tu programa funcionando.'));
  const at = (t) => [...new Set(wires.filter(([a]) => a === t).map(([, b]) => b))];
  const lit = (k) => {
    if (!power) return false;
    const L = LEDS[k]; const plus = at(L.plus); const minus = at(L.minus);
    if (plus.length !== 1 || minus.length !== 1 || minus[0] !== 'GND' || !res[k]) return false;
    if (plus[0] === '3V') return true;
    return Boolean(sim && sim.pins[plus[0]]);
  };
  const draw = () => {
    const svg = svgEl('svg', { viewBox: '0 0 640 350', role: 'img', 'aria-label': `Conexiones: ${wires.map(([a, b]) => `${LEDS[PART_TERMS[a].part].name} ${PART_TERMS[a].label} a ${b}`).join(', ') || 'ninguna'}. Placa ${power ? 'con' : 'sin'} energía.` });
    const ledSvg = (k) => {
      const L = LEDS[k]; const on = lit(k); const r = res[k];
      return `<g transform="translate(${L.x} 60)">
        ${on ? `<circle cx="0" cy="10" r="44" fill="${L.color}" opacity=".35"/>` : ''}
        <path d="M-22 40 V8 a22 22 0 0 1 44 0 V40 Z" fill="${on ? L.color : L.dim}" stroke="currentColor" stroke-width="2.5"/>
        <rect x="-27" y="38" width="54" height="8" rx="2" fill="${L.dim}" stroke="currentColor" stroke-width="2"/>
        <path d="M-10 46 V110 M28 46 V98" stroke="rgb(160,165,175)" stroke-width="4"/>
        ${r ? `<rect x="-17" y="62" width="14" height="30" rx="5" fill="rgb(222,196,140)" stroke="rgb(120,90,40)" stroke-width="1.5"/><path d="M-17 70 h14 M-17 77 h14 M-17 84 h14" stroke="${r === '100' ? 'rgb(140,70,20)' : r === '10' ? 'rgb(20,20,20)' : 'rgb(200,30,30)'}" stroke-width="2"/><text x="-24" y="82" font-size="11" text-anchor="end" fill="currentColor">${RES_NAME[r]}</text>` : ''}
        <text x="0" y="-22" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor">${L.name} → ${pinMap[k] || L.pin}</text>
      </g>`;
    };
    svg.innerHTML = `
      <rect x="40" y="246" width="560" height="96" rx="16" fill="rgb(28,30,38)" stroke="rgb(10,12,16)" stroke-width="3"/>
      <text x="320" y="272" text-anchor="middle" font-size="13" font-weight="800" fill="rgb(200,205,215)">micro:bit</text>
      <g transform="translate(62 262)">${power ? '<text font-size="20">🔌</text><text x="26" y="-2" font-size="11" fill="rgb(126,231,135)">USB</text>' : '<text font-size="11" y="4" fill="rgb(150,150,160)">sin energía</text>'}</g>
      ${parts.map(ledSvg).join('')}`;
    for (const [name, x] of Object.entries(PADS)) {
      const on = sim && name in sim.pins && sim.pins[name];
      const g = svgEl('g', { class: `apec-term apec-pad ${pick?.id === name ? 'sel' : ''}`, tabindex: '0', role: 'button', 'aria-label': `Conector ${name} de la placa${on ? ', encendido' : ''}` });
      g.append(svgEl('rect', { x: x - 30, y: 292, width: 60, height: 44, rx: 6, class: 'apec-pad-rect' }));
      const t = svgEl('text', { x, y: 320, 'text-anchor': 'middle', 'font-size': 14, 'font-weight': 900, class: 'apec-pad-text' }); t.textContent = name; g.append(t);
      if (on && power) g.append(svgEl('circle', { cx: x + 22, cy: 300, r: 4, fill: 'rgb(126,231,135)' }));
      const act = () => onPick(name, 'pad');
      g.addEventListener('click', act);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
      svg.append(g);
    }
    wires.forEach(([term, pad], i) => {
      const A = PART_TERMS[term]; const x2 = PADS[pad];
      const path = svgEl('path', { d: `M${A.x} ${A.y} C ${A.x} ${A.y + 80}, ${x2} 200, ${x2} 294`, class: 'apec-wire', style: `stroke:${A.color}`, tabindex: '0', role: 'button', 'aria-label': `Cable de ${LEDS[A.part].name} ${A.label} a ${pad}. Toca para quitarlo.` });
      const remove = () => { wires.splice(i, 1); result.textContent = 'Quitaste un cable.'; draw(); };
      path.addEventListener('click', remove);
      path.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); remove(); } });
      svg.append(path);
    });
    for (const [id, t] of Object.entries(PART_TERMS)) {
      if (!parts.includes(t.part)) continue;
      const g = svgEl('g', { class: `apec-term ${pick?.id === id ? 'sel' : ''}`, tabindex: '0', role: 'button', 'aria-label': `${LEDS[t.part].name}: ${t.label}` });
      g.append(svgEl('circle', { cx: t.x, cy: t.y, r: 24, class: 'apec-term-hit' }));
      g.append(svgEl('circle', { cx: t.x, cy: t.y, r: 11, class: 'apec-term-dot', style: `fill:${t.color}` }));
      const tx = svgEl('text', { x: t.x + t.lx, y: t.y + 4, 'font-size': 12, fill: 'currentColor', 'text-anchor': t.anchor, 'font-weight': 700 });
      tx.textContent = t.label; g.append(tx);
      const act = () => onPick(id, 'term');
      g.addEventListener('click', act);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
      svg.append(g);
    }
    box.replaceChildren(svg);
  };
  const onPick = (id, kind) => {
    if (!pick) { pick = { id, kind }; result.textContent = kind === 'pad' ? `Elegiste ${id}. Ahora toca la pata del LED.` : 'Ahora toca el pin de la placa (P0, P1, P2, 3V o GND).'; draw(); return; }
    if (pick.kind === kind) { pick = pick.id === id ? null : { id, kind }; draw(); return; }
    const term = kind === 'term' ? id : pick.id; const pad = kind === 'pad' ? id : pick.id;
    wires = wires.filter(([t]) => t !== term);
    wires.push([term, pad]);
    pick = null;
    result.textContent = `Conectaste la ${PART_TERMS[term].label} del ${LEDS[PART_TERMS[term].part].name} a ${pad}.`;
    draw();
  };
  const resCtls = parts.map((k) => {
    const L = LEDS[k];
    const boxR = h('div', { class: 'apec-cl-opts', role: 'radiogroup', 'aria-label': `Resistencia para el ${L.name}` });
    const drawR = () => boxR.replaceChildren(...[['10', '10 Ω'], ['100', '100 Ω'], ['10k', '10 kΩ']].map(([v, l]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(res[k] === v), class: `apec-pill ${res[k] === v ? 'on' : ''}`, onclick: () => { res[k] = v; drawR(); draw(); } }, l)));
    drawR();
    return h('fieldset', { class: 'apec-fieldset' }, h('legend', {}, `〰️ ${L.name}`), boxR);
  });
  const powerBtn = h('button', { type: 'button', class: 'sqlc-btn' });
  const setPowerLabel = () => { powerBtn.textContent = power ? '🔌 Desconectar energía' : '🔌 Dar energía (USB)'; powerBtn.classList.toggle('sqlc-btn-run', !power); };
  powerBtn.addEventListener('click', () => { power = !power; setPowerLabel(); draw(); });
  setPowerLabel();
  const clear = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-ghost', onclick: () => { wires = []; pick = null; result.textContent = 'Sin cables.'; draw(); } }, 'Quitar cables');

  // ---- bloques ----
  let area = null;
  const holder = h('div', { class: 'apec-blockly apex-blockly-sm', 'aria-label': 'Área de bloques. Arrastra bloques desde las categorías de la izquierda.' }, h('p', { class: 'apec-muted apec-blockly-loading' }, 'Cargando los bloques…'));
  const pyView = h('pre', { class: 'apec-code apec-blocks-py', hidden: true });
  let state = p.blockStarter || null;
  try { const saved = loadCode(p.id); if (saved) state = JSON.parse(saved); } catch { /* bloques viejos */ }
  const refreshPy = () => { if (area) pyView.textContent = blocksToPython(area.save()).code; };
  createWorkspace(holder, { state, only: p.toolbox || null, onChange: () => { if (area) { saveCode(p.id, JSON.stringify(area.save())); refreshPy(); } } })
    .then((a) => { area = a; holder.querySelector('.apec-blockly-loading')?.remove(); refreshPy(); a.resize(); })
    .catch(() => { holder.replaceChildren(h('p', { class: 'apec-feedback fail' }, 'No se pudieron cargar los bloques. Recarga la página.')); });
  const ro = new ResizeObserver(() => area?.resize());
  ro.observe(holder);
  const getCode = () => (area ? blocksToPython(area.save()).code : '');
  const showErr = (err) => { log.querySelector('.apec-console-hint')?.remove(); log.append(h('pre', { class: 'apec-con-err' }, err.toPython?.() || String(err))); if (err.hint) log.append(h('div', { class: 'apec-con-hint' }, `💡 ${err.hint}`)); };
  const start = async () => {
    sim?.stop();
    log.replaceChildren();
    const code = getCode();
    if (!codeWithoutComments(code).trim()) { log.append(h('div', { class: 'apec-console-hint' }, 'Todavía no hay bloques adentro de «para siempre».')); return; }
    sim = new MicrobitSim({ realtime: true, onChange: () => draw(), onLog: (t, err) => { if (err) showErr(err); } });
    const ok = await sim.load(code);
    if (ok) { sim.startForever(); log.append(h('div', { class: 'apec-con-sep ok' }, power ? '▶ programa cargado en la placa' : '▶ programa cargado · la placa no tiene energía: los LED no se van a prender')); }
    draw();
  };
  const runBtn = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-run', onclick: start }, '▶ Cargar en la placa');
  const stopBtn = h('button', { type: 'button', class: 'sqlc-btn', onclick: () => { sim?.stop(); sim = null; draw(); } }, '■ Apagar');
  const pyBtn = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-ghost', onclick: (e) => { pyView.hidden = !pyView.hidden; e.currentTarget.textContent = pyView.hidden ? '🐍 Ver en Python' : '🐍 Ocultar Python'; } }, '🐍 Ver en Python');
  const check = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: () => {
    const code = getCode();
    if (!codeWithoutComments(code).trim()) { verdict(ctx, false, 'Todavía no programaste el semáforo (no se cuenta como intento).'); return; }
    if (!wires.length) { verdict(ctx, false, 'Todavía no conectaste los LED (no se cuenta como intento).'); return; }
    const st = checkPinWiring(wires, parts, power, res, pinMap);
    verdict(ctx, null, '', { wires: wires.map((w) => [...w]), power, res: { ...res }, ok: st.ok, code });
  } }, '✔ Comprobar');
  ctx.onLeave(() => { sim?.stop(); ro.disconnect(); area?.dispose(); });
  draw();
  ctx.work.append(h('div', { class: 'apec-sim-grid2 apex-semaforo' },
    h('div', { class: 'apec-sim-col' }, box, h('div', { class: 'apec-sim-actions' }, powerBtn, clear), result, h('div', { class: 'apex-res-row' }, ...resCtls)),
    h('div', { class: 'apec-sim-col' },
      h('div', { class: 'apec-ide' }, h('div', { class: 'apec-ide-title' }, h('span', {}, '🧩 Programa del semáforo (bloques)'), h('span', { class: 'apec-ide-keys' }, 'Básico · Pines · Bucles')), holder,
        h('div', { class: 'apec-toolbar' }, runBtn, stopBtn, pyBtn, check), pyView, log))));
}

/* ======================================================================
   ENTRENAR UN MODELO DE IA
   ====================================================================== */
export function renderMltrain(p, ctx, { verdict, saveCode, loadCode, onPaste }) {
  /* Estudio de IA (estilo moderno): Datos → Entrenar → Probar. Misma lógica y misma corrección que antes. */
  const assign = {};
  const reserve = p.reserve || {};
  const all = [...p.pool, ...Object.values(reserve).flat()];
  const visible = new Set(p.pool.map((it) => it.id));
  const requests = [];
  for (const [c, ids] of Object.entries(p.preset || {})) ids.forEach((id) => { assign[id] = Number(c); });
  if (ctx.done) all.forEach((it) => { visible.add(it.id); if (it.cat !== null && it.cat !== undefined) assign[it.id] = it.cat; });
  const shown = () => all.filter((it) => visible.has(it.id));
  const counts = () => p.classes.map((_, ci) => shown().filter((it) => assign[it.id] === ci).length);
  const biased = () => { const c = counts(); const mn = Math.min(...c); const mx = Math.max(...c); return mn === 0 || mx / mn >= 2; };
  const tone = (ci) => `mlx-c${ci % 4}`;
  let model = null;
  let stale = true;
  let tested = false;
  let selected = null;

  /* ---- pasos ---- */
  const stepper = h('ol', { class: 'mlx-steps', 'aria-label': 'Pasos del entrenamiento' });
  const drawSteps = () => {
    const c = counts();
    const st = [
      ['Datos', c.every((x) => x > 0) && !shown().some((it) => assign[it.id] === undefined)],
      ['Balance', !biased()],
      ['Entrenar', Boolean(model) && !stale],
      ['Probar', tested && Boolean(model) && !stale],
    ];
    const active = st.findIndex(([, ok]) => !ok);
    stepper.replaceChildren(...st.map(([name, ok], i) => h('li', { class: `mlx-step ${ok ? 'done' : ''} ${i === active ? 'now' : ''}` },
      h('span', { class: 'mlx-step-dot', 'aria-hidden': 'true' }, ok ? '✓' : String(i + 1)), h('span', {}, name))));
  };

  /* ---- columna 1: datos ---- */
  const trainMsg = h('p', { class: 'mlx-msg', 'aria-live': 'polite' }, 'Todavía no entrenaste el modelo.');
  const markStale = () => { if (model) { stale = true; trainMsg.textContent = '⚠️ Cambiaste los ejemplos: vuelve a entrenar el modelo.'; trainCard.classList.add('stale'); } };
  const poolBox = h('div', { class: 'mlx-card mlx-pool' });
  const classBox = h('div', { class: 'mlx-classes' });
  const request = (ci) => {
    const cl = p.classes[ci];
    const next = (reserve[ci] || []).filter((it) => !visible.has(it.id)).slice(0, 2);
    next.forEach((it) => visible.add(it.id));
    requests.push(ci);
    const c = counts();
    trainMsg.textContent = c[ci] >= Math.max(...c)
      ? `📷 Llegaron ${next.length} fotos de ${cl.name.toLowerCase()}. Ojo: ya tenías más fotos de ${cl.name.toLowerCase()} que de las otras clases; si las agregas, el sesgo aumenta.`
      : `📷 Llegaron ${next.length} fotos de ${cl.name.toLowerCase()}. Están en «Sin etiquetar»: etiquétalas y vuelve a entrenar.`;
    draw();
  };
  const drawData = () => {
    const pending = shown().filter((it) => assign[it.id] === undefined);
    poolBox.hidden = !pending.length;
    poolBox.replaceChildren(
      h('div', { class: 'mlx-card-head' }, h('span', { class: 'mlx-title' }, '📥 Sin etiquetar'), h('span', { class: 'mlx-badge warn' }, String(pending.length))),
      h('p', { class: 'mlx-hint' }, 'Elige a qué clase pertenece cada foto.'),
      h('div', { class: 'mlx-pending' }, pending.map((it) => h('div', { class: 'mlx-pend' },
        h('span', { class: 'mlx-thumb big', 'aria-hidden': 'true' }, it.emoji), h('span', { class: 'mlx-pend-name' }, it.name),
        h('div', { class: 'mlx-pend-actions' }, p.classes.map((c, ci) => h('button', { type: 'button', class: `mlx-assign ${tone(ci)}`, 'aria-label': `Etiquetar ${it.name} como ${c.name}`, onclick: () => { assign[it.id] = ci; markStale(); draw(); } }, `${c.icon} ${c.name}`)))))));
    classBox.replaceChildren(...p.classes.map((c, ci) => {
      const items = shown().filter((it) => assign[it.id] === ci);
      const left = p.reserve ? (reserve[ci] || []).filter((it) => !visible.has(it.id)).length : 0;
      return h('div', { class: `mlx-card mlx-class ${tone(ci)}` },
        h('div', { class: 'mlx-card-head' }, h('span', { class: 'mlx-title' }, h('span', { class: 'mlx-swatch', 'aria-hidden': 'true' }), `${c.icon} ${c.name}`),
          h('span', { class: 'mlx-badge' }, `${items.length} foto${items.length === 1 ? '' : 's'}`)),
        items.length
          ? h('div', { class: 'mlx-grid' }, items.map((it) => h('button', { type: 'button', class: 'mlx-sample', title: `${it.name} · tocar para quitar`, 'aria-label': `Quitar ${it.name} de ${c.name}`, onclick: () => { delete assign[it.id]; markStale(); draw(); } },
            h('span', { class: 'mlx-thumb', 'aria-hidden': 'true' }, it.emoji), h('span', { class: 'mlx-sample-name' }, it.name), h('span', { class: 'mlx-x', 'aria-hidden': 'true' }, '✕'))))
          : h('p', { class: 'mlx-empty' }, 'Sin fotos todavía.'),
        p.reserve ? h('button', { type: 'button', class: 'mlx-request', disabled: left ? null : true, onclick: () => request(ci) },
          h('span', { 'aria-hidden': 'true' }, '📷'), ` Pedir fotos de ${c.name.toLowerCase()}`, h('span', { class: 'mlx-left' }, left ? `quedan ${left}` : 'no quedan')) : null);
    }));
  };

  /* ---- columna 2: balance y entrenamiento ---- */
  const balanceBox = h('div', { class: 'mlx-card mlx-balance', 'aria-live': 'polite' });
  const drawBalance = () => {
    const c = counts(); const total = c.reduce((a, b) => a + b, 0); const mn = Math.min(...c);
    const big = p.classes[c.indexOf(Math.max(...c))]; const small = p.classes[c.indexOf(mn)];
    const bad = biased();
    balanceBox.className = `mlx-card mlx-balance ${bad ? 'bad' : 'ok'}`;
    balanceBox.replaceChildren(
      h('div', { class: 'mlx-card-head' }, h('span', { class: 'mlx-title' }, '⚖️ Balance de los datos'), h('span', { class: `mlx-badge ${bad ? 'warn' : 'good'}` }, total ? (bad ? 'Con sesgo' : 'Balanceado') : '—')),
      h('div', { class: 'mlx-stack', role: 'img', 'aria-label': p.classes.map((cl, ci) => `${cl.name} ${c[ci]}`).join(', ') },
        ...p.classes.map((cl, ci) => (c[ci] ? h('span', { class: tone(ci), style: `flex:${c[ci]}` }, String(c[ci])) : null))),
      h('div', { class: 'mlx-legend' }, p.classes.map((cl, ci) => h('span', { class: tone(ci) }, h('i', { 'aria-hidden': 'true' }), `${cl.name} ${total ? Math.round((c[ci] / total) * 100) : 0} %`))),
      h('p', { class: 'mlx-balance-msg' }, !total ? 'Todavía no hay ejemplos.'
        : bad ? `Hay ${mn === 0 ? `una clase sin fotos (${small.name})` : `${Math.max(...c)} fotos de ${big.name.toLowerCase()} y solo ${mn} de ${small.name.toLowerCase()}`}. El modelo va a tender a decir «${big.name}».`
          : 'Las clases tienen una cantidad parecida de fotos.'));
  };
  const R = 30; const CIRC = 2 * Math.PI * R;
  const ringArc = svgEl('circle', { class: 'mlx-ring-arc', cx: 36, cy: 36, r: R, 'stroke-dasharray': CIRC.toFixed(1), 'stroke-dashoffset': CIRC.toFixed(1) });
  const ringSvg = svgEl('svg', { viewBox: '0 0 72 72' });
  ringSvg.append(svgEl('circle', { class: 'mlx-ring-bg', cx: 36, cy: 36, r: R }), ringArc);
  const ringTxt = h('span', { class: 'mlx-ring-txt' }, '0/10');
  const ring = h('div', { class: 'mlx-ring', 'aria-hidden': 'true' }, ringSvg, ringTxt);
  const setRing = (e) => { ringArc.setAttribute('stroke-dashoffset', (CIRC * (1 - e / 10)).toFixed(1)); ringTxt.textContent = `${e}/10`; };
  const examples = () => shown().filter((it) => assign[it.id] !== undefined).map((it) => ({ f: it.f, cat: assign[it.id], item: it }));
  const train = h('button', { type: 'button', class: 'mlx-train', onclick: async () => {
    const ex = examples();
    const empty = p.classes.filter((_, ci) => !ex.some((e) => e.cat === ci));
    if (empty.length) { trainMsg.textContent = `No se puede entrenar: la clase ${empty.map((c) => c.name).join(' y ')} no tiene fotos.`; return; }
    train.disabled = true; trainCard.classList.add('busy'); trainCard.classList.remove('stale', 'ready');
    for (let e = 1; e <= 10; e++) { setRing(e); trainMsg.textContent = `🧠 Entrenando… época ${e} de 10`; await new Promise((r) => setTimeout(r, 90)); }
    model = trainModel(ex, p.classes.length, p.model || {});
    stale = false; tested = false;
    train.disabled = false; trainCard.classList.remove('busy'); trainCard.classList.add('ready');
    trainMsg.textContent = `✔ Modelo entrenado con ${ex.length} fotos (${p.classes.map((c, ci) => `${c.name.toLowerCase()}: ${ex.filter((x) => x.cat === ci).length}`).join(', ')}). Ahora pruébalo.`;
    resultBox.replaceChildren();
    drawSteps(); drawPreview();
  } }, h('span', { 'aria-hidden': 'true' }, '🧠'), ' Entrenar modelo');
  const trainCard = h('div', { class: 'mlx-card mlx-trainer' },
    h('div', { class: 'mlx-card-head' }, h('span', { class: 'mlx-title' }, '⚙️ Entrenamiento')),
    h('div', { class: 'mlx-train-row' }, ring, train), trainMsg);

  /* ---- columna 3: probar ---- */
  const preview = h('div', { class: 'mlx-preview', 'aria-live': 'polite' });
  const resultBox = h('div', { class: 'mlx-results', 'aria-live': 'polite' });
  const meter = (res) => h('div', { class: 'mlx-meters' }, p.classes.map((c, ci) => h('div', { class: `mlx-meter ${tone(ci)} ${ci === res.best ? 'best' : ''}` },
    h('div', { class: 'mlx-meter-top' }, h('span', {}, `${c.icon} ${c.name}`), h('b', {}, `${res.pct[ci]} %`)),
    h('div', { class: 'mlx-meter-track' }, h('i', { style: `width:${res.pct[ci]}%` }), h('span', { class: 'mlx-goal', style: `left:${p.minConf}%`, title: `Meta: ${p.minConf} %` })))));
  const drawPreview = () => {
    if (!selected) { preview.replaceChildren(h('div', { class: 'mlx-cam idle' }, h('span', { class: 'mlx-cam-emoji', 'aria-hidden': 'true' }, '📷'), h('small', {}, 'Elige un animal de abajo para probar el modelo'))); return; }
    const t = selected;
    if (!model) { preview.replaceChildren(h('div', { class: 'mlx-cam' }, h('span', { class: 'mlx-cam-emoji', 'aria-hidden': 'true' }, t.emoji), h('small', {}, t.name)), h('p', { class: 'mlx-hint' }, 'Primero entrena el modelo.')); return; }
    const r = model.predict(t.f);
    tested = true;
    preview.replaceChildren(
      h('div', { class: `mlx-cam scan ${tone(r.best)}` }, h('span', { class: 'mlx-cam-emoji', 'aria-hidden': 'true' }, t.emoji), h('small', {}, t.name)),
      h('p', { class: 'mlx-verdict' }, 'El modelo dice ', h('b', { class: tone(r.best) }, `${p.classes[r.best].icon} ${p.classes[r.best].name}`), ` con ${r.conf} % de confianza.`, stale ? h('span', { class: 'mlx-stale' }, ' Modelo viejo: vuelve a entrenar.') : null),
      meter(r));
    drawSteps();
  };
  const picker = h('div', { class: 'mlx-picker', role: 'listbox', 'aria-label': 'Animales nuevos para probar' });
  const drawPicker = () => picker.replaceChildren(...p.test.map((t) => h('button', { type: 'button', role: 'option', 'aria-selected': String(selected === t), class: `mlx-pick ${selected === t ? 'on' : ''}`, onclick: () => { selected = t; drawPicker(); drawPreview(); } },
    h('span', { class: 'mlx-thumb', 'aria-hidden': 'true' }, t.emoji), h('small', {}, t.name))));
  const check = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-success mlx-check', onclick: () => {
    if (!model || stale) { verdict(ctx, false, 'Primero entrena el modelo con los ejemplos actuales.'); return; }
    tested = true; drawSteps();
    const rows = p.test.map((t) => ({ t, r: model.predict(t.f) }));
    resultBox.replaceChildren(h('div', { class: 'mlx-card-head' }, h('span', { class: 'mlx-title' }, '📋 Prueba con todos los animales nuevos')),
      ...rows.map(({ t, r }) => { const good = r.best === t.cat && r.conf >= p.minConf; return h('div', { class: `mlx-row ${good ? 'ok' : 'bad'}` },
        h('span', { class: 'mlx-thumb', 'aria-hidden': 'true' }, t.emoji), h('span', { class: 'mlx-row-name' }, t.name),
        h('span', { class: `mlx-tag ${tone(r.best)}` }, `${p.classes[r.best].icon} ${p.classes[r.best].name} · ${r.conf} %`),
        h('span', { class: 'mlx-row-st' }, r.best === t.cat ? (r.conf >= p.minConf ? '✔' : '⚠ poca confianza') : '✖ se equivoca')); }));
    const wrong = rows.filter(({ t, r }) => r.best !== t.cat).length;
    const low = rows.filter(({ t, r }) => r.best === t.cat && r.conf < p.minConf).length;
    const mislabeled = examples().filter((e) => e.item.cat !== e.cat);
    if (p.starter && /___/.test(codeWithoutComments(ed.value))) { verdict(ctx, false, 'Completa los <code>___</code> del programa de la alarma antes de comprobar (no se cuenta como intento).'); return; }
    if (p.grade) { verdict(ctx, null, '', { code: p.starter ? ed.value : '', rows: rows.map(({ t, r }) => ({ cat: t.cat, best: r.best, conf: r.conf })), counts: counts(), biased: biased(), requests: [...requests], mislabeled: mislabeled.length }); return; }
    const biasHint = p.reserve && biased() ? ' Mira el balance: ¿de qué clase hay pocas fotos? Pide más de ese tipo.' : '';
    if (wrong) { verdict(ctx, false, `El modelo se equivoca con ${wrong} animal${wrong === 1 ? '' : 'es'}. ${p.fail}${biasHint}`); return; }
    if (low) { verdict(ctx, false, `Acierta, pero con menos de ${p.minConf} % de confianza. ${p.lowConf}${biasHint}`); return; }
    if (mislabeled.length) { verdict(ctx, false, `La prueba salió bien, pero hay fotos en la clase equivocada (${mislabeled.map((e) => e.item.name).join(', ')}). Sácalas o muévelas.`); return; }
    verdict(ctx, true, '');
  } }, `✔ Comprobar · meta ${p.minConf} %`);

  /* ---- programa: alarma de sesgo ---- */
  const ed = codeEditor({ value: (p.starter && loadCode?.(p.id)) ?? p.starter ?? '', onInput: (v) => saveCode?.(p.id, v), onRun: () => runAlarm(), highlight: (x) => x, onPaste });
  const alarmOut = h('div', { class: 'mlx-alarm-out', 'aria-live': 'polite' }, 'Toca ▶ Probar para correr el programa con las fotos que tienes ahora.');
  const runAlarm = async () => {
    const [perros, gatos] = counts();
    let out = '';
    const it = new Interpreter({ globals: { perros, gatos }, write: (t) => { out += t; }, maxSteps: 5000 });
    try {
      if (/___/.test(codeWithoutComments(ed.value))) throw Object.assign(new Error('Todavía quedan espacios ___ sin completar.'), { plain: true });
      await it.run(ed.value);
      alarmOut.replaceChildren(h('small', {}, `Con perros = ${perros} y gatos = ${gatos}:`), h('pre', { class: 'apec-con-out' }, out || '(no mostró nada)'));
    } catch (e) {
      alarmOut.replaceChildren(h('small', {}, `Con perros = ${perros} y gatos = ${gatos}:`), ...[h('pre', { class: 'apec-con-err' }, e.plain ? e.message : (e.toPython?.() || String(e))), e.hint ? h('div', { class: 'apec-con-hint' }, `💡 ${e.hint}`) : null].filter(Boolean));
    }
  };
  const alarmCard = p.starter ? h('div', { class: 'mlx-card mlx-alarm' },
    h('div', { class: 'mlx-alarm-code' },
      h('div', { class: 'mlx-card-head' }, h('span', { class: 'mlx-title' }, '🐍 alarma.py'), h('span', { class: 'mlx-badge' }, 'Python')),
      h('p', { class: 'mlx-hint' }, 'Completa los ___. Las variables perros y gatos traen la cantidad de fotos de cada clase que tienes ahora en el estudio.'),
      ed.box),
    h('div', { class: 'mlx-alarm-side' },
      h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-run', onclick: () => runAlarm() }, '▶ Probar con mis datos'),
      alarmOut)) : null;

  const draw = () => { drawData(); drawBalance(); drawSteps(); if (selected) drawPreview(); };
  draw(); drawPicker(); drawPreview();
  const col = (n, title, sub, ...kids) => h('section', { class: 'mlx-col' }, h('header', { class: 'mlx-col-head' }, h('span', { class: 'mlx-col-n' }, String(n)), h('div', {}, h('b', {}, title), h('small', {}, sub))), ...kids);
  ctx.work.append(h('div', { class: 'mlx' }, stepper,
    h('div', { class: 'mlx-flow' },
      col(1, 'Datos', 'Fotos etiquetadas por clase', poolBox, classBox),
      col(2, 'Entrenar', 'Revisa el balance y entrena', balanceBox, trainCard),
      col(3, 'Probar', 'Animales que el modelo nunca vio', h('div', { class: 'mlx-card mlx-tester' }, preview, picker, check), resultBox)),
    alarmCard ? col(4, 'Programar', 'La alarma que avisa si los datos tienen sesgo', alarmCard) : null));
}

/* ======================================================================
   PROGRAMAR CON LA CONFIANZA (%) DEL MODELO
   ====================================================================== */
export async function runWithModel(code, item) {
  let out = '';
  const it = new Interpreter({ globals: { clase: item.clase, confianza: item.conf }, write: (t) => { out += t; } });
  try { await it.run(code); return { out, error: null }; } catch (e) { return { out, error: e }; }
}

export function renderMlprog(p, ctx, { verdict, saveCode, loadCode }) {
  let current = p.cases[0];
  const ed = codeEditor({ value: loadCode(p.id) ?? p.starter, onInput: (v) => saveCode(p.id, v), onRun: () => runOne(), highlight: (x) => x });
  const camera = h('div', { class: 'apec-ml-camera', 'aria-live': 'polite' });
  const action = h('div', { class: 'apec-ml-action', 'aria-live': 'polite' });
  const log = h('div', { class: 'apec-console apec-console-sm' });
  const showCase = () => {
    const others = p.classNames.filter((c) => c !== current.clase);
    const rest = 100 - current.conf;
    const pct = { [current.clase]: current.conf };
    const weights = others.map((_, i) => 0.6 ** i);
    const wsum = weights.reduce((a, b) => a + b, 0);
    let given = 0;
    others.forEach((c, i) => { const v = i === others.length - 1 ? rest - given : Math.round((rest * weights[i]) / wsum); pct[c] = v; given += v; });
    camera.replaceChildren(h('div', { class: 'apec-ml-cam-emoji', 'aria-hidden': 'true' }, current.emoji), h('b', {}, current.name),
      h('div', { class: 'apec-ml-bars' }, p.classNames.map((c) => h('div', { class: `apec-ml-barrow ${c === current.clase ? 'best' : ''}` }, h('span', {}, c), h('span', { class: 'apec-ml-track' }, h('i', { style: `width:${pct[c]}%` })), h('b', {}, `${pct[c]} %`)))),
      h('code', { class: 'apec-ml-vars' }, `clase = "${current.clase}"   confianza = ${current.conf}`));
  };
  const runOne = async () => {
    const r = await runWithModel(ed.value, current);
    log.replaceChildren(h('div', { class: 'apec-con-sep' }, `▶ con ${current.emoji} ${current.name}`), h('pre', { class: 'apec-con-out' }, r.out || '(no mostró nada)'));
    if (r.error) { log.append(h('pre', { class: 'apec-con-err' }, r.error.toPython?.() || String(r.error))); if (r.error.hint) log.append(h('div', { class: 'apec-con-hint' }, `💡 ${r.error.hint}`)); }
    action.textContent = r.error ? '🤖 El robot se detuvo por un error.' : `🤖 ${r.out.trim() || '…no hace nada'}`;
  };
  const conveyor = h('div', { class: 'apec-ml-testrow' }, p.cases.map((c) => h('button', { type: 'button', class: 'apec-ml-tile test', onclick: () => { current = c; showCase(); runOne(); } }, h('span', { class: 'apec-ml-emoji', 'aria-hidden': 'true' }, c.emoji), h('small', {}, c.name))));
  const verify = h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-primary', onclick: async () => {
    if (/___/.test(codeWithoutComments(ed.value))) { verdict(ctx, false, 'Todavía quedan espacios <code>___</code> sin completar.'); return; }
    for (const c of p.cases) {
      const r = await runWithModel(ed.value, c);
      if (r.error) { current = c; showCase(); await runOne(); verdict(ctx, false, `Con ${c.emoji} ${c.name} el programa da un error. Míralo abajo.`); return; }
      const v = p.expect(c, r.out);
      if (v !== true) { current = c; showCase(); await runOne(); verdict(ctx, false, `Con ${c.emoji} ${c.name} (clase "${c.clase}", confianza ${c.conf} %) ${v}`); return; }
    }
    const miss = (p.require || []).find((q) => !q.re.test(codeWithoutComments(ed.value)));
    if (miss) { verdict(ctx, false, miss.msg); return; }
    verdict(ctx, true, '');
  } }, '✔ Verificar con todos los objetos');
  showCase();
  ctx.work.append(h('div', { class: 'apec-ml-head' }, '🏭 Cinta de reciclaje: toca un objeto para que la cámara lo vea'), conveyor,
    h('div', { class: 'apec-mb-layout' }, h('div', {}, camera, action),
      h('div', { class: 'apec-ide' }, h('div', { class: 'apec-ide-title' }, h('span', {}, '🐍 robot.py'), h('span', { class: 'apec-ide-keys' }, 'Ctrl+Enter: probar con el objeto elegido')),
        ed.box, h('div', { class: 'apec-toolbar' }, h('button', { type: 'button', class: 'sqlc-btn sqlc-btn-run', onclick: () => runOne() }, '▶ Probar con este objeto'), verify), log)));
}
