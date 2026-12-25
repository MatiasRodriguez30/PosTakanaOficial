// Va aparte y sin "defer": pone el tema oscuro antes de dibujar, y la política de
// seguridad (vercel.json) no deja correr código escrito dentro del HTML.
try {
  if (localStorage.getItem('TAKANA_THEME') === 'dark') {
    document.documentElement.classList.add('dark');
  }
} catch (e) { /* modo privado */ }
