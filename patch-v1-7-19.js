// D12 PLAYERS TURN v1.7.19 — BNR/TR timeline, multiple holder breaks, named approvals
// Additive UI layer only. Existing revision, response and optimistic match protocols stay in place.

// ---------- PLAYER PORTAL: BNR / TR TAB + TIMESTAMP HISTORY ----------
const v1719PortalButtonsBase=v172PortalButtons;
v172PortalButtons=function(){
  const html=v1719PortalButtonsBase();
  const button='<button class="v172-player-launch glass v1719-run-tab" onclick="openRunHistory1719()"><i>◎</i><span><small>ACHIEVEMENTS & TIMESTAMPS</small><b>B&R / Table Run</b></span><em>›</em></button>';
  return html.replace('</section>',button+'</section>');
};

function v1719NigeriaStamp(v){
  if(!v)return '—';
  try{return new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true}).format(new Date(v))}
  catch{return String(v)}
}
function v1719AchievementRows(items){
  if(!items?.length)return '<div class="empty">No Break & Run or Table Run achievement is recorded for this date.</div>';
  return '<div class="v1719-achievement-list">'+items.map(x=>{
    const br=x.achievement==='BNR';
    return '<article class="v1719-achievement-row '+(br?'bnr':'tr')+'"><span class="v1719-achievement-icon">'+(br?'B&R':'TR')+'</span><div class="grow"><b>'+(br?'Break & Run':'Table Run')+'</b><small>'+esc(x.table_name||'Table')+' · vs '+esc(x.opponent_name||'Player')+'</small><time>'+esc(v1719NigeriaStamp(x.recorded_at))+'</time></div><strong>×'+Number(x.count||1)+'</strong></article>';
  }).join('')+'</div>';
}
async function loadRunHistory1719(){
  const host=$('#v1719RunHistory'),date=$('#v1719RunDate')?.value;if(!host||!date)return;
  host.className='empty';host.textContent='Loading B&R / Table Run history…';
  try{
    const r=await v174Api('performance_history',{from:date,to:date,period:'day'}),d=r.days?.[0]||{};
    if(!host.isConnected)return;
    host.className='';
    host.innerHTML='<div class="v1719-run-kpis"><article><b>'+Number(d.break_and_runs||0)+'</b><span>Break & Runs</span></article><article><b>'+Number(d.table_runs||0)+'</b><span>Table Runs</span></article><article><b>'+Number(d.wins||0)+'</b><span>Wins</span></article><article><b>'+Number(d.played||0)+'</b><span>Frames</span></article></div>'+v1719AchievementRows(r.achievements||[]);
  }catch(e){host.textContent=e.message}
}
function openRunHistory1719(){
  const today=v174Day(),min=v174Shift(today,-365);
  openModal('<div class="modal-head"><div><div class="eyebrow">PLAYER ACHIEVEMENTS</div><h2>Break & Run / Table Run</h2><p class="muted">Select a D12 playing day to view every recorded B&R and Table Run with its Nigeria-time timestamp.</p></div><button class="icon-btn" onclick="closeModal()">×</button></div><div class="v1719-run-controls"><label>DATE<input id="v1719RunDate" type="date" min="'+min+'" max="'+today+'" value="'+today+'" onchange="loadRunHistory1719()"></label><button class="btn primary" onclick="loadRunHistory1719()">View History</button></div><div id="v1719RunHistory" class="empty">Loading achievement history…</div>');
  return loadRunHistory1719();
}

const v1719ReportHTMLBase=v174ReportHTML;
v174ReportHTML=function(r){
  let html=v1719ReportHTMLBase(r);
  const achievements=r.achievements||[];
  const timeline='<section class="v1719-report-achievements"><div class="v1719-report-ach-head"><div><small>BNR / TR ACHIEVEMENT TIMELINE</small><h3>Recorded Run Achievements</h3></div><span>'+achievements.length+' RECORD'+(achievements.length===1?'':'S')+'</span></div>'+(achievements.length?'<table><thead><tr><th>Date & Time</th><th>Achievement</th><th>Table</th><th>Opponent</th></tr></thead><tbody>'+achievements.map(x=>'<tr><td>'+esc(v1719NigeriaStamp(x.recorded_at))+'</td><td><b>'+(x.achievement==='BNR'?'Break & Run':'Table Run')+'</b></td><td>'+esc(x.table_name||'—')+'</td><td>'+esc(x.opponent_name||'—')+'</td></tr>').join('')+'</tbody></table>':'<div class="empty">No B&R or Table Run achievements in this selected period.</div>')+'</section>';
  const footer=v175BrandFooter();
  return html.replace(footer,timeline+footer);
};

