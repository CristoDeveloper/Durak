create schema elo;
revoke all on schema elo from public, anon, authenticated;

create table elo.players (
  game text not null check (game in ('durak','chess','briarwatch')),
  player uuid not null references durak.profiles on delete cascade,
  rating numeric(11,3) not null default 1200,
  games integer not null default 0,
  wins integer not null default 0,
  draws integer not null default 0,
  losses integer not null default 0,
  primary key (game, player)
);
create index elo_players_by_player on elo.players(player);
create table elo.matches (
  game text not null check (game in ('durak','chess','briarwatch')),
  source text not null,
  ended_at timestamptz not null,
  primary key (game, source)
);
create table elo.changes (
  game text not null,
  source text not null,
  player uuid not null references durak.profiles on delete cascade,
  score numeric(2,1) not null,
  delta numeric(11,3) not null,
  rating numeric(11,3) not null,
  ended_at timestamptz not null,
  primary key (game, source, player),
  foreign key (game,source) references elo.matches on delete cascade
);
create index elo_changes_by_player on elo.changes(player,game,ended_at desc);
create table elo.encounters (
  game text not null,
  source text not null,
  player_a uuid not null references durak.profiles on delete cascade,
  player_b uuid not null references durak.profiles on delete cascade,
  ended_at timestamptz not null,
  primary key (game, source, player_a, player_b),
  foreign key (game,source) references elo.matches on delete cascade,
  check (player_a < player_b)
);
create index elo_encounters_recent on elo.encounters(game,player_a,player_b,ended_at desc);
create index elo_encounters_by_a on elo.encounters(player_a);
create index elo_encounters_by_b on elo.encounters(player_b);
alter table elo.players enable row level security;
alter table elo.matches enable row level security;
alter table elo.changes enable row level security;
alter table elo.encounters enable row level security;

create function elo.k_factor(games integer) returns numeric
language sql immutable strict set search_path = '' as $$
  select case when games < 5 then 48 when games < 25 then 32 else 20 end::numeric;
$$;

create function elo.record_match(game_key text, source_key text, participants jsonb, ended timestamptz)
returns boolean language plpgsql set search_path = '' as $$
declare
  seats integer := jsonb_array_length(participants);
  distinct_players integer;
  valid_scores boolean;
begin
  if seats is null or seats not between 2 and 6 then return false; end if;
  select count(distinct p.player),
      count(p.score)=seats and (bool_and(p.score=0.5) or (bool_and(p.score in (0,1)) and min(p.score)=0 and max(p.score)=1))
    into distinct_players,valid_scores
    from jsonb_to_recordset(participants) as p(player uuid, score numeric);
  if distinct_players<>seats or valid_scores is distinct from true then return false; end if;
  -- All exchanges in a game use a single pre-match snapshot. Retries reuse the source identifier.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('eclipsar-elo/'||game_key,0));
  insert into elo.matches(game,source,ended_at)
    values(game_key,source_key,ended) on conflict do nothing;
  if not found then return false; end if;

  insert into elo.players(game,player)
    select game_key,p.player from jsonb_to_recordset(participants) as p(player uuid)
    on conflict do nothing;

  with seats_before as (
    select r.player,r.rating,elo.k_factor(r.games) as weight,p.score
    from jsonb_to_recordset(participants) as p(player uuid,score numeric)
    join elo.players r on r.game=game_key and r.player=p.player
  ), pairs as (
    select a.player as player_a,b.player as player_b,
      round((2*a.weight*b.weight/(a.weight+b.weight))/(seats-1)
        * (case when a.score=b.score then 0.5 when a.score>b.score then 1 else 0 end
          - 1/(1+power(10::numeric, greatest(-1000,least(1000,b.rating-a.rating))/400)))
        * (case when recent.n>=4 then 0.20 when recent.n>=2 then 0.55 else 1 end),3) as delta
    from seats_before a join seats_before b on a.player<b.player and (a.score<>b.score or a.score=0.5)
    cross join lateral (
      select count(*) as n from (
        select 1 from elo.encounters e
        where e.game=game_key and e.player_a=a.player and e.player_b=b.player
          and e.ended_at > ended-interval '24 hours' and e.ended_at <= ended
        limit 4
      ) recent_pairs
    ) recent
  ), exchanges as (
    select player_a as player,delta from pairs
    union all
    select player_b as player,-delta from pairs
  ), totals as (
    select s.player,s.score,coalesce(sum(x.delta),0) as delta
    from seats_before s left join exchanges x using(player)
    group by s.player,s.score
  ), updated as (
    update elo.players p set rating=p.rating+t.delta,games=p.games+1,
      wins=p.wins+(t.score=1)::integer,draws=p.draws+(t.score=0.5)::integer,losses=p.losses+(t.score=0)::integer
    from totals t where p.game=game_key and p.player=t.player
    returning p.player,t.score,t.delta,p.rating
  )
  insert into elo.changes(game,source,player,score,delta,rating,ended_at)
    select game_key,source_key,u.player,u.score,u.delta,u.rating,ended from updated u;

  insert into elo.encounters(game,source,player_a,player_b,ended_at)
    select game_key,source_key,a.player,b.player,ended
    from jsonb_to_recordset(participants) as a(player uuid)
    join jsonb_to_recordset(participants) as b(player uuid) on a.player<b.player;
  return true;
