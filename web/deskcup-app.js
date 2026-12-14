// <deskcup-app api="https://…" cafe="…"> — encontrar mesa, pagar con CoDi y recibir el pase.
// Vive en un Shadow DOM para que el tema del sitio que lo inserta no lo rompa.
// La ubicación se usa solo aquí, en el navegador: nunca se envía al servidor.
import { codigo, dia, diaCorto, dinero, distancia, fecha, h, hora, horas, lejos, pedir, rango } from './comun.js';
import { mapa, plano, ZONAS } from './plano.js';
import { dibujarQR, guardarQR } from './qr.js';
import { ESTILO } from './deskcup-estilo.js';

const HORA = 3600;
const BLOQUE = 1800;
const LUGARES = {
  Polanco: [19.4335, -99.1955], 'Roma Norte': [19.4190, -99.1630], Condesa: [19.4125, -99.1740], Centro: [19.4326, -99.1332],
  Narvarte: [19.3960, -99.1540], 'Del Valle': [19.3840, -99.1680], Coyoacán: [19.3500, -99.1620], 'Santa Fe': [19.3595, -99.2590],
};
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
  #temporizadores = [];
  #turno = 0;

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
    this.#enlazar(null);
    await this.#cargar();
    this.#temporizadores.push(setInterval(() => { if (!document.hidden) this.#cargar().catch(() => {}); }, 15000));
  }

  /** Si la hora elegida ya pasó (por ejemplo, con la página abierta un rato), toma la siguiente. */
  #ajustarHora() {
    const s = this.#sel;
    if (s.fecha && this.#llegadas(s.fecha).includes(s.desde)) return;
    const hoy = fecha(this.#ahora());
    s.fecha = this.#llegadas(hoy).length ? hoy : fecha(this.#ahora() + 86400);
    [s.desde] = this.#llegadas(s.fecha);
  }

  async #cargar(error) {
    const turno = ++this.#turno;
    const s = this.#sel;
    this.#ajustarHora();
    const red = await pedir(this.api, `/disponibilidad?desde=${s.desde}&horas=${s.horas}`);
    if (turno !== this.#turno || this.#reserva) return; // ya se eligió otra cosa
    this.#red = red.cafeterias;
    this.#desfase = red.ahora - Date.now() / 1000;
    s.cafe ??= (this.#ordenadas().find((c) => this.#libres(c).length) ?? this.#ordenadas()[0]).id;
    const d = await pedir(this.api, `/cafeterias/${s.cafe}/dia?fecha=${s.fecha}`);
    if (turno !== this.#turno || this.#reserva) return;
    this.#dia = d;
    if (s.mesa && !this.#libres(this.cafe).includes(s.mesa)) {
      error ??= `La mesa ${s.mesa} no está libre a esa hora. Elige otra del plano.`;
      s.mesa = null;
    }
    if (!this.#red[s.cafe].paneles) s.panel = false;
    this.#pintar(error);
  }

  #cambiar(cambio) {
    Object.assign(this.#sel, cambio);
    this.#cargar().catch((e) => this.#pintar(e.message));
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

  #filtros() {
    const s = this.#sel;
    const hoy = this.#ahora();
    const dias = Array.from({ length: this.catalogo.maxDias }, (_, i) => hoy + i * 86400).filter((t) => this.#llegadas(fecha(t)).length);
    const campo = (texto, control) => h('label', {}, texto, control);
    const opcion = (valor, texto, actual) => h('option', { value: valor, selected: String(valor) === String(actual) }, texto);
    return h('div', { class: 'filtros' },
      campo('Día', h('select', { 'data-foco': 'fDia', onchange: (e) => {
        const f = e.target.value;
        const mismas = this.#llegadas(f);
        // Si nadie eligió hora: lo antes posible hoy, y las 10:00 cualquier otro día.
        const reloj = this.#horaElegida ?? (f === fecha(hoy) ? null : '10:00');
        this.#cambiar({ fecha: f, desde: mismas.find((t) => hora(t) === reloj) ?? mismas[0] });
      } }, dias.map((t) => opcion(fecha(t), fecha(t) === fecha(hoy) ? 'Hoy' : dia(t), s.fecha)))),
      campo('Llegas a las', h('select', { 'data-foco': 'fHora', onchange: (e) => this.#llegar(Number(e.target.value)) },
        this.#llegadas(s.fecha).map((t) => opcion(t, hora(t), s.desde)))),
      campo('Te quedas', h('select', { 'data-foco': 'fHoras', onchange: (e) => this.#cambiar({ horas: Number(e.target.value) }) },
        Array.from({ length: this.catalogo.maxHoras }, (_, i) => opcion(i + 1, horas(i + 1), s.horas)))),
      this.lista.length > 1 && campo('Cerca de', h('select', { 'data-foco': 'fLugar', onchange: (e) => {
        if (e.target.value === 'gps') return this.#usarUbicacion();
        const p = LUGARES[e.target.value];
        if (p) this.#ubicar({ lat: p[0], lng: p[1], nombre: e.target.value });
      } }, opcion('', 'Elige tu zona', this.#yo ? '-' : ''), opcion('gps', 'Mi ubicación', this.#yo?.nombre === 'Tu ubicación' ? 'gps' : '-'),
      Object.keys(LUGARES).map((l) => opcion(l, l, this.#yo?.nombre)))));
  }

  #lista() {
    const ver = (cafe) => {
      this.#cambiar({ cafe, mesa: null });
      if (this.#caja.clientWidth < 860) this.#caja.querySelector('.detalle').scrollIntoView({ behavior: 'smooth' });
    };
    // Una ubicación muy lejana encogería el mapa hasta volverlo inútil.
    const yo = this.#yo && this.lista.some((c) => distancia(this.#yo, c) < 25) ? this.#yo : null;
    return h('div', { class: 'cerca' },
      this.#avisoLugar && h('p', { class: 'nota', role: 'status' }, this.#avisoLugar),
      mapa(this.lista, yo, { actual: this.#sel.cafe, libres: (c) => this.#libres(c).length, alElegir: ver }),
      h('div', { class: 'cafes' }, this.#ordenadas().map((c) => {
        const r = this.#red[c.id];
        return h('button', { class: 'cafe', 'aria-pressed': String(c.id === this.#sel.cafe), 'data-foco': `c${c.id}`, onclick: () => ver(c.id) },
          h('span', {}, h('b', {}, c.nombre), h('small', {}, c.colonia, this.#yo && `, ${lejos(distancia(this.#yo, c))}`)),
          h('span', { class: 'dato' }, h('b', {}, `${dinero(c.centavosHora).replace('.00', '')} la hora`),
            h('small', { class: r.mesas.length ? 'si' : '' }, !r.abierta ? 'No abre en ese horario' : r.mesas.length ? `${r.mesas.length} de ${c.mesas.length} mesas libres` : 'Llena en ese horario')));
      })));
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
    const teniaPanel = !!this.#caja.querySelector('.fieltro');
    const mesa = c.mesas.find((m) => m.id === s.mesa);
    const premio = this.#tarjeta?.premios.find((p) => p.tipo === 'descuento');
    const pct = premio && s.descuento ? this.catalogo.premios.find((p) => p.tipo === 'descuento').porcentaje : 0;
    const bruto = c.centavosHora * s.horas + (s.panel ? this.catalogo.panelCentavos : 0);
    const total = bruto - Math.floor(bruto * pct / 100);
    const hasta = s.desde + s.horas * HORA;
    const boton = h('button', { class: 'principal', 'data-foco': 'pagar', disabled: !mesa, onclick: () => this.#apartar(boton, premio) },
      mesa ? `Apartar mesa ${mesa.id} por ${dinero(total)}` : 'Toca una mesa libre del plano');

    const detalle = h('section', { class: 'detalle', 'aria-label': c.nombre },
      h('header', {}, h('div', {}, h('h2', {}, c.nombre), h('p', {}, c.detalle)),
        h('dl', { class: 'medidas' }, h('div', {}, h('dt', {}, 'Internet'), h('dd', {}, `${c.mbps} Mbps`)),
          h('div', {}, h('dt', {}, 'Horario'), h('dd', {}, c.cierra - c.abre === 24 ? '24 horas' : `${c.abre}:00 a ${c.cierra}:00`)))),
      h('p', { class: 'estado', role: 'status' }, !r.abierta ? `Cerrada ${dia(s.desde)} de ${rango(s.desde, hasta)}. Prueba otra hora.`
        : r.mesas.length ? `${dia(s.desde).replace(/^./, (x) => x.toUpperCase())}, de ${rango(s.desde, hasta)}` : `Llena de ${rango(s.desde, hasta)}. Abajo puedes ver a qué hora hay lugar.`),
      plano(c, { libres: r.mesas, elegida: s.mesa, conPanel: s.panel, alElegir: (id) => { s.mesa = id; this.#pintar(); } }),
      h('ul', { class: 'zonas' }, Object.entries(ZONAS).map(([z, color]) => h('li', {}, h('i', { style: `background:${color}` }), z)),
        h('li', {}, h('i', { class: 'ocupada' }), 'No disponible')),
      this.#huecos(),
      h('div', { class: 'reservar' },
        h('div', { class: 'incluye' },
          h('h3', {}, mesa ? `Mesa ${mesa.id}, para ${mesa.lugares === 1 ? 'una persona' : `${mesa.lugares} personas`}` : 'Tu mesa incluye'),
          h('ul', {},
            h('li', {}, 'Contactos al alcance de la mano'),
            h('li', {}, `Café ilimitado para una persona, uno cada ${this.catalogo.cafeCadaMin} minutos`),
            h('li', {}, 'Red de internet solo para quien reserva'),
            h('li', {}, mesa ? `Ambiente de ${mesa.zona.toLowerCase()}` : 'Zona de trabajo separada del resto'))),
        h('div', { class: 'forma' },
          h('label', { class: 'opcion' }, h('input', { type: 'checkbox', checked: s.panel, disabled: !r.paneles, 'data-foco': 'panel', onchange: (e) => { s.panel = e.target.checked; this.#pintar(); } }),
            h('span', {}, h('b', {}, `Panel de privacidad, ${dinero(this.catalogo.panelCentavos).replace('.00', '')} por visita`),
              h('small', {}, r.paneles ? `Se coloca en tu mesa al llegar. ${r.paneles === 1 ? 'Queda 1' : `Quedan ${r.paneles}`}.` : r.abierta ? 'Ya no quedan en ese horario.' : 'Elige un horario en que abra la cafetería.'))),
          premio && h('label', { class: 'opcion' }, h('input', { type: 'checkbox', checked: s.descuento, 'data-foco': 'desc', onchange: (e) => { s.descuento = e.target.checked; this.#pintar(); } }),
            h('span', {}, h('b', {}, premio.texto), h('small', {}, 'Lo ganaste con tus visitas.'))),
          h('label', { class: 'campo' }, 'Nombre para tu pase',
            h('input', { value: s.nombre, maxlength: 40, autocomplete: 'given-name', 'data-foco': 'nombre', oninput: (e) => { s.nombre = e.target.value; } })),
          boton,
          h('p', { class: 'error', role: 'alert' }, error),
          h('p', { class: 'nota' }, this.catalogo.demoCentavos
            ? `Demostración: hoy se cobran ${dinero(this.catalogo.demoCentavos)} de verdad, con CoDi, y no se devuelven.`
            : 'Las cancelaciones y devoluciones las atiende la cafetería; el pago no se revierte solo.'))));

    this.#caja.replaceChildren(this.#pendientes(), this.#filtros(),
      h('div', { class: this.lista.length > 1 ? 'red' : '' }, this.lista.length > 1 && this.#lista(), detalle), this.#pintarTarjeta());
    if (teniaPanel) this.#caja.querySelector('.fieltro')?.classList.add('quieto');
    this.#caja.querySelector('.barras')?.scrollTo(barrido, 0);
    const foco = activo && this.#caja.querySelector(`[data-foco="${activo}"]`);
    if (foco) { foco.focus({ preventScroll: true }); if (activo === 'nombre') foco.setSelectionRange(cursor, cursor); }
  }

  #pendientes() {
    const vivas = (memoria.leer().reservas ?? []).filter((x) => x.hasta > this.#ahora());
    return vivas.length ? h('div', { class: 'pendientes' }, vivas.map((x) => h('button', { class: 'secundario', onclick: async () => {
      try { this.#mostrar(await pedir(this.api, `/reservas/${encodeURIComponent(x.id)}`)); } catch (e) { this.#pintar(e.message); }
    } }, `Tu pase: ${x.cafeNombre}, ${fecha(x.desde) === fecha(this.#ahora()) ? 'hoy' : diaCorto(x.desde)} ${hora(x.desde)}`))) : '';
  }

  #pintarTarjeta() {
    const t = this.#tarjeta;
    const metas = new Map(this.catalogo.premios.map((p) => [p.visita, p.texto]));
    const llenos = t?.enVuelta ?? 0;
    const n = Math.max(...metas.keys());
    return h('section', { class: 'tarjeta' },
      h('div', {}, h('h2', {}, t ? `${t.nombre}, llevas ${t.visitas === 1 ? '1 visita' : `${t.visitas} visitas`}` : 'Cada visita suma'),
        h('p', {}, t ? `${t.siguiente.faltan === 1 ? 'Te falta 1 visita' : `Te faltan ${t.siguiente.faltan} visitas`} para tu siguiente premio: ${t.siguiente.texto.toLowerCase()}.`
          : 'Tu tarjeta se crea sola con tu primera reserva y funciona en todas las cafeterías. La barra la sella cuando llegas.'),
        t?.premios.length ? h('p', {}, h('b', {}, 'Por usar: '), t.premios.map((p) => p.texto).join('; ')) : ''),
      h('ol', { class: 'sellos', 'aria-label': `${llenos} de ${n} visitas` }, Array.from({ length: n }, (_, i) => i + 1).map((i) =>
        h('li', { class: `${i <= llenos ? 'sellado' : ''} ${metas.has(i) ? 'meta' : ''}` }, h('i', {}, i <= llenos ? '' : String(i)), metas.has(i) && h('span', {}, metas.get(i))))));
  }

  async #apartar(boton, premio) {
    const s = this.#sel;
    if (!s.nombre.trim()) {
      this.#caja.querySelector('.reservar .error').textContent = 'Escribe tu nombre para el pase.';
      return this.#caja.querySelector('[data-foco=nombre]').focus();
    }
    boton.disabled = true;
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
      this.#mostrar(v);
    } catch (e) {
      await this.#cargarTarjeta();
      await this.#cargar(e.message).catch(() => this.#pintar(e.message));
      this.#temporizadores.push(setInterval(() => { if (!document.hidden) this.#cargar().catch(() => {}); }, 15000));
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
    this.#caja.replaceChildren(h('div', { class: 'cobro' },
      h('div', { class: 'marco' }, h('div', { class: 'qr' }, dibujo.svg)),
      h('div', { class: 'texto' },
        h('h2', { tabindex: -1 }, `Paga ${dinero(v.centavos)} y la mesa ${v.mesa} es tuya`),
        h('p', {}, `${v.cafeNombre}, ${dia(v.desde)}, de ${rango(v.desde, v.hasta)}${v.panel ? ', con panel' : ''}.`,
          v.centavos !== v.lista && ` Precio de lista: ${dinero(v.lista)}.`),
        h('div', { class: 'espera' }, reloj, h('span', { role: 'status' }, 'La mesa está apartada para ti. Si el tiempo se acaba, se libera.'), h('div', { class: 'linea' }, barra)),
        h('ol', {},
          h('li', {}, 'Abre la app de tu banco y entra a CoDi.'),
          h('li', {}, 'Escanea el código y revisa el concepto: ', h('b', {}, v.concepto), '.'),
          h('li', {}, 'Autoriza. Esta pantalla cambia sola cuando llega tu pago.')),
        h('p', { class: 'nota' }, '¿Estás en el mismo celular? Guarda el código y ábrelo desde tu banco si lo permite, o abre el enlace en otra pantalla.'),
        h('div', { class: 'acciones' }, h('button', { class: 'secundario', onclick: () => guardarQR(dibujo, `deskcup-${v.folio}.png`) }, 'Guardar código'), copiar))));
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
