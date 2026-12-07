import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getWebSocketUrl } from '$lib/config';
import { describeError } from '$lib/errors';
import { getIsTauriEnvironment } from '$lib/tauri-env';
import type { ServerMessage, ClientMessage } from '$lib/types/websocket';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

interface MessageHandler {
  (message: ServerMessage): void;
}

interface StatusHandler {
  (status: ConnectionStatus, details?: string): void;
}

export class WebSocketService {
  private static instance: WebSocketService | undefined;
  private status: ConnectionStatus = 'disconnected';
  private token: string | null = null;
  private messageHandlers: Map<string, Set<MessageHandler>> = new Map();
  private statusHandlers: Set<StatusHandler> = new Set();
  private unlisteners: UnlistenFn[] = [];
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private readonly maxReconnectDelay = 30000;
  private readonly baseReconnectDelay = 1000;
  private browserSocket: WebSocket | null = null;
  private isDisposed = false;
  private authenticated = false;
  private subscribedChats = new Set<number>();
  private outboundQueue: ClientMessage[] = [];
  private static readonly MAX_OUTBOUND_QUEUE = 200;

  private constructor() {}

  static getInstance(): WebSocketService {
    if (!WebSocketService.instance) {
      WebSocketService.instance = new WebSocketService();
    }
    return WebSocketService.instance;
  }

  async connect(token: string): Promise<void> {
    if (this.status === 'connected' || this.status === 'connecting') {
      return;
    }

    this.token = token;
    this.isDisposed = false;
    this.authenticated = false;
    this.setStatus('connecting');

    const isTauri = await getIsTauriEnvironment();

    if (isTauri) {
      await this.connectTauri();
    } else {
      this.connectBrowser();
    }
  }

  private async connectTauri(): Promise<void> {
    try {
      await this.setupTauriListeners();
      await invoke('init_websocket', {
        url: getWebSocketUrl(),
        token: this.token
      });
      this.reconnectAttempts = 0;
    } catch (error) {
      this.setStatus('error', describeError(error));
      this.scheduleReconnect();
    }
  }

  private async setupTauriListeners(): Promise<void> {
    this.clearListeners();

    const unlistenMessage = await listen('ws-message', (event) => {
      this.handleMessage(event.payload as ServerMessage);
    });

    const unlistenStatus = await listen('ws-status', (event) => {
      const { status, details } = event.payload as { status: ConnectionStatus; details?: string };
      console.log(`[WebSocket] Status change: ${status}`, details ? `Details: ${details}` : '');
      this.setStatus(status, details);
      
      if (status === 'disconnected' || status === 'error') {
        this.scheduleReconnect();
      }
    });

    this.unlisteners.push(unlistenMessage, unlistenStatus);
  }

  private connectBrowser(): void {
    this.disconnectBrowser();

    const socket = new WebSocket(getWebSocketUrl());
    this.browserSocket = socket;

    socket.onopen = () => {
      this.reconnectAttempts = 0;
      this.setStatus('connected');
      socket.send(JSON.stringify({ type: 'authenticate', data: { token: `Bearer ${this.token}` } }));
    };

    socket.onmessage = (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(event.data) as ServerMessage;
      } catch (error) {
        console.error('[WebSocket] Failed to parse incoming message', error);
        return;
      }
      this.handleMessage(message);
    };

    socket.onclose = () => {
      this.setStatus('disconnected');
      this.scheduleReconnect();
    };

