import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@^1";

const clean=(v,n=300)=>typeof v==='string'?v.trim().replace(/\s+/g,' ').slice(0,n):'';
const phoneNorm=v=>String(v||'').replace(/\D/g,'').replace(/^0(?=\d{10}$)/,'234').slice(-13);
async function sha256(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, content-type","Access-Control-Allow-Methods":"POST, OPTIONS, GET","Access-Control-Max-Age":"86400"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
async function sessionFrom(req,db){
  const auth=req.headers.get('authorization')||'',raw=auth.startsWith('Bearer ')?auth.slice(7).trim():'';
  if(!raw)return null;
  const token_hash=await sha256(raw);
  const {data:s}=await db.from('d12_membership_sessions').select('token_hash,role,member_id,staff_id,expires_at').eq('token_hash',token_hash).gt('expires_at',new Date().toISOString()).maybeSingle();
  if(!s)return null;
  let staff=null,turnRole=null;
  if(s.role==='staff'){
    const r=await db.from('d12_membership_staff').select('id,full_name,username,active,permissions').eq('id',s.staff_id).maybeSingle();staff=r.data;if(!staff?.active)return null;
    const rr=await db.from('d12_turn_staff_roles').select('turn_role,active').eq('staff_id',s.staff_id).maybeSingle();if(rr.data?.active)turnRole=rr.data.turn_role;
  }
  return {...s,staff,turnRole,raw};
}
const canManagePlayers=s=>s?.role==='admin'||(s?.role==='staff'&&s.turnRole==='cashier')||s?.role==='user';
async function audit(db,s,action,details={}){try{await db.from('d12_turn_audit').insert({actor_role:s?.role==='admin'?'admin':s?.turnRole||s?.role||'system',actor_name:s?.role==='admin'?'Admin':s?.staff?.full_name||'Staff',staff_id:s?.staff_id||null,action,entity_type:'v1_4',details})}catch{}}
async function activeRegistry(db,lightPhotos=false){
  const {data,error}=await db.from('d12_turn_players').select(lightPhotos?'id,member_id,full_name,phone,player_code,qr_token,created_at,updated_at,archived_at':'id,member_id,full_name,phone,player_code,qr_token,photo_data,created_at,updated_at,archived_at').is('archived_at',null).order('full_name');
  if(error)throw new Error(error.message);
  return data||[];
}

async function handler(req,ctx){
  try{
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
    if(req.method==='GET')return new Response('D12 PLAYERS TURN V1.4 API OK',{headers:{...cors,'Content-Type':'text/plain','Cache-Control':'no-store'}});
    if(req.method!=='POST')return json({ok:false,error:'Method not allowed'},405);
    const db=ctx.supabaseAdmin,body=await req.json().catch(()=>({})),action=clean(body.action,60);
    const s=await sessionFrom(req,db);if(!s)return json({ok:false,error:'Session expired. Sign in again.'},401);
    if(action==='bootstrap'){
      const lightPhotos=body.photo_cache_v1721===true;
      const registry=canManagePlayers(s)?await activeRegistry(db,lightPhotos):[];
      return json({ok:true,registry,...(lightPhotos?{photo_cache_v1721:true}:{})});
    }
    if(action==='delete_player'){
      if(!canManagePlayers(s))return json({ok:false,error:'Cashier or Admin access required.'},403);
      const player_id=clean(body.player_id,80);if(!player_id)return json({ok:false,error:'Select a player first.'},400);
      const {data:p}=await db.from('d12_turn_players').select('id,member_id,full_name,phone,player_code,archived_at').eq('id',player_id).maybeSingle();
      if(!p||p.archived_at)return json({ok:false,error:'Player is not in the active registry.'},404);
      const [{data:q},{data:m},{data:st}]=await Promise.all([
        db.from('d12_turn_queue').select('id,status,table_id').eq('player_id',player_id).in('status',['awaiting_payment','queued','called','active']).limit(1),
        db.from('d12_turn_matches').select('id,status,table_id').or(`holder_player_id.eq.${player_id},challenger_player_id.eq.${player_id}`).eq('status','in_progress').limit(1),
        db.from('d12_turn_table_state').select('table_id').or(`holder_player_id.eq.${player_id},break_owner_player_id.eq.${player_id}`).limit(1)
      ]);
      if(q?.length||m?.length||st?.length)return json({ok:false,error:'This player is currently active on a table or in a queue. End or remove their active turn before deleting the registry profile.'},409);
      const now=new Date().toISOString();
      const {error}=await db.from('d12_turn_players').update({archived_at:now,updated_at:now}).eq('id',player_id);if(error)return json({ok:false,error:error.message},400);
      await audit(db,s,'PLAYER_REGISTRY_DELETED',{player_id,player_code:p.player_code,full_name:p.full_name,membership_record_preserved:!!p.member_id});
      return json({ok:true,deleted:{id:p.id,full_name:p.full_name,player_code:p.player_code,member_link_preserved:!!p.member_id}});
    }
    if(action==='player_details'){
      if(!canManagePlayers(s))return json({ok:false,error:'Cashier or Admin access required.'},403);
      const player_id=clean(body.player_id,80);if(!player_id)return json({ok:false,error:'Select a player first.'},400);
      const {data:p}=await db.from('d12_turn_players').select('id,member_id,full_name,phone,player_code,qr_token,photo_data,created_at,updated_at,archived_at').eq('id',player_id).is('archived_at',null).maybeSingle();
      if(!p)return json({ok:false,error:'Player not found.'},404);
      const {data:q}=await db.from('d12_turn_queue').select('id,table_id,status,source,payment_status,public_token,joined_at').eq('player_id',player_id).in('status',['awaiting_payment','queued','called','active']).order('joined_at',{ascending:false}).limit(1).maybeSingle();
      let table=null;if(q?.table_id){const r=await db.from('cue_tables').select('id,table_name').eq('id',q.table_id).maybeSingle();table=r.data||null}
      return json({ok:true,player:p,active_turn:q||null,table,registry_qr:`D12PLAYER:${p.qr_token}`,turn_url:q?.public_token?`https://playersturn.d12cueclub.com/?ticket=${encodeURIComponent(q.public_token)}`:null,phone_normalized:phoneNorm(p.phone)});
    }
    return json({ok:false,error:'Unknown action'},400);
  }catch(e){console.error('d12-turn-v14',e);return json({ok:false,error:e instanceof Error?e.message:'Unexpected server error'},500)}
}

export default {fetch:withSupabase({auth:'none'},handler)};
