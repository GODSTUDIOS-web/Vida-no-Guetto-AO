import type {
  AnimationState,
  CharacterProfile,
  ChatChannel,
  ChatMessage,
  RemotePlayerState,
  ServerSettings,
} from '../../shared/types';

export interface SyncPayload {
  x: number;
  y: number;
  z: number;
  rotY: number;
  anim: AnimationState;
  animClipId?: string;
  animSpeed?: number;
  inVehicleId: string | null;
  hp: number;
  hunger?: number;
  thirst?: number;
}

export interface SyncResponse {
  players: RemotePlayerState[];
  serverSettings: ServerSettings;
  character: CharacterProfile;
  serverTime: number;
}

/**
 * Decoupled multiplayer transport layer.
 * Default implementation uses HTTP polling against PHP/Express endpoints;
 * can be swapped to WebSocketTransport without touching the 3D engine or HUD.
 */
export interface MultiplayerTransport {
  readonly mode: 'http-polling' | 'websocket';
  syncPlayer(token: string, payload: SyncPayload): Promise<SyncResponse>;
  fetchMessages(token: string, x: number, z: number): Promise<ChatMessage[]>;
  sendMessage(
    token: string,
    payload: { channel: ChatChannel; text: string; recipientName?: string; x: number; z: number },
  ): Promise<ChatMessage>;
}

export class HttpPollingTransport implements MultiplayerTransport {
  public readonly mode = 'http-polling' as const;
  private baseUrl: string;

  constructor(baseUrl = '/api') {
    this.baseUrl = baseUrl;
  }

  async syncPlayer(token: string, payload: SyncPayload): Promise<SyncResponse> {
    const res = await fetch(`${this.baseUrl}/player/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Sync failed (${res.status})`);
    }
    return (await res.json()) as SyncResponse;
  }

  async fetchMessages(token: string, x: number, z: number): Promise<ChatMessage[]> {
    const res = await fetch(
      `${this.baseUrl}/chat/messages?x=${encodeURIComponent(x.toFixed(1))}&z=${encodeURIComponent(z.toFixed(1))}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { messages: ChatMessage[] };
    return data.messages ?? [];
  }

  async sendMessage(
    token: string,
    payload: { channel: ChatChannel; text: string; recipientName?: string; x: number; z: number },
  ): Promise<ChatMessage> {
    const res = await fetch(`${this.baseUrl}/chat/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { message?: ChatMessage; error?: string };
    if (!res.ok || !data.message) {
      throw new Error(data.error || 'Erro ao enviar mensagem.');
    }
    return data.message;
  }
}

export class WebSocketTransport implements MultiplayerTransport {
  public readonly mode = 'websocket' as const;
  private fallback = new HttpPollingTransport('/api');
  // Ready for dedicated WebSocket server upgrade post-InfinityFree migration
  async syncPlayer(token: string, payload: SyncPayload): Promise<SyncResponse> {
    return this.fallback.syncPlayer(token, payload);
  }
  async fetchMessages(token: string, x: number, z: number): Promise<ChatMessage[]> {
    return this.fallback.fetchMessages(token, x, z);
  }
  async sendMessage(
    token: string,
    payload: { channel: ChatChannel; text: string; recipientName?: string; x: number; z: number },
  ): Promise<ChatMessage> {
    return this.fallback.sendMessage(token, payload);
  }
}
