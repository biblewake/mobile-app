-- ──────────────────────────────────────────────────────────
-- 016 Companions and flights (BW-G2-01)
--
-- Companion record (reward settlement contract 1.2.0 "Companion record", companion contract
-- 2.0.1 §6) and flights (flight and story contract 1.1.0):
--   companions                          one per user; name via set_companion_name, growth
--                                       written only by settlement (store_streak)
--   story_regions, story_milestone_rules, flight_rules
--                                       the contract's tables of regions, unlock policy and
--                                       timings, as data (tunable without a release)
--   story_templates                     the story catalogue; published versions immutable
--   adventure_runs, story_milestones    runs and once-per-user milestones
--   settle_adventure_step               start / claim, through the settlement entry point
--   get_companion, set_companion_name
--
-- Release 1 (D-018, D-019): settlement_config.story_releases = ["R1"]. The fixture's templates
-- are seeded as drafts; the `story_preview` feature flag (on during G2–G3, like
-- content_preview) lets drafts fly until the founder publishes the reviewed set.
-- ──────────────────────────────────────────────────────────

-- ── Companion ────────────────────────────────────────────
create table public.companions (
  user_id         uuid primary key references public.users(id) on delete cascade,
  name            text not null
                    check (name = normalize(name, NFC) and name = btrim(name) and char_length(name) between 1 and 64),
  growth_stage    smallint not null default 0 check (growth_stage between 0 and 3),
  adopted_at      timestamptz not null default now(),
  name_updated_at timestamptz not null default now()
);

alter table public.companions enable row level security;
create policy "Read own companion" on public.companions for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.companions from anon, authenticated;
grant select on public.companions to authenticated;

-- The companion contract's name rules (§6.1), applied again on the server. The device's
-- allowlist is stricter; the server refuses what matters for safety and display: control and
-- format characters, bidi controls, zero-width spaces and ASCII punctuation other than
-- ' - . (so `< > @ / :` can never make a name look like markup or a link).
create function private.companion_name_check(raw text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  clean text;
begin
  clean := normalize(coalesce(raw, ''), NFC);
  clean := regexp_replace(clean, '[\s\u00A0\u0085\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+', ' ', 'g');
  clean := btrim(clean, ' ');
  if char_length(clean) = 0 then
    return jsonb_build_object('error', 'empty');
  end if;
  if char_length(clean) > 64 then
    return jsonb_build_object('error', 'too_long');
  end if;
  if clean ~ '[][\u0001-\u001F\u007F-\u009F\u00AD\u061C\u180E\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\uFFF9-\uFFFB!"#$%&()*+,/:;<=>?@\\^_`{|}~]'
     or clean !~ '[^ ''’.\u200C\u200D\uFE0F\u20E3-]' then
    return jsonb_build_object('error', 'invalid_character');
  end if;
  return jsonb_build_object('name', clean);
end;
$$;

create function private.companion_json(c public.companions)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'userId', c.user_id,
    'name', c.name,
    'growthStage', c.growth_stage,
    'adoptedAt', private.utc_instant_text(c.adopted_at),
    'nameUpdatedAt', private.utc_instant_text(c.name_updated_at));
$$;

