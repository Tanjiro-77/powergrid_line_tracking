# Contributing to GridTrace

Thank you for helping improve **GridTrace** for POWERGRID field teams!

## Development Setup

1. Clone the repository and enter the project folder:
   ```powershell
   git clone https://github.com/Tanjiro-77/powergrid_line_record.git
   cd powergrid_line_record
   ```
2. Install dependencies:
   ```powershell
   npm install --legacy-peer-deps
   ```
3. Start in Expo Go (uses free Leaflet 1.9.4 + Esri tiles):
   ```powershell
   npx expo start --go -c
   ```
   Or start with a custom Development Build (uses native MapLibre v11):
   ```powershell
   npx expo start --dev-client
   ```

## Guardrails

- **100% Free & Offline-First:** Do not introduce paid APIs, mandatory API keys, ads, or cloud trackers.
- **Lightweight Dependencies:** Keep JS/native dependencies minimal so mid-range Android devices and low-RAM dev machines build and run smoothly.
- **Zero-Overflow Mobile UI:** Ensure layouts fit cleanly on narrow (`320px–360px`) and short (`640px`) Android screens with proper `SafeAreaView` insets.
- **Accessible Contrast:** Use theme tokens from `src/constants/theme.ts` and `getReadableOnColor()` for dynamic voltage badges.
- **Use `GridAlert`:** Keep confirmations/errors routed through `Alert.alert` (overridden globally by `GridAlertHost`).

## Before Opening a Pull Request

Run both checks locally and verify exit code `0`:

```powershell
npm run test:parser
npx tsc --noEmit --noUnusedLocals --noUnusedParameters
```

Keep PRs focused, explain the user-facing change clearly, and avoid committing `.env` secrets or generated build artifacts.
