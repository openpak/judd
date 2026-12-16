# Protocol: judd

Splatoon (`wup-agmj`) uploads one record per player per Splatfest match.

- `POST /post` on `https://wup-agmj.app.nintendo.net`. The title code is the leftmost label
  of the host (`wup-agmj`); an unknown title code is rejected.
- Body: `multipart/form-data` with the 60 fields in `src/titles/splatoon.js` (numbers as
  text, `FaceImg` as a file part). A numeric field may be an empty string, stored as 0.
- Headers: `X-Boss-Digest` is the lowercase hex SHA-1 of the raw request body and must
  match; `X-Boss-UniqueId` identifies the upload.
- Answer: `200 success`. Every failure is `500 error`, as the original server did.
- Empty reports and requests with no parsed body return the same failure before digest validation or storage.
- Stored in the `results` collection of the `judd` database.

## Title host

The Splatoon title code is `wup-agmj` (the NEX build name in `nex/titles/splatoon` is
`branch:origin/project/wup-agmj`), so the game talks to `wup-agmj.app.nintendo.net`. Judd takes
the title code from the host's subdomain. The console resolves `.nintendo.net` to OpenPak
through `nn-sssl-dns`; the Wii U patcher does not rewrite this name (it lives in the game).

## Aggregate read API

Upstream stores results only. OpenPak adds an aggregate read API (v0.2.0, `src/tally.js`,
`src/api.js`) for SplatNet.

## PostgreSQL battle history

For the PostgreSQL deployment, one battle is identified by festival, nonzero
SessionID and nonzero StartNetworkTime. Keep the first upload per player and
battle for totals. Rematches need a new start time. If either identifier is
missing, only identical payload retries with the same digest can be grouped.
Check this assumption against actual game uploads before certifying scores.
Legacy Mongo tallies retain their upload-based semantics.

The internal read listener also serves `GET /api/history/:pid` for OpenSplat and
`GET /api/splatfests/:id/participants` for Pakka (returning deduplicated
`{ festId, namespace: "wiiu", participants: [{ pid, team, matches, wins }] }` from
`judd_battles` with `Cache-Control: no-store`). Both routes require the same random
`JUDD_HISTORY_KEY` sent as a bearer token (503 when unconfigured or on Mongo, 401 on
mismatch). `history` is limited to the last 100 deduplicated reports and excludes names,
images, identifiers and network fields. Keep this listener off public routes.

## Local upload tests

Run `npm test` for current multipart fields, a synthetic legacy candidate and
a bad digest. Only the current shape should be stored. These fixtures do not establish
which fields a particular game build sends.

Set `JUDD_TEST_DATABASE_URL` to a disposable PostgreSQL URL to run the eight-player
test. It creates a unique schema and drops it after the run. The listener binds to
an ephemeral loopback port. Eight reports plus a retry must count as one battle.
A later start in the same session adds one battle and gives each player two history
entries. The two sides win once each. Mii names and image bytes must never be stored.

Optionally set `QUAY_UPLOAD_TEST` to the absolute path of Quay's compiled
`tests/judd_upload.cpp` helper to run the same synthetic posts through its C++ transport.
The intentionally damaged digest still uses the Node client. No emulator login is needed.
