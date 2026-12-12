begin;

create table if not exists public.sensor_raw (
    sample_id text primary key check (sample_id ~ '^[a-f0-9]{64}$'),
    received_at timestamptz not null,
    device_id text,
    session_id text,
    timestamp double precision,
    session_state text,
    gas_current double precision,
    gas_baseline double precision,
    gas_delta double precision,
    temp_food double precision,
    temp_air double precision,
    humidity double precision,
    food_type text,
    minutes_since_cooked double precision,
    simulated boolean not null default false,
    processing_state text not null check (processing_state in ('ready', 'waiting_metadata', 'rejected', 'inference_error', 'duplicate')),
    processing_error text,
    topic text not null default 'mbg/sensor',
    raw_json text not null,
    synced_at timestamptz not null default now()
);

create table if not exists public.ml_results (
    sample_id text primary key references public.sensor_raw(sample_id),
    received_at timestamptz not null,
    timestamp timestamptz not null,
    device_id text not null,
    session_id text not null,
    session_state text not null,
    status text check (status in ('AMAN', 'WASPADA', 'BASI')),
    inference_state text not null check (inference_state in ('ready', 'waiting_metadata')),
    probabilities jsonb,
    model_version text not null,
    source text not null,
    simulated boolean not null default false,
    warming_up boolean,
    danger_minutes double precision,
    food_type text,
    minutes_since_cooked double precision,
    synced_at timestamptz not null default now()
);

create index if not exists sensor_raw_device_received_idx on public.sensor_raw(device_id, received_at desc);
create index if not exists ml_results_device_received_idx on public.ml_results(device_id, received_at desc);

alter table public.sensor_raw enable row level security;
alter table public.ml_results enable row level security;
revoke all on public.sensor_raw, public.ml_results from public, anon, authenticated;
revoke all on public.sensor_raw, public.ml_results from service_role;
grant select, insert on public.sensor_raw, public.ml_results to service_role;

create or replace function public.archive_sample(p_sensor jsonb, p_result jsonb default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
    if jsonb_typeof(p_sensor) is distinct from 'object'
       or (p_result is not null and jsonb_typeof(p_result) is distinct from 'object') then
        raise exception 'Archive payload must be an object';
    end if;
    if p_result is not null and (p_result->>'sample_id') is distinct from (p_sensor->>'sample_id') then
        raise exception 'Raw/result sample_id mismatch';
    end if;
    insert into public.sensor_raw
        select * from jsonb_populate_record(null::public.sensor_raw,
            jsonb_build_object('simulated', false, 'topic', 'mbg/sensor') || p_sensor || jsonb_build_object('synced_at', now()))
        on conflict (sample_id) do nothing;
    if p_result is not null then
        insert into public.ml_results
            select * from jsonb_populate_record(null::public.ml_results,
                jsonb_build_object('simulated', false) || p_result || jsonb_build_object('synced_at', now()))
            on conflict (sample_id) do nothing;
    end if;
end;
$$;

revoke all on function public.archive_sample(jsonb, jsonb) from public, anon, authenticated;
grant usage on schema public to service_role;
grant execute on function public.archive_sample(jsonb, jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
