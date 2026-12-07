-- Run after the district AI controls migration on a clean staging database.
do $$
declare
  v_is_enabled_default text;
  v_data_approval_default text;
  v_settings_rls boolean;
  v_usage_rls boolean;
begin
  select column_default into v_is_enabled_default
  from information_schema.columns
  where table_schema='public' and table_name='district_ai_assistant_settings' and column_name='is_enabled';
  select column_default into v_data_approval_default
  from information_schema.columns
  where table_schema='public' and table_name='district_ai_assistant_settings' and column_name='data_use_approved';

  if v_is_enabled_default not in ('false','false::boolean') then
    raise exception 'AI assistant enablement must default to false';
  end if;
  if v_data_approval_default not in ('false','false::boolean') then
    raise exception 'AI data-use approval must default to false';
  end if;

  select c.relrowsecurity into v_settings_rls
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='district_ai_assistant_settings';
  select c.relrowsecurity into v_usage_rls
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relname='district_ai_usage';

  if not coalesce(v_settings_rls,false) or not coalesce(v_usage_rls,false) then
    raise exception 'RLS must be enabled on both AI control and usage tables';
  end if;

  if has_table_privilege('anon','public.district_ai_usage','SELECT')
     or has_table_privilege('authenticated','public.district_ai_usage','SELECT')
     or has_table_privilege('authenticated','public.district_ai_usage','INSERT') then
    raise exception 'AI usage table must not be directly accessible to clients';
  end if;

  if has_function_privilege('anon','public.begin_ai_assistant_request(uuid,uuid,text,text,integer,uuid)','EXECUTE')
     or has_function_privilege('anon','public.finish_ai_assistant_request(uuid,text,integer,integer)','EXECUTE') then
    raise exception 'Anonymous users must not execute AI usage RPCs';
  end if;

  if not has_function_privilege('authenticated','public.begin_ai_assistant_request(uuid,uuid,text,text,integer,uuid)','EXECUTE')
     or not has_function_privilege('authenticated','public.finish_ai_assistant_request(uuid,text,integer,integer)','EXECUTE') then
    raise exception 'Authenticated users need access to the guarded AI usage RPCs';
  end if;

  if exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.proname in ('begin_ai_assistant_request','finish_ai_assistant_request')
      and (not p.prosecdef or not coalesce(p.proconfig @> array['search_path=""'],false))
  ) then
    raise exception 'AI usage RPCs must be SECURITY DEFINER with an empty search_path';
  end if;
end;
$$;
