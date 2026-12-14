// El plano de la zona de trabajo: piso, barra, ventanas, plantas y mesas.
import { h, hora, fecha } from './comun.js';

const NS = 'http://www.w3.org/2000/svg';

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
  return lados.map(([u, v]) => s('rect', { x: m.x + m.w * u - 2.6, y: v ? m.y + m.h + 0.4 : m.y - 4, width: 5.2, height: 3.6, rx: 1.4, fill: '#748280' }));
}

export function plano(cafe, { libres, minutos = {}, desde, elegida, conPanel, alElegir }) {
  const p = cafe.plano;
  const [bx, by, bw, bh] = p.barra;
  const fondo = s('svg', { viewBox: '-1 -1 102 62', 'aria-hidden': 'true' },
    s('rect', { x: 0, y: 0, width: 100, height: 60, rx: 1, fill: 'var(--marfil)', stroke: '#55676b', 'stroke-width': 0.55 }),
    ...p.ventanas.map(([a, b, c, d]) => s('path', { d: `M${a} ${b}L${c} ${d}`, stroke: '#98b9c0', 'stroke-width': 1.5 })),
    s('rect', { x: bx, y: by, width: bw, height: bh, rx: 1.6, fill: 'var(--azul)' }),
    s('text', { x: bx + bw / 2, y: by + bh / 2, fill: '#fff', 'font-size': 3.3, 'text-anchor': 'middle', 'dominant-baseline': 'central',
      ...(bh > bw && { transform: `rotate(-90 ${bx + bw / 2} ${by + bh / 2})` }) }, 'Barra'),
    ...p.plantas.map(([x, y]) => s('g', { transform: `translate(${x} ${y})` },
      s('circle', { r: 2.2, fill: 'var(--terracota)' }),
      ...Array.from({ length: 8 }, (_, i) => s('ellipse', {
        cy: -1.65, rx: 0.95, ry: i % 2 ? 1.8 : 2.2, transform: `rotate(${i * 45 + 12})`,
        fill: ['#365646', '#98ae89', 'var(--verde)', '#739277'][i % 4],
      })))),

    ...cafe.mesas.flatMap(sillas));
  const marcada = cafe.mesas.find((m) => m.id === elegida);
  if (marcada && conPanel) fondo.append(s('path', { class: 'fieltro', d: panel(marcada), pathLength: 1 }));
  return h('div', { class: 'plano', role: 'group', 'aria-label': `Mesas de ${cafe.nombre}` }, fondo,
    cafe.mesas.map((m) => {
      const libre = libres.includes(m.id);
      const n = minutos[m.id] ?? (libre ? null : 0);
      const duracion = n === null ? '' : n >= 1440 ? '24 h+' : n === 30 ? '30 min' : `${n / 60} h`;
      const fin = desde + n * 60;
      const limite = n > 0 && n < 1440 ? `hasta ${hora(fin)}${fecha(fin) !== fecha(desde) ? ' (+1)' : ''}` : '';
      const texto = n ? `${duracion} ${n === 60 ? 'libre' : 'libres'} ${limite}`.trim() : '';
      const etiqueta = `Mesa ${m.id}, ${m.lugares === 1 ? '1 lugar' : `${m.lugares} lugares`}${texto ? ', ' + texto : ''}, ${libre ? 'disponible' : 'no disponible'}`;
      return h('button', {
        class: `mesa ${libre ? 'libre' : 'ocupada'}`, disabled: !libre, 'aria-pressed': String(m.id === elegida), 'data-foco': `m${m.id}`,
        'aria-label': etiqueta, title: etiqueta,
        style: `left:${(m.x + 1) / 1.02}%;top:${(m.y + 1) / 0.62}%;width:${m.w / 1.02}%;height:${m.h / 0.62}%`,
        onclick: () => alElegir(m.id),
      }, h('b', {}, m.id),
      duracion && h('span', { class: 'tiempoLibre' }, duracion),
      limite && h('span', { class: 'finLibre' }, limite));
    }));
}

