// D12 PLAYERS TURN v1.7.20 — holders, PPH, membership intelligence, challenge workflow

// ---------- CURRENT TABLE HOLDERS IN PLAYER PORTAL ----------
function v1720HolderPanel(){
  const d=v172PlayerData,rows=d?.table_holders||[];
  if(!d)return '';
  const cards=rows.length?rows.map((h,i)=>{
    const p={full_name:h.full_name,photo_data:h.photo_data};
    const label=h.status==='active'?'CURRENT HOLDER':h.status==='ready'?'READY TO RETURN':'ON HOLDER BREAK';
    return '<article class="v1720-holder-card '+esc(h.status||'')+'">'+avatar(p,'md')+'<div class="grow"><b>'+esc(h.full_name||'Player')+'</b><small>'+label+(h.started_at?' · '+esc(v1719NigeriaStamp(h.started_at)):'')+'</small></div><span>#'+(i+1)+'</span></article>';
  }).join(''):'<div class="empty compact-empty">No table holder is currently recorded for this table.</div>';
  return '<section class="v172-subpanel glass v1720-holder-panel"><div class="row split"><div><div class="eyebrow">TABLE HOLDERS · '+esc(d.table?.table_name||'TABLE')+'</div><b>Current holder & holders on break</b></div><span class="pill">'+rows.length+'</span></div><div class="v1720-holder-list">'+cards+'</div></section>';
}
function v1720InjectHolders(){
  if(!v172PlayerData||!$('#modalCard'))return;
  const old=$('#modalCard .v1720-holder-panel');if(old)old.remove();
  const actions=$('#modalCard .v172-turn-actions');
  if(actions)actions.insertAdjacentHTML('beforebegin',v1720HolderPanel());
}
const v1720MyTurnBase=openMyTurn172;
openMyTurn172=function(...args){const out=v1720MyTurnBase(...args);v1720InjectHolders();return out};
const v1720RenderPlayerBase=renderPlayer;
renderPlayer=function(d){const out=v1720RenderPlayerBase(d);if(v1711LiveDialog==='myturn')v1720InjectHolders();return out};

// ---------- BNR / TR RANGE HISTORY ----------
function v1720RunPeriodChanged(){
  const mode=$('#v1720RunMode')?.value||'day';
  $('#v1720RunReference')?.closest('label')?.classList.toggle('hidden',mode==='custom');
  $('#v1720RunCustom')?.classList.toggle('hidden',mode!=='custom');
}
function v1720RunRange(){
  const mode=$('#v1720RunMode')?.value||'day',today=v174Day(),ref=$('#v1720RunReference')?.value||today;
  if(mode==='custom'){
    const from=$('#v1720RunFrom')?.value,to=$('#v1720RunTo')?.value;
    if(!from||!to||from>to)throw new Error('Choose a valid date range.');
    return {from,to,period:'custom',label:from+' — '+to};
  }
  if(mode==='day')return {from:ref,to:ref,period:'day',label:ref};
  if(mode==='month'){
    const min=v174Shift(today,-365),raw=ref.slice(0,7)+'-01',from=raw<min?min:raw,d=new Date(ref.slice(0,7)+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);d.setUTCDate(0);
    const last=d.toISOString().slice(0,10),to=last>today?today:last;
    return {from,to,period:'month',label:ref.slice(0,7)};
  }
  const min=v174Shift(today,-365),year=ref.slice(0,4),raw=year+'-01-01',from=raw<min?min:raw,end=year+'-12-31',to=end>today?today:end;
  return {from,to,period:'year',label:year};
}
async function loadRunHistory1719(){
  const host=$('#v1719RunHistory');if(!host)return;
  let range;try{range=v1720RunRange()}catch(e){return toast(e.message)}
  host.className='empty';host.textContent='Loading B&R / Table Run history…';
  try{
    const r=await v174Api('performance_history',{from:range.from,to:range.to,period:range.period}),t=v174Totals(r);
    if(!host.isConnected)return;
    host.className='';
    host.innerHTML='<div class="v1720-range-title"><small>SELECTED PERIOD</small><b>'+esc(range.label)+'</b></div><div class="v1719-run-kpis"><article><b>'+Number(t.break_and_runs||0)+'</b><span>Break & Runs</span></article><article><b>'+Number(t.table_runs||0)+'</b><span>Table Runs</span></article><article><b>'+Number(t.wins||0)+'</b><span>Wins</span></article><article><b>'+Number(t.played||0)+'</b><span>Frames</span></article></div>'+v1719AchievementRows(r.achievements||[]);
  }catch(e){host.textContent=e.message}
}
openRunHistory1719=function(){
  const today=v174Day(),min=v174Shift(today,-365);
  openModal('<div class="modal-head"><div><div class="eyebrow">PLAYER ACHIEVEMENTS</div><h2>Break & Run / Table Run History</h2><p class="muted">Review BNR and Table Run totals by day, month, year or a custom period.</p></div><button class="icon-btn" onclick="closeModal()">×</button></div><div class="v1720-run-range"><label>PERIOD<select id="v1720RunMode" onchange="v1720RunPeriodChanged()"><option value="day">Day</option><option value="month">Month</option><option value="year">Year</option><option value="custom">Custom Range</option></select></label><label>REFERENCE DATE<input id="v1720RunReference" type="date" min="'+min+'" max="'+today+'" value="'+today+'"></label><div id="v1720RunCustom" class="v1720-custom-range hidden"><label>FROM<input id="v1720RunFrom" type="date" min="'+min+'" max="'+today+'" value="'+today+'"></label><label>TO<input id="v1720RunTo" type="date" min="'+min+'" max="'+today+'" value="'+today+'"></label></div><button class="btn primary" onclick="loadRunHistory1719()">View History</button></div><div id="v1719RunHistory" class="empty">Loading achievement history…</div>');
  return loadRunHistory1719();
};

