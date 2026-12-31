-- Repertório · base do banco (Fase 1)
-- Ideia central: OBRA (o filme) ≠ EXPERIÊNCIA (a sessão) ≠ AVALIAÇÃO (o que você achou naquela sessão).

create extension if not exists pgcrypto;

create type work_kind       as enum ('filme', 'serie', 'livro');
create type work_status     as enum ('quero', 'espera', 'consumindo', 'pausado', 'concluido', 'abandonado', 'repetido');
create type exp_outcome     as enum ('em_andamento', 'concluida', 'abandonada');
create type visibility      as enum ('privado', 'publico');
create type curation_type   as enum ('lista', 'colecao');
create type goal_count_mode as enum ('unicas', 'todas', 'so_primeira_vez');

-- ───────────────────────── Usuários ─────────────────────────
create table profiles (
  id           uuid primary key references auth.users on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  handle       text unique check (handle ~ '^[a-z0-9_]{3,30}$'),
  visibility   visibility not null default 'privado',
  settings     jsonb not null default '{}',
  created_at   timestamptz not null default now()
);

-- ───────────────────────── Obras (catálogo compartilhado) ─────────────────────────
create table works (
  id             uuid primary key default gen_random_uuid(),
  kind           work_kind not null,
  source         text not null check (source in ('tmdb', 'google_books', 'open_library', 'manual')),
  created_by     uuid references auth.users on delete cascade,
  title          text not null check (char_length(title) between 1 and 500),
  original_title text,
  year           int check (year between -3000 and 2200),
  release_date   date,
  synopsis       text,
  cover_url      text check (cover_url ~ '^https://'),
  backdrop_url   text check (backdrop_url ~ '^https://'),
  genres         text[] not null default '{}',
  countries      text[] not null default '{}',
  language       text,
  directors      text[] not null default '{}',
  creators       text[] not null default '{}',
  authors        text[] not null default '{}',
  cast_members   text[] not null default '{}',
  runtime_min    int check (runtime_min > 0),
  seasons_count  int check (seasons_count >= 0),
  episodes_count int check (episodes_count >= 0),
  airing_status  text,
  publisher      text,
  pages          int check (pages > 0),
  isbn13         text check (isbn13 ~ '^[0-9]{13}$'),
  synced_at      timestamptz,
  created_at     timestamptz not null default now(),
  -- obra manual tem dono; obra importada não pertence a ninguém
  check ((source = 'manual') = (created_by is not null))
);
create index on works (created_by) where created_by is not null;

-- A chave (fornecedor, id) impede a mesma obra de entrar duas vezes.
-- O ISBN também é um identificador: ISBN diferente = edição diferente = outra obra.
create table work_external_ids (
  provider    text not null check (provider in ('tmdb_movie', 'tmdb_tv', 'google_books', 'open_library', 'isbn13')),
  external_id text not null,
  work_id     uuid not null references works on delete cascade,
  primary key (provider, external_id)
);
create index on work_external_ids (work_id);

create table seasons (
  work_id       uuid not null references works on delete cascade,
  number        int not null check (number >= 0),
  name          text,
  episode_count int,
  air_date      date,
  cover_url     text,
  primary key (work_id, number)
);

-- ───────────────────────── A relação da pessoa com a obra ─────────────────────────
create table user_works (
  user_id          uuid not null default auth.uid() references auth.users on delete cascade,
  work_id          uuid not null references works on delete no action deferrable initially deferred,
  status           work_status not null default 'quero',
  is_favorite      boolean not null default false,
  -- personalizações: nunca tocadas pela atualização de metadados
  custom_title     text,
  custom_cover_url text check (custom_cover_url ~ '^https://'),
  custom_genres    text[],
  note             text,
  added_at         timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  primary key (user_id, work_id)
);
create index on user_works (work_id);

-- ───────────────────────── Experiências (o diário) ─────────────────────────
create table experiences (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users on delete cascade,
  work_id       uuid not null,
  season_number int,                 -- preenchido = foi só uma temporada
  outcome       exp_outcome not null default 'concluida',
  started_on    date,
  finished_on   date,                -- sem data = "não lembro quando"
  at_time       time,
  company       text,
  place         text,
  platform      text,
  mood          text,
  impressions   text,
  comments      text,
  quotes        text[] not null default '{}',
  photos        text[] not null default '{}',
  visibility    visibility not null default 'privado',
  created_at    timestamptz not null default now(),
  -- sem cascata: não dá para tirar da biblioteca uma obra que tem histórico
  -- (conferido no fim da transação, para que excluir a conta inteira funcione)
  foreign key (user_id, work_id) references user_works on delete no action deferrable initially deferred,
  unique (id, user_id, work_id),
  check (finished_on is null or started_on is null or finished_on >= started_on)
);
create index on experiences (user_id, finished_on desc);
create index on experiences (user_id, work_id);

