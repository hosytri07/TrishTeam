//! TrishTEAM Game — app máy tính (kiểu A): cửa sổ mở thẳng kho game trên mạng.
//! Nội dung game luôn là bản mới nhất ở https://game.trishteam.io.vn,
//! sửa game chỉ cần đưa web lên (DEPLOY-GAME.bat), không phải phát hành lại app.

use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// Trang được phép mở ngay trong cửa sổ game (kho game, đăng nhập Firebase/Google).
/// Trang khác (ví dụ S-RETC MiniApp để đăng ký) mở bằng trình duyệt của máy.
fn in_app(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "data" | "blob" => return true,
        "http" | "https" => {}
        _ => return false,
    }
    let h = url.host_str().unwrap_or("");
    let ends = |s: &str| h == s || h.ends_with(&format!(".{s}"));
    h == "tauri.localhost"
        || h == "localhost"
        || h == "game.trishteam.io.vn"
        || h.ends_with(".vercel.app")
        || h == "trishteam-17c2d.firebaseapp.com"
        || h == "trishteam-17c2d.web.app"
        || ends("google.com")
        || ends("gstatic.com")
        || ends("googleapis.com")
        || ends("googleusercontent.com")
}

/// Chạy trên mọi trang trong cửa sổ:
/// - liên kết mở tab mới (target=_blank) thì mở trong cùng cửa sổ, nếu là trang ngoài thì Rust chuyển sang trình duyệt;
/// - window.open bị chặn để đăng nhập Google tự chuyển sang kiểu chuyển trang (giống các app S-RETC).
const INIT_JS: &str = r#"
(function () {
  if (window.__ttgame) return; window.__ttgame = 1;
  window.open = function (u) {
    try { if (u) { var x = new URL(u, location.href); if (!/firebaseapp\.com|google|gstatic/.test(x.hostname)) location.href = x.href; } } catch (e) {}
    return null;
  };
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[target="_blank"]') : null;
    if (!a || !a.href) return;
    e.preventDefault(); location.href = a.href;
  }, true);
})();
"#;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("TrishTEAM Game")
                .inner_size(1366.0, 820.0)
                .min_inner_size(960.0, 600.0)
                .center()
                .maximized(true)
                .initialization_script(INIT_JS)
                .on_navigation(move |url| {
                    if in_app(url) {
                        true
                    } else {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                        false
                    }
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("không khởi động được TrishTEAM Game");
}
