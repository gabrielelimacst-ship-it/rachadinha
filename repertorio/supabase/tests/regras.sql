-- Testes das regras do banco. Rodar em um Supabase LOCAL: psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/regras.sql
begin;
create function pg_temp.sou(u uuid) returns void language sql as $$
  select set_config('role', 'authenticated', true), set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true) $$;
create function pg_temp.falha(cmd text) returns void language plpgsql as $$
begin
  begin execute cmd; set constraints all immediate; exception when others then set constraints all deferred; return; end;
  raise exception 'deveria ter falhado: %', cmd;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@teste.dev'), ('00000000-0000-0000-0000-00000000000b', 'b@teste.dev');

create temp table t (k text primary key, v uuid); grant all on t to authenticated;

-- importar duas vezes = uma obra; atualização não apaga o que faltou
insert into t select 'filme', import_work('{"kind":"filme","source":"tmdb","title":"Aftersun","runtime_min":101,"directors":["Charlotte Wells"]}', '{"tmdb_movie":"1"}');
do $$ begin assert import_work('{"kind":"filme","source":"tmdb","title":"Aftersun (novo)"}', '{"tmdb_movie":"1"}') = (select v from t where k = 'filme');
  assert (select title = 'Aftersun (novo)' and runtime_min = 101 and directors = '{Charlotte Wells}' from works where id = (select v from t where k = 'filme')); end $$;
-- mesmo número no TMDB para filme e série = obras diferentes
insert into t select 'serie', import_work('{"kind":"serie","source":"tmdb","title":"Outra"}', '{"tmdb_tv":"1"}', '[{"number":1,"name":"T1"}]');
-- livro: mesmo ISBN em fornecedores diferentes = mesma edição; ISBN diferente = outra edição
insert into t select 'livro', import_work('{"kind":"livro","source":"google_books","title":"Torto arado"}', '{"google_books":"abc","isbn13":"9786580309313"}');
do $$ begin
  assert (select v from t where k='serie') <> (select v from t where k='filme');
  assert import_work('{"kind":"livro","source":"open_library","title":"Torto arado"}', '{"open_library":"OL1M","isbn13":"9786580309313"}') = (select v from t where k='livro');
  assert import_work('{"kind":"livro","source":"open_library","title":"Torto arado"}', '{"open_library":"OL2M","isbn13":"9789722068123"}') <> (select v from t where k='livro');
end $$;

select pg_temp.sou('00000000-0000-0000-0000-00000000000a');
do $$ declare w uuid := (select v from t where k='filme'); c1 uuid; c2 uuid; c3 uuid; x1 uuid; x2 uuid; r numeric;
begin
  assert (select count(*) = 25 from criteria);
  select id into c1 from criteria where kind='filme' and name='Roteiro'; select id into c2 from criteria where kind='filme' and name='Direção';
  select id into c3 from criteria where kind='filme' and name='Ritmo';
  update criteria set weight = 3 where id = c1;
  -- (8×3 + 6×1 + 0×1) ÷ 5 = 6,0 : zero conta, não avaliado não conta
  x1 := register_experience(w, 'concluido', '{"finished_on":"2026-03-01","mood":"calma"}', jsonb_build_object(c1, 8, c2, 6, c3, 0), null, '{Me fez chorar,me fez chorar}');
  assert (select weighted_score from ratings where experience_id = x1) = 6.0;
  assert (select count(*) = 1 from tags);
  -- mudar o peso depois não reescreve a nota antiga
  update criteria set weight = 1 where id = c1;
  assert (select weight from rating_scores where criterion_id = c1) = 3;
  -- rever = segunda experiência, mesma obra, nota antiga preservada
  x2 := register_experience(w, 'repetido', '{"finished_on":"2028-03-01"}', '{}', 9.5);
  assert (select count(*) = 2 from experiences) and (select count(*) = 1 from user_works) and (select count(*) = 2 from ratings);
  perform rate_experience(x2, jsonb_build_object(c1, 10));
  assert (select count(*) = 2 from ratings where experience_id = x2);
  insert into t values ('exp', x1), ('crit', c1);
end $$;
insert into curations (id, type, name) values ('00000000-0000-0000-0000-0000000000c1', 'lista', 'Favoritos');
insert into curation_items (curation_id, work_id) select '00000000-0000-0000-0000-0000000000c1', v from t where k='filme';
insert into works (id, kind, source, created_by, title) values ('00000000-0000-0000-0000-0000000000f1', 'livro', 'manual', auth.uid(), 'Fanzine da Ana');

-- proibições para quem está logado
select pg_temp.falha('update ratings set manual_score = 1');
select pg_temp.falha('insert into ratings (user_id, work_id, experience_id, manual_score) select user_id, work_id, id, 1 from experiences');
select pg_temp.falha('select import_work(''{}'', ''{}'')');
select pg_temp.falha('delete from user_works');                                   -- tem histórico
select pg_temp.falha('select rate_experience((select v from t where k=''exp''), jsonb_build_object((select v from t where k=''crit''), 11))');
select pg_temp.falha('insert into works (kind, source, title) values (''filme'', ''tmdb'', ''Pirata'')');
do $$ declare n int; begin update works set title = 'Invadido' where source <> 'manual'; get diagnostics n = row_count; assert n = 0; end $$;

-- outra pessoa: vê o catálogo e nada da vida alheia
select pg_temp.sou('00000000-0000-0000-0000-00000000000b');
do $$ begin
  assert (select count(*) from works where source <> 'manual') >= 4;
  assert (select count(*) from works where source = 'manual') = 0;
  assert (select count(*) from user_works) + (select count(*) from experiences) + (select count(*) from ratings) + (select count(*) from rating_scores)
       + (select count(*) from curations) + (select count(*) from curation_items) + (select count(*) from tags) + (select count(*) from activities) = 0;
  assert (select count(*) from profiles) = 1;
end $$;
select pg_temp.falha('select rate_experience((select v from t where k=''exp''), ''{}'', 1)');
select pg_temp.falha('insert into user_works (work_id) values (''00000000-0000-0000-0000-0000000000f1'')');
select pg_temp.falha('insert into experiences (user_id, work_id) select ''00000000-0000-0000-0000-00000000000a'', v from t where k=''filme''');
insert into user_works (work_id) select v from t where k='livro';
select pg_temp.falha('insert into curation_items (curation_id, work_id) select ''00000000-0000-0000-0000-0000000000c1'', v from t where k=''livro''');

-- visitante sem login: nada
select set_config('role', 'anon', true);
select pg_temp.falha('select * from works');

-- excluir a conta leva tudo dela e preserva o catálogo
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-00000000000a';
set constraints all immediate;
do $$ begin assert (select count(*) from experiences where user_id = '00000000-0000-0000-0000-00000000000a') = 0; assert (select count(*) from works where source <> 'manual') >= 4; end $$;
rollback;
\echo 'OK: todas as regras passaram'
