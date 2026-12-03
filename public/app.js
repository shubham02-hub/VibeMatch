// VibeMatch client: onboarding test -> profile -> matching queue -> WebRTC call
const $ = id => document.getElementById(id);
// Server address comes from config.js (blank = same site that served this page).
// On Netlify, config.js must point to the Render server URL.
const SERVER_URL = (window.VIBEMATCH_SERVER || '').replace(/\/$/, '') || undefined;
const SERVER_OK = typeof io === 'function';
const socket = SERVER_OK ? io(SERVER_URL, { transports: ['websocket', 'polling'] }) : { on() {}, emit() {}, connected: false };
const warn = msg => { const w = document.getElementById('srv-warn'); w.innerHTML = msg; w.classList.toggle('hidden', !msg); };
if (!SERVER_OK) warn('⚠️ Could not load the chat library — check your internet connection. You can still take the test.');
let triedConnect = 0;
socket.on('connect', () => {
  warn('');
  // Count one visit per browser tab session (not on every reconnect)
  if (!sessionStorage.getItem('vm_visit_counted')) { socket.emit('visit'); sessionStorage.setItem('vm_visit_counted', '1'); }
});
socket.on('counter', ({ live, total }) => {
  $('lb-live').textContent = live.toLocaleString('en-IN');
  $('lb-total').textContent = Math.max(total, 1).toLocaleString('en-IN');
  $('live-badge').classList.remove('hidden');
});
socket.on('connect_error', () => {
  triedConnect++;
  warn(triedConnect < 12
    ? '⏳ Waking up the matching server… (free hosting can take up to a minute the first time)'
    : '⚠️ Can\'t reach the matching server. Check the URL in <code>config.js</code> and that the server is running.');
});

// ---------- Personality test (BFI-10, Rammstedt & John 2007) ----------
const ITEMS = [
  { t: 'is reserved', k: 'E', r: true },
  { t: 'is generally trusting', k: 'A' },
  { t: 'tends to be lazy', k: 'C', r: true },
  { t: 'is relaxed, handles stress well', k: 'N', r: true },
  { t: 'has few artistic interests', k: 'O', r: true },
  { t: 'is outgoing, sociable', k: 'E' },
  { t: 'tends to find fault with others', k: 'A', r: true },
  { t: 'does a thorough job', k: 'C' },
  { t: 'gets nervous easily', k: 'N' },
  { t: 'has an active imagination', k: 'O' },
];
const INTENTS = [
  { id: 'Casual chat', e: '☕', d: 'Light, fun, random' },
  { id: 'Deep talk', e: '🌙', d: 'Life, ideas, feelings' },
  { id: 'Debate & ideas', e: '⚡', d: 'Opinions, hot takes' },
  { id: 'Practice English', e: '🗣️', d: 'Speak & improve' },
];
const TRAIT_NAMES = { O: 'Openness', C: 'Conscientiousness', E: 'Extraversion', A: 'Agreeableness', N: 'Emotional sensitivity' };

const answers = new Array(ITEMS.length).fill(0);
let intent = null;
let profile = JSON.parse(localStorage.getItem('vm_profile') || 'null');

// One id per browser tab (lets you test with two tabs on one laptop)
let deviceId = sessionStorage.getItem('vm_device');
if (!deviceId) { deviceId = crypto.randomUUID(); sessionStorage.setItem('vm_device', deviceId); }

function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
  document.body.classList.toggle('in-call', id === 's-call');
}
function toast(msg, ms = 2500) {
  const t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.add('hidden'), ms);
}

function scoreTraits() {
  const sum = { O: 0, C: 0, E: 0, A: 0, N: 0 };
  ITEMS.forEach((it, i) => { sum[it.k] += it.r ? 6 - answers[i] : answers[i]; });
  for (const k in sum) sum[k] = sum[k] / 2; // 1–5 scale
  return sum;
}

