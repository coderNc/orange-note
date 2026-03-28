use std::{fs, io, path::PathBuf};

use crate::models::RetrievalSettings;

#[derive(Debug, Clone)]
pub struct RetrievalSettingsStore {
  file_path: PathBuf,
}

impl RetrievalSettingsStore {
  pub fn new(file_path: PathBuf) -> Self {
    Self { file_path }
  }

  pub fn load(&self) -> io::Result<RetrievalSettings> {
    if !self.file_path.exists() {
      return Ok(default_retrieval_settings());
    }

    let bytes = fs::read(&self.file_path)?;
    let settings = serde_json::from_slice(&bytes).unwrap_or_else(|_| default_retrieval_settings());
    Ok(normalize_retrieval_settings(settings))
  }

  pub fn save(&self, settings: &RetrievalSettings) -> io::Result<()> {
    if let Some(parent) = self.file_path.parent() {
      fs::create_dir_all(parent)?;
    }

    let payload = serde_json::to_vec_pretty(settings)
      .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    fs::write(&self.file_path, payload)
  }
}

pub fn default_retrieval_settings() -> RetrievalSettings {
  RetrievalSettings {
    chunk_size: 800,
    chunk_overlap: 160,
    top_k: 8,
    rerank_top_k: 4,
  }
}

pub fn normalize_retrieval_settings(settings: RetrievalSettings) -> RetrievalSettings {
  let chunk_size = settings.chunk_size.max(1);
  let chunk_overlap = settings.chunk_overlap.min(chunk_size.saturating_sub(1));
  let top_k = settings.top_k.max(1);
  let rerank_top_k = settings.rerank_top_k.max(1);

  RetrievalSettings {
    chunk_size,
    chunk_overlap,
    top_k,
    rerank_top_k,
  }
}
