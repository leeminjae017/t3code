//! A thin native shell: the official `t3` server runs on its own and serves the web UI;
//! this app only hosts that UI in a WKWebView and pairs itself with the server.

use std::{
    fs,
    io::{Read, Write},
    net::{TcpStream, ToSocketAddrs},
    path::PathBuf,
    process::Command,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{
    menu::{Menu, MenuItem, Submenu},
    AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};
use tauri_plugin_opener::OpenerExt;
use url::Url;

const MAIN: &str = "main";
const DEFAULT_SERVER_URL: &str = "http://127.0.0.1:3773";

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
struct ShellConfig {
    server_url: String,
    /// T3CODE_HOME of the server, used to mint a pairing token with `t3 pair`.
    t3_home: Option<String>,
    /// Path to the official `t3` binary.
    t3_bin: Option<String>,
    #[serde(default)]
    paired_origin: Option<String>,
}

impl Default for ShellConfig {
    fn default() -> Self {
        Self {
            server_url: std::env::var("T3_TAURI_SERVER_URL")
                .unwrap_or_else(|_| DEFAULT_SERVER_URL.into()),
            t3_home: std::env::var("T3CODE_HOME").ok(),
            t3_bin: std::env::var("T3_TAURI_T3_BIN").ok(),
            paired_origin: None,
        }
    }
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("config.json"))
}

fn load_config(app: &AppHandle) -> ShellConfig {
    config_path(app)
        .ok()
        .and_then(|p| fs::read_to_string(p).ok())
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn store_config(app: &AppHandle, config: &ShellConfig) -> Result<(), String> {
    let json = serde_json::to_string_pretty(config).map_err(|e| e.to_string())?;
    fs::write(config_path(app)?, json).map_err(|e| e.to_string())
}

fn origin_of(url: &Url) -> String {
    url.origin().ascii_serialization()
}

/// GET /.well-known/t3/environment over plain HTTP without pulling in an HTTP client.
fn probe(server_url: &str) -> Result<serde_json::Value, String> {
    let url = Url::parse(server_url).map_err(|e| format!("Invalid URL: {e}"))?;
    if url.scheme() != "http" {
        return Err("Only http:// server URLs can be probed; use the URL the t3 server prints.".into());
    }
    let host = url.host_str().ok_or("URL has no host")?;
    let port = url.port_or_known_default().unwrap_or(80);
    let addr = (host, port)
        .to_socket_addrs()
        .map_err(|e| e.to_string())?
        .next()
        .ok_or("Host did not resolve")?;
    let mut stream =
        TcpStream::connect_timeout(&addr, Duration::from_millis(1500)).map_err(|e| {
            format!("Cannot reach {host}:{port} ({e}). Is `t3 serve` running?")
        })?;
    stream.set_read_timeout(Some(Duration::from_secs(3))).ok();
    write!(
        stream,
        "GET /.well-known/t3/environment HTTP/1.0\r\nHost: {host}:{port}\r\nAccept: application/json\r\n\r\n"
    )
    .map_err(|e| e.to_string())?;
    let mut response = String::new();
    stream.read_to_string(&mut response).map_err(|e| e.to_string())?;
    let (head, body) = response.split_once("\r\n\r\n").ok_or("Malformed HTTP response")?;
    if !head.starts_with("HTTP/1.1 200") && !head.starts_with("HTTP/1.0 200") {
        return Err(format!(
            "Server answered: {}",
            head.lines().next().unwrap_or_default()
        ));
    }
    let value: serde_json::Value =
        serde_json::from_str(body.trim()).map_err(|_| "Not a T3 Code server")?;
    if value.get("environmentId").is_none() {
        return Err("Not a T3 Code server".into());
    }
    Ok(value)
}

fn find_t3_bin(config: &ShellConfig) -> Option<PathBuf> {
    if let Some(bin) = &config.t3_bin {
        return Some(PathBuf::from(bin));
    }
    let home = std::env::var("HOME").ok()?;
    // GUI apps do not inherit the login shell PATH.
    [
        format!("{home}/.local/bin/t3"),
        "/opt/homebrew/bin/t3".into(),
        "/usr/local/bin/t3".into(),
        format!("{home}/.t3/bin/t3"),
    ]
    .into_iter()
    .map(PathBuf::from)
    .find(|p| p.exists())
}

/// Runs `t3 pair` against the configured T3CODE_HOME and returns the loopback pairing URL.
fn mint_pairing_url(config: &ShellConfig) -> Result<String, String> {
    let bin = find_t3_bin(config).ok_or("Could not find the `t3` binary. Set its path below.")?;
    let mut cmd = Command::new(&bin);
    cmd.args(["pair", "--label", "Tauri shell", "--ttl", "5m"]);
    if let Some(home) = &config.t3_home {
        let expanded = match (home.strip_prefix("~/"), std::env::var("HOME")) {
            (Some(rest), Ok(user_home)) => format!("{user_home}/{rest}"),
            _ => home.clone(),
        };
        cmd.env("T3CODE_HOME", expanded);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("Failed to run {}: {e}", bin.display()))?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let token = stdout
        .lines()
        .find_map(|line| line.trim().strip_prefix("Token:").map(|t| t.trim().to_string()))
        .ok_or_else(|| {
            format!(
                "`t3 pair` did not print a token: {}",
                String::from_utf8_lossy(&output.stderr).trim()
            )
        })?;
    let base = config.server_url.trim_end_matches('/');
    Ok(format!("{base}/pair#token={token}"))
}

fn main_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    app.get_webview_window(MAIN).ok_or_else(|| "main window missing".into())
}

