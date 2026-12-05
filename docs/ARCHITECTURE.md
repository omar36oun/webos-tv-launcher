# Architecture

```
PC (Windows)                                   TV (webOS, Developer Mode)
tools/*.ps1, *.mjs  -- ares CLI / SSH -------> read-only diagnostics
                    -- SSAP (wss :3001) -----> app list and icons
launcher/           -- ares-package/install -> web app (one page, no framework)
                                               luna: launch apps, list launch points
```

## Files

| Path | Role |
|---|---|
| `launcher/app.js` | State, rendering, remote and pointer input, lifecycle |
| `launcher/i18n.js` | English, Arabic and Hebrew strings and text direction |
| `launcher/icons/apps.js` | App list (a sample here; regenerated from your TV) |
| `launcher/local.js` | Per-installation settings, such as the weather location |
| `tools/` | App-list refresh, resource measurement, tests |

## Decisions

**No framework, no build step.** One page and one script keeps the package small and the memory cost visible on a TV with little free RAM.

**Input zones instead of browser focus.** `zone` records where the remote is (grid, header, menu, move mode, panels), so each key has one meaning in each state.

**Launch on release, menu on long press.** OK launches on key-up; holding it for 600 ms opens the menu, and key auto-repeat is ignored so a held button cannot trigger a menu item.

**Back never leaves the launcher.** It closes the current layer and is consumed at the grid.

**Release resources when hidden.** On `visibilitychange` the video source is removed to free the decoder, and timers and requests are stopped.

**Video is verified by progress.** The TV's hardware video plane reported nothing through `getVideoPlaybackQuality()`, so a watchdog checks that `currentTime` advances and falls back to the photo.

**Screensaver releases the wallpaper.** After the chosen idle time the app drops the video, photo and timers and shows a black screen with a clock that redraws once a minute. Any input only wakes it and launches nothing.

**Saved order wins.** Apps added later are appended after your saved order rather than reshuffling it.

## Testing

`tools/Test-Launcher.ps1` loads the real launcher files in headless Edge, adds a driver script per case and reads PASS/FAIL lines back from the page. It runs without a TV, so it cannot show webOS-specific behaviour, performance or video playback.
