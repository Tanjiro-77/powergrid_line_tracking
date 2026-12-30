# Changelog

All notable changes to **GridTrace** are documented in this file.

## [1.0.0] — 2026-12-30

### Added
- **Apple iOS 26 Liquid Glass UI System (`src/components/AppleGlass.tsx`, `src/constants/theme.ts`):**
  - OLED Dark & Grouped Light palettes, specular edge rims, continuous squircle curves, `getReadableOnColor()` badge contrast helper, and `PATROL_STATUS_DARK_TEXT`.
  - Real hardware-accelerated blur via `expo-blur` (`BlurTargetView` + `dimezisBlurViewSdk31Plus`) on Map `SearchBar` and floating orbs.
  - Spring-animated sliding liquid-lens capsule tab bar (`app/(tabs)/_layout.tsx`) with active icon bounce and `fade` tab transitions (in-flow docked so content never clips below).
  - Sliding `GlassSegmentedControl` (`Trip | Safety | Calc | Export`), tactile `GlassPress`, and `GlassScreenEnter` transitions.
- **Leaflet 1.9.4 Map Engine (`src/components/LeafletMap.tsx`):** Replaced DIY image-tile preview map with GPU-accelerated Leaflet 1.9.4 in Expo Go using live-verified Esri tiles (`World_Imagery` Z18, `Boundaries_and_Places` Z17, `World_Topo_Map` Z17, `World_Street_Map` Z17, `World_Dark_Gray_Base` Z16).
- **POWERGRID Field Modules:** `TowerManagerModal`, `LineAnalyticsModal`, `PowergridFieldHub`, `ShiftPermitLogModal`, `TowerProfileModal`, `BayContactsModal`, `TrackRecorderModal`, `OfflineTilesModal`, `ExportModal`, `HelpGuideModal`, `WelcomeTourModal`, and `AboutModal`.
- **Branded Components:** `GridAlert` (global `Alert.alert` override), `GridToast`, and `BrandLogo`.
- **Repository Docs:** `LICENSE` (MIT), `CONTRIBUTING.md`, `CHANGELOG.md`, `SECURITY.md`, and `CODE_OF_CONDUCT.md`.

### Changed
- **Tower Details (`src/components/TowerSheet.tsx`):** Converted horizontal-scrolling KPI pills (`Distance`, `Prev Span`, `Next Span`, `Type`) to a responsive wrapped 2×2 grid, upgraded dark inner card contrast, and fixed voltage badge luminance contrast.
- **Lines & Patrol Tabs:** Consolidated card actions to 4 spacious buttons (`Map`, `Towers`, `Export`, `More` menu), added unified single-strip KPI bars, standardized `16px` horizontal gutters, and compacted `One-Tap Export` into a 2-column grid.
- **KML 2.2 / KMZ Export (`src/utils/exporters.ts`):** Moved `<Style>` elements under `<Document>`, stripped forbidden XML 1.0 control chars, safely escaped `]]>` in CDATA, sanitized `xs:ID`s, validated coordinates, and added `<altitudeMode>clampToGround</altitudeMode>`.
- **Direct Navigation:** Removed in-app turn-by-turn directions/voice nav (`DirectionsModal`, `voiceNav`, `sarvamVoice`); `TowerSheet` opens Google Maps directly in 1 tap.

### Removed
- Deleted legacy `ExpoGoPreviewMap.tsx`, `DirectionsModal.tsx`, `voiceNav.ts`, `sarvamVoice.ts`, and unused image assets (`assets/logo.png`, `assets/markers/*`).
