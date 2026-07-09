# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

TinyLinkServer is the networking backend for [TinyLink](../TinyLink) (a sibling
directory). It is a small [socket.io](https://socket.io/) relay: it assigns each
connected TinyLink instance a short pairing code, pairs two instances when one
enters the other's code, and relays **abstract input signals** between the paired
pair so each person's floating character reacts to their friend's activity.

## Commands

- `npm install` — install dependencies (`socket.io`).
- `npm start` — run the server (`node server.js`). Listens on `PORT` (default `8080`).
- Health check: `GET /` → `TinyLinkServer OK` (used by Render's health check).
- No tests or linter configured.

## Architecture

Single-process, in-memory, CommonJS:

- **`server.js`** — creates a bare Node `http` server (health check on `/`) and
  attaches a socket.io `Server`. State is `codeToSocket` (code → socket id) and,
  per socket, `socket.data.code` / `socket.data.clientId` / `socket.data.peerId`.
  Handlers:
  - **`register` `{ clientId, code }`** → the client asks to (re)use its
    **persisted** code so codes are stable across restarts. If the requested code
    is free (and matches the code shape) it's honored verbatim; if it's held by a
    socket with the *same* `clientId` (the same install reconnecting before its
    old socket timed out) the stale socket is evicted and the code reclaimed; if
    it's held by a *different* client it's a genuine collision and a fresh code is
    minted. Emits `registered { code }` — the confirmed code, which the client
    persists. Bad/empty input → fresh code.
  - **`pair` `{ code }`** → look up the target code, validate, cross-link
    `peerId` on both sockets, emit `paired { peerCode }` to each. Errors emit
    `pair-error { reason }` (`invalid-code` / `self-pair` / `peer-busy`).
  - **`input` `{ event, button? }`** → validate `event` against `ALLOWED_EVENTS`
    and relay `peer-input { event, button? }` to the paired peer only.
  - **disconnect** → free the code, notify the peer with `peer-disconnected`.
- **`codes.js`** — `generateUniqueCode(isTaken)` produces a 6-char code from an
  unambiguous alphabet (no `0/O`, `1/I/L`) via `crypto.randomInt`, retrying on
  collision. `CODE_RE` in `server.js` validates client-supplied codes against the
  same alphabet.

Codes are **owned by the client** and persisted there; the server just tracks the
live code→socket mapping (freed on disconnect) and honors/reclaims the client's
requested code on `register`. A pairing lasts until either peer disconnects.

## Privacy constraint (do not weaken)

**The server must only ever relay abstract event names, never raw input.** The
allow-list is `key-down`, `key-up`, `mouse-down`, `mouse-up`, plus an optional
integer mouse `button`. The `input` handler validates against `ALLOWED_EVENTS`
and re-emits **only** `{ event, button }` — it deliberately ignores every other
field on the incoming payload. Never add fields or events that could carry key
codes, typed characters, or cursor coordinates; TinyLink is a "your friend is
typing/clicking" indicator, not a keylogger relay. This mirrors the matching
constraint in TinyLink's `network.js` / `main.js`.

## Conventions

- CommonJS modules (`require`, `"type": "commonjs"`), matching TinyLink.
- Deployment via `render.yaml` (Render Blueprint, free Node web service).
