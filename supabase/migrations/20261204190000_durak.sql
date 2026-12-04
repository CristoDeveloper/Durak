create schema if not exists durak;
create extension if not exists pgcrypto with schema extensions;

create table durak.config (
  id boolean primary key default true check (id),
  bridge_hash bytea not null
);
create table durak.accounts (
  id uuid primary key default gen_random_uuid(),
  login text unique not null,
  password_hash text not null
);
create table durak.sessions (
  token_hash bytea primary key,
  account uuid not null references durak.accounts(id) on delete cascade,
  expires_at timestamptz not null default now() + interval '30 days'
);
create table durak.profiles (
  id uuid primary key references durak.accounts(id) on delete cascade,
  name text not null check (char_length(name) between 2 and 24),
  avatar smallint not null default 0 check (avatar between 0 and 5),
  rating integer not null default 1200
);
create unique index profiles_name_ci on durak.profiles (lower(name));
create table durak.rooms (
  code text primary key,
  version integer not null default 0,
  body jsonb not null,
  updated_at timestamptz not null default now()
);
create index rooms_active on durak.rooms (updated_at desc)
  where body->>'status' = 'lobby' and body->>'visibility' = 'public';
create table durak.matches (
  id uuid primary key,
  code text not null,
  mode text not null check (mode in ('classic', 'transfer')),
  ranked boolean not null,
  ended_at timestamptz not null default now()
);
create table durak.results (
  match_id uuid not null references durak.matches(id),
  player uuid not null references durak.profiles(id),
  outcome text not null check (outcome in ('win', 'loss', 'draw')),
  rating_delta int not null default 0,
  primary key (match_id, player)
);
create index results_player on durak.results (player, match_id);
create table durak.moves (
  match_id uuid not null,
  request_id uuid not null,
  actor uuid,
  code text not null,
  version integer not null,
  action jsonb not null,
  played_at timestamptz not null default now(),
  primary key (match_id, request_id)
);
create table durak.rate (
  identity text not null,
  minute timestamptz not null,
  hits integer not null default 1,
  primary key (identity, minute)
);

alter table durak.config enable row level security;
alter table durak.accounts enable row level security;
alter table durak.sessions enable row level security;
alter table durak.profiles enable row level security;
alter table durak.rooms enable row level security;
alter table durak.matches enable row level security;
alter table durak.results enable row level security;
alter table durak.moves enable row level security;
alter table durak.rate enable row level security;
revoke all on schema durak from public, anon, authenticated;

