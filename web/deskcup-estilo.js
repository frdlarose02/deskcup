export const ESTILO = `
:host { --tinta:#14233a; --azul:#2f62a3; --azul2:#1f4679; --coral:#ea7560; --concreto:#dde1e4; --claro:#eef0f1; --linea:#b9c2cb; --suave:#4b5a6c; --verde:#2c6a43; --rojo:#a5281b;
  display:block; container-type:inline-size; scroll-margin-top:12px; color:var(--tinta); font-family:Archivo,system-ui,sans-serif; font-size:16px; line-height:1.45; text-align:left }
* { box-sizing:border-box }
h2,h3,p,dl,dd,ul,ol { margin:0; padding:0 } ul { list-style:none }
h2:focus { outline:none }
button,input,select { font:inherit; color:inherit } button { cursor:pointer; touch-action:manipulation } button:disabled { cursor:not-allowed }
:focus-visible { outline:3px solid var(--tinta); outline-offset:2px }
small { display:block; font-size:14px; color:var(--suave) }
.nota { font-size:14px; color:var(--suave) } .cargando { padding:48px 0 } .cargando button { margin-top:12px }
.error { color:var(--rojo); font-weight:600 } .error:empty { display:none }
.principal { border:0; border-radius:6px; background:var(--azul); color:#fff; padding:15px 20px; font-size:18px; font-weight:700; width:100% }
.principal:hover:not(:disabled) { background:var(--azul2) } .principal:disabled { background:#c3cad1; color:#3f4c5b }
.secundario { border:1.5px solid var(--tinta); border-radius:6px; background:none; padding:10px 14px; font-weight:600; text-align:left } .secundario:hover { background:#fff }
.pendientes { display:flex; gap:8px; margin-bottom:16px; overflow-x:auto; scrollbar-width:thin } .pendientes button { flex:none }

.filtros { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:1px; background:var(--tinta); border-radius:8px; overflow:hidden; border:2px solid var(--tinta) }
.filtros label { background:#fff; padding:9px 12px 0; font-size:14px; color:var(--suave); min-width:0 }
.filtros label:focus-within { background:#e8f0fa }
.filtros select { display:block; width:100%; border:0; background:none; padding:0 0 10px; margin-left:-3px; font-size:18px; font-weight:650; color:var(--tinta); outline:none; text-overflow:ellipsis }

.red { display:grid; gap:20px; margin-top:20px } .red > * { min-width:0 }
.mapa { position:relative; background:#d0d7dd; border-radius:8px; overflow:hidden } .mapa svg { display:block; width:100% }
.punto { position:absolute; transform:translate(-50%,-50%); min-width:32px; height:32px; border:2px solid #fff; border-radius:16px; background:var(--azul); color:#fff; font-weight:700; padding:0 }
.punto span { position:absolute; left:calc(100% + 7px); top:50%; transform:translateY(-50%); white-space:nowrap; font-size:13px; font-weight:600; color:var(--tinta) } .punto.izq span { left:auto; right:calc(100% + 7px) }
.punto.lleno { background:#76828f } .punto[aria-pressed=true] { background:var(--tinta); outline:3px solid var(--coral); z-index:1 }
.cafes { margin-top:6px }
.cafe { display:flex; justify-content:space-between; gap:12px; width:100%; text-align:left; background:none; border:0; border-bottom:1px solid var(--linea); padding:13px 12px }
.cafe b { display:block; font-size:17px; line-height:1.3 } .cafe .dato { text-align:right } .cafe .dato b { font-size:15px; font-weight:600 } .cafe .si { color:var(--verde); font-weight:600 }
.cafe:hover { background:#e9ecee } .cafe[aria-pressed=true] { background:#fff; box-shadow:inset 5px 0 0 var(--coral) }

.detalle { background:#fff; border-radius:8px; padding:18px; scroll-margin-top:12px }
.detalle header { display:grid; gap:12px }
.detalle h2 { font-size:28px; line-height:1.1; font-weight:750; font-stretch:112% } .detalle header p { margin-top:4px; max-width:46ch }
.medidas { display:flex; gap:24px } .medidas dt { font-size:14px; color:var(--suave) } .medidas dd { font-weight:700; white-space:nowrap }
.estado { margin:16px 0 8px; font-weight:650 }
.plano { position:relative } .plano svg { display:block; width:100%; height:auto }
.mesa { position:absolute; border:0; border-radius:3px; background:#fff; box-shadow:0 1px 0 1px #14233a2e,0 3px 6px #14233a33; font-size:18px; font-weight:750; padding:0 }
.mesa::after { content:""; position:absolute; inset:-9px -5px } .mesa:hover:not(:disabled) { background:#dbe8f7 }
.mesa[aria-pressed=true] { background:var(--coral) }
.mesa.ocupada,.zonas .ocupada { background:repeating-linear-gradient(135deg,#aab4be 0 4px,#bcc5cd 4px 8px); color:#3f4c5b; box-shadow:none }
.fieltro { fill:none; stroke:var(--azul); stroke-width:2.4; stroke-linecap:round; stroke-dasharray:1; stroke-dashoffset:1; animation:poner .55s ease-out forwards } .fieltro.quieto { animation-duration:0s }
@keyframes poner { to { stroke-dashoffset:0 } }
.zonas { display:flex; flex-wrap:wrap; gap:4px 16px; font-size:14px; margin-top:10px } .zonas i { display:inline-block; width:14px; height:14px; border-radius:3px; margin-right:6px; vertical-align:-2px }
.huecos { margin-top:18px } .barras { display:flex; align-items:end; gap:3px; overflow-x:auto; padding:4px 3px 6px; scrollbar-width:thin }
.barras button { flex:1 0 27px; max-width:64px; display:grid; justify-items:center; border:0; background:none; padding:4px 0 2px; font-size:13px; color:var(--suave); border-radius:4px; font-variant-numeric:tabular-nums }
.barras i { width:100%; background:#b4c9e2; border-radius:3px 3px 0 0 } .barras b { color:var(--tinta) } .barras button:hover:not(:disabled) i { background:#8fb0d6 }
.barras button[aria-pressed=true] i { background:var(--coral) } .barras button:disabled i { background:#c3cad1 }
.reservar { display:grid; gap:20px; border-top:1px solid var(--linea); margin-top:18px; padding-top:18px } .reservar h3 { font-size:19px; line-height:1.25; margin-bottom:8px }
.incluye li { padding-left:24px; position:relative; margin-bottom:6px } .incluye li::before { content:""; position:absolute; left:2px; top:5px; width:6px; height:11px; border:solid var(--verde); border-width:0 2.5px 2.5px 0; transform:rotate(42deg) }
.forma { display:grid; gap:14px; align-content:start }
.opcion { display:flex; gap:12px; align-items:start; cursor:pointer } .opcion input { width:22px; height:22px; margin:1px 0 0; flex:none; accent-color:var(--azul) } .opcion b { font-weight:650 }
.campo { font-size:14px; color:var(--suave) } .campo input { display:block; width:100%; margin-top:4px; padding:12px; font-size:16px; color:var(--tinta); border:1.5px solid #7d8996; border-radius:6px; background:#fff }

.tarjeta { display:grid; gap:20px; margin-top:28px; padding:24px 18px; background:var(--azul2); color:#fff; border-radius:8px }
.tarjeta h2 { font-size:24px; line-height:1.15; font-stretch:112% } .tarjeta p { margin-top:6px; max-width:48ch; color:#dbe7f5 }
.sellos { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:14px 8px; list-style:none }
.sellos li { display:grid; justify-items:center; align-content:start; gap:6px; text-align:center; font-size:13px; line-height:1.25; color:#dbe7f5 }
.sellos i { display:grid; place-items:center; width:44px; height:44px; border-radius:50%; border:2px dashed #7fa3cd; font-style:normal; font-weight:700; font-size:15px; color:#c5d8ee }
.sellos .meta i { border:2px solid #fff; color:#fff }
.sellos .sellado i { border:5px solid var(--coral); box-shadow:inset 0 0 0 2px #ea756066,0 0 0 1px #ea756088 }

.cobro { display:grid; background:#fff; border-radius:8px; overflow:hidden }
.marco { background:#c3cdd7; padding:26px 18px; display:grid; place-items:center }
.qr { position:relative; width:min(100%,320px); background:#fff; padding:10px; border-radius:4px; text-align:center; box-shadow:0 2px 0 1px #14233a22 } .qr svg { display:block; width:100%; height:auto }
.pase .marco { background:#cfdcec } .pase .qr::before { content:""; position:absolute; inset:-11px -11px 14px; border:9px solid var(--azul); border-bottom:0; border-radius:26px 26px 5px 5px }
.nueva .qr::before { animation:abrazar .7s .15s cubic-bezier(.3,.9,.3,1) backwards } @keyframes abrazar { from { clip-path:inset(0 50% 100% 50%); } to { clip-path:inset(0) } }
.codigo { display:block; font-size:34px; letter-spacing:.06em; line-height:1.2; padding-bottom:6px }
.texto { padding:24px 20px } .texto h2,.cierre h2 { font-size:30px; line-height:1.1; font-weight:750; font-stretch:112%; text-wrap:balance } .texto > p { margin-top:8px }
.espera { display:grid; grid-template-columns:auto 1fr; gap:8px 16px; align-items:center; margin:18px 0 } .reloj { font-size:38px; line-height:1; font-variant-numeric:tabular-nums }
.linea { grid-column:1/-1; height:6px; background:var(--concreto); border-radius:3px; overflow:hidden } .linea i { display:block; height:100%; background:var(--coral); transform-origin:left; transition:transform 1s linear }
.texto ol { padding-left:20px } .texto li { margin-bottom:4px }
.acciones { display:flex; flex-wrap:wrap; gap:10px; margin-top:18px } .acciones .principal { width:auto; flex:1 1 220px }
.ficha { display:grid; grid-template-columns:auto minmax(0,1fr); gap:8px 18px; margin-top:18px } .ficha dt { color:var(--suave) } .ficha dd { font-weight:600; overflow-wrap:anywhere }
.cierre { background:#fff; border-radius:8px; padding:36px 24px } .cierre p { margin:10px 0 20px; max-width:52ch } .cierre .principal { width:auto }

@container (min-width:560px) { .sellos { grid-template-columns:repeat(10,minmax(0,1fr)) } .sellos span { font-size:12px } .detalle { padding:24px } .mesa { font-size:22px } }
@container (min-width:860px) {
  .filtros { grid-template-columns:1.5fr 1fr 1fr 1.3fr }
  .red { grid-template-columns:minmax(0,5fr) minmax(0,8fr); align-items:start; gap:24px } .cerca { position:sticky; top:16px }
  .detalle header { grid-template-columns:1fr auto; gap:24px }
  .reservar { grid-template-columns:minmax(0,4fr) minmax(0,5fr); gap:32px }
  .tarjeta { padding:28px } .cobro { grid-template-columns:minmax(0,5fr) minmax(0,7fr) } .marco { padding:40px 28px; align-content:start } .texto { padding:40px 36px }
}
@media (prefers-reduced-motion:reduce) { *,*::before { animation-duration:0s!important; animation-delay:0s!important; transition:none!important } }
`;
