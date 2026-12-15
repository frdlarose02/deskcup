export const ESTILO = `
:host { --tinta:var(--dc-tinta); --azul:var(--dc-azul); --terracota:var(--dc-terracota);
  --marfil:var(--dc-marfil); --blanco:var(--dc-blanco); --verde:var(--dc-verde);
  --linea:var(--dc-linea); --suave:var(--dc-suave); --rojo:#a5281b;
  display:block; container-type:inline-size; scroll-margin-top:12px; color:var(--tinta); font-family:var(--dc-fuente); font-size:16px; line-height:1.45; text-align:left }
* { box-sizing:border-box }
h2,h3,p,dl,dd,ul,ol { margin:0; padding:0 } ul { list-style:none }
h2:focus { outline:none }
button,input,select { font:inherit; color:inherit } button { cursor:pointer; touch-action:manipulation } button:disabled { cursor:not-allowed }
:focus-visible { outline:3px solid var(--tinta); outline-offset:2px }
small { display:block; font-size:14px; color:var(--suave) }
.nota { font-size:14px; color:var(--suave) } .cargando { margin:0 3%; background:var(--blanco); border-radius:18px; padding:32px } .cargando button { margin-top:12px }
.error { color:var(--rojo); font-weight:600 } .error:empty { display:none }
.principal { border:0; border-radius:6px; background:var(--tinta); color:#fff; padding:15px 20px; font-size:18px; font-weight:700; width:100% }
.principal:hover:not(:disabled) { background:var(--azul) } .principal:disabled { background:#d8dcda; color:#45535a }
.secundario { border:1.5px solid var(--tinta); border-radius:6px; background:none; padding:10px 14px; font-weight:600; text-align:left } .secundario:hover { background:#fff }
.pendientes { display:flex; gap:8px; margin:20px 0 0; overflow-x:auto; scrollbar-width:thin } .pendientes button { flex:none }


.icono { width:18px; height:18px; stroke:currentColor; stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; fill:none; flex:none }
.principal,.secundario { border-radius:12px; font-size:16px }
.dato,.mesa,.filtros select,.total,.resumen { font-variant-numeric:tabular-nums }
.principal,.vista,.medidas span { display:inline-flex; align-items:center; justify-content:center; gap:9px }
.vista { border:1px solid var(--linea); padding:9px 14px; border-radius:24px; font-weight:500; background:var(--blanco); font-size:14px; white-space:nowrap }
.vista:hover,.secundario:hover { background:var(--marfil) }
.filtros { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); padding:10px; margin:0 10px; background:var(--blanco); border-radius:18px; box-shadow:0 9px 26px #2821160f,0 2px 6px #28211609; border:1px solid #172b3a0d }
.filtros label { min-width:0; display:grid; grid-template-columns:auto minmax(0,1fr); column-gap:9px; align-items:center; padding:7px 10px; color:var(--suave); font-size:13px; position:relative }
.filtros label:focus-within { background:#f0f4f1; border-radius:10px }
.filtros .icono { color:var(--tinta); width:19px; height:19px }
.filtros select { width:100%; grid-column:1/-1; color:var(--tinta); font-size:16px; font-weight:600; text-overflow:ellipsis; background:none; border:0; padding:4px 0; margin-left:-3px; outline:none; cursor:pointer }
.buscar { grid-column:1/-1; margin-top:6px; padding:12px 17px }
.red { display:grid; gap:16px; margin-top:24px }
.red > * { min-width:0 }
.cerca,.detalle,.reservar,.tarjeta { scroll-margin-top:14px; outline:none }
.encabezado,.lineaPlano,.resumen { display:flex; align-items:center; justify-content:space-between; gap:10px }
.controles { display:flex; gap:6px; align-items:center }
.paso { display:grid; place-items:center; width:36px; height:36px; border:1px solid var(--linea); border-radius:50%; background:#fff }
.paso:first-child { transform:rotate(180deg) }
.paso:hover { background:var(--marfil) }
.encabezado h2,.detalle h2 { font-size:24px; font-weight:700; line-height:1.14; letter-spacing:-.035em }
.encabezado h2 span { display:inline-block; background:#eae8de; font-size:14px; letter-spacing:0; padding:5px 9px; border-radius:20px; vertical-align:3px; margin-left:3px }

.mapaRed { margin:14px 0; padding:6px; background:var(--blanco); border:1px solid var(--linea); border-radius:20px }
.mapa { position:relative; overflow:hidden; isolation:isolate; border-radius:15px; background:#f0eee5; container-type:inline-size }
.mapa::before { content:''; position:absolute; inset:-35%; transform:rotate(-12deg); z-index:-1;
  background:repeating-linear-gradient(90deg,#ffffffa8 0 1px,transparent 1px 4.8cqw),
             repeating-linear-gradient(0deg,#ffffffa8 0 1px,transparent 1px 3.1cqw) }
.mapa svg { display:block; width:100%; aspect-ratio:10/9 }
.leyendaMapa,.norte { position:absolute; border-radius:12px; background:#fffffff2; padding:4px 9px; font-size:11px; font-weight:600 }
.leyendaMapa { bottom:7px; left:7px }
.norte { right:8px; top:8px }
.punto { position:absolute; display:grid; place-items:center; transform:translate(-50%,-50%); width:clamp(29px,9cqw,38px); aspect-ratio:1; padding:0;
  border:2px solid white; border-radius:50%; font-size:14px; color:white; background:var(--azul); font-weight:700; box-shadow:0 2px 6px #172b3a2e }
.punto::before { content:''; position:absolute; inset:-5px; border-radius:50% }
.punto span { position:absolute; left:calc(100% + 5px); top:50%; transform:translateY(-50%); white-space:nowrap; font-size:clamp(11px,3.35cqw,13px);
  font-weight:600; color:var(--tinta); padding:3px 6px; background:#fffffff2; border-radius:7px; box-shadow:0 1px 5px #172b3a12 }
.punto.izq span { left:auto; right:calc(100% + 5px) }
.punto.lleno { background:#667372 }
.punto[aria-pressed=true] { background:var(--tinta); box-shadow:0 0 0 3px var(--terracota),0 2px 8px #172b3a44; z-index:1 }
.punto[aria-pressed=true] span,.punto:hover span { background:var(--tinta); color:white }
.mapaPie,.calles header { display:flex; align-items:center; justify-content:space-between; gap:8px; padding:12px 8px }
.mapaPie small { font-size:13px }
.mapaRed .principal { padding:10px }
.calles { width:min(730px,94vw); max-width:100%; padding:14px; border:0; border-radius:20px; color:var(--tinta); background:var(--blanco); box-shadow:0 12px 40px #172b3a40 }
.calles::backdrop { background:#172b3aa8 }
.calles iframe { width:100%; height:min(55vh,460px); border:0; border-radius:12px; display:block; background:#f0eee5 }
.calles a { display:inline-block; margin:14px 8px 4px; font-size:14px; color:var(--azul) }
@container (max-width:310px) {
  .punto { width:26px; font-size:12px }
  .punto span { font-size:10px; padding:3px 4px }
  .leyendaMapa { font-size:10px }
  .mapaPie .icono { display:none }
}

.cafes { margin:12px -2px 0; display:flex; gap:12px; padding:2px 2px 7px; position:relative; overflow-x:auto; scroll-snap-type:x mandatory; scrollbar-width:thin }
.cafe { flex:none; scroll-snap-align:start; display:flex; align-items:center; gap:12px; background:var(--blanco); border:1px solid var(--linea); border-radius:16px; padding:10px; text-align:left; width:min(92%,350px); transition:border-color .16s }
.cafe:hover { border-color:#879793 }
.cafe[aria-pressed=true] { border-color:var(--tinta); box-shadow:inset 0 0 0 .6px var(--tinta); background:#fffcf7 }
.cafe img { width:clamp(64px,18cqw,86px); aspect-ratio:1; object-fit:cover; border-radius:10px }
.nombre { flex:1; min-width:0 }
.nombre b { display:block; font-size:17px; letter-spacing:-.025em; line-height:1.2 }
.nombre small { margin-top:3px; font-size:13px }
.dato { font-size:13px; color:var(--suave); white-space:nowrap; align-self:flex-start; padding:5px 3px 0 0 }
.dato b { font-size:17px; letter-spacing:-.03em; color:var(--tinta) }
.cafe .si { color:var(--verde); font-weight:600 }
.si::before { content:""; display:inline-block; height:7px; width:7px; border-radius:50%; background:var(--verde); margin-right:6px; vertical-align:1px }
.detalle { overflow-anchor:none; background:var(--blanco); border:1px solid var(--linea); border-radius:20px; padding:17px; box-shadow:0 3px 14px #172b3a06; margin-top:16px }
.red .detalle { margin-top:0 }
.detalle[aria-busy=true] { opacity:.65; transition:opacity .16s ease .18s }
.detalle header { display:flex; align-items:flex-start; justify-content:space-between; gap:6px }
.medidas { display:flex; flex-wrap:wrap; gap:6px 16px; margin-top:10px; color:var(--suave); font-size:14px }
.medidas span { gap:5px }
.medidas .icono { width:16px; height:16px }
.descripcion { margin-top:10px; font-size:15px; color:var(--suave) }
.lineaPlano { flex-wrap:wrap; border-top:1px solid var(--linea); margin:19px 0 14px; padding-top:17px; gap:4px }
.lineaPlano h3 { font-size:18px; letter-spacing:-.02em }
.estado { font-size:13px; color:var(--suave) }
.fotografia { position:relative; text-align:center }
.fotografia img { display:block; width:100%; aspect-ratio:1.65; object-fit:cover; border-radius:14px }
.fotografia button { position:absolute; bottom:14px; left:50%; transform:translateX(-50%); width:max-content }
.resumen { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:12px; position:sticky; bottom:max(10px,env(safe-area-inset-bottom)); z-index:2; background:var(--blanco); padding:12px; margin-top:16px; border:1px solid var(--verde); border-radius:14px; box-shadow:0 4px 18px #172b3a1f }
.resumenDatos { display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center; gap:10px; min-width:0 }
.resumenCheck { display:grid; place-items:center; width:34px; height:34px; background:#dfebe0; border-radius:10px; color:#254b39 }
.resumenCheck svg { width:21px; height:21px; stroke-width:2.6 }
.resumenMesa b { display:block; line-height:1.2; overflow-wrap:anywhere }
.resumenMesa small { margin-top:4px; line-height:1.25 }
.resumenPrecio { text-align:right; white-space:nowrap; line-height:1.2 }
.resumenPrecio b { font-size:22px; letter-spacing:-.035em }
.resumenPrecio small { font-size:11px }
.resumenPrecio .cobroDemo { margin-top:3px; color:#254b39; font-weight:700 }
.resumen button { width:auto; min-height:44px; padding:11px 14px }
.horarios { margin-top:16px }
.horarios summary { cursor:pointer; font-size:15px; font-weight:600; padding:6px 0 }
.total { padding:12px 0 0; border-top:1px solid var(--linea) }
.totalFila { display:flex; justify-content:space-between; align-items:baseline; gap:12px; font-size:15px }
.totalFila b { font-variant-numeric:tabular-nums; white-space:nowrap }
.totalDemo { border-top:1px solid var(--linea); margin-top:10px; padding-top:10px; color:#254b39; font-weight:600 }
.totalDemo b { font-size:20px }
.importeDemo { background:var(--marfil); border:1px solid var(--linea); border-radius:12px; padding:14px; margin-top:16px }
.importeDemo small { margin-top:7px }
.sugerencia { display:flex; gap:10px; align-items:flex-start; padding:12px; background:#edf3eb; color:#254b39; border:1px solid #bccebd; border-radius:12px; margin-top:14px; font-size:14px }
.sugerencia .icono { margin-top:2px }
.sugerencia small { margin-top:3px; font-size:13px }
.sinMesas { display:grid; gap:10px }
.sinMesas button { display:inline-flex; justify-content:center; align-items:center; gap:8px; width:max-content; max-width:100%; min-height:44px; text-align:center }
.plano { position:relative; container:mesas / inline-size } .plano svg { display:block; width:100%; height:auto }
.mesa { display:grid; align-content:center; justify-items:center; gap:1px; line-height:1.08; position:absolute; border:0; border-radius:8%; background:var(--blanco); box-shadow:0 1px 3px #172b3a26,0 4px 8px #172b3a12; font-size:18px; font-weight:700; padding:0 }
.mesa.libre,.disponibilidad .libre { background:#dfebe0; color:#254b39; border:1.5px solid var(--verde) }
.mesa::after { content:""; position:absolute; inset:-9px -5px } .mesa:hover:not(:disabled) { background:#c9decd }
.mesa[aria-pressed=true]:not(:disabled) { background:#254b39; color:#fff; box-shadow:0 0 0 2px #fff,0 0 0 4px #254b39; border-color:#254b39 }
.mesa[aria-pressed=true]:not(:disabled):hover { background:#365f46 }
.mesa[aria-pressed=true] b::before { content:"✓"; margin-right:.2em }
.mesa.ocupada,.disponibilidad .ocupada { background:repeating-linear-gradient(135deg,#e9ebe9 0 4px,#d9dddc 4px 8px); border:1px solid #a9b1ae; color:#4d585b; opacity:1; box-shadow:none }
.mesa b { font-size:clamp(12px,3.15cqw,21px); font-weight:700 }
.tiempoLibre { font-size:clamp(10px,2.45cqw,14px); font-weight:600; white-space:nowrap }
.finLibre { display:none; font-size:12px; font-weight:500 }
@container mesas (min-width:560px) { .finLibre { display:block } }
@container mesas (max-width:320px) {
  .mesa { gap:0; line-height:1; border-width:1px }
  .mesa.libre,.mesa.ocupada { border-width:1px }
}
.turno { display:grid; grid-template-columns:1fr 1fr .82fr; align-items:stretch; margin-top:15px; border:1px solid var(--linea); border-radius:14px; overflow:hidden; background:#fff }
.turno label,.salida { padding:10px 15px; min-width:0 }
.turno label+label,.salida { border-left:1px solid var(--linea) }
.turno span { display:flex; align-items:center; gap:6px; color:var(--suave); font-size:13px; font-weight:500 }
.turno .icono { width:15px; height:15px }
.turno select,.salida b { display:block; font-size:17px; font-weight:600; line-height:1.35; margin-top:4px; font-variant-numeric:tabular-nums }
.turno select { cursor:pointer; padding:0; border:0; margin-left:-3px; background:transparent; width:100% }
.turno label:focus-within { background:#f0f4f1 }
.turno select:focus-visible { outline-offset:0; outline-width:2px }
.salida { background:var(--marfil) }
.salida small { font-size:11px }
.avisoTurno,.limiteMesa { margin-top:10px; font-size:14px }
.limiteMesa { color:var(--verde); margin:0 0 10px; font-weight:600 }
@container (max-width:480px) {
  .turno { grid-template-columns:1fr 1.18fr .82fr }
  .turno label,.salida { padding:9px 7px }
  .turno span { font-size:12px }
  .turno .icono { display:none }
  .turno select,.salida b { font-size:15px }
}
.fieltro { fill:none; stroke:var(--tinta); stroke-width:2.4; stroke-linecap:round; stroke-dasharray:1; stroke-dashoffset:1; animation:poner .55s ease-out forwards } .fieltro.quieto { animation-duration:0s }
@keyframes poner { to { stroke-dashoffset:0 } }
.disponibilidad { display:flex; flex-wrap:wrap; gap:4px 16px; font-size:14px; margin-top:10px } .disponibilidad i { display:inline-block; width:14px; height:14px; border-radius:3px; margin-right:6px; vertical-align:-2px }
.huecos { margin-top:18px } .barras { display:flex; align-items:end; gap:3px; overflow-x:auto; padding:4px 3px 6px; scrollbar-width:thin }
.barras button { flex:1 0 27px; max-width:64px; display:grid; justify-items:center; border:0; background:none; padding:4px 0 2px; font-size:13px; color:var(--suave); border-radius:4px; font-variant-numeric:tabular-nums }
.barras i { width:100%; background:#b3c8c9; border-radius:3px 3px 0 0 } .barras b { color:var(--tinta) } .barras button:hover:not(:disabled) i { background:#81a1a4 }
.barras button[aria-pressed=true] i { background:var(--terracota) } .barras button:disabled i { background:#d8dcda }
.reservar { display:grid; gap:20px; border-top:1px solid var(--linea); margin-top:18px; padding-top:18px } .reservar h3 { font-size:19px; line-height:1.25; margin-bottom:8px }
.incluye li { padding-left:24px; position:relative; margin-bottom:6px } .incluye li::before { content:""; position:absolute; left:2px; top:5px; width:6px; height:11px; border:solid var(--verde); border-width:0 2.5px 2.5px 0; transform:rotate(42deg) }
.forma { display:grid; grid-template-columns:minmax(0,1fr); gap:14px; align-content:start }
.opcion { display:flex; gap:12px; align-items:start; cursor:pointer } .opcion input { width:22px; height:22px; margin:1px 0 0; flex:none; accent-color:var(--tinta) } .opcion b { font-weight:600 }
.campo { font-size:14px; color:var(--suave) } .campo input { display:block; width:100%; margin-top:4px; padding:12px; font-size:16px; color:var(--tinta); border:1.5px solid #87928f; border-radius:6px; background:#fff }

.tarjeta { display:grid; gap:20px; margin-top:28px; padding:24px 18px; background:var(--tinta); color:#fff; border-radius:20px }
.tarjeta h2 { font-size:24px; line-height:1.15; font-stretch:112% } .tarjeta p { margin-top:6px; max-width:48ch; color:#e4ebe9 }
.beneficios { display:grid; gap:6px; color:var(--marfil); font-size:14px }
.beneficios b { color:#f6b397 }
.sellos span { display:none }
.sellos { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:14px 8px; list-style:none }
.sellos li { display:grid; justify-items:center; align-content:start; gap:6px; text-align:center; font-size:13px; line-height:1.25; color:#e4ebe9 }
.sellos i { display:grid; place-items:center; width:44px; height:44px; border-radius:50%; border:2px dashed #87a2a5; font-style:normal; font-weight:700; font-size:15px; color:#d0e0df }
.sellos .meta i { border:2px solid #fff; color:#fff }
.sellos .sellado i { border:5px solid var(--terracota); box-shadow:inset 0 0 0 2px #d97b5966,0 0 0 1px #d97b5988 }

.cobro { display:grid; background:var(--blanco); border-radius:8px; overflow:hidden }
.marco { background:#dce3e2; padding:26px 18px; display:grid; place-items:center }
.qr { position:relative; width:min(100%,320px); background:var(--blanco); padding:10px; border-radius:4px; text-align:center; box-shadow:0 2px 0 1px #172b3a22 } .qr svg { display:block; width:100%; height:auto }
.guardarQR { width:min(100%,320px); min-height:44px; margin-top:17px; text-align:center; background:var(--blanco) }
.ayudaQR { max-width:37ch; margin-top:8px; text-align:center; font-size:13px }
.pase .marco { background:#dde7e6 } .pase .qr::before { content:""; position:absolute; inset:-11px -11px 14px; border:9px solid var(--tinta); border-bottom:0; border-radius:26px 26px 5px 5px }
.nueva .qr::before { animation:abrazar .7s .15s cubic-bezier(.3,.9,.3,1) backwards } @keyframes abrazar { from { clip-path:inset(0 50% 100% 50%); } to { clip-path:inset(0) } }
.codigo { display:block; font-size:34px; letter-spacing:.06em; line-height:1.2; padding-bottom:6px }
.texto { padding:24px 20px } .texto h2,.cierre h2 { font-size:30px; line-height:1.1; font-weight:700; text-wrap:balance } .texto > p { margin-top:8px }
.espera { display:grid; grid-template-columns:auto 1fr; gap:8px 16px; align-items:center; margin:18px 0 } .reloj { font-size:38px; line-height:1; font-variant-numeric:tabular-nums }
.linea { grid-column:1/-1; height:6px; background:#dedfd9; border-radius:3px; overflow:hidden } .linea i { display:block; height:100%; background:var(--terracota); transform-origin:left; transition:transform 1s linear }
.texto ol { padding-left:20px } .texto li { margin-bottom:4px }
.acciones { display:flex; flex-wrap:wrap; gap:10px; margin-top:18px } .acciones .principal { width:auto; flex:1 1 220px }
.ficha { display:grid; grid-template-columns:auto minmax(0,1fr); gap:8px 18px; margin-top:18px } .ficha dt { color:var(--suave) } .ficha dd { font-weight:600; overflow-wrap:anywhere }
.cierre { background:var(--blanco); border-radius:8px; padding:36px 24px } .cierre p { margin:10px 0 20px; max-width:52ch } .cierre .principal { width:auto }


.cobro,.cierre { border-radius:20px }
@container (max-width:480px) {
  .filtros label { padding:5px 7px }
  .filtros { padding:8px; margin:0 7px }
  .filtros label:nth-child(2n) { border-left:1px solid var(--linea) }
  .filtros label:nth-child(n+3) { border-top:1px solid var(--linea) }
  .cafe { gap:9px }
  .nombre b,.dato b { font-size:15px }
  .nombre small,.disponibilidad,.medidas,.resumen small { font-size:12px }
  .medidas { gap:5px 10px }
  .detalle header>div { display:contents }
  .detalle header { flex-wrap:wrap; align-items:center }
  .medidas { order:2; width:100%; margin-top:3px }
  .detalle h2,.encabezado h2 { font-size:21px }
  .vista { font-size:13px; padding:8px 11px }
  .descripcion { font-size:14px }
  .resumen { grid-template-columns:minmax(0,1fr); gap:8px; margin-inline:-8px; padding:10px; font-size:14px }
  .resumenDatos { gap:8px }
  .resumenCheck { width:30px; height:30px }
  .resumenPrecio b { font-size:20px }
  .resumen button { width:100%; min-height:44px; padding:10px; font-size:15px }
  .guardarQR { background:var(--tinta); color:white; border-color:var(--tinta) }
  .guardarQR:hover { background:var(--azul) }
  .vista { min-height:36px }
  .filtros select,.turno select { min-height:32px }
  .mesa { font-size:15px }
  .sellos i { width:38px; height:38px }
}
@container (min-width:640px) {
  .filtros { grid-template-columns:1.35fr 1fr .9fr .9fr auto; padding:14px; margin:0 3% }
  .filtros:not(:has([data-foco=fLugar])) { grid-template-columns:1.5fr 1fr 1fr auto; margin:0 }
  .filtros label+label::before { content:""; position:absolute; left:0; inset-block:13%; width:1px; background:var(--linea) }
  .buscar { grid-column:auto; margin:0; white-space:nowrap }
  .detalle { padding:26px }
  .mesa { font-size:21px }
  .reservar { grid-template-columns:minmax(0,4fr) minmax(0,5fr); gap:26px }
  .sellos { grid-template-columns:repeat(10,minmax(0,1fr)) }
}
@container (max-width:350px) {
  .encabezado h2 span,.controles .vista svg { display:none }
  .encabezado h2 { font-size:18px }
  .controles { gap:4px }
  .paso { width:32px; height:32px }
  .cafe { width:96% }
  .nombre b { font-size:14px }
  .filtros select { font-size:14px }
}
@container (min-width:860px) {
  .paso { display:none }
  .filtros label { padding:5px 18px; column-gap:12px }
  .filtros label .icono { grid-row:1/3; width:21px; height:21px }
  .filtros select { grid-column:2; padding:2px 0 }
  .buscar { padding:15px 24px }
  .red { grid-template-columns:minmax(0,39fr) minmax(0,61fr); gap:28px; align-items:start; margin-top:36px }
  .cafes { display:grid; grid-template-columns:minmax(0,1fr); overflow:visible; gap:13px; margin-top:16px }
  .cafe { width:100%; gap:16px; padding:12px }
  .cafe img { width:clamp(76px,7.4cqw,96px) }
  .nombre b,.dato b { font-size:18px }
  .nombre small { margin-top:6px; font-size:14px }
  .detalle h2 { font-size:30px }
  .sellos span { display:block; font-size:13px }
  .beneficios { display:none }
  .tarjeta { padding:32px } .cobro { grid-template-columns:minmax(0,5fr) minmax(0,7fr) } .marco { padding:40px 28px; align-content:start } .texto { padding:40px 36px }
}
@container (min-width:1080px) {
  .filtros label { padding:6px 26px }
  .cafe { padding-right:20px }
  .nombre b { font-size:20px }
  .detalle { padding:28px 32px }
}
@media (prefers-reduced-motion:reduce) { *,*::before { animation-duration:0s!important; animation-delay:0s!important; transition:none!important } }
`;
