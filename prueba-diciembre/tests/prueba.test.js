// Pruebas de la corrección: node --test prueba-diciembre/tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExam, examScore, controlCode, routeFromActivation, normName } from '../js/exam-content.js';
import { B, put, num, stack, program, blocksToPython } from '../js/blocks-gen.js';
import { checkPinWiring } from '../js/sim-ui.js';

const NAMES = ['Ana Pérez', 'Bruno Silva', 'Camila Rodríguez', 'Diego Martínez Sosa', 'Emma González', 'Facundo López'];
const ex = (n, id) => buildExam(n).exercises.find((e) => e.id === id);
const count = (arr) => arr.filter(Boolean).length;

test('5 ejercicios × 4 criterios × 0,5 = 10; el último es integrador', () => {
  const e = buildExam('Ana Pérez');
  assert.equal(e.exercises.length, 5);
  assert.ok(e.exercises.every((x) => x.criteria.length === 4 && x.maxTries === 3));
  assert.equal(e.exercises.length * 4 * 0.5, 10);
  assert.ok(e.exercises[4].integrador);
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
  const results = { ej1: { best: [true, true, true, true] }, ej2: { best: [true, false, true, false] }, ej5: { best: [true, true, true, false] } };
  assert.deepEqual(examScore(results, e.exercises), { ok: 9, total: 20, grade: 4.5 });
  assert.match(controlCode(e.seed, e.trap, `${e.trap} = 0\nprint(1)`), /^\d{4}-1$/);
  assert.match(controlCode(e.seed, e.trap, 'print(1)'), /^\d{4}-0$/);
  assert.ok(e.exercises[4].prompt.includes(e.trap));
});

test('ej1 conexiones: cada criterio por separado', async () => {
  const e = ex('Ana Pérez', 'ej1');
  const portType = Object.fromEntries(e.ports.map((p) => [p.id, p.type]));
  const good = { usb: 'usb1', microbit: 'usb2', hdmi: 'hdmi', bt: 'bt', pin: 'p0' };
  assert.deepEqual(await e.evaluate({ conn: good, portType }), [true, true, true, true]);
  assert.deepEqual(await e.evaluate({ conn: { ...good, hdmi: 'bt', bt: 'hdmi' }, portType }), [true, false, false, true]);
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

test('ej3 semáforo: resistencias, polaridad, GND y funcionamiento', async () => {
  const e = ex('Ana Pérez', 'ej3');
  const wires = [['L+', 'P0'], ['L-', 'GND'], ['V+', 'P1'], ['V-', 'GND']];
  const res = { led: '100', led2: '10' };
  const run = (w, r, power = true) => e.evaluate({ wires: w, res: r, power, ok: checkPinWiring(w, ['led', 'led2'], power, r).ok });
  assert.deepEqual(await run(wires, res), [true, true, true, true]);
  assert.deepEqual(await run(wires, { led: '10', led2: '10' }), [false, true, true, false], 'resistencia del rojo');
  assert.deepEqual(await run([['L+', 'GND'], ['L-', 'P0'], ['V+', 'P1'], ['V-', 'GND']], res), [true, false, false, false], 'LED rojo al revés');
  assert.deepEqual(await run(wires, res, false), [true, true, true, false], 'sin energía');
});

test('ej4 sesgo: criterios independientes', async () => {
  const e = ex('Ana Pérez', 'ej4');
  const good = { rows: [{ cat: 1, best: 1, conf: 80 }, { cat: 1, best: 1, conf: 78 }, { cat: 0, best: 0, conf: 90 }], biased: false, requests: [1, 1], mislabeled: 0 };
  assert.deepEqual(await e.evaluate(good), [true, true, true, true]);
  assert.deepEqual(await e.evaluate({ ...good, requests: [0], biased: true, rows: [{ cat: 1, best: 0, conf: 60 }, ...good.rows.slice(1)] }), [false, false, true, false]);
});

test('ej5 integrador: solución 4/4 y errores típicos', async () => {
  for (const n of NAMES.slice(0, 3)) {
    const e = ex(n, 'ej5');
    const { T } = buildExam(n);
    const sol = ({ lower = '.lower()', conv = 'int', op = '>=', u = T, organico = true } = {}) => `clase = input("Clase: ")${lower}\nconfianza = ${conv}(input("Confianza: "))\nif confianza ${op} ${u}:\n    if clase == "plastico":\n        print("Contenedor amarillo")\n    elif clase == "papel":\n        print("Contenedor azul")\n    elif clase == "vidrio":\n        print("Contenedor verde")\n${organico ? '    elif clase == "organico":\n        print("Contenedor marrón")\n' : ''}else:\n    print("Revisar a mano")\n`;
    assert.deepEqual(await e.evaluate(sol()), [true, true, true, true], n);
    assert.deepEqual(await e.evaluate(sol({ lower: '' })), [true, true, true, false], 'sin lower');
    assert.deepEqual(await e.evaluate(sol({ op: '>' })), [true, false, true, true], 'límite del umbral');
    assert.deepEqual(await e.evaluate(sol({ organico: false })), [true, true, false, false], 'falta orgánico');
    assert.equal(count(await e.evaluate(sol({ conv: '' }))), 0, 'sin int() falla al comparar');
  }
});
