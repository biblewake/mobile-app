-- SQL checks for migrations 012–013 (content schema and seed). Run against the NEW project
-- (Supabase MCP execute_sql, or psql as the postgres role). Each block raises on failure and
-- leaves no changes behind: writes happen inside a block that ends by raising a sentinel.

-- 1. The seed: 8 Unit 1 verses, 6 passages, one draft bundle whose verses equal bible_verses.
do $$
begin
  if (select count(*) from public.bible_verses where edition_id = 'engwebp') < 8 then
    raise exception 'FAIL: Unit 1 verses missing';
  end if;
  if (select count(*) from public.content_passages where pathway_slug = 'rooted-in-the-word' and unit_slug = 'unit-01') <> 6 then
    raise exception 'FAIL: Unit 1 passages';
  end if;
  if not (select private.content_bundle_verses_match(bundle) from public.content_unit_versions
          where pathway_slug = 'rooted-in-the-word' and unit_slug = 'unit-01' and version = 1) then
    raise exception 'FAIL: bundle verses differ from bible_verses';
  end if;
  if (select text from public.bible_verses where edition_id = 'engwebp' and book = 'LAM' and chapter = 3 and verse = 22)
     <> 'It is because of the LORD’s loving kindnesses that we are not consumed, because his mercies don’t fail.' then
    raise exception 'FAIL: LAM 3:22 is not the source text';
  end if;
end $$;

-- 2. Publishing guards: verse copy must be exact, the hash must match, published is immutable.
do $$
declare
  b jsonb := (select bundle from public.content_unit_versions where pathway_slug = 'rooted-in-the-word' and unit_slug = 'unit-01' and version = 1);
  altered jsonb;
begin
  begin
    -- A bundle with one altered verse can't be published.
    altered := jsonb_set(jsonb_set(b, '{unit,contentVersion}', '2'),
                         '{verses,0,text}', to_jsonb('For God so loved the world, that he gave his one and only Son.'::text));
    insert into public.content_unit_versions (pathway_slug, unit_slug, version, review_status, bundle, bundle_sha256, published_at)
    values ('rooted-in-the-word', 'unit-01', 2, 'published', altered,
            encode(sha256(convert_to(altered::text, 'UTF8')), 'hex'), now());
    raise exception 'FAIL: altered verse text was published';
  exception when raise_exception then
    if sqlerrm not like 'bundle verse text differs%' then raise; end if;
  end;

  begin
    -- A wrong hash is refused.
    update public.content_unit_versions set bundle_sha256 = repeat('0', 64)
    where pathway_slug = 'rooted-in-the-word' and unit_slug = 'unit-01' and version = 1;
    raise exception 'FAIL: wrong bundle hash accepted';
  exception when raise_exception then
    if sqlerrm not like 'bundle_sha256 does not match%' then raise; end if;
  end;

  begin
    -- Publishing the exact copy works; afterwards the row is immutable and can't be deleted.
    update public.content_unit_versions set review_status = 'published', published_at = now()
    where pathway_slug = 'rooted-in-the-word' and unit_slug = 'unit-01' and version = 1;
    begin
      update public.content_unit_versions set reviewed_at = now() where pathway_slug = 'rooted-in-the-word' and unit_slug = 'unit-01' and version = 1;
      raise exception 'FAIL: published version was updated';
    exception when raise_exception then
      if sqlerrm not like 'published content versions are immutable%' then raise; end if;
    end;
    begin
      delete from public.content_unit_versions where pathway_slug = 'rooted-in-the-word' and unit_slug = 'unit-01' and version = 1;
      raise exception 'FAIL: published version was deleted';
    exception when raise_exception then
      if sqlerrm not like 'published content versions are immutable%' then raise; end if;
    end;
    raise exception 'ROLLBACK_SENTINEL';
  exception when raise_exception then
    if sqlerrm <> 'ROLLBACK_SENTINEL' then raise; end if;
  end;

  if (select review_status from public.content_unit_versions where pathway_slug = 'rooted-in-the-word' and unit_slug = 'unit-01' and version = 1) <> 'draft' then
    raise exception 'FAIL: test left the version published';
  end if;
end $$;

-- 2b. Every seeded unit could be published as it is: its verses equal bible_verses and its hash matches.
do $$
begin
  update public.content_unit_versions set review_status = 'published', published_at = now();
  raise exception 'ROLLBACK_SENTINEL';
exception when raise_exception then
  if sqlerrm <> 'ROLLBACK_SENTINEL' then raise; end if;
end $$;

-- 3. RLS and grants: clients read, never write.
do $$
declare
  t text;
begin
  foreach t in array array['bible_editions', 'bible_verses', 'content_pathways', 'content_units',
                           'content_passages', 'content_unit_versions'] loop
    if not has_table_privilege('anon', 'public.' || t, 'select')
       or not has_table_privilege('authenticated', 'public.' || t, 'select') then
      raise exception 'FAIL: % not readable', t;
    end if;
    if has_table_privilege('anon', 'public.' || t, 'insert,update,delete')
       or has_table_privilege('authenticated', 'public.' || t, 'insert,update,delete') then
      raise exception 'FAIL: clients can write %', t;
    end if;
  end loop;
end $$;

-- 4. As anon: verses and (with content_preview on) the draft bundle are visible; with the flag
--    off, no draft bundle is. Expected: every seeded verse and unit, then 0 units.
begin;
set local role anon;
create temp table _r1 on commit drop as select
  (select count(*) from public.bible_verses) as anon_verses,
  (select count(*) from public.content_unit_versions) as anon_bundles_with_preview;
reset role;
update public.feature_flags set value = false where key = 'content_preview';
set local role anon;
select r.*, (select count(*) from public.content_unit_versions) as anon_bundles_without_preview from _r1 r;
rollback;
