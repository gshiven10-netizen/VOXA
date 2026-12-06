import { io, Socket } from 'socket.io-client';
import { getToken } from '@/lib/api';

let socketInstance: Socket | null = null;
let socketToken = '';

/** Lazily created authenticated socket. Reuses the same instance so listeners stay attached. */
export function getSocket(): Socket {
  const token = getToken() ?? '';

  if (socketInstance) {
    if (socketToken !== token) {
      socketToken = token;
      socketInstance.auth = { token };
      if (token) {
        socketInstance.disconnect().connect();
      } else {
        socketInstance.disconnect();
      }
    } else if (token && socketInstance.disconnected && !socketInstance.active) {
      socketInstance.connect();
    }
    return socketInstance;
  }

  const socketUrl = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '') || '/';
  socketToken = token;
  socketInstance = io(socketUrl, {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socketInstance.on('connect_error', (err) => {
    // Re-authenticate on the next attempt if our token went stale.
    if (err.message.includes('Authentication') || err.message.includes('invalid')) {
      const latestToken = getToken() ?? '';
      socketToken = latestToken;
      if (socketInstance) socketInstance.auth = { token: latestToken };
    }
  });

  return socketInstance;
}

export function disconnectSocket() {
  socketToken = '';
  socketInstance?.disconnect();
  socketInstance = null;
}

export const socket = {
  on: (event: string, handler: (...args: unknown[]) => void) => {
    getSocket().on(event, handler as never);
  },
  off: (event: string, handler: (...args: unknown[]) => void) => {
    socketInstance?.off(event, handler as never);
  },
  emit: (event: string, payload?: unknown) => {
    getSocket().emit(event, payload);
  },
};
