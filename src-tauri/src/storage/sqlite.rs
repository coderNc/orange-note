use std::{
  collections::hash_map::DefaultHasher,
  fs,
  hash::{Hash, Hasher},
  path::{Path, PathBuf},
};

use anyhow::Result;
use chrono::Utc;
use rusqlite::{params, Connection};

use crate::{
  models::VaultMeta,
  storage::schema::SQLITE_BOOTSTRAP_STATEMENTS,
};

#[derive(Debug, Clone)]
pub struct IndexedChunk {
  pub note_path: String,
  pub title: String,
  pub chunk_text: String,
  pub start_offset: usize,
  pub end_offset: usize,
}

#[derive(Debug, Clone, Default)]
pub struct SqliteStore {
  db_path: PathBuf,
}

impl SqliteStore {
  pub fn new(db_path: PathBuf) -> Self {
    Self { db_path }
  }

  pub fn db_path(&self) -> &Path {
    &self.db_path
  }

  pub fn is_configured(&self) -> bool {
    !self.db_path.as_os_str().is_empty()
  }

  pub fn bootstrap(&self) -> Result<()> {
    if let Some(parent) = self.db_path.parent() {
      fs::create_dir_all(parent)?;
    }

    let connection = Connection::open(&self.db_path)?;
    for statement in SQLITE_BOOTSTRAP_STATEMENTS {
      connection.execute_batch(statement)?;
    }

    Ok(())
  }

  pub fn rebuild_vault(
    &self,
    vault: &VaultMeta,
    vault_root: &Path,
    chunk_size: usize,
    chunk_overlap: usize,
  ) -> Result<usize> {
    self.bootstrap()?;
    let mut connection = Connection::open(&self.db_path)?;
    let tx = connection.transaction()?;

    tx.execute(
      "insert into vaults (id, name, path, opened_at, note_count) values (?1, ?2, ?3, ?4, ?5)
       on conflict(id) do update set name = excluded.name, path = excluded.path, opened_at = excluded.opened_at, note_count = excluded.note_count",
      params![vault.id, vault.name, vault.path, vault.opened_at, vault.note_count as i64],
    )?;

    tx.execute("delete from note_chunks where note_id in (select id from notes where vault_id = ?1)", params![vault.id])?;
    tx.execute("delete from notes where vault_id = ?1", params![vault.id])?;

    let files = collect_markdown_files(vault_root)?;
    let mut note_count = 0usize;

    for file in files {
      let relative_path = file
        .strip_prefix(vault_root)
        .unwrap_or(&file)
        .to_string_lossy()
        .replace('\\', "/");
      let title = file
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or(&relative_path)
        .to_string();
      let content = fs::read_to_string(&file).unwrap_or_default();
      let note_id = format!("{}::{}", vault.id, relative_path);
      let content_hash = calculate_content_hash(&content);
      let updated_at = Utc::now().to_rfc3339();

      tx.execute(
        "insert into notes (id, vault_id, note_path, title, content_hash, updated_at) values (?1, ?2, ?3, ?4, ?5, ?6)",
        params![note_id, vault.id, relative_path, title, content_hash, updated_at],
      )?;

      for (index, chunk) in chunk_markdown(&content, chunk_size, chunk_overlap)
        .into_iter()
        .enumerate()
      {
        tx.execute(
          "insert into note_chunks (id, note_id, chunk_index, chunk_text, start_offset, end_offset) values (?1, ?2, ?3, ?4, ?5, ?6)",
          params![
            format!("{}::{}", note_id, index),
            note_id,
            index as i64,
            chunk.chunk_text,
            chunk.start_offset as i64,
            chunk.end_offset as i64,
          ],
        )?;
      }

      note_count += 1;
    }

    tx.execute(
      "insert into index_manifest (id, schema_version, rebuilt_at) values (1, 1, ?1)
       on conflict(id) do update set schema_version = excluded.schema_version, rebuilt_at = excluded.rebuilt_at",
      params![Utc::now().to_rfc3339()],
    )?;

    tx.commit()?;
    Ok(note_count)
  }

