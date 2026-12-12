-- ──────────────────────────────────────────────────────────
-- 027 The journey_milestone_reached event (G3.5, D-031, events contract 1.4.0)
--
-- Every milestone kind has a server event (events contract). Migration 026 reports Journey
-- milestones as `journey_milestone`; the settlement outbox trigger (021) is replaced unchanged
-- except for that branch, which writes `journey_milestone_reached` (`milestone`, `region`,
-- `active_days`) once per settlement and milestone. Mixpanel is on hold (D-026): the outbox only
-- stores it.
-- ──────────────────────────────────────────────────────────

create or replace function private.outbox_on_settlement()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  base jsonb := private.settlement_event_base(new);
  r jsonb := new.request;
  resp jsonb := new.response;
  sid text := new.activity_session_id::text;
  streak_current integer;
  award_xp integer;
  award_energy integer;
  settled jsonb;
  content jsonb;
  run public.adventure_runs%rowtype;
  m jsonb;
begin
  streak_current := (private.current_streak(new.user_id) ->> 'current')::integer;
  award_xp := coalesce((select sum((a ->> 'xp')::integer) from jsonb_array_elements(resp -> 'award') a), 0);
  award_energy := coalesce((select sum((a ->> 'energy')::integer) from jsonb_array_elements(resp -> 'award') a), 0);
  settled := jsonb_build_object(
    'rewarded', new.rewarded,
    'not_rewarded_reason', coalesce(new.not_rewarded_reason, 'none'),
    'xp_awarded', award_xp,
    'energy_awarded', greatest(award_energy, 0),
    'streak_current', streak_current);
  content := jsonb_build_object('passage_path', new.passage_path, 'content_version', new.content_version);

  if new.activity_type = 'alarm_recital' then
    -- Test rings never produce an event (invariant 2).
    if r #>> '{occurrence,kind}' = 'scheduled' then
      perform private.emit(new.user_id, 'alarm_recital_settled', sid || '|alarm_recital_settled', new.completed_at,
        base || settled || content || jsonb_build_object(
          'mode', r ->> 'mode',
          'outcome', r ->> 'outcome',
          'snooze_count', private.json_number(r #> '{occurrence,snoozeCount}'),
          'evidence_method', r #>> '{evidence,method}',
          'score', round(private.json_number(r #> '{evidence,score}'), 2),
          'scored_offline', private.json_boolean(r #> '{evidence,scoredOffline}'),
          'attempts', private.json_number(r #> '{evidence,attempts}'),
          'hints_used', private.json_number(r #> '{evidence,hintsUsed}'),
          'minutes_after_scheduled',
            round(extract(epoch from new.completed_at - (r #>> '{occurrence,scheduledForUtc}')::timestamptz) / 60),
          'edition', r #>> '{scripture,edition}'));
    end if;
  elsif new.activity_type = 'lesson' then
    perform private.emit(new.user_id, 'lesson_settled', sid || '|lesson_settled', new.completed_at,
      base || settled || content || jsonb_build_object(
        'completed', private.json_boolean(r -> 'completed'),
        'exercises_completed', private.json_number(r -> 'exercisesCompleted'),
        'exercises_total', private.json_number(r -> 'exercisesTotal'),
        'hints_used', private.json_number(r -> 'hintsUsed'),
        'unaided_recall_score', round(private.json_number(r -> 'unaidedRecallScore'), 2)));
  elsif new.activity_type = 'review' then
    perform private.emit(new.user_id, 'review_settled', sid || '|review_settled', new.completed_at,
      base || settled || content || jsonb_build_object(
        'was_scheduled', private.json_boolean(r -> 'wasScheduled'),
        'completed', private.json_boolean(r -> 'completed'),
        'passed', private.json_boolean(r -> 'passed'),
        'recall_score', round(private.json_number(r -> 'recallScore'), 2),
        'hints_used', private.json_number(r -> 'hintsUsed')));
  elsif new.activity_type = 'confession' then
    -- Confessions are never scored (design question 8).
    perform private.emit(new.user_id, 'confession_settled', sid || '|confession_settled', new.completed_at,
      base || settled || content || jsonb_build_object(
        'mode', r ->> 'mode',
        'completed', private.json_boolean(r -> 'completed')));
  elsif new.activity_type = 'adventure_step' then
    select * into run from public.adventure_runs a
      where a.start_session_id = new.activity_session_id or a.claim_session_id = new.activity_session_id;
    if run.adventure_run_id is not null then
      if run.start_session_id = new.activity_session_id then
        perform private.emit(new.user_id, 'adventure_started', sid || '|adventure_started', new.completed_at,
          base || jsonb_build_object(
            'adventure_kind', run.kind, 'energy_spent', greatest(-award_energy, 0), 'flight_class', run.flight_class,
            'region', run.region_key, 'narrative_version', run.narrative_version, 'template_id', run.template_id));
      else
        perform private.emit(new.user_id, 'adventure_claimed', sid || '|adventure_claimed', new.completed_at,
          base || jsonb_build_object(
            'adventure_kind', run.kind, 'region', run.region_key, 'narrative_version', run.narrative_version,
            'template_id', run.template_id,
            'minutes_after_return', greatest(0, round(extract(epoch from run.claimed_at - run.returns_at) / 60))));
      end if;
    end if;
  end if;

  -- Milestones first reached by this settlement (the response lists each once; replays list none).
  for m in select * from jsonb_array_elements(coalesce(resp -> 'milestones', '[]'::jsonb)) loop
    if m ->> 'kind' = 'streak_milestone' then
      perform private.emit(new.user_id, 'streak_milestone_reached', sid || '|streak_milestone_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('streak_length', (m ->> 'value')::integer));
    elsif m ->> 'kind' = 'level_up' then
      perform private.emit(new.user_id, 'level_reached', sid || '|level_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('level', (m ->> 'value')::integer));
    elsif m ->> 'kind' = 'growth_stage_up' then
      perform private.emit(new.user_id, 'growth_stage_reached', sid || '|growth_stage_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('growth_stage', (m ->> 'value')::integer));
    elsif m ->> 'kind' = 'story_milestone' then
      perform private.emit(new.user_id, 'story_milestone_reached', sid || '|story_milestone_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object(
          'milestone', m ->> 'value', 'region', run.region_key, 'narrative_version', run.narrative_version));
    elsif m ->> 'kind' = 'verse_mastered' then
      perform private.emit(new.user_id, 'verse_mastered', sid || '|verse_mastered|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('passage_path', m ->> 'value'));
    elsif m ->> 'kind' = 'retention_confirmed' then
      perform private.emit(new.user_id, 'verse_retention_confirmed', sid || '|verse_retention_confirmed|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object('passage_path', m ->> 'value'));
    elsif m ->> 'kind' = 'journey_milestone' then
      perform private.emit(new.user_id, 'journey_milestone_reached', sid || '|journey_milestone_reached|' || (m ->> 'value'),
        new.completed_at, base || jsonb_build_object(
          'milestone', m ->> 'value',
          'region', (select j.region_key from public.journey_milestones j where j.milestone = m ->> 'value'),
          'active_days', (select u.active_days from public.user_journey_milestones u
                          where u.user_id = new.user_id and u.milestone = m ->> 'value')));
    end if;
  end loop;
  return null;
exception when others then
  raise warning 'analytics outbox (settlement) skipped: % (%)', sqlstate, sqlerrm;
  return null;
end;
$$;

revoke all on function private.outbox_on_settlement() from public, anon, authenticated;
