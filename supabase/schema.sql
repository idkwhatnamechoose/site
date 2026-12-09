-- ══════════════════════════════════════════════════════════════════
-- САТСУМА ГАРАЖ · схема базы данных для Supabase
-- Выполни в: Supabase → SQL Editor → New query → вставь всё → Run
-- Идемпотентно: можно перезапускать.
-- ══════════════════════════════════════════════════════════════════

-- ── Профили (по одному на пользователя auth.users) ──────────────────
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text unique not null check (char_length(username) between 3 and 24),
  avatar_url text,
  created_at timestamptz not null default now()
);

-- Автоматически создаёт профиль при регистрации.
-- Имя берётся из raw_user_meta_data->>'username' (его передаёт сайт),
-- иначе — из начала uuid.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, username)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'username'), ''), 'satsuma_' || substr(new.id::text, 1, 8))
  );
  return new;
exception
  when unique_violation then
    insert into public.profiles (id, username)
    values (new.id, 'satsuma_' || substr(new.id::text, 1, 8))
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Посты (скриншоты, истории, мемы) ───────────────────────────────
create table if not exists public.posts (
  id         uuid primary key default gen_random_uuid(),
  author     uuid not null references public.profiles (id) on delete cascade,
  title      text not null check (char_length(title) between 3 and 140),
  body       text not null default '' check (char_length(body) <= 1000),
  category   text not null default 'screenshots'
             check (category in ('screenshots', 'funny', 'build', 'stories', 'memes')),
  image_url  text,
  created_at timestamptz not null default now()
);
create index if not exists posts_created_at_idx on public.posts (created_at desc);

-- ── Лайки ───────────────────────────────────────────────────────────
create table if not exists public.likes (
  post_id    uuid not null references public.posts (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists likes_user_idx on public.likes (user_id);

-- ── Комментарии ─────────────────────────────────────────────────────
create table if not exists public.comments (
  id         bigint generated always as identity primary key,
  post_id    uuid not null references public.posts (id) on delete cascade,
  author     uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments (post_id, created_at);

-- ══════════════════════════════════════════════════════════════════
-- ROW LEVEL SECURITY: читают все, пишут только свои
-- ══════════════════════════════════════════════════════════════════
alter table public.profiles enable row level security;
alter table public.posts    enable row level security;
alter table public.likes    enable row level security;
alter table public.comments enable row level security;

-- profiles: читаем все, вставляет только владелец (триггер) или сам пользователь
drop policy if exists "profiles_select_all" on public.profiles;
create policy "profiles_select_all" on public.profiles for select using (true);
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles for insert with check (auth.uid() = id);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- posts: читаем все; создаём/меняем/удаляем только свои
drop policy if exists "posts_select_all" on public.posts;
create policy "posts_select_all" on public.posts for select using (true);
drop policy if exists "posts_insert_own" on public.posts;
create policy "posts_insert_own" on public.posts for insert with check (auth.uid() = author);
drop policy if exists "posts_update_own" on public.posts;
create policy "posts_update_own" on public.posts for update using (auth.uid() = author) with check (auth.uid() = author);
drop policy if exists "posts_delete_own" on public.posts;
create policy "posts_delete_own" on public.posts for delete using (auth.uid() = author);

-- likes: читаем все; ставим/убираем только свои
drop policy if exists "likes_select_all" on public.likes;
create policy "likes_select_all" on public.likes for select using (true);
drop policy if exists "likes_insert_own" on public.likes;
create policy "likes_insert_own" on public.likes for insert with check (auth.uid() = user_id);
drop policy if exists "likes_delete_own" on public.likes;
create policy "likes_delete_own" on public.likes for delete using (auth.uid() = user_id);

-- comments: читаем все; создаём/удаляем только свои
drop policy if exists "comments_select_all" on public.comments;
create policy "comments_select_all" on public.comments for select using (true);
drop policy if exists "comments_insert_own" on public.comments;
create policy "comments_insert_own" on public.comments for insert with check (auth.uid() = author);
drop policy if exists "comments_delete_own" on public.comments;
create policy "comments_delete_own" on public.comments for delete using (auth.uid() = author);

-- ══════════════════════════════════════════════════════════════════
-- Хранилище скриншотов: публичный бакет, писать — только себе в папку
-- ══════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public)
values ('screenshots', 'screenshots', true)
on conflict (id) do nothing;

drop policy if exists "screenshots_public_read" on storage.objects;
create policy "screenshots_public_read" on storage.objects
  for select using (bucket_id = 'screenshots');

drop policy if exists "screenshots_insert_own_folder" on storage.objects;
create policy "screenshots_insert_own_folder" on storage.objects
  for insert with check (
    bucket_id = 'screenshots'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "screenshots_delete_own_folder" on storage.objects;
create policy "screenshots_delete_own_folder" on storage.objects
  for delete using (
    bucket_id = 'screenshots'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ══════════════════════════════════════════════════════════════════
-- Готово! Дальше:
-- 1) Settings → API → скопируй Project URL и anon public key
-- 2) вставь их в assets/js/config.js
-- 3) (опционально) Auth → Providers → GitHub для входа через GitHub
-- ══════════════════════════════════════════════════════════════════