fn navigate(app: &AppHandle, target: &str) -> Result<(), String> {
    let url = Url::parse(target).map_err(|e| e.to_string())?;
    main_window(app)?.navigate(url).map_err(|e| e.to_string())
}

fn show_connect_page(app: &AppHandle) {
    if let Ok(window) = main_window(app) {
        let _ = window.navigate(connect_page_url());
    }
}

fn connect_page_url() -> Url {
    #[cfg(target_os = "windows")]
    let raw = "http://tauri.localhost/index.html";
    #[cfg(not(target_os = "windows"))]
    let raw = "tauri://localhost/index.html";
    Url::parse(raw).expect("static url")
}

/// Pairs on first use of a server origin, then opens the web UI served by that server.
fn open_server(app: &AppHandle, mut config: ShellConfig, force_pair: bool) -> Result<(), String> {
    let server = Url::parse(&config.server_url).map_err(|e| format!("Invalid URL: {e}"))?;
    probe(&config.server_url)?;
    let origin = origin_of(&server);
    let needs_pair = force_pair || config.paired_origin.as_deref() != Some(origin.as_str());
    let target = if needs_pair {
        match mint_pairing_url(&config) {
            Ok(url) => {
                config.paired_origin = Some(origin);
                url
            }
            // Without a local t3 CLI the web UI's own pairing screen still works.
            Err(err) if !force_pair => {
                eprintln!("pairing skipped: {err}");
                config.server_url.clone()
            }
            Err(err) => return Err(err),
        }
    } else {
        config.server_url.clone()
    };
    store_config(app, &config)?;
    navigate(app, &target)
}

#[tauri::command]
fn get_config(app: AppHandle) -> ShellConfig {
    load_config(&app)
}

#[tauri::command]
fn probe_server(server_url: String) -> Result<serde_json::Value, String> {
    probe(&server_url)
}

#[tauri::command]
fn connect(app: AppHandle, config: ShellConfig, force_pair: bool) -> Result<(), String> {
    let mut merged = load_config(&app);
    if merged.server_url != config.server_url {
        merged.paired_origin = None;
    }
    merged.server_url = config.server_url.trim().trim_end_matches('/').to_string();
    merged.t3_home = config.t3_home.filter(|s| !s.trim().is_empty());
    merged.t3_bin = config.t3_bin.filter(|s| !s.trim().is_empty());
    open_server(&app, merged, force_pair)
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::default(app)?;
    let connection = Submenu::with_items(
        app,
        "Server",
        true,
        &[
            &MenuItem::with_id(app, "server-settings", "Server Settings…", true, Some("CmdOrCtrl+Shift+,"))?,
            &MenuItem::with_id(app, "server-repair", "Pair Again", true, None::<&str>)?,
            &MenuItem::with_id(app, "server-reload", "Reload", true, Some("CmdOrCtrl+R"))?,
            &MenuItem::with_id(app, "server-open-browser", "Open in Browser", true, None::<&str>)?,
        ],
    )?;
    menu.append(&connection)?;
    Ok(menu)
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .invoke_handler(tauri::generate_handler![get_config, probe_server, connect])
        .menu(build_menu)
        .on_menu_event(|app, event| {
            let config = load_config(app);
            match event.id().as_ref() {
                "server-settings" => show_connect_page(app),
                "server-repair" => {
                    if let Err(err) = open_server(app, config, true) {
                        eprintln!("pair failed: {err}");
                        show_connect_page(app);
                    }
                }
                "server-reload" => {
                    if let Ok(window) = main_window(app) {
                        let _ = window.eval("location.reload()");
                    }
                }
                "server-open-browser" => {
                    let _ = app.opener().open_url(config.server_url, None::<&str>);
                }
                _ => {}
            }
        })
        .setup(|app| {
            let handle = app.handle().clone();
            let nav_handle = handle.clone();
            let window = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()))
                .title("T3 Code")
                .inner_size(1280.0, 860.0)
                .min_inner_size(720.0, 480.0)
                .title_bar_style(tauri::TitleBarStyle::Visible)
                // Let the web UI receive HTML5 file drops (composer attachments).
                .disable_drag_drop_handler()
                .on_navigation(move |url| {
                    let server = Url::parse(&load_config(&nav_handle).server_url).ok();
                    let internal = matches!(url.scheme(), "tauri" | "about" | "data" | "blob")
                        || url.host_str() == Some("tauri.localhost")
                        || server.as_ref().is_some_and(|s| origin_of(s) == origin_of(url));
                    if !internal && matches!(url.scheme(), "http" | "https" | "mailto") {
                        let _ = nav_handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    internal
                })
                .on_new_window({
                    let handle = handle.clone();
                    move |url, _features| {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                        tauri::webview::NewWindowResponse::Deny
                    }
                })
                .build()?;
            let _ = window;

            let config = load_config(&handle);
            if let Err(err) = open_server(&handle, config, false) {
                eprintln!("startup connect failed: {err}");
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running the Tauri shell");
}
