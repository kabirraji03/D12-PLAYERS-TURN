import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@^1";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"content-type","Access-Control-Allow-Methods":"POST, OPTIONS, GET","Access-Control-Max-Age":"86400"};
const clean=(v:any,n=180)=>typeof v==='string'?v.trim().slice(0,n):'';
const json=(data:any,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
async function activeShift(db:any){const {data:sh}=await db.from('d12_turn_shifts').select('*').eq('status','active').order('started_at',{ascending:false}).limit(1).maybeSingle();if(!sh)return null;const {data:rows}=await db.from('d12_turn_shift_tables').select('*').eq('shift_id',sh.id);return {...sh,table_assignments:rows||[]}}
async function rackForTable(db:any,tableId:string){const sh=await activeShift(db);if(!sh)return null;return (sh.table_assignments||[]).find((x:any)=>x.table_id===tableId)?.rackmaster_staff_id||null}
async function resolveTicket(db:any,token:string,action:string){
  const {data:origin}=await db.from('d12_turn_queue').select('id,player_id,table_id,public_token,joined_at,status').eq('public_token',token).maybeSingle();if(!origin)return null;
  const playerId=origin.player_id;const {data:liveRows}=await db.from('d12_turn_queue').select('*').eq('player_id',playerId).in('status',['awaiting_payment','queued','called','active']).order('joined_at',{ascending:false}).limit(1);const q=liveRows?.[0]||null;const tableId=q?.table_id||origin.table_id;
  // Reuse the existing two reads. Only the status view needs other tables.
  const overview=action==='ticket_status';
  const matches=db.from('d12_turn_matches').select('table_id,id,holder_player_id,challenger_player_id,status,started_at,match_mode').eq('status','in_progress');
  const breaks=db.from('d12_turn_holder_breaks').select('id,table_id,player_id,status,started_at,ready_at').in('status',['break','ready']).order('started_at');
  const [{data:p},{data:t},{data:s},{data:ns},matchResult,{data:allTables},{data:states},{data:allQueue},{data:moveReqs},{data:transferReqs},breakResult,{data:challenges}]=await Promise.all([
    db.from('d12_turn_players').select('id,full_name,member_id,photo_data,player_code,phone').eq('id',playerId).single(),
    db.from('cue_tables').select('id,table_name').eq('id',tableId).single(),
    db.from('d12_turn_table_state').select('*').eq('table_id',tableId).single(),
    db.from('d12_turn_notifications').select('id,kind,message,created_at,acknowledged_at').eq('player_id',playerId).order('created_at',{ascending:false}).limit(20),
    overview?matches:matches.eq('table_id',tableId),
    db.from('cue_tables').select('id,table_name,status').order('table_name'),
    db.from('d12_turn_table_state').select('table_id,operational_status,avg_match_minutes'),
    db.from('d12_turn_queue').select('id,player_id,table_id,status,priority,joined_at,payment_status').in('status',['awaiting_payment','queued','called']),
    db.from('d12_turn_move_requests').select('*').eq('target_player_id',playerId).eq('status','pending').order('requested_at',{ascending:false}),
    db.from('d12_turn_player_transfer_requests').select('*').eq('player_id',playerId).in('status',['pending','approved','declined']).order('requested_at',{ascending:false}).limit(10),
    overview?breaks:breaks.eq('table_id',tableId),
    db.from('d12_turn_challenges').select('*').or(`challenger_player_id.eq.${playerId},challenged_player_id.eq.${playerId}`).order('created_at',{ascending:false}).limit(20)
  ]);
  const currentMatches=(matchResult.data||[]).filter((x:any)=>x.table_id===tableId);
  const holderBreaks=(breakResult.data||[]).filter((x:any)=>x.table_id===tableId);
  // Preserve the original single-table match shape and ambiguous-match behavior.
  const m=currentMatches.length===1?(({table_id,...row}:any)=>row)(currentMatches[0]):null;
  let pos=null,wait=0;if(q){const eligible=(allQueue||[]).filter((x:any)=>x.table_id===tableId&&x.payment_status!=='pending').sort((a:any,b:any)=>(a.priority-b.priority)||(new Date(a.joined_at).getTime()-new Date(b.joined_at).getTime()));const idx=eligible.findIndex((x:any)=>x.id===q.id);pos=idx>=0?idx+1:null;wait=pos?Math.max(0,(pos-1)*Number(s?.avg_match_minutes||12)):0}
  let label='SESSION COMPLETE';if(s?.break_owner_player_id===playerId&&s?.holder_mode==='break')label='TABLE HOLDER ON BREAK';else if(s?.break_owner_player_id===playerId&&s?.holder_mode==='ready')label='TABLE HOLDER READY';else if(s?.holder_player_id===playerId)label=m?'PLAYING NOW · TABLE HOLDER':'TABLE HOLDER · WAITING FOR CHALLENGER';else if(m&&(m.holder_player_id===playerId||m.challenger_player_id===playerId))label='PLAYING NOW';else if(q?.status==='called')label='REPORT TO TABLE NOW';else if(q?.status==='awaiting_payment')label='PAYMENT REQUIRED';else if(q?.status==='queued')label=pos?`YOU ARE NUMBER ${pos} IN THE QUEUE`:'IN QUEUE';else if(q?.status==='active')label='PLAYING NOW';
  const other=(allTables||[]).filter((x:any)=>x.id!==tableId).map((tt:any)=>{const st=(states||[]).find((x:any)=>x.table_id===tt.id);const count=(allQueue||[]).filter((x:any)=>x.table_id===tt.id&&x.payment_status!=='pending').length;return {id:tt.id,table_name:tt.table_name,operational_status:st?.operational_status||'open',queue_count:count,estimated_wait_minutes:Math.round(count*Number(st?.avg_match_minutes||12))}});
  const reqs=[];for(const r of (moveReqs||[])){const {data:rp}=await db.from('d12_turn_players').select('full_name,photo_data').eq('id',r.requester_player_id).single();reqs.push({...r,requester_name:rp?.full_name||'Player',requester_photo:rp?.photo_data||null})}
  const holderIds=[...new Set([s?.holder_player_id,...(holderBreaks||[]).map((x:any)=>x.player_id)].filter(Boolean))];
  const challengeIds=[...new Set((challenges||[]).flatMap((x:any)=>[x.challenger_player_id,x.challenged_player_id]).filter(Boolean))];
  const personIds=[...new Set([...holderIds,...challengeIds])];
  const people=personIds.length?await db.from('d12_turn_players').select('id,full_name,photo_data').in('id',personIds):{data:[]};
  const personMap=Object.fromEntries((people.data||[]).map((x:any)=>[x.id,x]));
  const tableHolders=[
    ...(s?.holder_player_id?[{player_id:s.holder_player_id,status:'active',started_at:null,ready_at:null}]:[]),
    ...(holderBreaks||[]).map((x:any)=>({player_id:x.player_id,status:x.status,started_at:x.started_at,ready_at:x.ready_at}))
  ].map((x:any)=>({...x,full_name:personMap[x.player_id]?.full_name||'Player',photo_data:personMap[x.player_id]?.photo_data||null}));
  const challengeRows=(challenges||[]).map((x:any)=>({...x,
    challenger:{id:x.challenger_player_id,full_name:personMap[x.challenger_player_id]?.full_name||'Player',photo_data:personMap[x.challenger_player_id]?.photo_data||null},
    challenged:{id:x.challenged_player_id,full_name:personMap[x.challenged_player_id]?.full_name||'Player',photo_data:personMap[x.challenged_player_id]?.photo_data||null}
  }));
  // v1.7.13: presentation-only lists from the queue snapshot already read above.
  // Do not change position calculation, transfer approval or other action behavior.
  let tableQueues;
  if(action==='ticket_status'){
    const visible=(allTables||[]).filter((tt:any)=>tt.id===tableId||
      (states||[]).some((st:any)=>st.table_id===tt.id&&st.operational_status==='open'));
    const visibleIds=new Set(visible.map((t:any)=>t.id));
    const live=(matchResult.data||[]).filter((x:any)=>visibleIds.has(x.table_id));
    const resting=(breakResult.data||[]).filter((x:any)=>visibleIds.has(x.table_id));
    const waiting=(allQueue||[]).filter((x:any)=>visibleIds.has(x.table_id)&&x.payment_status!=='pending');
    const ids=[...new Set([
      ...waiting.map((x:any)=>x.player_id),
      ...live.flatMap((x:any)=>[x.holder_player_id,x.challenger_player_id]),
      ...resting.map((x:any)=>x.player_id)
    ].filter(Boolean))];
    const names=ids.length?await db.from('d12_turn_players').select('id,full_name').in('id',ids):{data:[],error:null};
    if(names.error)throw new Error(names.error.message);
    const nameMap=new Map((names.data||[]).map((x:any)=>[x.id,x.full_name]));
    const named=(id:string)=>({player_id:id,full_name:nameMap.get(id)||'Player'});
    tableQueues=visible.map((tt:any)=>{
      const games=live.filter((x:any)=>x.table_id===tt.id);
      const game=games[0];
      const playing=new Set(games.flatMap((x:any)=>[x.holder_player_id,x.challenger_player_id]));
      return {
        table_id:tt.id,
        live_match:matchResult.error||games.length>1?undefined:game?{
          holder:named(game.holder_player_id),challenger:named(game.challenger_player_id)
        }:null,
        holders_on_break:breakResult.error?undefined:resting.filter((x:any)=>x.table_id===tt.id&&!playing.has(x.player_id))
          .map((x:any)=>({...named(x.player_id),status:x.status})),
        players:waiting.filter((x:any)=>x.table_id===tt.id)
          .sort((a:any,b:any)=>(a.priority-b.priority)||(new Date(a.joined_at).getTime()-new Date(b.joined_at).getTime()))
          .map((x:any,i:number)=>({...named(x.player_id),position:i+1,status:x.status}))
      };
    });
  }
  return {...(tableQueues?{table_queues:tableQueues}:{}),player:{id:p.id,full_name:p.full_name,member:!!p.member_id,photo_data:p.photo_data||null,player_code:p.player_code,phone:p.phone},table:t,queue:{id:q?.id||origin.id,status:q?.status||origin.status,source:q?.source||null,payment_status:q?.payment_status||null,joined_at:q?.joined_at||origin.joined_at,position:pos,estimated_wait_minutes:Math.round(wait),label,followed_from_original:q?q.id!==origin.id:false},table_state:s,table_holders:tableHolders,match:m,notifications:ns||[],other_tables_summary:other,move_requests:reqs,transfer_requests:transferReqs||[],challenges:challengeRows};
}
export default {fetch:withSupabase({auth:'none'},async(req,ctx)=>{try{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});if(req.method==='GET')return new Response('D12 PLAYER TICKET API V1.6.1 OK',{headers:{...cors,'Content-Type':'text/plain','Cache-Control':'no-store'}});if(req.method!=='POST')return json({ok:false,error:'Method not allowed'},405);
  const body=await req.json().catch(()=>({})),action=clean(body.action,50),ticket=clean(body.ticket,120),db=ctx.supabaseAdmin;if(!ticket)return json({ok:false,error:'Player ticket is required'},400);const d=await resolveTicket(db,ticket,action);if(!d)return json({ok:false,error:'Player ticket not found'},404);
  if(action==='ticket_status')return json({ok:true,...d});

  if(action==='challenge_players'){
    const set=await db.from('d12_turn_settings').select('challenge_fees').eq('id',1).single();if(set.error)throw new Error(set.error.message);
    const pr=await db.from('d12_turn_players').select('id,full_name,photo_data').is('archived_at',null).neq('id',d.player.id).order('full_name').limit(1000);if(pr.error)throw new Error(pr.error.message);
    const tr=await db.from('cue_tables').select('id,table_name').order('table_name');if(tr.error)throw new Error(tr.error.message);
    return json({ok:true,players:pr.data||[],tables:tr.data||[],challenge_fees:set.data?.challenge_fees||{}});
  }
  if(action==='challenge_create'){
    const opponent=clean(body.challenged_player_id,80),tableId=clean(body.table_id,80),date=clean(body.challenge_date,10),race=Math.trunc(Number(body.race_to||0));
    const allowed=[3,5,7,9,11,15,17,21],today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    if(!opponent||opponent===d.player.id)return json({ok:false,error:'Choose another registered player to challenge.'},400);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<today)return json({ok:false,error:'Challenge date cannot be in the past.'},400);
    if(!allowed.includes(race))return json({ok:false,error:'Choose a valid Race To value.'},400);
    const [opp,table,set]=await Promise.all([
      db.from('d12_turn_players').select('id,full_name').eq('id',opponent).is('archived_at',null).maybeSingle(),
      db.from('cue_tables').select('id,table_name').eq('id',tableId).maybeSingle(),
      db.from('d12_turn_settings').select('challenge_fees').eq('id',1).single()
    ]);
    if(!opp.data)return json({ok:false,error:'Selected player is not available.'},404);if(!table.data)return json({ok:false,error:'Selected table is not available.'},404);
    const fee=Number(set.data?.challenge_fees?.[String(race)]||0);if(!Number.isFinite(fee)||fee<0)return json({ok:false,error:'Challenge fee is not configured.'},400);
    const cr=await db.from('d12_turn_challenges').insert({challenger_player_id:d.player.id,challenged_player_id:opponent,challenge_date:date,table_id:tableId,race_to:race,fee_amount:fee}).select().single();if(cr.error)throw new Error(cr.error.message);
    await db.from('d12_turn_notifications').insert([{player_id:opponent,kind:'challenge',message:`${d.player.full_name} challenged you to Race to ${race} on ${date}. Open Challenge a Player to approve or decline.`},{player_id:d.player.id,kind:'challenge',message:`Challenge sent to ${opp.data.full_name}. Opponent approval and payment are required before Admin approval.`}]);
    return json({ok:true,challenge:cr.data,message:'Challenge sent. Waiting for the other player to approve.'});
  }
  if(action==='challenge_respond'){
    const id=clean(body.challenge_id,80),approve=!!body.approve;
    const cr=await db.from('d12_turn_challenges').select('*').eq('id',id).eq('challenged_player_id',d.player.id).maybeSingle();
    if(!cr.data)return json({ok:false,error:'Incoming challenge not found.'},404);
    if(cr.data.challenged_response!=='pending')return json({ok:false,error:'You have already responded to this challenge.'},409);
    const status=approve?(cr.data.payment_status==='paid'?'pending_admin':'awaiting_payment'):'declined';
    const up=await db.from('d12_turn_challenges').update({challenged_response:approve?'approved':'declined',challenged_responded_at:new Date().toISOString(),status,updated_at:new Date().toISOString()}).eq('id',id).select().single();if(up.error)throw new Error(up.error.message);
    await db.from('d12_turn_notifications').insert({player_id:cr.data.challenger_player_id,kind:'challenge',message:approve?`${d.player.full_name} accepted your challenge. Payment and Admin approval are next.`:`${d.player.full_name} declined your challenge.`});
    return json({ok:true,challenge:up.data,message:approve?'Challenge accepted. Waiting for payment and Admin approval.':'Challenge declined.'});
  }
  if(action==='ack_notification'){const id=clean(body.notification_id,80);if(!id)return json({ok:false,error:'Notification is required'},400);await db.from('d12_turn_notifications').update({acknowledged_at:new Date().toISOString()}).eq('id',id).eq('player_id',d.player.id);return json({ok:true})}
  if(action==='respond_move'){const id=clean(body.request_id,80),approve=!!body.approve;if(!id)return json({ok:false,error:'Move request is required'},400);const r=await db.rpc('d12_turn_resolve_move_request',{p_request_id:id,p_target_player_id:d.player.id,p_approve:approve});if(r.error)return json({ok:false,error:r.error.message},400);const {data:mr}=await db.from('d12_turn_move_requests').select('*').eq('id',id).single();await db.from('d12_turn_notifications').insert([{player_id:mr.requester_player_id,queue_entry_id:mr.requester_queue_id,kind:'move_response',message:approve?'Queue exchange approved. Your position has been updated.':'Queue exchange declined. Your position stays unchanged.'},{player_id:mr.target_player_id,queue_entry_id:mr.target_queue_id,kind:'move_response',message:approve?'You approved the queue exchange. Positions have been updated.':'You declined the queue exchange.'}]);return json({ok:true,result:r.data})}
  if(action==='leave_arena'){
    const qid=d.queue?.id;const {data:q}=await db.from('d12_turn_queue').select('*').eq('id',qid).maybeSingle();if(!q||!['queued','called','active','awaiting_payment'].includes(q.status))return json({ok:false,error:'You do not have an active arena position to leave.'},400);if(d.match&&(d.match.holder_player_id===d.player.id||d.match.challenger_player_id===d.player.id))return json({ok:false,error:'You are currently in a live match. Finish the match before leaving the arena.'},409);
    await db.from('d12_turn_queue').update({status:'cancelled',finished_at:new Date().toISOString(),note:'Player left arena from Player Portal',updated_at:new Date().toISOString()}).eq('id',qid);
    if(d.table_state?.holder_player_id===d.player.id||d.table_state?.break_owner_player_id===d.player.id)await db.from('d12_turn_table_state').update({holder_player_id:null,break_owner_player_id:null,holder_mode:'active',holder_ready_at:null,break_started_at:null,activity_status:'waiting',last_activity_at:new Date().toISOString()}).eq('table_id',d.table.id);
    await db.from('d12_turn_player_transfer_requests').update({status:'cancelled',resolved_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('player_id',d.player.id).eq('status','pending');return json({ok:true,message:'You have left the arena and your active queue position has been closed.'})
  }
  if(action==='request_table_transfer'){
    const target=clean(body.target_table_id,80),q=d.queue;if(!q||!['queued','called'].includes(q.status))return json({ok:false,error:'You can move tables only while waiting in a queue.'},400);if(!target||target===d.table.id)return json({ok:false,error:'Choose a different table.'},400);const targetSummary=(d.other_tables_summary||[]).find((x:any)=>x.id===target);if(!targetSummary||targetSummary.operational_status!=='open')return json({ok:false,error:'Selected table is not open.'},400);const sourceRack=await rackForTable(db,d.table.id),targetRack=await rackForTable(db,target);if(!sourceRack||!targetRack)return json({ok:false,error:'Both tables must have active Rackmasters assigned on the current shift before a move can be requested.'},400);const r=await db.from('d12_turn_player_transfer_requests').insert({player_id:d.player.id,queue_entry_id:q.id,from_table_id:d.table.id,to_table_id:target,source_rackmaster_staff_id:sourceRack,target_rackmaster_staff_id:targetRack}).select().single();if(r.error)return json({ok:false,error:r.error.code==='23505'?'You already have a pending table move request.':r.error.message},400);await db.from('d12_turn_notifications').insert({player_id:d.player.id,queue_entry_id:q.id,kind:'transfer_requested',message:'Table move requested. Your current Rackmaster must approve your exit and the incoming Rackmaster must approve your entry. You remain in your current queue until both approve.'});return json({ok:true,request:r.data,message:'Move request sent to both Rackmasters. You will remain in your current queue until both approvals are complete.'})
  }
  return json({ok:false,error:'Unknown action'},400);
}catch(e){console.error('d12-player-ticket-v1.6.1',e);return json({ok:false,error:e instanceof Error?e.message:'Unexpected server error'},500)}})};
