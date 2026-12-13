import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "npm:@supabase/server@^1";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, content-type","Access-Control-Allow-Methods":"POST, OPTIONS, GET","Access-Control-Max-Age":"86400"};
const clean=(v:any,n=300)=>typeof v==="string"?v.trim().replace(/\s+/g," ").slice(0,n):"";
const json=(data:any,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
async function sha256(s:string){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));return[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("")}
const photoOk=(s:string)=>!s||(/^data:image\/(jpeg|png|webp);base64,/i.test(s)&&s.length<=650000);

async function getSession(req:Request,db:any){
  const auth=req.headers.get("authorization")||"";
  const raw=auth.startsWith("Bearer ")?auth.slice(7).trim():"";
  if(!raw)return null;
  const token_hash=await sha256(raw);
  const {data:s}=await db.from("d12_membership_sessions").select("token_hash,role,member_id,staff_id,expires_at").eq("token_hash",token_hash).gt("expires_at",new Date().toISOString()).maybeSingle();
  if(!s)return null;
  let staff=null,member=null,turnRole=null,turnRoleRow=null;
  if(s.role==="staff"){
    const r=await db.from("d12_membership_staff").select("id,full_name,username,active,permissions").eq("id",s.staff_id).maybeSingle();
    staff=r.data;if(!staff?.active)return null;
    const rr=await db.from("d12_turn_staff_roles").select("*").eq("staff_id",s.staff_id).maybeSingle();
    turnRoleRow=rr.data;if(rr.data?.active)turnRole=rr.data.turn_role;
  }else if(s.role==="member"){
    const r=await db.from("d12_membership_members").select("id,member_code,full_name,phone,expiry_date,archived_at,photo_data").eq("id",s.member_id).maybeSingle();
    member=r.data;
  }
  await db.from("d12_membership_sessions").update({last_seen_at:new Date().toISOString()}).eq("token_hash",token_hash);
  return {...s,raw,staff,member,turnRole,turnRoleRow};
}
function actor(session:any){
  if(session?.role==="admin")return{role:"admin",name:"Admin",staff_id:null};
  if(session?.role==="staff")return{role:session.turnRole||"staff",name:session.staff?.full_name||"Staff",staff_id:session.staff_id};
  if(session?.role==="user")return{role:"cashier",name:"Legacy User",staff_id:null};
  if(session?.role==="member")return{role:"player",name:session.member?.full_name||"Member",staff_id:null};
  return{role:"system",name:"System",staff_id:null};
}
async function audit(db:any,session:any,action:string,entity_type:string|null=null,entity_id:string|null=null,details:any={}){
  try{const a=actor(session);await db.from("d12_turn_audit").insert({actor_role:a.role,actor_name:a.name,staff_id:a.staff_id,action,entity_type,entity_id,details})}catch(e){console.error("turn audit",e)}
}
async function settings(db:any){const {data,error}=await db.from("d12_turn_settings").select("*").eq("id",1).single();if(error)throw new Error("Turn settings unavailable");return data}
function can(session:any,...roles:string[]){if(!session)return false;if(session.role==="admin")return true;if(session.role==="user")return roles.includes("cashier");if(session.role==="staff")return roles.includes(session.turnRole);return false}

async function rackmasterTableIds(db:any,session:any){
  if(!session||session.role==="admin"||session.turnRole==="manager")return null;
  if(!(session.role==="staff"&&session.turnRole==="rackmaster"))return null;
  const now=new Date().toISOString();
  const {data}=await db.from("d12_turn_rackmaster_tables").select("table_id,access_type,active,expires_at").eq("staff_id",session.staff_id).eq("active",true);
  return (data||[]).filter((x:any)=>!x.expires_at||x.expires_at>now).map((x:any)=>x.table_id);
}
async function requireTableAccess(db:any,session:any,tableId:string){
  if(session.role==="admin"||session.turnRole==="manager")return true;
  if(session.role==="staff"&&session.turnRole==="rackmaster"){
    const ids=await rackmasterTableIds(db,session);
    return !!ids?.includes(tableId);
  }
  return true;
}

async function playerFromMember(db:any,m:any){
  let {data:p}=await db.from("d12_turn_players").select("*").eq("member_id",m.id).maybeSingle();
  const patch={full_name:m.full_name,phone:m.phone||null,photo_data:m.photo_data||p?.photo_data||null,updated_at:new Date().toISOString()};
  if(p){await db.from("d12_turn_players").update(patch).eq("id",p.id);return {...p,...patch}}
  const r=await db.from("d12_turn_players").insert({member_id:m.id,full_name:m.full_name,phone:m.phone||null,photo_data:m.photo_data||null}).select().single();
  if(r.error)throw new Error(r.error.message);return r.data;
}
async function createOrFindWalkin(db:any,name:string,phone:string){
  let p=null;
  if(phone){const r=await db.from("d12_turn_players").select("*").is("member_id",null).eq("phone",phone).order("created_at",{ascending:false}).limit(1);p=r.data?.[0]||null}
  if(!p){const r=await db.from("d12_turn_players").select("*").is("member_id",null).ilike("full_name",name).order("created_at",{ascending:false}).limit(1);p=r.data?.[0]||null}
  if(p)return p;
  const r=await db.from("d12_turn_players").insert({full_name:name,phone:phone||null}).select().single();if(r.error)throw new Error(r.error.message);return r.data;
}
async function queuePosition(db:any,tableId:string,queueId:string){
  const {data:w}=await db.from("d12_turn_queue").select("id,status,priority,joined_at,payment_status").eq("table_id",tableId).in("status",["awaiting_payment","queued","called"]).order("priority").order("joined_at");
  const eligible=(w||[]).filter((x:any)=>x.payment_status!=="pending");
  const idx=eligible.findIndex((x:any)=>x.id===queueId);
  return idx>=0?idx+1:null;
}
async function notifyQueueLead(db:any,tableId:string){
  const {data:rows}=await db.from("d12_turn_queue").select("id,player_id,status,joined_at").eq("table_id",tableId).in("status",["queued","called"]).in("payment_status",["cleared","not_required"]).order("priority").order("joined_at").limit(1);
  const row=rows?.[0];if(!row)return;
  const existing=await db.from("d12_turn_notifications").select("id").eq("queue_entry_id",row.id).eq("kind","next").gte("created_at",row.joined_at).limit(1);
  if(existing.data?.length)return;
  await db.from("d12_turn_notifications").insert({player_id:row.player_id,queue_entry_id:row.id,kind:"next",message:"You are number 1 in the queue. Please stay close and be ready."});
}