end $$;

-- Preserve published Durak ratings and the already rated match history.
lock table durak.matches in share row exclusive mode;
insert into elo.players(game,player,rating,games,wins,draws,losses)
select 'durak',p.id,p.rating,count(*),
  count(*) filter(where r.outcome='win'),count(*) filter(where r.outcome='draw'),count(*) filter(where r.outcome='loss')
from durak.profiles p join durak.results r on r.player=p.id join durak.matches m on m.id=r.match_id
where m.ranked group by p.id;
insert into elo.matches(game,source,ended_at)
  select 'durak',m.id::text,m.ended_at from durak.matches m where m.ranked;
insert into elo.changes(game,source,player,score,delta,rating,ended_at)
select 'durak',m.id::text,r.player,case r.outcome when 'win' then 1 when 'loss' then 0 else 0.5 end,
  r.rating_delta,p.rating-coalesce(sum(r.rating_delta) over(
    partition by r.player order by m.ended_at,m.id rows between 1 following and unbounded following
  ),0),m.ended_at
from durak.results r join durak.matches m on m.id=r.match_id join durak.profiles p on p.id=r.player
where m.ranked;
insert into elo.encounters(game,source,player_a,player_b,ended_at)
select 'durak',m.id::text,a.player,b.player,m.ended_at
from durak.matches m join durak.results a on a.match_id=m.id
join durak.results b on b.match_id=m.id and a.player<b.player
where m.ranked and m.ended_at>now()-interval '24 hours';