function archetype(t) {
  const hi = v => v >= 3.5, lo = v => v <= 2.5;
  if (hi(t.E) && hi(t.O)) return ['The Spark', 'High energy and full of ideas. You make conversations move fast and go to unexpected places.'];
  if (hi(t.E) && hi(t.A)) return ['The Connector', 'Warm and social. People open up to you quickly, and you like making others feel included.'];
  if (hi(t.O) && lo(t.E)) return ['The Dreamer', 'Quiet on the outside, a lot going on inside. You enjoy deep, thoughtful conversations.'];
  if (hi(t.A) && lo(t.E)) return ['The Listener', 'Calm, kind and patient. You are the person people want to talk to about real things.'];
  if (hi(t.C) && lo(t.N)) return ['The Anchor', 'Grounded and reliable. You bring a steady, focused energy to any chat.'];
  if (hi(t.E)) return ['The Performer', 'You light up the room and like to keep things lively.'];
  return ['The Explorer', 'A balanced mix. You adapt to whoever is across from you.'];
}

// ---------- Welcome ----------
// Button is always clickable; it tells you what's missing instead of silently staying grey
function welcomeError() {
  if (!$('in-name').value.trim()) return 'Enter your first name';
  if (!$('in-adult').checked) return 'Please confirm you are 18 or older';
  if (!$('in-rules').checked) return 'Please accept the community rules';
  return '';
}
const validateWelcome = () => { $('btn-start').classList.toggle('dim', !!welcomeError()); $('welcome-err').textContent = ''; };
['in-name', 'in-adult', 'in-rules'].forEach(id => ['input', 'change', 'keyup'].forEach(ev => $(id).addEventListener(ev, validateWelcome)));
validateWelcome();
if (profile) { $('in-name').value = profile.name; $('welcome-back').classList.remove('hidden'); }
$('link-skip').onclick = e => {
  e.preventDefault();
  if (!($('in-adult').checked && $('in-rules').checked)) return toast('Please confirm 18+ and the community rules first');
  renderProfile(); show('s-profile');
};
$('btn-start').onclick = () => {
  const err = welcomeError();
  if (err) { $('welcome-err').textContent = err; return; }
  buildQuiz(); updateQuiz(); show('s-quiz');
};

// ---------- Quiz ----------
function buildQuiz() {
  const box = $('quiz-items');
  box.innerHTML = '<div class="likert-legend"><span>1 = disagree</span><span>5 = agree</span></div>';
  ITEMS.forEach((it, i) => {
    const row = document.createElement('div'); row.className = 'q';
    row.innerHTML = `<span>${it.t}</span><div class="likert">${[1,2,3,4,5].map(v => `<button data-v="${v}">${v}</button>`).join('')}</div>`;
    row.querySelectorAll('button').forEach(b => b.onclick = () => {
      answers[i] = +b.dataset.v;
      row.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      updateQuiz();
    });
    box.appendChild(row);
  });
  const grid = $('intent-grid'); grid.innerHTML = '';
  INTENTS.forEach(o => {
    const b = document.createElement('button'); b.className = 'intent';
    b.innerHTML = `<b>${o.e}</b>${o.id}<div class="small muted" style="margin-top:2px">${o.d}</div>`;
    b.onclick = () => { intent = o.id; grid.querySelectorAll('.intent').forEach(x => x.classList.toggle('on', x === b)); updateQuiz(); };
    grid.appendChild(b);
  });
}
function updateQuiz() {
  const done = answers.filter(Boolean).length + (intent ? 1 : 0);
  $('quiz-bar').style.width = (done / (ITEMS.length + 1) * 100) + '%';
  $('btn-quiz-done').disabled = done < ITEMS.length + 1;
}
$('btn-quiz-done').onclick = () => {
  const traits = scoreTraits();
  const [arch, desc] = archetype(traits);
  profile = { name: $('in-name').value.trim(), traits, intent, archetype: arch, desc };
  localStorage.setItem('vm_profile', JSON.stringify(profile));
  renderProfile(); show('s-profile');
};

// ---------- Profile ----------
function renderProfile() {
  profile.name = $('in-name').value.trim() || profile.name;
  $('p-archetype').textContent = profile.archetype;
  $('p-desc').textContent = profile.desc;
  $('p-intent').textContent = profile.intent;
  $('p-traits').innerHTML = Object.entries(TRAIT_NAMES).map(([k, n]) =>
    `<div class="trait"><div class="lbl"><span>${n}</span><span>${profile.traits[k].toFixed(1)}/5</span></div><div class="bar"><div style="width:${(profile.traits[k] - 1) / 4 * 100}%"></div></div></div>`).join('');
}
$('link-retake').onclick = e => { e.preventDefault(); answers.fill(0); intent = null; buildQuiz(); updateQuiz(); show('s-quiz'); };

