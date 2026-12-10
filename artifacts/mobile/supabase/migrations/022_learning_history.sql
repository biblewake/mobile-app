-- ──────────────────────────────────────────────────────────
-- 022 Learning history (BW-G2-08, settlement contract 1.6.0)
--
-- get_learning_history(request): the signed-in user's settled lessons, reviews and alarm
-- recitals of content passages, oldest first, each projected to exactly the fields the client's
-- recallAttemptFromRequest reads (lib/learn/scheduler.ts) plus its local date. The client rebuilds
-- per-passage progress from it with the same shared rules the server uses for the mastery
-- bonuses (021), so the progress it shows comes from the server (rule 6).
--
--   * read-only; security definer scoped to auth.uid(); search_path pinned
--   * keyset paging: at most 500 entries per page, `nextCursor` until the end
--   * served by a partial index on (user_id, completed_at, activity_session_id)
--
-- A server-side progress table can replace the replay later behind the same RPC shape (the client
-- only reads entries), so the client doesn't change.
-- ──────────────────────────────────────────────────────────

create index activity_settlements_learning_history_idx
  on public.activity_settlements (user_id, completed_at, activity_session_id)
  where passage_path is not null and activity_type in ('lesson', 'review', 'alarm_recital');

-- One settlement as a LearningHistoryEntry: identifiers, flags and scores only. Never the
-- transcript, audio or any text (rule 7): there are none in requests, and none are copied here.
create function private.learning_history_entry(s public.activity_settlements)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'activitySessionId', s.activity_session_id,
    'activityType', s.activity_type,
    'localDate', to_char(s.local_date, 'YYYY-MM-DD'))
  || case s.activity_type
    when 'lesson' then jsonb_build_object(
      'passagePath', s.request -> 'passagePath',
      'edition', s.request -> 'edition',
      'completed', s.request -> 'completed',
      'unaidedRecallScore', coalesce(s.request -> 'unaidedRecallScore', 'null'::jsonb))
    when 'review' then jsonb_build_object(
      'passagePath', s.request -> 'passagePath',
      'edition', s.request -> 'edition',
      'completed', s.request -> 'completed',
      'recallScore', coalesce(s.request -> 'recallScore', 'null'::jsonb),
      'passed', s.request -> 'passed')
    else jsonb_build_object(
      'occurrence', jsonb_build_object('kind', s.request #> '{occurrence,kind}'),
      'mode', s.request -> 'mode',
      'outcome', s.request -> 'outcome',
      'scripture', jsonb_build_object(
        'passagePath', s.request #> '{scripture,passagePath}',
        'edition', s.request #> '{scripture,edition}'),
      'evidence', jsonb_build_object(
        'method', s.request #> '{evidence,method}',
        'score', coalesce(s.request #> '{evidence,score}', 'null'::jsonb),
        'hintsUsed', coalesce(s.request #> '{evidence,hintsUsed}', '0'::jsonb)))
  end;
$$;

-- The cursor: "<completed_at in microseconds since the epoch>|<activity session id>", opaque to
-- the client.
create function private.learning_history_cursor(s public.activity_settlements)
returns text
language sql
immutable
set search_path = ''
as $$
  select ((extract(epoch from s.completed_at) * 1000000)::bigint)::text || '|' || s.activity_session_id::text;
$$;

create function private.get_learning_history(request jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  page_size integer := 500;
  after_text text;
  after_at timestamptz;
  after_id uuid;
  entries jsonb;
  more boolean;
  next_cursor text;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  request := coalesce(request, '{}'::jsonb);
  if jsonb_typeof(request) <> 'object' then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if request ? 'limit' then
    -- Nested, so the cast only runs on a number.
    if jsonb_typeof(request -> 'limit') <> 'number' then
      raise exception 'invalid_request' using errcode = '22023';
    end if;
    if (request ->> 'limit')::numeric <> floor((request ->> 'limit')::numeric) or (request ->> 'limit')::numeric < 1 then
      raise exception 'invalid_request' using errcode = '22023';
    end if;
    page_size := least(500, (request ->> 'limit')::numeric)::integer;
  end if;
  if jsonb_typeof(request -> 'after') = 'string' then
    after_text := request ->> 'after';
    if after_text !~ '^\d{1,19}\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'invalid_request' using errcode = '22023';
    end if;
    -- Exact to the microsecond (no floating point), so a page boundary never skips or repeats a row.
    after_at := timestamptz '1970-01-01 00:00:00+00' + (split_part(after_text, '|', 1) || ' microseconds')::interval;
    after_id := split_part(after_text, '|', 2)::uuid;
  elsif request ? 'after' and jsonb_typeof(request -> 'after') <> 'null' then
    raise exception 'invalid_request' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(private.learning_history_entry(p.r) order by p.n) filter (where p.n <= page_size), '[]'::jsonb),
         coalesce(bool_or(p.n > page_size), false),
         max(private.learning_history_cursor(p.r)) filter (where p.n = page_size)
    into entries, more, next_cursor
  from (
    select s as r, row_number() over (order by s.completed_at, s.activity_session_id) as n
    from public.activity_settlements s
    where s.user_id = uid
      and s.passage_path is not null
      and s.activity_type in ('lesson', 'review', 'alarm_recital')
      and (after_at is null or (s.completed_at, s.activity_session_id) > (after_at, after_id))
    order by s.completed_at, s.activity_session_id
    limit page_size + 1
  ) p;

  return jsonb_build_object(
    'entries', entries,
    'nextCursor', case when more then next_cursor end,
    'serverNowUtc', private.utc_instant_text(private.server_now()));
end;
$$;

create function public.get_learning_history(request jsonb default '{}'::jsonb) returns jsonb
  language sql stable security invoker set search_path = '' as $$ select private.get_learning_history(request) $$;

revoke all on function private.learning_history_entry(public.activity_settlements) from public, anon, authenticated;
revoke all on function private.learning_history_cursor(public.activity_settlements) from public, anon, authenticated;
revoke all on function private.get_learning_history(jsonb) from public, anon;
grant execute on function private.get_learning_history(jsonb) to authenticated;
revoke all on function public.get_learning_history(jsonb) from public, anon;
grant execute on function public.get_learning_history(jsonb) to authenticated;
