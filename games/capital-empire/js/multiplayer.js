// Gestionnaire multijoueur P2P WebRTC (PeerJS) pour Monopolis — 100 % compatible GitHub Pages.
// Architecture hôte-autoritaire : l'hôte valide les dés, achats, échanges et règles puis synchronise l'état.

const PEERJS_CDN = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const ROOM_PREFIX = 'mnpl-room-';

function loadPeerJS() {
  if (window.Peer) return Promise.resolve(window.Peer);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${PEERJS_CDN}"]`);
    if (existing) {
      existing.addEventListener('load', () => (window.Peer ? resolve(window.Peer) : reject(new Error('PeerJS indisponible'))));
      existing.addEventListener('error', () => reject(new Error('Impossible de charger PeerJS')));
      setTimeout(() => reject(new Error('Timeout PeerJS')), 6500);
      return;
    }
    const script = document.createElement('script');
    script.src = PEERJS_CDN;
    script.async = true;
    script.onload = () => (window.Peer ? resolve(window.Peer) : reject(new Error('PeerJS indisponible')));
    script.onerror = () => reject(new Error('Impossible de charger PeerJS'));
    document.head.appendChild(script);
    setTimeout(() => reject(new Error('Timeout PeerJS')), 6500);
  });
}

export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export function sanitizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4);
}

function sanitizeName(raw) {
  const s = String(raw || '').trim().slice(0, 14);
  return s || 'Joueur';
}