// ---------- Media ----------
let localStream = null;
async function getMedia() {
  if (localStream) return localStream;
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: true });
  } catch (err) {
    toast('No camera found — using an avatar instead', 3500);
    localStream = avatarStream();
  }
  $('v-local').srcObject = localStream;
  $('v-preview').srcObject = localStream;
  return localStream;
}
// Fallback: animated avatar so the app still works without a camera
function avatarStream() {
  const c = document.createElement('canvas'); c.width = 480; c.height = 640;
  const g = c.getContext('2d'); let f = 0;
  (function draw() {
    f++;
    const grad = g.createLinearGradient(0, 0, 480, 640);
    grad.addColorStop(0, `hsl(${(f) % 360},70%,55%)`); grad.addColorStop(1, `hsl(${(f + 120) % 360},70%,45%)`);
    g.fillStyle = grad; g.fillRect(0, 0, 480, 640);
    g.fillStyle = '#fff'; g.font = 'bold 200px Space Grotesk, sans-serif'; g.textAlign = 'center';
    g.fillText((profile?.name || '?')[0].toUpperCase(), 240, 390 + Math.sin(f / 15) * 12);
    requestAnimationFrame(draw);
  })();
  return c.captureStream(24);
}

// ---------- Matching ----------
$('btn-match').onclick = async () => {
  if (!socket.connected) return toast('Still connecting to the matching server — try again in a few seconds', 3500);
  await getMedia();
  await loadIce();
  socket.emit('join', { ...profile, deviceId, adult: true }); // re-sent so a retaken test updates the server
  startSearch();
};
function startSearch() {
  show('s-matching');
  $('q-status').textContent = 'Looking for a strong match';
  $('q-meter').style.width = '100%';
  socket.emit('find');
}
$('btn-cancel').onclick = () => { socket.emit('cancel'); show('s-profile'); };

socket.on('queue', q => {
  $('q-meter').style.width = q.threshold + '%';
  $('q-status').textContent = q.threshold >= 70
    ? 'Looking for a strong match'
    : q.threshold > 0 ? `Widening the search… (min match ${q.threshold}%)` : 'Matching with the next person online';
  $('q-meta').textContent = `Waiting ${q.waitSec}s · ${q.online} online · ${q.waiting} in queue`;
});
socket.on('rejected', msg => { alert(msg); location.reload(); });

// ---------- Call (WebRTC) ----------
let ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
let iceSource = 'stun-only';
async function loadIce() {
  try {
    const r = await new Promise((res, rej) => {
      socket.emit('get-ice', res);
      setTimeout(() => rej(new Error('timeout')), 8000);
    });
    ICE = { iceServers: r.servers };
    iceSource = r.source;
    console.log('ICE source:', r.source);
    if (r.source.startsWith('stun-only')) toast('No TURN relay set — calls may fail on mobile data', 4000);
  } catch (e) { console.warn('ICE fetch failed, using STUN only'); }
}
let pc = null, pendingIce = [], revealTimer = null, meRevealed = false, partnerRevealed = false, inCall = false;

socket.on('matched', async ({ initiator, partner, score, reasons }) => {
  inCall = true;
  $('m-name').textContent = partner.name;
  $('m-arch').textContent = partner.archetype;
  $('m-score').textContent = score;
  $('m-reasons').innerHTML = reasons.map(r => `<span>${r}</span>`).join('');
  $('connecting').classList.remove('hidden');
  resetReveal();
  show('s-call');

  pc = new RTCPeerConnection(ICE);
  pendingIce = [];
  localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
  pc.ontrack = e => { $('v-remote').srcObject = e.streams[0]; };
  pc.onicecandidate = e => { if (e.candidate) socket.emit('signal', { ice: e.candidate }); };
  pc.onconnectionstatechange = () => {
    if (!pc) return;
    if (pc.connectionState === 'connected') {
      $('connecting').classList.add('hidden'); socket.emit('call-connected');
      logRoute();
    }
    if (pc.connectionState === 'failed') {
      toast(iceSource.startsWith('stun-only') ? 'Connection failed: TURN relay not set up on the server' : 'Connection failed — finding someone else', 5000);
      leaveCall('Connection failed');
    }
  };
  if (initiator) {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('signal', { sdp: pc.localDescription });
  }
});

