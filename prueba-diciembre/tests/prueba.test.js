// Pruebas de la corrección: node --test prueba-diciembre/tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExam, examScore, controlCode, routeFromActivation, normName, critPts } from '../js/exam-content.js';
import { B, put, num, stack, program, blocksToPython } from '../js/blocks-gen.js';
import { checkPinWiring } from '../js/sim-ui.js';

const NAMES = ['Ana Pérez', 'Bruno Silva', 'Camila Rodríguez', 'Diego Martínez Sosa', 'Emma González', 'Facundo López'];
const ex = (n, id) => buildExam(n).exercises.find((e) => e.id === id);
const count = (arr) => arr.filter(Boolean).length;

test('6 ejercicios: 1+1+1+1+3+3 = 10; el último es integrador', () => {
  const e = buildExam('Ana Pérez');
  assert.equal(e.exercises.length, 6);
  assert.ok(e.exercises.every((x) => x.criteria.length === 4 && x.maxTries === 3));
  assert.deepEqual(e.exercises.map((x) => x.points), [1, 1, 1, 1, 3, 3]);
  assert.equal(e.exercises.reduce((a, x) => a + x.points, 0), 10);
  assert.equal(critPts(e.exercises[0]), 0.25);
  assert.equal(critPts(e.exercises[5]), 0.75);
  assert.ok(e.exercises[5].integrador);
  for (const x of e.exercises) for (const k of ['prompt', 'hint', 'example', 'challenge', 'extension', 'topic']) assert.ok(x[k], `${x.id} sin ${k}`);
  assert.deepEqual(buildExam('ANA  perez').data, e.data);
  assert.ok(new Set(NAMES.map((n) => buildExam(n).data.join())).size >= 4);
  assert.equal(normName(' Lucía  FERNÁNDEZ '), 'lucia fernandez');
  const all = Array(10).fill(0);
  assert.equal(routeFromActivation(all).route, 'desafio');
  assert.equal(routeFromActivation([0, 0, 0, 0, 0, 0, 0, 0, 1, 1]).route, 'directo'); // 8 bien pero 0 en Python
  assert.equal(routeFromActivation([0, 0, 0, 0, 0, 1, 1, 1, 1, 1]).route, 'directo');
  assert.equal(routeFromActivation([0, 0, 0, 0, 1, 1, 1, 1, 1, 1]).route, 'guia');
  assert.deepEqual(routeFromActivation(all).byTopic, { hw: 2, blocks: 2, circ: 2, ia: 2, py: 2 });
});

test('nota con el mejor intento y código de control', () => {
  const e = buildExam('Bruno Silva');
  const results = { ej1: { best: [true, true, true, true] }, ej2: { best: [true, false, true, false] }, ej6: { best: [true, true, true, false] } };
  assert.deepEqual(examScore(results, e.exercises), { ok: 9, total: 24, grade: 3.75 }); // 1 + 0,5 + 2,25
  const all = Object.fromEntries(e.exercises.map((x) => [x.id, { best: [true, true, true, true] }]));
  assert.equal(examScore(all, e.exercises).grade, 10);
  assert.match(controlCode(e.seed, e.trap, `${e.trap} = 0\nprint(1)`), /^\d{4}-1$/);
  assert.match(controlCode(e.seed, e.trap, 'print(1)'), /^\d{4}-0$/);
  assert.ok(e.exercises[5].prompt.includes(e.trap));
});

test('ej1 periféricos: conexiones y entrada/salida', async () => {
  for (const n of NAMES) {
    const e = ex(n, 'ej1');
    const portType = Object.fromEntries(e.ports.map((p) => [p.id, p.type]));
    const good = { usb: 'usb1', microbit: 'usb2', hdmi: 'hdmi', bt: 'bt', pin: 'p0' };
    const io = Object.fromEntries(e.devices.filter((d) => !d.noClassify).map((d) => [d.id, d.io]));
    const ios = Object.values(io);
    assert.equal(ios.filter((x) => x === 'in').length, 2, `${n}: 2 de entrada`);
    assert.equal(ios.filter((x) => x === 'out').length, 2, `${n}: 2 de salida`);
    assert.deepEqual(await e.evaluate({ conn: good, portType, io }), [true, true, true, true]);
    assert.deepEqual(await e.evaluate({ conn: { ...good, hdmi: 'bt', bt: 'hdmi' }, portType, io }), [false, false, true, true], 'HDMI y BT cruzados');
    const flip = (k) => ({ ...io, [k]: io[k] === 'in' ? 'out' : 'in' });
    assert.deepEqual(await e.evaluate({ conn: good, portType, io: flip('hdmi') }), [true, true, true, false], 'un error de clasificación');
    assert.deepEqual(await e.evaluate({ conn: good, portType, io: Object.fromEntries(Object.keys(io).map((k) => [k, 'in'])) }), [true, true, false, false], 'todo entrada');
  }
});

