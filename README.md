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

## Put it online (free, ~5 min) — to test across phones/laptops
1. Push this folder to a GitHub repo
2. On render.com → New → Web Service → pick the repo
3. Build command `npm install`, start command `npm start`
4. You get an `https://….onrender.com` link — share it with friends

Live stats: `/api/stats`

## Prototype limits (what to build next)
- Data is in memory: a server restart clears everything. Next: database (Postgres/Firebase) + phone OTP login
- Only STUN servers: around 10–15% of users on strict networks (some corporate/college Wi-Fi, mobile carriers) won't connect. Next: add a TURN server (Twilio, Metered or self-hosted coturn)
- 18+ is self-declared. Next: age-estimation check (e.g. Yoti) at signup
- No automatic moderation. Next: real-time nudity detection on frames + human review of reports
- The 👍/👎 data is collected but doesn't yet re-train the weights
