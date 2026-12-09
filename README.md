# Сатсума Гараж 🚗💨

![Сатсума на грунтовке](assets/img/hero.jpg)

**Русскоязычное fan-сообщество по [My Summer Car](https://store.steampowered.com/app/819000/My_Summer_Car/) и [My Winter Car](https://store.steampowered.com/app/4164420/My_Winter_Car/)** — скриншоты Сатсумы, смешные моменты из Перярви, истории сборки с нуля и куча любви к ржавому Datsun 100A 1974 года.

Сайт статический, хостится бесплатно на **GitHub Pages**, а настоящие аккаунты, общая лента и скриншоты живут в бесплатном проекте **[Supabase](https://supabase.com)**. Без ключей Supabase сайт работает в демо-режиме прямо в браузере.

## Что внутри

- 🏁 **Гараж** — лента сообщества: посты с картинками, лайки, комментарии, фильтры по категориям («Скриншоты», «Смешные моменты», «Сборка и ремонт», «Истории за рулём», «Мемы»), поиск и сортировка «новые / популярные».
- 🛠️ **Композитор** — заголовок, категория, история и прикреплённый скриншот (автоматически ужимается до 1280px JPEG в браузере).
- 🔐 **Авторизация** — email + пароль, вход через GitHub и Google (через Supabase Auth).
- 📋 **Энциклопедия Сатсумы** — техпаспорт 1974 года и факты «Знал ли ты?».
- 🦉 **Мудрость дяди Тойво** — генератор фанатских цитат.
- ❄️ Баннер **My Winter Car** (релиз 29.12.2025).
- 📱 Полностью адаптивно, с зерном плёнки, чекер-флагами и гаражным настроением.

## Быстрый старт (локально)

Любой статический сервер сойдёт:

```bash
python3 -m http.server 8000
# или: npx serve .
```

Открыть <http://localhost:8000>. Без ключей Supabase включится **демо-режим**: «аккаунты», посты и лайки живут только в твоём браузере (localStorage) и помечены табличкой `ДЕМО` в шапке.

## Демо → боевой режим (Supabase)

1. Создай бесплатный проект на [supabase.com](https://supabase.com) (карта не нужна).
2. **SQL Editor → New query** → вставь содержимое [`supabase/schema.sql`](supabase/schema.sql) → **Run**. Создаст таблицы `profiles` / `posts` / `likes` / `comments`, RLS-политики и публичный бакет `screenshots`.
3. **Settings → API** → скопируй **Project URL** и **anon public** ключ.
4. Впиши их в [`assets/js/config.js`](assets/js/config.js):
   ```js
   window.MSC_CONFIG = {
     SUPABASE_URL: 'https://<твой-проект>.supabase.co',
     SUPABASE_ANON_KEY: '<твой anon public key>',
   };
   ```
5. Закоммить и запушь — табличка в шапке сменится с `ДЕМО` на `ONLINE`.

### Вход через GitHub и Google (опционально)

Сначала настрой **адреса возврата** (частая причина «не возвращается на сайт после входа»):

1. Supabase → **Authentication → URL Configuration**:
   - **Site URL**: `https://<пользователь>.github.io/site/`
   - **Redirect URLs**: добавь `https://<пользователь>.github.io/site/` (можно и с `/` и без)
2. Именно этот адрес передаёт сайт как `redirectTo` после OAuth.

**GitHub:**

1. [GitHub → Settings → Developer settings → OAuth Apps](https://github.com/settings/developers) → **New OAuth App**:
   - Application name: `Satsuma Garage`
   - Homepage URL: `https://idkwhatnamechoose.github.io/site/`
   - Authorization callback URL: `https://<твой-проект>.supabase.co/auth/v1/callback`
2. Скопируй **Client ID** → **Generate a new client secret**.
3. Supabase → **Authentication → Sign In / Providers → GitHub** → Enable → вставь Client ID / Secret → Save.

**Google:**

1. [Google Cloud Console](https://console.cloud.google.com) → выбери/создай проект.
2. **Google Auth Platform** (в старом интерфейсе: *APIs & Services → OAuth consent screen*):
   - **Branding**: название приложения (напр. `Satsuma Garage`), support email
   - **Audience**: `External` → после сохранения нажми **Publish app** (для базовых scope openid/email/profile верификация не нужна) — иначе вход будет только у тестовых пользователей
3. **Clients** (или *APIs & Services → Credentials*) → **Create client → Web application**:
   - Authorized redirect URIs: `https://<твой-проект>.supabase.co/auth/v1/callback`
   - (опционально) Authorized JavaScript origins: `https://idkwhatnamechoose.github.io`
4. Скопируй **Client ID** и **Client Secret**.
5. Supabase → **Authentication → Sign In / Providers → Google** → Enable → вставь Client ID / Secret → Save.

На странице входа появятся кнопки «Войти через GitHub» и «Войти через Google».

### Как устроена безопасность

- Читают ленту **все**, но создать пост / лайк / комментарий может только вошедший пользователь — это проверяет RLS на уровне базы, а не сайт.
- Редактировать и удалять кажется может только автор (`auth.uid() = author`).
- Скриншоты лежат в публичном бакете `screenshots/<user-id>/<uuid>.jpg`: писать можно только в свою папку (policy по `storage.foldername(name))[1] = auth.uid()`).
- `anon` ключ Supabase публичный по дизайну — секреты в репозиторий не нужны и не лежат.

## Деплой на GitHub Pages

1. Запушь ветку в GitHub (`git push origin <ветка>`), слей в `main` через Pull Request.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) соберёт статический сайт и выложит его. Ссылка появится в том же разделе Pages и в логах workflow.

Учитывай, что сайт живёт по адресу `https://<user>.github.io/site/`, поэтому все пути в проекте — **относительные**. Не ломай это при добавлении ассетов.

## Структура

```
.
├── index.html                  # весь сайт одной страницей (якорные разделы)
├── assets/
│   ├── css/style.css           # дизайн-система (гаражный зин, зерно, чекер)
│   ├── js/config.js            # ← сюда вписать ключи Supabase
│   ├── js/app.js               # логика: авторизация, лента, лайки, комментарии
│   ├── vendor/supabase.js      # supabase-js (UMD, закоммичен — никакого CDN)
│   └── img/                    # обложки и демо-скриншоты (сгенерированы ИИ)
├── supabase/schema.sql         # таблицы + RLS + бакет screenshots
├── .github/workflows/deploy.yml
└── .nojekyll                   # чтобы Pages отдавал файлы как есть
```

## Кастомизация

- Цвета и шрифты — переменные в `:root` в [`assets/css/style.css`](assets/css/style.css).
- Категории ленты — словарь `CATEGORIES` в [`assets/js/app.js`](assets/js/app.js) (не забудь поправить и `check` в `supabase/schema.sql`).
- Тикер новостей — разметка `.ticker` в `index.html`.

## Известные ограничения

- Демо-режим: данные только в текущем браузере, очистка localStorage = амнезия гаража.
- В живом режиме список постов ограничен последними 60 (ленивая подгрузка — в планах).
- Счётчик «участников» намеренно отсутствует: показывать число аккаунтов — плохая примета перед инспекцией.

## Дисклеймер

Фанатский некоммерческий проект. **My Summer Car** и **My Winter Car** — собственность Amistech Games. Satsuma Motors, Перярви, дядя Тойво, VBX-403 и вся остальная вымышленная Финляндия принадлежат воображению разработчиков и нашему.

Арт сайта сгенерирован ИИ по мотивам игры и не является скриншотами.

Сделано с любовью, машинным маслом и стратегией «сначала собери, потом крась».
