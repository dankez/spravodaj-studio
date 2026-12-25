import type { Server } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import * as Y from 'yjs';

interface CollabRoom {
  doc: Y.Doc;
  clients: Map<WebSocket, { name: string; color: string }>;
}

const rooms = new Map<string, CollabRoom>();

function getOrCreateRoom(roomKey: string): CollabRoom {
  let room = rooms.get(roomKey);
  if (!room) {
    room = {
      doc: new Y.Doc(),
      clients: new Map(),
    };
    rooms.set(roomKey, room);
  }
  return room;
}

function broadcastPresence(room: CollabRoom, roomKey: string): void {
  const participants = Array.from(room.clients.values());
  const payload = JSON.stringify({ type: 'presence', room: roomKey, participants });
  for (const ws of room.clients.keys()) {
    if (ws.readyState === ws.OPEN) ws.send(payload);
  }
}

/**
 * Ľahký a spoľahlivý Yjs CRDT WebSocket server pre real-time spoluprácu
 * bez konfliktov na článkoch Spravodaja SSS.
 */
export function attachCollabWebSocket(server: Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '/', 'http://localhost');
    if (!url.pathname.startsWith('/ws/collab/')) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws, request) => {
    const url = new URL(request.url || '/', 'http://localhost');
    const roomKey = url.pathname.replace(/^\/ws\/collab\//, '') || 'default';
    const userName = (url.searchParams.get('name') || 'Redaktor').slice(0, 40);
    const userColor = url.searchParams.get('color') || '#2563eb';

    const room = getOrCreateRoom(roomKey);
    room.clients.set(ws, { name: userName, color: userColor });

    // Poslať aktuálny CRDT stav novému klientovi
    const state = Buffer.from(Y.encodeStateAsUpdate(room.doc)).toString('base64');
    ws.send(JSON.stringify({ type: 'sync', update: state }));
    broadcastPresence(room, roomKey);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type: string; update?: string };
        if (msg.type === 'update' && msg.update) {
          const updateBuf = new Uint8Array(Buffer.from(msg.update, 'base64'));
          Y.applyUpdate(room.doc, updateBuf);
          const relay = JSON.stringify({ type: 'update', update: msg.update });
          for (const client of room.clients.keys()) {
            if (client !== ws && client.readyState === client.OPEN) {
              client.send(relay);
            }
          }
        }
      } catch {
        // Ignorovať neplatné WS správy
      }
    });

    ws.on('close', () => {
      room.clients.delete(ws);
      broadcastPresence(room, roomKey);
      if (room.clients.size === 0 && rooms.size > 100) {
        rooms.delete(roomKey);
      }
    });
  });

  return wss;
}
