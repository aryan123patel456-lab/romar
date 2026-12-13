# ROAMR

Backend and web app in one zero-dependency Node process (Node >= 22.13).

    node server.js       # then open http://localhost:3000
    npm test             # API tests (mock map services, no internet needed)
    npm run test:ui      # browser test (needs Python Playwright + Chromium)

## Use it on your phone (important for GPS)
Browsers only allow GPS on HTTPS or localhost. Open http://localhost:3000 on the same computer, or put the
server behind HTTPS (any host, or a free tunnel such as `cloudflared tunnel --url http://localhost:3000`).
Over plain http on a LAN IP, live GPS will be blocked and the app will say "GPS needs HTTPS".

## If search or location does not work
Open the app, go to Profile, tap "Test location, search and maps". It checks HTTPS, location permission, GPS, your server and every
map service (from the server and from your browser) and shows exactly which one fails. Search tries the server first (Photon, then
Nominatim, then Open-Meteo), then your own browser directly, then a built-in list of about 140 major cities and tourist towns.
Long-press the map to drop a pin, set your location by hand, or get directions. The map style button switches Dark, Standard and Satellite.

## Map data (why nearby places now work more reliably)
The browser no longer calls Nominatim, OSRM or Overpass directly. Your server does, with a User-Agent,
caching, a 1 request/second queue for Nominatim, Overpass mirror fallback and an automatically widening
search radius. These are free public services for prototypes. Set NOMINATIM_URL, OSRM_URL and OVERPASS_URLS
to your own or a paid provider when you grow. See .env.example.

## Ride companion (free AI chat)
Works in two modes. With no configuration it is an offline companion (nearest petrol pump, hospital, food,
your location, speed, ride time, facts, tips; all from real data). Set CHAT_API_URL, CHAT_MODEL and optionally
CHAT_API_KEY for open conversation with any OpenAI-compatible provider. Voice input uses the browser speech
recognition (Chrome sends audio to its speech service); replies use the browser voice.

## Google Maps
Set `GOOGLE_MAPS_API_KEY` (or paste it at first run). The server hands it to the browser, so it is never in the files or git.
Because a browser key is visible in network traffic, restrict it in Google Cloud: Application restriction = HTTP referrers (your site and
localhost), API restriction = Maps JavaScript API, Geocoding API, Directions API. Turn on billing and set a budget alert. With a key, ROAMR
uses Google map tiles and styles, live traffic, Google search and place names, and two-wheeler routes (avoid tolls/highways supported).
If the key is wrong, restricted, or billing is off, the app switches itself to OpenStreetMap. Profile > Map engine switches by hand, and
Profile > Test location, search and maps shows which Google API is not enabled. Nearby places still come from OpenStreetMap.

## AI Co-Rider (OpenAI Realtime voice)
Two-way voice over WebRTC with `gpt-realtime-2.1` (configurable). The browser never sees your permanent key:
the server calls `POST /v1/realtime/client_secrets` and hands the browser a short-lived token, which the browser
uses for the WebRTC call to `/v1/realtime/calls`.

**Where to put your key (never in frontend code, never in git):**
1. Revoke any key you have pasted anywhere public, then create a new one at platform.openai.com/api-keys and set a spend limit.
2. Copy `.env.example` to `.env` (it is git-ignored) and write `OPENAI_API_KEY=your-new-key`.
3. Start with `npm start` (this loads `.env`). Or without a file: macOS/Linux `export OPENAI_API_KEY=...` then `node server.js`; Windows PowerShell `$env:OPENAI_API_KEY="..."` then `node server.js`.
4. On a host (Render, Railway, Fly, a VPS): add `OPENAI_API_KEY` in the host's environment-variable settings.
5. Check: open `/api/corider/status`; it should say `"configured":true`. In the app: sign in (Profile), tap Co-Rider, Start conversation, allow the microphone.

The session endpoint requires a signed-in account and is rate limited (`CORIDER_USER_HOURLY`, `CORIDER_HOURLY_CAP`), because every minute of voice costs money.

What it can do: English, Hindi and Hinglish; interruptions; topics, personality, length and speaking-frequency settings; mute; live
preferences; this ride's transcript; reconnect with context; automatic renewal before OpenAI's 60-minute session limit.
It reads real ROAMR data through tools (location, route and ETA, nearby places, ride stats, saved trips, water log) and says so when
data is unavailable. It has no weather or live traffic data. Spoken navigation always cuts off and ducks the Co-Rider, and SOS pauses it.

**Bluetooth and platform limits (web app):** it uses whichever microphone and speaker the OS or the dropdowns select, so pair the helmet
intercom with the phone first. Many intercoms use the Bluetooth hands-free profile, which has lower voice quality. Speaker choice works in
Chrome and Edge only; on iOS Safari audio follows the system route. A browser tab cannot reliably keep audio running with the screen
locked or the app in the background (iOS stops it; Android Chrome may); the app keeps the screen awake while a session is live, which uses
battery. True background audio needs a native Flutter app with an audio session and a foreground service, which is not built yet.
Voice audio is sent to OpenAI while a conversation is live.

## Not built yet
PostgreSQL/PostGIS (SQLite now), push notifications, subscriptions and payments, admin dashboard UI,
photo uploads, automatic SMS to contacts, WebSockets (group location polls every 15 s), offline maps,
motorcycle-specific routing (OSRM demo is car profile), weather, live traffic.
