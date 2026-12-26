const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('supabase/functions/d12-player-insights-v163/index.ts','utf8');
const handler=new Function('withSupabase',src.replace(/^import .*$/gm,'').replace('export default','return'))((options,fn)=>fn);
let calls=0;
const db={
  from(table){
    let val;
    return {select(){return this},eq(k,v){val=v;return this},maybeSingle(){
      if(table==='d12_turn_queue')return {data:val==='fixture'?{player_id:'me'}:null};
      return {data:['me','TEST'].includes(val)?{id:'me',phone:'0001'}:null};
    }};
  },
  rpc(name,params){
    calls++;
    assert.equal(params.p_player,'me');
    if(name==='d12_turn_performance_v175')return {data:{days:[]}};
    assert.equal(name,'d12_player_stats_1723');
    return {data:{view:params.p_view}};
  }
};
async function request(body,status){
  const r=await handler.fetch(new Request('https://example.test',{method:'POST',body:JSON.stringify({action:'player_stats_1723',...body})}),{supabaseAdmin:db});
  assert.equal(r.status,status);
  return r.json();
}
(async()=>{
  await request({ticket:'unknown',view:'rankings'},401);
  await request({player_code:'TEST',phone:'1111',view:'opponents'},401);
  await request({ticket:'fixture',view:'other'},400);
  assert.equal(calls,0);
  assert.equal((await request({ticket:'fixture',view:'rankings',p_player:'other'},200)).view,'rankings');
  assert.equal((await request({player_code:'TEST',phone:'0001',view:'opponents'},200)).view,'opponents');
  assert.deepEqual((await request({ticket:'fixture',action:'performance_history'},200)).days,[]);
  assert.equal(calls,3);
  console.log('PASS: both player sign-ins, rejected invalid credentials and views, server-side player selection, history routing');
})().catch(e=>{console.error(e);process.exitCode=1});