export class RoomMultiplayer {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.peer = null;
    this.role = 'offline'; // 'offline' | 'host' | 'client'
    this.roomCode = null;
    this.myPeerId = null;
    this.hostConn = null;
    this.connections = new Map(); // peerId -> { conn, id, name, isHost }
    this.lobbyPlayers = [];
    this.matchStarted = false;
    this.opSeq = 0;
    this.maxPlayers = 4;
  }

  cleanup() {
    this.opSeq++;
    for (const entry of this.connections.values()) {
      try { entry.conn.close(); } catch {}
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
    this.myPeerId = null;
    this.matchStarted = false;
    this.lobbyPlayers = [];
  }

  setMatchStarted(val) {
    this.matchStarted = !!val;
  }

  _emitStatus(msg) {
    if (this.cb.onStatus) this.cb.onStatus(msg);
  }

  _emitError(msg) {
    if (this.cb.onError) this.cb.onError(msg);
  }

  _emitLobby() {
    if (this.cb.onLobbyUpdate) {
      this.cb.onLobbyUpdate({
        role: this.role,
        roomCode: this.roomCode,
        players: this.lobbyPlayers.map((p) => ({ ...p })),
        maxPlayers: this.maxPlayers,
        matchStarted: this.matchStarted,
      });
    }
  }

  _broadcastLobby() {
    const msg = { type: 'lobby', players: this.lobbyPlayers };
    for (const { conn } of this.connections.values()) {
      try { if (conn.open) conn.send(msg); } catch {}
    }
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
      }, 6500);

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

  async createRoom({ name } = {}) {
    this.cleanup();
    const seq = this.opSeq;
    const cleanName = sanitizeName(name);
    this._emitStatus('Création du salon…');

    for (let attempt = 0; attempt < 2; attempt++) {
      const code = generateRoomCode();
      this.roomCode = code;
      try {
        const { peer, id } = await this._createPeer(ROOM_PREFIX + code);
        if (seq !== this.opSeq) {
          try { peer.destroy(); } catch {}
          return false;
        }
        this.peer = peer;
        this.myPeerId = id;
        this.role = 'host';
        this.lobbyPlayers = [{ id, name: cleanName, isHost: true }];
        this._setupHostListeners(seq);
        this._emitStatus('En attente de joueurs (partage le code ou le lien).');
        this._emitLobby();
        return true;
      } catch (err) {
        if (seq !== this.opSeq) return false;
        if (err && err.type === 'unavailable-id' && attempt === 0) continue;
        this.cleanup();
        this._emitError('Serveur P2P momentanément indisponible. Réessaie dans un instant.');
        this._emitLobby();
        return false;
      }
    }
    return false;
  }

  async joinRoom({ code, name } = {}) {
    const clean = sanitizeRoomCode(code);
    if (clean.length < 3) {
      this._emitError('Entre un code de salon valide (4 caractères).');
      return false;
    }
    this.cleanup();
    const seq = this.opSeq;
    const cleanName = sanitizeName(name);
    this.roomCode = clean;
    this._emitStatus(`Connexion au salon ${clean}…`);

    try {
      const { peer, id } = await this._createPeer();
      if (seq !== this.opSeq) {
        try { peer.destroy(); } catch {}
        return false;
      }
      this.peer = peer;
      this.myPeerId = id;
      this.role = 'client';

      const result = await this._connectToHost(ROOM_PREFIX + clean, cleanName, 6000, seq);
      if (seq !== this.opSeq) return false;
      if (!result.ok) {
        this.cleanup();
        this._emitError(result.reason || `Salon « ${clean} » introuvable ou fermé.`);
        this._emitLobby();
        return false;
      }
      this._emitStatus(`Connecté au salon ${clean}.`);
      return true;
    } catch {
      if (seq !== this.opSeq) return false;
      this.cleanup();
      this._emitError(`Impossible de joindre le salon « ${clean} ».`);
      this._emitLobby();
      return false;
    }
  }

  updateMyName(name) {
    const clean = sanitizeName(name);
    if (this.role === 'host') {
      const me = this.lobbyPlayers.find((p) => p.isHost);
      if (me) me.name = clean;
      this._broadcastLobby();
      this._emitLobby();
    } else if (this.role === 'client' && this.hostConn && this.hostConn.open) {
      try { this.hostConn.send({ type: 'rename', name: clean }); } catch {}
    }
  }

  _setupHostListeners(seq) {
    this.peer.on('connection', (conn) => {
      if (seq !== this.opSeq) {
        try { conn.close(); } catch {}
        return;
      }
      conn.on('data', (msg) => {
        if (seq !== this.opSeq || !msg || typeof msg !== 'object') return;
        if (msg.type === 'hello') {
          if (this.matchStarted) {
            try { conn.send({ type: 'reject', reason: 'La partie a déjà commencé.' }); } catch {}
            setTimeout(() => { try { conn.close(); } catch {} }, 120);
            return;
          }
          if (this.lobbyPlayers.length >= this.maxPlayers) {
            try { conn.send({ type: 'reject', reason: `Ce salon est complet (${this.maxPlayers}/${this.maxPlayers}).` }); } catch {}
            setTimeout(() => { try { conn.close(); } catch {} }, 120);
            return;
          }
          if (this.connections.has(conn.peer)) return;
          const info = { id: conn.peer, name: sanitizeName(msg.name), isHost: false };
          this.connections.set(conn.peer, { conn, ...info });
          this.lobbyPlayers.push(info);
          this._broadcastLobby();
          this._emitLobby();
        } else if (msg.type === 'rename') {
          const clean = sanitizeName(msg.name);
          const entry = this.connections.get(conn.peer);
          if (entry) entry.name = clean;
          const lp = this.lobbyPlayers.find((p) => p.id === conn.peer);
          if (lp) lp.name = clean;
          this._broadcastLobby();
          this._emitLobby();
        } else if (msg.type === 'action') {
          if (this.cb.onClientAction) this.cb.onClientAction(conn.peer, msg.action);
        }
      });

      conn.on('close', () => {
        if (seq !== this.opSeq) return;
        const had = this.connections.has(conn.peer);
        this.connections.delete(conn.peer);
        if (!this.matchStarted) {
          this.lobbyPlayers = this.lobbyPlayers.filter((p) => p.id !== conn.peer);
          this._broadcastLobby();
          this._emitLobby();
        } else if (had && this.cb.onPeerLeftInGame) {
          this.cb.onPeerLeftInGame(conn.peer);
        }
      });
    });
  }

  _connectToHost(hostPeerId, name, timeoutMs, seq) {
    return new Promise((resolve) => {
      let settled = false;
      let conn;
      const finish = (ok, reason = '') => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ ok, reason });
      };

      const timer = setTimeout(() => {
        try { if (conn) conn.close(); } catch {}
        finish(false, `Salon « ${this.roomCode} » introuvable ou fermé.`);
      }, timeoutMs);

      try {
        conn = this.peer.connect(hostPeerId, { reliable: true });
      } catch {
        finish(false, 'Connexion impossible.');
        return;
      }

      conn.on('open', () => {
        if (seq !== this.opSeq) {
          try { conn.close(); } catch {}
          finish(false, 'Annulé.');
          return;
        }
        this.hostConn = conn;
        try { conn.send({ type: 'hello', name }); } catch {}
      });

      conn.on('data', (msg) => {
        if (seq !== this.opSeq || !msg || typeof msg !== 'object') return;
        if (msg.type === 'lobby') {
          this.lobbyPlayers = Array.isArray(msg.players) ? msg.players : [];
          this._emitLobby();
          finish(true);
        } else if (msg.type === 'reject') {
          finish(false, msg.reason || 'Connexion refusée.');
        } else if (msg.type === 'start') {
          this.matchStarted = true;
          if (this.cb.onStartMatch) this.cb.onStartMatch(msg.payload);
        } else if (msg.type === 'state') {
          if (this.cb.onState) this.cb.onState(msg.state, msg.fx || null);
        } else if (msg.type === 'event') {
          if (this.cb.onEvent) this.cb.onEvent(msg.event);
        }
      });

      conn.on('close', () => {
        if (!settled) {
          finish(false, `Salon « ${this.roomCode} » introuvable ou fermé.`);
          return;
        }
        if (seq === this.opSeq && this.role === 'client') {
          if (this.cb.onHostDisconnected) this.cb.onHostDisconnected('Connexion avec l’hôte perdue.');
        }
      });

      conn.on('error', () => finish(false, `Salon « ${this.roomCode} » introuvable ou fermé.`));
    });
  }

  broadcastStart(payloadOrFn) {
    this.matchStarted = true;
    for (const [peerId, { conn }] of this.connections.entries()) {
      const payload = typeof payloadOrFn === 'function' ? payloadOrFn(peerId) : payloadOrFn;
      try { if (conn.open) conn.send({ type: 'start', payload }); } catch {}
    }
  }

  broadcastState(stateOrFn, fx = null) {
    if (this.role !== 'host') return;
    for (const [peerId, { conn }] of this.connections.entries()) {
      const state = typeof stateOrFn === 'function' ? stateOrFn(peerId) : stateOrFn;
      try { if (conn.open) conn.send({ type: 'state', state, fx }); } catch {}
    }
  }

  broadcastEvent(event) {
    if (this.role !== 'host') return;
    const msg = { type: 'event', event };
    for (const { conn } of this.connections.values()) {
      try { if (conn.open) conn.send(msg); } catch {}
    }
  }

  sendToPeer(peerId, event) {
    if (this.role !== 'host') return;
    const entry = this.connections.get(peerId);
    if (entry && entry.conn.open) {
      try { entry.conn.send({ type: 'event', event }); } catch {}
    }
  }

  sendAction(action) {
    if (this.role !== 'client' || !this.hostConn || !this.hostConn.open) return false;
    try {
      this.hostConn.send({ type: 'action', action });
      return true;
    } catch {
      return false;
    }
  }
}