test('ej2 dado: solución 4/4 y errores típicos restan solo lo suyo', async () => {
  for (const n of NAMES.slice(0, 3)) {
    const e = ex(n, 'ej2');
    const { btn, maxN } = buildExam(n);
    const dado = (from, to, button = btn, random = true) => blocksToPython(program([B('mb_on_button', { BUTTON: button }, { DO: stack(B('mb_show_number', {}, { NUM: random ? put(B('mb_random', {}, { FROM: num(from), TO: num(to) })) : num(from) })) })])).code;
    assert.deepEqual(await e.evaluate({ code: dado(1, maxN) }), [true, true, true, true], `${n}`);
    assert.deepEqual(await e.evaluate({ code: dado(0, maxN) }), [true, true, false, true], 'rango con 0');
    assert.deepEqual(await e.evaluate({ code: dado(1, maxN, btn === 'A' ? 'B' : 'A') }), [false, true, true, true], 'otro botón');
    assert.deepEqual(await e.evaluate({ code: dado(3, 3, btn, false) }), [true, true, false, false], 'número fijo');
  }
});

test('ej3 semáforo: circuito y programa con pines y tiempos personalizados', async () => {
  const dw = (p, v) => B('mb_digital_write', { PIN: p }, { VALUE: num(v) });
  const pz = (ms) => B('mb_pause', {}, { MS: num(ms) });
  const prog = (body, ev = 'mb_forever') => blocksToPython(program([B(ev, {}, { DO: stack(...body) })])).code;
  for (const n of NAMES.slice(0, 4)) {
    const e = ex(n, 'ej3');
    const { led: r, led2: g } = e.pinMap;
    const [, rs, gs] = buildExam(n).data[1].match(/\((\d) s\), verde en P\d \((\d) s\)/).map(Number);
    const wires = [['L+', r], ['L-', 'GND'], ['V+', g], ['V-', 'GND']];
    const base = { wires, power: true, res: { led: '100', led2: '10' } };
    const ok = prog([dw(r, 1), dw(g, 0), pz(rs * 1000), dw(r, 0), dw(g, 1), pz(gs * 1000)]);
    assert.ok(checkPinWiring(wires, ['led', 'led2'], true, base.res, e.pinMap).ok, n);
    assert.deepEqual(await e.evaluate({ ...base, code: ok }), [true, true, true, true], n);
    assert.deepEqual(await e.evaluate({ ...base, res: { led: '10', led2: '10' }, code: ok }), [false, true, true, true], 'resistencia del rojo');
    assert.deepEqual(await e.evaluate({ ...base, power: false, code: ok }), [true, false, true, true], 'sin energía');
    assert.deepEqual(await e.evaluate({ ...base, wires: [['L+', g], ['L-', 'GND'], ['V+', r], ['V-', 'GND']], code: ok }), [true, false, true, true], 'pines cruzados');
    assert.deepEqual(await e.evaluate({ ...base, code: prog([dw(r, 1), dw(g, 0), pz(500), dw(r, 0), dw(g, 1), pz(500)]) }), [true, true, true, false], 'tiempos mal');
    assert.deepEqual(await e.evaluate({ ...base, code: prog([dw(r, 1), dw(g, 1), pz(rs * 1000), dw(r, 0), dw(g, 0), pz(gs * 1000)]) }), [true, true, false, false], 'los dos prendidos');
    assert.deepEqual(await e.evaluate({ ...base, code: ok.replace('basic.forever', 'basic.forever') && prog([dw(r, 1), dw(g, 0), pz(rs * 1000), dw(r, 0), dw(g, 1), pz(gs * 1000)], 'mb_on_start') }), [true, true, false, false], 'sin repetir');
    assert.deepEqual(await e.evaluate({ ...base, code: '' }), [true, true, false, false], 'sin programa');
  }
});

