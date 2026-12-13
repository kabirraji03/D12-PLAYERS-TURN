// D12 v1.7.21 — opt-in lightweight bootstrap, session-scoped photo cache.
// Preserve all legacy response shapes and business logic. No localStorage photos.
(() => {
  const oldApi=api, ttl=300000, batchSize=80, maxEntries=1200;
  const supported=new Set([TURN_API,V12_API,V14_API]);
  let scope=null, cache=new Map(), pending=new Map();
  function reset(next){
    if(scope===next)return;
    scope=next;cache=new Map();pending=new Map();
  }
  function version(row){return String(row.updated_at||'')}
  function key(row){return row.id+'|'+version(row)}
  async function hydrate(rows,session){
    if(!Array.isArray(rows)||!rows.length)return;
    if(token!==session)throw new Error('Session changed');
    reset(session);
    const localCache=cache,localPending=pending,missing=new Map(),waits=[];
    for(const row of rows){
      if(!row?.id)continue;
      const k=key(row),hit=localCache.get(row.id);
      if(hit&&hit.version===version(row)&&Date.now()-hit.at<ttl){row.photo_data=hit.photo;continue}
      if(localPending.has(k)){waits.push(localPending.get(k).then(photo=>{row.photo_data=photo}));continue}
      let resolve,reject;
      const promise=new Promise((a,b)=>{resolve=a;reject=b});
      localPending.set(k,promise);
      missing.set(k,{row,resolve,reject});
      waits.push(promise.then(photo=>{row.photo_data=photo}));
    }
    // Start observing all promises before any batch can reject.
    const finished=Promise.all(waits);
    if(missing.size){
      const items=[...missing.entries()];
      void (async()=>{
        for(let i=0;i<items.length;i+=batchSize){
          const chunk=items.slice(i,i+batchSize);
          try{
            if(token!==session||scope!==session)throw new Error('Session changed');
            const ids=[...new Set(chunk.map(([,item])=>item.row.id))];
            const response=await oldApi(TURN_API,'player_photos_v1721',{ids},true);
            if(token!==session||scope!==session)throw new Error('Session changed');
            if(!Array.isArray(response.photos))throw new Error('Invalid photo response');
            const byId=new Map(response.photos.map(r=>[r.id,r]));
            for(const [k,item] of chunk){
              const r=byId.get(item.row.id);
              if(!r){item.resolve(null);continue}
              const photo=r.photo_data||null;
              // A concurrent photo edit must not be cached against the old metadata version.
              if(version(r)===version(item.row)){
                localCache.delete(r.id);
                localCache.set(r.id,{version:version(r),photo,at:Date.now()});
                while(localCache.size>maxEntries)localCache.delete(localCache.keys().next().value);
              }
              item.resolve(photo);
            }
          }catch(e){for(const [,item] of chunk)item.reject(e)}
          finally{for(const [k] of chunk)localPending.delete(k)}
        }
      })();
    }
    await finished;
    if(token!==session||scope!==session)throw new Error('Session changed');
  }
  const photoWrites=new Set(['save_player_photo','update_player','create_player','delete_player','add_walkin','request_walkin_checkin','enqueue_member','request_member_checkin']);
  api=async function(url,action,payload={},auth=true){
    const session=token;
    reset(session);
    if(action==='logout'){try{return await oldApi(url,action,payload,auth)}finally{reset(null)}}
    if(action==='bootstrap'&&auth&&session&&supported.has(url)){
      const result=await oldApi(url,action,{...payload,photo_cache_v1721:true},auth);
      if(token!==session)throw new Error('Session changed');
      // Backend rollout can be gradual: old servers return their original photo-rich response.
      if(result.photo_cache_v1721!==true)return result;
      try{await hydrate(result.players,session);await hydrate(result.registry,session);
        if(token!==session||scope!==session)throw new Error('Session changed');
        return result}
      catch(e){
        if(token!==session||scope!==session)throw e;
        // Preserve the board and QR/profile functionality if the photo endpoint fails.
        const fallback=await oldApi(url,action,payload,auth);
        if(token!==session||scope!==session)throw new Error('Session changed');
        return fallback;
      }
    }
    const result=await oldApi(url,action,payload,auth);
    if(auth&&photoWrites.has(action)&&token===session){
      const id=payload.player_id||result.player?.id;
      if(id)cache.delete(id);else cache.clear();
    }
    return result;
  };
  const originalLogout=logout;
  logout=async function(...args){try{return await originalLogout(...args)}finally{reset(null)}};
})();