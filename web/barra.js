import { dia, h, hora, poner, rango } from './comun.js';
import { entrar } from './entrar.js';

const $ = (s) => document.querySelector(s);
const video = $('#video');
const lienzo = document.createElement('canvas');
const c = lienzo.getContext('2d', { willReadFrequently: true });
let ocupado = false;
let ultimo = { pase: '', en: 0 };
let llamar;

const RECHAZOS = {
  temprano: (r) => ['Llegó antes', `La reserva de ${r.nombre} es ${dia(r.desde)}, de ${rango(r.desde, r.hasta)}.`],
  vencido: (r) => ['Su tiempo terminó', `El pase de ${r.nombre} fue válido hasta las ${hora(r.hasta)}.`],
  otra_cafeteria: (r) => ['Es otra cafetería', `${r.nombre} reservó en ${r.cafeteria}.`],
  invalido: () => ['No hay reserva pagada', 'El código no corresponde a ninguna reserva pagada. Pide que abra su pase otra vez.'],
};

const vacio = () => $('#persona').replaceChildren(h('p', {}, 'Aquí aparecerá la mesa, el café y los premios de quien llegue.'));

function pintar(pase, r) {
  const caja = $('#persona');
  caja.className = `persona ${r.pasa ? 'si' : 'no'}`;
  if (!r.pasa) {
    const [titulo, texto] = RECHAZOS[r.resultado](r);
    return poner(caja, h('h2', {}, titulo), h('p', {}, texto));
  }
  const espera = r.siguienteCafe && r.siguienteCafe > r.ahora;
  const hacer = (ruta, cuerpo) => async (e) => {
    e.target.disabled = true;
    try { pintar(pase, await llamar(ruta, { cuerpo: { pase, ...cuerpo } })); } catch (x) { $('#fallo').textContent = x.message; }
  };
  poner(caja,
    h('p', { class: 'mesaGrande' }, 'Mesa ', h('b', {}, r.mesa)),
    h('h2', {}, r.nombre),
    h('p', {}, `Hasta las ${hora(r.hasta)}. ${r.visitas === 1 ? 'Es su primera visita.' : `Lleva ${r.visitas} visitas.`}`),
    r.panel && h('p', { class: 'llevar' }, 'Entrégale un panel de privacidad'),
    h('div', { class: 'accion' }, h('span', {}, h('b', {}, r.cafes === 1 ? '1 café servido' : `${r.cafes} cafés servidos`), espera && h('small', {}, `El siguiente es a las ${hora(r.siguienteCafe)}`)),
      h('button', { class: 'boton', disabled: espera, onclick: hacer('/barra/cafe') }, 'Servir café')),
    r.premios.map((p) => h('div', { class: 'accion' }, h('span', {}, h('b', {}, p.texto), h('small', {}, `Premio de su visita ${p.visita}`)),
      h('button', { class: 'boton', onclick: hacer('/barra/premio', { visita: p.visita }) }, 'Entregar premio'))));
}

async function revisar(pase) {
  if (ocupado) return;
  ocupado = true;
  $('#fallo').textContent = '';
  try { pintar(pase, await llamar('/barra/validar', { cuerpo: { pase } })); $('#codigo').value = ''; } catch (e) { $('#fallo').textContent = e.message; }
  ocupado = false;
}

function mirar() {
  if (!ocupado && video.readyState === video.HAVE_ENOUGH_DATA) {
    const escala = Math.min(1, 640 / video.videoWidth);
    lienzo.width = video.videoWidth * escala;
    lienzo.height = video.videoHeight * escala;
    c.drawImage(video, 0, 0, lienzo.width, lienzo.height);
    const img = c.getImageData(0, 0, lienzo.width, lienzo.height);
    const pase = window.jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' })?.data;
    // Mientras el mismo pase siga frente a la cámara no se vuelve a consultar.
    if (pase && (pase !== ultimo.pase || Date.now() - ultimo.en > 4000)) revisar(pase);
    if (pase) ultimo = { pase, en: Date.now() };
  }
  setTimeout(mirar, 150);
}

$('#encender').addEventListener('click', async () => {
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    await video.play();
    video.hidden = false;
    $('#sinCamara').hidden = true;
    mirar();
  } catch {
    $('#avisoCamara').textContent = 'No pudimos usar la cámara. Revisa el permiso del navegador o escribe el código.';
  }
});
$('#manual').addEventListener('submit', (e) => { e.preventDefault(); revisar($('#codigo').value); });
vacio();
try { ({ llamar } = await entrar()); } catch (e) { $('#entrar .error').textContent = e.message; }
