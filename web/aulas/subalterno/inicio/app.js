// Inicio de Aula 2 · navegación del Aula 2.
document.querySelectorAll('[data-route]').forEach((el) => {
  el.addEventListener('click', () => { window.location.href = el.dataset.route; });
});
