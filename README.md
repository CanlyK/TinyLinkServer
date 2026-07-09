# TinyLinkServer

A tiny [socket.io](https://socket.io/) relay that pairs two running
[TinyLink](../TinyLink) instances by a short code and forwards **abstract input
signals** between them so each person's floating character reacts to their
friend's typing/clicking.

## Privacy constraint (read before changing anything)

This server relays **only** a fixed set of abstract event names
(`key-down`, `key-up`, `mouse-down`, `mouse-up`) plus an optional integer mouse
`button`. It must **never** accept or forward key codes, typed characters, or
cursor coordinates. The `input` handler validates against `ALLOWED_EVENTS` and
re-emits only `{ event, button }`. Do not add fields that could carry raw input.

## Run locally

```bash
npm install
npm start          # listens on :8080 (override with PORT)
```

Then point TinyLink at it (default is already `http://localhost:8080`):

```bash
# in the TinyLink app
set TINYLINK_SERVER_URL=http://localhost:8080   # Windows / PowerShell: $env:...
```

Health check: `GET /` returns `TinyLinkServer OK`.

## Deploy to Render

1. `git init` this folder, commit, and push it to a GitHub repo.
2. In the Render dashboard: **New + → Blueprint**, select the repo. Render reads
   `render.yaml` (Node web service, free plan, health check on `/`).
3. After it deploys you get a URL like `https://tinylinkserver.onrender.com`.
   Set that as `TINYLINK_SERVER_URL` for the TinyLink app (socket.io upgrades to
   `wss://` automatically over HTTPS).

Note: the free plan spins the instance down after idle and cold-starts (~30s) on
the next connection. socket.io-client auto-reconnects, so this shows up as a
brief "offline" blip in the app, not a hard failure.

## Protocol

| Direction        | Event              | Payload                          |
|------------------|--------------------|----------------------------------|
| client → server  | `register`         | `{ clientId, code }` (persisted) |
| server → client  | `registered`       | `{ code }` (confirmed code)      |
| client → server  | `pair`             | `{ code }`  (friend's code)      |
| server → client  | `paired`           | `{ peerCode }`                   |
| server → client  | `pair-error`       | `{ reason }` (see below)         |
| client → server  | `input`            | `{ event, button? }` (abstract)  |
| server → client  | `peer-input`       | `{ event, button? }` (abstract)  |
| server → client  | `peer-disconnected`| —                                |

`pair-error` reasons: `invalid-code`, `self-pair`, `peer-busy`.

**Persistent codes.** The client owns its code and persists it locally, sending
it on `register` every (re)connect. The server honors the requested code, using
`clientId` to let the same install reclaim its code after a restart/reconnect
(evicting a stale socket) and minting a fresh code only on a genuine cross-machine
collision. The client persists whatever code `registered` confirms. The live
code→socket mapping is freed on disconnect; a pairing lasts until either peer
disconnects.
