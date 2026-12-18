// Run from the repository root with Node 24: node tests/queue-1722.cjs
// Add --browser with Playwright and Chromium installed. Local fixtures only.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');

const read=file=>fs.readFileSync(file,'utf8');
for(const f of fs.readdirSync('.').filter(f=>f.endsWith('.js')))new vm.Script(read(f),{filename:f});
const scripts=[...read('index.html').matchAll(/src="\.\/([^"?]+\.js)/g)].map(m=>m[1]);
new vm.Script(scripts.map(read).join('\n;\n'));
const shell=vm.runInNewContext(read('sw.js').split('self.addEventListener')[0]+'SHELL');
assert.equal(shell.length,new Set(shell).size);
for(const path of shell)assert(fs.existsSync(path.split('?')[0]),path);
assert.doesNotMatch(read('patch-v1-7-22.js'),/setInterval\s*\(|fetch\s*\(|refresh\s*\(|bootstrap|last_seen_at/);
const src=read('supabase/functions/d12-player-ticket/index.ts');
const code=require('node:module').stripTypeScriptTypes(src);
const resolveTicket=new Function(code.slice(code.indexOf('const cors'),code.indexOf('export default'))+';return resolveTicket')();
const tables=[1,2,3,4].map(i=>({id:'t'+i,table_name:'Table '+i}));
const dbRows={cue_tables:tables,d12_turn_table_state:[],d12_turn_players:[],d12_turn_queue:[],d12_turn_matches:[],d12_turn_holder_breaks:[]};
for(const {id:t} of tables){
  dbRows.d12_turn_table_state.push({table_id:t,operational_status:'open',holder_player_id:t+0});
  dbRows.d12_turn_matches.push({table_id:t,holder_player_id:t+0,challenger_player_id:t+1,status:'in_progress'});
  ['Hankyman','Nnamdi','Feras A.I','Abel','Machine','Peters Primacy','Alamin','Unpaid','Former'].forEach((name,i)=>{
    const player_id=t+i;
    dbRows.d12_turn_players.push({id:player_id,full_name:name+(t==='t1'?'':' '+t),phone:'private'});
    if(i<=4||i===7)dbRows.d12_turn_queue.unshift({id:'q'+player_id,player_id,table_id:t,public_token:player_id,status:i<2?'active':i===2?'called':'queued',payment_status:i===7?'pending':'paid',priority:i===2?0:1,joined_at:'2026-12-18T00:0'+i+':00Z'});
    else dbRows.d12_turn_holder_breaks.push({table_id:t,player_id,status:i===8?'ended':i===6?'ready':'break'});
  });
}
const db={from(key){
  let rows=dbRows[key]||[],single=false;
  return {select(){return this},or(){return this},eq(k,v){rows=rows.filter(x=>x[k]===v);return this},
    in(k,v){rows=rows.filter(x=>v.includes(x[k]));return this},limit(n){rows=rows.slice(0,n);return this},
    order(){return this},maybeSingle(){single=true;return this},single(){single=true;return this},
    then(done){done({data:single?rows[0]:rows})}};
}};
async function run(){
  const {chromium}=require('playwright');
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']});
  try{
    const page=await browser.newPage({serviceWorkers:'block'}),errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.setDefaultTimeout(3000);
    await page.route('**/*',r=>{
      const u=new URL(r.request().url()),path=u.pathname.slice(1)||'index.html';
      if(u.host==='local.test'&&/^[\w.-]+$/.test(path)&&fs.existsSync(path))return r.fulfill({path});
      return r.fulfill({json:{ok:true},headers:{'Access-Control-Allow-Origin':'*'}});
    });
    await page.goto('http://local.test/');
    for(const [i,{id}] of tables.entries()){
      const d=await resolveTicket(db,id+2,'ticket_status');
      assert.equal(d.queue.position,1);assert.equal(d.table_holders.length,3);
      assert.equal(d.table_queues.length,4);
      assert(!JSON.stringify(d.table_queues).includes('private'));
      await page.setViewportSize({width:[360,768,1280,390][i],height:800});
      await page.evaluate(d=>{renderPlayerShell();renderPlayer(d)},d);
      await page.locator('.v172-player-launch').filter({hasText:'My Turn'}).click();
      await page.getByText('Current Table Queue List',{exact:false}).click();
      assert.equal(await page.locator('#v1713QueueSelect').inputValue(),id);
      for(const t of tables){
        await page.selectOption('#v1713QueueSelect',t.id);
        const suffix=t.id==='t1'?'':' '+t.id;
        const names=sel=>page.locator(sel).evaluateAll(els=>els.map(e=>e.textContent.replace(' · You','')));
        assert.deepEqual(await names('.v1722-pair strong'),['Hankyman','Nnamdi'].map(x=>x+suffix));
        assert.deepEqual(await names('.v1713-queue-list span'),['Feras A.I','Abel','Machine'].map(x=>x+suffix));
        assert.deepEqual(await names('.v1722-breaks span'),['Peters Primacy','Alamin'].map(x=>x+suffix));
        assert.equal(await page.locator('.v1713-queue-list .current').count(),t.id===id?1:0);
        assert.equal(await page.locator('.v1713-queue-list b').textContent(),'CALLED');
        assert(await page.locator('#modalCard').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      }
      const last=d.table_queues[3];last.live_match=null;last.holders_on_break=[];last.players=[];
      await page.evaluate(d=>renderPlayer(d),d);
      for(const s of ['No match in progress.','No holders on break.','No players waiting.'])assert(await page.getByText(s).isVisible());
      await page.getByText('Back to My Turn').click();
      await page.evaluate(()=>closeModal());
    }
    dbRows.d12_turn_table_state[3].operational_status='closed';
    const d=await resolveTicket(db,'t12','ticket_status');
    assert.equal(d.table_queues.length,3);
    assert.equal(await resolveTicket(db,'invalid','ticket_status'),null);
    assert.equal((await resolveTicket(db,'t12','respond_move')).table_queues,undefined);
    assert.deepEqual(errors,[]);
    console.log('PASS: four portals, 16 selections, ordering, visibility, live updates, empty states, closed table and invalid ticket');
  }finally{await browser.close()}
}
(process.argv.includes("--browser") ? run() : testRender()).catch(e=>{console.error(e);process.exitCode=1});

async function testRender(){
  const patch=read('patch-v1-7-13.js');
  const source=patch.slice(patch.indexOf('let v1713QueueTable'));
  let html='',list;
  const ctx=vm.createContext({
    openMyTurn172(){},v1711RenderLiveDialog(){},v1711DialogVisible:()=>true,
    $:()=>({scrollTop:0}),document:{querySelector:()=>list},
    openModal(value){
      html=value;
      list={dataset:{},scrollTop:0,insertAdjacentHTML(where,text){
        html=where==='beforebegin'?text+html:html+text;
      }};
    }
  });
  const exec=js=>vm.runInContext(js,ctx);
  exec(read('app.js').split('\n').find(s=>s.startsWith('const esc=')));
  exec(source);
  exec(read('patch-v1-7-22.js'));
  for(const {id} of tables){
    const d=ctx.v172PlayerData=await resolveTicket(db,id+2,'ticket_status');
    assert.equal(d.queue.position,1);
    assert.equal(d.table_holders.length,3);
    assert.equal(d.match.holder_player_id,id+0);
    assert.equal(d.table_queues.length,4);
    assert(!JSON.stringify(d.table_queues).includes('private'));
    exec('openQueue1713()');
    assert.equal(list.dataset.table,id);
    for(const t of tables){
      exec("selectQueue1713('"+t.id+"')");
      const suffix=t.id==='t1'?'':' '+t.id;
      const part=d.table_queues.find(x=>x.table_id===t.id);
      assert.deepEqual(part.players.map(x=>x.full_name),['Feras A.I','Abel','Machine'].map(n=>n+suffix));
      assert.deepEqual(part.holders_on_break.map(x=>x.full_name),['Peters Primacy','Alamin'].map(n=>n+suffix));
      assert.deepEqual([part.live_match.holder.full_name,part.live_match.challenger.full_name],['Hankyman'+suffix,'Nnamdi'+suffix]);
      for(const n of ['Hankyman','Nnamdi','Peters Primacy','Alamin','Feras A.I','Abel','Machine'])assert(html.includes(n+suffix+'<')||html.includes(n+suffix+' · You'));
      assert.equal(html.includes(' · You<'),id===t.id);
      assert.match(html,/CALLED/);assert.match(html,/Ready to return/);
      assert.doesNotMatch(html,/Unpaid|Former/);
    }
    list.scrollTop=35;
    d.table_queues[3].live_match.holder.full_name='<img onerror="bad">';
    exec('v1711RenderLiveDialog()');
    assert.equal(list.scrollTop,35);
    assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<img/);
    Object.assign(d.table_queues[3],{live_match:null,holders_on_break:[],players:[]});
    exec('v1711RenderLiveDialog()');
    for(const s of ['No match in progress.','No holders on break.','No players waiting.'])assert(html.includes(s));
    exec('openQueue1713()');
    delete d.table_queues[Number(id[1])-1].holders_on_break;
    exec('v1711RenderLiveDialog()');
    assert.match(html,/Peters Primacy/);
  }
  dbRows.d12_turn_table_state[3].operational_status='closed';
  assert.equal((await resolveTicket(db,'t12','ticket_status')).table_queues.length,3);
  assert.equal(await resolveTicket(db,'invalid','ticket_status'),null);
  assert.equal((await resolveTicket(db,'t12','respond_move')).table_queues,undefined);
  console.log('PASS: syntax, 4 current tables, 16 selections, live updates, escaping, empty and legacy states, visibility and access checks');
}