async function liveData(db:any,session:any,lightPhotos=false){
  const includeAdmin=session.role==="admin";
  const [st,tables,players,queue,payments,matches,states,roles,staff,auditRows,assignments,accessReqs,moveReqs,holderBreaks]=await Promise.all([
    db.from("d12_turn_settings").select("*").eq("id",1).single(),
    db.from("cue_tables").select("id,table_name,status").order("table_name"),
    db.from("d12_turn_players").select(lightPhotos?"id,member_id,full_name,phone,created_at,updated_at":"id,member_id,full_name,phone,photo_data,created_at"),
    db.from("d12_turn_queue").select("*").in("status",["awaiting_payment","queued","called","active"]).order("priority").order("joined_at"),
    db.from("d12_turn_payments").select("*").in("status",["pending","paid"]).order("created_at",{ascending:false}).limit(250),
    db.from("d12_turn_matches").select("*").in("status",["in_progress"]).order("started_at"),
    db.from("d12_turn_table_state").select("*"),
    includeAdmin?db.from("d12_turn_staff_roles").select("*"):Promise.resolve({data:[]}),
    includeAdmin?db.from("d12_membership_staff").select("id,full_name,username,active,permissions,created_at,last_login_at").order("full_name"):Promise.resolve({data:[]}),
    includeAdmin?db.from("d12_turn_audit").select("*").order("created_at",{ascending:false}).limit(180):Promise.resolve({data:[]}),
    db.from("d12_turn_rackmaster_tables").select("*").eq("active",true),
    db.from("d12_turn_table_access_requests").select("*").in("status",["pending","approved"]).order("requested_at",{ascending:false}),
    db.from("d12_turn_move_requests").select("*").eq("status","pending").order("requested_at",{ascending:false}),
    db.from("d12_turn_holder_breaks").select("*").in("status",["break","ready"]).order("started_at")
  ]);
  if([st,tables,players,queue,payments,matches,states].some((x:any)=>x.error))throw new Error("Could not load the live turn board");
  let visibleIds:string[]|null=null;
  if(session.role==="staff"&&session.turnRole==="rackmaster")visibleIds=await rackmasterTableIds(db,session);
  const allTables=tables.data||[],allStates=states.data||[],allQueue=queue.data||[];
  const summaries=allTables.map((t:any)=>{
    const s=(allStates||[]).find((x:any)=>x.table_id===t.id);
    const waiting=(allQueue||[]).filter((q:any)=>q.table_id===t.id&&["awaiting_payment","queued","called"].includes(q.status)&&q.payment_status!=="pending");
    return {id:t.id,table_name:t.table_name,operational_status:s?.operational_status||"open",queue_count:waiting.length,estimated_wait_minutes:Math.round(waiting.length*Number(s?.avg_match_minutes||st.data?.default_match_minutes||12))};
  });
  const filter=(rows:any[],key="table_id")=>visibleIds?rows.filter((x:any)=>visibleIds!.includes(x[key])):rows;
  return {
    settings:st.data,
    tables:visibleIds?allTables.filter((t:any)=>visibleIds!.includes(t.id)):allTables,
    players:players.data||[],
    queue:filter(allQueue),
    payments:session.role==="staff"&&session.turnRole==="rackmaster"?filter(payments.data||[]):payments.data||[],
    matches:filter(matches.data||[]),
    table_states:filter(allStates),
    all_table_summaries:summaries,
    staff_roles:roles.data||[],
    staff:staff.data||[],
    audit:auditRows.data||[],
    rackmaster_assignments:assignments.data||[],
    access_requests:accessReqs.data||[],
    move_requests:moveReqs.data||[],
    holder_breaks:filter(holderBreaks.data||[]),
    visible_table_ids:visibleIds
  };
}