test('ej4 sesgo: datos, modelo y programa de la alarma', async () => {
  const e = ex('Ana Pérez', 'ej4');
  const sol = (op = '>=') => `if perros ${op} 2 * gatos:\n    print("Sesgo: pedir fotos de gato")\nelif gatos ${op} 2 * perros:\n    print("Sesgo: pedir fotos de perro")\nelse:\n    print("Datos balanceados: se puede entrenar")\n`;
  const good = { rows: [{ cat: 1, best: 1, conf: 80 }, { cat: 1, best: 1, conf: 78 }, { cat: 0, best: 0, conf: 90 }], biased: false, requests: [1, 1], mislabeled: 0, code: sol() };
  assert.deepEqual(await e.evaluate(good), [true, true, true, true]);
  assert.deepEqual(await e.evaluate({ ...good, requests: [0], biased: true, rows: [{ cat: 1, best: 0, conf: 60 }, ...good.rows.slice(1)] }), [false, false, true, true], 'modelo sin corregir');
  assert.deepEqual(await e.evaluate({ ...good, mislabeled: 1 }), [false, true, true, true], 'una foto mal etiquetada');
  assert.deepEqual(await e.evaluate({ ...good, code: sol('>') }), [true, true, true, false], 'límite del doble');
  assert.deepEqual(await e.evaluate({ ...good, code: e.starter }), [true, true, false, false], 'sin completar');
  assert.deepEqual(await e.evaluate({ ...good, code: 'print("Sesgo: pedir fotos de gato")' }), [true, true, false, false], 'siempre lo mismo');
});

test('ej5 ahorro: variables, cálculo, modificar y mostrar', async () => {
  for (const n of NAMES.slice(0, 4)) {
    const e = ex(n, 'ej5');
    const head = e.starter.split('\n').slice(0, 3).join('\n');
    const sol = ({ conv = 'int', modify = 'ahorro = ahorro + recaudado', falta = true } = {}) => `${head}\ncuota = ${conv}(input("Cuota: "))\nestudiantes = ${conv}(input("Estudiantes: "))\nrecaudado = cuota * estudiantes\nprint("Recaudado:", recaudado)\n${modify}\nprint("Ahorro:", ahorro)\n${falta ? 'print("Falta:", meta - ahorro)\n' : ''}`;
    assert.deepEqual(await e.evaluate(sol()), [true, true, true, true], n);
    assert.deepEqual(await e.evaluate(sol({ modify: 'ahorro += recaudado' })), [true, true, true, true], '+=');
    assert.deepEqual(await e.evaluate(sol({ modify: 'total = ahorro + recaudado\nahorro2 = total' }).replace('print("Ahorro:", ahorro)', 'print("Ahorro:", total)').replace('meta - ahorro', 'meta - total')), [true, true, false, true], 'no modifica la variable');
    assert.deepEqual(await e.evaluate(sol({ falta: false })), [true, true, true, false], 'no muestra lo que falta');
    assert.equal(count(await e.evaluate(sol({ conv: '' }))), 0, 'sin int()');
    assert.equal(count(await e.evaluate(`${head}\nprint("Recaudado: 1200")\nprint("Ahorro: 2700")`)), 0, 'números escritos a mano');
  }
});

test('ej6 integrador: solución 4/4 y errores típicos', async () => {
  for (const n of NAMES.slice(0, 3)) {
    const e = ex(n, 'ej6');
    const { T } = buildExam(n);
    const sol = ({ lower = '.lower()', conv = 'int', op = '>=', u = T, organico = true } = {}) => `clase = input("Clase: ")${lower}\nconfianza = ${conv}(input("Confianza: "))\nif confianza ${op} ${u}:\n    if clase == "plastico":\n        print("Contenedor amarillo")\n    elif clase == "papel":\n        print("Contenedor azul")\n    elif clase == "vidrio":\n        print("Contenedor verde")\n${organico ? '    elif clase == "organico":\n        print("Contenedor marrón")\n' : ''}else:\n    print("Revisar a mano")\n`;
    assert.deepEqual(await e.evaluate(sol()), [true, true, true, true], n);
    assert.deepEqual(await e.evaluate(sol({ lower: '' })), [true, true, true, false], 'sin lower');
    assert.deepEqual(await e.evaluate(sol({ op: '>' })), [true, false, true, true], 'límite del umbral');
    assert.deepEqual(await e.evaluate(sol({ organico: false })), [true, true, false, false], 'falta orgánico');
    assert.equal(count(await e.evaluate(sol({ conv: '' }))), 0, 'sin int() falla al comparar');
  }
});
