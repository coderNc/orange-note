use std::{fs, io, path::PathBuf};

use crate::models::VaultMeta;

#[derive(Debug, Clone)]
pub struct RecentVaultStore {
  file_path: PathBuf,
}

impl RecentVaultStore {
  pub fn new(file_path: PathBuf) -> Self {
    Self { file_path }
  }

  pub fn load(&self) -> io::Result<Vec<VaultMeta>> {
    if !self.file_path.exists() {
      return Ok(Vec::new());
    }

    let bytes = fs::read(&self.file_path)?;
    let vaults = serde_json::from_slice(&bytes).unwrap_or_default();
    Ok(vaults)
  }

  pub fn save(&self, vaults: &[VaultMeta]) -> io::Result<()> {
    if let Some(parent) = self.file_path.parent() {
      fs::create_dir_all(parent)?;
    }

    let payload = serde_json::to_vec_pretty(vaults)
      .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    fs::write(&self.file_path, payload)
  }

  pub fn upsert(&self, vault: VaultMeta, vaults: &mut Vec<VaultMeta>) -> io::Result<()> {
    if let Some(existing) = vaults.iter_mut().find(|item| item.path == vault.path) {
      *existing = vault;
    } else {
      vaults.insert(0, vault);
    }

    vaults.truncate(10);
    self.save(vaults)
  }
}