// ---------- MULTIPLE TABLE-HOLDER BREAKS ----------
function v1719Breaks(tableId){
  return (data?.holder_breaks||[]).filter(b=>b.table_id===tableId&&['break','ready'].includes(b.status)).sort((a,b)=>new Date(a.started_at||0)-new Date(b.started_at||0));
}
function v1719ApplyBreakState(tableId,state){
  if(!state)return;
  const st=v1712State(tableId);if(st)Object.assign(st,state);
}
function v1719ReplaceBreak(tempId,row){
  if(!data.holder_breaks)data.holder_breaks=[];
  const i=data.holder_breaks.findIndex(x=>x.id===tempId);
  if(i>=0)data.holder_breaks[i]=row;
  else if(row&&!data.holder_breaks.some(x=>x.id===row.id))data.holder_breaks.push(row);
}
function v1719RemoveBreak(id,status='cancelled'){
  const b=(data?.holder_breaks||[]).find(x=>x.id===id);if(b){b.status=status;b.ended_at=v1712Now()}
}
function v1719SyncLocalState(tableId){
  const st=v1712State(tableId);if(!st)return;
  const list=v1719Breaks(tableId),ready=list.filter(x=>x.status==='ready').sort((a,b)=>new Date(a.ready_at||a.started_at)-new Date(b.ready_at||b.started_at));
  if(!list.length){
    st.break_owner_player_id=null;st.holder_mode='active';st.break_started_at=null;st.holder_ready_at=null;st.break_initial_match_done=false;
    if(!st.current_match_id)st.activity_status='waiting';
  }else{
    st.break_owner_player_id=list[0].player_id;st.break_started_at=list[0].started_at;
    st.holder_mode=ready.length?'ready':'break';st.holder_ready_at=ready[0]?.ready_at||null;
    if(!st.current_match_id)st.activity_status=ready.length?'holder_ready':'holder_break';
  }
}
async function addHolderBreak1719(tableId){
  const key='breakadd:'+tableId;if(v1712Busy.has(key))return;
  const st=v1712State(tableId);if(!st)return toast('Table state unavailable.');
  if(st.current_match_id)return toast('Finish the current match before adding a holder break.');
  if(!st.holder_player_id)return toast('There is no current table holder to place on break.');
  const snap=v1712Snap(['holder_breaks','table_states']),holder=st.holder_player_id,temp='optimistic-break-'+Date.now(),now=v1712Now();
  try{
    v1712Busy.add(key);
    data.holder_breaks=[...(data.holder_breaks||[]),{id:temp,table_id:tableId,player_id:holder,status:'break',started_at:now,__optimistic:true}];
    st.holder_player_id=null;st.break_initial_match_done=false;st.last_activity_at=now;v1719SyncLocalState(tableId);v1712Render();toast('Table holder placed on break — confirming…');
    const j=await turn('add_holder_break',{table_id:tableId});
    if(j.break_entry)v1719ReplaceBreak(temp,j.break_entry);v1719ApplyBreakState(tableId,j.state);v1712Render();toast('Table holder break added.');
  }catch(e){v1712Restore(snap);toast(e.message)}
  finally{v1712Busy.delete(key)}
}
async function setHolderBreakReady1719(id,ready){
  const b=(data?.holder_breaks||[]).find(x=>x.id===id);if(!b)return toast('Holder break unavailable.');
  const key='breakready:'+id;if(v1712Busy.has(key))return;const snap=v1712Snap(['holder_breaks','table_states']);
  try{
    v1712Busy.add(key);b.status=ready?'ready':'break';b.ready_at=ready?v1712Now():null;v1719SyncLocalState(b.table_id);v1712Render();toast(ready?'Holder marked ready — confirming…':'Holder returned to break — confirming…');
    const j=await turn('set_holder_break_ready',{break_id:id,ready});
    if(j.break_entry)v1719ReplaceBreak(id,j.break_entry);v1719ApplyBreakState(b.table_id,j.state);v1712Render();toast(ready?'Holder is ready to return.':'Holder remains on break.');
  }catch(e){v1712Restore(snap);toast(e.message)}
  finally{v1712Busy.delete(key)}
}
async function exitHolderBreak1719(id){
  const b=(data?.holder_breaks||[]).find(x=>x.id===id);if(!b)return;
  const p=player(b.player_id);if(!confirm('Exit '+(p?.full_name||'this holder')+' from the arena?'))return;
  const key='breakexit:'+id;if(v1712Busy.has(key))return;const snap=v1712Snap(['holder_breaks','table_states']);
  try{
    v1712Busy.add(key);v1719RemoveBreak(id,'exited');v1719SyncLocalState(b.table_id);v1712Render();toast('Holder removed from arena — confirming…');
    const j=await turn('holder_break_exit',{break_id:id});if(j.break_entry)v1719ReplaceBreak(id,j.break_entry);v1719ApplyBreakState(b.table_id,j.state);v1712Render();toast('Holder exited the arena.');
  }catch(e){v1712Restore(snap);toast(e.message)}
  finally{v1712Busy.delete(key)}
}
function openHolderBreakSwitch1719(id){
  const b=(data?.holder_breaks||[]).find(x=>x.id===id);if(!b)return toast('Holder break unavailable.');
  const p=player(b.player_id),targets=(data?.all_table_summaries||[]).filter(t=>t.id!==b.table_id&&t.operational_status==='open');
  if(!targets.length)return toast('No other open table is available.');
  openModal('<div class="modal-head"><div><div class="eyebrow">SWITCH TABLE · HOLDER BREAK</div><h2>'+esc(p?.full_name||'Player')+'</h2><p class="muted">The player will leave this holder-break list and join the end of the selected table queue.</p></div><button class="icon-btn" onclick="closeModal()">×</button></div><div class="field"><label>DESTINATION TABLE</label><select id="v1719BreakTarget">'+targets.map(t=>'<option value="'+t.id+'">'+esc(t.table_name)+' · '+Number(t.queue_count||0)+' waiting · ~'+Number(t.estimated_wait_minutes||0)+' min</option>').join('')+'</select></div><button class="btn primary block" onclick="switchHolderBreak1719(\''+id+'\')">Switch Table</button>');
}
async function switchHolderBreak1719(id){
  const b=(data?.holder_breaks||[]).find(x=>x.id===id),target=$('#v1719BreakTarget')?.value;if(!b||!target)return toast('Choose a destination table.');
  const key='breakswitch:'+id;if(v1712Busy.has(key))return;const snap=v1712Snap(['holder_breaks','table_states','queue','all_table_summaries']),temp='optimistic-break-queue-'+Date.now(),visible=(data?.tables||[]).some(t=>t.id===target);
  try{
    v1712Busy.add(key);v1719RemoveBreak(id,'switched');v1719SyncLocalState(b.table_id);
    if(visible)data.queue=[...(data.queue||[]),{id:temp,player_id:b.player_id,table_id:target,source:'admin',status:'queued',payment_status:'cleared',priority:v1712EndPriority(target),joined_at:v1712Now(),__optimistic:true}];
    v1712AdjustSummary(target,1);closeModal();v1712Render();toast('Player switched to new table — confirming…');
    const j=await turn('holder_break_switch',{break_id:id,target_table_id:target});
    if(j.break_entry)v1719ReplaceBreak(id,j.break_entry);
    if(visible&&j.queue_entry)data.queue=(data.queue||[]).map(q=>q.id===temp?j.queue_entry:q);
    v1719ApplyBreakState(b.table_id,j.state);v1712Render();toast('Player placed last in the destination queue.');
  }catch(e){v1712Restore(snap);toast(e.message)}
  finally{v1712Busy.delete(key)}
}
function v1719BreakList(tableId){
  const rows=v1719Breaks(tableId);if(!rows.length)return '';
  return '<section class="v1719-break-list"><div class="v1719-break-title"><div><small>TABLE HOLDER BREAKS</small><b>'+rows.length+' holder'+(rows.length===1?'':'s')+' currently away</b></div><span>'+rows.filter(x=>x.status==='ready').length+' READY</span></div>'+rows.map((b,i)=>{
    const p=player(b.player_id),ready=b.status==='ready';
    return '<article class="v1719-break-row '+(ready?'ready':'')+'">'+avatar(p,'sm')+'<div class="grow"><b>'+esc(p?.full_name||'Player')+'</b><small>Break #'+(i+1)+' · '+(ready?'READY TO RETURN':'ON BREAK')+' · '+esc(v1719NigeriaStamp(b.started_at))+'</small></div><div class="v1719-break-actions"><button class="btn small '+(ready?'warn':'good')+'" onclick="setHolderBreakReady1719(\''+b.id+'\','+(!ready)+')">'+(ready?'Back to Break':'✓ Ready')+'</button><button class="btn small" onclick="openHolderBreakSwitch1719(\''+b.id+'\')">⇄ Switch Table</button><button class="btn small danger" onclick="exitHolderBreak1719(\''+b.id+'\')">↗ Exit Arena</button></div></article>';
  }).join('')+'</section>';
}
holderDisplay=function(tableId){
  const st=state(tableId),id=st.holder_player_id,p=player(id),breaks=v1719Breaks(tableId);
  if(!id)return '<div class="holder v1719-holder-empty"><div class="avatar lg placeholder">–</div><div class="grow"><span>CURRENT TABLE HOLDER</span><b>'+(breaks.length?'Awaiting break sequence':'None yet')+'</b></div></div>';
  return '<div class="holder">'+avatar(p,'lg')+'<div class="grow"><span>CURRENT TABLE HOLDER</span><b>'+esc(p.full_name)+'</b>'+(breaks.length?'<small>'+breaks.length+' other holder'+(breaks.length===1?'':'s')+' on break</small>':'')+'</div><button class="holder-break" '+(st.current_match_id?'disabled':'')+' onclick="addHolderBreak1719(\''+tableId+'\')"><i></i>⏸ Add Holder Break</button></div>';
};
breakPair=function(tableId){
  const st=state(tableId),breaks=v1719Breaks(tableId);if(!breaks.length||st.current_match_id)return '';
  const ready=breaks.filter(x=>x.status==='ready').sort((a,b)=>new Date(a.ready_at||a.started_at)-new Date(b.ready_at||b.started_at))[0];
  if(ready){
    const p=player(ready.player_id);
    return '<div class="break-pair v1719-return-ready"><span>HOLDER RETURN READY</span><b>'+esc(p?.full_name||'Player')+'</b><strong>NEXT OPPONENT</strong></div>';
  }
  if(!st.holder_player_id&&!st.break_initial_match_done){
    const q=waiting(tableId).filter(x=>x.payment_status!=='pending').slice(0,2);
    if(q.length<2)return '<div class="break-pair warnbox">Holder break active · waiting for 2 cleared players.</div>';
    return '<div class="break-pair"><span>OPENING BREAK MATCH READY</span><b>'+esc(player(q[0].player_id).full_name)+'</b><strong>VS</strong><b>'+esc(player(q[1].player_id).full_name)+'</b></div>';
  }
  return '<div class="break-pair v1719-break-active"><span>MULTI-HOLDER BREAK ACTIVE</span><b>'+breaks.length+' holder'+(breaks.length===1?'':'s')+' away</b><strong>Winner-stays sequence continues</strong></div>';
};

