# Privacy Policy — GridTrace (POWERGRID Offline GIS)

**Effective Date:** December 30, 2026  
**App Name:** GridTrace  
**Package ID:** `in.powergrid.gridtrace`  
**Version:** 1.1.0  
**Developer:** Arnav Khari (`arnavkhari.77@gmail.com`)

## 1. Overview
GridTrace is an offline-first Android GIS field utility designed for transmission line and substation maintenance teams. We respect your privacy and do **not** run ads, analytics trackers, user accounts, or cloud servers.

## 2. Data Stored Locally on Your Device
All operational data stays **strictly inside your device's private storage** (`SQLite` database and app-private document folder):
- Imported GIS files (`.kml`, `.kmz`, `.geojson`, `.gpx`)
- Tower, substation, crossing, and line coordinates
- Patrol logs, defect categories, PTW permits, earth resistance readings, IR thermal logs, fault events, and switchyard bay cards
- Attached field photos and saved places
- Optional local 4-digit PIN lock hash (never leaves the device)

GridTrace has `allowBackup: false` enabled on Android so sensitive field records are not automatically uploaded to cloud backups.

## 3. Permissions Used
- **Location (`ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`):** Used strictly while the app is open to display your live GPS dot relative to towers, calculate distances/bearings, find the nearest tower, and record optional patrol tracks. Location is **never** sent to any GridTrace server or third-party advertiser.
- **Internet (optional):** Used only when loading free map tiles (Esri World Imagery / Topo / Streets), when you explicitly tap *Fetch Height RL* (Open-Meteo DEM elevation API, sending only the selected latitude/longitude), or when you explicitly tap *Cache Offline Tiles*.

## 4. Data Sharing & Exports
GridTrace never shares your data automatically. Sharing only happens when you explicitly tap **Export** or **Share** (e.g., sending a `.KMZ`, `.CSV`, `.JSON` backup, or WhatsApp dispatch text through Android's system share sheet).

## 5. Data Deletion
You can delete any individual line, log, photo, cached tile pack, or wipe all app data at any time via **Settings → Clear All App Data**, or by uninstalling GridTrace.

## 6. Contact
For privacy or security questions, contact: **Arnav Khari** — `arnavkhari.77@gmail.com`.