-- ───────────────────────── Avaliações ─────────────────────────
create table criteria (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null default auth.uid() references auth.users on delete cascade,
  kind     work_kind not null,
  name     text not null check (char_length(name) between 1 and 60),
  weight   numeric(5,2) not null default 1 check (weight > 0),
  position int not null default 0,
  archived boolean not null default false
);
create index on criteria (user_id);

-- Só inserção: reavaliar cria outra linha. Vale a mais recente de cada experiência.
create table ratings (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null,
  work_id        uuid not null,
  experience_id  uuid not null,
  weighted_score numeric(4,2) check (weighted_score between 0 and 10),
  manual_score   numeric(4,2) check (manual_score between 0 and 10),
  created_at     timestamptz not null default clock_timestamp(),
  foreign key (experience_id, user_id, work_id) references experiences (id, user_id, work_id) on delete cascade,
  check (weighted_score is not null or manual_score is not null)
);
create index on ratings (user_id, work_id);
create index on ratings (experience_id);

-- Nome e peso são copiados: mudar um critério hoje não reescreve a nota de ontem.
-- Critério não avaliado = linha ausente. Nota zero = linha com 0.
create table rating_scores (
  rating_id    uuid not null references ratings on delete cascade,
  criterion_id uuid not null,
  name         text not null,
  weight       numeric(5,2) not null check (weight > 0),
  score        numeric(4,2) not null check (score between 0 and 10),
  primary key (rating_id, criterion_id)
);

-- ───────────────────────── Tags, listas, coleções, metas ─────────────────────────
create table tags (
  id      uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name    text not null check (char_length(name) between 1 and 60),
  unique (id, user_id)
);
create unique index on tags (user_id, lower(name));

create table work_tags (
  user_id uuid not null default auth.uid(),
  work_id uuid not null,
  tag_id  uuid not null,
  primary key (user_id, work_id, tag_id),
  foreign key (user_id, work_id) references user_works on delete cascade,
  foreign key (tag_id, user_id) references tags (id, user_id) on delete cascade
);
create index on work_tags (tag_id);

create table curations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  type        curation_type not null,
  name        text not null check (char_length(name) between 1 and 120),
  description text,
  cover_url   text check (cover_url ~ '^https://'),
  tags        text[] not null default '{}',
  visibility  visibility not null default 'privado',
  sort_mode   text not null default 'manual' check (sort_mode in ('manual', 'nota', 'data', 'titulo')),
  created_at  timestamptz not null default now(),
  unique (id, user_id)
);
create index on curations (user_id);

create table curation_items (
  curation_id uuid not null,
  user_id     uuid not null default auth.uid(),
  work_id     uuid not null,
  position    double precision not null default extract(epoch from clock_timestamp()),
  note        text,
  added_at    timestamptz not null default now(),
  primary key (curation_id, work_id),
  foreign key (curation_id, user_id) references curations (id, user_id) on delete cascade,
  foreign key (user_id, work_id) references user_works on delete cascade
);
create index on curation_items (user_id, work_id);

create table goals (
  user_id    uuid not null default auth.uid() references auth.users on delete cascade,
  year       int not null check (year between 1900 and 2200),
  kind       work_kind not null,
  target     int not null check (target > 0),
  count_mode goal_count_mode not null default 'unicas',
  primary key (user_id, year, kind)
);

-- ───────────────────────── Histórico de atividades (alimentará o feed) ─────────────────────────
create table activities (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users on delete cascade,
  verb       text not null,
  work_id    uuid references works on delete cascade,
  payload    jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index on activities (user_id, created_at desc);

create function log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'user_works' then
    if tg_op = 'INSERT' then
      insert into activities (user_id, verb, work_id, payload)
      values (new.user_id, 'adicionou', new.work_id, jsonb_build_object('status', new.status));
    elsif new.status is distinct from old.status then
      insert into activities (user_id, verb, work_id, payload)
      values (new.user_id, 'mudou_status', new.work_id, jsonb_build_object('de', old.status, 'para', new.status));
    end if;
  elsif tg_table_name = 'experiences' then
    insert into activities (user_id, verb, work_id, payload)
    values (new.user_id, 'registrou', new.work_id,
            jsonb_build_object('experiencia', new.id, 'resultado', new.outcome, 'temporada', new.season_number));
  elsif tg_table_name = 'ratings' then
    insert into activities (user_id, verb, work_id, payload)
    values (new.user_id, 'avaliou', new.work_id,
            jsonb_build_object('nota', coalesce(new.manual_score, new.weighted_score)));
  end if;
  return new;
end $$;
create trigger act_user_works  after insert or update of status on user_works for each row execute function log_activity();
create trigger act_experiences after insert on experiences for each row execute function log_activity();
create trigger act_ratings     after insert on ratings     for each row execute function log_activity();

create function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger touch_user_works before update on user_works for each row execute function touch_updated_at();

-- ───────────────────────── Conta nova: perfil + critérios sugeridos ─────────────────────────
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data->>'display_name', ''), 80));
  insert into criteria (user_id, kind, name, position)
  select new.id, k::work_kind, n, o
  from (values
    ('filme', array['Roteiro','Direção','Atuações','Fotografia','Trilha sonora','Personagens','Impacto emocional','Originalidade','Ritmo']),
    ('serie', array['Roteiro','Atuações','Personagens','Direção','Fotografia','Consistência','Evolução narrativa','Finalização']),
    ('livro', array['Escrita','Narrativa','Personagens','Construção de mundo','Originalidade','Ritmo','Impacto emocional','Finalização'])
  ) as d(k, names), unnest(names) with ordinality as u(n, o);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ───────────────────────── Operações atômicas ─────────────────────────