rackTable=function(t){
  const st=state(t.id),m=currentMatch(t.id),q=waiting(t.id);
  return '<section class="card glass rack-card"><div class="table-head"><div><div class="eyebrow">'+esc(st.activity_status.replaceAll('_',' '))+'</div><h2>'+esc(t.table_name)+'</h2></div><span class="status-light '+st.operational_status+'">'+st.operational_status+'</span></div>'+
  holderDisplay(t.id)+v1719BreakList(t.id)+breakPair(t.id)+
  (m?'<div class="match-box"><span>LIVE MATCH '+(m.match_mode!=='normal'?'· '+esc(m.match_mode.replaceAll('_',' ')):'')+'</span><div class="versus">'+avatar(player(m.holder_player_id),'md')+'<b>'+esc(player(m.holder_player_id).full_name)+'</b><strong>VS</strong>'+avatar(player(m.challenger_player_id),'md')+'<b>'+esc(player(m.challenger_player_id).full_name)+'</b></div><button class="btn primary block" onclick="openFinishMatch(\''+m.id+'\')">Finish Match / Record Result</button></div>':
  '<button class="btn primary block" onclick="startNext(\''+t.id+'\')">▶ Start Next Match</button>')+
  '<div class="queue-list"><div class="queue-title"><b>QUEUE</b><span>'+q.length+' waiting · ~'+waitMin(t.id)+' min</span></div>'+
  (q.length?q.map((x,i)=>queueRow(x,i,t.id)).join(''):'<div class="empty">No players waiting.</div>')+'</div>'+
  '<div class="row wrap table-tools"><button class="btn small" onclick="setTableStatus(\''+t.id+'\',\'open\')">Open</button><button class="btn small" onclick="setTableStatus(\''+t.id+'\',\'paused\')">Pause</button>'+(role==='admin'?'<button class="btn small danger" onclick="resetTable(\''+t.id+'\')">Reset</button>':'')+'</div></section>';
};

