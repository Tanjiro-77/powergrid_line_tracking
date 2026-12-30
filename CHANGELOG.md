# Changelog

All notable changes to **GridTrace** are documented in this file.

## [1.1.0] — 2026-12-30

### Added
- **POWERGRID Substation & TLMC Suite:**
  - PTW Earthing-Chain Safety Interlock (`ShiftPermitLogModal`): earthing/discharge rod locations, workmen count, isolator & earth-switch verification, and hard block preventing `Surrendered` status while rods remain on line.
  - Shift Handover & Daily Diary (`ShiftHandoverModal`): formal Hindi / English WhatsApp register aggregating PTWs, trippings, pending defects, and high earth `Ω` alerts.
  - Thermo-Vision (IR) Hotspot Log & Seasonal Checklists (`ThermalAndSeasonalModal`): `ΔT` auto-calculation + Pre-Monsoon & Winter/Fog checklists.
  - Critical Crossing Register (`CrossingRegisterModal`), Restoration Kit & Store Stock (`SpareKitModal`), Switchyard Bay Equipment Cards (`SwitchyardBayModal`), and Emergency Control Room Dial Bar (`EmergencyDialBar`).
  - `CAT-I / CAT-II / CAT-III` defect linking & `exportDefectRegisterCsv()`, plus upgraded Control Room / RLDC Trip Alert fields (Zone, A/R status, Carrier/DEF, DR time).
- **Offline, Map & Field Upgrades:**
  - Persistent disk tile cache (`offlineTileCache.ts`) with Leaflet `tileerror` base64 fallback bridge and MapLibre APK offline pack support.
  - Patrol Coverage `%` badges, **Patrol Age** heatmap, **Unpatrolled** filter, **RoW Band** corridor overlay, **Walk-to-Tower Compass Arrow HUD**, **Quick-Walk Patrol Bar**, **Fault History & Repeat-Trip Hotspots**, **Earth Resistance Trend Chart** (`1/2/5/10 Ω`), **Geotagged Offline Tower Photos**, **Merge Two Lines**, **Team Delta Sync**, **Proximity Duplicate Guard (15 m)**, and optional **4-digit Local PIN Lock**.
  - SQLite `PRAGMA user_version` v2 migrations, full JSON backup parity (`schemaVersion: 3`), expanded Hindi/Hinglish localization (`i18n.ts`), and `scripts/test-core.mjs`.

### Fixed
- **Joining Towers on Imported KML/KMZ Lines:** `recomputeLineGeometryAndChainage` now keeps native KML polylines intact and auto-draws lightweight joining segments for user-added `'Self Survey'` towers, uses batched prepared statements for 5x–10x faster updates, and avoids double-counting length.
- **APK Size Optimization:** Configured `eas.json` (`arm64-v8a` preview profile + optional `preview-compat` + R8 minify/resource shrinking) and optimized `assets/developer-photo.jpg` (218 KB → 49.5 KB) with zero feature loss.

## [1.0.0] — 2026-12-30

### Added
- **Apple iOS 26 Liquid Glass UI System (`src/components/AppleGlass.tsx`, `src/constants/theme.ts`):**
  - OLED Dark & Grouped Light palettes, specular edge rims, continuous squircle curves, `getReadableOnColor()` badge contrast helper, and `PATROL_STATUS_DARK_TEXT`.
  - Real hardware-accelerated blur via `expo-blur` (`BlurTargetView` + `dimezisBlurViewSdk31Plus`) across the Map tab: `SearchBar`, dropdowns, top status chips, map-style switcher, Crosshair / Survey / Measure HUD cards, onboarding card, right action orbs, and bottom `Add | Nearest | Fit` dock capsule.
  - Full Apple iOS 26 Capsule Tab Bar (`app/(tabs)/_layout.tsx`) with live finger drag-scrubbing (`PanResponder`), edge rubber-banding, mercury droplet stretch-squish physics, optical glint sweep, floating dock cushion lift, and overshoot icon pop-up springs (100% native driver, kept strictly in-flow).
  - Sliding `GlassSegmentedControl` with matching mercury droplet physics, tactile `GlassPress`, `GlassScreenEnter`, `GlassGrabber`, `GlassSeparator`, `IosIconTile`, and `AppleLargeHeader`.
- **Leaflet 1.9.4 Map Engine (`src/components/LeafletMap.tsx`):** Replaced DIY image-tile preview map with GPU-accelerated Leaflet 1.9.4 in Expo Go using live-verified Esri tiles (`World_Imagery` Z18, `Boundaries_and_Places` Z17, `World_Topo_Map` Z17, `World_Street_Map` Z17, `World_Dark_Gray_Base` Z16), payload deduplication, and per-layer diff keys so GPS/crosshair updates never redraw towers or polylines.
- **POWERGRID Field Modules:** `TowerManagerModal`, `LineAnalyticsModal`, `PowergridFieldHub`, `ShiftPermitLogModal`, `TowerProfileModal`, `BayContactsModal`, `TrackRecorderModal`, `OfflineTilesModal`, `ExportModal`, `HelpGuideModal`, `WelcomeTourModal`, and `AboutModal`.
- **Branded Components:** `GridAlert` (global `Alert.alert` override), `GridToast`, and `BrandLogo`.
- **Repository Docs:** `LICENSE` (MIT), `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`, and `CODE_OF_CONDUCT.md`.

### Changed
- **Full-App Inset Grouped Redesign (`Settings`, `Lines`, `Patrol`, `Tools`, `Map` & all 22 modal/component files):** Unified Apple iOS 26 system palette, `borderCurve: 'continuous'` squircles, `36×4.5` `<GlassGrabber />` handles, `32px` bottom-sheet corners, `colors.separator` hairline dividers, and `FlatList` virtualization on `Lines` and `Patrol`.
- **Tower Details (`src/components/TowerSheet.tsx`):** Converted horizontal-scrolling KPI pills (`Distance`, `Prev Span`, `Next Span`, `Type`) to a responsive wrapped 2×2 grid, upgraded dark inner card contrast, and fixed voltage badge luminance contrast.
- **Lines & Patrol Tabs:** Consolidated card actions to 4 spacious buttons (`Map`, `Towers`, `Export`, `More` menu), added unified single-strip KPI bars, standardized `16px` horizontal gutters, and compacted `One-Tap Export` into a 2-column grid.
- **KML 2.2 / KMZ Export (`src/utils/exporters.ts`):** Moved `<Style>` elements under `<Document>`, stripped forbidden XML 1.0 control chars, safely escaped `]]>` in CDATA, sanitized `xs:ID`s, validated coordinates, and added `<altitudeMode>clampToGround</altitudeMode>`.
- **Direct Navigation:** Removed in-app turn-by-turn directions/voice nav (`DirectionsModal`, `voiceNav`, `sarvamVoice`, and unused `expo-speech` dependency); `TowerSheet` opens Google Maps directly in 1 tap.

### Removed
- Deleted legacy `ExpoGoPreviewMap.tsx`, `DirectionsModal.tsx`, `voiceNav.ts`, `sarvamVoice.ts`, and unused image assets (`assets/logo.png`, `assets/markers/*`).
