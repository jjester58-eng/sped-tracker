-- District-scoped AI approvals, request quotas, and metadata-only audit.
-- Disabled by default. Do not apply to production until reviewed and tested on staging.

create table if not exists public.district_ai_assistant_settings (
  id uuid primary key default gen_random_uuid(),
  district_id uuid not null references public.districts(id) on delete cascade,
  assistant_key text not null check (assistant_key in ('schedule','sped_progress','student_course_planning','district_intelligence')),
  is_enabled boolean not null default false,
  data_use_approved boolean not null default false,
  provider_key text not null default 'vercel_ai_gateway' check (provider_key = 'vercel_ai_gateway'),
  model_allowlist text[] not null default '{}'::text[],
  max_requests_per_user_hour integer not null default 10 check (max_requests_per_user_hour between 1 and 500),
  max_requests_per_district_day integer not null default 100 check (max_requests_per_district_day between 1 and 100000),
  max_requests_per_district_month integer not null default 1000 check (max_requests_per_district_month between 1 and 1000000),
  approval_reference text,
  approved_at timestamptz,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint district_ai_assistant_settings_unique unique (district_id, assistant_key),
  constraint district_ai_approval_complete check (
    not data_use_approved or (approved_at is not null and approved_by is not null and nullif(btrim(approval_reference), '') is not null)
  )
);


create or replace function public.stamp_district_ai_assistant_approval()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if new.data_use_approved then
      new.approved_by := auth.uid();
      new.approved_at := now();
    else
      new.approved_by := null;
      new.approved_at := null;
    end if;
  else
    if new.data_use_approved and not old.data_use_approved then
      new.approved_by := auth.uid();
      new.approved_at := now();
    elsif new.data_use_approved then
      new.approved_by := old.approved_by;
      new.approved_at := old.approved_at;
    else
      new.approved_by := null;
      new.approved_at := null;
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

revoke all on function public.stamp_district_ai_assistant_approval() from public, anon;
grant execute on function public.stamp_district_ai_assistant_approval() to authenticated;
drop trigger if exists district_ai_assistant_approval_stamp on public.district_ai_assistant_settings;
create trigger district_ai_assistant_approval_stamp
  before insert or update on public.district_ai_assistant_settings
  for each row execute function public.stamp_district_ai_assistant_approval();

comment on table public.district_ai_assistant_settings is
  'District-specific AI assistant enablement and documented data-use approval. All assistants default off.';
comment on column public.district_ai_assistant_settings.approval_reference is
  'Reference to the district approval record or agreement; do not store sensitive contract text here.';

create table if not exists public.district_ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  district_id uuid not null references public.districts(id) on delete cascade,
  school_id uuid references public.schools(id) on delete set null,
  assistant_key text not null check (assistant_key in ('schedule','sped_progress','student_course_planning','district_intelligence')),
  model text not null,
  input_characters integer not null default 0 check (input_characters between 0 and 18000),
  output_characters integer not null default 0 check (output_characters between 0 and 20000),
  outcome text not null default 'started' check (outcome in ('started','success','error')),
  duration_ms integer check (duration_ms between 0 and 60000),
  created_at timestamptz not null default now()
);

create index if not exists district_ai_usage_user_hour_idx
  on public.district_ai_usage (user_id, assistant_key, created_at desc);
create index if not exists district_ai_usage_district_day_idx
  on public.district_ai_usage (district_id, assistant_key, created_at desc);

alter table public.district_ai_assistant_settings enable row level security;
alter table public.district_ai_usage enable row level security;

drop policy if exists district_ai_settings_read_member on public.district_ai_assistant_settings;
create policy district_ai_settings_read_member
  on public.district_ai_assistant_settings
  for select to authenticated
  using (private.has_district_access(district_id) or private.is_platform_admin());

drop policy if exists district_ai_settings_admin_manage on public.district_ai_assistant_settings;
create policy district_ai_settings_admin_manage
  on public.district_ai_assistant_settings
  for all to authenticated
  using (private.is_platform_admin() or private.is_district_admin(district_id))
  with check (private.is_platform_admin() or private.is_district_admin(district_id));

-- Usage rows are private audit/rate-limit records. Access is only through the
-- SECURITY DEFINER begin/finish RPCs below; no direct table access is granted.
revoke all on table public.district_ai_usage from public, anon, authenticated;
revoke all on table public.district_ai_assistant_settings from public, anon;
grant select, insert, update, delete on table public.district_ai_assistant_settings to authenticated;

