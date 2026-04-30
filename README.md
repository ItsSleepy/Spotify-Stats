# Spotify Stats Dashboard

A web app that visualises your Spotify listening history — top tracks, top artists, and recently played songs — built with Node.js and the Spotify Web API.

![Dark theme dashboard with cyan accents](https://placehold.co/800x400/0f172a/22d3ee?text=Spotify+Stats+Dashboard)

## Features

- **Top Tracks** — ranked list with album art, artist, popularity bar, and duration
- **Top Artists** — card grid with artist photo, genres, and follower count
- **Recently Played** — last 20 tracks with relative timestamps ("2 hours ago")
- **Time range selector** — switch between Last 4 Weeks, Last 6 Months, and All Time
- **Skeleton loaders** — smooth loading states while data fetches
- **Auto token refresh** — access token is silently refreshed server-side; no re-login needed
- **Click to open** — every card links directly to the item on Spotify

## Tech Stack

- **Backend** — Node.js, Express, express-session, Axios
- **Frontend** — Vanilla JS, Tailwind CSS (CDN)
- **Auth** — Spotify OAuth 2.0 Authorization Code flow

## Setup

### 1. Create a Spotify App

1. Go to the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard)
2. Click **Create app**
3. Under **Redirect URIs**, add: `http://127.0.0.1:3000/auth/callback`
4. Save and copy your **Client ID** and **Client Secret**

### 2. Install dependencies

```bash
cd SpotifyStats
npm install
```

### 3. Configure environment

```bash
cp .env.example .env
```

Open `.env` and fill in your values:

```env
SPOTIFY_CLIENT_ID=your_client_id_here
SPOTIFY_CLIENT_SECRET=your_client_secret_here
REDIRECT_URI=http://127.0.0.1:3000/auth/callback
SESSION_SECRET=any_random_string_here
PORT=3000
```

### 4. Start the server

```bash
npm start
```

Then open **http://127.0.0.1:3000** in your browser.

> **Note:** Always use `http://127.0.0.1:3000`, not `localhost:3000`, to match the redirect URI registered with Spotify.

## Project Structure

```
SpotifyStats/
├── server.js          # Express server + Spotify OAuth routes
├── package.json
├── .env.example
└── public/
    ├── index.html     # App UI (login screen + dashboard)
    ├── style.css      # Custom styles, animations, scrollbar
    └── app.js         # All Spotify API calls and rendering logic
```
