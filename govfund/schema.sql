-- Isolated govfund module. Apply once after reviewing deployment instructions.
begin;
create schema if not exists gf_private;
revoke all on schema gf_private from public, anon;
grant usage on schema gf_private to authenticated, service_role;
create table public.gf_users (
 id uuid primary key references auth.users(id), role text not null check(role in ('admin','reviewer','reader')),
 active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create function gf_private.role() returns text language sql stable security definer set search_path='' as $$
 select role from public.gf_users where id=(select auth.uid()) and active
$$;
revoke all on function gf_private.role() from public, anon;
grant execute on function gf_private.role() to authenticated, service_role;
create table public.gf_organization_profiles(id uuid primary key default gen_random_uuid(), data jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create unique index gf_one_profile on public.gf_organization_profiles ((true));
create table public.gf_qualifications(id uuid primary key default gen_random_uuid(), data jsonb not null default '{}', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_evidence_files(id uuid primary key default gen_random_uuid(), qualification_id uuid not null references public.gf_qualifications(id), path text not null unique, name text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_source_sites(id uuid primary key default gen_random_uuid(), data jsonb not null, active boolean not null default false, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_source_urls(id uuid primary key default gen_random_uuid(), source_id uuid not null references public.gf_source_sites(id), url text not null unique check(url ~ '^https://' and url !~* '[?&](servicekey|crtfckey|api[_-]?key|token|authorization|access_token)='), kind text not null check(kind in ('RSS','API','HTML','수동')), active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_keyword_rules(id uuid primary key default gen_random_uuid(), source_id uuid not null references public.gf_source_sites(id), data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_notices(id uuid primary key default gen_random_uuid(), identity_key text not null unique, data jsonb not null, preparation text not null default '관심' check(preparation in ('관심','검토중','준비중','제출','선정','미선정','보류')), assignee text not null default '', note text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_notice_versions(id uuid primary key default gen_random_uuid(), notice_id uuid not null references public.gf_notices(id), source_url_id uuid references public.gf_source_urls(id), data jsonb not null, collected_at timestamptz not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_notice_attachments(id uuid primary key default gen_random_uuid(), notice_id uuid not null references public.gf_notices(id), url text not null check(url ~ '^https?://'), name text not null default '', link_status text not null default '미확인', checked_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(notice_id,url));
create table public.gf_eligibility_reviews(id uuid primary key default gen_random_uuid(), notice_id uuid not null references public.gf_notices(id), data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_daily_runs(id uuid primary key default gen_random_uuid(), run_key text not null unique, report_date date not null, status text not null default 'queued' check(status in ('queued','running','complete','partial','failed')), test_source_id uuid references public.gf_source_sites(id), error text, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_source_run_logs(id uuid primary key default gen_random_uuid(), run_id uuid not null references public.gf_daily_runs(id), source_url_id uuid references public.gf_source_urls(id), data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_daily_reports(id uuid primary key default gen_random_uuid(), run_id uuid not null unique references public.gf_daily_runs(id), report_date date not null, data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_report_items(id uuid primary key default gen_random_uuid(), report_id uuid not null references public.gf_daily_reports(id), notice_id uuid not null references public.gf_notices(id), data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table public.gf_action_history(id uuid primary key default gen_random_uuid(), table_name text not null, record_id uuid not null, actor uuid, before_data jsonb, after_data jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index on public.gf_notice_versions(notice_id,created_at desc);
create index on public.gf_eligibility_reviews(notice_id,created_at desc);
create index on public.gf_source_run_logs(run_id);
create index on public.gf_report_items(report_id);
create index on public.gf_daily_reports(report_date desc);
create function gf_private.audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then new.updated_at=now(); end if;
 insert into public.gf_action_history(table_name,record_id,actor,before_data,after_data) values(tg_table_name,new.id,auth.uid(),case when tg_op='UPDATE' then to_jsonb(old) end,to_jsonb(new));
 return new;
end $$;
revoke all on function gf_private.audit() from public,anon,authenticated;
-- All access is denied until an operator inserts a gf_users membership.
do $$ declare t text; begin
 foreach t in array array['users','organization_profiles','qualifications','evidence_files','source_sites','source_urls','keyword_rules','notices','notice_versions','notice_attachments','eligibility_reviews','daily_runs','source_run_logs','daily_reports','report_items','action_history'] loop
 execute format('alter table public.gf_%I enable row level security',t);
 execute format('revoke all on public.gf_%I from public,anon,authenticated',t);
 execute format('grant select on public.gf_%I to authenticated',t);
 execute format('grant all on public.gf_%I to service_role',t);
 execute format('create policy gf_read on public.gf_%I for select to authenticated using ((select gf_private.role()) is not null)',t);
 if t in ('organization_profiles','qualifications','evidence_files','source_sites','source_urls','keyword_rules') then
 execute format('grant insert,update on public.gf_%I to authenticated',t);
 execute format('create policy gf_admin_insert on public.gf_%I for insert to authenticated with check ((select gf_private.role())=''admin'')',t);
 execute format('create policy gf_admin_update on public.gf_%I for update to authenticated using ((select gf_private.role())=''admin'') with check ((select gf_private.role())=''admin'')',t);
 end if;
 if t in ('users','organization_profiles','qualifications','evidence_files','source_sites','source_urls','keyword_rules','notices') then
 execute format('create trigger gf_audit after insert or update on public.gf_%I for each row execute function gf_private.audit()',t);
 end if;
 end loop;
end $$;
-- Timestamp must be set BEFORE update, independently of the immutable audit row.
create function gf_private.touch() returns trigger language plpgsql set search_path='' as $$ begin new.updated_at=now(); return new; end $$;
revoke all on function gf_private.touch() from public,anon,authenticated;
do $$ declare t text; begin foreach t in array array['users','organization_profiles','qualifications','evidence_files','source_sites','source_urls','keyword_rules','notices','daily_runs'] loop
 execute format('create trigger gf_touch before update on public.gf_%I for each row execute function gf_private.touch()',t);
end loop; end $$;
grant update(data,preparation,assignee,note) on public.gf_notices to authenticated;
create policy gf_notice_work on public.gf_notices for update to authenticated using ((select gf_private.role()) in ('admin','reviewer')) with check ((select gf_private.role()) in ('admin','reviewer'));
grant insert on public.gf_eligibility_reviews to authenticated;
create policy gf_review on public.gf_eligibility_reviews for insert to authenticated with check ((select gf_private.role()) in ('admin','reviewer') and data->>'manual'='true' and data->>'decision' in ('신청 가능','조건부 가능','자격 확인 필요','부적합','미검토') and length(data->>'reason')>0);
grant insert on public.gf_notice_attachments to authenticated;
create policy gf_attachment_insert on public.gf_notice_attachments for insert to authenticated with check ((select gf_private.role()) in ('admin','reviewer'));
-- Snapshot persistence is one transaction; reports/history have no browser update grants.
create function public.gf_commit_run(p_run uuid,p_profile jsonb,p_notices jsonb,p_logs jsonb,p_report jsonb) returns uuid
language plpgsql security invoker set search_path='' as $$
declare r public.gf_daily_runs; n jsonb; v_id uuid; report_id uuid; log jsonb; item jsonb; before jsonb;
begin
 perform pg_advisory_xact_lock(20261221,800);
 select * into r from public.gf_daily_runs where id=p_run for update;
 if not found then raise exception 'Unknown run'; end if;
 if exists(select 1 from public.gf_daily_reports where run_id=p_run) then return (select id from public.gf_daily_reports where run_id=p_run); end if;
 if p_profile is distinct from coalesce((select data from public.gf_organization_profiles limit 1),'{}'::jsonb) then raise exception 'Profile changed; retry required'; end if;
 if p_report ? 'qualification_snapshot' and p_report->'qualification_snapshot' is distinct from coalesce((select jsonb_agg(to_jsonb(q) order by q.id) from public.gf_qualifications q),'[]') then raise exception 'Qualifications changed; retry required'; end if;
 if p_report ? 'evidence_snapshot' and p_report->'evidence_snapshot' is distinct from coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from public.gf_evidence_files e),'[]') then raise exception 'Evidence changed; retry required'; end if;
 for n in select value from jsonb_array_elements(p_notices) loop
 select id,data into v_id,before from public.gf_notices where identity_key=n->>'identity_key';
 if v_id is null then insert into public.gf_notices(identity_key,data) values(n->>'identity_key',n->'data') returning id into v_id;
 elsif before is distinct from n->'data' then update public.gf_notices set data=n->'data' where id=v_id; end if;
 for item in select value from jsonb_array_elements(coalesce(n->'observations','[]')) loop
 insert into public.gf_notice_versions(notice_id,source_url_id,data,collected_at) values(v_id,(item->>'source_url_id')::uuid,item->'data',(item->>'collected_at')::timestamptz);
 end loop;
 for item in select value from jsonb_array_elements(coalesce(n->'data'->'attachments','[]')) loop
 insert into public.gf_notice_attachments(notice_id,url,name,link_status,checked_at) values(v_id,item->>'url',coalesce(item->>'name',''),coalesce(item->>'link_status','미확인'),(item->>'checked_at')::timestamptz) on conflict(notice_id,url) do update set link_status=excluded.link_status,checked_at=excluded.checked_at,updated_at=now();
 end loop;
 insert into public.gf_eligibility_reviews(notice_id,data) values(v_id,n->'review');
 end loop;
 for log in select value from jsonb_array_elements(p_logs) loop
 insert into public.gf_source_run_logs(run_id,source_url_id,data) values(p_run,(log->>'source_url_id')::uuid,log);
 end loop;
 insert into public.gf_daily_reports(run_id,report_date,data) values(p_run,r.report_date,p_report) returning id into report_id;
 for n in select value from jsonb_array_elements(p_notices) loop
 insert into public.gf_report_items(report_id,notice_id,data) select report_id,id,n from public.gf_notices where identity_key=n->>'identity_key';
 end loop;
 update public.gf_daily_runs set status=case when exists(select 1 from jsonb_array_elements(p_logs) x where x->>'status'='failed') then 'partial' else 'complete' end,updated_at=now() where id=p_run;
 return report_id;
end $$;
revoke all on function public.gf_commit_run(uuid,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.gf_commit_run(uuid,jsonb,jsonb,jsonb,jsonb) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('govfund-evidence','govfund-evidence',false,10485760,array['application/pdf','image/png','image/jpeg']) on conflict(id) do nothing;
create policy gf_evidence_read on storage.objects for select to authenticated using(bucket_id='govfund-evidence' and (select gf_private.role()) in ('admin','reviewer'));
create policy gf_evidence_insert on storage.objects for insert to authenticated with check(bucket_id='govfund-evidence' and (select gf_private.role())='admin' and (storage.foldername(name))[1]='qualifications');
-- Starter profile contains no assumed legal facts. Sources remain disabled pending policy review.
insert into public.gf_organization_profiles(data) values('{"institution_name":"아세아항공직업전문학교","verification":"자기기재/확인 필요","participation":"단독 및 컨소시엄 검토"}');
insert into public.gf_source_sites(id,data,active) values('00000000-0000-4000-8000-000000000310','{"name":"중소벤처기업부 사업공고","base_url":"https://www.mss.go.kr","region":"전국","priority":100,"interval_hours":24,"policy_confirmed":false}',false);
insert into public.gf_source_urls(source_id,url,kind) values('00000000-0000-4000-8000-000000000310','https://mss.go.kr/rss/smba/board/310.do','RSS');
insert into public.gf_keyword_rules(source_id,data) values('00000000-0000-4000-8000-000000000310','{"include":["민간위탁 운영기관","청년 취업","직업훈련","항공정비","산학협력","KAI","방산"],"exclude":[]}');
commit;
