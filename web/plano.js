// El plano de la zona de trabajo: piso, tapetes por ambiente, barra, ventanas, plantas y mesas.
import { h } from './comun.js';

const NS = 'http://www.w3.org/2000/svg';
export const ZONAS = { Concentración: '#c9d8ea', Creación: '#e8deb4', Networking: '#f2cec5' };

function s(etiqueta, atributos, ...hijos) {
  const e = document.createElementNS(NS, etiqueta);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  e.append(...hijos);
  return e;
}

/** El fieltro abraza la mesa por tres lados, como un panel visto desde arriba. */
function panel({ x, y, w, h: alto }) {
  const [i, a, d, b, r] = [x - 1.6, y - 1.6, x + w + 1.6, y + alto - 1, 4.5];
  return `M${i} ${b}V${a + r}Q${i} ${a} ${i + r} ${a}H${d - r}Q${d} ${a} ${d} ${a + r}V${b}`;
}

function sillas(m) {
  const lados = { 1: [[0.5, 1]], 2: [[0.28, 1], [0.72, 1]], 4: [[0.28, 1], [0.72, 1], [0.28, 0], [0.72, 0]] }[m.lugares];
  return lados.map(([u, v]) => s('rect', { x: m.x + m.w * u - 2.6, y: v ? m.y + m.h + 0.4 : m.y - 4, width: 5.2, height: 3.6, rx: 1.4, fill: '#8d99a6' }));
}

export function plano(cafe, { libres, elegida, conPanel, alElegir }) {
  const p = cafe.plano;
  const [bx, by, bw, bh] = p.barra;
  const fondo = s('svg', { viewBox: '-1 -1 102 62', 'aria-hidden': 'true' },
    s('rect', { x: 0, y: 0, width: 100, height: 60, rx: 1, fill: '#f3f4f4', stroke: '#14233a', 'stroke-width': 0.9 }),
    ...p.ventanas.map(([a, b, c, d]) => s('path', { d: `M${a} ${b}L${c} ${d}`, stroke: '#9cc3e6', 'stroke-width': 1.5 })),
    ...cafe.mesas.map((m) => s('rect', { x: m.x - 4, y: m.y - 5.4, width: m.w + 8, height: m.h + 11.4, rx: 2, fill: ZONAS[m.zona] })),
    s('rect', { x: bx, y: by, width: bw, height: bh, rx: 1, fill: '#14233a' }),
    s('text', { x: bx + bw / 2, y: by + bh / 2, fill: '#fff', 'font-size': 3.3, 'text-anchor': 'middle', 'dominant-baseline': 'central',
      ...(bh > bw && { transform: `rotate(-90 ${bx + bw / 2} ${by + bh / 2})` }) }, 'Barra'),
    ...p.plantas.flatMap(([x, y]) => [[0, 0, 2.6], [1.7, -1.2, 1.7], [-1.6, 1.1, 1.8]].map(([dx, dy, r], i) =>
      s('circle', { cx: x + dx, cy: y + dy, r, fill: ['#4d8a62', '#6ba57f', '#3c7a52'][i] }))),
    ...cafe.mesas.flatMap(sillas));
  const marcada = cafe.mesas.find((m) => m.id === elegida);
  if (marcada && conPanel) fondo.append(s('path', { class: 'fieltro', d: panel(marcada), pathLength: 1 }));
  return h('div', { class: 'plano', role: 'group', 'aria-label': `Mesas de ${cafe.nombre}` }, fondo,
    cafe.mesas.map((m) => {
      const libre = libres.includes(m.id);
      return h('button', {
        class: `mesa ${libre ? '' : 'ocupada'}`, disabled: !libre, 'aria-pressed': String(m.id === elegida), 'data-foco': `m${m.id}`,
        'aria-label': `Mesa ${m.id}, ${m.zona.toLowerCase()}, ${m.lugares === 1 ? '1 lugar' : `${m.lugares} lugares`}, ${libre ? 'libre' : 'no disponible'}`,
        style: `left:${(m.x + 1) / 1.02}%;top:${(m.y + 1) / 0.62}%;width:${m.w / 1.02}%;height:${m.h / 0.62}%`,
        onclick: () => alElegir(m.id),
      }, m.id);
    }));
}

/** Mapa a escala: solo posiciones reales entre sí, sin calles ni servicios externos. */
export function mapa(cafes, yo, { actual, libres, alElegir }) {
  const puntos = [...cafes, ...(yo ? [yo] : [])];
  const k = Math.cos(19.4 * Math.PI / 180);
  const xs = puntos.map((p) => p.lng * k);
  const ys = puntos.map((p) => -p.lat);
  const [ancho, alto] = [100, 62];
  const lado = Math.max((Math.max(...xs) - Math.min(...xs)) / (ancho - 34), (Math.max(...ys) - Math.min(...ys)) / (alto - 20), 1e-5);
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const en = (p) => [ancho / 2 + (p.lng * k - cx) / lado, alto / 2 + (-p.lat - cy) / lado];
  const km = 1 / 111.2 / lado;
  const svg = s('svg', { viewBox: `0 0 ${ancho} ${alto}`, 'aria-hidden': 'true' });
  if (yo) {
    const [x, y] = en(yo);
    for (const r of [2, 5]) {
      svg.append(s('circle', { cx: x, cy: y, r: r * km, fill: 'none', stroke: '#9fb0c2', 'stroke-width': 0.4, 'stroke-dasharray': '1 1' }),
        s('text', { x, y: y + r * km - 1, 'font-size': 3, fill: '#4b5a6c', 'text-anchor': 'middle' }, `${r} km`));
    }
    svg.append(s('circle', { cx: x, cy: y, r: 4, fill: '#ea756044' }), s('circle', { cx: x, cy: y, r: 1.9, fill: '#ea7560', stroke: '#fff', 'stroke-width': 0.7 }));
  }
  return h('div', { class: 'mapa', role: 'group', 'aria-label': 'Mapa de cafeterías' }, svg,
    cafes.map((c) => {
      const [x, y] = en(c);
      const n = libres(c);
      // Si otra cafetería queda justo a la derecha, el nombre se escribe a la izquierda.
      const izquierda = cafes.some((o) => { const [u, v] = en(o); return o !== c && u > x && u - x < 20 && Math.abs(v - y) < 5; });
      return h('button', { class: `punto ${n ? '' : 'lleno'} ${izquierda ? 'izq' : ''}`, 'aria-pressed': String(c.id === actual), 'data-foco': `p${c.id}`,
        'aria-label': `${c.nombre}, ${c.colonia}, ${n} mesas libres`, style: `left:${x}%;top:${y / alto * 100}%`, onclick: () => alElegir(c.id) }, String(n), h('span', {}, c.colonia));
    }));
}
