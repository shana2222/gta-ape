// PDF de la Prueba APE · Diciembre (jsPDF 2.5.1 desde cdnjs).
import { ROUTES, critPts, DIAG_TOPICS } from './exam-content.js';

const JSPDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
let loading = null;
function loadJsPdf() {
  if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = JSPDF_URL; s.async = true;
    s.onload = () => (window.jspdf?.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error('jsPDF no cargó')));
    s.onerror = () => { loading = null; reject(new Error('No se pudo descargar jsPDF (¿sin internet?)')); };
    document.head.append(s);
  });
  return loading;
}
const clean = (t) => String(t ?? '').replace(/−/g, '-').replace(/[✔✅]/g, 'OK').replace(/[→➜]/g, '->').replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF–—‘’“”•…]/g, '').replace(/[ \t]+\n/g, '\n');
const fmtDate = (iso) => { if (!iso) return ''; const d = new Date(iso); const p = (x) => String(x).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'estudiante';
const durText = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
const fmt = (n) => n.toLocaleString('es-UY', { minimumFractionDigits: n % 1 ? 1 : 0, maximumFractionDigits: 2 });

export async function downloadExamPdf({ st, exam, score, control }) {
  const JsPDF = await loadJsPdf();
  const doc = new JsPDF({ unit: 'mm', format: 'a4' });
  const W = 210; const M = 14; const CW = W - M * 2; const BOTTOM = 282;
  let y = 0;
  const C = { ink: [27, 31, 36], muted: [91, 101, 112], amber: [184, 110, 0], green: [26, 127, 55], red: [180, 35, 24], line: [214, 209, 196], band: [13, 17, 23] };
  const color = (c) => doc.setTextColor(...c);
  const fill = (c) => doc.setFillColor(...c);
  const font = (style = 'normal', size = 10, fam = 'helvetica') => { doc.setFont(fam, style); doc.setFontSize(size); };
  const header = (first) => {
    fill(C.band); doc.rect(0, 0, W, first ? 30 : 14, 'F');
    color([255, 176, 0]); font('bold', first ? 18 : 11); doc.text('Prueba APE · Diciembre', M, first ? 13 : 9);
    color([230, 237, 243]); font('normal', first ? 10 : 8); doc.text(clean(`9no · Ciencias de la Computación · ${exam.exercises.length} ejercicios · Recurso educativo SHANUKI`), M, first ? 21 : 12.5);
    if (first) { font('bold', 10); color([0, 220, 240]); doc.text(clean(`Control ${control}`), W - M, 13, { align: 'right' }); }
    y = first ? 38 : 22;
  };
  const ensure = (hh) => { if (y + hh > BOTTOM) { doc.addPage(); header(false); } };
  const section = (title) => { ensure(16); y += 3; color(C.amber); font('bold', 12); doc.text(clean(title), M, y); doc.setDrawColor(...C.line); doc.setLineWidth(0.4); doc.line(M, y + 1.8, W - M, y + 1.8); y += 7; };
  const para = (text, { size = 10, style = 'normal', col = C.ink, indent = 0, lh = 4.6 } = {}) => {
    font(style, size); color(col);
    for (const ln of doc.splitTextToSize(clean(text), CW - indent)) { ensure(lh); doc.text(ln, M + indent, y); y += lh; }
  };

  header(true);
  font('bold', 9); color(C.muted); doc.text('ESTUDIANTE', M, y); doc.text('GRUPO', M + 105, y); doc.text('RUTA INICIAL', M + 145, y);
  y += 5.5;
  font('bold', 13); color(C.ink); doc.text(clean(st.name), M, y, { maxWidth: 100 }); doc.text(clean(st.group), M + 105, y, { maxWidth: 38 });
  font('bold', 10); doc.text(clean(ROUTES[st.routeLog[0]?.to || st.route]?.name || '-'), M + 145, y);
  y += 9;
  doc.setDrawColor(...C.line); fill([246, 245, 239]); doc.setLineWidth(0.3); doc.roundedRect(M, y, CW, 30, 3, 3, 'FD');
  color(C.amber); font('bold', 30); doc.text(fmt(score.grade), M + 6, y + 17);
  font('normal', 9); color(C.muted); doc.text('nota sobre 10', M + 6, y + 24);
  [[`${score.ok} de ${score.total}`, 'criterios logrados'], [durText(new Date(st.finishedAt) - new Date(st.startedAt)), 'desde el inicio hasta la entrega'], [fmtDate(st.startedAt), `inicio · entrega ${fmtDate(st.finishedAt)}`]]
    .forEach(([a, b], i) => { const x = M + 48 + i * 44; color(C.ink); font('bold', 12); doc.text(clean(a), x, y + 13); font('normal', 7.5); color(C.muted); doc.text(doc.splitTextToSize(clean(b), 42), x, y + 19); });
  y += 37;
  para(`Datos personalizados: ${exam.data.join(' · ')}`, { size: 8.5, col: C.muted, lh: 4 });

  section('Ejercicios');
  for (const e of exam.exercises) {
    const r = st.results[e.id] || {};
    const best = r.best || [false, false, false, false];
    const cp = critPts(e);
    const pts = best.filter(Boolean).length * cp;
    ensure(30);
    color(C.ink); font('bold', 11); doc.text(clean(`${e.n}. ${e.title}`), M, y);
    color(pts === e.points ? C.green : pts ? C.amber : C.red); doc.text(clean(`${fmt(pts)} / ${e.points}`), W - M, y, { align: 'right' });
    y += 4.6;
    para(e.topic, { size: 8.5, col: C.muted, lh: 4 });
    e.criteria.forEach((c, i) => {
      ensure(4.6);
      fill(best[i] ? C.green : C.red); doc.circle(M + 3, y - 1.2, 1.3, 'F');
      font('normal', 9.5); color(C.ink); doc.text(clean(c), M + 7, y, { maxWidth: CW - 30 });
      color(best[i] ? C.green : C.red); doc.text(best[i] ? fmt(cp) : '0', W - M, y, { align: 'right' });
      y += 4.6;
    });
    const apoyos = [r.help?.hint ? 'pista' : '', r.help?.example ? 'ejemplo parecido' : ''].filter(Boolean).join(' y ');
    const hist = (r.attempts || []).map((a) => `${a.got.filter(Boolean).length}/4`).join(', ');
    para(`Verificaciones: ${r.tries || 0} de ${e.maxTries}${hist ? ` (${hist})` : ''}${r.route ? ` · Ruta: ${ROUTES[r.route].name}` : ''} · Tiempo: ${durText(r.timeMs || 0)}${apoyos ? ` · Abrió ${apoyos}` : ''}${r.expr?.oral ? ' · Lo explica oralmente' : ''}`, { size: 8.5, col: C.muted, indent: 7, lh: 4 });
    if (r.expr?.text?.trim()) para(`Explicación: «${r.expr.text.trim()}»`, { size: 9, indent: 7, lh: 4.2 });
    if (r.ext?.trim()) para(`Extra (Desafío, sin nota): ${e.extension} -> «${r.ext.trim()}»`, { size: 9, indent: 7, lh: 4.2 });
    if (e.type === 'python' && st.code[e.id]?.trim()) {
      const ls = doc.splitTextToSize(clean(st.code[e.id].replace(/\t/g, '    ')), CW - 12).slice(0, 30);
      ensure(ls.length * 3.6 + 4);
      fill([246, 245, 239]); doc.rect(M + 7, y - 2.6, CW - 7, ls.length * 3.6 + 2, 'F');
      font('normal', 8, 'courier'); color(C.ink);
      ls.forEach((ln) => { doc.text(ln, M + 9, y); y += 3.6; });
      y += 1.5;
    }
    y += 3;
  }

  section('Cómo trabajó (registro del proceso)');
  { const a = st.activation || {}; const bt = a.byTopic || {};
    para(`Diagnóstico inicial (sin nota): ${a.right ?? 0} de ${a.total ?? 10} · ruta asignada: ${ROUTES[a.suggested]?.name || '-'} (0-4 Con guía, 5-7 Directo, 8-10 Desafío con al menos un acierto por tema).`);
    para(`Por tema: ${Object.entries(DIAG_TOPICS).map(([k, t]) => `${t} ${bt[k] ?? 0}/2`).join(' · ')}.`, { size: 9, col: C.muted, lh: 4.2 }); }
  para(st.routeLog.length > 1 ? `Ajustes de ruta durante la prueba: ${st.routeLog.slice(1).map((c) => `${ROUTES[c.from].name} -> ${ROUTES[c.to].name} (${c.why}, ${fmtDate(c.at)})`).join('; ')}.` : 'La ruta no cambió durante la prueba.');
  para(`Salió de la pestaña de la prueba ${st.tabs.count} ${st.tabs.count === 1 ? 'vez' : 'veces'} (${durText(st.tabs.ms)} en total). Intentos de pegar código bloqueados: ${st.pastes}.`);
  para(`Código de control: ${control}. El último dígito es 1 si en el integrador apareció una variable que solo un asistente de IA leería en la página. Es un indicio para conversar, no una prueba, y no resta puntos.`, { size: 8.5, col: C.muted, lh: 4 });
  para('Las rutas (Con guía, Directo, Desafío) tienen los mismos ejercicios, criterios y nota: usar pistas, ejemplos o una ruta con más guía no resta puntos. En cada ejercicio vale la mejor verificación.', { size: 8.5, col: C.muted, lh: 4 });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); font('normal', 7.5); color(C.muted);
    doc.text(clean(`ShanUKI · Prueba APE Diciembre — ANEP / Ceibal · ${st.name} · ${control}`), M, 291);
    doc.text(`${i} / ${pages}`, W - M, 291, { align: 'right' });
  }
  const filename = `Prueba-APE-diciembre_${slug(st.name)}_${slug(st.group)}.pdf`;
  doc.save(filename);
  return filename;
}
