# webOS TV Launcher

A customised home screen for LG webOS TVs, written in plain HTML, CSS and JavaScript and installed through LG's official Developer Mode. No root, no jailbreak, no firmware or system-file changes.

[![tests](https://github.com/omar36oun/webos-tv-launcher/actions/workflows/tests.yml/badge.svg)](https://github.com/omar36oun/webos-tv-launcher/actions/workflows/tests.yml)

My working name for it is CleanLG, which is why the app ID and storage keys use it. This is an independent personal project. It is not made, endorsed or supported by LG. "LG" and "webOS" belong to their owners.

![App grid over a fireplace background](docs/img/grid.png)

*Rendered from this repository in headless Edge with a sample app list. It is not a photo of a TV.*

## Why

I wanted a better home screen on my own television (LG 55QNED80T6B, webOS 10.3.2): my apps in my order, readable from the sofa, controlled with the remote, in my languages, and honest about what a web app can and cannot do without root.

## Technical highlights

- **Remote-first input:** one explicit input state decides what each key does in the grid, header, menus and move mode, with long press and key-repeat handling.
- **Limited TV resources:** the video, timers and requests are released when the app is hidden, and a watchdog falls back to the photo if playback stalls.
- **Right-to-left:** the layout and arrow-key behaviour are mirrored for Arabic and Hebrew.
- **Testing without a TV:** the real launcher files run in headless Edge with injected test drivers; a run that returns no result counts as a failure.
- **Measured claims:** memory and launch-time observations are recorded, including what did [not improve](docs/MEASUREMENTS.md).

## Features

- Grid of your installed apps, launched with the remote or the Magic Remote pointer
- Move, favourite, hide and restore apps; your order is kept
- Search apps by name
- Animated fireplace background, a still photo, or a solid dark screen, with five brightness levels
- English, Arabic and Hebrew, with a mirrored layout for right-to-left
- Idle clock screensaver with a selectable timeout (off, 1, 2, 5, 10, 15 or 30 minutes)
- Releases the video, timers and requests when another app is in front
- Network checks that run only when you ask (they contact cloudflare.com)
- Optional weather from Open-Meteo, **off** until you set a location in `launcher/local.js`

| Tools menu | Arabic layout | Clock screensaver |
|---|---|---|
| ![Tools menu](docs/img/tools-menu.png) | ![Right-to-left grid](docs/img/grid-arabic.png) | ![Clock screensaver](docs/img/screensaver.png) |

**About "Smart Clean":** it reports the launcher's own JavaScript heap and cache, clears that cache, and lists LG's official cleanup steps. It does not free TV memory in any measurable way, and a web app without root cannot.

## What has been tested

There are two different kinds of evidence, and they are not interchangeable.

- **Personal use:** what I have used and confirmed on my own television, in my private build of this launcher (0.9.13).
- **Automated tests:** scripted checks of this repository's files on a PC.

This public copy is a publication snapshot that differs from my private build as listed in the [changelog](CHANGELOG.md), and **this exact copy has not been installed on a TV**.

### Personally tested on my TV (private build)

| Feature | Automated tests of this copy (PC) |
|---|---|
| Home screen and app launching | Launch attempt only |
| Remote navigation and button actions | Yes |
| Move, favourite, hide and restore apps | Yes |
| Animated background | Selection only, not playback |
| English, Arabic and Hebrew | Direction, labels, arrow keys |
| Screen timeout setting | Yes |
| General settings in the Tools menu | Partly |

*My private build's screensaver also has a personal content screen. This copy shows the clock and date only, and I have not confirmed that version on a TV.*

### Implemented, but not personally confirmed

These are in the code. I do not claim to have tested them on my TV.

| Feature | Automated tests of this copy (PC) |
|---|---|
| App search | No |
| Magic Remote pointer | Click and long press |
| Header and menu shortcuts (LG Home, USB media, LG Settings) | No |
| Network diagnostics | Panel behaviour only |
| Smart Clean | No |
| Refresh app list | No |
| Optional weather | Off-by-default behaviour only |
| Releasing video, timers and requests in the background | No |

The automated tests cannot show TV performance, video playback or webOS services. The TV helper scripts in `tools/` have not been re-run from this public copy.

## Architecture

A single page with no framework and no build step: `launcher/app.js` holds the state, rendering and input handling, `launcher/i18n.js` the English, Arabic and Hebrew strings, and `launcher/icons/apps.js` the app list. The only system calls are three webOS service requests (launch an app, list launch points, read connection status). Settings are kept in the app's own local storage. See [the architecture notes](docs/ARCHITECTURE.md) for the reasoning behind the input model, resource release and video handling.

## Remote shortcut reassignment (separate project)

Supported shortcut buttons on the remote can be configured by the user to open an app of their choice instead of the one they shipped with.

**This repository does not implement that.** I tested it on my own TV through [Home Helper](https://github.com/TheoGal/lg-homehelper) (MIT), a separate community project that I installed and configured alongside the launcher. I have used it on one TV and one remote; other buttons and models may behave differently. See its documentation for setup and recovery.

## Run it

Requirements: Windows PowerShell 5.1+, Microsoft Edge (tests), Node.js 22, and for a TV, LG's [`@webos-tools/cli`](https://www.npmjs.com/package/@webos-tools/cli) with Developer Mode enabled. My private build runs on one TV model and webOS release; this copy has not been installed on a TV.

**Preview and test on a PC**

```powershell
# open launcher\index.html in a browser to preview (app launching needs a TV)
powershell -ExecutionPolicy Bypass -File tools\Invoke-Tests.ps1
```

The suite has 78 checks and runs the real launcher files in headless Edge. The same checks run on GitHub Actions. They cannot show TV performance, video playback or webOS services.

**Install on a TV**

```powershell
ares-setup-device                      # register the TV; the scripts assume the name tv55
ares-package launcher -o dist
$ipk = Get-ChildItem dist\*.ipk | Select-Object -Last 1
ares-install -d tv55 $ipk.FullName
```

**Use your own apps and icons** (icons are not distributed here)

```powershell
cd tools; npm ci; cd ..
$env:CLEANLG_TV_IP = '<your TV IP>'
powershell -ExecutionPolicy Bypass -File tools\Refresh-Apps.ps1 -Install
```

This pairs with the TV, which asks you to accept on screen. The TV's certificate cannot be validated against a public authority, so the scripts record it on first connection and refuse a different one afterwards. The pairing key stays in `tools/secrets/`, which Git ignores. The TV scripts have not been re-run from this public copy.

## Security notes

- Developer Mode opens a debugging port on your local network while a developer app runs, without authentication. Do not type passwords into developer apps on a network you do not trust.
- Uninstalling the app removes it; LG's own home screen is never modified.

## Documentation

- [Architecture and design decisions](docs/ARCHITECTURE.md)
- [Measurements](docs/MEASUREMENTS.md)
- [Changelog](CHANGELOG.md)
- [Third-party notices](THIRD_PARTY_NOTICES.md)

## Known limitations

- No root means LG's own home screen, screensaver and background services cannot be changed.
- The animated background costs noticeably more memory than the photo, so the photo is the default.
- The clock screensaver is this app's own screen, not LG's.
- The tools menu is taller than its panel, so the last entry ("Close") can be clipped. Back closes the menu.
- Network diagnostic messages are in English only.
- The language menu entry is labelled with a language name rather than the word "Language".
- Some unused interface strings remain in `i18n.js`.

## How it was built

This is my project: I initiated the concept, made the product decisions and defined how it should behave. I used Claude Code as an AI-assisted development tool for implementation, code generation, debugging and documentation. I tested the private build on my own TV and evaluated how it works there.

## License

This repository has no license. You can read it here, but no permission is granted to use, modify or redistribute the code beyond what GitHub's terms allow. Third-party material keeps its own license, listed in the [third-party notices](THIRD_PARTY_NOTICES.md).
