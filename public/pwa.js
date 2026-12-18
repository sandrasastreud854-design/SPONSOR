// Регистрация service worker + кнопка «Установить» на Android/десктопе
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}
let __deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); __deferredPrompt = e;
  const b = document.getElementById('installBtn');
  if (b) { b.style.display = 'inline-flex'; b.onclick = async () => { b.style.display = 'none'; __deferredPrompt.prompt(); await __deferredPrompt.userChoice; __deferredPrompt = null; }; }
});
window.addEventListener('appinstalled', () => { const b = document.getElementById('installBtn'); if (b) b.style.display = 'none'; });
