# Security Policy

## Privacy & Data Handling

GridTrace is designed to operate **100% locally and offline**:

- All imported GIS files, towers, patrol logs, PTW permits, earth resistance readings, saved places, and app preferences stay in private on-device storage (`Paths.document/gridtrace_files` and SQLite `gridtrace_powergrid_v1.db`).
- No analytics SDKs, ad networks, or user accounts are included.
- Network requests occur only when explicitly needed to fetch free map tiles (Esri), optional DEM elevation (`Height RL`), or when the user chooses to share/export files or open external Google Maps navigation.
- Location permissions (`ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`) are requested strictly for showing GPS position, calculating distance to towers, adding GPS towers, and recording approach tracks.

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `1.0.x` | Yes       |

## Reporting a Vulnerability

If you discover a security or privacy issue, please **do not** open a public issue with sensitive details or real corridor coordinates.

Email the maintainer directly at **arnavkhari.77@gmail.com** with:
- A brief description of the issue
- Steps to reproduce (using sample/non-sensitive data)
- Affected device / Android version and app build type (Expo Go or APK)

You can expect an acknowledgment within a reasonable timeframe and a fix prioritized for the next release.
