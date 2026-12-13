# D12 v1.7.21 isolated staging — DO NOT MERGE

Staging database project ref: `wnzhkdzvpazpmvdxqyoz`.
Production project ref: `ydveditxorbtqufwnzpt` (never use it for staging).
Candidate base: 864433546530033a321563243ee30bdb450c198c.

## Local frontend

Use a separate checkout of this branch, not the live Pages branch.

```sh
node staging-server.cjs --check
node staging-server.cjs
```

Open http://localhost:8121/ on the same computer. The server rewrites the legacy frontend's hardcoded Supabase and Players Turn origins to staging, uses a visible staging banner, blocks production API connections via CSP and a fetch guard, blocks WhatsApp navigation, serves only app assets, and uses a separate service worker cache. It binds only to loopback; do not expose it publicly. Use a separate browser profile. Actual mobile device testing needs an independently secured preview host; responsive emulation can use this local server. Do not open the unmodified index.html with Live Server, as it still contains production URLs.

## Database status

The data-free Supabase branch initially replayed only 11/49 migrations because legacy scoreboard prerequisite tables were absent. The two prerequisite tables were reconstructed with restrictive RLS/grants and synthetic table rows, and the remaining 38 migration SQL scripts were replayed directly on staging. The scheduled daily queue-clear job was intentionally omitted; invoke it manually in a controlled test. Migration history remains divergent; this is a disposable test branch, not a production migration source. Never rebase/reset/merge it into production without a separate review.

The three candidate Edge Functions were deployed to the staging project only. The v14 QR link was adapted to localhost. No production function deployment, source merge, DNS change, or real-data copy.

## QA gate

Before release, verify all authenticated roles, session expiry and revocation, synthetic payments/matches/undo, photo caching, device rendering, branch-only network traffic, and timing. Staging-only scripts and fixtures must never merge into production. Do not use live player credentials or real photographs. Delete this Supabase branch after testing to stop recurring base charges.
