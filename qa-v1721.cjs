// Run: node qa-v1721.cjs (no production data or writes)
const assert=require('node:assert/strict'),fs=require('node:fs');
const code=fs.readFileSync(__dirname+'/patch-v1-7-21.js','utf8');
async function run(){
 const state={version:'1',photo:'data:image/png;base64,abc',legacy:false,fail:false,calls:0,photoCalls:0};
 const mock=async(url,action,payload)=>{
  if(action==='player_photos_v1721'){state.photoCalls++;if(state.fail)throw Error('unavailable');return {photos:payload.ids.map(id=>({id,updated_at:state.version,photo_data:state.photo}))}}
  if(action==='bootstrap'){state.calls++;const r={id:'a',updated_at:state.version};if(!payload.photo_cache_v1721||state.legacy)return {players:[{...r,photo_data:state.photo}]};return {photo_cache_v1721:true,players:[r]}}
  return {ok:true};
 };
 const harness=new Function('mock','let token="staff1",api=mock,logout=async()=>{token=""};const TURN_API="base",V12_API="v12",V14_API="v14";'+code+';return {call:(url,a,p={})=>api(url,a,p,true),switchToken:v=>token=v,logout:()=>logout()};')(mock);
 const first=await harness.call('base','bootstrap');assert.equal(first.players[0].photo_data,state.photo);assert.equal(state.photoCalls,1);
 await Promise.all([harness.call('v12','bootstrap'),harness.call('v14','bootstrap')]);assert.equal(state.photoCalls,1);
 state.version='2';state.photo='new';const updated=await harness.call('base','bootstrap');assert.equal(updated.players[0].photo_data,'new');assert.equal(state.photoCalls,2);
 await harness.call('base','save_player_photo',{player_id:'a'});await harness.call('base','bootstrap');assert.equal(state.photoCalls,3);
 harness.switchToken('staff2');await Promise.all([harness.call('base','bootstrap'),harness.call('v12','bootstrap')]);assert.equal(state.photoCalls,4);
 state.version='3';state.fail=true;const fallback=await harness.call('base','bootstrap');assert.equal(fallback.players[0].photo_data,'new');assert.equal(state.photoCalls,5);
 state.legacy=true;state.fail=false;await harness.call('base','bootstrap');assert.equal(state.photoCalls,5);
 await harness.logout();harness.switchToken('staff1');state.legacy=false;state.photo=null;state.version='4';const empty=await harness.call('base','bootstrap');assert.equal(empty.players[0].photo_data,null);await harness.call('base','bootstrap');assert.equal(state.photoCalls,6);
 console.log('v1.7.21 photo cache tests passed');
}
run().catch(e=>{console.error(e);process.exitCode=1});
