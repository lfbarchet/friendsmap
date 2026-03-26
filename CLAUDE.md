# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Vite frontend dev server (port 5173)
npm run server     # Express backend (port 3001)
npm run build      # Production build
npm run lint       # ESLint
```

Both must run simultaneously for the app to work. Frontend fetches from backend at `http://localhost:3001`.

## Architecture

**Frontend** (React 19 + Vite 8): Single-page app in `src/App.jsx` with Leaflet map. Fetches contacts from backend on mount and on "Sync Contacts" button click.

**Backend** (`server.js`): Express server with one endpoint `GET /api/contacts`. Connects to Nextcloud via CardDAV (PROPFIND → REPORT), parses vCards, filters contacts that have addresses, geocodes them via Nominatim, returns JSON.

```
Browser → localhost:3001/api/contacts → Nextcloud CardDAV → parse vCards → Nominatim geocoding → JSON response
```

## Key Details

- **Map tiles**: CARTO Voyager (free, Google Maps-like appearance)
- **Geocoding**: Nominatim (OSM), rate-limited to 1 req/sec, cached in-memory on backend
- **CardDAV XML namespaces**: Nextcloud returns `card:address-data` (not `c:address-data`) — regex handles both
- **Contacts filter**: Only contacts with a non-empty ADR field AND successful geocoding are returned
- **API base URL** is hardcoded in `src/App.jsx` as `http://localhost:3001`
- **Environment config** in `.env` (not committed): `NEXTCLOUD_URL`, `NEXTCLOUD_USERNAME`, `NEXTCLOUD_PASSWORD`, `NEXTCLOUD_ADDRESSBOOK`
