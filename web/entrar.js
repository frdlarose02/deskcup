// Acceso del personal: cada cafetería entra con su propia clave.
import { h, pedir } from './comun.js';

const $ = (s) => document.querySelector(s);
const MEMORIA = 'deskcup-personal';

/** Espera a que la clave funcione y devuelve cómo llamar al API de esa cafetería. */
export async function entrar() {
  const { api } = await (await fetch('config.json')).json();
  const { cafeterias } = await pedir(api, '/cafeterias');
  $('#cafe').append(...cafeterias.map((c) => h('option', { value: c.id }, `${c.nombre}, ${c.colonia}`)));
  const abrir = async ({ cafe, clave }) => {
    const llamar = (ruta, opciones) => pedir(api, `/cafeterias/${cafe}${ruta}`, { ...opciones, clave });
    await llamar('/resumen');
    sessionStorage.setItem(MEMORIA, JSON.stringify({ cafe, clave }));
    $('#entrar').hidden = true;
    $('#trabajo').hidden = false;
    return { llamar, cafe: cafeterias.find((c) => c.id === cafe) };
  };
  const previa = JSON.parse(sessionStorage.getItem(MEMORIA) ?? 'null');
  if (previa) {
    try { return await abrir(previa); } catch { sessionStorage.removeItem(MEMORIA); }
  }
  return new Promise((listo) => {
    $('#entrar').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { listo(await abrir({ cafe: $('#cafe').value, clave: $('#clave').value })); } catch (x) { $('#entrar .error').textContent = x.message; }
    });
  });
}
