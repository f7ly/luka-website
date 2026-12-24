// Live: one small always-reachable room per account (a Durable Object). The app keeps a WebSocket
// open to its account's room while it is on screen; the server drops a note in the room when
// something happens for that account (a message, a message seen, someone typing, a new alert), and
// the room passes it to every phone of the account at once. Rooms sleep between notes (hibernation),
// and the app's keep-alive pings are answered without waking them.
export class Live {
  constructor(state) {
    this.state = state;
    try { state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); } catch { /* older runtime */ }
  }

  async fetch(request) {
    const url = new URL(request.url);
    if ((request.headers.get('upgrade') || '').toLowerCase() === 'websocket') {
      // At most 10 open phones per account: the oldest is closed first.
      const open = this.state.getWebSockets();
      for (const ws of open.slice(0, Math.max(0, open.length - 9))) { try { ws.close(4000, 'replaced'); } catch { /* gone */ } }
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] });
    }
    if (url.pathname === '/push' && request.method === 'POST') {
      const note = await request.text();
      for (const ws of this.state.getWebSockets()) { try { ws.send(note); } catch { /* closing */ } }
      return new Response('ok');
    }
    // Banned: every open phone of the account is let go (it can't come back in).
    if (url.pathname === '/shut' && request.method === 'POST') {
      for (const ws of this.state.getWebSockets()) { try { ws.close(4001, 'signed out'); } catch { /* gone */ } }
      return new Response('ok');
    }
    return new Response('Not found.', { status: 404 });
  }

  webSocketMessage(ws, message) { if (message === 'ping') { try { ws.send('pong'); } catch { /* closing */ } } }
  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch { /* closed */ } }
  webSocketError(ws) { try { ws.close(1011, 'error'); } catch { /* closed */ } }
}
