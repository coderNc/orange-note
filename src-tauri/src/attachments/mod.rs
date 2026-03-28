use std::{
  fs,
  io,
  path::{Path, PathBuf},
};

use chrono::{Datelike, Utc};
use uuid::Uuid;

use crate::models::AttachmentMeta;

pub trait AttachmentStorageProvider: Send + Sync {
  fn save(&self, note_path: &str, source_path: &Path) -> io::Result<AttachmentMeta>;
  fn resolve_url(&self, asset_rel_path: &str) -> String;
  fn delete(&self, asset_rel_path: &str) -> io::Result<()>;
  fn move_attachment(&self, from: &Path, to: &Path) -> io::Result<()>;
  fn get_meta(&self, asset_rel_path: &str) -> io::Result<Option<AttachmentMeta>>;
}

#[derive(Debug, Clone)]
pub struct LocalAttachmentProvider {
  root_dir: PathBuf,
}

impl LocalAttachmentProvider {
  pub fn new(root_dir: PathBuf) -> Self {
    Self { root_dir }
  }

  fn asset_dir(&self) -> PathBuf {
    let now = Utc::now();
    self
      .root_dir
      .join(format!("{:04}", now.year()))
      .join(format!("{:02}", now.month()))
      .join(format!("{:02}", now.day()))
  }
}

impl AttachmentStorageProvider for LocalAttachmentProvider {
  fn save(&self, note_path: &str, source_path: &Path) -> io::Result<AttachmentMeta> {
    let ext = source_path
      .extension()
      .and_then(|value| value.to_str())
      .unwrap_or("bin");
    let file_name = format!("{}.{}", Uuid::new_v4(), ext);
    let destination_dir = self.asset_dir();
    fs::create_dir_all(&destination_dir)?;
    let destination = destination_dir.join(&file_name);

    if source_path.exists() {
      fs::copy(source_path, &destination)?;
    } else {
      fs::write(&destination, [])?;
    }

    let relative = destination
      .strip_prefix(&self.root_dir)
      .unwrap_or(&destination)
      .to_string_lossy()
      .replace('\\', "/");

    Ok(AttachmentMeta {
      id: Uuid::new_v4().to_string(),
      note_path: note_path.to_string(),
      asset_rel_path: relative,
      mime: "application/octet-stream".into(),
      width: None,
      height: None,
      hash: format!("local-{}", destination.display()),
      source_type: "import".into(),
      storage_type: "local".into(),
      remote_url: None,
      sync_status: "local-only".into(),
    })
  }

  fn resolve_url(&self, asset_rel_path: &str) -> String {
    format!("asset://{}", asset_rel_path.replace('\\', "/"))
  }

  fn delete(&self, asset_rel_path: &str) -> io::Result<()> {
    let path = self.root_dir.join(asset_rel_path);
    if path.exists() {
      fs::remove_file(path)?;
    }
    Ok(())
  }

  fn move_attachment(&self, from: &Path, to: &Path) -> io::Result<()> {
    if let Some(parent) = to.parent() {
      fs::create_dir_all(parent)?;
    }
    fs::rename(from, to)
  }

  fn get_meta(&self, asset_rel_path: &str) -> io::Result<Option<AttachmentMeta>> {
    let path = self.root_dir.join(asset_rel_path);
    if !path.exists() {
      return Ok(None);
    }

    Ok(Some(AttachmentMeta {
      id: Uuid::new_v4().to_string(),
      note_path: String::new(),
      asset_rel_path: asset_rel_path.to_string(),
      mime: "application/octet-stream".into(),
      width: None,
      height: None,
      hash: format!("local-{}", path.display()),
      source_type: "import".into(),
      storage_type: "local".into(),
      remote_url: None,
      sync_status: "local-only".into(),
    }))
  }
}


