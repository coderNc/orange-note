use std::{path::PathBuf, sync::Mutex};

use crate::{
  models::{AttachmentMeta, RetrievalSettings, VaultMeta},
  storage::{
    recent_vaults::RecentVaultStore,
    retrieval_settings::{default_retrieval_settings, RetrievalSettingsStore},
    workspace::WorkspaceLayout,
  },
};

#[derive(Default)]
pub struct AppState {
  pub recent_vaults: Mutex<Vec<VaultMeta>>,
  pub active_vault: Mutex<Option<VaultMeta>>,
  pub recent_store: Mutex<Option<RecentVaultStore>>,
  pub retrieval_store: Mutex<Option<RetrievalSettingsStore>>,
  pub workspace_layout: Mutex<WorkspaceLayout>,
  pub pending_attachments: Mutex<Vec<AttachmentMeta>>,
  pub last_index_rebuild_at: Mutex<Option<String>>,
  pub retrieval_settings: Mutex<RetrievalSettings>,
}

impl AppState {
  pub fn bootstrap(&self) -> Result<(), String> {
    let layout = WorkspaceLayout::discover().map_err(|error| error.to_string())?;
    layout.ensure_dirs().map_err(|error| error.to_string())?;

    let recent_store = RecentVaultStore::new(layout.recent_vaults_file());
    let retrieval_store = RetrievalSettingsStore::new(layout.retrieval_settings_file());
    let recent_vaults = recent_store.load().map_err(|error| error.to_string())?;
    let retrieval_settings = retrieval_store
      .load()
      .unwrap_or_else(|_| default_retrieval_settings());

    *self
      .workspace_layout
      .lock()
      .map_err(|error| error.to_string())? = layout;
    *self
      .recent_store
      .lock()
      .map_err(|error| error.to_string())? = Some(recent_store);
    *self
      .retrieval_store
      .lock()
      .map_err(|error| error.to_string())? = Some(retrieval_store);
    *self
      .recent_vaults
      .lock()
      .map_err(|error| error.to_string())? = recent_vaults;
    *self
      .retrieval_settings
      .lock()
      .map_err(|error| error.to_string())? = retrieval_settings;

    Ok(())
  }

  pub fn workspace_root(&self) -> Result<PathBuf, String> {
    Ok(
      self
        .workspace_layout
        .lock()
        .map_err(|error| error.to_string())?
        .workspace_root()
        .to_path_buf(),
    )
  }

  pub fn default_vault_root(&self) -> Result<PathBuf, String> {
    Ok(self.workspace_root()?.join("vault"))
  }

  pub fn active_vault_root(&self) -> Result<PathBuf, String> {
    if let Some(active_vault) = self
      .active_vault
      .lock()
      .map_err(|error| error.to_string())?
      .as_ref()
    {
      return Ok(PathBuf::from(&active_vault.path));
    }

    self.default_vault_root()
  }

  pub fn attachments_root(&self) -> Result<PathBuf, String> {
    Ok(
      self
        .workspace_layout
        .lock()
        .map_err(|error| error.to_string())?
        .attachments_root(),
    )
  }

  pub fn index_manifest_file(&self) -> Result<PathBuf, String> {
    Ok(
      self
        .workspace_layout
        .lock()
        .map_err(|error| error.to_string())?
        .index_manifest_file(),
    )
  }

  pub fn sqlite_db_file(&self) -> Result<PathBuf, String> {
    Ok(
      self
        .workspace_layout
        .lock()
        .map_err(|error| error.to_string())?
        .sqlite_db_file(),
    )
  }
}
