-- Run after the Elo migration. Test rows are rolled back inside the block.
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  board_code text := 'CH'||upper(substr(replace(a::text,'-',''),1,10));
  briar_code text := 'BW'||upper(substr(replace(b::text,'-',''),1,10));
  seed text := a::text;
  at_time timestamptz := now();
  duel jsonb := jsonb_build_array(jsonb_build_object('player',a,'score',1),jsonb_build_object('player',b,'score',0));
  triple jsonb := duel||jsonb_build_array(jsonb_build_object('player',c,'score',1));
  rate numeric;
  opposite_rate numeric;
  first_change numeric;
  repeat_change numeric;
begin
  insert into durak.accounts(id,login,password_hash) values
    (a,a::text,'qa'), (b,b::text,'qa'), (c,c::text,'qa');
  insert into durak.profiles(id,name) values
    (a,'QA'||substr(a::text,1,16)),(b,'QA'||substr(b::text,1,16)),(c,'QA'||substr(c::text,1,16));

  if not elo.record_match('durak',seed,triple,at_time) then raise exception 'Durak match not rated'; end if;
  select rating into rate from elo.players where game='durak' and player=a;
  select rating into opposite_rate from elo.players where game='durak' and player=b;
  if rate<>1212 or opposite_rate<>1176 then raise exception 'Incorrect group Elo % %',rate,opposite_rate; end if;
  if elo.record_match('durak',seed,triple,at_time) then raise exception 'Duplicate rating'; end if;
  if exists(select from elo.global_board where player=a) then raise exception 'Global board accepted an unqualified player'; end if;

  insert into chess.rooms(code,visibility,status,white,black,body) values
    (board_code,'public','playing',a,b,'{"variant":"standard","history":[{},{}],"result":null}');
  update chess.rooms set status='ended',body=jsonb_set(body,'{result}','{"reason":"mate","winner":"w"}')
    where code=board_code;
  select delta into first_change from elo.changes where game='chess' and player=a and source=board_code;
  if first_change is distinct from 24 then raise exception 'Chess trigger or initial Elo failed'; end if;
  if elo.rate_chess((select x from jsonb_populate_record(null::chess.rooms, jsonb_build_object(
    'code',board_code,'visibility','private','status','ended','white',a,'black',b,'updated_at',at_time,
    'body','{"variant":"standard","history":[{},{}],"result":{"reason":"mate","winner":"w"}}'::jsonb
  )) x)) then raise exception 'A private chess game received Elo'; end if;
  update chess.rooms set status='ended' where code=board_code;
  if (select games from elo.players where game='chess' and player=a)<>1 then raise exception 'Chess result duplicated'; end if;

  insert into briar.rooms(code,body) values (briar_code,jsonb_build_object(
    'status','playing','visibility','public','mode','duel','defender',1,'match',seed,'forfeit',null,
    'members',jsonb_build_array(jsonb_build_object('id',a),jsonb_build_object('id',b))));
  update briar.rooms set body=body||'{"status":"ended","checkpoint":{"result":"clear"}}'::jsonb where code=briar_code;
  select rating into rate from elo.players where game='briarwatch' and player=b;
  if rate is distinct from 1224 then raise exception 'Briarwatch defender win not rated'; end if;
  if elo.rate_briar((select r from briar.rooms r where code=briar_code)) then raise exception 'Briarwatch result duplicated'; end if;

  for i in 1..4 loop
    perform elo.record_match('chess',seed||i,duel,at_time+make_interval(secs=>i));
    perform elo.record_match('durak',seed||i,duel,at_time+make_interval(secs=>i));
  end loop;
  select delta into repeat_change from elo.changes where game='chess' and player=a and source=seed||'4';
  if repeat_change is null or repeat_change>=first_change/4 then raise exception 'Repeat-opponent damping failed'; end if;
  if not exists(select from elo.global_board g where player=a and qualified=2 and g.rating>1200) then
    raise exception 'Global qualification or mean failed';
  end if;
  if (select sum(rating) from elo.players where game='chess' and player in (a,b))<>2400 then
    raise exception 'Rating conservation failed';
  end if;

  raise exception using errcode='ZX001',message='Rollback Elo test fixtures';
exception when sqlstate 'ZX001' then
  null;
end $$;

select 'Elo integration checks passed' as result;
