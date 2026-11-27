import { useCallback, useEffect, useRef, useState } from 'react';
import type { HostRoomState, PublicRoomState } from '../shared/types';

export type RoomRole = 'host' | 'stage' | 'player';

interface UseRoomSocketOptions {
  roomCode: string;
  stageKey?: string;
  role: RoomRole;
  hostKey?: string;
  playerName?: string;
  playerAvatar?: string;
  playerColor?: string;
  playerToken?: string;
  enabled: boolean;
}

export function useRoomSocket<T extends PublicRoomState = PublicRoomState>({
  roomCode,
  stageKey,
  role,
  hostKey,
  playerName,
  playerAvatar,
  playerColor,
  playerToken,
  enabled,
}: UseRoomSocketOptions) {
  const [state, setState] = useState<T | null>(null);
  const [connected, setConnected] = useState(false);
  const [waitingForHost, setWaitingForHost] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kickedMessage, setKickedMessage] = useState<string | null>(null);
  const [joinedPlayerId, setJoinedPlayerId] = useState<string | null>(null);
  const [issuedPlayerToken, setIssuedPlayerToken] = useState<string | null>(
    playerToken || null
  );

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const shouldReconnectRef = useRef(true);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    if (!enabled || (!roomCode && !stageKey)) {
      setConnected(false);
      return;
    }

    shouldReconnectRef.current = true;

    const connect = () => {
      if (!shouldReconnectRef.current) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        setError(null);
        ws.send(
          JSON.stringify({
            type: 'join',
            roomCode,
            stageKey,
            role,
            hostKey,
            name: playerName,
            avatar: playerAvatar,
            color: playerColor,
            playerToken: issuedPlayerToken || playerToken,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'state' && msg.state) {
            setWaitingForHost(false);
            setState(msg.state as T);
          } else if (msg.type === 'stage_waiting') {
            setWaitingForHost(true);
            setState(null);
          } else if (msg.type === 'joined') {
            setWaitingForHost(false);
            if (msg.playerId) setJoinedPlayerId(msg.playerId);
            if (msg.playerToken) {
              setIssuedPlayerToken(msg.playerToken);
              try {
                sessionStorage.setItem(
                  `showfloor_player_${msg.roomCode || roomCode}`,
                  msg.playerToken
                );
              } catch {
                // ignore storage errors
              }
            }
          } else if (msg.type === 'error') {
            setError(msg.message || 'Connection error');
          } else if (msg.type === 'kicked') {
            shouldReconnectRef.current = false;
            setKickedMessage(msg.message || 'Removed from show.');
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        if (shouldReconnectRef.current) {
          reconnectTimerRef.current = window.setTimeout(connect, 1400);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      shouldReconnectRef.current = false;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [
    enabled,
    roomCode,
    stageKey,
    role,
    hostKey,
    playerName,
    playerAvatar,
    playerColor,
    playerToken,
  ]);

  return {
    state,
    connected,
    waitingForHost,
    error,
    kickedMessage,
    joinedPlayerId,
    issuedPlayerToken,
    send,
  };
}

export type HostSocketReturn = ReturnType<typeof useRoomSocket<HostRoomState>>;
