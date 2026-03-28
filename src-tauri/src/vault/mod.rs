use std::{
  ffi::OsStr,
  fs,
  io,
  path::{Path, PathBuf},
};

use chrono::Utc;

use crate::models::{NoteTreeNode, SearchHit, VaultMeta};

pub const DEFAULT_VAULT_NAME: &str = "Orange Research";
pub const DEFAULT_INBOX_NOTE: &str = "Inbox.md";

pub fn default_vault_root(workspace_root: &Path) -> PathBuf {
  workspace_root.join("vault")
}

pub fn derive_vault_name(path: &Path) -> String {
  path
    .file_name()
    .and_then(OsStr::to_str)
    .filter(|value| !value.trim().is_empty())
    .map(|value| value.to_owned())
    .unwrap_or_else(|| DEFAULT_VAULT_NAME.to_string())
}

pub fn build_default_vault(path: PathBuf) -> VaultMeta {
  build_vault_meta(path, Some(DEFAULT_VAULT_NAME.to_string())).unwrap_or_else(|_| VaultMeta {
    id: format!("vault-{}", Utc::now().timestamp_millis()),
    name: DEFAULT_VAULT_NAME.into(),
    path: String::new(),
    opened_at: Utc::now().to_rfc3339(),
    note_count: 0,
  })
}

pub fn build_vault_meta(path: PathBuf, name: Option<String>) -> io::Result<VaultMeta> {
  let note_count = count_markdown_notes(&path)?;
  Ok(VaultMeta {
    id: format!("vault-{}", Utc::now().timestamp_millis()),
    name: name.unwrap_or_else(|| derive_vault_name(&path)),
    path: path.to_string_lossy().to_string(),
    opened_at: Utc::now().to_rfc3339(),
    note_count,
  })
}

pub fn ensure_vault_root(path: &Path) -> io::Result<()> {
  fs::create_dir_all(path)
}

pub fn ensure_default_vault_seeded(path: &Path) -> io::Result<()> {
  ensure_vault_root(path)?;
  if count_markdown_notes(path)? == 0 {
    let inbox = path.join(DEFAULT_INBOX_NOTE);
    if !inbox.exists() {
      fs::write(
        inbox,
        "# Inbox\n\nStart collecting ideas, tasks, and references here.\n",
      )?;
    }
  }
  Ok(())
}

pub fn resolve_vault_path(vault_root: &Path, input: &str) -> PathBuf {
  let candidate = PathBuf::from(input);
  if candidate.is_absolute() {
    candidate
  } else {
    vault_root.join(candidate)
  }
}

pub fn count_markdown_notes(vault_root: &Path) -> io::Result<usize> {
  if !vault_root.exists() {
    return Ok(0);
  }

  fn visit(path: &Path, count: &mut usize) -> io::Result<()> {
    for entry in fs::read_dir(path)? {
      let entry = entry?;
      let entry_path = entry.path();
      let name = entry.file_name();
      if is_hidden(&name) {
        continue;
      }

      let file_type = entry.file_type()?;
      if file_type.is_dir() {
        visit(&entry_path, count)?;
      } else if is_markdown_file(&entry_path) {
        *count += 1;
      }
    }
    Ok(())
  }

  let mut count = 0;
  visit(vault_root, &mut count)?;
  Ok(count)
}

pub fn list_note_tree(vault_root: &Path) -> io::Result<Vec<NoteTreeNode>> {
  if !vault_root.exists() {
    return Ok(Vec::new());
  }

  collect_tree_nodes(vault_root, vault_root, 0)
}

pub fn search_markdown_notes(vault_root: &Path, query: &str, limit: usize) -> io::Result<Vec<SearchHit>> {
  let normalized = query.trim().to_lowercase();
  if normalized.is_empty() {
    return Ok(Vec::new());
  }

  let mut hits = Vec::new();
  collect_search_hits(vault_root, vault_root, &normalized, limit, &mut hits)?;
  hits.sort_by(|left, right| {
    right
      .score
      .partial_cmp(&left.score)
      .unwrap_or(std::cmp::Ordering::Equal)
      .then_with(|| left.title.cmp(&right.title))
  });
  hits.truncate(limit);
  Ok(hits)
}

pub fn placeholder_citation(note_path: String) -> crate::models::ChunkCitation {
  crate::models::ChunkCitation {
    note_path,
    title_path: vec!["Goals".into(), "Retrieval".into()],
    excerpt: "Local markdown truth and hybrid retrieval are non-negotiable for v1.".into(),
    start_offset: 16,
    end_offset: 84,
  }
}

fn collect_tree_nodes(base: &Path, current: &Path, depth: usize) -> io::Result<Vec<NoteTreeNode>> {
  let mut nodes = Vec::new();
  let mut entries = Vec::new();

  for entry in fs::read_dir(current)? {
    let entry = entry?;
    let entry_path = entry.path();
    let name = entry.file_name();

    if is_hidden(&name) {
      continue;
    }

    let file_type = entry.file_type()?;
    if file_type.is_dir() {
      entries.push((0usize, name.to_string_lossy().to_string(), entry_path, file_type));
    } else if is_markdown_file(&entry_path) {
      entries.push((1usize, name.to_string_lossy().to_string(), entry_path, file_type));
    }
  }

  entries.sort_by(|left, right| {
    left
      .0
      .cmp(&right.0)
      .then_with(|| left.1.to_lowercase().cmp(&right.1.to_lowercase()))
  });

  for (_, name, entry_path, file_type) in entries {
    if file_type.is_dir() {
      let children = collect_tree_nodes(base, &entry_path, depth + 1)?;
      if children.is_empty() {
        continue;
      }
      nodes.push(NoteTreeNode {
        id: relative_display(base, &entry_path),
        name,
        path: relative_display(base, &entry_path),
        kind: "folder".into(),
        children: Some(children),
        depth,
      });
    } else {
      nodes.push(NoteTreeNode {
        id: relative_display(base, &entry_path),
        name,
        path: relative_display(base, &entry_path),
        kind: "file".into(),
        children: None,
        depth,
      });
    }
  }

  Ok(nodes)
}

