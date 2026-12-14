// Utilidades compartidas por la app y las pantallas.
const ZONA = 'America/Mexico_City';
const formato = (opciones) => new Intl.DateTimeFormat('es-MX', { timeZone: ZONA, ...opciones });
const fHora = formato({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fDia = formato({ weekday: 'long', day: 'numeric', month: 'long' });
const fCorto = formato({ weekday: 'short', day: 'numeric' });
const fMomento = formato({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fDinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export const hora = (s) => fHora.format(s * 1000);
export const dia = (s) => fDia.format(s * 1000);
export const diaCorto = (s) => fCorto.formatToParts(s * 1000)
  .filter((p) => p.type !== 'literal').map((p) => p.value.replace('.', '')).join(' ');
export const momento = (s) => fMomento.format(s * 1000);
export const dinero = (centavos) => fDinero.format(centavos / 100);
export const rango = (a, b) => `${hora(a)} a ${hora(b)}`;
export const fecha = (s) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(s * 1000);
export const codigo = (c) => `${c.slice(0, 3)} ${c.slice(3)}`;

/** Crea un elemento. El texto siempre entra como texto, nunca como HTML. */
export function h(etiqueta, atributos = {}, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...validos(hijos));
  return e;
}
const validos = (hijos) => hijos.flat().filter((x) => x !== null && x !== undefined && x !== false);

/** Reemplaza el contenido de un elemento, con las mismas reglas que h(). */
export const poner = (e, ...hijos) => e.replaceChildren(...validos(hijos));

export async function pedir(api, ruta, { cuerpo, clave, metodo } = {}) {
  let r;
  try {
    r = await fetch(api + ruta, {
      method: metodo ?? (cuerpo ? 'POST' : 'GET'),
      headers: {
        ...(cuerpo && { 'content-type': 'application/json' }),
        ...(clave && { 'x-clave-operador': clave }),
      },
      body: cuerpo && JSON.stringify(cuerpo),
    });
  } catch {
    throw Object.assign(new Error('No hay conexión. Revisa tu internet e intenta de nuevo.'), { red: true });
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    const mensaje = datos.error ?? (r.status === 429 ? 'Hay mucha demanda. Espera unos segundos.' : 'Algo falló. Intenta de nuevo.');
    throw Object.assign(new Error(mensaje), { estado: r.status });
  }
  return datos;
}

export const horas = (n) => (n === 1 ? '1 hora' : `${n} horas`);

/** Distancia en línea recta, en kilómetros. */
export function distancia(a, b) {
  const r = Math.PI / 180;
  const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r);
  return Math.hypot(x, (b.lat - a.lat) * r) * 6371;
}
export const lejos = (km) => (km < 1 ? `a ${Math.max(50, Math.round(km * 20) * 50)} m` : `a ${km.toFixed(1)} km`);
