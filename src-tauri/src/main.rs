#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::Manager;

struct BackendState {
    child: Mutex<Option<Child>>,
}

fn project_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .expect("workspace root")
        .to_path_buf()
}

fn start_backend_process() -> Option<Child> {
    let root = project_root();
    let backend_dir = root.join("backend");

    let mut command = if cfg!(target_os = "windows") {
        let mut c = Command::new("python");
        c.args(["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8765"]);
        c
    } else {
        let mut c = Command::new("python3");
        c.args(["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8765"]);
        c
    };

    command
        .current_dir(backend_dir)
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    command.spawn().ok()
}

/// Probe the backend health endpoint. Returns true if the backend responds with HTTP 200.
fn backend_is_healthy() -> bool {
    // Use a short-lived TCP connect + minimal HTTP GET without any external crates.
    use std::io::{Read, Write};
    use std::net::TcpStream;

    let Ok(mut stream) = TcpStream::connect("127.0.0.1:8765") else { return false; };
    let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
    let req = b"GET /health HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n";
    if stream.write_all(req).is_err() { return false; }
    let mut buf = [0u8; 64];
    if let Ok(n) = stream.read(&mut buf) {
        // Minimal check: response starts with "HTTP/1" and contains "200"
        let s = String::from_utf8_lossy(&buf[..n]);
        return s.contains("200");
    }
    false
}

fn main() {
    let state = Arc::new(BackendState {
        child: Mutex::new(None),
    });

    tauri::Builder::default()
        .manage(Arc::clone(&state))
        .setup(move |app| {
            // Start backend on first launch
            let s = app.state::<Arc<BackendState>>();
            if let Some(child) = start_backend_process() {
                if let Ok(mut lock) = s.child.lock() {
                    *lock = Some(child);
                }
            }

            // ── Crash-recovery watchdog ───────────────────────────────────
            // After a short startup grace period, poll the /health endpoint
            // every 10 s and restart the backend process if it stops responding.
            let watchdog_state = Arc::clone(&state);
            std::thread::spawn(move || {
                // Initial grace period: wait 8 s for backend to boot.
                std::thread::sleep(Duration::from_secs(8));
                loop {
                    std::thread::sleep(Duration::from_secs(10));
                    if !backend_is_healthy() {
                        // Kill stale process (if still around) and respawn.
                        if let Ok(mut lock) = watchdog_state.child.lock() {
                            if let Some(child) = lock.as_mut() {
                                let _ = child.kill();
                                let _ = child.wait();
                            }
                            *lock = start_backend_process();
                        }
                    }
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                let app = window.app_handle();
                let backend = Arc::clone(&*app.state::<Arc<BackendState>>());
                if let Ok(mut lock) = backend.child.lock() {
                    if let Some(child) = lock.as_mut() {
                        let _ = child.kill();
                        let _ = child.wait();
                    }
                    *lock = None;
                };
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
