// Lightweight P2P WebRTC multiplayer manager using PeerJS (works directly on GitHub Pages!).
// Host-authoritative architecture:
// - Host simulates the world + AI bots filling remaining slots up to 24 players.
// - Remote friends/opponents send compact inputs and receive live world snapshots.
// - If no players join within the matchmaking countdown (or signaling fails), starts with AI automatically.

const PEERJS_CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const ROOM_PREFIX = 'dz0-room-';
const PUBLIC_SLOTS = ['dz0-pub-lobby-a', 'dz0-pub-lobby-b'];

function loadPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = PEERJS_CDN;
    script.async = true;
    script.onload = () => (window.Peer ? resolve(window.Peer) : reject(new Error('PeerJS indisponible')));
    script.onerror = () => reject(new Error('Impossible de charger PeerJS'));
    document.head.appendChild(script);
    setTimeout(() => reject(new Error('Timeout PeerJS')), 6000);
  });
}

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export class MultiplayerManager {
  constructor(callbacks) {
    this.cb = callbacks; // { onLobbyUpdate, onStartMatch, onSnapshot, onClientInput, onEvent, onStatus, onFallbackAI }
    this.peer = null;
    this.role = 'offline'; // 'offline' | 'host' | 'client'
    this.roomCode = null;
    this.isPublic = false;
    this.connections = new Map(); // peerId -> { conn, name, skinId }
    this.hostConn = null;
    this.lobbyPlayers = [];
    this.myPeerId = null;
    this.opSeq = 0;
    this.countdownTimer = null;
    this.countdown = 0;
  }

  cleanup() {
    this.opSeq++;
    clearInterval(this.countdownTimer);
    this.countdownTimer = null;
    for (const { conn } of this.connections.values()) {
      try { conn.close(); } catch {}
    }
    this.connections.clear();
    if (this.hostConn) {
      try { this.hostConn.close(); } catch {}
      this.hostConn = null;
    }
    if (this.peer) {
      try { this.peer.destroy(); } catch {}
      this.peer = null;
    }
    this.role = 'offline';
    this.roomCode = null;
    this.isPublic = false;
    this.countdown = 0;
    this.lobbyPlayers = [];
  }

  stopCountdown() {
    clearInterval(this.countdownTimer);
    this.countdownTimer = null;
    this.countdown = 0;
  }

  async _createPeer(preferredId = undefined) {
    const Peer = await loadPeerJS();
    return new Promise((resolve, reject) => {
      const peer = preferredId ? new Peer(preferredId) : new Peer();
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try { peer.destroy(); } catch {}
          reject(new Error('timeout'));
        }
      }, 6000);
      peer.on('open', (id) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ peer, id });
      });
      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          try { peer.destroy(); } catch {}
          reject(err);
        }
      });
    });
  }

  // ===== PRIVATE FRIEND ROOM (HOST) =====
  async createPrivateRoom({ name, skinId }) {
    this.cleanup();
    const seq = this.opSeq;
    const code = generateRoomCode();
    this.roomCode = code;
    this.isPublic = false;
    this.cb.onStatus('Création du salon...');

    try {
      const { peer, id } = await this._createPeer(ROOM_PREFIX + code);
      if (seq !== this.opSeq) { try { peer.destroy(); } catch {} return; }
      this.peer = peer;
      this.myPeerId = id;
      this.role = 'host';
      this.lobbyPlayers = [{ id, name, skinId, isHost: true }];
      this._setupHostListeners(seq);
      this._emitLobby();
    } catch (err) {
      if (seq !== this.opSeq) return;
      this.cb.onFallbackAI('Serveur P2P inaccessible — lancement avec des IA.');
    }
  }

  // ===== PRIVATE FRIEND ROOM (JOIN) =====
  async joinPrivateRoom({ code, name, skinId }) {
    this.cleanup();
    const seq = this.opSeq;
    const clean = String(code || '').trim().toUpperCase().replace(/^DZ-/, '');
    if (clean.length < 3) {
      this.cb.onStatus('Code de salon invalide.');
      return false;
    }
    this.roomCode = clean;
    this.isPublic = false;
    this.cb.onStatus(`Connexion au salon ${clean}...`);

    try {
      const { peer, id } = await this._createPeer();
      if (seq !== this.opSeq) { try { peer.destroy(); } catch {} return false; }
      this.peer = peer;
      this.myPeerId = id;
      this.role = 'client';
      const connected = await this._connectToHost(ROOM_PREFIX + clean, { name, skinId }, 4500, seq);
      if (seq !== this.opSeq) return false;
      if (!connected) {
        this.cleanup();
        this.cb.onStatus(`Salon "${clean}" introuvable.`);
        return false;
      }
      return true;
    } catch {
      if (seq !== this.opSeq) return false;
      this.cleanup();
      this.cb.onFallbackAI('Serveur P2P inaccessible — lancement avec des IA.');
      return false;
    }
  }

  // ===== PUBLIC MATCHMAKING (auto-fallback to AI!) =====
  async startPublicMatchmaking({ name, skinId, waitSeconds = 10 }) {
    this.cleanup();
    const seq = this.opSeq;
    this.isPublic = true;

    // 1. Try joining an existing public waiting lobby first
    try {
      const { peer, id } = await this._createPeer();
      if (seq !== this.opSeq) { try { peer.destroy(); } catch {} return; }
      this.peer = peer;
      this.myPeerId = id;

      for (const slot of PUBLIC_SLOTS) {
        if (seq !== this.opSeq) return;
        const ok = await this._connectToHost(slot, { name, skinId }, 1800, seq);
        if (seq !== this.opSeq) return;
        if (ok) {
          this.role = 'client';
          this.roomCode = 'PUBLIC';
          return;
        }
      }
      try { peer.destroy(); } catch {}
      this.peer = null;
    } catch {
      if (seq !== this.opSeq) return;
      this.cleanup();
      this.cb.onFallbackAI('Aucun serveur dispo — lancement avec des IA !');
      return;
    }

    // 2. No lobby found -> become public lobby host and wait for real players
    for (const slot of PUBLIC_SLOTS) {
      if (seq !== this.opSeq) return;
      try {
        const { peer, id } = await this._createPeer(slot);
        if (seq !== this.opSeq) { try { peer.destroy(); } catch {} return; }
        this.peer = peer;
        this.myPeerId = id;
        this.role = 'host';
        this.roomCode = 'PUBLIC';
        this.lobbyPlayers = [{ id, name, skinId, isHost: true }];
        this._setupHostListeners(seq);
        this._startCountdown(waitSeconds, seq);
        this._emitLobby();
        return;
      } catch {
        // slot already taken, try next
      }
    }

    // 3. Could not host any public slot -> immediate AI fallback
    if (seq !== this.opSeq) return;
    this.cleanup();
    this.cb.onFallbackAI('Aucun joueur trouvé — lancement avec des IA !');
  }

  startCountdown(seconds = 10) {
    if (this.role !== 'host') return;
    this._startCountdown(seconds, this.opSeq);
    this._broadcastLobby();
    this._emitLobby();
  }

  _startCountdown(seconds, seq) {
    clearInterval(this.countdownTimer);
    this.countdown = seconds;
    this.countdownTimer = setInterval(() => {
      if (seq !== this.opSeq) {
        clearInterval(this.countdownTimer);
        return;
      }
      this.countdown--;
      this._broadcastLobby();
      this._emitLobby();
      if (this.countdown <= 0) {
        clearInterval(this.countdownTimer);
        this.countdownTimer = null;
        this.cb.onAutoStart();
      }
    }, 1000);
  }

  _setupHostListeners(seq) {
    this.peer.on('connection', (conn) => {
      if (seq !== this.opSeq) { try { conn.close(); } catch {} return; }
      conn.on('data', (msg) => {
        if (seq !== this.opSeq || !msg || typeof msg !== 'object') return;
        if (msg.type === 'hello') {
          const info = { id: conn.peer, name: String(msg.name || 'Joueur').slice(0, 16), skinId: msg.skinId || 'cobalt', isHost: false };
          this.connections.set(conn.peer, { conn, ...info });
          this.lobbyPlayers.push(info);
          this._broadcastLobby();
          this._emitLobby();
        } else if (msg.type === 'input') {
          this.cb.onClientInput(conn.peer, msg.input);
        }
      });
      conn.on('close', () => {
        if (seq !== this.opSeq) return;
        this.connections.delete(conn.peer);
        this.lobbyPlayers = this.lobbyPlayers.filter((p) => p.id !== conn.peer);
        this._broadcastLobby();
        this._emitLobby();
      });
    });
  }

  _connectToHost(hostPeerId, hello, timeoutMs = 4500, seq = this.opSeq) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        resolve(ok);
      };
      const t = setTimeout(() => {
        try { conn.close(); } catch {}
        finish(false);
      }, timeoutMs);

      let conn;
      try {
        conn = this.peer.connect(hostPeerId, { reliable: true });
      } catch {
        finish(false);
        return;
      }

      conn.on('open', () => {
        if (seq !== this.opSeq) { try { conn.close(); } catch {} finish(false); return; }
        this.hostConn = conn;
        conn.send({ type: 'hello', name: hello.name, skinId: hello.skinId });
        finish(true);
      });
      conn.on('data', (msg) => {
        if (seq !== this.opSeq || !msg || typeof msg !== 'object') return;
        if (msg.type === 'lobby') {
          this.lobbyPlayers = msg.players || [];
          this.countdown = msg.countdown || 0;
          this._emitLobby();
        } else if (msg.type === 'start') {
          this.cb.onStartMatch(msg.payload);
        } else if (msg.type === 'snap') {
          this.cb.onSnapshot(msg.data);
        } else if (msg.type === 'event') {
          this.cb.onEvent(msg.event);
        }
      });
      conn.on('close', () => {
        if (seq === this.opSeq && this.role === 'client') {
          this.cb.onStatus('Connexion avec l’hôte perdue.');
        }
      });
      conn.on('error', () => finish(false));
    });
  }

  _broadcastLobby() {
    const payload = { type: 'lobby', players: this.lobbyPlayers, countdown: this.countdown };
    for (const { conn } of this.connections.values()) {
      try { conn.send(payload); } catch {}
    }
  }

  _emitLobby() {
    this.cb.onLobbyUpdate({
      role: this.role,
      roomCode: this.roomCode,
      isPublic: this.isPublic,
      players: this.lobbyPlayers,
      countdown: this.countdown,
    });
  }

  broadcastStart(payload) {
    clearInterval(this.countdownTimer);
    this.countdownTimer = null;
    for (const { conn } of this.connections.values()) {
      try { conn.send({ type: 'start', payload }); } catch {}
    }
  }

  broadcastSnapshot(data) {
    if (this.role !== 'host' || this.connections.size === 0) return;
    const msg = { type: 'snap', data };
    for (const { conn } of this.connections.values()) {
      try { if (conn.open) conn.send(msg); } catch {}
    }
  }

  broadcastEvent(event) {
    if (this.role !== 'host' || this.connections.size === 0) return;
    const msg = { type: 'event', event };
    for (const { conn } of this.connections.values()) {
      try { if (conn.open) conn.send(msg); } catch {}
    }
  }

  sendInput(input) {
    if (this.role !== 'client' || !this.hostConn || !this.hostConn.open) return;
    try { this.hostConn.send({ type: 'input', input }); } catch {}
  }

  getRemotePlayers() {
    return this.lobbyPlayers.filter((p) => !p.isHost);
  }
}
