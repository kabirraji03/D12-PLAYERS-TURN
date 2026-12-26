// Run from repository root with Node 24. No network or real player credentials.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(f,'utf8'),patch=i=>read('patch-v1-7-'+i+'.js');
const section=(i,a,b)=>{const s=patch(i),start=s.indexOf(a),end=s.indexOf(b,start+1);assert(start>=0&&end>start,a);return s.slice(start,end)};
const escape=read('app.js').split('\n').find(s=>s.startsWith('const esc='));
const sample={id:'p',full_name:'Abel',played:7,wins:5,bnr:2,tr:1,other_bnr:1,other_tr:0,career_bnr:42,career_tr:8};
const players=[sample,{...sample,id:'q',full_name:'Zee <test>',played:0,wins:0,bnr:0,tr:0,other_bnr:0},{...sample,id:'me',full_name:'Self'}];
const tables=[1,2,3,4].map(n=>({id:'t'+n,name:'Table '+n}));
const rows=[...tables.map(t=>t.id),'arena'].map(board=>({...sample,board,place:1,best:4,momentum:68.75}));
const elements={'input':{value:''},select:{value:'1'},'.s23-list':{querySelector:()=>null},'.s23-result':{},'.s23-board':{}};
const btns=rows.map(()=>({setAttribute(){}}));
const host={isConnected:true,querySelector:k=>elements[k],querySelectorAll:()=>btns};
const slot={isConnected:true,dataset:{runs:'p'}};
let modal='',calls=0,svg,printed;
const ctx=vm.createContext({window:{},document:{querySelectorAll:()=>[slot],createElement:()=>({getContext:()=>({drawImage(){}}),toBlob:fn=>fn('jpeg')})},
  v174Player:()=>({id:'me'}),ticketParam:'',v172PlayerData:null,v1711LiveDialog:null,
  v174Api:async()=>{calls++;return {players,tables,rows}},$:()=>host,openModal:s=>modal=s,
  Blob,URL:class extends URL {static createObjectURL(blob){svg=blob;return 'blob:test'}static revokeObjectURL(){}},
  location:{href:'https://example.test/'},v174Image:async()=>({width:1400,height:2200}),v174Report:null});
const run=s=>vm.runInContext(s,ctx);
async function check(){
  assert.doesNotMatch(patch(23),/setInterval\s*\(|fetch\s*\(|refresh\s*\(|bootstrap|last_seen_at/);
  run(escape);
  run(section(2,'function v172PortalButtons','function v172UtilityButtons'));
  run(patch(23));
  assert.match(run('v172PortalButtons()'),/My Turn[\s\S]*Head to Head[\s\S]*Regular Play Rankings/);
  await ctx.window.openStats1723('opponents');
  const menu=elements['.s23-list'],result=elements['.s23-result'];
  assert.match(menu.innerHTML,/Abel.*?[^]*Zee &lt;test&gt;/);assert(!menu.innerHTML.includes('Self'));
  elements.select.value='-1';elements.select.onchange();assert.match(menu.innerHTML,/Zee[^]*Abel/);
  elements.input.value='bEL';elements.input.oninput();assert(!menu.innerHTML.includes('Zee'));
  menu.onclick({target:{closest:()=>({dataset:{index:0},setAttribute(){}})}});
  assert.match(result.innerHTML,/7 MATCHES PLAYED[^]*>5<[^]*Won[^]*>2<[^]*Lost[^]*Break & Run[^]*Table Run/);
  await ctx.window.radarRuns1723();assert.equal(calls,1);
  assert.match(slot.innerHTML,/All-time BNR" value="42"[^]*All-time TR" value="8"/);
  ctx.ticketParam='ticket';await ctx.window.openStats1723('rankings');
  for(let i=0;i<5;i++){
    btns[i].onclick();assert(elements['.s23-board'].innerHTML.includes(i<4?tables[i].name:'Overall Arena'));
    assert.match(elements['.s23-board'].innerHTML,/68.75%/);
  }
  await ctx.window.radarRuns1723();assert.equal(calls,3);
  run(section(18,'v174Totals=function','v174Daily='));
  run(patch(15).split('\n').find(s=>s.startsWith('function v175BrandFooter')));
  run(section(15,'function v175Stats','printReport174=function'));
  run(section(15,'function v175Fit','async function v175Asset'));
  run('async function v175Asset(){return "data:image/png;base64,AA=="}');
  run(section(15,'async function v175ReportImage','exportJpg174='));
  run(section(18,'const v1718ReportHTMLBase','// ---------- CASHIER'));
  run(section(19,'const v1719ReportHTMLBase','// ---------- MULTIPLE'));
  ctx.window.open=()=>({document:{write:s=>printed=s,close(){}},addEventListener(){}});
  run(patch(19).slice(patch(19).indexOf('printReport174=function')).split('\n};')[0]+'\n};');
  const day={date:'2026-12-01',played:6,wins:4,losses:2,form:['W','L'],best_streak:2,break_and_runs:2,table_runs:1};
  for(const n of [1,7,31,90,183,365,11]){
    const days=Array.from({length:n},(_,i)=>({...day,date:new Date(Date.UTC(2025,11,27+i)).toISOString().slice(0,10)}));
    ctx.v174Report={days,previous:{days:[{...day,break_and_runs:999}]},from:days[0].date,to:days.at(-1).date,generated:'now',player:{full_name:'Test',player_code:'P'}};
    run('printReport174()');
    assert(printed.includes('>'+2*n+'</b><span>BREAK &amp; RUNS (BNR)'));
    assert(printed.includes('>'+n+'</b><span>TABLE RUNS (TR)'));
    await run('v175ReportImage(v174Report)');
    const jpg=await svg.text();
    if(process.env.QA_SVG_DIR)fs.writeFileSync(process.env.QA_SVG_DIR+'/report-'+n+'.svg',jpg.replaceAll('data:image/png;base64,AA==','data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='));
    assert(jpg.includes('BREAK & RUNS  '+2*n+'<')||jpg.includes('BREAK &amp; RUNS  '+2*n+'<'));
    assert(jpg.includes('TABLE RUNS  '+n+'<'));
  }
  console.log('PASS: portal buttons, search, sort, matchup, all 5 boards, Radar, cache isolation, 7 JPG source and print HTML ranges');
}
check().catch(e=>{console.error(e);process.exitCode=1});