-- Avaliar: única porta de entrada das notas; a média é calculada aqui, não na tela.
-- nota = Σ(nota × peso) ÷ Σ(pesos), só com os critérios avaliados.
create function rate_experience(p_experience uuid, p_scores jsonb, p_manual numeric default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare e experiences; r uuid; w numeric; n int;
begin
  select * into e from experiences where id = p_experience and user_id = auth.uid();
  if not found then raise exception 'Experiência não encontrada' using errcode = 'P0002'; end if;

  select sum((s.value)::numeric * c.weight) / sum(c.weight), count(*) into w, n
  from jsonb_each_text(coalesce(p_scores, '{}')) s
  join criteria c on c.id = s.key::uuid and c.user_id = e.user_id;
  if n <> (select count(*) from jsonb_object_keys(coalesce(p_scores, '{}'))) then
    raise exception 'Critério inválido' using errcode = '22023';
  end if;

  insert into ratings (user_id, work_id, experience_id, weighted_score, manual_score)
  values (e.user_id, e.work_id, e.id, w, p_manual) returning id into r;
  insert into rating_scores (rating_id, criterion_id, name, weight, score)
  select r, c.id, c.name, c.weight, (s.value)::numeric
  from jsonb_each_text(coalesce(p_scores, '{}')) s
  join criteria c on c.id = s.key::uuid and c.user_id = e.user_id;
  return r;
end $$;

-- Registro rápido: status + experiência + nota + tags. Ou grava tudo, ou não grava nada.
create function register_experience(p_work uuid, p_status work_status, p_exp jsonb,
                                    p_scores jsonb default '{}', p_manual numeric default null,
                                    p_tags text[] default '{}') returns uuid
language plpgsql security invoker set search_path = public as $$
declare x uuid; t text;
begin
  insert into user_works (work_id, status) values (p_work, p_status)
  on conflict (user_id, work_id) do update set status = excluded.status;

  insert into experiences (work_id, season_number, outcome, started_on, finished_on, at_time, company, place,
                           platform, mood, impressions, comments, quotes, photos)
  select p_work, e.season_number, coalesce(e.outcome, 'concluida'), e.started_on, e.finished_on, e.at_time, e.company, e.place,
         e.platform, e.mood, e.impressions, e.comments, coalesce(e.quotes, '{}'), coalesce(e.photos, '{}')
  from jsonb_populate_record(null::experiences, p_exp) e
  returning id into x;

  if p_manual is not null or coalesce(p_scores, '{}') <> '{}' then
    perform rate_experience(x, p_scores, p_manual);
  end if;

  foreach t in array coalesce(p_tags, '{}') loop
    perform tag_work(p_work, t);
  end loop;
  return x;
end $$;

create function tag_work(p_work uuid, p_name text) returns void
language plpgsql security invoker set search_path = public as $$
declare t uuid;
begin
  insert into tags (name) values (trim(p_name)) on conflict (user_id, lower(name)) do nothing;
  select id into t from tags where user_id = auth.uid() and lower(name) = lower(trim(p_name));
  insert into work_tags (work_id, tag_id) values (p_work, t) on conflict do nothing;
end $$;

-- Importação do catálogo: só a Edge Function (service_role) executa.
-- Encontra a obra por qualquer identificador; se existe, atualiza SÓ o catálogo.
create function import_work(p_work jsonb, p_ids jsonb, p_seasons jsonb default '[]') returns uuid
language plpgsql security definer set search_path = public as $$
declare w works; found_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('import_work'));
  w := jsonb_populate_record(null::works, p_work);

  -- o id do fornecedor vale mais que o ISBN
  select x.work_id into found_id
  from jsonb_each_text(p_ids) i join work_external_ids x on x.provider = i.key and x.external_id = i.value
  order by (x.provider = 'isbn13') limit 1;

  if found_id is null then
    insert into works (kind, source, title) values (w.kind, w.source, w.title) returning id into found_id;
  end if;

  -- informação que o fornecedor não mandou não apaga a que já existia
  update works o set
    source = w.source, title = w.title,
    original_title = coalesce(w.original_title, o.original_title),
    year = coalesce(w.year, o.year), release_date = coalesce(w.release_date, o.release_date),
    synopsis = coalesce(w.synopsis, o.synopsis), cover_url = coalesce(w.cover_url, o.cover_url),
    backdrop_url = coalesce(w.backdrop_url, o.backdrop_url),
    genres = coalesce(nullif(w.genres, '{}'), o.genres), countries = coalesce(nullif(w.countries, '{}'), o.countries),
    language = coalesce(w.language, o.language),
    directors = coalesce(nullif(w.directors, '{}'), o.directors), creators = coalesce(nullif(w.creators, '{}'), o.creators),
    authors = coalesce(nullif(w.authors, '{}'), o.authors), cast_members = coalesce(nullif(w.cast_members, '{}'), o.cast_members),
    runtime_min = coalesce(w.runtime_min, o.runtime_min), seasons_count = coalesce(w.seasons_count, o.seasons_count),
    episodes_count = coalesce(w.episodes_count, o.episodes_count), airing_status = coalesce(w.airing_status, o.airing_status),
    publisher = coalesce(w.publisher, o.publisher), pages = coalesce(w.pages, o.pages),
    isbn13 = coalesce(w.isbn13, o.isbn13), synced_at = now()
  where o.id = found_id;

  insert into work_external_ids (provider, external_id, work_id)
  select key, value, found_id from jsonb_each_text(p_ids) on conflict do nothing;

  insert into seasons (work_id, number, name, episode_count, air_date, cover_url)
  select found_id, s.number, s.name, s.episode_count, s.air_date, s.cover_url
  from jsonb_populate_recordset(null::seasons, p_seasons) s
  on conflict (work_id, number) do update set name = excluded.name, episode_count = excluded.episode_count,
    air_date = excluded.air_date, cover_url = excluded.cover_url;
  return found_id;
