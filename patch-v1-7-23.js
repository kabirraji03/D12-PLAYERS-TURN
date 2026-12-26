// Player-only statistics. Share a pending request between Radar and Head to Head.
(() => {
  const baseButtons = v172PortalButtons;
  v172PortalButtons = function () {
    return baseButtons().replace('</section>', `
      <button class="v172-player-launch glass" onclick="openStats1723('opponents')">
        <i>⇄</i><span><small>ALL-TIME MATCHUPS</small><b>Head to Head</b></span><em>›</em></button>
      <button class="v172-player-launch glass" onclick="openStats1723('rankings')">
        <i>♛</i><span><small>TABLES & ARENA</small><b>Regular Play Rankings</b></span><em>›</em></button>
    </section>`);
  };

  let owner, session, cache = new Map();
  function stats(view) {
    const id = v174Player()?.id;
    if (!id) throw new Error('Sign in to your player portal.');
    if (owner !== id || session !== ticketParam) {
      owner = id;
      session = ticketParam;
      cache.clear();
    }
    const item = cache.get(view);
    if (item && item.until > Date.now()) return item.promise;
    const entry = {until: Infinity};
    entry.promise = v174Api('player_stats_1723', {view}).then(data => {
      entry.until = Date.now() + 60000;
      return data;
    }).catch(error => {
      if (cache.get(view) === entry) cache.delete(view);
      throw error;
    });
    cache.set(view, entry);
    return entry.promise;
  }

  function matchup(p) {
    const line = (label,a,b) => `<tr><td>${a}</td><th scope="row">${label}</th><td>${b}</td></tr>`;
    const lost = p.played - p.wins;
    return `<section class="s23-duel glass"><div class="eyebrow">ALL TIME · ${p.played} MATCHES PLAYED</div>
      <table><thead><tr><th>You</th><th>vs</th><th>${esc(p.full_name)}</th></tr></thead><tbody>
      ${line('Won',p.wins,lost)}${line('Lost',lost,p.wins)}
      ${line('Break & Run',p.bnr,p.other_bnr)}${line('Table Run',p.tr,p.other_tr)}
      </tbody></table>${p.played ? '' : '<p>No completed matches together yet.</p>'}</section>`;
  }

  function opponents(host, players, id) {
    const list = players.filter(p => p.id !== id);
    host.innerHTML = `<div class="s23-tools"><label>Find a player<input type="search" placeholder="Search by name" autocomplete="off"></label>
      <label>Sort<select><option value="1">A to Z</option><option value="-1">Z to A</option></select></label></div>
      <div class="s23-result" aria-live="polite"></div><div class="s23-list"></div>`;
    const search = host.querySelector('input'), sort = host.querySelector('select');
    const result = host.querySelector('.s23-result'), menu = host.querySelector('.s23-list');
    let selected;
    const draw = () => {
      const term = search.value.trim().toLowerCase();
      const rows = list.filter(p => p.full_name.toLowerCase().includes(term))
        .sort((a,b) => Number(sort.value)*a.full_name.localeCompare(b.full_name,'en',{sensitivity:'base'}));
      menu.innerHTML = rows.map((p,i) => `<button class="btn" data-index="${i}" aria-pressed="${selected===p.id}">
        <span>${esc(p.full_name)}</span><small>${p.played} played</small></button>`).join('') ||
        '<p class="empty">No matching players.</p>';
      menu.onclick = e => {
        const button = e.target.closest('button[data-index]');
        if (!button) return;
        const p = rows[Number(button.dataset.index)];
        selected = p.id;
        result.innerHTML = matchup(p);
        menu.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');
        button.setAttribute('aria-pressed','true');
      };
    };
    search.oninput = () => { selected = null; result.innerHTML = ''; draw(); };
    sort.onchange = draw;
    draw();
  }

  function rankings(host, data, id) {
    const boards = [...data.tables,{id:'arena',name:'Overall Arena'}];
    const current = v172PlayerData?.table?.id;
    host.innerHTML = `<div class="s23-tabs">${boards.map((b,i) =>
      `<button class="btn" data-board="${i}">${esc(b.name)}</button>`).join('')}</div>
      <div class="s23-board" aria-live="polite"></div>
      <details><summary>How rankings work</summary><p>All-time regular play, ordered by Break & Runs (BNR), Table Runs (TR), average momentum, then highest daily winning streak. Equal results share a rank.</p>
      <p>Each playing day contributes the win rate of up to its last 12 frames. The playing day starts at 6 am in Abuja. Only days played count.</p>
      <p>Each player appears on their most-played table. The latest appearance breaks a tie. Only results there count for that board. Overall Arena combines all tables.</p></details>`;
    const buttons = host.querySelectorAll('button[data-board]');
    const show = board => {
      buttons.forEach((el,i) => el.setAttribute('aria-pressed',String(boards[i]===board)));
      const rows = data.rows.filter(p => p.board === board.id);
      host.querySelector('.s23-board').innerHTML = `<h3>${esc(board.name)} · ${rows.length} players</h3>
        <div class="s23-ranks">${rows.map(p => `<article class="glass ${p.id===id?'s23-me':''}">
          <strong>#${p.place}</strong><div><b>${esc(p.full_name)}${p.id===id?' · You':''}</b> <small>${p.played} frames</small>
          <div class="s23-metrics">${[['BNR',p.bnr],['TR',p.tr],['Momentum',p.momentum+'%'],['Best streak',p.best]].map(([k,v]) =>
            `<span><small>${k}</small><b>${v}</b></span>`).join('')}</div></div></article>`).join('') ||
          '<div class="empty">No players assigned to this table yet.</div>'}</div>`;
    };
    buttons.forEach((el,i) => el.onclick = () => show(boards[i]));
    show(boards.find(b => b.id === current) || boards[0]);
  }

  window.openStats1723 = async view => {
    v1711LiveDialog = null;
    const id = v174Player()?.id;
    openModal(`<div class="modal-head"><div><div class="eyebrow">PLAYER PORTAL</div>
      <h2>${view==='rankings'?'Regular Play Rankings':'Head to Head'}</h2></div>
      <button class="icon-btn" aria-label="Close" onclick="closeModal()">×</button></div>
      <div id="s23-view">Loading results…</div>`);
    const host = $('#s23-view');
    try {
      const data = await stats(view);
      if (!host.isConnected || id !== v174Player()?.id) return;
      if (view === 'rankings') rankings(host,data,id);
      else opponents(host,data.players,id);
    } catch (e) {
      if (host.isConnected) host.textContent = e.message;
    }
  };

  window.radarRuns1723 = async () => {
    const slots = document.querySelectorAll('#modalCard [data-runs]');
    if (!slots.length) return;
    try {
      const {players} = await stats('opponents');
      const byId = new Map(players.map(p => [p.id,p]));
      const peak = Math.max(1,...players.flatMap(p => [p.career_bnr,p.career_tr]));
      slots.forEach(slot => {
        if (!slot.isConnected) return;
        const p = byId.get(slot.dataset.runs);
        if (!p) { slot.textContent = 'Run totals unavailable'; return; }
        slot.innerHTML = [['BNR',p.career_bnr],['TR',p.career_tr]].map(([label,n]) =>
          `<span><small>${label}</small><progress aria-label="All-time ${label}" value="${n}" max="${peak}"></progress><b>${n}</b></span>`).join('');
      });
    } catch {
      slots.forEach(slot => { slot.textContent = 'Run totals unavailable'; });
    }
  };
})();
