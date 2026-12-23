-- One condition (or a group of them) of a read, as safe SQL: names and values are always quoted.
create or replace function public.app_read_where(c jsonb) returns text language plpgsql immutable set search_path to 'public' as $$
declare parts text[]; op text; col text; s text;
begin
  if jsonb_typeof(c) = 'object' then
    if c ? 'any' then select array_agg(app_read_where(x)) into parts from jsonb_array_elements(c->'any') x; return '(' || array_to_string(parts, ' or ') || ')'; end if;
    select array_agg(app_read_where(x)) into parts from jsonb_array_elements(c->'all') x; return '(' || array_to_string(parts, ' and ') || ')';
  end if;
  col := format('%I', c->>0); op := c->>2;
  if op = 'in' then
    if jsonb_array_length(c->3) = 0 then s := 'false';
    else select col || ' in (' || string_agg(quote_literal(x), ',') || ')' into s from jsonb_array_elements_text(c->3) x; end if;
  elsif op = 'is' then s := col || ' is ' || case c->>3 when 'null' then 'null' when 'true' then 'true' when 'false' then 'false' end;
  else s := col || ' ' || case op when 'eq' then '=' when 'neq' then '<>' when 'gt' then '>' when 'gte' then '>=' when 'lt' then '<' when 'lte' then '<=' when 'cs' then '@>' when 'ov' then '&&' when 'like' then 'like' when 'ilike' then 'ilike' end || ' ' || quote_literal(c->>3);
  end if;
  if s is null then raise exception 'unknown condition'; end if;
  return case when (c->>1)::boolean then 'not (' || s || ')' else s end;
end $$;
-- Many small reads in one call: [{t, c:[columns], w:[conditions], o:[[column, desc, nulls first]], l, s}] gives their rows in order (null for one that failed).
create or replace function public.app_reads(p jsonb) returns json language plpgsql stable set search_path to 'public' as $$
declare r jsonb; q text; one json; out json[] := '{}'; cols text; wh text; ord text;
begin
  for r in select * from jsonb_array_elements(p) loop
    begin
      select string_agg(format('%I', x), ',') into cols from jsonb_array_elements_text(r->'c') x;
      select string_agg(app_read_where(x), ' and ') into wh from jsonb_array_elements(r->'w') x;
      select string_agg(format('%I', x->>0) || case when (x->>1)::boolean then ' desc' else ' asc' end || case when (x->>2)::boolean then ' nulls first' else ' nulls last' end, ',') into ord from jsonb_array_elements(r->'o') x;
      q := 'select coalesce(json_agg(r), ''[]''::json) from (select ' || coalesce(cols, '*') || ' from public.' || format('%I', r->>'t') || coalesce(' where ' || wh, '') || coalesce(' order by ' || ord, '')
        || ' limit ' || least(1000, (r->>'l')::int) || ' offset ' || (r->>'s')::int || ') r';
      execute q into one;
      out := out || one;
    exception when others then out := out || null::json; end;
  end loop;
  return array_to_json(out);
end $$;
create or replace function public.app_metrics_add(p jsonb) returns void language sql set search_path to 'public' as $$
  insert into app_metrics (day, kind, name, version, count, total_ms, slow, errors)
  select current_date, left(x->>'kind', 20), left(x->>'name', 120), left(coalesce(x->>'version', ''), 40), sum(greatest((x->>'count')::bigint, 0)), sum(greatest((x->>'total')::bigint, 0)), sum(greatest((x->>'slow')::bigint, 0)), sum(greatest((x->>'errors')::bigint, 0))
  from jsonb_array_elements(p) x group by 2, 3, 4 order by 2, 3, 4
  on conflict (day, kind, name, version) do update set count = app_metrics.count + excluded.count, total_ms = app_metrics.total_ms + excluded.total_ms,
    slow = app_metrics.slow + excluded.slow, errors = app_metrics.errors + excluded.errors;
$$;
revoke all on function public.app_read_where(jsonb), public.app_reads(jsonb), public.app_metrics_add(jsonb) from public, anon, authenticated;
grant execute on function public.app_read_where(jsonb), public.app_reads(jsonb), public.app_metrics_add(jsonb) to service_role;