create or replace function public.begin_ai_assistant_request(
  p_district_id uuid,
  p_school_id uuid,
  p_assistant_key text,
  p_model text,
  p_input_characters integer,
  p_student_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_settings public.district_ai_assistant_settings%rowtype;
  v_event_id uuid;
  v_user_hour_count integer;
  v_district_day_count integer;
  v_district_month_count integer;
begin
  if v_user_id is null then
    raise exception 'AI authentication required' using errcode = '42501';
  end if;
  if p_district_id is null or p_school_id is null
     or p_assistant_key not in ('schedule','sped_progress')
     or p_model is null or length(p_model) > 160
     or p_input_characters is null or p_input_characters < 1 or p_input_characters > 18000 then
    raise exception 'Invalid AI request scope' using errcode = '22023';
  end if;

  if not (private.is_platform_admin() or private.has_district_access(p_district_id)) then
    raise exception 'AI district access denied' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.schools s
    where s.id = p_school_id and s.district_id = p_district_id and s.is_active = true
  ) then
    raise exception 'AI school scope invalid' using errcode = '42501';
  end if;

  select * into v_settings
  from public.district_ai_assistant_settings s
  where s.district_id = p_district_id and s.assistant_key = p_assistant_key
  for update;

  if not found or not v_settings.is_enabled or not v_settings.data_use_approved
     or v_settings.approved_at is null or v_settings.approved_by is null
     or not (p_model = any(v_settings.model_allowlist)) then
    raise exception 'AI assistant is not approved for this district' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.district_module_entitlements e
    where e.district_id = p_district_id
      and e.module_key = 'ai_assistants'
      and e.is_enabled = true
      and (e.starts_at is null or e.starts_at <= now())
      and (e.ends_at is null or e.ends_at > now())
  ) then
    raise exception 'AI module is not entitled for this district' using errcode = '42501';
  end if;

  if p_assistant_key = 'schedule' then
    if not (
      private.is_platform_admin()
      or private.is_district_admin(p_district_id)
      or private.is_school_admin(p_school_id)
      or private.has_school_access(p_school_id, 'scheduling')
    ) then
      raise exception 'Schedule assistant access denied' using errcode = '42501';
    end if;
  elsif p_assistant_key = 'sped_progress' then
    if p_student_id is null or not exists (
      select 1 from public.students s
      where s.id = p_student_id
        and s.school_id = p_school_id
        and (
          private.is_platform_admin()
          or private.is_district_admin(p_district_id)
          or private.is_school_admin(p_school_id)
          or private.is_student_case_manager(s.id)
        )
    ) then
      raise exception 'SPED assistant student access denied' using errcode = '42501';
    end if;
    if not (
      private.is_platform_admin()
      or private.is_district_admin(p_district_id)
      or private.is_school_admin(p_school_id)
      or private.has_school_access(p_school_id, 'case_management')
    ) then
      raise exception 'SPED assistant module access denied' using errcode = '42501';
    end if;
  end if;

  select count(*) into v_user_hour_count
  from public.district_ai_usage u
  where u.user_id = v_user_id
    and u.district_id = p_district_id
    and u.assistant_key = p_assistant_key
    and u.created_at >= now() - interval '1 hour';

  select count(*) into v_district_day_count
  from public.district_ai_usage u
  where u.district_id = p_district_id
    and u.assistant_key = p_assistant_key
    and u.created_at >= date_trunc('day', now());

  select count(*) into v_district_month_count
  from public.district_ai_usage u
  where u.district_id = p_district_id
    and u.assistant_key = p_assistant_key
    and u.created_at >= date_trunc('month', now());

  if v_user_hour_count >= v_settings.max_requests_per_user_hour
     or v_district_day_count >= v_settings.max_requests_per_district_day
     or v_district_month_count >= v_settings.max_requests_per_district_month then
    raise exception 'AI request quota reached' using errcode = '54000';
  end if;

  insert into public.district_ai_usage (
    user_id, district_id, school_id, assistant_key, model, input_characters, outcome
  ) values (
    v_user_id, p_district_id, p_school_id, p_assistant_key, p_model, p_input_characters, 'started'
  ) returning id into v_event_id;

  return v_event_id;
end;
$function$;

create or replace function public.finish_ai_assistant_request(
  p_event_id uuid,
  p_outcome text,
  p_output_characters integer,
  p_duration_ms integer
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_updated integer;
begin
  if v_user_id is null then
    raise exception 'AI authentication required' using errcode = '42501';
  end if;
  if p_event_id is null
     or p_outcome not in ('success','error')
     or p_output_characters is null or p_output_characters < 0 or p_output_characters > 20000
     or p_duration_ms is null or p_duration_ms < 0 or p_duration_ms > 60000 then
    raise exception 'Invalid AI audit completion' using errcode = '22023';
  end if;

  update public.district_ai_usage
  set outcome = p_outcome,
      output_characters = p_output_characters,
      duration_ms = p_duration_ms
  where id = p_event_id
    and user_id = v_user_id
    and outcome = 'started';

  get diagnostics v_updated = row_count;
  return v_updated = 1;
end;
$function$;

revoke all on function public.begin_ai_assistant_request(uuid,uuid,text,text,integer,uuid) from public, anon;
revoke all on function public.finish_ai_assistant_request(uuid,text,integer,integer) from public, anon;
grant execute on function public.begin_ai_assistant_request(uuid,uuid,text,text,integer,uuid) to authenticated;
grant execute on function public.finish_ai_assistant_request(uuid,text,integer,integer) to authenticated;