socket.on('signal', async ({ sdp, ice }) => {
  if (!pc) return;
  if (sdp) {
    await pc.setRemoteDescription(sdp);
    if (sdp.type === 'offer') {
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('signal', { sdp: pc.localDescription });
    }
    for (const c of pendingIce) await pc.addIceCandidate(c).catch(() => {});
    pendingIce = [];
  } else if (ice) {
    if (pc.remoteDescription) await pc.addIceCandidate(ice).catch(() => {});
    else pendingIce.push(ice);
  }
});

// Blur-first safety: remote video unblurs when both tap "Show" or after 10s
function resetReveal() {
  clearInterval(revealTimer);
  meRevealed = partnerRevealed = false;
  $('v-remote').classList.add('blurred');
  $('reveal-overlay').classList.remove('hidden');
  $('btn-reveal').classList.remove('hidden');
  $('reveal-wait').textContent = '';
  let n = 10; $('reveal-count').textContent = n;
  revealTimer = setInterval(() => {
    n--; $('reveal-count').textContent = n;
    if (n <= 0) unblur();
  }, 1000);
}
function unblur() {
  clearInterval(revealTimer);
  $('v-remote').classList.remove('blurred');
  $('reveal-overlay').classList.add('hidden');
}
$('btn-reveal').onclick = () => {
  meRevealed = true; socket.emit('reveal');
  $('btn-reveal').classList.add('hidden');
  if (partnerRevealed) unblur(); else $('reveal-wait').textContent = 'Waiting for them to tap Show…';
};
socket.on('partner-reveal', () => { partnerRevealed = true; if (meRevealed) unblur(); });

// Debug helper: shows in console whether the call went direct or through the TURN relay
async function logRoute() {
  try {
    const st = await pc.getStats();
    st.forEach(r => {
      if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') {
        const local = st.get(r.localCandidateId);
        console.log('Call route:', local && local.candidateType === 'relay' ? 'via TURN relay' : 'direct (' + (local && local.candidateType) + ')');
      }
    });
  } catch (e) {}
}

function closePeer() {
  inCall = false;
  clearInterval(revealTimer);
  if (pc) { pc.ontrack = pc.onicecandidate = pc.onconnectionstatechange = null; pc.close(); pc = null; }
  $('v-remote').srcObject = null;
}
function leaveCall(reason) {
  socket.emit('leave', 'next');
  closePeer();
  askRating(reason);
}
socket.on('partner-left', ({ reason }) => {
  if (!inCall) return;
  closePeer();
  askRating(reason === 'next' ? 'They skipped to the next person' : 'They left the call');
});

// Controls
$('btn-next').onclick = () => leaveCall('You skipped');
$('btn-end').onclick = () => { socket.emit('leave'); closePeer(); show('s-profile'); };
$('btn-mic').onclick = () => {
  const t = localStream.getAudioTracks()[0]; if (!t) return;
  t.enabled = !t.enabled; $('btn-mic').classList.toggle('off', !t.enabled);
};
$('btn-cam').onclick = () => {
  const t = localStream.getVideoTracks()[0]; if (!t) return;
  t.enabled = !t.enabled; $('btn-cam').classList.toggle('off', !t.enabled);
};

// Rating -> then straight to next match (Omegle-style flow)
function askRating(reason) {
  $('rate-reason').textContent = reason;
  $('m-rate').classList.remove('hidden');
}
document.querySelectorAll('.rate').forEach(b => b.onclick = () => {
  socket.emit('rate', { up: b.dataset.up === '1' });
  $('m-rate').classList.add('hidden');
  startSearch();
});
$('rate-skip').onclick = e => { e.preventDefault(); $('m-rate').classList.add('hidden'); startSearch(); };

// Report
$('btn-report').onclick = () => $('m-report').classList.remove('hidden');
$('report-cancel').onclick = e => { e.preventDefault(); $('m-report').classList.add('hidden'); };
document.querySelectorAll('.rep').forEach(b => b.onclick = () => {
  socket.emit('report', { reason: b.dataset.r });
  $('m-report').classList.add('hidden');
  closePeer();
  toast('Reported. You will never be matched with them again.');
  startSearch();
});