    socket.onerror = () => {
      this.setStatus('error');
      this.scheduleReconnect();
    };
  }

  private disconnectBrowser(): void {
    if (this.browserSocket) {
      this.browserSocket.close();
      this.browserSocket = null;
    }
  }

  disconnect(): void {
    this.isDisposed = true;
    this.authenticated = false;
    this.subscribedChats.clear();
    this.outboundQueue = [];
    this.clearReconnectTimer();
    this.disconnectBrowser();
    this.clearListeners();

    getIsTauriEnvironment().then((isTauri) => {
      if (isTauri) {
        invoke('disconnect_websocket').catch(console.error);
      }
    });

    this.setStatus('disconnected');
  }

  async send(message: ClientMessage): Promise<void> {
    const isTauri = await getIsTauriEnvironment();

    if (isTauri) {
      await invoke('send_websocket_message', { message: JSON.stringify(message) });
    } else {
      this.sendBrowser(message);
    }
  }

  async subscribeToChat(chatId: number): Promise<void> {
    const id = Number(chatId);
    if (!Number.isFinite(id) || id <= 0) return;
    const isNew = !this.subscribedChats.has(id);
    this.subscribedChats.add(id);
    if (!isNew || !this.authenticated) return;
    try {
      await this.send({ type: 'subscribe', data: { chat_ids: [id] } });
    } catch (error) {
      console.warn('[WebSocket] Failed to subscribe to chat', id, error);
    }
  }

  private sendBrowser(message: ClientMessage): void {
    if (this.browserSocket?.readyState === WebSocket.OPEN && this.authenticated) {
      this.browserSocket.send(JSON.stringify(message));
      return;
    }
    this.enqueueOutbound(message);
  }

  private enqueueOutbound(message: ClientMessage): void {
    if (this.outboundQueue.length >= WebSocketService.MAX_OUTBOUND_QUEUE) {
      this.outboundQueue.shift();
      console.warn('[WebSocket] Outbound queue overflow, dropped oldest message');
    }
    this.outboundQueue.push(message);
  }

  private flushOutboundQueue(): void {
    if (this.browserSocket?.readyState !== WebSocket.OPEN) return;
    const queued = this.outboundQueue;
    this.outboundQueue = [];
    for (const message of queued) {
      this.browserSocket.send(JSON.stringify(message));
    }
  }

  onMessage(type: ServerMessage['type'], handler: MessageHandler): () => void {
    if (!this.messageHandlers.has(type)) {
      this.messageHandlers.set(type, new Set());
    }
    this.messageHandlers.get(type)!.add(handler);

    return () => {
      this.messageHandlers.get(type)?.delete(handler);
    };
  }

  onStatus(handler: StatusHandler): () => void {
    this.statusHandlers.add(handler);
    handler(this.status);

    return () => {
      this.statusHandlers.delete(handler);
    };
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  isAuthenticated(): boolean {
    return this.authenticated;
  }

  private handleMessage(message: ServerMessage): void {
    if (message.type === 'authenticated') {
      this.authenticated = true;
      console.log('[WebSocket] Authentication successful');
      this.flushOutboundQueue();
      for (const chatId of this.subscribedChats) {
        void this.send({ type: 'subscribe', data: { chat_ids: [chatId] } }).catch(() => {});
      }
    }
    const handlers = this.messageHandlers.get(message.type);
    if (!handlers) return;
    for (const handler of handlers) {
      try {
        handler(message);
      } catch (error) {
        console.error(`[WebSocket] Handler for "${message.type}" failed`, error);
      }
    }
  }

  private setStatus(status: ConnectionStatus, details?: string): void {
    this.status = status;
    this.statusHandlers.forEach((h) => h(status, details));
  }

  private scheduleReconnect(): void {
    if (this.isDisposed || this.reconnectTimer) {
      return;
    }

    const delay = Math.min(
      this.maxReconnectDelay,
      this.baseReconnectDelay * Math.pow(2, this.reconnectAttempts)
    );
    this.reconnectAttempts++;

    console.log(`[WebSocket] Scheduling reconnect attempt ${this.reconnectAttempts} in ${delay}ms`);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.token && !this.isDisposed) {
        this.connect(this.token);
      }
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private clearListeners(): void {
    this.unlisteners.forEach((unlisten) => unlisten());
    this.unlisteners = [];
  }

  async votePoll(messageId: number, optionIds: number[]): Promise<void> {
    await this.send({
      type: 'vote_poll',
      data: { message_id: messageId, option_ids: optionIds }
    });
  }

  async unvotePoll(messageId: number): Promise<void> {
    await this.send({
      type: 'unvote_poll',
      data: { message_id: messageId }
    });
  }

  async pinMessage(chatId: number, messageId: number): Promise<void> {
    await this.send({
      type: 'pin_message',
      data: { chat_id: chatId, message_id: messageId }
    });
  }

  async unpinMessage(chatId: number, messageId: number): Promise<void> {
    await this.send({
      type: 'unpin_message',
      data: { chat_id: chatId, message_id: messageId }
    });
  }

  async viewMessage(chatId: number, messageId: number): Promise<void> {
    await this.send({
      type: 'view_message',
      data: { chat_id: chatId, message_id: messageId }
    });
  }
}

export const wsService = WebSocketService.getInstance();
