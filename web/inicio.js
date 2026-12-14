import './deskcup-app.js';

try {
  const { api } = await (await fetch('config.json')).json();
  // El componente arranca al conectarse, así que se reemplaza ya configurado.
  const app = document.createElement('deskcup-app');
  app.setAttribute('api', api);
  app.addEventListener('deskcup:estado', () => { document.querySelector('.portada').hidden = location.hash !== ''; });
  document.querySelector('deskcup-app').replaceWith(app);
} catch {
  document.querySelector('#fallo').textContent = 'No pudimos cargar la página. Recárgala para intentar de nuevo.';
}
