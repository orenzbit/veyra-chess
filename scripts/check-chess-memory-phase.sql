-- Independent aggregate audit on the disposable exported-game cohort only.
-- Bind $1 to the fixture owner inside a read-only transaction.
with positions as (
  select split_part(p.fen_before, ' ', 1) board,
         split_part(p.fen_before, ' ', 6)::integer move_number,
         p.mover_color = left(g.game_json->>'playerColor', 1) own_move
  from public.user_chess_memory_plies p
  join public.user_chess_memory_games g using (user_id, identity_key)
  where p.user_id = $1::uuid and g.provider = 'chesscom'
), labels as (
  select own_move,
         case when 9 * length(regexp_replace(board, '[^Qq]', '', 'g'))
                 + 5 * length(regexp_replace(board, '[^Rr]', '', 'g'))
                 + 3 * length(regexp_replace(board, '[^NnBb]', '', 'g')) <= 16 then 'endgame'
              when move_number <= 12 then 'opening'
              else 'middlegame' end as phase
  from positions
)
select phase, count(*)::integer as plies, count(*) filter (where own_move)::integer as owner_plies
from labels group by phase order by phase;
