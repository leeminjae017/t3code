# Tauri shell (macOS, Apple Silicon)

A ~5 MB native window for the T3 Code web UI. It does not bundle a server. The
official `t3` server runs on its own and serves the web UI; this app opens that
UI in a WKWebView and pairs itself with the server.

```
t3 serve (official runtime) ──HTTP/WS──▶ T3 Code Tauri.app (WKWebView)
          ▲                                       │
          └──── `t3 pair` (one-time token) ◀──────┘ first launch only
```

## Build

Needs Rust (`rustup`) and Node (for `npx`). It is not a pnpm workspace package.

```sh
apps/tauri/build.sh
# → src-tauri/target/aarch64-apple-darwin/release/bundle/{macos,dmg}/
```

## Run

1. Start the official server, for example `t3 serve --lan` (or install it as a
   background service with `t3 up`).
2. Open the app. On first launch it runs `t3 pair` against the configured data
   directory, opens the one-time pairing link, and keeps the session cookie.
3. **Server → Server Settings…** changes the server URL, `T3CODE_HOME`, or the
   `t3` path. Settings live in
   `~/Library/Application Support/dev.t3code.tauri-shell/config.json`.

Links to other origins open in the default browser. HTML5 file drops reach the
web UI (Tauri's own drop handler is off).

## Not available compared to the Electron app

The web UI runs in its browser mode because there is no `window.desktopBridge`.
Everything behind that bridge is missing: in-app server exposure, Tailscale,
SSH and WSL environments, auto-update, native folder and file pickers, real
file paths for dropped files, dragging files out, Snap Shot, the embedded
preview browser, Apple on-device speech, dock badge and native notifications,
T3 account sign-in through Clerk, provider OAuth callbacks and `t3code://` deep
links, the `t3` CLI installer and `t3 app` activation, native context menus,
and migration of the Electron app's local client settings.
