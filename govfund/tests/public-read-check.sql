-- Run with public-read.sql inside BEGIN/ROLLBACK against the initialized schema.
insert into public.gf_notices(id,identity_key,data,note) values ('40000000-0000-4000-8000-000000000001','public-read-test','{"title":"PUBLIC_NOTICE"}','PUBLIC_NOTE');
insert into public.gf_qualifications(id,data) values('40000000-0000-4000-8000-000000000002','{"name":"PUBLIC_QUALIFICATION"}');
insert into public.gf_evidence_files(qualification_id,path,name) values('40000000-0000-4000-8000-000000000002','qualifications/public-test','PUBLIC_EVIDENCE');
insert into public.gf_action_history(table_name,record_id,after_data) values('gf_users','40000000-0000-4000-8000-000000000003','{"role":"admin"}');
set local role anon;
do $$ begin
 if not exists(select 1 from public.gf_notices where data->>'title'='PUBLIC_NOTICE' and note='PUBLIC_NOTE') then raise exception 'Public notice unavailable'; end if;
 if not exists(select 1 from public.gf_qualifications where data->>'name'='PUBLIC_QUALIFICATION') then raise exception 'Public qualification unavailable'; end if;
 if not exists(select 1 from public.gf_evidence_files where name='PUBLIC_EVIDENCE') then raise exception 'Public evidence unavailable'; end if;
 if not exists(select 1 from public.gf_organization_profiles) then raise exception 'Public profile unavailable'; end if;
 if exists(select 1 from public.gf_action_history where table_name='gf_users') then raise exception 'Account audit exposed'; end if;
 if has_table_privilege('anon','public.gf_users','SELECT') then raise exception 'Account table exposed'; end if;
 begin update public.gf_notices set note='forged'; raise exception 'Anonymous mutation allowed'; exception when insufficient_privilege then null; end;
 begin insert into public.gf_qualifications(data) values('{}'); raise exception 'Anonymous insert allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