// ---------- APPROVAL LABELS: ALWAYS SHOW THE APPROVING PERSON ----------
function v1719ApprovalLabel(){
  if(role==='admin')return 'APPROVED BY ADMIN';
  const name=String(data?.actor?.name||'RACKMASTER').trim().toUpperCase();
  return 'APPROVED BY RACKMASTER '+name;
}
payBadge=function(q){
  if(q.payment_status==='pending')return '<span class="pill pending">PAYMENT</span>';
  if(q.source==='membership')return '<span class="pill good">MEMBER</span>';
  if(q.source==='appeal')return '<span class="pill warn">APPEAL</span>';
  if(q.clearance_label)return '<span class="pill cleared v1719-clearance">'+esc(q.clearance_label)+'</span>';
  return '<span class="pill cleared">CLEARED</span>';
};
resolveCheckin161=async function(id,approve){
  const key='checkin:'+id;if(v1712Busy.has(key))return;
  const req=(data.checkin_requests||[]).find(x=>x.id===id);if(!req)return toast('Pending check-in request not found.');
  const snap=v1712Snap(['checkin_requests','queue','all_table_summaries']);let tempId=null;
  try{
    v1712Busy.add(key);req.status=approve?'approved':'declined';req.resolved_at=v1712Now();
    if(approve){
      tempId='optimistic-checkin-'+Date.now();
      data.queue=[...(data.queue||[]),{id:tempId,player_id:req.player_id,table_id:req.table_id,source:'daily',status:'queued',payment_status:'cleared',priority:v1712EndPriority(req.table_id),joined_at:v1712Now(),clearance_label:v1719ApprovalLabel(),__optimistic:true}];
      v1712AdjustSummary(req.table_id,1);
    }
    v1712Render();toast(approve?'Player approved and added to queue — confirming…':'Check-in declined — confirming…');
    const j=await v161('resolve_checkin',{request_id:id,approve});
    if(approve&&j.queue&&tempId)data.queue=(data.queue||[]).map(q=>q.id===tempId?j.queue:q);
    toast(j.message||'Check-in updated');v1712Render();
  }catch(e){v1712Restore(snap);toast(e.message)}
  finally{v1712Busy.delete(key)}
};


printReport174=function(){
  if(!v174Report)return;
  const win=window.open('','_blank');if(!win)return toast('Allow popups to print.');
  const styles=['./patch-v1-7-15.css','./patch-v1-7-18.css','./patch-v1-7-19.css'].map(x=>'<link rel="stylesheet" href="'+new URL(x,location.href).href+'">').join('');
  win.document.write('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>D12 Performance Report</title>'+styles+'</head><body>'+v174ReportHTML(v174Report)+'</body></html>');
  win.document.close();win.addEventListener('load',()=>win.print(),{once:true});
};
