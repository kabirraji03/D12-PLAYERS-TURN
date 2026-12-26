-- Service role only. The existing insights handler supplies the verified player.
create or replace function public.d12_player_stats_1723(p_player uuid,p_view text)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
  if p_player is null then raise exception 'Missing player'; end if;
  if p_view='opponents' then
    return (
      with results as (
        select winner_player_id w,loser_player_id l,coalesce(break_and_run_count,0) b,coalesce(table_run_count,0) t
        from public.d12_turn_matches where status='completed'
      ), pairs as (
        select case when w=p_player then l else w end id,
          count(*) played,count(*) filter(where w=p_player) wins,
          sum(case when w=p_player then b else 0 end) bnr,
          sum(case when w=p_player then t else 0 end) tr,
          sum(case when l=p_player then b else 0 end) other_bnr,
          sum(case when l=p_player then t else 0 end) other_tr
        from results where w=p_player or l=p_player group by 1
      ), totals as (
        select w id,sum(b) career_bnr,sum(t) career_tr from results group by w
      ), players as (
        select p.id,p.full_name,coalesce(a.played,0) played,coalesce(a.wins,0) wins,
          coalesce(a.bnr,0) bnr,coalesce(a.tr,0) tr,coalesce(a.other_bnr,0) other_bnr,coalesce(a.other_tr,0) other_tr,
          coalesce(t.career_bnr,0) career_bnr,coalesce(t.career_tr,0) career_tr
        from public.d12_turn_players p left join pairs a using(id) left join totals t using(id)
        where p.archived_at is null or a.played>0 or p.id=p_player
      )
      select jsonb_build_object('players',coalesce(jsonb_agg(players),'[]'::jsonb)) from players
    );
  elsif p_view='rankings' then
    return (
      with frames as (
        select m.id,m.table_id,m.ended_at,m.started_at,
          (m.ended_at at time zone 'Africa/Lagos'-interval '6 hours')::date day_key,
          s.pid,s.win,case when s.win then coalesce(m.break_and_run_count,0) else 0 end b,
          case when s.win then coalesce(m.table_run_count,0) else 0 end t
        from public.d12_turn_matches m
        cross join lateral (values(m.winner_player_id,true),(m.loser_player_id,false)) s(pid,win)
        where m.status='completed' and m.match_mode in ('normal','holder_break','holder_return')
          and m.ended_at is not null and s.pid is not null
      ), homes as (
        select distinct on(pid) pid,table_id from frames
        group by pid,table_id order by pid,count(*) desc,max(ended_at) desc,table_id
      ), scoped as (
        select f.*,f.table_id::text board from frames f join homes h using(pid,table_id)
        union all select f.*,'arena' from frames f
      ), ordered as (
        select *,count(*) filter(where not win) over(partition by board,pid,day_key
          order by ended_at,started_at,id rows unbounded preceding) loss_group,
          row_number() over(partition by board,pid,day_key order by ended_at desc,started_at desc,id desc) recent
        from scoped
      ), runs as (
        select *,count(*) filter(where win) over(partition by board,pid,day_key,loss_group) streak from ordered
      ), daily as (
        select board,pid,day_key,sum(b) bnr,sum(t) tr,count(*) played,max(streak) best,
          avg(win::int) filter(where recent<=12)*100 momentum
        from runs group by board,pid,day_key
      ), summary as (
        select board,pid,sum(bnr) bnr,sum(tr) tr,sum(played) played,max(best) best,avg(momentum) momentum
        from daily group by board,pid
      ), ranked as (
        select s.board,p.full_name,p.id,s.bnr,s.tr,s.played,s.best,round(s.momentum,2) momentum,
          rank() over(partition by s.board order by s.bnr desc,s.tr desc,s.momentum desc,s.best desc) place
        from summary s join public.d12_turn_players p on p.id=s.pid where p.archived_at is null
      )
      select jsonb_build_object('tables',(select jsonb_agg(jsonb_build_object('id',id,'name',table_name) order by table_name) from public.cue_tables),
        'rows',coalesce(jsonb_agg(ranked order by board,place,full_name,id),'[]'::jsonb)) from ranked
    );
  end if;
  raise exception 'Unknown view';
end;
$$;
revoke all on function public.d12_player_stats_1723(uuid,text) from public,anon,authenticated;
grant execute on function public.d12_player_stats_1723(uuid,text) to service_role;