  pub fn find_relevant_chunks(
    &self,
    vault_id: &str,
    query: &str,
    top_k: usize,
    rerank_top_k: usize,
  ) -> Result<Vec<IndexedChunk>> {
    if !self.db_path.exists() {
      return Ok(Vec::new());
    }

    let terms = query_terms(query);
    if terms.is_empty() {
      return Ok(Vec::new());
    }

    let connection = Connection::open(&self.db_path)?;
    let mut chunks = Vec::new();
    let candidate_limit = top_k.max(rerank_top_k).max(1);

    for term in &terms {
      let pattern = format!("%{}%", term.to_lowercase());
      let mut statement = connection.prepare(
        "select notes.note_path, notes.title, note_chunks.chunk_text, note_chunks.start_offset, note_chunks.end_offset
         from note_chunks
         join notes on notes.id = note_chunks.note_id
         where notes.vault_id = ?1 and lower(note_chunks.chunk_text) like ?2
         order by notes.note_path asc, note_chunks.chunk_index asc
         limit ?3",
      )?;

      let rows = statement.query_map(params![vault_id, pattern, candidate_limit as i64], |row| {
        Ok(IndexedChunk {
          note_path: row.get(0)?,
          title: row.get(1)?,
          chunk_text: row.get(2)?,
          start_offset: row.get::<_, i64>(3)? as usize,
          end_offset: row.get::<_, i64>(4)? as usize,
        })
      })?;

      for row in rows {
        let chunk = row?;
        if !chunks.iter().any(|existing: &IndexedChunk| {
          existing.note_path == chunk.note_path
            && existing.start_offset == chunk.start_offset
            && existing.end_offset == chunk.end_offset
        }) {
          chunks.push(chunk);
        }
        if chunks.len() >= candidate_limit {
          break;
        }
      }
    }

    chunks.sort_by(|left, right| {
      score_chunk(right, &terms)
        .cmp(&score_chunk(left, &terms))
        .then_with(|| left.note_path.cmp(&right.note_path))
        .then_with(|| left.start_offset.cmp(&right.start_offset))
    });
    chunks.truncate(rerank_top_k.max(1));
    Ok(chunks)
  }
}

#[derive(Debug, Clone)]
struct ChunkRecord {
  chunk_text: String,
  start_offset: usize,
  end_offset: usize,
}

fn collect_markdown_files(root: &Path) -> Result<Vec<PathBuf>> {
  fn visit(path: &Path, files: &mut Vec<PathBuf>) -> Result<()> {
    for entry in fs::read_dir(path)? {
      let entry = entry?;
      let entry_path = entry.path();
      let name = entry.file_name();
      if name.to_string_lossy().starts_with('.') {
        continue;
      }

      let file_type = entry.file_type()?;
      if file_type.is_dir() {
        visit(&entry_path, files)?;
      } else if entry_path
        .extension()
        .and_then(|value| value.to_str())
        .is_some_and(|extension| extension.eq_ignore_ascii_case("md"))
      {
        files.push(entry_path);
      }
    }
    Ok(())
  }

  let mut files = Vec::new();
  if root.exists() {
    visit(root, &mut files)?;
  }
  files.sort();
  Ok(files)
}

fn chunk_markdown(content: &str, chunk_size: usize, chunk_overlap: usize) -> Vec<ChunkRecord> {
  if content.trim().is_empty() {
    return Vec::new();
  }

  let chunk_size = chunk_size.max(1);
  let chunk_overlap = chunk_overlap.min(chunk_size.saturating_sub(1));
  let chars: Vec<char> = content.chars().collect();
  let mut chunks = Vec::new();
  let mut start = 0usize;

  while start < chars.len() {
    let end = (start + chunk_size).min(chars.len());
    let chunk_text: String = chars[start..end].iter().collect();
    chunks.push(ChunkRecord {
      chunk_text,
      start_offset: start,
      end_offset: end,
    });

    if end == chars.len() {
      break;
    }

    let next_start = end.saturating_sub(chunk_overlap);
    start = if next_start <= start { end } else { next_start };
  }

  chunks
}

fn score_chunk(chunk: &IndexedChunk, terms: &[String]) -> usize {
  let haystack = format!("{} {}", chunk.title.to_lowercase(), chunk.chunk_text.to_lowercase());
  terms
    .iter()
    .map(|term| haystack.matches(term).count())
    .sum::<usize>()
    .saturating_add(1)
}

fn calculate_content_hash(content: &str) -> String {
  let mut hasher = DefaultHasher::new();
  content.hash(&mut hasher);
  format!("{:016x}", hasher.finish())
}

fn query_terms(query: &str) -> Vec<String> {
  let mut terms = Vec::new();
  for term in query.split(|character: char| !character.is_alphanumeric()) {
    let normalized = term.trim().to_lowercase();
    if normalized.len() >= 3 && !terms.contains(&normalized) {
      terms.push(normalized);
    }
  }

  if terms.is_empty() {
    let fallback = query.trim().to_lowercase();
    if !fallback.is_empty() {
      terms.push(fallback);
    }
  }

  terms
}
