# Changelog

## Unreleased: fixes made while preparing the public copy

These were found in a code review and are covered by automated PC tests only. They have **not** been tried on a TV.

- Right-to-left: in the Smart Clean and Network diagnostics panels the left and right arrow keys moved through the buttons in the wrong direction in Arabic and Hebrew. They now follow the reading direction, as the grid and header already did.
- The optional weather widget now escapes the city name from `launcher/local.js` before inserting it into the page.
- Corrected a stale comment in `i18n.js` that listed two languages instead of three.
- README: build status badge, and the number of automated checks (78) is now stated.

## 0.9.13 (first public copy)

Derived from the private working build 0.9.13. Development history before this point is not included.

Differences from the private build:

- The screensaver shows the analog clock and date only; its second, personal content screen and that screen's font are not included.
- The weather location comes from `launcher/local.js` and the widget is off by default.
- The app list is a neutral sample; third-party app icons are not included.
- The page title and app title are "TV Launcher".
- Tests for the removed content were dropped; tests were added for the weather default, the three languages, the screensaver timeout and the animated background setting.
- TV scripts create their `data/` folder when missing.
