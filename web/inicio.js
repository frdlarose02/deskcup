import './deskcup-app.js';

const negocios = document.querySelector('.negocios');
document.addEventListener('click', (e) => {
  if (!negocios.contains(e.target)) negocios.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && negocios.open) {
    negocios.open = false;
    negocios.querySelector('summary').focus();
  }
});
document.querySelector('#guia').onclick = () => document.querySelector('dialog').showModal();

try {
  const { api } = await (await fetch('config.json')).json();
  const app = document.createElement('deskcup-app');
  app.setAttribute('api', api);
  const premios = document.querySelector('#premios');
  premios.onclick = () => app.verPremios();
  app.addEventListener('deskcup:estado', () => {
    document.querySelector('.portada').hidden = !!location.hash;
    premios.hidden = !!location.hash;
  });
  document.querySelector('deskcup-app').replaceWith(app);
} catch {
  document.querySelector('#fallo').textContent = 'No pudimos cargar la página. Recárgala para intentar de nuevo.';
}
