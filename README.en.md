# szPlayer

[한국어](./README.md) · **English** · [日本語](./README.ja.md) · [简体中文](./README.zh-CN.md)

An Electron video player for Windows that plays local files and files on network shares.

[Download the latest installer](https://github.com/dev-zerosky/szPlayer/releases/latest/download/szPlayerSetup.exe) · [All releases](https://github.com/dev-zerosky/szPlayer/releases)

## Installation and updates

| Item | Details |
| --- | --- |
| Platform | Windows x64 |
| Installation | Download and run `szPlayerSetup.exe` using the link above. |
| Update checks | Since 0.1.13, the installed app checks GitHub Releases at startup and every four hours. |
| Updates | Updates download in the background and take effect on the next launch. |
| Version 0.1.12 or earlier | Automatic migration is unavailable. Uninstall the old version, then run the latest installer. |

## Quick start

- **Open a video** — Drop a file on the video area or press `Ctrl+O`.
- **Open the menu** — Right-click the video area.
- **Show the playlist** — Click the list button at the right end of the playback controls.
- **Resize the window** — Right-click → **Playback → Window Size**
- **Change the language** — Right-click → **Language** → 한국어 / English / 日本語 / 简体中文
- **View licenses** — `F1` → **License Information** at the bottom of Help
- **Show the title bar in full screen** — Move the pointer to the top edge of the screen.

> Supported formats and codecs depend on Electron’s built-in media support.

## Multiple windows

- **Enable** — Right-click → **File → Open Options → Allow Multiple Windows at Once** (off by default)
- **New window** — Launch the app again or double-click an associated video in File Explorer.
- **Current window** — Press `Ctrl+O` or drop a file on the video area.
- **Disable** — Open windows stay open. Subsequent launches reuse an existing window.

Each window has its own video and playlist. The app remembers your preference across restarts.

## Keyboard shortcuts

### Files and playback

| Shortcut | Action |
| --- | --- |
| `F1` | Open Help |
| `Ctrl+O` | Open a video |
| `Ctrl+W` | Close the current video and return to the idle screen |
| `Space` | Play / pause |
| `Ctrl+L` | Toggle looping for the current video |
| `←` / `→` | Back / forward 5 seconds |
| `Ctrl+←` / `Ctrl+→` | Back / forward 30 seconds |
| `Ctrl+Shift+D` | Open Windows default app settings (installed version) |

### Window size

| Shortcut | Action |
| --- | --- |
| `1` | 50% of the original video size |
| `2` | 100% of the original video size |
| `3` | 200% of the original video size |
| `4` | Maximize on the current monitor |
| `Enter` | Toggle full screen without changing playlist visibility |

### Playlist

| Shortcut | Action |
| --- | --- |
| `Ctrl+P` | Show / hide the playlist |
| `PgUp` | Play the previous file |
| `PgDn` | Play the next file |
| `Delete` | Remove the selected item from the playlist only |

`PgUp` and `PgDn` also work when the playlist is hidden.

## Using the playlist

### Drag and drop

| Drop location | Result |
| --- | --- |
| Video area on the left | Play the file immediately and rebuild the playlist using the selected mode. |
| Playlist on the right | Append only the dropped files without interrupting playback. |
| Within the playlist | Move the item to the insertion line. |

### Automatic playlist creation

- **Where to choose a mode** — Right-click → **Playlist**, or use the menu at the top of the playlist.
- **Default** — Do not create a playlist

| Option | Result |
| --- | --- |
| Do not create a playlist | Play only the selected video. |
| Add similar files automatically | Group videos in the same folder by title and episode number, such as Trip 02 and Trip 10. |
| Add all videos in the folder | Include files with recognized video extensions in the current folder. Skip subfolders. |

### Playback and editing

- **Play an item** — Click a video in the playlist.
- **Continuous playback** — Playback advances automatically and stops after the last video.
- **Loop** — Repeat only the current video.
- **Resize the playlist** — Drag the divider between the video and the playlist.
- **Manual ordering** — Rebuilding the playlist resets the order.
- **Remove an item** — Right-click an item → **Remove from Playlist**, or press `Delete`.

> **Removing an item leaves the original file intact and does not interrupt playback.**

## Set szPlayer as the default app in Windows

1. In the installed app, press `Ctrl+Shift+D` to open Windows default app settings.
2. Select the video file extension you want to associate.
3. Choose **szPlayer** as the default app.

- **Registration** — Since 0.1.2, installation and updates register szPlayer and its supported extensions for the current user.
- **Prompt** — If szPlayer is not the default for the extension, select **기본 앱 설정 열기** to open settings.
- **나중에** (Later) — Skip further prompts for that extension until you restart the app.
- **File Explorer** — Double-click an associated video to play it in the existing window, or in a new window if multiple windows are enabled.

## Saved settings

| Environment | Location |
| --- | --- |
| Windows installation | `%APPDATA%\szPlayer\settings.json` |
| Development | `.runtime/profile/settings.json` |

- **Language** — If no language is saved, szPlayer uses the first Windows preferred language. Chinese uses Simplified Chinese. Unsupported languages default to English.
- **Playback** — Loop, volume (0–100), mute
- **Playlist** — Creation mode and panel width
- **Windows** — Position, size, maximized state and multiple-window preference
- **Not saved** — Video paths, playlist entries and their order
- **Migration** — The first launch imports the previous playlist preference.

## Development and build

### Run locally

- **Requirements** — Node.js, npm
- **Working directory** — Project root

```sh
npm install
npm start
```

### Reload on changes

```sh
npm run dev
```

| Changed files | Result |
| --- | --- |
| HTML, CSS, renderer scripts | Reload the window |
| Main process, preload script, translations, `package.json` | Restart the app |

- Reloading or restarting closes the current video.
- File watching stops when the app exits.

### Build the Windows x64 installer

1. Before the first build, run `npm start` once to prepare the Electron binary.
2. Close the app and run the build command from the project root.

```sh
npm run dist:win
```

- **Installer** — Velopack (vpk 1.2.161)
- **Output** — `dist/velopack/<version>/szplayer-win-Setup.exe`
- **For end users** — Only `szPlayerSetup.exe` is required.

---

This app was built with the help of AI.
