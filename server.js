// TinyLinkServer — a tiny socket.io relay that pairs two TinyLink instances by
// short code and forwards ABSTRACT input signals between them.
//
// PRIVACY CONSTRAINT (do not weaken):
// This server only ever relays a fixed set of abstract event names plus an
// optional mouse-button index. It must NEVER accept or forward key codes,
// typed characters, or cursor coordinates. The `input` handler validates the
// event against ALLOWED_EVENTS and forwards ONLY { event, button } — nothing
// else from the client payload is read or relayed. Keep it that way: the point
// of TinyLink is "your friend sees that you're typing/clicking", not a keylogger.

const http = require('http');
const { Server } = require('socket.io');
const { generateUniqueCode } = require('./codes');

const PORT = process.env.PORT || 8080;

// The only input signals allowed on the wire. Anything else is dropped.
const ALLOWED_EVENTS = new Set(['key-down', 'key-up', 'mouse-down', 'mouse-up']);

// code (string) -> socket.id. A code lives only for the lifetime of its socket.
const codeToSocket = new Map();

const httpServer = http.createServer((req, res) => {
  // Plain HTTP health check (Render pings the service; humans can eyeball it).
  // socket.io intercepts its own /socket.io/ paths before this runs.
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('TinyLinkServer OK');
});

const io = new Server(httpServer, {
  // Electron's main process connects as a Node client (no browser origin), so
  // CORS is not strictly needed, but keep it permissive for local dev tools.
  cors: { origin: '*' },
});

io.on('connection', (socket) => {
  // Every connection is immediately registered with a fresh unique code.
  const code = generateUniqueCode((c) => codeToSocket.has(c));
  socket.data.code = code;
  socket.data.peerId = null;
  codeToSocket.set(code, socket.id);

  socket.emit('registered', { code });
  console.log(`[+] ${socket.id} registered as ${code} (live: ${codeToSocket.size})`);

  // Pair with a friend's code. (Named "pair", not "connect": socket.io reserves
  // the "connect"/"disconnect" event names for its own lifecycle.)
  socket.on('pair', (payload) => {
    const raw = payload && typeof payload.code === 'string' ? payload.code : '';
    const target = raw.trim().toUpperCase();

    if (!target) {
      return socket.emit('pair-error', { reason: 'invalid-code' });
    }
    if (target === socket.data.code) {
      return socket.emit('pair-error', { reason: 'self-pair' });
    }

    const targetId = codeToSocket.get(target);
    const targetSocket = targetId ? io.sockets.sockets.get(targetId) : null;
    if (!targetSocket) {
      return socket.emit('pair-error', { reason: 'invalid-code' });
    }
    if (socket.data.peerId || targetSocket.data.peerId) {
      return socket.emit('pair-error', { reason: 'peer-busy' });
    }

    socket.data.peerId = targetSocket.id;
    targetSocket.data.peerId = socket.id;

    socket.emit('paired', { peerCode: targetSocket.data.code });
    targetSocket.emit('paired', { peerCode: socket.data.code });
    console.log(`[=] paired ${socket.data.code} <-> ${targetSocket.data.code}`);
  });

  // Relay an abstract input signal to the paired peer only.
  socket.on('input', (payload) => {
    const peerId = socket.data.peerId;
    if (!peerId) return;

    const event = payload && payload.event;
    if (!ALLOWED_EVENTS.has(event)) return; // drop anything not on the allow-list

    const peer = io.sockets.sockets.get(peerId);
    if (!peer) return;

    // Forward ONLY the event name and (for mouse events) an integer button.
    // Deliberately ignore every other field on `payload`.
    const out = { event };
    if (typeof payload.button === 'number') out.button = payload.button;
    peer.emit('peer-input', out);
  });

  socket.on('disconnect', () => {
    codeToSocket.delete(socket.data.code);

    const peerId = socket.data.peerId;
    if (peerId) {
      const peer = io.sockets.sockets.get(peerId);
      if (peer) {
        peer.data.peerId = null;
        peer.emit('peer-disconnected');
      }
    }
    console.log(`[-] ${socket.id} (${socket.data.code}) disconnected (live: ${codeToSocket.size})`);
  });
});

httpServer.listen(PORT, () => {
  console.log(`TinyLinkServer listening on :${PORT}`);
});
