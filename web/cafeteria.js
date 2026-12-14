import { dinero, fecha, h, hora, momento, poner, rango } from './comun.js';
import { entrar } from './entrar.js';
import { dibujarQR } from './qr.js';

const $ = (s) => document.querySelector(s);
let anterior = '';
let llamar;

const ESTADOS = { pagada: 'Pagada', apartada: 'Esperando pago', vencida: 'Venció sin pago', revision: 'En revisión' };
const MOTIVOS = {
  pago_repetido: 'Pagaron dos veces el mismo código', monto_distinto: 'El monto no coincide',
  pago_tardio: 'Pagaron después de vencer', horario_ocupado: 'La mesa ya era de alguien más',
  sin_reserva: 'No corresponde a ninguna reserva',
};

const tabla = (titulos, filas) => h('table', {},
  h('thead', {}, h('tr', {}, titulos.map((t) => h('th', { scope: 'col' }, t)))), h('tbody', {}, filas));

async function accion(boton, ruta, cuerpo) {
  boton.disabled = true;
  try {
    const r = await llamar(ruta, { metodo: 'POST', cuerpo });
    anterior = '';
    await cargar();
    if (r.pagos === 0) $('#fallo').textContent = 'Pey no registra ningún pago para ese código.';
  } catch (e) { $('#fallo').textContent = e.message; boton.disabled = false; }
}

function pintar(p) {
  $('#nombre').textContent = p.cafeteria;
  const cifra = (valor, texto) => h('div', {}, h('b', {}, String(valor)), texto);
  const pct = p.horasDisponibles ? Math.round(100 * p.horasMesa / p.horasDisponibles) : 0;
  poner($('#cifras'),
    cifra(dinero(p.cobradoCentavos), 'cobrado con CoDi'),
    p.listaCentavos !== p.cobradoCentavos && cifra(dinero(p.listaCentavos), 'a precio de lista'),
    cifra(`${pct}%`, `de ocupación: ${p.horasMesa} de ${p.horasDisponibles} horas de mesa`),
    cifra(p.paneles, p.paneles === 1 ? 'panel rentado' : 'paneles rentados'),
    cifra(p.cafes, p.cafes === 1 ? 'café servido' : 'cafés servidos'));

  $('#revisiones').hidden = !p.revisiones.length;
  poner($('#revisiones'), h('h2', {}, 'Pagos por revisar'),
    tabla(['Qué pasó', 'Recibido', 'Esperado', 'Referencia', 'Cómo lo resolviste'], p.revisiones.map((r) => h('tr', {},
      h('td', {}, MOTIVOS[r.motivo], h('small', {}, momento(r.pagadoEn))),
      h('td', {}, dinero(r.centavos)), h('td', {}, r.esperado ? dinero(r.esperado) : 'Sin dato'),
      h('td', {}, r.folio ?? 'Sin dato', h('small', {}, r.txId)),
      h('td', {}, h('form', { class: 'resolver', onsubmit: (e) => {
        e.preventDefault();
        accion(e.target.querySelector('button'), `/revisiones/${encodeURIComponent(r.txId)}/resolver`, { nota: e.target.nota.value });
      } }, h('input', { class: 'entrada', name: 'nota', required: true, maxlength: 200, placeholder: 'Devuelto por transferencia', 'aria-label': 'Cómo lo resolviste' }),
      h('button', { class: 'boton claro' }, 'Cerrar caso')))))));

  $('#ocupacion').hidden = !p.ocupacion.length;
  poner($('#ocupacion'), h('h2', {}, 'Mesas ocupadas durante el día'),
    h('div', { class: 'grafica', role: 'img', 'aria-label': p.ocupacion.filter((x) => x.mesas).map((x) => `${hora(x.desde)}: ${x.mesas}`).join(', ') || 'Sin mesas ocupadas' },
      p.ocupacion.map((x, i) => h('div', { title: `${hora(x.desde)}: ${x.mesas} de ${p.mesas} mesas` },
        h('i', { style: `height:${100 * x.mesas / p.mesas}%` }), i % 4 === 0 && h('span', {}, hora(x.desde))))));

  poner($('#reservas'), h('h2', {}, 'Reservas del día'),
    p.reservas.length ? tabla(['Horario', 'Mesa', 'Nombre', 'Estado', 'Cobrado', 'Referencia', 'Llegada'], p.reservas.map((r) => h('tr', {},
      h('td', {}, rango(r.desde, r.hasta), r.esExtension && h('small', {}, 'Hora agregada')),
      h('td', {}, r.mesa, r.panel && h('small', {}, 'Con panel')), h('td', {}, r.nombre),
      h('td', {}, h('span', { class: `estado ${r.estado}` }, ESTADOS[r.estado]), r.pagadaEn && h('small', {}, momento(r.pagadaEn))),
      h('td', {}, dinero(r.centavos), r.lista !== r.centavos && h('small', {}, `Lista ${dinero(r.lista)}`)),
      h('td', {}, r.folio, r.transaccion ? h('small', {}, r.transaccion)
        : h('small', {}, h('button', { class: 'boton claro', onclick: (e) => accion(e.target, `/reservas/${encodeURIComponent(r.id)}/verificar`) }, 'Verificar con Pey'))),
      h('td', {}, r.esExtension ? '' : r.llegada ? hora(r.llegada) : 'Sin llegar')))) : h('p', {}, 'Todavía no hay reservas para este día.'),
    p.claveCafeteria && h('p', {}, `Clave para el personal de ${p.cafeteria}: `, h('b', {}, p.claveCafeteria)));
}

async function cargar() {
  const p = await llamar(`/resumen?fecha=${$('#fecha').value}`);
  const texto = JSON.stringify({ ...p, ahora: 0 });
  // No se repinta si nada cambió ni mientras alguien escribe una nota.
  if (texto === anterior || document.activeElement?.name === 'nota') return;
  anterior = texto;
  $('#fallo').textContent = '';
  pintar(p);
}
const recargar = () => cargar().catch((e) => { $('#fallo').textContent = e.message; });

$('#fecha').value = fecha(Date.now() / 1000);
$('#fecha').addEventListener('change', recargar);
try {
  const sesion = await entrar();
  llamar = sesion.llamar;
  await recargar();
  setInterval(() => { if (!document.hidden) recargar(); }, 5000);
  $('#codigos div').replaceChildren(...sesion.cafe.mesas.map((m) => {
    const enlace = new URL(`index.html?mesa=${sesion.cafe.id}.${m.id}`, location.href).href;
    return h('a', { href: enlace }, dibujarQR(enlace, `Código de la mesa ${m.id}`).svg, `Mesa ${m.id}`);
  }));
} catch (e) { $('#entrar .error').textContent = e.message; }
