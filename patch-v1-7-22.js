// Extend the existing queue dialog on open, table selection and ticket updates.
(() => {
  function breakRows(rows, game, match) {
    const playing = new Set([game?.holder?.player_id, game?.challenger?.player_id,
      match?.holder_player_id, match?.challenger_player_id]);
    return rows?.filter(h => (h.status === 'break' || h.status === 'ready') &&
      !playing.has(h.player_id));
  }

  // My Turn also has a separate holder panel outside the queue dialog.
  v1720HolderPanel = function () {
    const data = v172PlayerData;
    if (!data) return '';
    const snapshot = data.table_queues?.find(t => t.table_id === data.table.id);
    const holders = breakRows(data.table_holders ?? snapshot?.holders_on_break,
      snapshot?.live_match, data.match) || [];
    const cards = holders.map((h, i) => `
      <article class="v1720-holder-card ${esc(h.status)}">
        ${avatar(h,'md')}<div class="grow"><b>${esc(h.full_name || 'Player')}</b>
        <small>${h.status === 'ready' ? 'READY TO RETURN' : 'ON BREAK'}${h.started_at ? ' · ' + esc(v1719NigeriaStamp(h.started_at)) : ''}</small></div>
        <span>#${i+1}</span>
      </article>`).join('');
    const waiting = snapshot?.players;
    const queue = waiting?.map(q => `
      <article class="v1713-queue-row ${q.player_id === data.player.id ? 'current' : ''}">
        <strong>#${Number(q.position)}</strong><span>${esc(q.full_name)}${q.player_id === data.player.id ? ' · You' : ''}</span>
        ${q.status === 'called' ? '<b>CALLED</b>' : ''}
      </article>`).join('');
    return `<section class="v172-subpanel glass v1720-holder-panel">
      <div class="row split"><div><div class="eyebrow">${esc(data.table.table_name)}</div>
        <b>Table holders on break</b></div><span class="pill">${holders.length}</span></div>
      <div class="v1720-holder-list">${cards || '<div class="muted">No holders on break.</div>'}</div>
      <h3 class="eyebrow v1722-label">Waiting queue${waiting ? ' · ' + waiting.length : ''}</h3>
      <div class="v1722-waiting">${queue || (waiting ? 'No players waiting.' : 'Queue list is not available yet.')}</div>
    </section>`;
  };

  const renderQueue = v1713RenderQueue;
  v1713RenderQueue = function () {
    const oldList = document.querySelector('#modalCard .v1713-queue-list');
    const scroll = oldList?.dataset.table === v1713QueueTable ? oldList.scrollTop : 0;
    renderQueue();
    const list = document.querySelector('#modalCard .v1713-queue-list');
    const data = v172PlayerData;
    if (!list || !data) return;
    list.dataset.table = v1713QueueTable;
    const snapshot = data.table_queues?.find(t => t.table_id === v1713QueueTable);
    const game = snapshot?.live_match;
    const current = data.table.id === v1713QueueTable;
    const holders = breakRows(snapshot?.holders_on_break ?? (current ? data.table_holders : undefined),
      game, current ? data.match : undefined);
    const name = p => esc(p?.full_name || 'Player') +
      (p?.player_id === data.player.id ? ' · You' : '');
    const match = game
      ? `<div class="v1722-pair"><strong>${name(game.holder)}</strong><span>vs</span><strong>${name(game.challenger)}</strong></div>`
      : `<div class="muted">${game === null ? 'No match in progress.' : 'Match details unavailable.'}</div>`;
    const breaks = holders?.length ? holders.map(h =>
      `<article class="v1713-queue-row ${h.player_id === data.player.id ? 'current' : ''}">
        <span>${name(h)}</span><b>${h.status === 'ready' ? 'Ready to return' : 'On break'}</b>
      </article>`).join('') :
      `<div class="muted">${holders ? 'No holders on break.' : 'Break details unavailable.'}</div>`;
    list.insertAdjacentHTML('beforebegin', `
      <section class="v1722-game glass" aria-live="polite">
        <h3 class="eyebrow">Live match</h3>${match}
      </section>
      <section class="v1722-breaks" aria-live="polite">
        <h3 class="eyebrow">Table holders on break${holders ? ' · ' + holders.length : ''}</h3>${breaks}
      </section>
      <h3 class="eyebrow v1722-label">Waiting queue${snapshot ? ' · ' + (snapshot.players?.length ?? 0) : ''}</h3>`);
    list.scrollTop = scroll;
  };
})();
