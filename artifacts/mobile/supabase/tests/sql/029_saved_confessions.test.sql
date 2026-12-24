-- SQL tests for migration 029: saved confessions are private, own rows only, never updated.
--
-- One transaction: BEGIN … ROLLBACK, so nothing commits (no test user, no row). Send the file whole.
-- Any failed check raises "FAIL: ...".

begin;

insert into auth.users (id, aud, role, email) values
  ('ccccccc1-0000-4000-8000-000000000029', 'authenticated', 'authenticated', 'saved-a@example.test'),
  ('ccccccc2-0000-4000-8000-000000000029', 'authenticated', 'authenticated', 'saved-b@example.test');

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;

-- True when `statement` is refused with `code`.
create function pg_temp.refused(statement text, code text) returns boolean language plpgsql as $$
begin
  execute statement;
  return false;
exception when others then
  return sqlstate = code;
end $$;

create function pg_temp.check_that(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', label; end if;
end $$;

do $$
declare
  a constant uuid := 'ccccccc1-0000-4000-8000-000000000029';
  b constant uuid := 'ccccccc2-0000-4000-8000-000000000029';
  path_one text;
  path_two text;
  n integer;
begin
  select min(passage_path), max(passage_path) into path_one, path_two from public.content_passages;
  perform pg_temp.check_that('two passages are seeded', path_one < path_two);

  perform pg_temp.check_that('row level security is on',
    (select relrowsecurity from pg_class where oid = 'public.saved_confessions'::regclass));
  perform pg_temp.check_that('anon has no access',
    not has_table_privilege('anon', 'public.saved_confessions', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
    and not has_any_column_privilege('anon', 'public.saved_confessions', 'SELECT, INSERT, UPDATE'));

  -- User A saves two; saving again is harmless.
  perform pg_temp.act_as(a);
  set local role authenticated;
  insert into public.saved_confessions (passage_path) values (path_one);
  insert into public.saved_confessions (user_id, passage_path) values (a, path_two), (a, path_one)
    on conflict (user_id, passage_path) do nothing;
  select count(*) into n from public.saved_confessions;
  perform pg_temp.check_that('A sees two saved', n = 2);

  perform pg_temp.check_that('an unknown passage is refused',
    pg_temp.refused('insert into public.saved_confessions (passage_path) values (''no/unit-01/gen-1-1'')', '23503'));
  perform pg_temp.check_that('saved_at can''t be set',
    pg_temp.refused(format('insert into public.saved_confessions (passage_path, saved_at) values (%L, now())', path_one), '42501'));
  perform pg_temp.check_that('update is refused',
    pg_temp.refused(format('update public.saved_confessions set passage_path = %L', path_one), '42501'));

  -- User B sees nothing of A's, can't write as A, and can't remove A's.
  perform pg_temp.act_as(b);
  select count(*) into n from public.saved_confessions;
  perform pg_temp.check_that('B sees none of A''s', n = 0);
  perform pg_temp.check_that('B can''t save as A',
    pg_temp.refused(format('insert into public.saved_confessions (user_id, passage_path) values (%L, %L)', a, path_one), '42501'));
  delete from public.saved_confessions where user_id = a;
  get diagnostics n = row_count;
  perform pg_temp.check_that('B removes none of A''s', n = 0);

  -- A removes one of their own.
  perform pg_temp.act_as(a);
  delete from public.saved_confessions where passage_path = path_one;
  get diagnostics n = row_count;
  perform pg_temp.check_that('A removes one', n = 1);
  select count(*) into n from public.saved_confessions;
  perform pg_temp.check_that('A keeps the other', n = 1);

  reset role;
  delete from auth.users where id = a;
  select count(*) into n from public.saved_confessions where user_id = a;
  perform pg_temp.check_that('saved rows go with the account', n = 0);
end $$;

select jsonb_build_object('all_checks_passed', true) as result;

rollback;