fn collect_search_hits(
  base: &Path,
  current: &Path,
  query: &str,
  limit: usize,
  hits: &mut Vec<SearchHit>,
) -> io::Result<()> {
  for entry in fs::read_dir(current)? {
    let entry = entry?;
    let entry_path = entry.path();
    let name = entry.file_name();

    if is_hidden(&name) {
      continue;
    }

    let file_type = entry.file_type()?;
    if file_type.is_dir() {
      collect_search_hits(base, &entry_path, query, limit, hits)?;
      continue;
    }

    if !is_markdown_file(&entry_path) {
      continue;
    }

    let content = fs::read_to_string(&entry_path).unwrap_or_default();
    let title = entry_path
      .file_stem()
      .and_then(OsStr::to_str)
      .unwrap_or_else(|| entry_path.file_name().and_then(OsStr::to_str).unwrap_or("Untitled"))
      .to_string();
    let relative = relative_display(base, &entry_path);
    let haystack = format!("{}\n{}\n{}", title.to_lowercase(), relative.to_lowercase(), content.to_lowercase());

    if !haystack.contains(query) {
      continue;
    }

    let (line, excerpt) = build_excerpt(&content, query, &relative, &title);
    let occurrences = content.to_lowercase().matches(query).count() as f32;
    let title_bonus = if title.to_lowercase().contains(query) { 5.0 } else { 0.0 };
    let path_bonus = if relative.to_lowercase().contains(query) { 2.0 } else { 0.0 };
    hits.push(SearchHit {
      note_path: relative,
      title,
      excerpt,
      score: occurrences.max(1.0) + title_bonus + path_bonus,
      line,
    });

    if hits.len() >= limit.saturating_mul(4) {
      continue;
    }
  }

  Ok(())
}

fn build_excerpt(content: &str, query: &str, relative: &str, title: &str) -> (Option<usize>, String) {
  for (line_number, line) in content.lines().enumerate() {
    if line.to_lowercase().contains(query) {
      return (Some(line_number + 1), trim_excerpt(line));
    }
  }

  let fallback = content.lines().next().unwrap_or(title);
  (
    None,
    trim_excerpt(if fallback.trim().is_empty() { relative } else { fallback }),
  )
}

fn trim_excerpt(text: &str) -> String {
  let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
  if compact.chars().count() <= 180 {
    compact
  } else {
    compact.chars().take(177).collect::<String>() + "..."
  }
}

fn relative_display(base: &Path, path: &Path) -> String {
  path
    .strip_prefix(base)
    .unwrap_or(path)
    .to_string_lossy()
    .replace('\\', "/")
}

fn is_hidden(name: &OsStr) -> bool {
  name.to_string_lossy().starts_with('.')
}

fn is_markdown_file(path: &Path) -> bool {
  path
    .extension()
    .and_then(OsStr::to_str)
    .is_some_and(|extension| extension.eq_ignore_ascii_case("md"))
}

#[cfg(test)]
mod tests {
  use super::{
    count_markdown_notes, ensure_default_vault_seeded, list_note_tree, search_markdown_notes,
  };
  use std::{
    fs,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
  };

  fn temp_dir() -> PathBuf {
    let unique = SystemTime::now()
      .duration_since(UNIX_EPOCH)
      .expect("valid time")
      .as_nanos();
    let path = std::env::temp_dir().join(format!("orange-note-vault-test-{unique}"));
    fs::create_dir_all(&path).expect("create temp dir");
    path
  }

  #[test]
  fn seeds_default_inbox_for_empty_vault() {
    let dir = temp_dir();
    ensure_default_vault_seeded(&dir).expect("seed vault");
    assert!(dir.join("Inbox.md").exists());
    let _ = fs::remove_dir_all(dir);
  }

  #[test]
  fn lists_markdown_tree_and_skips_hidden_files() {
    let dir = temp_dir();
    fs::create_dir_all(dir.join("Projects")).expect("create folder");
    fs::write(dir.join("Projects").join("Alpha.md"), "# Alpha").expect("write note");
    fs::write(dir.join(".hidden.md"), "# Hidden").expect("write hidden note");

    let tree = list_note_tree(&dir).expect("list tree");
    assert_eq!(tree.len(), 1);
    assert_eq!(tree[0].name, "Projects");
    let children = tree[0].children.as_ref().expect("folder children");
    assert_eq!(children.len(), 1);
    assert_eq!(children[0].path, "Projects/Alpha.md");

    let _ = fs::remove_dir_all(dir);
  }

  #[test]
  fn searches_markdown_content_and_titles() {
    let dir = temp_dir();
    fs::write(dir.join("Roadmap.md"), "# Roadmap\n\nOrange search is here")
      .expect("write roadmap");
    fs::write(dir.join("Notes.md"), "# Notes\n\nNo match").expect("write notes");

    let hits = search_markdown_notes(&dir, "orange", 10).expect("search notes");
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].note_path, "Roadmap.md");

    let count = count_markdown_notes(&dir).expect("count notes");
    assert_eq!(count, 2);

    let _ = fs::remove_dir_all(dir);
  }
}