-- SetCompanionNameRequest { name, chosenAtUtc } -> SetCompanionNameResponse. The first call
-- adopts the companion; later calls rename it (adopted_at never changes).
create function private.set_companion_name(request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  checked jsonb;
  saved public.companions%rowtype;
begin
  if uid is null then
    return jsonb_build_object('status', 'rejected', 'error', 'not_authenticated');
  end if;
  checked := private.companion_name_check(case when jsonb_typeof(request -> 'name') = 'string' then request ->> 'name' end);
  if checked ? 'error' then
    return jsonb_build_object('status', 'rejected', 'error', checked ->> 'error');
  end if;
  insert into public.users (id) values (uid) on conflict (id) do nothing;
  insert into public.companions as c (user_id, name, growth_stage, adopted_at, name_updated_at)
  values (uid, checked ->> 'name',
          private.growth_stage_for(coalesce((select s.active_days_total from public.streak_state s where s.user_id = uid), 0)),
          private.server_now(), private.server_now())
  on conflict (user_id) do update set
    name = excluded.name,
    name_updated_at = case when c.name is distinct from excluded.name then excluded.name_updated_at else c.name_updated_at end
  returning * into saved;
  return jsonb_build_object('status', 'saved', 'companion', private.companion_json(saved));
end;
$$;

-- CompanionRecord or null. Read-only.
create function private.get_companion()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.companion_json(c) from public.companions c where c.user_id = auth.uid();
$$;

-- Growth is written only by settlement: store_streak (015) now also raises the companion's
-- stage, never lowering it.
create or replace function private.store_streak(uid uuid, streak jsonb)
returns void
language sql
set search_path = ''
as $$
  insert into public.streak_state as s (user_id, current_streak, longest_streak, active_days_total,
                                       last_active_local_date, state, updated_at)
  values (uid, (streak ->> 'current')::integer, (streak ->> 'longest')::integer,
          (streak ->> 'activeDaysTotal')::integer, (streak ->> 'lastActiveLocalDate')::date, streak, now())
  on conflict (user_id) do update set
    current_streak         = excluded.current_streak,
    longest_streak         = greatest(s.longest_streak, excluded.longest_streak),
    active_days_total      = greatest(s.active_days_total, excluded.active_days_total),
    last_active_local_date = excluded.last_active_local_date,
    state                  = excluded.state,
    updated_at             = now();
  update public.companions
    set growth_stage = greatest(growth_stage, private.growth_stage_for((streak ->> 'activeDaysTotal')::integer))
    where user_id = uid;
$$;

-- ── Story data: regions, unlock policy, timings ──────────
create table public.story_regions (
  region_key        text primary key check (region_key ~ '^[a-z]+(_[a-z]+)*$'),
  position          smallint not null unique,
  release           text not null check (release in ('R1','P1','P2')),
  narrative_version integer not null check (narrative_version >= 1),
  unlocked_by       text check (unlocked_by in ('intro_claimed','olive_leaf_found','land_discovered','nest_established')),
  title_key         text not null,
  scene_asset_id    text not null
);

insert into public.story_regions (region_key, position, release, narrative_version, unlocked_by, title_key, scene_asset_id) values
  ('ark',         1, 'R1', 1, null,               'story.region.ark.title',        'scene.ark'),
  ('first_shore', 2, 'P1', 1, 'land_discovered',  'story.region.firstShore.title', 'scene.first_shore'),
  ('olive_grove', 3, 'P1', 1, 'nest_established', 'story.region.oliveGrove.title', 'scene.olive_grove');

-- MILESTONES (flight contract §4): milestone flags and completed flights, never dates.
create table public.story_milestone_rules (
  milestone                     text primary key check (milestone in ('intro_claimed','olive_leaf_found','land_discovered','nest_established')),
  position                      smallint not null unique,
  release                       text not null check (release in ('R1','P1','P2')),
  region_key                    text not null references public.story_regions(region_key),
  template_id                   text not null,
  flight_kind                   text not null check (flight_kind in ('intro','standard')),
  requires_milestones           text[] not null default '{}',
  min_completed_standard_flights integer not null default 0 check (min_completed_standard_flights >= 0),
  min_distinct_region           text references public.story_regions(region_key),
  min_distinct_count            integer check (min_distinct_count >= 1),
  unlocks_region                text references public.story_regions(region_key),
  check ((min_distinct_region is null) = (min_distinct_count is null))
);
create index story_milestone_rules_region_idx on public.story_milestone_rules (region_key);
create index story_milestone_rules_distinct_region_idx on public.story_milestone_rules (min_distinct_region);
create index story_milestone_rules_unlocks_idx on public.story_milestone_rules (unlocks_region);

insert into public.story_milestone_rules (milestone, position, release, region_key, template_id, flight_kind,
  requires_milestones, min_completed_standard_flights, min_distinct_region, min_distinct_count, unlocks_region) values
  ('intro_claimed',    1, 'R1', 'ark',         'ark.intro',                        'intro',    '{}',                   0, null,          null, null),
  ('olive_leaf_found', 2, 'P1', 'ark',         'ark.olive-leaf',                   'standard', '{intro_claimed}',      1, null,          null, null),
  ('land_discovered',  3, 'P1', 'ark',         'ark.land-sighted',                 'standard', '{olive_leaf_found}',   2, null,          null, 'first_shore'),
  ('nest_established', 4, 'P1', 'first_shore', 'first_shore.a-place-to-call-home', 'standard', '{land_discovered}',    3, 'first_shore', 2,    'olive_grove');

create table public.flight_rules (
  flight_class    text primary key check (flight_class in ('intro','early','standard','extended','expedition')),
  min_minutes     integer not null check (min_minutes >= 0),
  max_minutes     integer not null,
  default_minutes integer not null,
  release         text not null check (release in ('R1','P1','P2')),
  check (min_minutes <= default_minutes and default_minutes <= max_minutes)
);

insert into public.flight_rules (flight_class, min_minutes, max_minutes, default_minutes, release) values
  ('intro',      0,    1,    0,    'R1'),
  ('early',      30,   60,   45,   'R1'),
  ('standard',   120,  240,  180,  'R1'),
  ('extended',   360,  480,  420,  'P1'),
  ('expedition', 1440, 4320, 2880, 'P2');

insert into public.settlement_config (key, value, description) values
  ('story_releases', '["R1"]', 'Story releases switched on (flight contract; Release 1 is R1 only, D-018/D-019).'),
  ('early_flights_before_standard', '3', 'Standard flights use the early class until this many are completed.'),
  ('standard_flights_per_local_day', '1', 'At most this many standard flights start per local day; the intro is extra.');

insert into public.feature_flags (key, value, description)
values ('story_preview', true, 'Draft and reviewed story templates can fly. On during G2–G3; turn off before release.')
on conflict (key) do nothing;

-- ── Story catalogue ──────────────────────────────────────
-- One row per template version. `body` is the StoryTemplate JSON; the columns repeat what
-- the server filters on and are checked against the body.
create table public.story_templates (
  template_id             text not null check (template_id ~ '^(ark|first_shore|olive_grove)\.[a-z0-9]+(-[a-z0-9]+)*$'),
  version                 integer not null check (version >= 1),
  region_key              text not null references public.story_regions(region_key),
  narrative_version       integer not null check (narrative_version >= 1),
  kind                    text not null check (kind in ('intro','milestone','repeatable')),
  milestone               text check (milestone in ('intro_claimed','olive_leaf_found','land_discovered','nest_established')),
  release                 text not null check (release in ('R1','P1','P2')),
  min_growth_stage        smallint not null default 0 check (min_growth_stage between 0 and 3),
  prerequisite_milestones text[] not null default '{}',
  reward_item_id          text check (reward_item_id ~ '^keepsake\.[a-z0-9]+(-[a-z0-9]+)*$'),
  body                    jsonb not null,
  editorial_status        text not null check (editorial_status in ('draft','reviewed','published','retired')),
  enabled                 boolean not null default true,
  created_at              timestamptz not null default now(),
  primary key (template_id, version),
  check ((kind = 'repeatable') = (milestone is null)),
  check (body ->> 'templateId' = template_id and (body ->> 'version')::integer = version),
  check (template_id like region_key || '.%')
);
create index story_templates_region_idx on public.story_templates (region_key);

-- Published (and retired) versions are immutable, except for retiring and the off switch.
create function private.story_templates_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.editorial_status in ('published', 'retired') then
    if tg_op = 'DELETE' then
      raise exception 'published story versions are never deleted; retire them';
    end if;
    if (new.template_id, new.version, new.region_key, new.narrative_version, new.kind, new.milestone, new.release,
        new.min_growth_stage, new.prerequisite_milestones, new.reward_item_id, new.body)
       is distinct from
       (old.template_id, old.version, old.region_key, old.narrative_version, old.kind, old.milestone, old.release,
        old.min_growth_stage, old.prerequisite_milestones, old.reward_item_id, old.body)
       or (old.editorial_status = 'retired' and new.editorial_status <> 'retired')
       or (old.editorial_status = 'published' and new.editorial_status not in ('published', 'retired')) then
      raise exception 'published story versions are immutable; create a new version';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger story_templates_guard
  before update or delete on public.story_templates
  for each row execute function private.story_templates_guard();

-- Seed: the templates of fixtures/story/release-1-ark.json, verbatim (all drafts, text as
-- i18n keys only; supabase/tests/story-seed.test.mjs checks this literal against the fixture).
insert into public.story_templates (template_id, version, region_key, narrative_version, kind, milestone, release,
  min_growth_stage, prerequisite_milestones, reward_item_id, body, editorial_status, enabled)
select t ->> 'templateId', (t ->> 'version')::integer, t ->> 'regionKey', (t ->> 'narrativeVersion')::integer,
       t ->> 'kind', t ->> 'milestone', t ->> 'release', (t ->> 'minGrowthStage')::smallint,
       array(select jsonb_array_elements_text(t -> 'prerequisiteMilestones')), t ->> 'rewardItemId', t,
       t ->> 'editorialStatus', (t ->> 'enabled')::boolean
from jsonb_array_elements($fixture$[{"templateId":"ark.intro","version":1,"regionKey":"ark","narrativeVersion":1,"kind":"intro","release":"R1","milestone":"intro_claimed","minGrowthStage":0,"prerequisiteMilestones":[],"textKeys":{"title":"story.ark.intro.title","story":"story.ark.intro.story"},"artAssetId":"scene.ark","choices":[],"rewardItemId":"keepsake.feather","scriptureLink":null,"editorialStatus":"draft","enabled":true,"repeatPolicy":"once"},{"templateId":"ark.cloud-shapes","version":1,"regionKey":"ark","narrativeVersion":1,"kind":"repeatable","release":"R1","milestone":null,"minGrowthStage":0,"prerequisiteMilestones":["intro_claimed"],"textKeys":{"title":"story.ark.cloud-shapes.title","story":"story.ark.cloud-shapes.story"},"artAssetId":"scene.ark","choices":[],"rewardItemId":"keepsake.sky-sketch","scriptureLink":null,"editorialStatus":"draft","enabled":true,"repeatPolicy":"after_exhaustion"},{"templateId":"ark.gentle-wind","version":1,"regionKey":"ark","narrativeVersion":1,"kind":"repeatable","release":"R1","milestone":null,"minGrowthStage":0,"prerequisiteMilestones":["intro_claimed"],"textKeys":{"title":"story.ark.gentle-wind.title","story":"story.ark.gentle-wind.story"},"artAssetId":"scene.ark","choices":[],"rewardItemId":"keepsake.feather","scriptureLink":null,"editorialStatus":"draft","enabled":true,"repeatPolicy":"after_exhaustion"},{"templateId":"ark.sunlight-on-water","version":1,"regionKey":"ark","narrativeVersion":1,"kind":"repeatable","release":"R1","milestone":null,"minGrowthStage":0,"prerequisiteMilestones":["intro_claimed"],"textKeys":{"title":"story.ark.sunlight-on-water.title","story":"story.ark.sunlight-on-water.story"},"artAssetId":"scene.ark","choices":[],"rewardItemId":"keepsake.sky-sketch","scriptureLink":null,"editorialStatus":"draft","enabled":true,"repeatPolicy":"after_exhaustion"}]$fixture$::jsonb) as t;

-- ── Runs and milestones ──────────────────────────────────
create table public.adventure_runs (
  adventure_run_id  uuid primary key,                  -- created on the device
  user_id           uuid not null references public.users(id) on delete cascade,
  kind              text not null check (kind in ('intro','standard')),
  flight_class      text not null references public.flight_rules(flight_class),
  region_key        text not null references public.story_regions(region_key),
  narrative_version integer not null,
  template_id       text not null,
  template_version  integer not null,
  started_at        timestamptz not null,              -- server clock
  returns_at        timestamptz not null,              -- server clock
  local_date        date not null,                     -- of the start
  start_session_id  uuid not null references public.activity_settlements(activity_session_id) on delete cascade,
  claimed_at        timestamptz,
  claim_session_id  uuid references public.activity_settlements(activity_session_id) on delete cascade,
  choice_id         text,
  reward_item_id    text,
  milestone         text,
  foreign key (template_id, template_version) references public.story_templates (template_id, version) on delete restrict,
  check (returns_at >= started_at),
  check ((claimed_at is null) = (claim_session_id is null))
);
create unique index adventure_runs_one_active  on public.adventure_runs (user_id) where claimed_at is null;
create unique index adventure_runs_one_intro   on public.adventure_runs (user_id) where kind = 'intro';
create unique index adventure_runs_one_per_day on public.adventure_runs (user_id, local_date) where kind = 'standard';
create index adventure_runs_user_template_idx  on public.adventure_runs (user_id, template_id);
create index adventure_runs_template_idx       on public.adventure_runs (template_id, template_version);
create index adventure_runs_start_session_idx  on public.adventure_runs (start_session_id);
create index adventure_runs_claim_session_idx  on public.adventure_runs (claim_session_id);
create index adventure_runs_flight_class_idx   on public.adventure_runs (flight_class);
create index adventure_runs_region_idx         on public.adventure_runs (region_key);

create table public.story_milestones (
  user_id           uuid not null references public.users(id) on delete cascade,
  milestone         text not null references public.story_milestone_rules(milestone),
  adventure_run_id  uuid not null references public.adventure_runs(adventure_run_id) on delete cascade,
  claim_session_id  uuid not null references public.activity_settlements(activity_session_id) on delete cascade,
  narrative_version integer not null,
  claimed_at        timestamptz not null,
  primary key (user_id, milestone)
);
create index story_milestones_milestone_idx on public.story_milestones (milestone);
create index story_milestones_run_idx       on public.story_milestones (adventure_run_id);
create index story_milestones_session_idx   on public.story_milestones (claim_session_id);

-- ── RLS ──────────────────────────────────────────────────
alter table public.story_regions         enable row level security;
alter table public.story_milestone_rules enable row level security;
alter table public.flight_rules          enable row level security;
alter table public.story_templates       enable row level security;
alter table public.adventure_runs        enable row level security;
alter table public.story_milestones      enable row level security;

create policy "Read story regions"   on public.story_regions         for select to authenticated using (true);
create policy "Read milestone rules" on public.story_milestone_rules for select to authenticated using (true);
create policy "Read flight rules"    on public.flight_rules          for select to authenticated using (true);
create policy "Read published stories, or drafts when story preview is on"
  on public.story_templates for select to authenticated
  using (
    enabled and (
      editorial_status = 'published'
      or (editorial_status in ('draft', 'reviewed')
          and exists (select 1 from public.feature_flags f where f.key = 'story_preview' and f.value))));
create policy "Read own runs"        on public.adventure_runs        for select to authenticated using (user_id = (select auth.uid()));
create policy "Read own milestones"  on public.story_milestones      for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.story_regions, public.story_milestone_rules, public.flight_rules, public.story_templates,
  public.adventure_runs, public.story_milestones from anon, authenticated;
grant select on public.story_regions, public.story_milestone_rules, public.flight_rules, public.story_templates,
  public.adventure_runs, public.story_milestones to authenticated;

-- ── Flight rules (flight.ts reference, ported) ───────────
create function private.story_releases()
returns text[]
language sql
stable
set search_path = ''
as $$
  select array(select jsonb_array_elements_text(private.config('story_releases')));
$$;

-- Draft and reviewed templates can fly while story_preview is on (like content_preview).
create function private.template_status_ok(status text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select status = 'published'
      or (status in ('draft', 'reviewed')
          and coalesce((select f.value from public.feature_flags f where f.key = 'story_preview'), false));
$$;

-- StoryProgress: claimed milestones, completed standard flights, distinct discoveries per
-- region and the companion's growth stage. Never reads a date.
create function private.story_progress(uid uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'claimedMilestones', coalesce((select jsonb_agg(m.milestone order by r.position)
                                   from public.story_milestones m join public.story_milestone_rules r using (milestone)
                                   where m.user_id = uid), '[]'::jsonb),
    'completedStandardFlights', (select count(*) from public.adventure_runs a
                                 where a.user_id = uid and a.kind = 'standard' and a.claimed_at is not null),
    'distinctDiscoveries', coalesce((select jsonb_object_agg(d.region_key, d.n) from (
                                       select a.region_key, count(distinct a.template_id) as n
                                       from public.adventure_runs a
                                       where a.user_id = uid and a.kind = 'standard' and a.claimed_at is not null
                                       group by a.region_key) d), '{}'::jsonb),
    'growthStage', coalesce((select c.growth_stage from public.companions c where c.user_id = uid),
                            private.growth_stage_for(coalesce((select s.active_days_total from public.streak_state s
                                                               where s.user_id = uid), 0))));
$$;

create function private.prerequisites_met(rule public.story_milestone_rules, progress jsonb)
returns boolean
language sql
stable
set search_path = ''
as $$
  select (select bool_and(progress -> 'claimedMilestones' ? m) from unnest(rule.requires_milestones) as m) is not false
     and (progress ->> 'completedStandardFlights')::integer >= rule.min_completed_standard_flights
     and (rule.min_distinct_region is null
          or coalesce((progress #>> array['distinctDiscoveries', rule.min_distinct_region])::integer, 0) >= rule.min_distinct_count);
$$;

-- milestoneDue: the first unclaimed milestone in story order, if it is a released standard
-- milestone whose prerequisites are met.
create function private.milestone_due(progress jsonb, releases text[])
returns public.story_milestone_rules
language plpgsql
stable
set search_path = ''
as $$
declare
  rule public.story_milestone_rules%rowtype;
begin
  for rule in select * from public.story_milestone_rules order by position loop
    continue when progress -> 'claimedMilestones' ? rule.milestone;
    if rule.flight_kind <> 'standard' or not rule.release = any (releases) then
      return null;
    end if;
    if private.prerequisites_met(rule, progress) then
      return rule;
    end if;
    return null;
  end loop;
  return null;
end;
$$;

-- latestVersion: the newest flyable, enabled version of a template id.
create function private.latest_template(id text)
returns public.story_templates
language sql
stable
set search_path = ''
as $$
  select t.* from public.story_templates t
  where t.template_id = id and t.enabled and private.template_status_ok(t.editorial_status)
  order by t.version desc
  limit 1;
$$;

-- selectRepeatable: an eligible repeatable in the region; never started first, then least
-- recently started, then by id. No randomness.
create function private.select_repeatable(uid uuid, region text, progress jsonb, releases text[])
returns public.story_templates
language sql
stable
set search_path = ''
as $$
  select e.* from (
    select distinct on (t.template_id) t.*
    from public.story_templates t
    where t.kind = 'repeatable' and t.region_key = region
      and t.release = any (releases) and t.enabled and private.template_status_ok(t.editorial_status)
      and t.min_growth_stage <= (progress ->> 'growthStage')::integer
      and (select bool_and(progress -> 'claimedMilestones' ? m) from unnest(t.prerequisite_milestones) as m) is not false
    order by t.template_id, t.version desc
  ) as e
  left join lateral (
    select max(a.started_at) as last_started
    from public.adventure_runs a
    where a.user_id = uid and a.template_id = e.template_id
  ) as h on true
  order by h.last_started is not null, h.last_started, e.template_id
  limit 1;
$$;

-- decideStart: {ok: true, regionKey, templateId, templateVersion, flightClass, energyCost}
-- or {ok: false, reason}. The order of the checks is the order of the reasons.
create function private.decide_start(uid uuid, kind text, requested_region text, today date, energy integer)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  progress jsonb := private.story_progress(uid);
  releases text[] := private.story_releases();
  cost integer := (private.config('standard_adventure_energy_cost'))::integer;
  intro public.story_milestone_rules%rowtype;
  due public.story_milestone_rules%rowtype;
  tpl public.story_templates%rowtype;
  flight_class text;
  open_regions text[];
  region text;
begin
  if exists (select 1 from public.adventure_runs a where a.user_id = uid and a.claimed_at is null) then
    return jsonb_build_object('ok', false, 'reason', 'active_flight');
  end if;
  if kind = 'intro' then
    if progress -> 'claimedMilestones' ? 'intro_claimed' then
      return jsonb_build_object('ok', false, 'reason', 'intro_already_claimed');
    end if;
    select * into intro from public.story_milestone_rules where milestone = 'intro_claimed';
    tpl := private.latest_template(intro.template_id);
    if tpl.template_id is null then
      return jsonb_build_object('ok', false, 'reason', 'no_eligible_template');
    end if;
    return jsonb_build_object('ok', true, 'regionKey', intro.region_key, 'templateId', tpl.template_id,
      'templateVersion', tpl.version, 'flightClass', 'intro', 'energyCost', 0);
  end if;
  if not progress -> 'claimedMilestones' ? 'intro_claimed' then
    return jsonb_build_object('ok', false, 'reason', 'intro_not_claimed');
  end if;
  -- A build with standard flights switched off refuses them; nothing is spent.
  if not 'R1' = any (releases) then
    return jsonb_build_object('ok', false, 'reason', 'no_eligible_template');
  end if;
  if (select count(*) from public.adventure_runs a where a.user_id = uid and a.kind = 'standard' and a.local_date = today)
     >= (private.config('standard_flights_per_local_day'))::integer then
    return jsonb_build_object('ok', false, 'reason', 'flown_today');
  end if;
  if energy < cost then
    return jsonb_build_object('ok', false, 'reason', 'energy_low');
  end if;
  flight_class := case when (progress ->> 'completedStandardFlights')::integer
                            < (private.config('early_flights_before_standard'))::integer
                       then 'early' else 'standard' end;
  due := private.milestone_due(progress, releases);
  if due.milestone is not null then
    -- A due milestone is the only destination, so the beat always happens.
    if requested_region is not null and requested_region <> due.region_key then
      return jsonb_build_object('ok', false, 'reason', 'region_locked');
    end if;
    tpl := private.latest_template(due.template_id);
    if tpl.template_id is not null then
      return jsonb_build_object('ok', true, 'regionKey', due.region_key, 'templateId', tpl.template_id,
        'templateVersion', tpl.version, 'flightClass', flight_class, 'energyCost', cost);
    end if;
  end if;
  open_regions := array(select r.region_key from public.story_regions r
                        where r.release = any (releases)
                          and (r.unlocked_by is null or progress -> 'claimedMilestones' ? r.unlocked_by)
                        order by r.position);
  region := coalesce(requested_region, open_regions[array_length(open_regions, 1)]);
  if region is null or not region = any (open_regions) then
    return jsonb_build_object('ok', false, 'reason', 'region_locked');
  end if;
  tpl := private.select_repeatable(uid, region, progress, releases);
  if tpl.template_id is null then
    return jsonb_build_object('ok', false, 'reason', 'no_eligible_template');
  end if;
  return jsonb_build_object('ok', true, 'regionKey', region, 'templateId', tpl.template_id,
    'templateVersion', tpl.version, 'flightClass', flight_class, 'energyCost', cost);
end;
$$;

create function private.run_json(r public.adventure_runs)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'adventureRunId', r.adventure_run_id, 'kind', r.kind, 'flightClass', r.flight_class,
    'regionKey', r.region_key, 'narrativeVersion', r.narrative_version,
    'templateId', r.template_id, 'templateVersion', r.template_version,
    'startedAtUtc', private.utc_instant_text(r.started_at), 'returnsAtUtc', private.utc_instant_text(r.returns_at),
    'localDate', to_char(r.local_date, 'YYYY-MM-DD'), 'startSessionId', r.start_session_id,
    'claimedAtUtc', private.utc_instant_text(r.claimed_at), 'claimSessionId', r.claim_session_id,
    'choiceId', r.choice_id, 'rewardItemId', r.reward_item_id, 'milestone', r.milestone);
$$;

-- ── settle_adventure_step ────────────────────────────────
-- Same entry, validation, lock and idempotency as the other settlements (015); then the
-- flight contract's start (§5.3) or claim (§5.4). No XP ever; never a streak day.
create function private.settle_adventure_core(request jsonb)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  session_id uuid;
  run_id uuid;
  body_hash text;
  existing public.activity_settlements%rowtype;
  stored_tz text;
  stored_tz_since timestamptz;
  device_tz text := request ->> 'deviceTimeZone';
  tz text;
  server_now timestamptz := private.server_now();
  sent_at timestamptz;
  completed timestamptz;
  skew interval;
  tolerance interval := make_interval(secs => (private.config('clock_skew_tolerance_seconds'))::integer);
  today date;
  step text := request ->> 'step';
  kind text := request ->> 'adventureKind';
  requested_region text;
  choice_id text;
  bal public.user_balances%rowtype;
  run public.adventure_runs%rowtype;
  tpl public.story_templates%rowtype;
  decision jsonb;
  cost integer;
  minutes integer;
  choice jsonb;
  milestone_rule public.story_milestone_rules%rowtype;
  story_milestones jsonb := '[]'::jsonb;
  unlocked jsonb := '[]'::jsonb;
  award jsonb := '[]'::jsonb;
  milestones jsonb := '[]'::jsonb;
  streak jsonb;
  record_response jsonb;
begin
  -- 1. Who, and is the body well formed?
  if uid is null then
    perform private.reject('not_authenticated');
  end if;
  if jsonb_typeof(request) <> 'object' then
    perform private.reject('invalid_request');
  end if;
  if coalesce(split_part(request ->> 'schemaVersion', '.', 1), '') <> '1' then
    perform private.reject('schema_unsupported');
  end if;
  if not private.is_uuid(request ->> 'activitySessionId', true) or not private.is_uuid(request ->> 'installationId')
     or not private.is_uuid(request ->> 'adventureRunId') then
    perform private.reject('invalid_id');
  end if;
  session_id := (request ->> 'activitySessionId')::uuid;
  run_id := (request ->> 'adventureRunId')::uuid;
  sent_at := private.try_instant(request ->> 'clientSentAtUtc');
  completed := private.try_instant(request ->> 'completedAtUtc');
  if request ->> 'activityType' is distinct from 'adventure_step'
     or sent_at is null or completed is null
     or private.try_instant(request ->> 'startedAtUtc') is null
     or private.try_instant(request ->> 'clientCreatedAtUtc') is null
     or jsonb_typeof(request -> 'deviceTimeZone') is distinct from 'string'
     or jsonb_typeof(request -> 'appVersion') is distinct from 'string'
     or coalesce(step, '') not in ('start', 'claim')
     or coalesce(kind, '') not in ('intro', 'standard')
     or coalesce(jsonb_typeof(request -> 'regionKey'), 'null') not in ('string', 'null')
     or coalesce(jsonb_typeof(request -> 'choiceId'), 'null') not in ('string', 'null') then
    perform private.reject('invalid_request');
  end if;
  requested_region := request ->> 'regionKey';
  choice_id := request ->> 'choiceId';

  -- 2. One writer per user.
  insert into public.users (id) values (uid) on conflict (id) do nothing;
  insert into public.user_balances (user_id) values (uid) on conflict (user_id) do nothing;
  select * into bal from public.user_balances where user_id = uid for update;
  select u.time_zone, u.time_zone_since into stored_tz, stored_tz_since from public.users u where u.id = uid;

  -- 3. Idempotency.
  body_hash := encode(sha256(convert_to((request - 'clientSentAtUtc')::text, 'UTF8')), 'hex');
  select * into existing from public.activity_settlements where activity_session_id = session_id;
  if found then
    if existing.user_id <> uid or existing.body_sha256 <> body_hash then
      perform private.reject('session_conflict');
    end if;
    select * into run from public.adventure_runs where adventure_run_id = run_id;
    streak := private.current_streak(uid);
    return existing.response || jsonb_build_object(
      'replayed', true,
      'milestones', '[]'::jsonb,
      'balances', private.balances_json(uid),
      'streak', streak,
      'companion', jsonb_build_object(
        'activeDaysTotal', (streak ->> 'activeDaysTotal')::integer,
        'growthStage', private.growth_stage_for((streak ->> 'activeDaysTotal')::integer)),
      'adventure', jsonb_build_object('run', private.run_json(run), 'storyMilestones', '[]'::jsonb,
        'unlockedRegions', '[]'::jsonb));
  end if;

  -- 4. Clock skew; flights run on the server clock, so the local date is today's.
  skew := server_now - sent_at;
  if abs(extract(epoch from skew)) <= extract(epoch from tolerance) then
    skew := interval '0';
  end if;
  completed := completed + skew;
  if completed > server_now + tolerance then
    perform private.reject('future_timestamp');
  end if;
  tz := case
    when private.is_valid_time_zone(device_tz) then device_tz
    when stored_tz is not null then stored_tz
    else 'UTC' end;
  today := private.local_date_of(server_now, tz);

  -- 5. Decide (before any write, so a refusal leaves nothing behind).
  select * into run from public.adventure_runs where adventure_run_id = run_id for update;
  if step = 'start' then
    if found then
      perform private.reject(case when run.user_id = uid then 'not_eligible' else 'session_conflict' end,
                             case when run.user_id = uid then 'active_flight' end);
    end if;
    decision := private.decide_start(uid, kind, requested_region, today, bal.energy);
    if not (decision ->> 'ok')::boolean then
      perform private.reject('not_eligible', decision ->> 'reason');
    end if;
    select * into tpl from public.story_templates
      where template_id = decision ->> 'templateId' and version = (decision ->> 'templateVersion')::integer;
    cost := (decision ->> 'energyCost')::integer;
    minutes := (select f.default_minutes from public.flight_rules f where f.flight_class = decision ->> 'flightClass');
  else
    if not found or run.user_id <> uid then
      perform private.reject('not_eligible', 'unknown_run');
    end if;
    if run.claimed_at is not null then
      perform private.reject('not_eligible', 'already_claimed');
    end if;
    if server_now < run.returns_at then
      perform private.reject('not_eligible', 'not_returned_yet');
    end if;
    select * into tpl from public.story_templates
      where template_id = run.template_id and version = run.template_version;
    if choice_id is not null then
      select c into choice from jsonb_array_elements(tpl.body -> 'choices') as c where c ->> 'choiceId' = choice_id;
      if choice is null then
        perform private.reject('not_eligible', 'invalid_choice');
      end if;
    end if;
  end if;

  -- The stored zone follows the device, by completion time.
  if tz = device_tz and (stored_tz_since is null or completed >= stored_tz_since) then
    update public.users set time_zone = tz, time_zone_since = completed where id = uid;
  end if;

  -- 6. Record and apply.
  insert into public.activity_settlements (activity_session_id, user_id, activity_type, installation_id, body_sha256,
    request, local_date, time_zone, completed_at, rewarded, not_rewarded_reason)
  values (session_id, uid, 'adventure_step', (request ->> 'installationId')::uuid, body_hash,
    request, today, tz, completed, false, null)
  on conflict (activity_session_id) do nothing;
  if not found then
    perform private.reject('session_conflict');
  end if;

  if step = 'start' then
    if cost > 0 then
      insert into public.reward_events (user_id, activity_session_id, source, xp, energy, local_date)
      values (uid, session_id, 'adventure_step', 0, -cost, today);
      update public.user_balances set energy = energy - cost, updated_at = now() where user_id = uid;
    end if;
    award := jsonb_build_array(jsonb_build_object('source', 'adventure_step', 'xp', 0, 'energy', -cost));
    insert into public.adventure_runs (adventure_run_id, user_id, kind, flight_class, region_key, narrative_version,
      template_id, template_version, started_at, returns_at, local_date, start_session_id, milestone)
    values (run_id, uid, kind, decision ->> 'flightClass', decision ->> 'regionKey',
      (select r.narrative_version from public.story_regions r where r.region_key = decision ->> 'regionKey'),
      tpl.template_id, tpl.version, server_now, server_now + make_interval(mins => minutes), today, session_id, tpl.milestone)
    returning * into run;
  else
    update public.adventure_runs set
      claimed_at = server_now,
      claim_session_id = session_id,
      choice_id = choice ->> 'choiceId',
      reward_item_id = coalesce(choice ->> 'rewardItemId', tpl.reward_item_id)
    where adventure_run_id = run_id
    returning * into run;
    if run.milestone is not null then
      insert into public.story_milestones (user_id, milestone, adventure_run_id, claim_session_id, narrative_version, claimed_at)
      values (uid, run.milestone, run_id, session_id, run.narrative_version, server_now)
      on conflict (user_id, milestone) do nothing;
      if found then
        select * into milestone_rule from public.story_milestone_rules where milestone = run.milestone;
        story_milestones := jsonb_build_array(run.milestone);
        milestones := jsonb_build_array(jsonb_build_object('kind', 'story_milestone', 'value', run.milestone));
        if milestone_rule.unlocks_region is not null then
          unlocked := jsonb_build_array(milestone_rule.unlocks_region);
        end if;
      end if;
    end if;
  end if;

  -- 7. Response. Flights never change the streak, but the response carries it as always.
  streak := private.current_streak(uid);
  record_response := jsonb_build_object(
    'status', 'settled',
    'activitySessionId', session_id,
    'replayed', false,
    'localDate', to_char(today, 'YYYY-MM-DD'),
    'timeZone', tz,
    'rewarded', false,
    'notRewardedReason', null,
    'award', award,
    'milestones', milestones,
    'settledAtUtc', private.utc_instant_text(server_now));
  update public.activity_settlements set response = record_response where activity_session_id = session_id;

  return record_response || jsonb_build_object(
    'balances', private.balances_json(uid),
    'streak', streak,
    'companion', jsonb_build_object(
      'activeDaysTotal', (streak ->> 'activeDaysTotal')::integer,
      'growthStage', private.growth_stage_for((streak ->> 'activeDaysTotal')::integer)),
    'adventure', jsonb_build_object('run', private.run_json(run), 'storyMilestones', story_milestones,
      'unlockedRegions', unlocked));
end;
$$;

-- The settlement entry point (015) now routes flights to their own body.
create or replace function private.settle(activity_type text, request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  code text;
  detail text;
  response jsonb;
begin
  if activity_type = 'adventure_step' then
    return private.settle_adventure_core(request);
  end if;
  return private.settle_core(activity_type, request);
exception when others then
  if sqlerrm like 'settle:%' then
    code := split_part(sqlerrm, ':', 2);
    detail := nullif(split_part(sqlerrm, ':', 3), '');
  else
    raise warning 'settle_% failed: % (%)', activity_type, sqlstate, sqlerrm;
    code := 'server_error';
  end if;
  response := jsonb_build_object(
    'status', 'rejected',
    'activitySessionId', case when jsonb_typeof(request) = 'object' then request ->> 'activitySessionId' end,
    'error', code,
    'retryable', code in ('not_authenticated', 'server_error'));
  if detail is not null then
    response := response || jsonb_build_object('notEligibleReason', detail);
  end if;
  return response;
end;
$$;

-- ── Public wrappers ──────────────────────────────────────
create function public.settle_adventure_step(request jsonb) returns jsonb
  language sql security invoker set search_path = '' as $$ select private.settle('adventure_step', request) $$;
create function public.set_companion_name(request jsonb) returns jsonb
  language sql security invoker set search_path = '' as $$ select private.set_companion_name(request) $$;
create function public.get_companion() returns jsonb
  language sql stable security invoker set search_path = '' as $$ select private.get_companion() $$;

-- ── Execute grants ───────────────────────────────────────
revoke all on function private.companion_name_check(text) from public, anon, authenticated;
revoke all on function private.story_templates_guard() from public, anon, authenticated;
revoke all on function private.story_releases() from public, anon, authenticated;
revoke all on function private.template_status_ok(text) from public, anon, authenticated;
revoke all on function private.story_progress(uuid) from public, anon, authenticated;
revoke all on function private.prerequisites_met(public.story_milestone_rules, jsonb) from public, anon, authenticated;
revoke all on function private.milestone_due(jsonb, text[]) from public, anon, authenticated;
revoke all on function private.latest_template(text) from public, anon, authenticated;
revoke all on function private.select_repeatable(uuid, text, jsonb, text[]) from public, anon, authenticated;
revoke all on function private.decide_start(uuid, text, text, date, integer) from public, anon, authenticated;
revoke all on function private.run_json(public.adventure_runs) from public, anon, authenticated;
revoke all on function private.settle_adventure_core(jsonb) from public, anon, authenticated;
revoke all on function private.store_streak(uuid, jsonb) from public, anon, authenticated;

revoke all on function private.companion_json(public.companions) from public, anon, authenticated;
revoke all on function private.get_companion() from public, anon;
grant execute on function private.get_companion() to authenticated;

revoke all on function private.set_companion_name(jsonb) from public, anon;
grant execute on function private.set_companion_name(jsonb) to authenticated;
revoke all on function private.settle(text, jsonb) from public, anon;
grant execute on function private.settle(text, jsonb) to authenticated;

revoke all on function public.settle_adventure_step(jsonb) from public, anon;
revoke all on function public.set_companion_name(jsonb) from public, anon;
revoke all on function public.get_companion() from public, anon;
grant execute on function public.settle_adventure_step(jsonb) to authenticated;
grant execute on function public.set_companion_name(jsonb) to authenticated;
grant execute on function public.get_companion() to authenticated;
