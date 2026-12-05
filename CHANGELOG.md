# Changelog

## 0.9.13 (first public copy, unreleased)

Derived from the private working build 0.9.13. Development history before this point is not included.

Differences from the private build:

- The screensaver shows the analog clock and date only; its second, personal content screen and that screen's font are not included.
- The weather location comes from `launcher/local.js` and the widget is off by default.
- The app list is a neutral sample; third-party app icons are not included.
- The page title and app title are "TV Launcher".
- Tests for the removed content were dropped; tests were added for the weather default, the three languages, the screensaver timeout and the animated background setting.
- TV scripts create their `data/` folder when missing.
