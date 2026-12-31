# SKYCAST

A modern astronomy and stargazing companion that combines real astronomical calculations, live weather and cloud-cover data, interactive 2D and 3D skies, an upcoming celestial event calendar, and a Gemini-powered astronomy guide.

Visitors can explore Tonight's Sky, the Sky Map, 3D views, Calendar, Birthday Sky, and Ask AI without signing in. Sign-in via Firebase is only requested when saving preferences, events, or observation logs to the cloud.

---

## Features

### Tonight's Sky & Plan My Night
- Live verdict (**Great / Okay / Poor night for stargazing**) computed from real local weather, cloud cover, and Moon phase.
- Current Moon phase graphic with illumination percentage and key visible highlights (direction, best viewing window, and whether you need a telescope).
- **Plan my night**: generates a short, tailored stargazing timeline (up to 3 stops) from your real location, weather, Moon data, visible objects, experience level, and equipment (`eyes`, `binoculars`, or `telescope`).
- Built-in **15-second fallback**: if AI is slow or unavailable, a deterministic viewing plan built from the same real data is displayed clearly as **"Quick plan (AI unavailable)"** with a **Try AI again** button.
- Downloadable share-card image generated directly from your viewing plan.

### Interactive Sky Map & Sky Quest
- Real-time sky map powered by `astronomy-engine` with N/E/S/W horizon markers, twinkling stars, Moon phase, glowing planets, search with suggestions, time slider, **Now** and **Reset view** buttons, and smooth fly-to selection.
- Object cards with plain-language explanations, direction, and best time.
- **Sky Quest**: interactive missions using only objects currently above the horizon, awarding local progress badges and a short AI science fact (stored on the device, no sign-in needed).

### 3D Sky & 3D Solar System (Three.js)
- **3D Sky**: immersive celestial dome with starfield, Milky Way band, constellations, planets, and Moon positioned from real astronomical coordinates.
- **3D Solar System**: interactive planets at their real current heliocentric positions (explicitly labelled *"sizes and distances not to scale"*), with orbit/zoom controls, planet facts, and **Ask AI about this**.

### Calendar & Event Details
- **Next Big Event** banner with imagery and a live ticking countdown.
- Default **Timeline** view grouped by month showing large dates, event images, category colours, *"Visible from your city"* status, and quick save controls.
- **Month** view with real per-day Moon phases, coloured event dots, a desktop side panel, and a mobile bottom sheet.
- Dynamic filter chips (**All**, **Moon**, **Planets**, **Meteors**, **Eclipses**, **Comets and asteroids**, **Saved**) that display only categories containing real events.
- Detailed event pages with overview, local sky-height chart under **More details & sky height**, live near-future weather, browser reminders, **Mark as seen**, and plain-language AI explanations.

