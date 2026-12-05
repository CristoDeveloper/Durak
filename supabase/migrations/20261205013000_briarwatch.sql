create schema briar;
revoke all on schema briar from public, anon, authenticated;

create table briar.rooms (
  code text primary key check (code ~ '^BW[A-F0-9]{10}$'),
  revision integer not null default 0,
  body jsonb not null,
  updated_at timestamptz not null default now()
);
create index briar_open_rooms on briar.rooms (updated_at desc)
  where body->>'status' = 'lobby' and body->>'visibility' = 'public';
create table briar.presence (
  code text references briar.rooms on delete cascade,
  player uuid references durak.profiles on delete cascade,
  seen timestamptz not null default now(),
  primary key (code, player)
);
create table briar.results (
  match uuid not null,
  player uuid references durak.profiles on delete cascade,
  mode text not null check (mode in ('duel', 'coop')),
  outcome text not null check (outcome in ('win', 'loss', 'survived')),
  summary jsonb not null,
  ended_at timestamptz not null default now(),
  primary key (match, player)
);
create index briar_results_player on briar.results (player, ended_at desc);
create table briar.campaign (
  player uuid primary key references durak.profiles on delete cascade,
  save jsonb not null,
  updated_at timestamptz not null default now()
);
alter table briar.rooms enable row level security;
alter table briar.presence enable row level security;
alter table briar.results enable row level security;
alter table briar.campaign enable row level security;

create function public.briar_api(secret text, op text, args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  account uuid := nullif(args->>'user','')::uuid;
  room text := args->>'code';
  payload jsonb := args->'body';
  result jsonb;
begin
  if not exists (select 1 from durak.config c where c.bridge_hash = extensions.digest(secret, 'sha256')) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  case op
    when 'who' then
      select jsonb_build_object('id',p.id,'name',p.name,'avatar',p.avatar) into result
      from durak.sessions s join durak.profiles p on p.id=s.account
      where s.token_hash=extensions.digest(args->>'session','sha256') and s.expires_at>now();
    when 'room' then
      select jsonb_build_object('revision',r.revision,'body',r.body,'seen',coalesce((
        select jsonb_object_agg(p.player,extract(epoch from p.seen)*1000) from briar.presence p where p.code=r.code
      ),'{}'::jsonb)) into result
      from briar.rooms r where r.code=room and r.updated_at>now()-interval '7 days';
    when 'open' then
      select coalesce(jsonb_agg(to_jsonb(candidate)),'[]'::jsonb) into result from (
        select r.code,r.body->>'mode' as mode,(r.body->>'size')::integer as size,
          jsonb_array_length(r.body->'members') as seats,r.body->'members'->0->>'name' as host
        from briar.rooms r
        where r.body->>'status'='lobby' and r.body->>'visibility'='public'
          and r.updated_at>now()-interval '15 minutes'
        order by r.updated_at desc limit 25
      ) candidate;
    when 'create' then
      insert into briar.rooms(code,body) values (room,payload) on conflict do nothing;
      result := to_jsonb(found);
    when 'save' then
      update briar.rooms r set body=payload,revision=r.revision+1,updated_at=now()
        where r.code=room and r.revision=(args->>'revision')::int;
      if not found then return 'false'::jsonb; end if;
      if args ? 'results' then
        insert into briar.results(match,player,mode,outcome,summary)
        select (payload->>'match')::uuid,(entry->>'id')::uuid,payload->>'mode',entry->>'outcome',entry->'summary'
        from jsonb_array_elements(args->'results') entry
        on conflict do nothing;
      end if;
      result := 'true'::jsonb;
    when 'presence' then
      insert into briar.presence as p (code,player) values(room,account)
      on conflict (code,player) do update set seen=now() where p.seen < now()-interval '10 seconds';
      result := 'true'::jsonb;
    when 'stats' then
      select coalesce(jsonb_agg(to_jsonb(recent)),'[]'::jsonb) into result from (
        select mode,outcome,summary,ended_at from briar.results where player=account order by ended_at desc limit 30
      ) recent;
    when 'board' then
      select coalesce(jsonb_agg(to_jsonb(scores)),'[]'::jsonb) into result from (
        select p.name,p.avatar,count(*) filter(where r.mode='duel' and r.outcome='win')::int as wins,
          coalesce(max((r.summary->>'teamWave')::int) filter(where r.mode='coop'),0) as wave
        from briar.results r join durak.profiles p on p.id=r.player
        group by p.id order by wins desc,wave desc,p.name limit 50
      ) scores;
    when 'campaign_read' then
      select c.save into result from briar.campaign c where c.player=account;
    when 'campaign_write' then
      insert into briar.campaign as c(player,save) values(account,args->'save')
      on conflict(player) do update set save=excluded.save,updated_at=now()
        where coalesce((c.save->>'at')::bigint,0) < (excluded.save->>'at')::bigint;
      result := 'true'::jsonb;
    when 'rate' then
      result := durak.dispatch(secret,'rate',args);
    else raise exception 'Unknown operation' using errcode='22023';
  end case;
  return result;
end $$;
revoke all on function public.briar_api(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.briar_api(text,text,jsonb) to anon;
