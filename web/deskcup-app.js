// <deskcup-app api="https://…" cafe="…"> — encontrar mesa, pagar con CoDi y recibir el pase.
// Vive en un Shadow DOM para que el tema del sitio que lo inserta no lo rompa.
// La ubicación se usa solo aquí, en el navegador: nunca se envía al servidor.
import { codigo, dia, diaCorto, dinero, distancia, fecha, h, hora, horas, lejos, pedir, rango } from './comun.js';
import { mapa, plano } from './plano.js';
import { dibujarQR, guardarQR } from './qr.js';
import { ESTILO } from './deskcup-estilo.js';

const HORA = 3600;
const BLOQUE = 1800;
const LUGARES = {
  Polanco: [19.4335, -99.1955], 'Roma Norte': [19.4190, -99.1630], Condesa: [19.4125, -99.1740], Centro: [19.4326, -99.1332],
  'Del Valle': [19.3840, -99.1680], Coyoacán: [19.3500, -99.1620],
};
const trazos = {
  zona: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  dia: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m-7 3h2',
  hora: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2',
  tiempo: 'M9 2h6m-3 0v3m6 2 2-2m0 8a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 13l3-4',
  buscar: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  mapa: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3ZM9 3v15m6-12v15',
  lista: 'M4 5h1m4 0h11M4 12h1m4 0h11M4 19h1m4 0h11',
  wifi: 'M2 8q10-8 20 0M5 12q7-6 14 0M8 16q4-4 8 0M12 19h.1',
  foto: 'M4 4h16v16H4ZM4 17l5-5 3 3 3-4 5 5M10 8a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
  plano: 'M3 3h18v18H3ZM3 12h9V3m0 18v-4m5-5h4',
  flecha: 'M4 12h16m-6-6 6 6-6 6',
  check: 'M5 12l4 4L19 6',
};
function icono(nombre) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icono');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', trazos[nombre]);
  svg.append(path);
  return svg;
}

function imagen(c, alt = '') {
  const img = h('img', { src: new URL(`fotos/${encodeURIComponent(c.id)}.jpg`, import.meta.url).href, alt });
  img.addEventListener('error', () => { img.src = new URL('fotos/cafe.jpg', import.meta.url).href; }, { once: true });
  return img;
}

const MEMORIA = 'deskcup';

const memoria = {
  leer() { try { return JSON.parse(localStorage.getItem(MEMORIA)) ?? {}; } catch { return {}; } },
  guardar(cambio) { try { localStorage.setItem(MEMORIA, JSON.stringify({ ...this.leer(), ...cambio })); } catch { /* sin almacenamiento, la app sigue funcionando */ } },
};