export default {fetch:withSupabase({auth:"none"},async(req,ctx)=>{try{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method==="GET")return new Response("D12 PLAYERS TURN API V1.1 OK",{headers:{...cors,"Content-Type":"text/plain","Cache-Control":"no-store"}});
  if(req.method!=="POST")return json({ok:false,error:"Method not allowed"},405);
  const db=ctx.supabaseAdmin,body=await req.json().catch(()=>({})),action=clean(body.action,60);

  if(action==="public_config"){const s=await settings(db);return json({ok:true,app_version:s.app_version,private_test:s.private_test,liquid_glass_enabled:s.liquid_glass_enabled!==false,club_name:"D12 Cue Club"})}
  if(action==="player_login"){
    const ticket=clean(body.ticket,120);if(!ticket)return json({ok:false,error:"Player ticket is required"},400);
    const {data:q}=await db.from("d12_turn_queue").select("public_token,player_id").eq("public_token",ticket).maybeSingle();
    if(!q)return json({ok:false,error:"Player ticket not found"},404);
    const {data:p}=await db.from("d12_turn_players").select("full_name,photo_data").eq("id",q.player_id).single();
    return json({ok:true,ticket:q.public_token,player:p});
  }

  const session=await getSession(req,db);if(!session)return json({ok:false,error:"Session expired. Sign in again."},401);
  const s=await settings(db);
  if(s.private_test&&session.role!=="admin")return json({ok:false,error:"D12 PLAYERS TURN is currently in Private Test mode. Admin access only."},403);

  if(action==="bootstrap"){
    if(session.role==="member"){
      const p=await db.from("d12_turn_players").select("id").eq("member_id",session.member_id).maybeSingle();
      const q=p.data?await db.from("d12_turn_queue").select("public_token").eq("player_id",p.data.id).order("joined_at",{ascending:false}).limit(1):{data:[]};
      return json({ok:true,role:"player",member:session.member,ticket:q.data?.[0]?.public_token||null,settings:{app_version:s.app_version}});
    }
    const lightPhotos=body.photo_cache_v1721===true;
    const d=await liveData(db,session,lightPhotos);
    return json({ok:true,role:session.role==="admin"?"admin":session.turnRole||"cashier",actor:actor(session),...d,...(lightPhotos?{photo_cache_v1721:true}:{})});
  }

  // v1.7.21: same session and private-test checks as bootstrap; never public.
  if(action==="player_photos_v1721"){
    if(!["admin","staff","user"].includes(session.role))return json({ok:false,error:"Staff access required"},403);
    if(!Array.isArray(body.ids)||body.ids.length>80||body.ids.some((id:any)=>typeof id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)))return json({ok:false,error:"Invalid photo batch"},400);
    const ids=[...new Set<string>(body.ids)];
    if(!ids.length)return json({ok:true,photos:[]});
    const {data,error}=await db.from("d12_turn_players").select("id,updated_at,photo_data").in("id",ids);
    if(error)return json({ok:false,error:"Player photos unavailable"},503);
    return json({ok:true,photos:data||[]});
  }

  if(action==="add_walkin"){
    if(!can(session,"cashier","manager"))return json({ok:false,error:"Cashier access required"},403);
    const name=clean(body.full_name,120),phone=clean(body.phone,40),tableId=clean(body.table_id,80),reference=clean(body.reference,100);
    if(!name||!tableId)return json({ok:false,error:"Player name and table are required"},400);
    const table=await db.from("d12_turn_table_state").select("operational_status").eq("table_id",tableId).maybeSingle();
    if(table.data?.operational_status!=="open")return json({ok:false,error:"Selected table is not open"},400);
    const p=await createOrFindWalkin(db,name,phone);
    const photo=typeof body.photo_data==="string"?body.photo_data:"";
    if(photo&&!photoOk(photo))return json({ok:false,error:"Player photo must be JPEG/PNG/WebP and under about 450 KB after compression."},400);
    if(photo)await db.from("d12_turn_players").update({photo_data:photo,updated_at:new Date().toISOString()}).eq("id",p.id);
    const ms=await db.from("d12_membership_settings").select("daily_rate").eq("id",1).single(),amount=Number(body.amount||ms.data?.daily_rate||3000);
    const pay=await db.from("d12_turn_payments").insert({player_id:p.id,table_id:tableId,kind:"daily",amount,status:"paid",reference:reference||null,paid_at:new Date().toISOString(),cashier_staff_id:session.staff_id||null}).select().single();
    if(pay.error)throw new Error(pay.error.message);
    const q=await db.from("d12_turn_queue").insert({player_id:p.id,table_id:tableId,source:"daily",status:"queued",payment_status:"cleared",payment_id:pay.data.id,created_by_staff_id:session.staff_id||null}).select().single();
    if(q.error){await db.from("d12_turn_payments").delete().eq("id",pay.data.id);return json({ok:false,error:q.error.code==="23505"?"This player is already in an active queue.":q.error.message},400)}
    await db.from("d12_turn_payments").update({queue_entry_id:q.data.id}).eq("id",pay.data.id);
    await audit(db,session,"WALKIN_PAID_AND_QUEUED","queue",q.data.id,{player:name,table_id:tableId,amount});
    await notifyQueueLead(db,tableId);return json({ok:true,queue:q.data,ticket:q.data.public_token});
  }

  if(action==="enqueue_member"){
    if(!can(session,"cashier","manager"))return json({ok:false,error:"Cashier access required"},403);
    const rawCard=clean(body.card_token,500),tableId=clean(body.table_id,80);
    if(!rawCard||!tableId)return json({ok:false,error:"Membership card and table are required"},400);

    let sharedToken="",legacyToken="",m=null,p=null;
    if(/^D12PLAYER:/i.test(rawCard))sharedToken=rawCard.replace(/^D12PLAYER:/i,"").trim();
    else if(/^D12M:/i.test(rawCard))legacyToken=rawCard.replace(/^D12M:/i,"").trim();
    else{
      try{
        const u=new URL(rawCard);
        sharedToken=clean(u.searchParams.get("player")||"",120);
        legacyToken=clean(u.searchParams.get("card")||"",120);
      }catch{}
    }

    if(sharedToken){
      const pr=await db.from("d12_turn_players").select("*").eq("qr_token",sharedToken).is("archived_at",null).maybeSingle();
      p=pr.data;
      if(!p?.member_id)return json({ok:false,error:"This D12 Player card is not linked to a membership subscription."},404);
      const mr=await db.from("d12_membership_members").select("id,member_code,full_name,phone,expiry_date,current_plan_name,archived_at,photo_data").eq("id",p.member_id).is("archived_at",null).maybeSingle();
      m=mr.data;
    }else{
      const token=legacyToken||rawCard;
      const mr=await db.from("d12_membership_members").select("id,member_code,full_name,phone,expiry_date,current_plan_name,archived_at,photo_data").eq("card_token",token).is("archived_at",null).maybeSingle();
      m=mr.data;
      if(m){
        const pr=await db.from("d12_turn_players").select("*").eq("member_id",m.id).is("archived_at",null).maybeSingle();
        p=pr.data;
        if(!p)return json({ok:false,error:"This legacy membership must be linked to a PlayersTurn profile before member check-in. Use Membership Admin → PlayersTurn Identity Links."},409);
      }else if(!legacyToken){
        const pr=await db.from("d12_turn_players").select("*").eq("qr_token",rawCard).is("archived_at",null).maybeSingle();
        p=pr.data;
        if(p?.member_id){
          const mm=await db.from("d12_membership_members").select("id,member_code,full_name,phone,expiry_date,current_plan_name,archived_at,photo_data").eq("id",p.member_id).is("archived_at",null).maybeSingle();
          m=mm.data;
        }
      }
    }

    if(!m)return json({ok:false,error:"Membership card not found"},404);
    if(!m.expiry_date||m.expiry_date<new Date().toISOString().slice(0,10))return json({ok:false,error:"Membership is not active. Daily payment is required."},403);
    const table=await db.from("d12_turn_table_state").select("operational_status").eq("table_id",tableId).maybeSingle();
    if(table.data?.operational_status!=="open")return json({ok:false,error:"Selected table is not open"},400);
    if(!p)return json({ok:false,error:"PlayersTurn identity is required for membership queue check-in."},409);

    const q=await db.from("d12_turn_queue").insert({player_id:p.id,table_id:tableId,source:"membership",status:"queued",payment_status:"not_required",created_by_staff_id:session.staff_id||null}).select().single();
    if(q.error)return json({ok:false,error:q.error.code==="23505"?"This member is already in an active queue.":q.error.message},400);
    await audit(db,session,"MEMBER_SCANNED_AND_QUEUED","queue",q.data.id,{member_code:m.member_code,player:m.full_name,player_code:p.player_code||null,table_id:tableId,shared_identity:!!sharedToken});
    await notifyQueueLead(db,tableId);
    return json({ok:true,member:m,player:{id:p.id,player_code:p.player_code,full_name:p.full_name},queue:q.data,ticket:q.data.public_token});
  }

  if(action==="save_player_photo"){
    if(!can(session,"cashier","rackmaster","manager"))return json({ok:false,error:"Staff access required"},403);
    const id=clean(body.player_id,80),photo=typeof body.photo_data==="string"?body.photo_data:"";
    if(!photoOk(photo))return json({ok:false,error:"Photo must be JPEG/PNG/WebP and under about 450 KB after compression."},400);
    const {data:p}=await db.from("d12_turn_players").select("id,member_id").eq("id",id).maybeSingle();
    if(!p)return json({ok:false,error:"Player not found"},404);
    await db.from("d12_turn_players").update({photo_data:photo||null,updated_at:new Date().toISOString()}).eq("id",id);
    if(p.member_id)await db.from("d12_membership_members").update({photo_data:photo||null,updated_at:new Date().toISOString()}).eq("id",p.member_id);
    await audit(db,session,photo?"PLAYER_PHOTO_UPDATED":"PLAYER_PHOTO_REMOVED","player",id,{});
    return json({ok:true});
  }

  if(action==="save_staff_photo"){
    if(session.role!=="admin")return json({ok:false,error:"Admin access required"},403);
    const staffId=clean(body.staff_id,80),photo=typeof body.photo_data==="string"?body.photo_data:"";
    if(!photoOk(photo))return json({ok:false,error:"Photo must be JPEG/PNG/WebP and under about 450 KB after compression."},400);
    const existing=await db.from("d12_turn_staff_roles").select("turn_role").eq("staff_id",staffId).maybeSingle();
    if(!existing.data)return json({ok:false,error:"Assign a Players Turn role before adding a staff photo."},400);
    const r=await db.from("d12_turn_staff_roles").update({profile_photo_data:photo||null,updated_at:new Date().toISOString()}).eq("staff_id",staffId);
    if(r.error)return json({ok:false,error:r.error.message},400);
    await audit(db,session,"STAFF_PROFILE_PHOTO_UPDATED","staff",staffId,{});
    return json({ok:true});
  }

  if(action==="start_next"){
    if(!can(session,"rackmaster","manager"))return json({ok:false,error:"Rackmaster access required"},403);
    const tableId=clean(body.table_id,80);if(!(await requireTableAccess(db,session,tableId)))return json({ok:false,error:"This table is not assigned to you. Request Admin access first."},403);
    const r=await db.rpc("d12_turn_start_next",{p_table_id:tableId,p_actor_staff_id:session.staff_id||null});
    if(r.error)return json({ok:false,error:r.error.message},400);
    await audit(db,session,"MATCH_STARTED","match",r.data?.match_id||null,{table_id:tableId,match_mode:r.data?.match_mode});
    return json({ok:true,result:r.data});
  }

  if(action==="finish_match"){
    if(!can(session,"rackmaster","manager"))return json({ok:false,error:"Rackmaster access required"},403);
    const matchId=clean(body.match_id,80),winner=clean(body.winner_player_id,80),loserAction=clean(body.loser_action,20),target=clean(body.target_table_id,80)||null;
    const br=Math.max(0,Math.min(99,Math.trunc(Number(body.break_and_run_count||0))));
    const tr=Math.max(0,Math.min(99,Math.trunc(Number(body.table_run_count||0))));
    if(!Number.isFinite(br)||!Number.isFinite(tr)||br>1||tr>1||br+tr>1)return json({ok:false,error:"For one frame, record either one Break & Run, one Table Run, or neither."},400);
    const before=await db.from("d12_turn_matches").select("table_id,holder_player_id,challenger_player_id").eq("id",matchId).maybeSingle();
    if(!before.data)return json({ok:false,error:"Match not found"},404);
    if(winner!==before.data.holder_player_id&&winner!==before.data.challenger_player_id)return json({ok:false,error:"Winner must be one of the players in the match."},400);
    if(!(await requireTableAccess(db,session,before.data.table_id)))return json({ok:false,error:"This table is not assigned to you."},403);
    const r=await db.rpc("d12_turn_finish_match_v179",{p_match_id:matchId,p_winner_player_id:winner,p_loser_action:loserAction,p_target_table_id:target,p_actor_staff_id:session.staff_id||null,p_break_and_run_count:br,p_table_run_count:tr});
    if(r.error)return json({ok:false,error:r.error.message},400);
    await audit(db,session,"MATCH_FINISHED","match",matchId,{winner_player_id:winner,loser_action:loserAction,target_table_id:target,break_and_run_count:br,table_run_count:tr});
    await notifyQueueLead(db,before.data.table_id);if(target)await notifyQueueLead(db,target);return json({ok:true,result:r.data});
  }

  if(action==="pay_appeal"){
    if(!can(session,"cashier","manager"))return json({ok:false,error:"Cashier access required"},403);
    const id=clean(body.payment_id,80),reference=clean(body.reference,100);
    const r=await db.rpc("d12_turn_pay_appeal",{p_payment_id:id,p_cashier_staff_id:session.staff_id||null,p_reference:reference||null});
    if(r.error)return json({ok:false,error:r.error.message},400);
    const pay=await db.from("d12_turn_payments").select("player_id,queue_entry_id,amount,table_id").eq("id",id).single();
    await db.from("d12_turn_notifications").insert({player_id:pay.data.player_id,queue_entry_id:pay.data.queue_entry_id,kind:"appeal_ready",message:"Appeal payment confirmed. You are the next challenger against the current table holder."});
    await audit(db,session,"APPEAL_PAYMENT_CONFIRMED","payment",id,{amount:pay.data.amount,table_id:pay.data.table_id});
    return json({ok:true,result:r.data});
  }

  if(action==="call_player"){
    if(!can(session,"rackmaster","manager"))return json({ok:false,error:"Rackmaster access required"},403);
    const id=clean(body.queue_id,80);
    const q=await db.from("d12_turn_queue").select("id,player_id,table_id,status").eq("id",id).maybeSingle();
    if(!q.data||!["queued","called"].includes(q.data.status))return json({ok:false,error:"Waiting player not found"},404);
    if(!(await requireTableAccess(db,session,q.data.table_id)))return json({ok:false,error:"This table is not assigned to you."},403);
    const pos=await queuePosition(db,q.data.table_id,id);
    await db.from("d12_turn_queue").update({status:"called",called_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id);
    const msg=pos?`You are number ${pos} in the queue. D12 Rackmaster is calling you. Please stay close and be ready.`:"D12 Rackmaster is calling you. Please report to your table now.";
    await db.from("d12_turn_notifications").insert({player_id:q.data.player_id,queue_entry_id:id,kind:"call",message:msg});
    await db.from("d12_turn_table_state").update({activity_status:"called",last_activity_at:new Date().toISOString()}).eq("table_id",q.data.table_id).is("current_match_id",null);
    await audit(db,session,"PLAYER_CALLED","queue",id,{table_id:q.data.table_id,position:pos});return json({ok:true,position:pos,message:msg});
  }

  if(action==="request_queue_move"){
    if(!can(session,"rackmaster","manager"))return json({ok:false,error:"Rackmaster access required"},403);
    const id=clean(body.queue_id,80),direction=clean(body.direction,10);
    if(!["up","down"].includes(direction))return json({ok:false,error:"Choose up or down"},400);
    const {data:q}=await db.from("d12_turn_queue").select("id,player_id,table_id,status,source").eq("id",id).maybeSingle();
    if(!q||!["queued","called"].includes(q.status))return json({ok:false,error:"Only waiting players can be reordered"},400);
    if(q.source==="appeal")return json({ok:false,error:"Paid appeal priority cannot be exchanged"},400);
    if(!(await requireTableAccess(db,session,q.table_id)))return json({ok:false,error:"This table is not assigned to you."},403);
    const {data:list}=await db.from("d12_turn_queue").select("id,player_id,table_id,status,source,priority,joined_at,payment_status").eq("table_id",q.table_id).in("status",["queued","called"]).in("payment_status",["cleared","not_required"]).neq("source","appeal").order("priority").order("joined_at");
    const idx=(list||[]).findIndex((x:any)=>x.id===id),targetIdx=direction==="up"?idx-1:idx+1;
    if(idx<0||targetIdx<0||targetIdx>=(list||[]).length)return json({ok:false,error:`Player cannot move ${direction} any further`},400);
    const target=(list||[])[targetIdx];
    await db.from("d12_turn_move_requests").update({status:"expired",responded_at:new Date().toISOString()}).eq("status","pending").or(`requester_queue_id.eq.${id},target_queue_id.eq.${id}`);
    const r=await db.from("d12_turn_move_requests").insert({table_id:q.table_id,requester_queue_id:id,target_queue_id:target.id,requester_player_id:q.player_id,target_player_id:target.player_id,direction,requested_by_staff_id:session.staff_id||null}).select().single();
    if(r.error)return json({ok:false,error:r.error.message},400);
    const {data:rp}=await db.from("d12_turn_players").select("full_name").eq("id",q.player_id).single();
    await db.from("d12_turn_notifications").insert({player_id:target.player_id,queue_entry_id:target.id,kind:"move_request",message:`Queue exchange request: ${rp?.full_name||"A player"} wants to move ${direction}. Open your D12 Player Turn screen to approve or decline.`});
    await audit(db,session,"QUEUE_MOVE_REQUESTED","move_request",r.data.id,{table_id:q.table_id,direction,requester_queue_id:id,target_queue_id:target.id});
    return json({ok:true,request:r.data});
  }

  if(action==="skip_player"){
    if(!can(session,"rackmaster","manager"))return json({ok:false,error:"Rackmaster access required"},403);
    const id=clean(body.queue_id,80),requeue=body.requeue!==false;
    const q=await db.from("d12_turn_queue").select("id,table_id,status").eq("id",id).maybeSingle();
    if(!q.data||!["queued","called"].includes(q.data.status))return json({ok:false,error:"Waiting player not found"},404);
    if(!(await requireTableAccess(db,session,q.data.table_id)))return json({ok:false,error:"This table is not assigned to you."},403);
    if(requeue)await db.from("d12_turn_queue").update({status:"queued",priority:100,joined_at:new Date().toISOString(),called_at:null,note:"No-show requeued",updated_at:new Date().toISOString()}).eq("id",id);
    else await db.from("d12_turn_queue").update({status:"skipped",finished_at:new Date().toISOString(),note:"No-show skipped",updated_at:new Date().toISOString()}).eq("id",id);
    await audit(db,session,requeue?"PLAYER_NO_SHOW_REQUEUED":"PLAYER_NO_SHOW_SKIPPED","queue",id,{table_id:q.data.table_id});await notifyQueueLead(db,q.data.table_id);return json({ok:true});
  }

  if(action==="add_holder_break"||action==="toggle_holder_break"){
    if(!can(session,"rackmaster","manager"))return json({ok:false,error:"Rackmaster access required"},403);
    const tableId=clean(body.table_id,80);if(!(await requireTableAccess(db,session,tableId)))return json({ok:false,error:"This table is not assigned to you."},403);
    const {data:st}=await db.from("d12_turn_table_state").select("*").eq("table_id",tableId).maybeSingle();
    if(!st)return json({ok:false,error:"Table not found"},404);

    if(action==="toggle_holder_break"&&!st.holder_player_id){
      const {data:active}=await db.from("d12_turn_holder_breaks").select("id,status").eq("table_id",tableId).in("status",["break","ready"]).order("started_at").limit(1);
      const row=active?.[0];
      if(!row)return json({ok:false,error:"There is no current table holder to place on break."},400);
      const rr=await db.rpc("d12_turn_set_holder_break_ready_v179",{p_break_id:row.id,p_ready:row.status!=="ready",p_actor_staff_id:session.staff_id||null});
      if(rr.error)return json({ok:false,error:rr.error.message},400);
      await audit(db,session,row.status==="ready"?"TABLE_HOLDER_READY_CANCELLED":"TABLE_HOLDER_READY","holder_break",row.id,{table_id:tableId});
      return json({ok:true,...rr.data});
    }

    const r=await db.rpc("d12_turn_add_holder_break_v179",{p_table_id:tableId,p_actor_staff_id:session.staff_id||null});
    if(r.error)return json({ok:false,error:r.error.message},400);
    await audit(db,session,"TABLE_HOLDER_BREAK_STARTED","holder_break",r.data?.break_entry?.id||null,{table_id:tableId,holder_player_id:r.data?.break_entry?.player_id});
    if(r.data?.break_entry?.player_id)await db.from("d12_turn_notifications").insert({player_id:r.data.break_entry.player_id,kind:"turn",message:"You are now recorded on table-holder break."});
    return json({ok:true,...r.data});
  }

  if(action==="set_holder_break_ready"){
    if(!can(session,"rackmaster","manager"))return json({ok:false,error:"Rackmaster access required"},403);
    const breakId=clean(body.break_id,80),ready=body.ready!==false;
    const {data:b}=await db.from("d12_turn_holder_breaks").select("id,table_id,player_id,status").eq("id",breakId).maybeSingle();
    if(!b||!["break","ready"].includes(b.status))return json({ok:false,error:"Active holder break not found"},404);
    if(!(await requireTableAccess(db,session,b.table_id)))return json({ok:false,error:"This table is not assigned to you."},403);
    const r=await db.rpc("d12_turn_set_holder_break_ready_v179",{p_break_id:breakId,p_ready:ready,p_actor_staff_id:session.staff_id||null});
    if(r.error)return json({ok:false,error:r.error.message},400);
    await audit(db,session,ready?"TABLE_HOLDER_READY":"TABLE_HOLDER_READY_CANCELLED","holder_break",breakId,{table_id:b.table_id,player_id:b.player_id});
    await db.from("d12_turn_notifications").insert({player_id:b.player_id,kind:"turn",message:ready?"You are marked ready to return from table-holder break.":"You are back on table-holder break status."});
    return json({ok:true,...r.data});
  }

  if(action==="holder_break_exit"){
    if(!can(session,"rackmaster","manager"))return json({ok:false,error:"Rackmaster access required"},403);
    const breakId=clean(body.break_id,80);
    const {data:b}=await db.from("d12_turn_holder_breaks").select("id,table_id,player_id,status").eq("id",breakId).maybeSingle();
    if(!b||!["break","ready"].includes(b.status))return json({ok:false,error:"Active holder break not found"},404);
    if(!(await requireTableAccess(db,session,b.table_id)))return json({ok:false,error:"This table is not assigned to you."},403);
    const r=await db.rpc("d12_turn_holder_break_exit_v179",{p_break_id:breakId,p_actor_staff_id:session.staff_id||null});
    if(r.error)return json({ok:false,error:r.error.message},400);
    await audit(db,session,"TABLE_HOLDER_BREAK_EXITED","holder_break",breakId,{table_id:b.table_id,player_id:b.player_id});
    await db.from("d12_turn_notifications").insert({player_id:b.player_id,kind:"turn",message:"You have exited the arena from table-holder break."});
    return json({ok:true,...r.data});
  }

  if(action==="holder_break_switch"){
    if(!can(session,"rackmaster","manager"))return json({ok:false,error:"Rackmaster access required"},403);
    const breakId=clean(body.break_id,80),target=clean(body.target_table_id,80);
    const {data:b}=await db.from("d12_turn_holder_breaks").select("id,table_id,player_id,status").eq("id",breakId).maybeSingle();
    if(!b||!["break","ready"].includes(b.status))return json({ok:false,error:"Active holder break not found"},404);
    if(!(await requireTableAccess(db,session,b.table_id)))return json({ok:false,error:"This table is not assigned to you."},403);
    const r=await db.rpc("d12_turn_holder_break_switch_v179",{p_break_id:breakId,p_target_table_id:target,p_actor_staff_id:session.staff_id||null});
    if(r.error)return json({ok:false,error:r.error.message},400);
    const tn=await db.from("cue_tables").select("table_name").eq("id",target).maybeSingle();
    await audit(db,session,"TABLE_HOLDER_BREAK_SWITCHED","holder_break",breakId,{from_table_id:b.table_id,to_table_id:target,player_id:b.player_id});
    await db.from("d12_turn_notifications").insert({player_id:b.player_id,queue_entry_id:r.data?.queue_entry?.id||null,kind:"queue_move",message:`You switched from table-holder break to ${tn.data?.table_name||"the selected table"} and were placed last in its queue.`});
    await notifyQueueLead(db,target);
    return json({ok:true,...r.data});
  }

  if(action==="set_table_status"){
    if(!can(session,"rackmaster","manager"))return json({ok:false,error:"Rackmaster access required"},403);
    const tableId=clean(body.table_id,80),status=clean(body.status,20);
    if(!(await requireTableAccess(db,session,tableId)))return json({ok:false,error:"This table is not assigned to you."},403);
    if(!["open","paused","closed"].includes(status))return json({ok:false,error:"Invalid table status"},400);
    if(session.role!=="admin"&&status==="closed")return json({ok:false,error:"Only Admin can close a table"},403);
    const current=await db.from("d12_turn_table_state").select("current_match_id").eq("table_id",tableId).single();
    if(current.data?.current_match_id&&status!=="open")return json({ok:false,error:"Finish the current match before pausing or closing the table"},400);
    await db.from("d12_turn_table_state").update({operational_status:status,last_activity_at:new Date().toISOString()}).eq("table_id",tableId);
    await audit(db,session,"TABLE_STATUS_CHANGED","table",tableId,{status});return json({ok:true});
  }

  if(action==="reset_table"){
    if(session.role!=="admin")return json({ok:false,error:"Admin access required"},403);
    const tableId=clean(body.table_id,80),state=await db.from("d12_turn_table_state").select("current_match_id").eq("table_id",tableId).single();
    if(state.data?.current_match_id)await db.from("d12_turn_matches").update({status:"void",ended_at:new Date().toISOString()}).eq("id",state.data.current_match_id).eq("status","in_progress");
    await db.from("d12_turn_queue").update({status:"cancelled",finished_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("table_id",tableId).eq("status","active");
    await db.from("d12_turn_holder_breaks").update({status:"cancelled",ended_at:new Date().toISOString(),ended_by_staff_id:session.staff_id||null,note:"Cancelled by table reset"}).eq("table_id",tableId).in("status",["break","ready"]);
    await db.from("d12_turn_table_state").update({holder_player_id:null,current_match_id:null,activity_status:"waiting",operational_status:"open",holder_mode:"active",break_owner_player_id:null,break_initial_match_done:false,break_started_at:null,holder_ready_at:null,last_activity_at:new Date().toISOString()}).eq("table_id",tableId);
    await audit(db,session,"TABLE_RESET","table",tableId,{});return json({ok:true});
  }

  if(action==="save_settings"){
    if(session.role!=="admin")return json({ok:false,error:"Admin access required"},403);
    const patch:any={updated_at:new Date().toISOString()};
    for(const k of ["private_test","no_consecutive_appeals","winner_stays","liquid_glass_enabled"])if(k in body)patch[k]=!!body[k];
    for(const k of ["appeal_fee","no_show_grace_minutes","default_match_minutes","next_alert_positions"])if(k in body)patch[k]=Number(body[k]);
    if(body.challenge_fees&&typeof body.challenge_fees==="object"){
      const allowed=["3","5","7","9","11","15","17","21"],fees:any={};
      for(const k of allowed){const n=Number(body.challenge_fees[k]);if(!Number.isFinite(n)||n<0)return json({ok:false,error:"Challenge fees must be valid non-negative amounts."},400);fees[k]=n}
      patch.challenge_fees=fees;
    }
    const r=await db.from("d12_turn_settings").update(patch).eq("id",1);if(r.error)return json({ok:false,error:r.error.message},400);
    await audit(db,session,"TURN_SETTINGS_UPDATED","settings","1",patch);return json({ok:true});
  }

  if(action==="assign_staff_role"){
    if(session.role!=="admin")return json({ok:false,error:"Admin access required"},403);
    const staffId=clean(body.staff_id,80),role=clean(body.turn_role,30),tableIds=Array.isArray(body.table_ids)?[...new Set(body.table_ids.map((x:any)=>clean(x,80)).filter(Boolean))]:[];
    if(!["cashier","rackmaster","manager"].includes(role))return json({ok:false,error:"Invalid staff role"},400);
    if(role==="rackmaster"&&tableIds.length!==2)return json({ok:false,error:"Each rackmaster must be assigned exactly 2 primary tables."},400);
    const r=await db.from("d12_turn_staff_roles").upsert({staff_id:staffId,turn_role:role,active:body.active!==false,updated_at:new Date().toISOString()},{onConflict:"staff_id"});
    if(r.error)return json({ok:false,error:r.error.message},400);
    if(role==="rackmaster"){
      await db.from("d12_turn_rackmaster_tables").delete().eq("staff_id",staffId).eq("access_type","primary");
      const rows=tableIds.map((table_id:string)=>({staff_id:staffId,table_id,access_type:"primary",active:true,approved_by_staff_id:session.staff_id||null}));
      const rr=await db.from("d12_turn_rackmaster_tables").upsert(rows,{onConflict:"staff_id,table_id"});if(rr.error)return json({ok:false,error:rr.error.message},400);
    }
    await audit(db,session,"TURN_STAFF_ROLE_ASSIGNED","staff",staffId,{turn_role:role,table_ids:tableIds});return json({ok:true});
  }

  if(action==="request_table_access"){
    if(!(session.role==="staff"&&session.turnRole==="rackmaster"))return json({ok:false,error:"Rackmaster access required"},403);
    const tableId=clean(body.table_id,80),ids=await rackmasterTableIds(db,session);
    if(ids?.includes(tableId))return json({ok:false,error:"You already have access to this table"},400);
    const r=await db.from("d12_turn_table_access_requests").insert({staff_id:session.staff_id,table_id:tableId,note:clean(body.note,200)||null}).select().single();
    if(r.error)return json({ok:false,error:r.error.code==="23505"?"A request for this table is already pending.":r.error.message},400);
    await audit(db,session,"TABLE_ACCESS_REQUESTED","access_request",r.data.id,{table_id:tableId});return json({ok:true,request:r.data});
  }

  if(action==="resolve_table_access"){
    if(session.role!=="admin")return json({ok:false,error:"Admin access required"},403);
    const id=clean(body.request_id,80),approve=!!body.approve;
    const {data:r}=await db.from("d12_turn_table_access_requests").select("*").eq("id",id).eq("status","pending").maybeSingle();
    if(!r)return json({ok:false,error:"Pending access request not found"},404);
    await db.from("d12_turn_table_access_requests").update({status:approve?"approved":"declined",resolved_at:new Date().toISOString(),resolved_by_staff_id:session.staff_id||null}).eq("id",id);
    if(approve)await db.from("d12_turn_rackmaster_tables").upsert({staff_id:r.staff_id,table_id:r.table_id,access_type:"temporary",active:true,approved_by_staff_id:session.staff_id||null,updated_at:new Date().toISOString()},{onConflict:"staff_id,table_id"});
    await audit(db,session,approve?"TABLE_ACCESS_APPROVED":"TABLE_ACCESS_DECLINED","access_request",id,{staff_id:r.staff_id,table_id:r.table_id});return json({ok:true});
  }

  return json({ok:false,error:"Unknown action"},400);
}catch(e){console.error("d12-player-turn-v1.1",e);return json({ok:false,error:e instanceof Error?e.message:"Unexpected server error"},500)}})};