create function durak.dispatch(secret text, op text, args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  account uuid := nullif(args->>'user','')::uuid;
  room text := args->>'code';
  payload jsonb := args->'body';
  result jsonb;
  version integer;
  requester text;
  minute_bucket timestamptz := date_trunc('minute', now());
  match_key uuid;
  profile jsonb;
  participants jsonb := args->'result'->'players';
  player record;
  loss_rating integer;
  won int;
  delta int;
  pass_hash text;
  account_login text := lower(args->>'login');
  session_hash bytea := extensions.digest(args->>'session','sha256');
begin
  if not exists(select 1 from durak.config c where c.bridge_hash = extensions.digest(secret, 'sha256')) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  case op
    when 'register' then
      insert into durak.accounts (login,password_hash)
        values (account_login,extensions.crypt(args->>'password',extensions.gen_salt('bf',12)))
        on conflict do nothing returning id into account;
      if not found then return null; end if;
      insert into durak.profiles (id,name) values (account,args->>'login');
      insert into durak.sessions (token_hash,account) values (session_hash,account);
      return to_jsonb(account);
    when 'login' then
      select a.id,a.password_hash into account,pass_hash from durak.accounts a where a.login=account_login;
      if extensions.crypt(args->>'password',coalesce(pass_hash,'$2a$12$DD6pr9f0cGCOBplpe4naIOFG9AoyTHplrOtnLf64bOvJPSKvR7kDe'))
        is distinct from pass_hash or account is null then return null; end if;
      insert into durak.sessions (token_hash,account) values (session_hash,account);
      if random() < 0.05 then delete from durak.sessions where expires_at < now(); end if;
      return to_jsonb(account);
    when 'user' then
      select to_jsonb(s.account) into result from durak.sessions s where s.token_hash=session_hash and s.expires_at>now();
      return result;
    when 'logout' then
      delete from durak.sessions where token_hash=session_hash;
      return 'true'::jsonb;
    when 'rate' then
      requester := args->>'identity';
      insert into durak.rate as r (identity, minute) values (requester, minute_bucket)
        on conflict (identity,minute) do update set hits = r.hits + 1 returning hits into version;
      if random() < 0.02 then delete from durak.rate where minute < minute_bucket - interval '20 minutes'; end if;
      return to_jsonb(version <= coalesce((args->>'limit')::int, 60));
    when 'rooms' then
      select coalesce(jsonb_agg(t.data), '[]'::jsonb) into result from (
        select jsonb_build_object('code',r.code,'mode',r.body->'mode','size',r.body->'size',
          'seats',jsonb_array_length(r.body->'members'),'host',r.body->'members'->0->'name','timer',r.body->'timer') as data
        from durak.rooms r where r.body->>'visibility'='public' and r.body->>'status'='lobby'
          and r.updated_at > now() - interval '30 minutes'
        order by r.updated_at desc limit 60
      ) t;
      return result;
    when 'room' then
      select jsonb_build_object('version',r.version,'body',r.body) into result
      from durak.rooms r where r.code = room and r.updated_at > now() - interval '7 days';
      return result;
    when 'create' then
      insert into durak.rooms (code,body) values (room,payload) on conflict do nothing;
      return to_jsonb(found);
    when 'save' then
      update durak.rooms r set body = args->'body', version = r.version + 1, updated_at = now()
        where r.code = room and r.version = (args->>'version')::int returning r.version into version;
      if not found then return 'false'::jsonb; end if;
      if args ? 'event' and payload->>'matchId' is not null then
        insert into durak.moves(match_id,request_id,actor,code,version,action)
          values ((payload->>'matchId')::uuid,(args->>'requestId')::uuid,account,room,version,args->'event');
      end if;
      if args ? 'result' then
        match_key := (payload->>'matchId')::uuid;
        insert into durak.matches (id,code,mode,ranked)
          values (match_key,room,payload->>'mode',(args->'result'->>'ranked')::boolean) on conflict do nothing;
        if found then
          perform p.id from durak.profiles p where p.id in (
            select (entry->>'id')::uuid from jsonb_array_elements(participants) entry
          ) order by p.id for update;
          select p.rating into loss_rating from durak.profiles p, jsonb_array_elements(participants) entry
            where p.id=(entry->>'id')::uuid and entry->>'outcome'='loss';
          select count(*) into won from jsonb_array_elements(participants) entry where entry->>'outcome'='win';
          for player in select p.id,p.rating,entry->>'outcome' as outcome
            from durak.profiles p, jsonb_array_elements(participants) entry where p.id=(entry->>'id')::uuid order by p.id
          loop
            delta := 0;
            if (args->'result'->>'ranked')::boolean and loss_rating is not null then
              if player.outcome = 'win' then
                delta := round(32.0 / greatest(won,1) * (1 - 1 / (1 + power(10.0, (loss_rating-player.rating)/400.0))));
              elsif player.outcome = 'loss' then
                select -coalesce(sum(round(32.0 / greatest(won,1) * (1 - 1 / (1 + power(10.0, (loss_rating-p.rating)/400.0))))),0)
                  into delta from durak.profiles p, jsonb_array_elements(participants) entry
                  where p.id=(entry->>'id')::uuid and entry->>'outcome'='win';
              end if;
            end if;
            insert into durak.results(match_id,player,outcome,rating_delta) values(match_key,player.id,player.outcome,delta);
          end loop;
          update durak.profiles p set rating=p.rating+r.rating_delta from durak.results r
            where r.match_id=match_key and p.id=r.player and r.rating_delta<>0;
        end if;
      end if;
      return 'true'::jsonb;
    when 'profile_write' then
      insert into durak.profiles as p (id,name,avatar) values (account,args->>'name',(args->>'avatar')::int)
        on conflict (id) do update set name=excluded.name,avatar=excluded.avatar
        returning jsonb_build_object('name',p.name,'avatar',p.avatar,'rating',p.rating) into result;
      return result;
    when 'profile' then
      select jsonb_build_object('name',p.name,'avatar',p.avatar,'rating',p.rating) into profile
        from durak.profiles p where p.id=account;
      if profile is null then return null; end if;
      with history as (
        select m.mode,m.ended_at,m.ranked,r.outcome,r.rating_delta
        from durak.results r join durak.matches m on m.id=r.match_id
        where r.player=account
      ), streak as (
        select count(*)::int as wins from history where outcome='win' and ended_at >
          coalesce((select max(ended_at) from history where outcome<>'win'), '-infinity'::timestamptz)
      )
      select profile || jsonb_build_object(
        'classic', jsonb_build_object('matches',count(*) filter(where mode='classic'),
          'wins',count(*) filter(where mode='classic' and outcome='win'),'losses',count(*) filter(where mode='classic' and outcome='loss')),
        'transfer', jsonb_build_object('matches',count(*) filter(where mode='transfer'),
          'wins',count(*) filter(where mode='transfer' and outcome='win'),'losses',count(*) filter(where mode='transfer' and outcome='loss')),
        'streak',(select wins from streak),
        'history',coalesce((select jsonb_agg(to_jsonb(h) order by ended_at desc) from
          (select * from history order by ended_at desc limit 50) h),'[]'::jsonb)
      ) into result from history;
      return result;
    when 'leaderboard' then
      select coalesce(jsonb_agg(to_jsonb(board)), '[]'::jsonb) into result from (
        select p.name,p.avatar,p.rating,count(*) filter(where r.outcome='win') as wins
        from durak.profiles p join durak.results r on p.id=r.player join durak.matches m on m.id=r.match_id
        where m.ranked group by p.id order by p.rating desc, wins desc, p.name limit 100
      ) board;
      return result;
    else raise exception 'Unknown operation' using errcode='22023';
  end case;
end $$;

revoke all on function durak.dispatch(text,text,jsonb) from public, anon, authenticated;
grant usage on schema durak to anon;
grant execute on function durak.dispatch(text,text,jsonb) to anon;

create function public.durak_api(secret text, op text, args jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select durak.dispatch(secret, op, args)
$$;
revoke all on function public.durak_api(text,text,jsonb) from public, authenticated;
grant execute on function public.durak_api(text,text,jsonb) to anon;
