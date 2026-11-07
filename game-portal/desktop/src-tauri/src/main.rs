// Ẩn cửa sổ dòng lệnh khi chạy bản phát hành trên Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    trishteam_game_lib::run()
}
