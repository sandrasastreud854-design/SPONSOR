# SponsorMP

Доска объявлений: фронт + бэкенд. Node / Express + PostgreSQL.
Анкеты проходят модерацию, затем видны на сайте (и позже — дублируются в Telegram).

## Структура
```
sponsormp/
├── package.json        — зависимости и запуск
├── server.js           — сервер, API, модерация, аналитика
├── db.js               — подключение к PostgreSQL + создание таблиц
├── render.yaml         — авто-деплой на Render (web + база)
├── .env.example        — образец переменных окружения
├── .gitignore
└── public/
    ├── index.html      — сайт (лента анкет + форма подачи)
    └── admin.html      — админка (одобрение + статистика)
```

## Запуск локально
1. `npm install`
2. Скопируй `.env.example` → `.env`, впиши свой `ADMIN_PASSWORD` и `DATABASE_URL`.
3. `npm start` → сайт http://localhost:3000 , админка http://localhost:3000/admin.html

## Деплой на Render (через Blueprint)
1. Залей папку в репозиторий на GitHub.
2. На https://render.com → **New** → **Blueprint** → выбери репозиторий.
   Render прочитает `render.yaml` и создаст сразу два сервиса:
   - **Web Service** — сам сайт;
   - **PostgreSQL** (`sponsormp-db`) — строка подключения сама пропишется в `DATABASE_URL`.
3. В настройках Web Service (Environment) задай `ADMIN_PASSWORD` — свой пароль.
4. **Deploy.** Сайт: `https://<имя>.onrender.com` , админка: `.../admin.html`

## Переменные окружения
| Переменная       | Зачем                                   |
|------------------|-----------------------------------------|
| `ADMIN_PASSWORD` | пароль входа в админку                   |
| `DATABASE_URL`   | подключение к PostgreSQL (Render сам)    |
| `PORT`           | порт (Render задаёт сам, локально 3000)  |

## Что дальше
- **Telegram-бот** — функция `postToTelegram()` в `server.js` пока заглушка. На следующем шаге подключим Bot API и постинг одобренных анкет в канал.
- **Антиспам** — при желании добавим лимит подачи с одного IP и Cloudflare Turnstile вместо кодовой капчи.
