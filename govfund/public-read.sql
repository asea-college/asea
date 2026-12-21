-- Owner explicitly requested that everyone can read all govfund business materials.
-- No anonymous write grants, account table access, or access to other modules.
begin;
do $$ declare t text; begin
 foreach t in array array['organization_profiles','qualifications','evidence_files','source_sites','source_urls','keyword_rules','notices','notice_versions','notice_attachments','eligibility_reviews','daily_runs','source_run_logs','daily_reports','report_items','action_history'] loop
 execute format('grant select on public.gf_%I to anon',t);
 if t='action_history' then
 execute format('create policy gf_everyone_read on public.gf_%I for select to anon,authenticated using (table_name<>''gf_users'')',t);
 else
 execute format('create policy gf_everyone_read on public.gf_%I for select to anon,authenticated using (true)',t);
 end if;
 end loop;
end $$;
create policy gf_evidence_everyone_read on storage.objects for select to anon,authenticated using(bucket_id='govfund-evidence');
-- Remove the earlier narrower projection; the frontend now reads all permitted materials.
drop function if exists public.gf_public_data();
drop function if exists gf_private.public_feed();
drop function if exists gf_private.public_review(jsonb);
drop function if exists gf_private.public_notice(jsonb);
revoke all on public.gf_users from anon;
notify pgrst,'reload schema';
commit;
