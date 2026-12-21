// Регистрация service worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
}

// Трекинг событий (считаем клики по «Установить» и запуски в режиме приложения)
function __track(kind){
  try{
    const payload = JSON.stringify({ kind: kind });
    if (navigator.sendBeacon) navigator.sendBeacon('/api/track', new Blob([payload], { type: 'application/json' }));
    else fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, keepalive: true });
  }catch(e){}
}

// Установка приложения
let __deferred = null;
const __standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
if (__standalone) __track('app_open'); // приложение открыто с рабочего стола (iOS + Android)

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); __deferred = e; });
window.addEventListener('appinstalled', () => {
  __track('app_installed'); // Android: приложение реально установлено
  const b = document.getElementById('installBtn'); if (b) b.style.display = 'none';
  try { localStorage.setItem('smp_install_dismissed', '1'); } catch (e) {}
});

function __isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }

// Единая точка установки: нативный промпт (Android) или инструкция (iOS/прочее)
async function __doInstall() {
  __track('install_click'); // клик по «Установить» (любая кнопка/плашка/окошко)
  if (__deferred) { __deferred.prompt(); await __deferred.userChoice; __deferred = null; return; }
  __installHelp();
}

function __installHelp() {
  if (document.getElementById('installHelp')) return;
  const ios = __isIOS();
  const steps = ios
    ? ['Откройте сайт в <b>Safari</b> (в Chrome и браузерах Instagram/Telegram установка на iPhone не работает).', 'Внизу экрана нажмите кнопку <b>«Поделиться»</b> — квадрат со стрелкой вверх <span style="font-size:17px">&#x2191;</span>.', 'Пролистайте список вниз и выберите <b>«На экран «Домой»»</b>.', 'Справа вверху нажмите <b>«Добавить»</b> — иконка появится на рабочем столе.']
    : ['Откройте меню браузера <b>&#8942;</b> (три точки сверху справа).', 'Выберите <b>«Установить приложение»</b> (или «Добавить на главный экран»).', 'Подтвердите — иконка появится на рабочем столе.', '⚠️ Не нажимайте <b>«Скачать» / «Download»</b> — так сохранится файл страницы, а не приложение.'];
  const ov = document.createElement('div');
  ov.id = 'installHelp';
  ov.style.cssText = 'position:fixed;inset:0;z-index:10000;background:rgba(10,8,5,.72);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:20px';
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

// Окошко при первом заходе: «установи приложение или продолжай в браузере»
function __installBanner() {
  if (__standalone) return;
  try { if (localStorage.getItem('smp_install_dismissed') === '1') return; } catch (e) {}
  if (document.getElementById('installBanner')) return;
  const bar = document.createElement('div');
  bar.id = 'installBanner';
  bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:9998;padding:12px;display:flex;justify-content:center;transform:translateY(130%);transition:transform .35s ease;pointer-events:none';
  bar.innerHTML = '<div style="pointer-events:auto;background:#211A14;border:1px solid #352B20;border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.55);max-width:460px;width:100%;padding:14px 15px;display:flex;align-items:center;gap:13px;color:#EDE6DB;font-family:system-ui,Arial,sans-serif">'
    + '<img src="/icon-192.png" alt="" style="width:48px;height:48px;border-radius:12px;flex:none">'
    + '<div style="flex:1;min-width:0">'
    + '<div style="font-weight:700;font-size:15px">Установить приложение</div>'
    + '<div style="color:#AEA08C;font-size:13px;line-height:1.35">SponsorMP на телефон — быстрый доступ с рабочего стола. Или продолжайте в браузере.</div>'
    + '</div>'
    + '<div style="display:flex;flex-direction:column;gap:6px;flex:none">'
    + '<button id="ibInstall" style="padding:9px 14px;border:none;border-radius:10px;background:linear-gradient(145deg,#C9A24B,#9A7E3C);color:#15110D;font-weight:800;font-size:13px;cursor:pointer;font-family:inherit;white-space:nowrap">Установить</button>'
    + '<button id="ibLater" style="padding:7px 14px;border:1px solid #352B20;border-radius:10px;background:transparent;color:#AEA08C;font-weight:600;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap">Позже</button>'
    + '</div></div>';
  document.body.appendChild(bar);
  setTimeout(() => { bar.style.transform = 'translateY(0)'; }, 60);
  const hide = () => { bar.style.transform = 'translateY(130%)'; try { localStorage.setItem('smp_install_dismissed', '1'); } catch (e) {} setTimeout(() => bar.remove(), 420); };
  document.getElementById('ibLater').onclick = hide;
  document.getElementById('ibInstall').onclick = async () => { await __doInstall(); hide(); };
}

document.addEventListener('DOMContentLoaded', () => {
  const b = document.getElementById('installBtn');
  if (b) {
    if (__standalone) b.style.display = 'none';
    else b.addEventListener('click', __doInstall);
  }
  const d = document.getElementById('drawerInstall');
  if (d) d.addEventListener('click', __doInstall);

  if (__standalone) return;

  let popupDismissed = false, stripDismissed = false;
  try { popupDismissed = localStorage.getItem('smp_install_dismissed') === '1'; } catch (e) {}
  try { stripDismissed = localStorage.getItem('smp_strip_dismissed') === '1'; } catch (e) {}

  // Постоянная подпись-полоса «это приложение» (на телефоне), когда окошко-приветствие уже закрыто
  const strip = document.getElementById('appStrip');
  if (strip && popupDismissed && !stripDismissed) {
    strip.classList.add('show');
    const si = document.getElementById('stripInstall');
    const sx = document.getElementById('stripClose');
    if (si) si.onclick = __doInstall;
    if (sx) sx.onclick = () => { strip.classList.remove('show'); try { localStorage.setItem('smp_strip_dismissed', '1'); } catch (e) {} };
  }

  // Окошко при первом заходе
  if (!popupDismissed) setTimeout(__installBanner, 1400);
});
