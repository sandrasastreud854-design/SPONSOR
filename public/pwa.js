// Регистрация service worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

// Установка приложения
let __deferred = null;
const __standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); __deferred = e; });
window.addEventListener('appinstalled', () => { const b = document.getElementById('installBtn'); if (b) b.style.display = 'none'; });

function __isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }

function __installHelp() {
  if (document.getElementById('installHelp')) return;
  const ios = __isIOS();
  const steps = ios
    ? ['Нажмите <b>«Поделиться»</b> <span style="font-size:17px">&#x2191;</span> внизу браузера Safari.', 'Выберите <b>«На экран «Домой»»</b>.', 'Нажмите <b>«Добавить»</b> — иконка появится на рабочем столе.']
    : ['Откройте меню браузера <b>&#8942;</b> (три точки сверху).', 'Выберите <b>«Установить приложение»</b> или <b>«Добавить на главный экран»</b>.', 'Подтвердите — иконка появится на рабочем столе.'];
  const ov = document.createElement('div');
  ov.id = 'installHelp';
  ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(10,8,5,.72);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:20px';
  ov.innerHTML = '<div style="background:#211A14;border:1px solid #352B20;border-radius:18px;max-width:380px;width:100%;padding:22px 22px 20px;color:#EDE6DB;font-family:system-ui,Arial,sans-serif">'
    + '<div style="font-size:19px;font-weight:700;margin-bottom:4px">Установить приложение</div>'
    + '<div style="color:#AEA08C;font-size:14px;margin-bottom:16px">SponsorMP на ' + (ios ? 'iPhone' : 'Android') + ' — как обычное приложение, без магазина.</div>'
    + '<ol style="margin:0 0 18px 18px;padding:0;line-height:1.7;font-size:15px">' + steps.map(s => '<li style="margin-bottom:6px">' + s + '</li>').join('') + '</ol>'
    + '<button id="installHelpClose" style="width:100%;padding:12px;border:none;border-radius:11px;background:linear-gradient(145deg,#C9A24B,#9A7E3C);color:#15110D;font-weight:800;font-size:15px;cursor:pointer;font-family:inherit">Понятно</button>'
    + '</div>';
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  document.getElementById('installHelpClose').onclick = close;
}

document.addEventListener('DOMContentLoaded', () => {
  const b = document.getElementById('installBtn');
  if (!b) return;
  if (__standalone) { b.style.display = 'none'; return; }   // уже установлено
  b.addEventListener('click', async () => {
    if (__deferred) { __deferred.prompt(); await __deferred.userChoice; __deferred = null; return; }
    __installHelp();   // iOS или когда браузер не даёт авто-установку
  });
});
