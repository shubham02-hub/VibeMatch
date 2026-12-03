# VibeMatch — personality-matched random video chat (prototype)

Omegle-style instant video chat, but you are matched on personality instead of at random.

## Flow
1. **Welcome**: name, 18+ confirmation, community rules
2. **Vibe test**: 10-question Big Five test (BFI-10) + chat mood (Casual / Deep talk / Debate / Practice English)
3. **Profile**: archetype (The Spark, The Listener, The Dreamer…) + trait bars
4. **Matching queue**: strict 70% match for the first 8 seconds, then the bar drops step by step, so nobody waits forever
5. **Auto video call** (WebRTC, peer-to-peer): partner card with match % and reasons. Video stays **blurred until both tap Show, or for 10 seconds**
6. **Next / Report / End**: after every call a 👍/👎 vibe check. 👎 or a report means that pair never matches again. 3 reports = device banned

## Matching logic (`matching.js`)
| Trait | Rule | Weight |
|---|---|---|
| Openness | similar | 25% |
| Agreeableness | similar | 20% |
| Conscientiousness | similar | 15% |
| Extraversion | small gap (~1 pt): talker + listener | 20% |
| Neuroticism | lower combined = calmer chat | 20% |
| Same mood/intent | +15 bonus, different = −10 | — |

## Run locally
```bash
npm install
npm start
# open http://localhost:3000 in TWO browser windows (e.g. Chrome + Chrome incognito)
```
Camera only works on `localhost` or `https`. With no camera, the app uses an animated avatar.

## Put it online: website on Netlify + server on Render
Netlify only hosts static websites, and it can't run the always-on matching/video server. So:
- **Render** runs `server.js` (matching + call setup)
- **Netlify** hosts the `public` folder (the website people open)

**A. Server on Render**
1. Upload this whole folder to a GitHub repo (no `node_modules`)
2. render.com → New → Web Service → pick the repo
3. Build `npm install` · Start `npm start` · Plan: Free → Deploy
4. Copy the URL, e.g. `https://vibematch-server.onrender.com` (check `/health` shows "ok")

**B. Connect the website to the server**
Open `public/config.js` and paste the Render URL:
```js
window.VIBEMATCH_SERVER = "https://vibematch-server.onrender.com";
```
Commit/push this change to GitHub.

**C. Website on Netlify**
1. app.netlify.com → Add new site → Import from Git → pick the same repo
2. Netlify reads `netlify.toml` (publish folder = `public`, no build) → Deploy
3. You get `https://your-name.netlify.app` → share it
   (Quick alternative: drag the `public` folder onto app.netlify.com/drop)

**D. (Optional, recommended) Lock the server to your site**
Render → your service → Environment → add `CLIENT_ORIGIN` = `https://your-name.netlify.app`

The free Render plan puts the server to sleep after ~15 min with no visitors. The site then shows "Waking up the matching server…" for up to a minute.

Live stats: `/api/stats`

## Prototype limits (what to build next)
- Data is in memory: a server restart clears everything. Next: database (Postgres/Firebase) + phone OTP login
- Only STUN servers: around 10–15% of users on strict networks (some corporate/college Wi-Fi, mobile carriers) won't connect. Next: add a TURN server (Twilio, Metered or self-hosted coturn)
- 18+ is self-declared. Next: age-estimation check (e.g. Yoti) at signup
- No automatic moderation. Next: real-time nudity detection on frames + human review of reports
- The 👍/👎 data is collected but doesn't yet re-train the weights

## Fix "Connection failed" — add a TURN relay (required for mobile data / college Wi-Fi)
STUN only works when both networks allow a direct link. Most mobile networks and campus Wi-Fi don't, so the call needs a TURN relay.
1. Sign up free at metered.ca (Open Relay, 20 GB/month free) → create an app (the app name becomes `yourapp.metered.live`)
2. Dashboard → TURN Server → Add Credential → copy its **API key**
3. Render → your service → Environment → add `METERED_APP` = `yourapp` and `METERED_API_KEY` = the key → Save (it redeploys)
4. Check: open `https://<your-render-url>/api/ice` — it must say `"source":"metered"`

Alternative: Cloudflare TURN (1 TB free) → set `CF_TURN_KEY_ID` + `CF_TURN_API_TOKEN` instead.
In the browser console (F12) each call logs `Call route: via TURN relay` or `direct`.

## Live counter (corner badge: "● 12 live · 3,480 visits")
- **Live** = browsers on the site right now. **Visits** = total visits ever (one per browser tab session; reloads don't double-count).
- To keep the total forever (Render's free plan wipes memory when it sleeps): create a free Redis database at upstash.com → copy the REST URL and token → add on Render:
  `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`
- Full numbers: `https://<your-render-url>/api/stats`
