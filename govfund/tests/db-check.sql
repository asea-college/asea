-- Run after loading schema inside an outer BEGIN, then ROLLBACK.
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002'),('10000000-0000-4000-8000-000000000003'),('10000000-0000-4000-8000-000000000004');
insert into public.gf_users(id,role) values ('10000000-0000-4000-8000-000000000001','admin'),('10000000-0000-4000-8000-000000000002','reviewer'),('10000000-0000-4000-8000-000000000003','reader');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
do $$ begin if exists(select 1 from public.gf_organization_profiles) then raise exception 'Unprovisioned user can read'; end if; end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$ begin
 if not exists(select 1 from public.gf_organization_profiles) then raise exception 'Reader cannot read'; end if;
 if has_table_privilege(current_user,'public.gf_daily_reports','UPDATE') then raise exception 'Report can be overwritten'; end if;
 begin insert into public.gf_qualifications(data) values('{"name":"forged"}'); raise exception 'Reader write allowed'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
insert into public.gf_qualifications(id,data) values('20000000-0000-4000-8000-000000000001','{"name":"self reported","verification":"자기기재/확인 필요"}');
update public.gf_organization_profiles set data=data||'{"test":"before report"}';
reset role;
insert into public.gf_daily_runs(id,run_key,report_date) values('30000000-0000-4000-8000-000000000001','daily:test','2026-12-21');
set local role service_role;
select public.gf_commit_run('30000000-0000-4000-8000-000000000001',(select data from public.gf_organization_profiles),
 '[{"identity_key":"test-notice","data":{"title":"Test","url":"https://www.mss.go.kr/test"},"observations":[{"source_url_id":null,"collected_at":"2026-12-21T00:00:00Z","data":{"title":"Test"}}],"review":{"decision":"자격 확인 필요"}}]',
 '[{"status":"success","source_url_id":null,"count":1}]','{"message":"snapshot original","counts":{"신규":1}}');
-- Same run must not create a second report or extra versions.
select public.gf_commit_run('30000000-0000-4000-8000-000000000001','{}','[]','[]','{}');
do $$ begin
 if (select count(*) from public.gf_daily_reports)<>1 then raise exception 'Duplicate report'; end if;
 if (select count(*) from public.gf_notice_versions)<>1 then raise exception 'Duplicate version'; end if;
 if (select count(*) from public.gf_report_items)<>1 then raise exception 'Missing snapshot item'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
update public.gf_notices set preparation='준비중',note='reviewer note';
insert into public.gf_eligibility_reviews(notice_id,data) select id,'{"manual":true,"decision":"조건부 가능","reason":"consortium evidence needs review"}'::jsonb from public.gf_notices;
do $$ begin
 if not exists(select 1 from public.gf_action_history where table_name='gf_notices' and after_data->>'note'='reviewer note') then raise exception 'Audit missing'; end if;
 begin update public.gf_notices set identity_key='forged'; raise exception 'Identity write allowed'; exception when insufficient_privilege then null; end;
 begin update public.gf_daily_reports set data='{}'; raise exception 'Report write allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.gf_organization_profiles set data='{"test":"changed after snapshot"}';
do $$ begin
 if (select data->>'message' from public.gf_daily_reports)<>'snapshot original' then raise exception 'Snapshot changed'; end if;
 if has_table_privilege('anon','public.gf_notices','SELECT') then raise exception 'Anonymous access'; end if;
 if has_function_privilege('authenticated','public.gf_commit_run(uuid,jsonb,jsonb,jsonb,jsonb)','EXECUTE') then raise exception 'Browser can commit runs'; end if;
end $$;