/** Vista local de CDMX. Puntos geográficos y referencias esquemáticas, sin peticiones de ubicación. */
export function mapa(cafes, yo, { actual, libres, alElegir }) {
  // Encuadre de la red, independiente de la distancia de quien consulta.
  const k = Math.cos(19.4 * Math.PI / 180);
  const lat = cafes.map(c => c.lat);
  const lng = cafes.map(c => c.lng);
  const centroX = (Math.min(...lng) + Math.max(...lng)) / 2;
  const centroY = (Math.min(...lat) + Math.max(...lat)) / 2;
  const paso = Math.max((Math.max(...lng) - Math.min(...lng)) * k / 52,
    (Math.max(...lat) - Math.min(...lat)) / 63, 0.0001);
  const xy = (latitud, longitud) => [50 + (longitud - centroX) * k / paso, 45 + (centroY - latitud) / paso];
  const trazo = puntos => 'M' + puntos.map(p => xy(...p).join(',')).join('L');
  const plano = s('svg', { viewBox: '0 0 100 90', 'aria-hidden': 'true' });
  // Referencias simplificadas para reconocer el entorno, no para indicar rutas.
  for (const parque of [
    [[19.425,-99.214],[19.426,-99.187],[19.421,-99.175],[19.411,-99.188],[19.409,-99.211]],
    [[19.36,-99.174],[19.362,-99.167],[19.356,-99.166],[19.355,-99.172]],
    [[19.4,-99.177],[19.4,-99.173],[19.397,-99.173],[19.397,-99.177]],
  ]) plano.append(s('path', { d: trazo(parque) + 'Z', fill: '#c1d9bc' }));
  const vias = [
    [[19.408,-99.226],[19.421,-99.18],[19.437,-99.148],[19.453,-99.137]],
    [[19.465,-99.15],[19.426,-99.162],[19.411,-99.168],[19.396,-99.173],[19.375,-99.179],[19.325,-99.189]],
    [[19.473,-99.205],[19.425,-99.2],[19.396,-99.19],[19.374,-99.19],[19.345,-99.202],[19.329,-99.209]],
    [[19.46,-99.14],[19.416,-99.144],[19.372,-99.156],[19.334,-99.151]],
    [[19.399,-99.207],[19.404,-99.184],[19.406,-99.175],[19.413,-99.129]],
    [[19.365,-99.207],[19.369,-99.185],[19.373,-99.16],[19.363,-99.123]],
    [[19.382,-99.194],[19.386,-99.16],[19.393,-99.114]],
  ];
  for (const via of vias) {
    const d = trazo(via);
    plano.append(s('path', { d, stroke: '#dbd9cd', 'stroke-width': 1.6, fill: 'none' }),
      s('path', { d, stroke: '#fffefa', 'stroke-width': 1, fill: 'none' }));
  }
  for (const [texto, a, b, giro] of [
    ['Chapultepec', 19.416, -99.198, 0], ['Insurgentes', 19.39, -99.179, -73],
    ['Periférico', 19.37, -99.199, -72], ['Viaducto', 19.412, -99.137, -9],
  ]) {
    const [x, y] = xy(a, b);
    plano.append(s('text', { x, y, transform: `rotate(${giro} ${x} ${y})`, 'text-anchor': 'middle',
      'font-size': 2.7, fill: '#596e65', 'font-weight': 550 }, texto));
  }
  const [u, v] = yo ? xy(yo.lat, yo.lng) : [-1, -1];
  const visible = u > 2 && u < 98 && v > 2 && v < 88;
  if (visible) {
    plano.append(s('circle', { cx: u, cy: v, r: 5, fill: '#d97b5940' }),
      s('circle', { cx: u, cy: v, r: 1.6, fill: 'var(--terracota)', stroke: '#fff', 'stroke-width': .55 }));
  }
  return h('div', { class: 'mapa', role: 'group', 'aria-label': 'Mapa de zonas. El número indica las mesas libres.' }, plano,
    h('span', { class: 'norte' }, '↑ N'),
    h('span', { class: 'leyendaMapa' }, 'Mapa de zonas · Mesas libres'),
    cafes.map(c => {
      const [x, y] = xy(c.lat, c.lng);
      const n = libres(c);
      const lado = x < 46 ? 'izq' : '';
      return h('button', { class: `punto ${n ? '' : 'lleno'} ${lado}`, 'aria-pressed': String(c.id === actual),
        'data-foco': `p${c.id}`, 'aria-label': `${c.nombre}, ${c.colonia}, ${n} mesas libres`,
        style: `left:${x}%;top:${y / 90 * 100}%`, onclick: () => alElegir(c.id) },
        String(n), h('span', {}, c.colonia));
    }));
}
