-- Error reports: count the demo's entry route (/demo, docs/DEMO.md) as its
-- own route instead of "other". Same function as migration 121 with '/demo'
-- added to the route list; nothing else changes.

create or replace function public.report_client_error(
  p_kind        text,
  p_message     text,
  p_stack       text default null,
  p_route       text default null,
  p_app_version text default null,
  p_browser     text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day         date := (now() at time zone 'utc')::date;
  v_ip          text;
  v_message     text;
  v_stack       text;
  v_where       text;
  v_fingerprint text;
begin
  if p_kind is null or p_kind not in ('error', 'rejection', 'render')
     or nullif(btrim(coalesce(p_message, '')), '') is null then
    return;
  end if;

  begin
    v_ip := public.pre_auth_client_ip(coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb));
    if not public.check_pre_auth_rate_limit('client_error', v_ip)
       or not public.check_pre_auth_rate_limit('client_error_day', v_ip) then
      return;
    end if;
  exception when others then
    raise warning 'report_client_error rate limit failed: %', sqlerrm;
    return;
  end;

  -- Cut every input first, so an oversized request costs no regex work.
  v_message := left(public._scrub_client_error_text(btrim(left(p_message, 1000)), 'text'), 300);
  v_stack := left(public._scrub_client_error_stack(left(p_stack, 8000), left(p_message, 1000)), 4000);

  -- Same error, same place: the message plus the code chunk of the first frame
  -- (its base name: no build hash, function name or line:col, which change
  -- every deploy), else the first frame without its line:col.
  v_where := substring(v_stack from '/([A-Za-z0-9_]+)-[A-Za-z0-9_-]{8}\.m?js');
  if v_where is null then
    v_where := regexp_replace(coalesce(substring(v_stack from '[^\n]*:[0-9]+:[0-9]+[^\n]*'), ''), ':[0-9]+:[0-9]+', '', 'g');
  end if;
  v_fingerprint := md5(p_kind || '|' || v_message || '|' || btrim(v_where));

  update public.client_errors
     set count = least(count + 1, 1000000)
   where day = v_day and fingerprint = v_fingerprint;
  if found then
    return;
  end if;

  if (select count(*) from public.client_errors where day = v_day) >= 200 then
    return;
  end if;

  insert into public.client_errors (day, fingerprint, kind, message, route, app_version, browser, stack)
  values (
    v_day, v_fingerprint, p_kind, v_message,
    -- The app's own routes only (none holds an id or code); anything else is "other".
    case when p_route in ('/', '/login', '/login/family', '/login/forgot', '/login/reset', '/join',
                          '/kids', '/give', '/history', '/settings', '/admin', '/demo')
         then p_route else 'other' end,
    case when p_app_version ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$' then p_app_version end,
    left(public._scrub_client_error_text(left(p_browser, 200), 'label'), 60),
    v_stack
  )
  on conflict (day, fingerprint) do update
    set count = least(public.client_errors.count + 1, 1000000);
end;
$$;
