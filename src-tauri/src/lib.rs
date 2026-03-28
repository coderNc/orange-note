mod attachments;
mod commands;
mod models;
mod storage;
mod state;
mod vault;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_opener::init())
    .manage(state::AppState::default())
    .setup(|app| {
      let state = app.state::<state::AppState>();
      state.bootstrap().map_err(|error| error.to_string())?;
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      commands::list_recent_vaults,
      commands::open_vault,
      commands::list_vault_tree,
      commands::read_note,
      commands::save_note,
      commands::create_note,
      commands::rename_note,
      commands::rename_folder,
      commands::delete_note,
      commands::delete_folder,
      commands::search_notes,
      commands::rebuild_index,
      commands::get_retrieval_settings,
      commands::set_retrieval_settings,
      commands::test_provider_connection,
      commands::chat_with_note,
      commands::insert_attachment,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
