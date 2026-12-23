create table public.stamp_settings (id boolean primary key default true check(id), password_hash text not null);
create table public.stamp_sessions (token_hash text primary key, expires_at timestamptz not null default now()+interval '4 hours');
create table public.stamp_limits (key text primary key, window_start timestamptz not null, hits integer not null);
create table public.stamp_records (
 id bigint generated always as identity primary key,
 request_id uuid not null unique,
 created_at timestamptz not null default now(),
 accessed_at timestamptz not null,
 user_name text not null check(length(trim(user_name)) between 1 and 50),
 department text not null check(department in ('기획처','교육처','행정관리처','입학처','항공정비계열','스마트안전진단계열','항공관광계열','항공보안계열','국방경찰계열','군사교육단','기종교육원','무인항공교육원','비행교육원','평생교육원','온라인평생교육원','직업능력개발팀','시설관리부')),
 stamp text not null check(stamp in ('학교 직인','법인 인감')),
 usage text not null check(usage in ('내부','대외')),
 destination text not null check(length(trim(destination)) between 1 and 100),
 document text not null check(length(trim(document)) between 1 and 150),
 purpose text not null check(length(trim(purpose)) between 1 and 500),
 quantity integer not null check(quantity between 1 and 999),
 document_number text not null default '' check(length(document_number)<=100),
 memo text not null default '' check(length(memo)<=500),
 cancelled_at timestamptz,
 cancel_reason text check(length(cancel_reason) between 1 and 300)
);
create index stamp_records_created on public.stamp_records(created_at desc);
create table public.stamp_audit (id bigint generated always as identity primary key, record_id bigint references public.stamp_records(id), created_at timestamptz not null default now(), action text not null, reason text not null);
alter table public.stamp_settings enable row level security;
alter table public.stamp_sessions enable row level security;
alter table public.stamp_limits enable row level security;
alter table public.stamp_records enable row level security;
alter table public.stamp_audit enable row level security;
revoke all on public.stamp_settings,public.stamp_sessions,public.stamp_limits,public.stamp_records,public.stamp_audit from public,anon,authenticated;
grant all on public.stamp_settings,public.stamp_sessions,public.stamp_limits,public.stamp_records,public.stamp_audit to service_role;
grant usage,select on sequence public.stamp_records_id_seq,public.stamp_audit_id_seq to service_role;
create function public.stamp_rate(p_key text,p_limit integer) returns boolean language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 delete from public.stamp_limits where window_start<now()-interval '1 day';
 insert into public.stamp_limits as l(key,window_start,hits) values(p_key,now(),1)
 on conflict(key) do update set hits=case when l.window_start<now()-interval '10 minutes' then 1 else l.hits+1 end,
 window_start=case when l.window_start<now()-interval '10 minutes' then now() else l.window_start end returning hits into n;
 return n<=p_limit;
end $$;
create function public.stamp_password_check(p_password text) returns boolean language sql security invoker set search_path='' as $$
 select coalesce((select password_hash=extensions.crypt(p_password,password_hash) from public.stamp_settings where id),false);
$$;
create function public.stamp_cancel(p_id bigint,p_reason text) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if length(trim(p_reason)) not between 1 and 300 then raise exception '취소 사유를 입력해 주세요.'; end if;
 update public.stamp_records set cancelled_at=now(),cancel_reason=trim(p_reason) where id=p_id and cancelled_at is null;
 if not found then return false; end if;
 insert into public.stamp_audit(record_id,action,reason) values(p_id,'cancel',trim(p_reason));
 return true;
end $$;
revoke all on function public.stamp_rate(text,integer),public.stamp_password_check(text),public.stamp_cancel(bigint,text) from public,anon,authenticated;
grant execute on function public.stamp_rate(text,integer),public.stamp_password_check(text),public.stamp_cancel(bigint,text) to service_role;
