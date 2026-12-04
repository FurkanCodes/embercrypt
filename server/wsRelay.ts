import type { IncomingMessage, Server as HttpServer } from 'http';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';

export interface RelayMember {
  playerId: string;
  slot: number;
  name: string;
  weaponId: 'wand' | 'scattergun' | 'lance';
  isHost: boolean;
  ws: WebSocket;
}

interface RelayRoom {
  code: string;
  hostId: string;
  ascensionLevel: number;
  started: boolean;
  members: RelayMember[];
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(existing: Map<string, RelayRoom>): string {
  for (let attempt = 0; attempt < 40; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return String(Date.now()).slice(-4);
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function serializeMembers(members: RelayMember[]) {
  return members.map((m) => ({
    playerId: m.playerId,
    slot: m.slot,
    name: m.name,
    weaponId: m.weaponId,
    isHost: m.isHost,
  }));
}

export function attachEmbercryptWs(httpServer: HttpServer | null | undefined): void {
  if (!httpServer) return;
  const marker = '__embercryptWsAttached';
  if ((httpServer as unknown as Record<string, boolean>)[marker]) return;
  (httpServer as unknown as Record<string, boolean>)[marker] = true;

  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map<string, RelayRoom>();
  const socketToRoom = new Map<WebSocket, { code: string; playerId: string }>();

  function broadcastLobby(room: RelayRoom): void {
    const msg = {
      type: 'lobby_update',
      code: room.code,
      ascensionLevel: room.ascensionLevel,
      members: serializeMembers(room.members),
    };
    for (const m of room.members) {
      sendJson(m.ws, msg);
    }
  }

  function removeSocket(ws: WebSocket): void {
    const info = socketToRoom.get(ws);
    if (!info) return;
    socketToRoom.delete(ws);

    const room = rooms.get(info.code);
    if (!room) return;

    if (info.playerId === room.hostId) {
      for (const m of room.members) {
        if (m.ws !== ws) {
          sendJson(m.ws, { type: 'host_left' });
          socketToRoom.delete(m.ws);
        }
      }
      rooms.delete(room.code);
      return;
    }

    room.members = room.members.filter((m) => m.playerId !== info.playerId);
    const host = room.members.find((m) => m.playerId === room.hostId);
    if (host) {
      sendJson(host.ws, { type: 'guest_left', playerId: info.playerId });
    }
    if (!room.started) {
      broadcastLobby(room);
    }
  }

  wss.on('connection', (ws: WebSocket) => {
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = msg.type;
      if (type === 'host_create') {
        removeSocket(ws);
        const code = generateRoomCode(rooms);
        const weaponId =
          msg.weaponId === 'scattergun' || msg.weaponId === 'lance' ? msg.weaponId : 'wand';
        const ascensionLevel = typeof msg.ascensionLevel === 'number' ? msg.ascensionLevel : 0;
        const member: RelayMember = {
          playerId: 'p1',
          slot: 0,
          name: 'P1',
          weaponId,
          isHost: true,
          ws,
        };
        const room: RelayRoom = {
          code,
          hostId: 'p1',
          ascensionLevel,
          started: false,
          members: [member],
        };
        rooms.set(code, room);
        socketToRoom.set(ws, { code, playerId: 'p1' });
        sendJson(ws, {
          type: 'room_joined',
          code,
          playerId: 'p1',
          slot: 0,
          isHost: true,
          ascensionLevel,
          members: serializeMembers(room.members),
        });
        return;
      }

      if (type === 'client_join') {
        removeSocket(ws);
        const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'room_error', message: `Room "${code}" not found.` });
          return;
        }
        if (room.started) {
          sendJson(ws, { type: 'room_error', message: 'Run already in progress.' });
          return;
        }
        if (room.members.length >= 4) {
          sendJson(ws, { type: 'room_error', message: 'Room is full (4/4).' });
          return;
        }

        const usedSlots = new Set(room.members.map((m) => m.slot));
        let slot = 1;
        while (usedSlots.has(slot) && slot < 4) slot++;
        const playerId = `p${slot + 1}`;
        const weaponId =
          msg.weaponId === 'scattergun' || msg.weaponId === 'lance' ? msg.weaponId : 'wand';

        const member: RelayMember = {
          playerId,
          slot,
          name: `P${slot + 1}`,
          weaponId,
          isHost: false,
          ws,
        };
        room.members.push(member);
        room.members.sort((a, b) => a.slot - b.slot);
        socketToRoom.set(ws, { code, playerId });

        sendJson(ws, {
          type: 'room_joined',
          code,
          playerId,
          slot,
          isHost: false,
          ascensionLevel: room.ascensionLevel,
          members: serializeMembers(room.members),
        });
        broadcastLobby(room);
        return;
      }

      const info = socketToRoom.get(ws);
      if (!info) return;
      const room = rooms.get(info.code);
      if (!room) return;
      const sender = room.members.find((m) => m.playerId === info.playerId);
      if (!sender) return;

      if (type === 'lobby_config') {
        if (msg.weaponId === 'wand' || msg.weaponId === 'scattergun' || msg.weaponId === 'lance') {
          sender.weaponId = msg.weaponId;
        }
        if (sender.isHost && typeof msg.ascensionLevel === 'number') {
          room.ascensionLevel = Math.max(0, Math.min(3, msg.ascensionLevel));
        }
        broadcastLobby(room);
        return;
      }

      if (type === 'start_run') {
        if (!sender.isHost) return;
        room.started = true;
        const payload = {
          type: 'run_started',
          code: room.code,
          ascensionLevel: room.ascensionLevel,
          members: serializeMembers(room.members),
        };
        for (const m of room.members) {
          sendJson(m.ws, payload);
        }
        return;
      }

      if (type === 'guest_input') {
        const host = room.members.find((m) => m.playerId === room.hostId);
        if (host && host.ws !== ws) {
          sendJson(host.ws, {
            type: 'guest_input',
            fromPlayerId: sender.playerId,
            input: msg.input,
          });
        }
        return;
      }

      if (type === 'guest_action') {
        const host = room.members.find((m) => m.playerId === room.hostId);
        if (host && host.ws !== ws) {
          sendJson(host.ws, {
            type: 'guest_action',
            fromPlayerId: sender.playerId,
            action: msg.action,
          });
        }
        return;
      }

      if (type === 'host_state') {
        if (!sender.isHost) return;
        const payload = JSON.stringify({ type: 'host_state', snapshot: msg.snapshot });
        for (const m of room.members) {
          if (!m.isHost && m.ws.readyState === WebSocket.OPEN) {
            m.ws.send(payload);
          }
        }
        return;
      }

      if (type === 'host_event') {
        if (!sender.isHost) return;
        const toPlayerId = typeof msg.toPlayerId === 'string' ? msg.toPlayerId : null;
        const payload = JSON.stringify({ type: 'host_event', event: msg.event });
        for (const m of room.members) {
          if (m.isHost) continue;
          if (toPlayerId && m.playerId !== toPlayerId) continue;
          if (m.ws.readyState === WebSocket.OPEN) {
            m.ws.send(payload);
          }
        }
      }
    });

    ws.on('close', () => removeSocket(ws));
    ws.on('error', () => removeSocket(ws));
  });

  httpServer.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const pathname = req.url?.split('?')[0];
    if (pathname !== '/ws') return; // Leave Vite HMR and other upgrades untouched
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });
}