end $$;

-- ───────────────────────── Segurança: cada pessoa só alcança o que é dela ─────────────────────────
alter table profiles          enable row level security;
alter table works             enable row level security;
alter table work_external_ids enable row level security;
alter table seasons           enable row level security;
alter table user_works        enable row level security;
alter table experiences       enable row level security;
alter table criteria          enable row level security;
alter table ratings           enable row level security;
alter table rating_scores     enable row level security;
alter table tags              enable row level security;
alter table work_tags         enable row level security;
alter table curations         enable row level security;
alter table curation_items    enable row level security;
alter table goals             enable row level security;
alter table activities        enable row level security;

create policy eu on profiles       for select to authenticated using (id = (select auth.uid()));
create policy eu_edita on profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy ver_catalogo on works for select to authenticated using (created_by is null or created_by = (select auth.uid()));
create policy criar_manual on works for insert to authenticated with check (source = 'manual' and created_by = (select auth.uid()));
create policy editar_manual on works for update to authenticated
  using (created_by = (select auth.uid())) with check (source = 'manual' and created_by = (select auth.uid()));
create policy apagar_manual on works for delete to authenticated using (created_by = (select auth.uid()));
create policy ver_ids on work_external_ids for select to authenticated using (true);
create policy ver_temporadas on seasons for select to authenticated using (true);

create policy minhas on user_works for all to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from works w where w.id = work_id));
create policy minhas on experiences    for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy minhas on criteria       for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy minhas on tags           for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy minhas on work_tags      for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy minhas on curations      for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy minhas on curation_items for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy minhas on goals          for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- notas e atividades: leitura apenas (quem grava são as funções acima)
create policy ler on ratings       for select to authenticated using (user_id = (select auth.uid()));
create policy ler on rating_scores for select to authenticated using (exists (select 1 from ratings r where r.id = rating_id));
create policy ler on activities    for select to authenticated using (user_id = (select auth.uid()));

-- Permissões explícitas, para não depender do padrão do projeto
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to authenticated, service_role;
grant select on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant update (display_name, handle, visibility, settings) on profiles to authenticated;
grant insert, update, delete on works, user_works, experiences, criteria, tags, work_tags, curations, curation_items, goals to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function rate_experience(uuid, jsonb, numeric) to authenticated;
grant execute on function register_experience(uuid, work_status, jsonb, jsonb, numeric, text[]) to authenticated;
grant execute on function tag_work(uuid, text) to authenticated;
grant execute on function import_work(jsonb, jsonb, jsonb) to service_role;

-- ───────────────────────── Fotos das experiências (espaço privado) ─────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('memorias', 'memorias', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']);
create policy memorias_minhas on storage.objects for all to authenticated
  using (bucket_id = 'memorias' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'memorias' and (storage.foldername(name))[1] = (select auth.uid())::text);
