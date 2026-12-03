// VibeMatch prototype server: personality-based matching queue + WebRTC signaling relay
const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const { compatibility } = require('./matching');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const MATCH_TICK_MS = 1000;      // run matcher every second
const STRICT_SECONDS = 8;        // first 8s: only high-quality matches
const MIN_THRESHOLD = 0;         // after ~25s, match with anyone available
const REPORT_BAN_LIMIT = 3;      // reports before a device gets banned

const users = new Map();      // socketId -> { id, profile, state, waitingSince, partnerId }
const blockedPairs = new Set(); // "a|b" pairs that must never rematch (thumbs-down / report)
const reportCount = new Map();  // deviceId -> count
const bannedDevices = new Set();
const countedCalls = new Set();
const stats = { matches: 0, calls: 0, thumbsUp: 0, thumbsDown: 0, reports: 0 };

const pairKey = (a, b) => [a, b].sort().join('|');

// Threshold drops the longer someone waits: 70 -> 0 over ~25s
function thresholdFor(waitSec) {
  if (waitSec < STRICT_SECONDS) return 70;
  return Math.max(MIN_THRESHOLD, 70 - (waitSec - STRICT_SECONDS) * 4);
}

function runMatcher() {
  const waiting = [...users.values()].filter(u => u.state === 'waiting');
  if (waiting.length < 2) return;
  const now = Date.now();
  // Build all candidate pairs and take best-first (greedy)
  const pairs = [];
  for (let i = 0; i < waiting.length; i++) {
    for (let j = i + 1; j < waiting.length; j++) {
      const a = waiting[i], b = waiting[j];
      if (a.profile.deviceId === b.profile.deviceId) continue;
      if (blockedPairs.has(pairKey(a.profile.deviceId, b.profile.deviceId))) continue;
      const c = compatibility(a.profile, b.profile);
      // Use the LONGER waiter's patience, so nobody waits forever
      const longerWait = Math.max(now - a.waitingSince, now - b.waitingSince) / 1000;
      if (c.score >= thresholdFor(longerWait)) pairs.push({ a, b, c });
    }
  }
  pairs.sort((x, y) => y.c.score - x.c.score);
  const used = new Set();
  for (const { a, b, c } of pairs) {
    if (used.has(a.id) || used.has(b.id)) continue;
    used.add(a.id); used.add(b.id);
    a.state = b.state = 'in_call';
    a.partnerId = b.id; b.partnerId = a.id;
    stats.matches++;
    a.callId = b.callId = stats.matches;
    const card = p => ({ name: p.name, archetype: p.archetype, intent: p.intent, traits: p.traits });
    io.to(a.id).emit('matched', { initiator: true, partner: card(b.profile), score: c.score, reasons: c.reasons });
    io.to(b.id).emit('matched', { initiator: false, partner: card(a.profile), score: c.score, reasons: c.reasons });
    console.log(`MATCH ${a.profile.name} <-> ${b.profile.name} score=${c.score}`);
  }
}
setInterval(runMatcher, MATCH_TICK_MS);

// Live queue status so waiting users see what's happening
setInterval(() => {
  const now = Date.now();
  for (const u of users.values()) {
    if (u.state !== 'waiting') continue;
    const waitSec = Math.round((now - u.waitingSince) / 1000);
    io.to(u.id).emit('queue', {
      waitSec,
      threshold: Math.round(thresholdFor(waitSec)),
      online: users.size,
      waiting: [...users.values()].filter(x => x.state === 'waiting').length,
    });
  }
}, 1000);

function endCall(user, reason) {
  if (!user || !user.partnerId) return;
  const partner = users.get(user.partnerId);
  user.partnerId = null;
  user.state = 'idle';
  if (partner) {
    user.lastPartnerDevice = partner.profile.deviceId;
    partner.lastPartnerDevice = user.profile.deviceId;
    partner.partnerId = null;
    partner.state = 'idle';
    io.to(partner.id).emit('partner-left', { reason });
  }
}

io.on('connection', socket => {
  socket.on('join', profile => {
    if (!profile || !profile.adult) return socket.emit('rejected', 'You must be 18+ to use VibeMatch.');
    if (bannedDevices.has(profile.deviceId)) return socket.emit('rejected', 'This device has been banned after multiple reports.');
    users.set(socket.id, { id: socket.id, profile, state: 'idle', waitingSince: 0, partnerId: null });
    socket.emit('joined', { online: users.size });
  });

  socket.on('find', () => {
    const u = users.get(socket.id);
    if (!u) return;
    if (u.partnerId) endCall(u, 'next');
    u.state = 'waiting';
    u.waitingSince = Date.now();
  });

  socket.on('cancel', () => {
    const u = users.get(socket.id);
    if (u && u.state === 'waiting') u.state = 'idle';
  });

  // WebRTC signaling relay: only to the current partner
  socket.on('signal', data => {
    const u = users.get(socket.id);
    if (u && u.partnerId) io.to(u.partnerId).emit('signal', data);
  });

  // "Show" handshake: video unblurs only when both tap show (or timer ends client-side)
  socket.on('reveal', () => {
    const u = users.get(socket.id);
    if (u && u.partnerId) io.to(u.partnerId).emit('partner-reveal');
  });

  socket.on('call-connected', () => {
    const u = users.get(socket.id);
    if (u && u.callId && !countedCalls.has(u.callId)) { countedCalls.add(u.callId); stats.calls++; }
  });

  socket.on('leave', reason => endCall(users.get(socket.id), reason === 'next' ? 'next' : 'left'));

  // Vibe check after each call; thumbs-down means this pair never rematches
  socket.on('rate', ({ up }) => {
    const u = users.get(socket.id);
    if (!u) return;
    up ? stats.thumbsUp++ : stats.thumbsDown++;
    if (!up && u.lastPartnerDevice) blockedPairs.add(pairKey(u.profile.deviceId, u.lastPartnerDevice));
  });

  socket.on('report', ({ reason }) => {
    const u = users.get(socket.id);
    if (!u || !u.partnerId) return;
    const partner = users.get(u.partnerId);
    if (!partner) return;
    stats.reports++;
    const dev = partner.profile.deviceId;
    blockedPairs.add(pairKey(u.profile.deviceId, dev));
    const n = (reportCount.get(dev) || 0) + 1;
    reportCount.set(dev, n);
    console.log(`REPORT against ${partner.profile.name} (${n}x): ${reason}`);
    endCall(u, 'ended');
    if (n >= REPORT_BAN_LIMIT) {
      bannedDevices.add(dev);
      io.to(partner.id).emit('rejected', 'This device has been banned after multiple reports.');
      users.delete(partner.id);
    }
  });

  socket.on('disconnect', () => {
    const u = users.get(socket.id);
    endCall(u, 'disconnected');
    users.delete(socket.id);
  });
});

app.get('/api/stats', (req, res) => res.json({ online: users.size, ...stats }));

server.listen(PORT, () => console.log(`VibeMatch running on http://localhost:${PORT}`));
