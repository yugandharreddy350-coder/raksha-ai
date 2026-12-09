import { io, Socket } from 'socket.io-client';
import { getBackendOrigin, getStoredToken } from './api';

let socket: Socket | null = null;
let cachedSocketToken: string | null = null;

export function connectSocket(explicitToken?: string): Socket {
  if (explicitToken) {
    cachedSocketToken = explicitToken;
  }
  if (socket && socket.connected) return socket;
  const url = getBackendOrigin();
  const token = explicitToken || cachedSocketToken || getStoredToken();

  socket = io(url, {
    auth: token ? { token } : undefined,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 2000,
    reconnectionDelayMax: 10000,
  });
  return socket;
}

export function disconnectSocket() {
  cachedSocketToken = null;
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