### Ask AI Astronomy Assistant
- Streaming SSE chat (`text/event-stream`) so replies appear incrementally as they are generated.
- Uses only lean verified context (city, cloud cover, Moon phase, visible planets, and top upcoming events) plus the **last 4 messages** of chat history.
- Enforces strict safety rules (see [AI Safety & Grounding](#ai-safety--grounding) below).

### Your Birthday Sky
- Enter any date, time, and city to compute the real sky and Moon phase for that moment using `astronomy-engine`.
- Generates a strictly 3-sentence factual description from the calculated data (no astrology, horoscopes, or predictions).
- Includes a **Download poster** action.

### My Journal & Sync
- Save upcoming events, set reminder lead times, mark events as observed, and keep settings synced via Firebase Auth & Firestore (guest browsing remains fully unlocked).

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide icons
- **Astronomy & 3D**: `astronomy-engine`, Three.js (`three`)
- **Backend / Serverless API**: Express (`server/app.ts`) served locally via `tsx server.ts` and on Vercel via `api/index.ts`
- **AI**: `@google/genai` (Interactions API, server-side only) using **`gemini-3.5-flash-lite`** with `thinking_level: "minimal"`
- **Persistence & Auth**: Firebase Authentication & Cloud Firestore (`firestore.rules`)

---

## Real Data Sources

| Source | Purpose | Key Required |
| --- | --- | --- |
| [`astronomy-engine`](https://github.com/cosinekitty/astronomy) | Client-side Moon phases, planets, stars, rise/set, eclipses, altitude curves | None |
| Open-Meteo Geocoding & Weather API | City search, live cloud cover, temperature, and hourly forecast | None |
| NASA NeoWs API | Near-Earth asteroid close approaches | Optional (`NASA_API_KEY`; falls back to `DEMO_KEY`) |
| NASA/JPL SBDB Close-Approach API | Upcoming comet close approaches | None |
| WhereTheISS.at API | Live International Space Station position | None |
| N2YO Visual Passes API | Location-specific ISS flyover predictions | Optional (`N2YO_API_KEY`) |
| NASA APOD API | Astronomy Picture of the Day text metadata | Optional (`NASA_API_KEY`; falls back to `DEMO_KEY`) |

---

## AI Endpoints & Architecture

All Gemini calls run **exclusively on the server** inside `server/app.ts` using a shared singleton `GoogleGenAI` client configured with **`gemini-3.5-flash-lite`** and **`thinking_level: "minimal"`** for fast, consistent latency:

| Endpoint | Purpose | Output |
| --- | --- | --- |
| `POST /api/ai/plan-night` | Short viewing plan (max 3 stops) | JSON (15s timeout → deterministic Quick plan fallback) |
| `POST /api/ai/chat` | Ask AI sky assistant (last 4 messages) | SSE stream (`text/event-stream`, Vercel-safe headers) |
| `POST /api/ai/explain` | Plain-language event guide | JSON (18s timeout) |
| `POST /api/ai/recommend` | Top 3 event picks from supplied candidates | JSON (18s timeout) |
| `POST /api/ai/birthday-sky` | 3-sentence factual sky description | JSON (18s timeout) |
| `POST /api/ai/quest-fact` | 1–2 sentence Sky Quest discovery fact | JSON (18s timeout) |

### AI Safety & Grounding
Every AI endpoint shares `buildAstronomySystemInstruction()` which enforces:
1. Use **only** supplied verified context data for current sky facts (weather, Moon phase, visible planets, dates/times). Never invent missing values.
2. State plainly when requested data is unavailable.
3. Politely decline unrelated (non-astronomy) questions in one short sentence.
4. **Solar safety**: always warn never to look directly at the Sun without certified ISO 12312-2 solar protection (especially near binoculars or telescopes).
5. Keep replies concise and readable on mobile screens.

---

## Environment Variables

Copy `.env.example` to `.env` for local development (never commit secrets):

```env
GEMINI_API_KEY=""   # Required for server-side Gemini AI endpoints
APP_URL=""          # Hosted app URL (optional locally)
NASA_API_KEY=""     # Optional: avoids DEMO_KEY limits on /api/neo and /api/apod
N2YO_API_KEY=""     # Optional: enables location-specific ISS passes on /api/iss
```

---

## Local Development

```bash
# Install dependencies
npm install

# Run full-stack dev server (Express API + Vite middleware on port 3000)
npm run dev

# Type-check
npm run lint

# Build production frontend bundle
npm run build
```

---

## Deploying to Vercel

This project includes `vercel.json` and `api/index.ts`, which mounts the Express API (`server/app.ts`) as a Node.js serverless function (`maxDuration: 30`) while serving the Vite SPA from `dist/`.

1. Push the repository to GitHub and import it into **Vercel**.
2. Keep the default build settings (pre-configured in `vercel.json`):
   - **Framework Preset**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add Environment Variables in **Vercel → Project Settings → Environment Variables**:
   - `GEMINI_API_KEY` (required)
   - `NASA_API_KEY` (optional)
   - `N2YO_API_KEY` (optional)
4. Deploy the project.
5. Add your Vercel domain (e.g. `your-app.vercel.app`) to **Firebase Console → Authentication → Settings → Authorized domains** so cloud sign-in works in production.
6. Verify `/api/health`, **Plan my night**, and **Ask AI** streaming on the live URL. Note: `/api/ai/chat` sets `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no` so streamed tokens flush cleanly without proxy buffering.

---

## Project Structure

```text
├── api/
│   └── index.ts              # Vercel serverless entrypoint wrapping Express
├── server/
│   └── app.ts                # All /api/* data and Gemini AI routes
├── server.ts                 # Local dev & Node server entrypoint
├── vercel.json               # Vercel build, function duration, and rewrites
├── firestore.rules           # Cloud Firestore security rules
├── firebase-blueprint.json   # Firestore schema blueprint
├── .env.example              # Environment variable template
└── src/
    ├── App.tsx               # App shell, navigation, data fetching & sync
    ├── components/
    │   ├── DashboardView.tsx # Tonight's Sky hero, highlights, Plan my night
    │   ├── CalendarView.tsx  # Next Big Event, Timeline & Month calendar
    │   ├── EventDetailView.tsx # Event hero, AI guide, altitude chart, reminders
    │   ├── SkyMapView.tsx    # Interactive 2D sky map + Sky Quest integration
    │   ├── SkyQuestPanel.tsx # Gamified visible-object missions & badges
    │   ├── Space3DView.tsx   # 3D Sky & 3D Solar System switcher
    │   ├── Sky3DView.tsx     # Three.js celestial dome
    │   ├── SolarSystemView.tsx # Three.js live solar system
    │   ├── BirthdaySkyView.tsx # Historical sky calculator & poster export
    │   ├── AssistantView.tsx # Ask AI streaming chat UI
    │   ├── PlannerView.tsx   # Saved events & observation journal
    │   ├── SettingsView.tsx  # Preferences & location management
    │   ├── LocationSearch.tsx # Open-Meteo city search
    │   ├── MoonPhaseGraphic.tsx # Realistic SVG Moon phase renderer
    │   ├── OnboardingFlow.tsx # Skippable 3-step intro guide
    │   ├── SaveSignInPrompt.tsx # Optional sign-in modal when saving
    │   ├── StarfieldCanvas.tsx # Subtle animated starfield background
    │   ├── TopNav.tsx        # Desktop header & floating mobile bottom dock
    │   └── ErrorBoundary.tsx # Graceful runtime error fallback
    ├── lib/                  # Astronomy, formatting, notifications, quest, posters
    └── types/                # Shared TypeScript interfaces
```

---

## Safety Disclaimer

Never look directly at the Sun with the naked eye, regular sunglasses, binoculars, or a telescope without certified solar viewing protection (**ISO 12312-2** eclipse glasses or a proper front-mounted solar filter).
