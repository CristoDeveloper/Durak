create schema chess;
revoke all on schema chess from public, anon, authenticated;

create table chess.rooms (
  code text primary key check (code ~ '^CH[A-F0-9]{10}$'),
  visibility text not null check (visibility in ('private','public')),
  status text not null check (status in ('waiting','playing','ended')),
  white uuid references durak.profiles on delete cascade,
  black uuid references durak.profiles on delete cascade,
  revision integer not null default 0,
  body jsonb not null,
  updated_at timestamptz not null default now(),
  check (white is distinct from black),
  check (status = 'waiting' or (white is not null and black is not null))
);
create index chess_queue on chess.rooms (
  (body->>'variant'), (body->>'control'), updated_at
) where visibility = 'public' and status = 'waiting';
alter table chess.rooms enable row level security;

create function chess.room_view(r chess.rooms) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'code',r.code,'revision',r.revision,'visibility',r.visibility,'status',r.status,'match',r.body,
    'players',jsonb_strip_nulls(jsonb_build_object(
      'w',(select name from durak.profiles where id=r.white),
      'b',(select name from durak.profiles where id=r.black)
    )));
$$;

create function public.chess_api(secret text, op text, args jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  account uuid;
  room chess.rooms%rowtype;
  room_code text := args->>'code';
  payload jsonb := args->'match';
  seat text;
begin
  if not exists (select 1 from durak.config c where c.bridge_hash=extensions.digest(secret,'sha256')) then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  select s.account into account from durak.sessions s
    where s.token_hash=extensions.digest(args->>'session','sha256') and s.expires_at>now();
  if account is null then return jsonb_build_object('error','auth'); end if;

  if op = 'read' then
    select * into room from chess.rooms r where r.code=room_code
      and account in (r.white,r.black) and r.updated_at>now()-interval '7 days';
    if not found then return jsonb_build_object('error','missingRoom'); end if;
    if room.status='waiting' and room.updated_at<now()-interval '8 seconds' then
      update chess.rooms r set updated_at=now() where r.code=room.code and r.status='waiting';
    end if;
  else
    if not (durak.dispatch(secret,'rate',jsonb_build_object('identity','chess:'||account,'limit',150)))::boolean then
      return jsonb_build_object('error','rate');
    end if;
    case op
      when 'queue','create' then
        if op='queue' then
          perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
            'chess/'||(payload->>'variant')||'/'||(payload->>'control'),0));
          select * into room from chess.rooms r
            where r.visibility='public' and r.status='waiting'
              and r.body->>'variant'=payload->>'variant' and r.body->>'control'=payload->>'control'
              and r.updated_at>now()-interval '24 seconds'
            order by r.updated_at,r.code limit 1 for update;
        end if;
        if room.code is null then
          insert into chess.rooms (code,visibility,status,white,black,body) values
          (room_code,case when op='queue' then 'public' else 'private' end,'waiting',
            case when args->>'seat'='w' then account end,case when args->>'seat'='b' then account end,payload)
          on conflict do nothing returning * into room;
          if not found then return jsonb_build_object('error','collision'); end if;
        elsif account not in (coalesce(room.white, room.black)) then
          update chess.rooms r set white=coalesce(r.white,account),black=coalesce(r.black,account),
            status='playing',revision=r.revision+1,updated_at=now(),
            body=jsonb_set(r.body,'{since}',to_jsonb(floor(extract(epoch from clock_timestamp())*1000)::bigint))
            where r.code=room.code returning * into room;
        end if;
      when 'join' then
        select * into room from chess.rooms r where r.code=room_code
          and r.visibility='private' and r.updated_at>now()-interval '7 days' for update;
        if not found then return jsonb_build_object('error','missingRoom'); end if;
        if account is distinct from room.white and account is distinct from room.black then
          if room.status<>'waiting' then return jsonb_build_object('error','full'); end if;
          update chess.rooms r set white=coalesce(r.white,account),black=coalesce(r.black,account),
            status='playing',revision=r.revision+1,updated_at=now(),
            body=jsonb_set(r.body,'{since}',to_jsonb(floor(extract(epoch from clock_timestamp())*1000)::bigint))
            where r.code=room_code returning * into room;
        end if;
      when 'save' then
        update chess.rooms r set body=payload,revision=r.revision+1,updated_at=now(),
          status=case when payload->'result'='null'::jsonb then 'playing' else 'ended' end
          where r.code=room_code and account in (r.white,r.black) and r.status='playing'
            and r.revision=(args->>'revision')::int returning * into room;
        if not found then return jsonb_build_object('error','stale'); end if;
      when 'cancel' then
        delete from chess.rooms r where r.code=room_code and account in (r.white,r.black) and r.status='waiting';
        if not found then return jsonb_build_object('error','stale'); end if;
        return 'null'::jsonb;
      else
        raise exception 'Unknown operation' using errcode='22023';
    end case;
  end if;
  seat := case when room.white=account then 'w' else 'b' end;
  return chess.room_view(room)||jsonb_build_object('seat',seat);
end $$;

revoke all on function public.chess_api(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.chess_api(text,text,jsonb) to anon;