// ---------- CHALLENGE A PLAYER ----------
let v1720ChallengeDirectory=null;
function v1720LagosDate(){
  try{return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Lagos',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
  catch{return new Date().toISOString().slice(0,10)}
}
function v1720ChallengeButton(){
  const rows=v172PlayerData?.challenges||[],incoming=rows.filter(x=>x.challenged_player_id===v172PlayerData?.player?.id&&x.challenged_response==='pending').length;
  return '<button class="v172-player-launch glass v1720-challenge-launch" onclick="openChallengeCenter1720()"><i>⚔</i><span><small>PLAYER VS PLAYER'+(incoming?' · '+incoming+' PENDING':'')+'</small><b>Challenge a Player</b></span><em>›</em></button>';
}
const v1720PortalButtonsBase=v172PortalButtons;
v172PortalButtons=function(){const html=v1720PortalButtonsBase();return html.replace('</section>',v1720ChallengeButton()+'</section>')};

function v1720ChallengeStatus(x,self){
  if(x.status==='approved')return 'APPROVED';
  if(x.status==='declined')return 'DECLINED';
  if(x.challenged_response==='pending')return self===x.challenged_player_id?'YOUR APPROVAL NEEDED':'WAITING FOR OPPONENT';
  if(x.payment_status!=='paid')return 'AWAITING PAYMENT';
  return 'AWAITING ADMIN';
}
function v1720ChallengeCards(){
  const d=v172PlayerData,self=d?.player?.id,rows=d?.challenges||[];
  if(!rows.length)return '<div class="empty compact-empty">No challenge matches yet.</div>';
  return '<div class="v1720-challenge-list">'+rows.map(x=>{
    const incoming=x.challenged_player_id===self,other=incoming?x.challenger:x.challenged,status=v1720ChallengeStatus(x,self);
    return '<article class="v1720-challenge-card">'+avatar(other,'md')+'<div class="grow"><b>'+esc(other?.full_name||'Player')+'</b><small>'+(incoming?'CHALLENGED YOU':'YOU CHALLENGED')+' · Race to '+Number(x.race_to||0)+'</small><span>'+esc(x.challenge_date||'')+' · '+esc(status)+'</span></div><strong>'+v176Money(x.fee_amount||0)+'</strong>'+(incoming&&x.challenged_response==='pending'?'<div class="v1720-challenge-actions"><button class="btn good small" onclick="respondChallenge1720(\''+x.id+'\',true)">Accept</button><button class="btn danger small" onclick="respondChallenge1720(\''+x.id+'\',false)">Decline</button></div>':'')+'</article>';
  }).join('')+'</div>';
}
function v1720ChallengePlayerRows(term=''){
  const rows=v1720ChallengeDirectory?.players||[],q=String(term||'').trim().toLowerCase(),filtered=rows.filter(p=>!q||String(p.full_name||'').toLowerCase().includes(q)).slice(0,80);
  return filtered.length?filtered.map(p=>'<label class="v1720-opponent-card">'+avatar(p,'md')+'<div class="grow"><b>'+esc(p.full_name||'Player')+'</b><small>Registered D12 player</small></div><input type="radio" name="challenged_player_id" value="'+p.id+'" required></label>').join(''):'<div class="empty compact-empty">No player matches that search.</div>';
}
function filterChallengePlayers1720(v){const host=$('#v1720OpponentList');if(host)host.innerHTML=v1720ChallengePlayerRows(v)}
function v1720ChallengeFee(){
  const race=String($('#v1720Race')?.value||'3'),fee=Number(v1720ChallengeDirectory?.challenge_fees?.[race]||0),el=$('#v1720ChallengeFee');
  if(el)el.textContent=v176Money(fee)+' total match fee for both players';
}
async function openChallengeCenter1720(){
  openModal('<div class="modal-head"><div><div class="eyebrow">PLAYER CHALLENGE</div><h2>Challenge a Player</h2><p class="muted">Opponent acceptance, payment confirmation and D12 Admin approval are required.</p></div><button class="icon-btn" onclick="closeModal()">×</button></div><div id="v1720ChallengeHost" class="empty">Loading registered players…</div>');
  try{
    v1720ChallengeDirectory=await ticketApi('challenge_players',{ticket:ticketParam});
    const host=$('#v1720ChallengeHost');if(!host)return;
    const today=v1720LagosDate(),tables=v1720ChallengeDirectory.tables||[];
    host.className='';
    host.innerHTML='<section class="v1720-existing-challenges"><div class="section-title"><div><small>MY CHALLENGES</small><h3>Incoming & Outgoing</h3></div><span>⚔</span></div>'+v1720ChallengeCards()+'</section><form id="v1720ChallengeForm" class="stack"><div class="field"><label>PLAYER TO CHALLENGE</label><input type="search" placeholder="Search player by name" oninput="filterChallengePlayers1720(this.value)"><div id="v1720OpponentList" class="v1720-opponent-list">'+v1720ChallengePlayerRows('')+'</div></div><div class="v1720-challenge-grid"><div class="field"><label>DATE OF CHALLENGE</label><input name="challenge_date" type="date" min="'+today+'" value="'+today+'" required></div><div class="field"><label>TABLE</label><select name="table_id" required>'+tables.map(t=>'<option value="'+t.id+'">'+esc(t.table_name)+'</option>').join('')+'</select></div><div class="field"><label>RACE TO</label><select id="v1720Race" name="race_to" onchange="v1720ChallengeFee()" required>'+[3,5,7,9,11,15,17,21].map(n=>'<option value="'+n+'">Race to '+n+'</option>').join('')+'</select></div><div class="v1720-fee-box"><small>PAYMENT</small><b id="v1720ChallengeFee"></b></div></div><button class="btn primary block">Send Challenge Request</button></form>';
    v1720ChallengeFee();
    $('#v1720ChallengeForm')?.addEventListener('submit',submitChallenge1720);
  }catch(e){const host=$('#v1720ChallengeHost');if(host)host.textContent=e.message}
}
async function submitChallenge1720(e){
  e.preventDefault();const f=new FormData(e.currentTarget),btn=e.currentTarget.querySelector('button[type="submit"],button:not([type])');
  if(btn){btn.disabled=true;btn.textContent='Sending…'}
  try{
    const selected=(v1720ChallengeDirectory?.players||[]).find(p=>p.id===String(f.get('challenged_player_id')));
    const j=await ticketApi('challenge_create',{ticket:ticketParam,challenged_player_id:f.get('challenged_player_id'),challenge_date:f.get('challenge_date'),table_id:f.get('table_id'),race_to:Number(f.get('race_to'))});
    const row={...j.challenge,challenger:v172PlayerData.player,challenged:selected||{id:j.challenge.challenged_player_id,full_name:'Player',photo_data:null}};
    v172PlayerData.challenges=[row,...(v172PlayerData.challenges||[])];toast(j.message);openChallengeCenter1720();
  }catch(x){toast(x.message);if(btn){btn.disabled=false;btn.textContent='Send Challenge Request'}}
}
async function respondChallenge1720(id,approve){
  const row=(v172PlayerData?.challenges||[]).find(x=>x.id===id);if(!row)return;
  const old={...row};row.challenged_response=approve?'approved':'declined';row.status=approve?(row.payment_status==='paid'?'pending_admin':'awaiting_payment'):'declined';openChallengeCenter1720();
  try{const j=await ticketApi('challenge_respond',{ticket:ticketParam,challenge_id:id,approve});Object.assign(row,j.challenge);toast(j.message)}
  catch(e){Object.assign(row,old);toast(e.message);openChallengeCenter1720()}
}

// ---------- CASHIER: MEMBERSHIP SUBSCRIPTIONS ----------
let v1720ActiveMembers=[];
function v1720MemberCard(m){
  return '<article class="v1720-member-card">'+avatar({full_name:m.full_name,photo_data:m.photo_data},'md')+'<div class="grow"><b>'+esc(m.full_name||'Member')+'</b><small>'+esc(m.current_plan_name||'Subscription')+' · Expires '+esc(m.expiry_date||'—')+'</small><span>'+esc(m.member_code||'')+(m.player_code?' · '+esc(m.player_code):'')+'</span></div><strong class="pill good">ACTIVE</strong></article>';
}
async function openMembershipSubscriptions1720(){
  openModal('<div class="modal-head"><div><div class="eyebrow">CASHIER · MEMBERSHIP</div><h2>Subscription Status</h2><p class="muted">Live read-only subscription information from the D12 Membership registry.</p></div><button class="icon-btn" onclick="closeModal()">×</button></div><form id="v1720MemberSearch" class="v1720-member-search"><input name="query" placeholder="Search registered player: name, Player ID or phone" required><button class="btn primary">Search</button></form><div id="v1720MemberSearchResults"></div><div class="section-title"><div><small>ACTIVE SUBSCRIBERS</small><h3>Current Memberships</h3></div><span>✓</span></div><div id="v1720ActiveMembers" class="empty">Loading active subscribers…</div>');
  $('#v1720MemberSearch')?.addEventListener('submit',searchMembership1720);
  try{const j=await v166('membership_active_list');v1720ActiveMembers=j.members||[];const host=$('#v1720ActiveMembers');if(host){host.className='v1720-member-list';host.innerHTML=v1720ActiveMembers.length?v1720ActiveMembers.map(v1720MemberCard).join(''):'<div class="empty">No active subscription found.</div>'}}catch(e){const host=$('#v1720ActiveMembers');if(host)host.textContent=e.message}
}
async function searchMembership1720(e){
  e.preventDefault();const f=new FormData(e.currentTarget),host=$('#v1720MemberSearchResults');if(!host)return;host.className='empty';host.textContent='Checking subscription status…';
  try{const j=await v166('membership_player_lookup',{query:f.get('query')}),rows=j.players||[];host.className='v1720-member-search-results';host.innerHTML=rows.length?rows.map(p=>'<article class="v1720-member-card">'+avatar(p,'md')+'<div class="grow"><b>'+esc(p.full_name||'Player')+'</b><small>'+esc(p.player_code||'')+' · '+esc(p.current_plan_name||'No active plan')+'</small><span>'+(p.expiry_date?'Expires '+esc(p.expiry_date):'No subscription expiry recorded')+'</span></div><strong class="pill '+(p.subscription_status==='ACTIVE'?'good':p.subscription_status==='EXPIRED'?'warn':'pending')+'">'+esc(p.subscription_status)+'</strong></article>').join(''):'<div class="empty">No registered player found.</div>'}catch(x){host.textContent=x.message}
}
const v1720CashierTabsBase=v171CashierTabs;
v171CashierTabs=function(){
  const html=v1720CashierTabsBase();
  if(role!=='cashier')return html;
  return html.replace('</nav>','<button type="button" onclick="openMembershipSubscriptions1720()">♢ Membership Subscription</button></nav>');
};
const v1720CashierViewBase=cashierView;
cashierView=function(){
  let html=v1720CashierViewBase();
  if(role==='cashier')html='<section class="v1720-membership-launch glass"><div><small>MEMBERSHIP.D12CUECLUB.COM</small><b>Membership Subscription</b><span>View active subscribers or search any registered player.</span></div><button class="btn good" onclick="openMembershipSubscriptions1720()">♢ View Subscriptions</button></section>'+html;
  return html;
};

// ---------- ADMIN PPH ----------
let v1720PphData=null,v1720PphMode='ranking',v1720PphRange='';
const v1720AllowedNavBase=allowedNav;
allowedNav=function(){
  const list=v1720AllowedNavBase().filter(x=>x[0]!=='pph_admin');
  if(role==='admin'){
    const out=[...list],idx=out.findIndex(x=>x[0]==='players_today_admin');
    out.splice(idx>=0?idx+1:1,0,['pph_admin','♛','Players Performance History']);
    return out;
  }
  return list;
};
function pphView1720(){
  const today=v176Day(),min=v174Shift(today,-365);
  return '<section class="card glass v1720-pph-shell"><div class="row split"><div><div class="eyebrow">ADMIN · PPH</div><h2>Players Performance History</h2><p class="muted">Ranking priority: Break & Run → Table Run → Games Won → Momentum.</p></div><span class="pill">UP TO 1 YEAR</span></div><div class="v1720-pph-controls"><label>FROM<input id="v1720PphFrom" type="date" min="'+min+'" max="'+today+'" value="'+today+'"></label><label>TO<input id="v1720PphTo" type="date" min="'+min+'" max="'+today+'" value="'+today+'"></label><button class="btn primary" onclick="loadPph1720(\'ranking\')">◎ BNR / TR Ranking</button><button class="btn" onclick="loadPph1720(\'wins\')">🏆 Highest Games Won</button><button class="btn" onclick="loadChallengeAdmin1720()">⚔ Challenge Approvals</button></div><div id="v1720PphHost" class="empty">Choose a report button to load performance history.</div></section>';
}
const v1720RenderAppBase=renderApp;
renderApp=function(preserveFocus=false){
  if(view!=='pph_admin')return v1720RenderAppBase(preserveFocus);
  if(preserveFocus&&document.activeElement&&['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName))return;
  $('#root').innerHTML=shell(pphView1720());
};
const v1720GoBase=go;
go=function(v){
  if(v==='pph_admin'){view=v;renderApp();return loadPph1720('ranking')}
  return v1720GoBase(v);
};
function v1720RankRow(p,maxBNR=1){
  const pct=Math.max(4,Number(p.break_and_runs||0)/Math.max(1,maxBNR)*100);
  return '<article class="v1720-rank-row"><span class="v1720-rank-num">'+Number(p.rank||0)+'</span>'+avatar(p,'md')+'<div class="grow"><b>'+esc(p.full_name||'Player')+'</b><small>B&R '+Number(p.break_and_runs||0)+' · TR '+Number(p.table_runs||0)+' · Wins '+Number(p.wins||0)+' · Momentum '+Number(p.momentum||0)+'</small><i><em style="width:'+pct+'%"></em></i></div></article>';
}
function v1720PphRanking(d){
  const arena=d.arena_top10||[],max=Math.max(1,...arena.map(x=>Number(x.break_and_runs||0))),tot=d.totals||{},sum=Math.max(1,Number(tot.break_and_runs||0)+Number(tot.table_runs||0)),bnrPct=Math.round(Number(tot.break_and_runs||0)/sum*100);
  const tableMap=Object.fromEntries((d.tables||[]).map(x=>[x.table_id,x]));
  const tables=(data.all_table_summaries||[]).map(t=>tableMap[t.id]||{table_id:t.id,table_name:t.table_name,top5:[]});
  return '<div class="v1720-pph-summary"><article><b>'+Number(tot.players||0)+'</b><span>Players</span></article><article><b>'+Number(tot.matches||0)+'</b><span>Completed frames</span></article><article><b>'+Number(tot.break_and_runs||0)+'</b><span>Break & Runs</span></article><article><b>'+Number(tot.table_runs||0)+'</b><span>Table Runs</span></article></div><div class="v1720-pph-graphics"><section class="v1720-ranking-card"><div class="section-title"><div><small>ARENA TOP 10</small><h3>Overall D12 Ranking</h3></div><span>♛</span></div><div class="v1720-ranking-list">'+(arena.length?arena.map(x=>v1720RankRow(x,max)).join(''):'<div class="empty">No completed performance records in this period.</div>')+'</div></section><section class="v1720-ranking-card v1720-pph-donut-card"><div><small>RUN ACHIEVEMENT MIX</small><h3>BNR vs Table Run</h3></div><div class="v1720-pph-donut" style="--pct:'+bnrPct+'"><span><b>'+bnrPct+'%</b><small>BNR</small></span></div><div class="v1720-pph-legend"><span><i></i>Break & Run '+Number(tot.break_and_runs||0)+'</span><span><i></i>Table Run '+Number(tot.table_runs||0)+'</span></div></section></div><div class="v1720-table-rank-grid">'+tables.map(t=>{const rows=t.top5||[],m=Math.max(1,...rows.map(x=>Number(x.break_and_runs||0)));return '<section class="v1720-ranking-card"><div class="section-title"><div><small>TOP 5</small><h3>'+esc(t.table_name)+'</h3></div><span>5</span></div><div class="v1720-ranking-list">'+(rows.length?rows.map(x=>v1720RankRow(x,m)).join(''):'<div class="empty compact-empty">No ranked player for this period.</div>')+'</div></section>'}).join('')+'</div><div class="notice"><b>Ranking order:</b> highest Break & Run first, then highest Table Run, then Games Won, then Momentum. Momentum is only the final tie-breaker. '+esc(d.momentum_logic||'')+'</div>';
}
function v1720PphWins(d){
  const rows=d.highest_wins||[],max=Math.max(1,...rows.map(x=>Number(x.wins||0)));
  return '<section class="v1720-ranking-card"><div class="section-title"><div><small>SELECTED DATE RANGE</small><h3>Highest Games Won</h3></div><span>🏆</span></div><div class="v1720-win-bars">'+(rows.length?rows.map(x=>'<article>'+avatar(x,'sm')+'<div class="grow"><b>#'+Number(x.rank||0)+' '+esc(x.full_name||'Player')+'</b><small>'+Number(x.wins||0)+' wins · '+Number(x.played||0)+' played · '+Number(x.win_rate||0)+'% win rate</small><i><em style="width:'+Math.max(3,Number(x.wins||0)/max*100)+'%"></em></i></div><strong>'+Number(x.wins||0)+'</strong></article>').join(''):'<div class="empty">No completed matches in this period.</div>')+'</div></section>';
}
async function loadPph1720(mode='ranking'){
  const host=$('#v1720PphHost'),from=$('#v1720PphFrom')?.value,to=$('#v1720PphTo')?.value;if(!host)return;
  if(!from||!to||from>to)return toast('Choose a valid PPH date range.');
  const key=from+'|'+to;host.className='empty';host.textContent='Loading player performance history…';
  try{if(!v1720PphData||v1720PphRange!==key){v1720PphData=await v166('pph_range',{from,to});v1720PphRange=key}v1720PphMode=mode;host.className='';host.innerHTML=mode==='wins'?v1720PphWins(v1720PphData):v1720PphRanking(v1720PphData)}
  catch(e){host.textContent=e.message}
}
function v1720ChallengeAdminCard(x){
  const canApprove=x.challenged_response==='approved'&&x.payment_status==='paid'&&x.admin_status==='pending';
  return '<article class="v1720-admin-challenge"><div class="v1720-challenge-people">'+avatar(x.challenger,'sm')+'<b>'+esc(x.challenger?.full_name||'Player')+'</b><strong>VS</strong>'+avatar(x.challenged,'sm')+'<b>'+esc(x.challenged?.full_name||'Player')+'</b></div><div class="v1720-admin-challenge-meta"><span>'+esc(x.challenge_date)+' · '+esc(x.table_name||'Table')+' · Race to '+Number(x.race_to||0)+'</span><b>'+v176Money(x.fee_amount||0)+' both players</b><small>Opponent: '+esc(x.challenged_response)+' · Payment: '+esc(x.payment_status)+' · Admin: '+esc(x.admin_status)+'</small></div><div class="v1720-admin-challenge-actions">'+(x.payment_status!=='paid'&&x.status!=='declined'?'<button class="btn good small" onclick="markChallengePaid1720(\''+x.id+'\')">Confirm Payment</button>':'')+(canApprove?'<button class="btn primary small" onclick="decideChallenge1720(\''+x.id+'\',true)">Approve Match</button>':'')+(x.admin_status==='pending'&&x.status!=='declined'?'<button class="btn danger small" onclick="decideChallenge1720(\''+x.id+'\',false)">Decline</button>':'')+'</div></article>';
}
async function loadChallengeAdmin1720(){
  const host=$('#v1720PphHost');if(!host)return;host.className='empty';host.textContent='Loading challenge approvals…';
  try{const j=await v166('challenge_admin_list'),rows=j.challenges||[];host.className='';host.innerHTML='<section class="v1720-ranking-card"><div class="section-title"><div><small>ADMIN APPROVAL</small><h3>Player Challenges</h3></div><span>⚔</span></div><div class="v1720-admin-challenge-list">'+(rows.length?rows.map(v1720ChallengeAdminCard).join(''):'<div class="empty">No challenge requests.</div>')+'</div></section>'}catch(e){host.textContent=e.message}
}
async function markChallengePaid1720(id){try{const j=await v166('challenge_mark_paid',{challenge_id:id});toast(j.message);loadChallengeAdmin1720()}catch(e){toast(e.message)}}
async function decideChallenge1720(id,approve){try{const j=await v166('challenge_admin_decide',{challenge_id:id,approve});toast(j.message);loadChallengeAdmin1720()}catch(e){toast(e.message)}}

// ---------- ADMIN SETTINGS: CHALLENGE FEES ----------
const v1720SettingsBase=settingsView;
settingsView=function(){
  let html=v1720SettingsBase();if(role!=='admin')return html;
  const f=data?.settings?.challenge_fees||{'3':20000,'5':30000,'7':40000,'9':50000,'11':80000,'15':80000,'17':80000,'21':80000};
  const card='<section class="card glass v1720-challenge-settings"><div class="eyebrow">PLAYER CHALLENGES</div><h2>Challenge Match Fees</h2><p class="muted">Configured as the total match fee covering both players. Race 11 and above can be adjusted independently.</p><div class="v1720-fee-grid">'+[3,5,7,9,11,15,17,21].map(n=>'<label><span>RACE TO '+n+'</span><input id="v1720Fee'+n+'" type="number" min="0" step="1000" value="'+Number(f[String(n)]||0)+'"></label>').join('')+'</div><button class="btn primary" onclick="saveChallengeFees1720()">Save Challenge Fees</button></section>';
  return html+card;
};
async function saveChallengeFees1720(){
  const fees={};for(const n of [3,5,7,9,11,15,17,21])fees[String(n)]=Number($('#v1720Fee'+n)?.value||0);
  try{await turn('save_settings',{challenge_fees:fees});data.settings.challenge_fees=fees;toast('Challenge fees saved.')}catch(e){toast(e.message)}
}

// ---------- PLAYERS TODAY: SUBSCRIBER TAG + CHARGEABLE DAILY RATE ----------
const v1720DailyNormalizeBase=v176DailyNormalize;
v176DailyNormalize=function(d){const x=v1720DailyNormalizeBase(d);x.subscription_summary=d.subscription_summary||null;return x};
v176PlayersHTML=function(d){
  const s=d.summary||{},sub=d.subscription_summary||{},rows=[...(d.players||[])].sort((a,b)=>v176Sort==='za'?String(b.full_name||'').localeCompare(String(a.full_name||'')):String(a.full_name||'').localeCompare(String(b.full_name||'')));
  const kpis=[[Number(s.player_visits??s.players??0),'Player visits'],[Number(s.players||0),'Unique players'],[Number(s.appeals||0),'Appeals'],[v176Money(s.appeal_amount),'Appeal amount'],[v176Money(s.game_income),'Actual game income'],[v176Money(s.total_income),'Total income']];
  const subPanel='<section class="v1720-subscription-summary"><article><b>'+Number(sub.active_subscriber_visits||0)+'</b><span>Active subscriber visits</span></article><article><b>'+Number(sub.chargeable_visits||0)+'</b><span>Daily-rate visits</span></article><article><b>'+v176Money(sub.daily_rate||3000)+'</b><span>Daily playing rate</span></article><article><b>'+v176Money(sub.expected_daily_playing_income||0)+'</b><span>Expected daily-rate income</span></article></section><div class="notice">Active subscribers remain included in player visits but are excluded from the daily '+v176Money(sub.daily_rate||3000)+' playing-rate calculation.</div>';
  return '<article class="v176-admin-log"><header><img src="./d12-cue-club-logo-v1-1.svg" alt="D12 Cue Club"><div><small>D12 CUE CLUB ARENA</small><h2>PLAYER ACTIVITY REPORT</h2><b>'+esc(d.from)+' — '+esc(d.to)+'</b></div></header><div class="v176-kpis">'+kpis.map(x=>'<div><b>'+esc(String(x[0]))+'</b><span>'+x[1]+'</span></div>').join('')+'</div>'+subPanel+v1718AdminGraphics(d)+'<div class="v175-table-scroll"><table><thead><tr><th>Player / Subscription</th><th>Tables</th><th>Played</th><th>W</th><th>L</th><th>Win %</th><th>B&R</th><th>Table Runs</th><th>Appeals</th><th>Appeal ₦</th><th>First / Last play</th><th>Clearance / Entry</th></tr></thead><tbody>'+
  (rows.length?rows.map(p=>{const total=Number(p.wins||0)+Number(p.losses||0),rate=total?Math.round(Number(p.wins||0)/total*100):0;return '<tr><td><b>'+esc(p.full_name||'Player')+'</b><br><small>'+esc(p.player_code||'')+'</small><br>'+(p.active_subscriber?'<span class="pill good">ACTIVE SUBSCRIBER'+(p.subscription_plan?' · '+esc(p.subscription_plan):'')+'</span>':'<span class="pill">DAILY RATE</span>')+'</td><td>'+esc(Array.isArray(p.tables)?p.tables.join(', '):'—')+'</td><td>'+Number(p.matches||0)+'</td><td>'+Number(p.wins||0)+'</td><td>'+Number(p.losses||0)+'</td><td>'+rate+'%</td><td><b>'+Number(p.break_and_runs||0)+'</b></td><td><b>'+Number(p.table_runs||0)+'</b></td><td><b>'+Number(p.appeals||0)+'</b></td><td>'+esc(v176Money(p.appeal_amount||0))+'</td><td>'+v176Stamp(p.first_play_at)+'<br>'+v176Stamp(p.last_play_at)+'</td><td>'+esc(p.clearance||p.status||'—')+'</td></tr>'}).join(''):'<tr><td colspan="12">No player activity in this range.</td></tr>')+
  '</tbody></table></div>'+v176DailyBreakdown(d.daily||[])+v175BrandFooter()+'</article>';
};
