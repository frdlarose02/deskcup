import qrcode from './vendor/qrcode.js';
import { h } from './comun.js';

export function dibujarQR(texto, etiqueta) {
  const qr = qrcode(0, 'M');
  qr.addData(texto, 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${n + 6} ${n + 6}`, role: 'img', 'aria-label': etiqueta, 'shape-rendering': 'crispEdges' })) svg.setAttribute(k, v);
  const trazo = document.createElementNS(ns, 'path');
  trazo.setAttribute('d', d);
  svg.append(trazo);
  return { svg, qr, n };
}

export function guardarQR({ qr, n }, nombre) {
  const m = 12;
  const lienzo = h('canvas', { width: (n + 8) * m, height: (n + 8) * m });
  const c = lienzo.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, lienzo.width, lienzo.height);
  c.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) c.fillRect((x + 4) * m, (y + 4) * m, m, m);
  h('a', { href: lienzo.toDataURL('image/png'), download: nombre }).click();
}
