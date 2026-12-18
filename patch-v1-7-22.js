// Extend the existing queue dialog on open, table selection and ticket updates.
(() => {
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
    const holders = snapshot?.holders_on_break ??
      (data.table.id === v1713QueueTable ? data.table_holders?.filter(h =>
        h.status === 'break' || h.status === 'ready') : undefined);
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
      <h3 class="eyebrow v1722-label">Waiting queue${snapshot ? ' · ' + snapshot.players?.length ?? 0 : ''}</h3>`);
    list.insertAdjacentHTML('afterend', `
      <section class="v1722-breaks" aria-live="polite">
        <h3 class="eyebrow">Table holders on break${holders ? ' · ' + holders.length : ''}</h3>${breaks}
      </section>`);
    list.scrollTop = scroll;
  };
})();