class DeskcupApp extends HTMLElement {
  #raiz = this.attachShadow({ mode: 'open' });
  #caja = h('div', { class: 'app' });
  #sel = { cafe: null, mesa: null, fecha: null, desde: null, horas: 2, panel: false, descuento: true, nombre: '' };
  #red = null;      // disponibilidad de toda la red para el horario elegido
  #dia = null;      // mesas libres durante el día en la cafetería elegida
  #yo = null;       // { lat, lng, nombre }
  #avisoLugar = '';
  #tarjeta = null;
  #reserva = null;
  #desfase = 0;
  #horaElegida = null;
  #horarioSugerido = null;
  #temporizadores = [];
  #turno = 0;
  #actualizando = false;
  #mapa = false;
  #marco = '';
  #ultimaConsulta = '';
  #foto = false;
  #ir(selector) {
    const nodo = this.#caja.querySelector(selector);
    if (!nodo) return;
    nodo.focus({ preventScroll: true });
    nodo.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  }
  verPremios() { this.#ir('.tarjeta'); }

  connectedCallback() {
    this.#raiz.replaceChildren(h('style', {}, ESTILO), this.#caja);
    if (this.api) this.#iniciar();
    document.addEventListener('visibilitychange', this.#alVolver);
  }

  disconnectedCallback() {
    this.#parar();
    document.removeEventListener('visibilitychange', this.#alVolver);
  }

  get api() { return (this.getAttribute('api') ?? '').replace(/\/+$/, ''); }
  get cafe() { return this.lista.find((c) => c.id === this.#sel.cafe); }
  #ahora() { return Date.now() / 1000 + this.#desfase; }
  // Al regresar de la app del banco se consulta de inmediato.
  #alVolver = () => { if (!document.hidden && this.#reserva) this.#consultar(); };
  #parar() { this.#temporizadores.forEach(clearInterval); this.#temporizadores = []; }

  async #iniciar() {
    this.#caja.replaceChildren(h('p', { class: 'cargando' }, 'Buscando mesas…'));
    try {
      this.catalogo = await pedir(this.api, '/cafeterias');
      this.#desfase = this.catalogo.ahora - Date.now() / 1000;
      const fija = this.getAttribute('cafe');
      this.lista = this.catalogo.cafeterias.filter((c) => !fija || c.id === fija);
      if (!this.lista.length) throw new Error('La cafetería configurada no existe.');
      const guardado = memoria.leer();
      this.#sel.nombre = guardado.nombre ?? '';
      await this.#cargarTarjeta();

      const id = new URLSearchParams(location.hash.slice(1)).get('reserva');
      if (id) {
        try { return this.#mostrar(await pedir(this.api, `/reservas/${encodeURIComponent(id)}`)); } catch (e) { if (e.red) throw e; }
      }
      // El QR pegado en una mesa abre la app con esa mesa elegida: ?mesa=tres-tazas.2
      const [cafe, mesa] = (new URLSearchParams(location.search).get('mesa') ?? '').split('.');
      if (this.lista.some((c) => c.id === cafe)) Object.assign(this.#sel, { cafe, mesa, horas: 1 });
      await this.#explorar();
    } catch (e) {
      this.#caja.replaceChildren(h('div', { class: 'cargando' }, h('p', { class: 'error' }, e.message),
        h('button', { class: 'secundario', onclick: () => this.#iniciar() }, 'Volver a intentar')));
    }
  }

  async #cargarTarjeta() {
    const { socio } = memoria.leer();
    this.#tarjeta = socio ? await pedir(this.api, `/socios/${encodeURIComponent(socio)}`).catch(() => null) : null;
  }

  #enlazar(id) {
    history.replaceState(history.state, '', id ? `#reserva=${encodeURIComponent(id)}` : location.pathname + location.search);
  }

  // --------------------------------------------------------------- explorar
  #llegadas(f) {
    const limite = this.#ahora() - this.catalogo.tardeSeg;
    const inicio = Date.parse(`${f}T00:00:00-06:00`) / 1000;
    return Array.from({ length: 48 }, (_, i) => inicio + i * BLOQUE).filter((t) => t >= limite);
  }

  async #explorar() {
    this.#parar();
    this.#reserva = null;
    this.#ultimaConsulta = '';
    this.#enlazar(null);
    this.dispatchEvent(new CustomEvent('deskcup:estado', { detail: { estado: 'explorar' } }));
    // La primera visita busca el horario más cercano. Un QR en una mesa conserva su llegada.
    const sugerir = !this.#sel.desde && !this.#sel.mesa
      ? (this.lista.length === 1 ? this.lista[0].id : 'red') : null;
    await this.#cargar(undefined, sugerir);
    this.#temporizadores.push(setInterval(() => { if (!document.hidden) this.#cargar().catch(() => {}); }, 15000));
  }

  /** Si la hora elegida ya pasó (por ejemplo, con la página abierta un rato), toma la siguiente. */
  #ajustarHora() {
    const s = this.#sel;
    if (s.fecha && this.#llegadas(s.fecha).includes(s.desde)) return;
    const hoy = fecha(this.#ahora());
    s.fecha = this.#llegadas(hoy).length ? hoy : fecha(this.#ahora() + 86400);
    // Lo antes posible, para que el pase sirva en la barra casi al momento de pagar.
    [s.desde] = this.#llegadas(s.fecha);
  }

  async #cargar(error, sugerir = null) {
    const turno = ++this.#turno;
    const s = this.#sel;
    this.#ajustarHora();
    const consultaRed = (desde, alcance = null) => pedir(this.api,
      `/disponibilidad?desde=${desde}&horas=${s.horas}${alcance ? '&sugerir=' + encodeURIComponent(alcance) : ''}`);
    let red = await consultaRed(s.desde, sugerir);
    if (turno !== this.#turno || this.#reserva) return; // ya se eligió otra cosa
    if (sugerir && red.siguiente) {
      const anterior = s.desde;
      const proxima = await consultaRed(red.siguiente);
      if (turno !== this.#turno || this.#reserva) return;
      const alcance = sugerir === 'red' ? this.lista : this.lista.filter(c => c.id === sugerir);
      // Una disponibilidad puede cambiar mientras se consulta. No mostrar una sugerencia falsa.
      if (alcance.some(c => proxima.cafeterias[c.id]?.mesas.length)) {
        s.desde = proxima.desde;
        s.fecha = fecha(s.desde);
        s.mesa = null;
        this.#horarioSugerido = { anterior, desde: s.desde };
        if (sugerir !== 'red' && this.#horaElegida) this.#horaElegida = hora(s.desde);
        red = proxima;
      } else {
        error = 'Ese horario acaba de ocuparse. Intenta buscar otro.';
      }
    } else if (sugerir && Object.hasOwn(red, 'siguiente') && !this.lista.some(c => (sugerir === 'red' || c.id === sugerir) && red.cafeterias[c.id]?.mesas.length)) {
      error = 'No encontramos otro horario para esa duración. Prueba reservar menos horas.';
    }
    if (this.#horarioSugerido?.desde !== s.desde) this.#horarioSugerido = null;
    this.#red = red.cafeterias;
    this.#desfase = red.ahora - Date.now() / 1000;
    s.cafe ??= (this.#ordenadas().find((c) => this.#libres(c).length) ?? this.#ordenadas()[0]).id;
    const d = await pedir(this.api, `/cafeterias/${s.cafe}/dia?fecha=${s.fecha}`);
    if (turno !== this.#turno || this.#reserva) return;
    // El sondeo no debe desmontar un formulario o una lista que no cambiaron.
    const consulta = JSON.stringify([this.#contexto(), s.cafe, s.desde, s.horas, d.tramos, this.#red]);
    if (!error && !this.#actualizando && consulta === this.#ultimaConsulta) return;
    this.#ultimaConsulta = consulta;
    this.#dia = d;
    if (s.mesa && !this.#libres(this.cafe).includes(s.mesa)) {
      const minutos = this.#red[s.cafe].minutosLibres?.[s.mesa];
      error ??= minutos
        ? `La mesa ${s.mesa} solo está libre hasta las ${hora(s.desde + minutos * 60)}. Ajusta la duración o elige otra mesa.`
        : `La mesa ${s.mesa} no está libre a esa hora. Elige otra del plano.`;
      s.mesa = null;
    }
    if (!this.#red[s.cafe].paneles) s.panel = false;
    this.#actualizando = false;
    this.#pintar(error);
  }

  #cambiar(cambio, sugerir = null) {
    if ('fecha' in cambio || 'desde' in cambio || 'horas' in cambio || 'cafe' in cambio) this.#horarioSugerido = null;
    Object.assign(this.#sel, cambio);
    this.#actualizando = true;
    const detalle = this.#caja.querySelector('.detalle');
    detalle.inert = true;
    detalle.setAttribute('aria-busy', 'true');
    const carga = this.#cargar(undefined, sugerir);
    const turno = this.#turno;
    return carga.catch((e) => {
      if (turno !== this.#turno || this.#reserva) return;
      this.#pintar(e.message);
    });
  }

  #llegar(desde) {
    this.#horaElegida = hora(desde);
    this.#cambiar({ desde });
  }

  #libres = (c) => this.#red[c.id].mesas;

  #ordenadas() {
    if (!this.#yo) return this.lista;
    return [...this.lista].sort((a, b) => distancia(this.#yo, a) - distancia(this.#yo, b));
  }

  #ubicar(lugar) {
    this.#foto = false;
    this.#yo = lugar;
    this.#avisoLugar = '';
    const cerca = this.#ordenadas().find((c) => this.#libres(c).length) ?? this.#ordenadas()[0];
    this.#cambiar({ cafe: cerca.id, mesa: null });
  }

  #usarUbicacion() {
    this.#avisoLugar = 'Buscando tu ubicación…';
    this.#pintar();
    const fallo = () => { this.#avisoLugar = 'No pudimos obtener tu ubicación. Elige tu zona en la lista.'; this.#pintar(); };
    if (!navigator.geolocation) return fallo();
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => this.#ubicar({ lat: coords.latitude, lng: coords.longitude, nombre: 'Tu ubicación' }),
      fallo, { timeout: 8000, maximumAge: 60000 });
  }

  #controlLlegada(foco) {
    const s = this.#sel;
    return h('select', { 'data-foco': foco, onchange: e => this.#llegar(Number(e.target.value)) },
      this.#llegadas(s.fecha).map(t => h('option', { value: t, selected: t === s.desde }, hora(t))));
  }

  #controlDuracion(foco) {
    return h('select', { 'data-foco': foco, onchange: e => this.#cambiar({ horas: Number(e.target.value) }) },
      Array.from({ length: this.catalogo.maxHoras }, (_, i) =>
        h('option', { value: i + 1, selected: i + 1 === this.#sel.horas }, horas(i + 1))));
  }

  #horarioPlano(hasta) {
    const s = this.#sel;
    return h('div', { class: 'turno', role: 'group', 'aria-label': 'Horario de tu mesa' },
      h('label', {}, h('span', {}, icono('hora'), 'Llegada'), this.#controlLlegada('pHora')),
      h('label', {}, h('span', {}, icono('tiempo'), 'Duración'), this.#controlDuracion('pHoras')),
      h('div', { class: 'salida', role: 'status' }, h('span', {}, 'Salida'),
        h('b', {}, hora(hasta)), fecha(hasta) !== s.fecha && h('small', {}, 'Día siguiente')));
  }

  #filtros() {
    const s = this.#sel;
    const hoy = this.#ahora();
    const dias = Array.from({ length: this.catalogo.maxDias }, (_, i) => hoy + i * 86400).filter((t) => this.#llegadas(fecha(t)).length);
    const campo = (tipo, texto, control) => h('label', {}, icono(tipo), h('span', {}, texto), control);
    const opcion = (valor, texto, actual) => h('option', { value: valor, selected: String(valor) === String(actual) }, texto);
    return h('div', { class: 'filtros' },
      this.lista.length > 1 && campo('zona', 'Ubicación', h('select', { 'data-foco': 'fLugar', onchange: (e) => {
        if (e.target.value === 'gps') return this.#usarUbicacion();
        if (!e.target.value) return this.#ubicar(null);
        const p = LUGARES[e.target.value];
        if (p) this.#ubicar({ lat: p[0], lng: p[1], nombre: e.target.value });
      } }, opcion('', 'Todas las zonas', this.#yo ? '-' : ''), opcion('gps', 'Mi ubicación', this.#yo?.nombre === 'Tu ubicación' ? 'gps' : '-'),
      Object.keys(LUGARES).map((l) => opcion(l, l, this.#yo?.nombre)))),
      campo('dia', 'Fecha', h('select', { 'data-foco': 'fDia', onchange: (e) => {
        const f = e.target.value;
        const mismas = this.#llegadas(f);
        // Si nadie eligió hora: lo antes posible hoy, y las 10:00 cualquier otro día.
        const reloj = this.#horaElegida ?? (f === fecha(hoy) ? null : '10:00');
        this.#cambiar({ fecha: f, desde: mismas.find((t) => hora(t) === reloj) ?? mismas[0] });
      } }, dias.map((t) => opcion(fecha(t), fecha(t) === fecha(hoy) ? 'Hoy' : dia(t), s.fecha)))),
      campo('hora', 'Llegada', this.#controlLlegada('fHora')),
      campo('tiempo', 'Duración', this.#controlDuracion('fHoras')),
      h('button', { class: 'principal buscar', 'data-foco': 'buscar', onclick: () => this.#ir(this.lista.length > 1 ? '.cerca' : '.detalle') },
        icono('buscar'), this.lista.length > 1 ? 'Ver espacios' : 'Ver mesas'));
  }

  // El diálogo va fuera de la lista para conservar el zoom al actualizar las mesas.
  #verCalles() {
    const { lat, lng, nombre, colonia } = this.cafe;
    const caja = [lng - 0.008, lat - 0.006, lng + 0.008, lat + 0.006].map(n => n.toFixed(6)).join(',');
    const params = new URLSearchParams({ bbox: caja, layer: 'mapnik', marker: [lat, lng].join(',') });
    const cerrar = () => modal.close();
    const modal = h('dialog', { class: 'calles', 'aria-label': 'Mapa de ' + nombre,
      onclose: () => { modal.remove(); this.#caja.querySelector('[data-foco=calles]')?.focus({ preventScroll: true }); } },
      h('header', {}, h('div', {}, h('h3', {}, nombre), h('small', {}, colonia + ' · Ubicación de ejemplo')),
        h('button', { class: 'vista', onclick: cerrar, autofocus: true }, 'Cerrar')),
      navigator.onLine === false
        ? h('p', { class: 'nota' }, 'Sin conexión. Vuelve al mapa de zonas para elegir otra cafetería.')
        : h('iframe', { title: 'Calles de ' + colonia, src: 'https://www.openstreetmap.org/export/embed.html?' + params,
          referrerpolicy: 'no-referrer' }),
      h('a', { href: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=16/${lat}/${lng}`,
        target: '_blank', rel: 'noopener noreferrer' }, 'Abrir en OpenStreetMap ↗'));
    this.#raiz.append(modal);
    modal.showModal();
  }

  #lista() {
    const mover = (paso) => {
      const lista = this.#caja.querySelector('.cafes');
      const tarjetas = [...lista.children];
      const indice = tarjetas.findIndex((t) => t.offsetLeft > lista.scrollLeft + 8);
      const destino = paso > 0 ? (lista.scrollLeft + lista.clientWidth >= lista.scrollWidth - 3 ? tarjetas[0] : tarjetas[indice])
        : lista.scrollLeft < 8 ? tarjetas.at(-1) : tarjetas.findLast((t) => t.offsetLeft < lista.scrollLeft - 8);
      lista.scrollLeft = destino?.offsetLeft ?? 0;
    };
    const ver = (cafe) => {
      if (cafe === this.#sel.cafe && !this.#actualizando) return;
      this.#foto = false;
      this.#cambiar({ cafe, mesa: null });
    };
    return h('div', { class: 'cerca', tabindex: -1 },
      h('div', { class: 'encabezado' }, h('h2', {}, 'Cafeterías ', h('span', {}, String(this.lista.length))),
        h('div', { class: 'controles' },
          h('button', { class: 'paso', 'aria-label': 'Cafetería anterior', 'data-foco': 'anterior', onclick: () => mover(-1) }, icono('flecha')),
          h('button', { class: 'paso', 'aria-label': 'Siguiente cafetería', 'data-foco': 'siguiente', onclick: () => mover(1) }, icono('flecha')),
          h('button', { class: 'vista', 'data-foco': 'mapa', 'aria-expanded': String(this.#mapa), 'aria-controls': 'mapa-red',
            onclick: () => {
              this.#mapa = !this.#mapa;
              this.#pintar();
              if (this.#mapa) this.#caja.querySelector('.mapaRed').scrollIntoView({ block: 'nearest' });
            } },
          icono(this.#mapa ? 'lista' : 'mapa'), this.#mapa ? 'Ocultar mapa' : 'Ver mapa'))),
      this.#avisoLugar && h('p', { class: 'nota', role: 'status' }, this.#avisoLugar),
      this.#mapa && h('section', { id: 'mapa-red', class: 'mapaRed', 'aria-label': 'Cafeterías en Ciudad de México' },
        mapa(this.lista, this.#yo, { actual: this.#sel.cafe, libres: (c) => this.#libres(c).length, alElegir: ver }),
        h('div', { class: 'mapaPie' },
          h('div', { class: 'sedeMapa', role: 'status' }, ...this.#datosMapa()),
          h('button', { class: 'vista', 'data-foco': 'calles', onclick: () => this.#verCalles() }, icono('zona'), 'Ver calles')),
        h('button', { class: 'principal', 'data-foco': 'verMesas', onclick: () => this.#ir('.detalle') }, 'Ver mesas', icono('flecha'))),
      h('div', { class: 'cafes' }, this.#ordenadas().map((c) => {
        return h('button', { class: 'cafe', 'aria-pressed': String(c.id === this.#sel.cafe), 'data-foco': `c${c.id}`, onclick: () => ver(c.id) },
          imagen(c),
          h('span', { class: 'nombre' }, h('b', {}, c.nombre), h('small', {}, c.colonia, this.#yo && ` · ${lejos(distancia(this.#yo, c))}`),
            this.#cupo(c)),
          h('span', { class: 'dato' }, h('b', {}, dinero(c.centavosHora).replace('.00', '')), ' / h'));
      })));
  }

  #cupo(c) {
    const r = this.#red[c.id];
    const n = r.mesas.length;
    return h('small', { class: n ? 'cupo si' : 'cupo' },
      !r.abierta ? 'Fuera de horario' : n ? `${n} ${n === 1 ? 'mesa libre' : 'mesas libres'}` : 'Sin mesas libres');
  }

  #actualizarCupos() {
    for (const c of this.lista) {
      const cupo = this.#caja.querySelector(`[data-foco="c${c.id}"]`)?.querySelector('.cupo');
      if (!cupo) continue;
      const nuevo = this.#cupo(c);
      if (cupo.textContent === nuevo.textContent) continue;
      cupo.replaceWith(nuevo);
      const punto = this.#caja.querySelector(`[data-foco="p${c.id}"]`);
      if (punto) {
        const n = this.#libres(c).length;
        punto.firstChild.textContent = String(n);
        punto.classList.toggle('lleno', !n);
        punto.setAttribute('aria-label', `${c.nombre}, ${c.colonia}, ${n} mesas libres`);
      }
    }
  }

  #datosMapa() {
    const c = this.cafe;
    return [h('b', {}, c.nombre), h('small', {}, c.colonia, ' · ', dinero(c.centavosHora).replace('.00', ''), ' / h')];
  }

  // Los controles de búsqueda no dependen de cuál cafetería se esté viendo.
  #contexto() {
    const diaSeleccionado = this.#sel.fecha;
    const hoy = fecha(this.#ahora());
    return JSON.stringify([diaSeleccionado, hoy, this.#llegadas(hoy)[0],
      this.#yo, this.#avisoLugar, this.#mapa, this.#pasesVigentes()]);
  }

  #marcarCafe() {
    for (const cafe of this.lista) {
      const seleccionada = String(cafe.id === this.#sel.cafe);
      for (const prefijo of ['c', 'p']) {
        const control = this.#caja.querySelector(`[data-foco="${prefijo}${cafe.id}"]`);
        if (control && control.getAttribute('aria-pressed') !== seleccionada) control.setAttribute('aria-pressed', seleccionada);
      }
    }
    this.#caja.querySelector('.sedeMapa')?.replaceChildren(...this.#datosMapa());
  }

  #huecos() {
    const s = this.#sel;
    // Una barra por hora: se toma la media hora más llena.
    const porHora = new Map();
    for (const t of this.#dia.tramos) {
      const clave = t.desde - (t.desde % HORA);
      const previo = porHora.get(clave);
      if (!previo || t.libres < previo.libres) porHora.set(clave, { desde: previo?.desde ?? t.desde, libres: t.libres });
    }
    if (!porHora.size) return h('p', { class: 'nota' }, 'Ya no hay horarios este día. Elige otro.');
    return h('div', { class: 'huecos' }, h('p', { class: 'nota' }, 'Mesas libres por hora'),
      h('div', { class: 'barras' }, [...porHora].map(([clave, x]) => h('button', {
        'aria-pressed': String(clave >= s.desde - (s.desde % HORA) && clave < s.desde + s.horas * HORA), disabled: !x.libres, 'data-foco': `t${clave}`,
        'aria-label': `${hora(x.desde)}, ${x.libres} mesas libres`, onclick: () => this.#llegar(x.desde),
      }, h('i', { style: `height:${6 + 30 * x.libres / this.#dia.mesas}px` }), h('b', {}, String(x.libres)), hora(clave).slice(0, 2)))));
  }

  #pintar(error = '') {
    const s = this.#sel;
    const c = this.cafe;
    const r = this.#red[c.id];
    const enfocado = this.#raiz.activeElement;
    const activo = enfocado?.dataset?.foco;
    const cursor = enfocado?.selectionStart;
    const barrido = this.#caja.querySelector('.barras')?.scrollLeft ?? 0;
    const listaX = this.#caja.querySelector('.cafes')?.scrollLeft ?? 0;
    const anterior = this.#caja.querySelector('.cafe[aria-pressed=true]')?.dataset.foco;
    const horarios = this.#caja.querySelector('.horarios')?.open;
    const teniaPanel = !!this.#caja.querySelector('.fieltro');
    const mesa = c.mesas.find((m) => m.id === s.mesa);
    const premio = this.#tarjeta?.premios.find((p) => p.tipo === 'descuento');
    const pct = premio && s.descuento ? this.catalogo.premios.find((p) => p.tipo === 'descuento').porcentaje : 0;
    const bruto = c.centavosHora * s.horas + (s.panel ? this.catalogo.panelCentavos : 0);
    const total = bruto - Math.floor(bruto * pct / 100);
    const hasta = s.desde + s.horas * HORA;
    const minutos = r.minutosLibres ?? {};
    const ventana = mesa && minutos[mesa.id];
    const finMesa = ventana && s.desde + ventana * 60;
    const demo = this.catalogo.demoCentavos;
    const precio = dinero(total).replace('.00', '');
    const cobro = demo ? dinero(demo) : dinero(total);
    const boton = h('button', { class: 'principal', 'data-foco': 'pagar', disabled: !mesa || this.#actualizando, onclick: () => this.#apartar(boton, premio) },
      mesa ? `Apartar y pagar ${cobro} con CoDi` : 'Elige una mesa en el plano');

    const detalle = h('section', { class: 'detalle', tabindex: -1, 'aria-label': c.nombre },
      this.#actualizando && h('p', { class: 'error', role: 'alert' }, error || 'Actualizando disponibilidad…'),
      h('header', {}, h('div', {}, h('h2', {}, c.nombre),
        h('div', { class: 'medidas' }, h('span', {}, icono('zona'), c.colonia),
          h('span', {}, icono('wifi'), `${c.mbps} Mbps`),
          h('span', {}, icono('hora'), c.cierra - c.abre === 24 ? '24 horas' : `${c.abre}:00 – ${c.cierra}:00`))),
        h('button', { class: 'vista', 'data-foco': 'foto', onclick: () => { this.#foto = !this.#foto; this.#pintar(); } },
          icono(this.#foto ? 'plano' : 'foto'), this.#foto ? 'Ver plano' : 'Ver foto')),
      h('p', { class: 'descripcion' }, c.detalle),
      this.#horarioSugerido && h('div', { class: 'sugerencia', role: 'status' }, icono('hora'),
        h('div', {}, h('b', {}, 'Te sugerimos el primer horario con mesa disponible'),
          h('small', {}, `No había mesas para toda tu estancia a las ${hora(this.#horarioSugerido.anterior)}. Nueva llegada: ${diaCorto(s.desde)} a las ${hora(s.desde)}.`))),
      h('div', { class: 'lineaPlano' }, h('h3', {}, this.#foto ? 'El espacio' : 'Elige tu mesa'),
        h('p', { class: 'estado', role: 'status' }, `${diaCorto(s.desde)} · Horas libres desde las ${hora(s.desde)}`)),
      this.#foto ? h('div', { class: 'fotografia' }, imagen(c, `Interior ilustrativo de ${c.nombre}`), h('button', { class: 'principal', onclick: () => { this.#foto = false; this.#pintar(); this.#ir('.detalle'); } }, 'Elegir en el plano')) : plano(c, { libres: r.mesas, minutos, desde: s.desde, elegida: s.mesa, conPanel: s.panel, alElegir: (id) => { s.mesa = id; this.#pintar(); } }),
      !this.#foto && h('ul', { class: 'disponibilidad', 'aria-label': 'Disponibilidad de mesas' },
        h('li', {}, h('i', { class: 'libre' }), 'Disponible'),
        h('li', {}, h('i', { class: 'ocupada' }), 'No disponible')),
      this.#horarioPlano(hasta),
      r.mesas.length > 0 && Object.values(minutos).some(n => n > 0 && n < s.horas * 60) &&
        h('p', { class: 'nota avisoTurno' }, 'Las mesas en gris no cubren toda tu estancia. Puedes elegir una duración menor.'),
      !r.mesas.length && h('div', { class: 'avisoTurno sinMesas' },
        h('p', { role: 'status' }, !r.abierta ? 'La cafetería está cerrada durante parte o todo ese horario. Ajusta la llegada o la duración.'
          : 'Ninguna mesa está libre durante toda tu estancia. Prueba otra hora o una duración menor.'),
        h('button', { class: 'secundario', 'data-foco': 'siguienteHora', disabled: this.#actualizando,
          onclick: () => this.#cambiar({ mesa: null }, c.id) }, 'Buscar el siguiente horario', icono('flecha'))),
      !this.#actualizando && !mesa && error && h('p', { class: 'error avisoTurno', role: 'alert' }, error),
      mesa && h('div', { class: 'resumen' },
        h('div', { class: 'resumenDatos', role: 'status' },
          h('span', { class: 'resumenCheck', 'aria-hidden': 'true' }, icono('check')),
          h('div', { class: 'resumenMesa' }, h('b', {}, `Mesa ${mesa.id} · ${c.nombre}`),
            h('small', {}, `${diaCorto(s.desde)} · ${rango(s.desde, hasta)}`)),
          h('div', { class: 'resumenPrecio' }, h('b', {}, precio), h('small', {}, demo ? 'Precio de lista' : 'Total MXN'),
            demo && h('small', { class: 'cobroDemo' }, `Pagas ${cobro}`))),
        h('button', { class: 'principal', 'data-foco': 'continuar', disabled: this.#actualizando, onclick: () => this.#ir('.reservar') }, 'Continuar', icono('flecha'))),
      h('details', { class: 'horarios', open: horarios || !r.mesas.length },
        h('summary', {}, 'Disponibilidad por hora'), this.#huecos()),
      h('div', { class: 'reservar', tabindex: -1 },
        h('div', { class: 'incluye' },
          h('h3', {}, mesa ? `Mesa ${mesa.id}, para ${mesa.lugares === 1 ? 'una persona' : `${mesa.lugares} personas`}` : 'Tu mesa incluye'),
          ventana > 0 && h('p', { class: 'limiteMesa' }, ventana >= 1440 ? 'Libre al menos 24 h.'
            : `Libre hasta las ${hora(finMesa)}${fecha(finMesa) !== s.fecha ? ' del día siguiente' : ''}.`),
          h('ul', {},
            h('li', {}, 'Contactos al alcance de la mano'),
            h('li', {}, `Café ilimitado para una persona, uno cada ${this.catalogo.cafeCadaMin} minutos`),
            h('li', {}, 'Red de internet solo para quien reserva'),
            h('li', {}, 'Zona de trabajo separada del resto'))),
        h('div', { class: 'forma' },
          h('label', { class: 'opcion' }, h('input', { type: 'checkbox', checked: s.panel, disabled: !r.paneles, 'data-foco': 'panel', onchange: (e) => { s.panel = e.target.checked; this.#pintar(); } }),
            h('span', {}, h('b', {}, `Panel de privacidad, ${dinero(this.catalogo.panelCentavos).replace('.00', '')} por visita`),
              h('small', {}, r.paneles ? `Se coloca en tu mesa al llegar. ${r.paneles === 1 ? 'Queda 1' : `Quedan ${r.paneles}`}.` : r.abierta ? 'Ya no quedan en ese horario.' : 'Elige un horario en que abra la cafetería.'))),
          premio && h('label', { class: 'opcion' }, h('input', { type: 'checkbox', checked: s.descuento, 'data-foco': 'desc', onchange: (e) => { s.descuento = e.target.checked; this.#pintar(); } }),
            h('span', {}, h('b', {}, premio.texto), h('small', {}, 'Lo ganaste con tus visitas.'))),
          h('label', { class: 'campo' }, 'Nombre para tu pase',
            h('input', { value: s.nombre, maxlength: 40, autocomplete: 'given-name', 'data-foco': 'nombre', oninput: (e) => { s.nombre = e.target.value; } })),
          mesa && h('div', { class: 'total' },
            h('div', { class: 'totalFila' }, h('span', {}, demo ? 'Precio de lista' : 'Total'), h('b', {}, `${precio} MXN`)),
            h('small', {}, `${diaCorto(s.desde)} · ${rango(s.desde, hasta)}${s.panel ? ' · Con panel' : ''}${pct ? ' · −' + pct + '%' : ''}`),
            demo && h('div', { class: 'totalFila totalDemo' }, h('span', {}, 'Cobro real de la demo'), h('b', {}, `${cobro} MXN`))),
          boton,
          h('p', { class: 'error', role: 'alert' }, mesa && !this.#actualizando && error),
          h('p', { class: 'nota' }, this.catalogo.demoCentavos
            ? `Demostración: hoy se cobran ${dinero(this.catalogo.demoCentavos)} de verdad, con CoDi, y no se devuelven.`
            : 'Las cancelaciones y devoluciones las atiende la cafetería; el pago no se revierte solo.'))));

    const previo = this.#caja.querySelector('.detalle');
    const marco = this.#contexto();
    if (previo && this.#marco === marco) {
      // Conservar los nodos del carrusel evita perder el foco y la posición al cambiar de sede.
      previo.replaceWith(detalle);
      this.#caja.querySelector('[data-foco=fHora]').value = String(s.desde);
      this.#caja.querySelector('[data-foco=fHoras]').value = String(s.horas);
      this.#marcarCafe();
      this.#actualizarCupos();
    } else {
      this.#marco = marco;
      this.#caja.replaceChildren(this.#filtros(), this.#pendientes(),
        h('div', { class: this.lista.length > 1 ? 'red' : '' }, this.lista.length > 1 && this.#lista(), detalle), this.#pintarTarjeta());
      const lista = this.#caja.querySelector('.cafes');
      if (lista) {
        const actual = lista.querySelector('[aria-pressed=true]');
        lista.scrollLeft = anterior === actual.dataset.foco ? listaX : actual.offsetLeft;
      }
    }
    if (teniaPanel) this.#caja.querySelector('.fieltro')?.classList.add('quieto');
    this.#caja.querySelector('.barras')?.scrollTo(barrido, 0);
    const foco = activo && this.#caja.querySelector(`[data-foco="${activo}"]`);
    if (foco && foco !== enfocado) { foco.focus({ preventScroll: true }); if (activo === 'nombre') foco.setSelectionRange(cursor, cursor); }
  }

  #pasesVigentes() {
    return (memoria.leer().reservas ?? []).filter((x) => x.hasta > this.#ahora());
  }

  #pendientes() {
    const vivas = this.#pasesVigentes();
    return vivas.length ? h('div', { class: 'pendientes' }, vivas.map((x) => h('button', { class: 'secundario', onclick: async () => {
      try { this.#mostrar(await pedir(this.api, `/reservas/${encodeURIComponent(x.id)}`)); } catch (e) { this.#pintar(e.message); }
    } }, `Tu pase: ${x.cafeNombre}, ${fecha(x.desde) === fecha(this.#ahora()) ? 'hoy' : diaCorto(x.desde)} ${hora(x.desde)}`))) : '';
  }

  #pintarTarjeta() {
    const t = this.#tarjeta;
    const metas = new Map(this.catalogo.premios.map((p) => [p.visita, p.texto]));
    const llenos = t?.enVuelta ?? 0;
    const n = Math.max(...metas.keys());
    return h('section', { class: 'tarjeta', tabindex: -1 },
      h('div', {}, h('h2', {}, t ? `${t.nombre}, llevas ${t.visitas === 1 ? '1 visita' : `${t.visitas} visitas`}` : 'Cada visita suma'),
        h('p', {}, t ? `${t.siguiente.faltan === 1 ? 'Te falta 1 visita' : `Te faltan ${t.siguiente.faltan} visitas`} para tu siguiente premio: ${t.siguiente.texto.toLowerCase()}.`
          : 'Tu tarjeta se crea sola con tu primera reserva y funciona en todas las cafeterías. La barra la sella cuando llegas.'),
        t?.premios.length ? h('p', {}, h('b', {}, 'Por usar: '), t.premios.map((p) => p.texto).join('; ')) : ''),
      h('ol', { class: 'sellos', 'aria-label': `${llenos} de ${n} visitas` }, Array.from({ length: n }, (_, i) => i + 1).map((i) =>
        h('li', { class: `${i <= llenos ? 'sellado' : ''} ${metas.has(i) ? 'meta' : ''}` }, h('i', {}, i <= llenos ? '' : String(i)), metas.has(i) && h('span', {}, metas.get(i))))),
      h('ul', { class: 'beneficios' }, [...metas].map(([i, texto]) => h('li', {}, h('b', {}, i + ' · '), texto))));
  }

  async #apartar(boton, premio) {
    const s = this.#sel;
    if (this.#actualizando) return;
    if (!s.nombre.trim()) {
      this.#caja.querySelector('.reservar .error').textContent = 'Escribe tu nombre para el pase.';
      return this.#caja.querySelector('[data-foco=nombre]').focus();
    }
    boton.disabled = true;
    this.#caja.inert = true;
    boton.textContent = 'Generando tu cobro…';
    this.#parar();
    this.#turno++;
    try {
      const v = await pedir(this.api, '/reservas', { cuerpo: {
        cafe: s.cafe, mesa: s.mesa, desde: s.desde, horas: s.horas, nombre: s.nombre, panel: s.panel,
        socio: memoria.leer().socio, premio: premio && s.descuento ? premio.visita : undefined,
      } });
      memoria.guardar({ socio: v.socio, nombre: s.nombre });
      s.mesa = null;
      this.#caja.inert = false;
      this.#mostrar(v);
    } catch (e) {
      await this.#cargarTarjeta();
      await this.#cargar(e.message).catch(() => this.#pintar(e.message));
      this.#temporizadores.push(setInterval(() => { if (!document.hidden) this.#cargar().catch(() => {}); }, 15000));
    } finally {
      this.#caja.inert = false;
    }
  }

  // ----------------------------------------------------------------- pagar
  #mostrar(v) {
    const antes = this.#reserva;
    this.#desfase = v.ahora - Date.now() / 1000;
    this.#reserva = v;
    const clave = (x) => JSON.stringify([x?.id, x?.estado, x?.confirmando, x?.pase]);
    if (clave(antes) === clave(v)) return;
    this.#parar();
    this.#enlazar(v.id);
    if (v.estado === 'pagada') {
      const otras = (memoria.leer().reservas ?? []).filter((x) => x.id !== v.pase.reserva && x.hasta > this.#ahora());
      memoria.guardar({ reservas: [...otras, { id: v.pase.reserva, cafeNombre: v.cafeNombre, desde: v.pase.desde, hasta: v.pase.hasta }] });
    }
    ({ apartada: () => this.#pintarCobro(v), pagada: () => this.#pintarPase(v, antes?.estado === 'apartada') }[v.estado]
      ?? (() => this.#pintarCierre(v)))();
    if (v.estado === 'apartada' || v.confirmando || v.estado === 'creando') this.#temporizadores.push(setInterval(() => this.#consultar(), 2000));
    if (v.estado === 'pagada' && this.#ahora() < v.pase.hasta) this.#temporizadores.push(setInterval(() => this.#consultar(), 10000));
    if (antes?.estado !== v.estado || antes?.id !== v.id) {
      this.#caja.querySelector('h2')?.focus({ preventScroll: true });
      this.scrollIntoView({ block: 'start' });
    }
    this.dispatchEvent(new CustomEvent('deskcup:estado', { detail: { estado: v.estado }, bubbles: true }));
  }

  async #consultar() {
    const id = this.#reserva?.id;
    try {
      const v = await pedir(this.api, `/reservas/${encodeURIComponent(id)}`);
      if (this.#reserva?.id !== id) return;
      if (v.pase?.llegada && !this.#reserva.pase?.llegada) await this.#cargarTarjeta();
      this.#mostrar(v);
    } catch { /* se reintenta en el siguiente ciclo */ }
  }

  async #salir() {
    await this.#cargarTarjeta();
    await this.#explorar().catch((e) => this.#caja.replaceChildren(h('p', { class: 'error cargando' }, e.message)));
  }

  #pintarCobro(v) {
    const dibujo = dibujarQR(v.qr, 'Código QR de cobro CoDi');
    const reloj = h('b', { class: 'reloj', role: 'timer' });
    const barra = h('i');
    const avanzar = () => {
      const r = Math.max(0, Math.floor(v.venceEn - this.#ahora()));
      reloj.textContent = `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`;
      barra.style.transform = `scaleX(${Math.min(1, r / this.catalogo.apartadoSeg)})`;
    };
    avanzar();
    const copiar = h('button', { class: 'secundario', onclick: async () => {
      try { await navigator.clipboard.writeText(location.href); copiar.textContent = 'Enlace copiado'; } catch { copiar.textContent = 'Copia la dirección del navegador'; }
    } }, 'Copiar enlace');
    const guardar = h('button', { class: 'secundario guardarQR', onclick: () => guardarQR(dibujo, `deskcup-${v.folio}.png`) }, 'Guardar QR');
    this.#caja.replaceChildren(h('div', { class: 'cobro' },
      h('div', { class: 'marco' }, h('div', { class: 'qr' }, dibujo.svg),
        guardar, h('p', { class: 'nota ayudaQR' }, 'Si pagas desde este celular, guarda el QR e impórtalo en tu app bancaria si lo permite.')),
      h('div', { class: 'texto' },
        h('h2', { tabindex: -1 }, `Paga ${dinero(v.centavos)} y la mesa ${v.mesa} es tuya`),
        h('p', {}, `${v.cafeNombre}, ${dia(v.desde)}, de ${rango(v.desde, v.hasta)}${v.panel ? ', con panel' : ''}.`),
        v.centavos !== v.lista && h('div', { class: 'importeDemo' },
          h('div', { class: 'totalFila' }, h('span', {}, 'Precio de lista'), h('b', {}, `${dinero(v.lista)} MXN`)),
          h('div', { class: 'totalFila totalDemo' }, h('span', {}, 'Cobro real de la demo'), h('b', {}, `${dinero(v.centavos)} MXN`)),
          h('small', {}, 'Este cobro simbólico es real y no se devuelve.')),
        h('div', { class: 'espera' }, reloj, h('span', { role: 'status' }, 'La mesa está apartada para ti. Si el tiempo se acaba, se libera.'), h('div', { class: 'linea' }, barra)),
        h('ol', {},
          h('li', {}, 'Abre la app de tu banco y entra a CoDi.'),
          h('li', {}, 'Escanea el código y revisa el concepto: ', h('b', {}, v.concepto), '.'),
          h('li', {}, 'Autoriza. Esta pantalla cambia sola cuando llega tu pago.')),
        h('p', { class: 'nota' }, 'Si tu banco no permite importar el QR, abre este enlace en otra pantalla para escanearlo.'),
        h('div', { class: 'acciones' }, copiar))));
    this.#temporizadores.push(setInterval(avanzar, 1000));
  }

  #pintarPase(v, recienPagada) {
    const p = v.pase;
    const ahora = this.#ahora();
    const termino = ahora >= p.hasta;
    const aviso = h('p', { class: 'error', role: 'alert' });
    const extender = h('button', { class: 'principal', onclick: async () => {
      extender.disabled = true;
      try {
        this.#mostrar(await pedir(this.api, `/reservas/${encodeURIComponent(v.id)}/extender`, { metodo: 'POST' }));
      } catch (e) { aviso.textContent = e.message; extender.disabled = false; }
    } }, 'Quedarme una hora más');
    const par = (t, ...d) => [h('dt', {}, t), h('dd', {}, ...d)];
    this.#caja.replaceChildren(h('div', { class: `cobro pase ${recienPagada ? 'nueva' : ''}` },
      h('div', { class: 'marco' }, h('div', { class: 'qr' }, dibujarQR(p.token, 'Código QR de tu pase').svg, h('b', { class: 'codigo' }, codigo(p.codigo)))),
      h('div', { class: 'texto' },
        h('h2', { tabindex: -1 }, termino ? 'Tu tiempo en la mesa terminó' : `La mesa ${v.mesa} es tuya`),
        h('p', { role: 'status' }, termino ? `Estuviste en ${v.cafeNombre} hasta las ${hora(p.hasta)}.`
          : p.llegada ? `Estás en ${v.cafeNombre} hasta las ${hora(p.hasta)}.` : 'Al llegar, muestra este código en la barra.'),
        h('dl', { class: 'ficha' },
          par('Dónde', `${v.cafeNombre}, ${v.colonia}`),
          par('Cuándo', `${dia(p.desde)}, de ${rango(p.desde, p.hasta)}`),
          p.panel && par('Panel', p.llegada ? 'Incluido' : 'Te lo entregan en la barra'),
          !termino && par('Internet', p.wifi ? [`Red ${p.wifi.red}`, h('br'), `Clave ${p.wifi.clave}`] : 'La clave aparece aquí 10 minutos antes de tu hora'),
          p.llegada && par('Café', p.cafes ? `${p.cafes === 1 ? '1 servido' : `${p.cafes} servidos`}${!termino ? (p.siguienteCafe > ahora ? `, el siguiente a las ${hora(p.siguienteCafe)}` : ', ya puedes pedir otro') : ''}` : 'Pide el primero en la barra'),
          par('Pagado', `${dinero(v.centavos)} con CoDi, referencia ${v.folio}`),
          par('Transacción', v.transaccion)),
        aviso,
        h('div', { class: 'acciones' }, !termino && extender, h('button', { class: 'secundario', onclick: () => this.#salir() }, termino ? 'Reservar otra mesa' : 'Volver a las cafeterías')))),
    this.#pintarTarjeta());
  }

  #pintarCierre(v) {
    const motivos = {
      monto_distinto: 'Recibimos un monto distinto al de tu reserva.',
      pago_tardio: 'Tu pago llegó después de que venció el apartado.',
      horario_ocupado: 'Tu pago tardó en confirmarse y la mesa ya estaba ocupada.',
    };
    const [titulo, texto] = {
      revision: ['Tu pago necesita revisión', `${motivos[v.motivo] ?? ''} ${v.cafeNombre} lo está revisando con la referencia ${v.folio}. No pagues de nuevo.`],
      vencida: v.confirmando
        ? ['El tiempo se acabó', 'Si pagaste en el último momento, estamos esperando la confirmación. No cierres esta pantalla.']
        : ['La mesa se liberó', 'El código venció sin recibir tu pago. No se te cobró nada; puedes volver a apartar.'],
      creando: ['Preparando tu cobro', 'Tarda unos segundos.'],
    }[v.estado] ?? ['No se generó el cobro', 'Tu mesa no quedó apartada. Vuelve a intentarlo.'];
    this.#caja.replaceChildren(h('div', { class: 'cierre', role: 'status' }, h('h2', { tabindex: -1 }, titulo), h('p', {}, texto),
      !v.confirmando && v.estado !== 'creando' && h('button', { class: 'principal', onclick: () => this.#salir() }, 'Buscar una mesa')));
  }
}

if (!customElements.get('deskcup-app')) customElements.define('deskcup-app', DeskcupApp);
