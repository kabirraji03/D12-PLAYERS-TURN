# D12 Players Turn v1.7.23

## Release order

1. Apply supabase/migrations/20261226000000_player_stats_1723.sql. The new function is restricted to service_role and reads existing records.
2. Publish supabase/functions/d12-player-insights-v163/index.ts with the existing function configuration. It validates a ticket or player code and phone before calling the service-only function. Its baseline is production version 5. Reconcile any later production changes before publishing.
3. Test both dashboard entry paths, then publish the static files together. Confirm the service worker uses d12-turn-v1-7-23. The queued player and the identity-only player should each see both buttons.
4. Verify the name search, A–Z and Z–A, a player with no shared results, all four table selectors, Overall Arena and both Radar columns. Check printed and shared totals with a known player on mobile and desktop. Use a custom range spanning the 06:00 Abuja playing-day boundary.

## Definitions

Head to Head counts all completed matches against one opponent. Runouts belong to the winner. The two Radar bars use the largest all-time runout total in the returned player list as their shared scale. Both features share a one-minute in-memory cache per player session. Rankings have a separate on-demand cache. No additional polling, bootstrap, forced refresh, direct network primitive or heartbeat.

Regular play includes normal, holder break and holder return completed frames. A player appears on one table by frame count, then latest result, then table ID. Table metrics use that table only. Arena metrics use the entire playing history. Each playing day contributes one win percentage using its latest 12 frames or fewer. The average weights days equally. Highest streak resets on a loss or at the 06:00 playing-day boundary. Rank by descending BNR, TR, average momentum and best streak in that order. Exact ties share rank. Archived players are excluded from the boards.

## Checks

Run from the root with Node 24.

    node tests/queue-1722.cjs
    node tests/player-1723.cjs
    node tests/insights-1723.cjs

The tests use fixtures. The report tests check SVG input to JPEG conversion and the HTML sent to print. The release also needs a signed-in browser check.

## Rollback

Restore the v1.7.22 site first (d65a6783806358bbb28035907d524968b0de5611), then restore the prior player insights function. The unused read-only database function can remain until older clients have cleared their caches.
