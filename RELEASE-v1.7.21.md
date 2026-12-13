# v1.7.21 — Lightweight Data & Intelligent Photo Caching

Release candidate based on main 71cdeb26b6a76cdc8aec177e66011d7609b150fa. Deploy only after role-based QA.

## Changes
- Opt-in lightweight player columns on the three existing staff bootstrap endpoints. The old response stays unchanged for v1.7.20 and other consumers.
- Separate authenticated photo batch endpoint in d12-player-turn. Existing session/private-test checks remain. Max 80 UUIDs per request. Photos remain in their original table.
- Session-scoped memory cache (5-minute safety TTL, bounded entries); deduplicates concurrent requests, handles null photos, invalidates after photo writes, falls back to legacy bootstrap if photo loading fails. Cold load hydrates the legacy response before render, deliberately not viewport-based lazy loading, to protect existing profile/report consumers.
- Existing revision polling preserved, with concurrent probe coalescing and revision committed after successful refresh. No new Realtime publication or session expiry changes.
- PWA shell/cache bumped to 1.7.21.

## Backend rollout
The three Edge Function files in this branch are based on the deployed function sources, not old repository snapshots. Deploy the updated d12-player-turn first, then d12-turn-v12 and d12-turn-v14 (preserve their current custom-auth configuration verify_jwt=false). The frontend can operate against old backends; no migration is required. Rollback frontend to main's prior commit, then restore prior Edge Function versions if needed. Do not enable direct database access.

## QA before production merge
Run node qa-v1721.cjs, syntax-check JavaScript, Deno check the Edge Functions, and validate authenticated requests (legacy bootstrap, opt-in bootstrap without photo_data, batch authorization and photo refresh). Compare cold/warm network traffic, then test Admin, Cashier, Rackmaster and Player roles on desktop/mobile/tablet. Verify match start/finish, queue position and estimates, winner stays, streaks/momentum, history/report photos, QR, payment, permissions, transfers/appeals, audit/undo, logout/revocation/expiry and connection recovery. No live scoring or payment test against production data without a controlled test session.

## Scope limits
No full Realtime conversion; no index changes, photo migration, session policy changes, scoring changes, or new public access. Player-ticket and individual report requests retain legacy behavior.
