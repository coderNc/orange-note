use std::{
  env,
  fs,
  io,
  path::{Path, PathBuf},
};

#[derive(Debug, Clone, Default)]
pub struct WorkspaceLayout {
  root: PathBuf,
}

impl WorkspaceLayout {
  pub fn discover() -> io::Result<Self> {
    let root = if let Ok(override_root) = env::var("ORANGE_NOTE_HOME") {
      PathBuf::from(override_root)
    } else {
      env::current_dir()?.join(".orange-note")
    };

    Ok(Self { root })
  }

  pub fn ensure_dirs(&self) -> io::Result<()> {
    fs::create_dir_all(self.root.join("attachments"))?;
    fs::create_dir_all(self.root.join("cache"))?;
    fs::create_dir_all(self.root.join("index"))?;
    fs::create_dir_all(self.root.join("sqlite"))?;
    Ok(())
  }

  pub fn workspace_root(&self) -> &Path {
    &self.root
  }

  pub fn recent_vaults_file(&self) -> PathBuf {
    self.root.join("recent-vaults.json")
  }

  pub fn retrieval_settings_file(&self) -> PathBuf {
    self.root.join("retrieval-settings.json")
  }

  pub fn index_manifest_file(&self) -> PathBuf {
    self.root.join("index").join("manifest.json")
  }

  pub fn sqlite_db_file(&self) -> PathBuf {
    self.root.join("sqlite").join("orange-note.sqlite")
  }

  pub fn attachments_root(&self) -> PathBuf {
    self.root.join("attachments")
  }
}