-- Let the existing Durak RPC archive the game, then publish the common Elo in the same transaction.
create or replace function public.durak_api(secret text, op text, args jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
begin
  if op='save' and args->'result'->>'ranked'='true' then
    return elo.finish_durak(secret,args);
  end if;
  return durak.dispatch(secret,op,args);
end $$;

create function elo.finish_durak(secret text,args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  saved jsonb;
  match_key uuid := (args->'body'->>'matchId')::uuid;
  players jsonb;
  ended timestamptz;
begin
  saved := durak.dispatch(secret,'save',jsonb_set(args,'{result,ranked}','false'::jsonb));
  if saved is distinct from 'true'::jsonb then return saved; end if;
  if args#>>'{body,game,result,reason}'='forfeit' and not exists (
    select 1 from durak.moves m where m.match_id=match_key and m.action->>'type' in ('defend','transfer','take')
  ) then return saved; end if;
  select m.ended_at into ended from durak.matches m where m.id=match_key and not m.ranked;
  if not found then return saved; end if;
  select jsonb_agg(jsonb_build_object('player',r.player,'score',
      case r.outcome when 'win' then 1 when 'loss' then 0 else 0.5 end))
    into players from durak.results r where r.match_id=match_key;
  if elo.record_match('durak',match_key::text,players,ended) then
    update durak.matches m set ranked=true where m.id=match_key;
    update durak.results r set rating_delta=round(c.rating)-round(c.rating-c.delta)
      from elo.changes c where c.game='durak' and c.source=match_key::text and r.match_id=match_key and r.player=c.player;
    update durak.profiles p set rating=round(c.rating)
      from elo.changes c where c.game='durak' and c.source=match_key::text and c.player=p.id;
  end if;
  return saved;
end $$;

create function elo.rate_chess(room chess.rooms) returns boolean
language plpgsql set search_path = '' as $$
declare
  winner text := room.body#>>'{result,winner}';
begin
  if room.visibility<>'public' or room.status<>'ended' or room.body->>'variant'<>'standard'
    or room.white is null or room.black is null or jsonb_array_length(room.body->'history')<2 then return false; end if;
  return elo.record_match('chess',room.code,jsonb_build_array(
    jsonb_build_object('player',room.white,'score',case winner when 'w' then 1 when 'b' then 0 else 0.5 end),
    jsonb_build_object('player',room.black,'score',case winner when 'b' then 1 when 'w' then 0 else 0.5 end)
  ),room.updated_at);
end $$;

create function elo.chess_finished() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform elo.rate_chess(new);
  return new;
end $$;
create trigger chess_elo_finished after update of status on chess.rooms
for each row when (new.status='ended' and old.status='playing') execute function elo.chess_finished();

create function elo.rate_briar(room briar.rooms) returns boolean
language plpgsql set search_path = '' as $$
declare
  body jsonb := room.body;
  defender integer := (body->>'defender')::integer;
  winner integer;
begin
  if body->>'visibility'<>'public' or body->>'status'<>'ended' or body->>'mode'<>'duel'
    or jsonb_array_length(body->'members')<>2 or body->>'match' is null
    or body#>>'{checkpoint,result}' is null then return false; end if;
  if body->>'forfeit' is not null and
    floor(extract(epoch from room.updated_at)*1000)-(body->>'start')::bigint < 20000 then return false; end if;
  winner := case when body#>>'{checkpoint,result}'='clear' then defender else 1-defender end;
  return elo.record_match('briarwatch',body->>'match',jsonb_build_array(
    jsonb_build_object('player',body#>>'{members,0,id}','score',(winner=0)::integer),
    jsonb_build_object('player',body#>>'{members,1,id}','score',(winner=1)::integer)
  ),room.updated_at);
end $$;

create function elo.briar_finished() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform elo.rate_briar(new);
  return new;
end $$;
create trigger briar_elo_finished after update of body on briar.rooms
for each row when (new.body->>'status'='ended' and old.body->>'status'='playing') execute function elo.briar_finished();

do $$
declare
  chess_room chess.rooms;
  briar_room briar.rooms;
begin
  for chess_room in select * from chess.rooms where status='ended' and visibility='public' order by updated_at,code loop
    perform elo.rate_chess(chess_room);
  end loop;
  for briar_room in select * from briar.rooms where body->>'status'='ended' and body->>'mode'='duel'
    and body->>'visibility'='public' order by updated_at,code loop
    perform elo.rate_briar(briar_room);
  end loop;
end $$;

create view elo.game_board as
select r.game,r.player,p.name,p.avatar,round(r.rating)::integer as rating,r.games,r.wins,r.draws,r.losses,
  rank() over(partition by r.game order by (r.games>=5) desc,round(r.rating) desc) as rank
from elo.players r join durak.profiles p on p.id=r.player
where r.games>0;

create view elo.global_scores as
select r.player,p.name,p.avatar,round(1200+sum((r.rating-1200)*least(5,r.games)/5)/3)::integer as rating,
  count(*) filter(where r.games>=5)::integer as qualified,
  sum(r.games)::integer as games,
  jsonb_object_agg(r.game,jsonb_build_object('rating',round(r.rating),'games',r.games)) as titles
from elo.players r join durak.profiles p on p.id=r.player
where r.games>0 group by r.player,p.name,p.avatar;

create view elo.global_board as
select g.*,rank() over(order by g.rating desc) as rank from elo.global_scores g where g.qualified>=2;

create function public.elo_board(secret text,scope text,session text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  account uuid;
  rows jsonb;
  own jsonb;
  recent jsonb;
begin
  if not exists (select 1 from durak.config c where c.bridge_hash=extensions.digest(secret,'sha256')) then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  if scope not in ('global','durak','chess','briarwatch') or scope is null then
    raise exception 'Unknown leaderboard' using errcode='22023';
  end if;
  if session is not null then
    select s.account into account from durak.sessions s
    where s.token_hash=extensions.digest(session,'sha256') and s.expires_at>now();
  end if;
  if scope='global' then
    select jsonb_agg(to_jsonb(b)-'player' order by b.rank,b.games desc,b.name)
    into rows from (
      select * from elo.global_board order by rank,games desc,name limit 100
    ) b;
    if account is not null then
      select to_jsonb(g)-'player'||jsonb_build_object('rank',b.rank) into own
      from elo.global_scores g left join elo.global_board b using(player) where g.player=account;
    end if;
  else
    select jsonb_agg(to_jsonb(b)-'player' order by b.rank,b.games desc,b.name)
    into rows from (
      select * from elo.game_board where game=scope order by rank,games desc,name limit 100
    ) b;
    if account is not null then
      select to_jsonb(b)-'player' into own from elo.game_board b where game=scope and player=account;
      select jsonb_agg(to_jsonb(c) order by c.ended_at desc) into recent from (
        select score,round(delta,1) as delta,round(rating)::integer as rating,ended_at
        from elo.changes where game=scope and player=account order by ended_at desc limit 5
      ) c;
    end if;
  end if;
  return jsonb_build_object('rows',coalesce(rows,'[]'::jsonb),'me',own,'signedIn',account is not null,
    'recent',coalesce(recent,'[]'::jsonb));
end $$;

revoke all on all functions in schema elo from public, anon, authenticated;
grant usage on schema elo to anon;
grant execute on function elo.finish_durak(text,jsonb) to anon;
revoke all on function public.elo_board(text,text,text) from public, anon, authenticated;
grant execute on function public.elo_board(text,text,text) to anon;
