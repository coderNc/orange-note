use chrono::Utc;
use std::{
  fs,
  path::{Path, PathBuf},
  time::Duration,
};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use tauri::State;
use uuid::Uuid;

use crate::{
  attachments::{AttachmentStorageProvider, LocalAttachmentProvider},
  models::{
    AttachmentMeta, ChatResponse, ChatUsage, ChunkCitation, NoteTreeNode, ProviderConfig,
    RetrievalSettings, SearchHit, SuggestedEdit, VaultMeta,
  },
  state::AppState,
  storage::{
    retrieval_settings::normalize_retrieval_settings,
    schema::{SCHEMA_VERSION, SQLITE_BOOTSTRAP_STATEMENTS},
    sqlite::SqliteStore,
  },
  vault::{
    build_vault_meta, count_markdown_notes, default_vault_root, derive_vault_name,
    ensure_default_vault_seeded, list_note_tree, resolve_vault_path, search_markdown_notes,
  },
};

#[tauri::command(rename_all = "camelCase")]
pub fn list_recent_vaults(state: State<'_, AppState>) -> Result<Vec<VaultMeta>, String> {
  let mut vaults = state
    .recent_vaults
    .lock()
    .map_err(|error| error.to_string())?
    .clone();

  if vaults.is_empty() {
    let workspace_root = state.workspace_root()?;
    let vault_root = default_vault_root(&workspace_root);
    ensure_default_vault_seeded(&vault_root).map_err(|error| error.to_string())?;
    return Ok(vec![
      build_vault_meta(vault_root, Some("Orange Research".into()))
        .map_err(|error| error.to_string())?,
    ]);
  }

  let mut changed = false;
  for vault in &mut vaults {
    let note_count = count_markdown_notes(Path::new(&vault.path)).unwrap_or(vault.note_count);
    if vault.note_count != note_count {
      vault.note_count = note_count;
      changed = true;
    }
  }

  if changed {
    if let Some(store) = state
      .recent_store
      .lock()
      .map_err(|error| error.to_string())?
      .as_ref()
    {
      store.save(&vaults).map_err(|error| error.to_string())?;
    }
    *state
      .recent_vaults
      .lock()
      .map_err(|error| error.to_string())? = vaults.clone();
  }

  Ok(vaults)
}

#[tauri::command(rename_all = "camelCase")]
pub fn open_vault(
  state: State<'_, AppState>,
  vault_path: Option<String>,
) -> Result<VaultMeta, String> {
  let workspace_root = state.workspace_root()?;
  let seed_default = vault_path
    .as_deref()
    .map(|value| value.trim().is_empty())
    .unwrap_or(true);
  let vault_root = match vault_path {
    Some(path) if !path.trim().is_empty() => PathBuf::from(path),
    _ => default_vault_root(&workspace_root),
  };

  if seed_default {
    ensure_default_vault_seeded(&vault_root).map_err(|error| error.to_string())?;
  } else {
    fs::create_dir_all(&vault_root).map_err(|error| error.to_string())?;
  }

  let vault = build_vault_meta(
    vault_root.clone(),
    Some(if seed_default {
      "Orange Research".into()
    } else {
      derive_vault_name(&vault_root)
    }),
  )
  .map_err(|error| error.to_string())?;

  {
    let mut vaults = state
      .recent_vaults
      .lock()
      .map_err(|error| error.to_string())?;

    if let Some(existing) = vaults.iter_mut().find(|item| item.path == vault.path) {
      *existing = vault.clone();
    } else {
      vaults.insert(0, vault.clone());
    }

    vaults.truncate(10);

    if let Some(store) = state
      .recent_store
      .lock()
      .map_err(|error| error.to_string())?
      .as_ref()
    {
      store.save(&vaults).map_err(|error| error.to_string())?;
    }
  }

  *state
    .active_vault
    .lock()
    .map_err(|error| error.to_string())? = Some(vault.clone());

  Ok(vault)
}

#[tauri::command(rename_all = "camelCase")]
pub fn list_vault_tree(
  state: State<'_, AppState>,
  vault_path: Option<String>,
) -> Result<Vec<NoteTreeNode>, String> {
  let vault_root = match vault_path {
    Some(path) if !path.trim().is_empty() => PathBuf::from(path),
    _ => state.active_vault_root()?,
  };

  list_note_tree(&vault_root).map_err(|error| error.to_string())
}

#[tauri::command(rename_all = "camelCase")]
pub fn read_note(state: State<'_, AppState>, note_path: String) -> Result<String, String> {
  let vault_root = state.active_vault_root()?;
  let path = resolve_vault_path(&vault_root, &note_path);
  if path.exists() {
    fs::read_to_string(path).map_err(|error| error.to_string())
  } else {
    Ok("# New Note\n\nStart writing here.\n".to_string())
  }
}

#[tauri::command(rename_all = "camelCase")]
pub fn save_note(
  state: State<'_, AppState>,
  note_path: String,
  content: String,
) -> Result<(), String> {
  let vault_root = state.active_vault_root()?;
  let path = resolve_vault_path(&vault_root, &note_path);
  if let Some(parent) = path.parent() {
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
  }
  fs::write(path, content).map_err(|error| error.to_string())
}

#[tauri::command(rename_all = "camelCase")]
pub fn create_note(
  state: State<'_, AppState>,
  parent_path: String,
  title: String,
) -> Result<String, String> {
  let vault_root = state.active_vault_root()?;
  let requested_title = title.trim();
  if requested_title.is_empty() {
    return Err("Title cannot be empty".into());
  }

  let is_folder_request = requested_title.ends_with('/') || requested_title.ends_with('\\');
  let normalized_title = requested_title
    .trim_end_matches(|character| character == '/' || character == '\\')
    .trim();
  if normalized_title.is_empty() {
    return Err("Title cannot be empty".into());
  }

  let parent = if parent_path.trim().is_empty() {
    vault_root.clone()
  } else {
    resolve_vault_path(&vault_root, &parent_path)
  };

  if is_folder_request {
    let folder_path = parent.join(normalized_title);
    fs::create_dir_all(&folder_path).map_err(|error| error.to_string())?;

    let starter_note = folder_path.join("README.md");
    if !starter_note.exists() {
      fs::write(&starter_note, format!("# {normalized_title}\n\n"))
        .map_err(|error| error.to_string())?;
    }

    sync_vault_note_count(&state, &vault_root)?;
    return Ok(
      starter_note
        .strip_prefix(&vault_root)
        .unwrap_or(&starter_note)
        .to_string_lossy()
        .replace('\\', "/"),
    );
  }

  let file_name = if normalized_title.ends_with(".md") {
    normalized_title.to_owned()
  } else {
    format!("{normalized_title}.md")
  };
  let note_path = parent.join(file_name);
  if let Some(parent_dir) = note_path.parent() {
    fs::create_dir_all(parent_dir).map_err(|error| error.to_string())?;
  }
  if !note_path.exists() {
    fs::write(&note_path, "# New Note\n\n").map_err(|error| error.to_string())?;
  }
  sync_vault_note_count(&state, &vault_root)?;
  Ok(
    note_path
      .strip_prefix(&vault_root)
      .unwrap_or(&note_path)
      .to_string_lossy()
      .replace('\\', "/"),
  )
}

#[tauri::command(rename_all = "camelCase")]
pub fn rename_note(
  state: State<'_, AppState>,
  from_path: String,
  to_path: String,
) -> Result<String, String> {
  let vault_root = state.active_vault_root()?;
  let from = resolve_vault_path(&vault_root, &from_path);
  let to = resolve_vault_path(&vault_root, &to_path);
  if let Some(parent) = to.parent() {
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
  }
  if from.exists() {
    fs::rename(&from, &to).map_err(|error| error.to_string())?;
  }
  sync_vault_note_count(&state, &vault_root)?;
  Ok(
    to.strip_prefix(&vault_root)
      .unwrap_or(&to)
      .to_string_lossy()
      .replace('\\', "/"),
  )
}

#[tauri::command(rename_all = "camelCase")]
pub fn rename_folder(
  state: State<'_, AppState>,
  from_path: String,
  to_path: String,
) -> Result<String, String> {
  let vault_root = state.active_vault_root()?;
  let from = resolve_vault_path(&vault_root, &from_path);
  let to = resolve_vault_path(&vault_root, &to_path);
  if let Some(parent) = to.parent() {
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
  }
  if from.exists() {
    fs::rename(&from, &to).map_err(|error| error.to_string())?;
  }
  sync_vault_note_count(&state, &vault_root)?;
  Ok(
    to.strip_prefix(&vault_root)
      .unwrap_or(&to)
      .to_string_lossy()
      .replace('\\', "/"),
  )
}

#[tauri::command(rename_all = "camelCase")]
pub fn delete_note(state: State<'_, AppState>, note_path: String) -> Result<bool, String> {
  let vault_root = state.active_vault_root()?;
  let path = resolve_vault_path(&vault_root, &note_path);
  let deleted = if path.exists() {
    fs::remove_file(path).map_err(|error| error.to_string())?;
    true
  } else {
    false
  };
  sync_vault_note_count(&state, &vault_root)?;
  Ok(deleted)
}

#[tauri::command(rename_all = "camelCase")]
pub fn delete_folder(state: State<'_, AppState>, folder_path: String) -> Result<bool, String> {
  let vault_root = state.active_vault_root()?;
  let path = resolve_vault_path(&vault_root, &folder_path);
  let deleted = if path.exists() {
    fs::remove_dir_all(path).map_err(|error| error.to_string())?;
    true
  } else {
    false
  };
  sync_vault_note_count(&state, &vault_root)?;
  Ok(deleted)
}

#[tauri::command(rename_all = "camelCase")]
pub fn search_notes(
  state: State<'_, AppState>,
  query: String,
  retrieval: RetrievalSettings,
) -> Result<Vec<SearchHit>, String> {
  let normalized = query.trim();
  if normalized.is_empty() {
    return Ok(Vec::new());
  }

  let retrieval = normalize_retrieval_settings(retrieval);
  let vault_root = state.active_vault_root()?;
  let limit = retrieval.top_k.max(1);
  search_markdown_notes(&vault_root, normalized, limit).map_err(|error| error.to_string())
}

#[tauri::command(rename_all = "camelCase")]
pub fn rebuild_index(state: State<'_, AppState>, retrieval: RetrievalSettings) -> Result<(), String> {
  let manifest = state.index_manifest_file()?;
  if let Some(parent) = manifest.parent() {
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
  }

  let vault_root = state.active_vault_root()?;
  let active_vault = state
    .active_vault
    .lock()
    .map_err(|error| error.to_string())?
    .clone();
  let vault = if let Some(vault) = active_vault {
    vault
  } else {
    build_vault_meta(vault_root.clone(), Some(derive_vault_name(&vault_root)))
      .map_err(|error| error.to_string())?
  };
  let retrieval = normalize_retrieval_settings(retrieval);

  let sqlite = SqliteStore::new(state.sqlite_db_file()?);
  let indexed_note_count = sqlite
    .rebuild_vault(
      &vault,
      &vault_root,
      retrieval.chunk_size,
      retrieval.chunk_overlap,
    )
    .map_err(|error| error.to_string())?;
  sync_vault_note_count(&state, &vault_root)?;

  let payload = serde_json::json!({
    "schemaVersion": SCHEMA_VERSION,
    "rebuiltAt": Utc::now().to_rfc3339(),
    "bootstrapStatements": SQLITE_BOOTSTRAP_STATEMENTS,
    "indexedNoteCount": indexed_note_count,
    "sqlitePath": sqlite.db_path().to_string_lossy(),
  });
  fs::write(
    &manifest,
    serde_json::to_vec_pretty(&payload).map_err(|error| error.to_string())?,
  )
  .map_err(|error| error.to_string())?;

  *state
    .last_index_rebuild_at
    .lock()
    .map_err(|error| error.to_string())? = Some(Utc::now().to_rfc3339());

  Ok(())
}

#[tauri::command(rename_all = "camelCase")]
pub fn get_retrieval_settings(state: State<'_, AppState>) -> Result<RetrievalSettings, String> {
  Ok(
    state
      .retrieval_settings
      .lock()
      .map_err(|error| error.to_string())?
      .clone(),
  )
}

#[tauri::command(rename_all = "camelCase")]
pub fn set_retrieval_settings(
  state: State<'_, AppState>,
  settings: RetrievalSettings,
) -> Result<RetrievalSettings, String> {
  let next = normalize_retrieval_settings(settings);
  {
    let mut current = state
      .retrieval_settings
      .lock()
      .map_err(|error| error.to_string())?;
    *current = next.clone();
  }

  if let Some(store) = state
    .retrieval_store
    .lock()
    .map_err(|error| error.to_string())?
    .as_ref()
  {
    store.save(&next).map_err(|error| error.to_string())?;
  }

  Ok(next)
}

#[tauri::command(rename_all = "camelCase")]
pub fn test_provider_connection(config: ProviderConfig) -> Result<bool, String> {
  if !provider_ready(&config) {
    return Ok(false);
  }

  let client = provider_client(&config)?;
  let response = client
    .get(format!("{}/models", normalize_base_url(&config.base_url)))
    .header("Authorization", format!("Bearer {}", config.api_key.trim()))
    .send()
    .map_err(|error| error.to_string())?;

  Ok(
    response.status().is_success()
      || response.status().as_u16() == 401
      || response.status().as_u16() == 403,
  )
}

#[tauri::command(rename_all = "camelCase")]
pub fn chat_with_note(
  state: State<'_, AppState>,
  note_path: String,
  prompt: String,
  config: Option<ProviderConfig>,
  retrieval: RetrievalSettings,
) -> Result<ChatResponse, String> {
  let retrieval = normalize_retrieval_settings(retrieval);
  let vault_root = state.active_vault_root()?;
  let resolved_note_path = resolve_vault_path(&vault_root, &note_path);
  let note_content = fs::read_to_string(&resolved_note_path).unwrap_or_default();
  let note_title = resolved_note_path
    .file_stem()
    .and_then(|value| value.to_str())
    .filter(|value| !value.trim().is_empty())
    .unwrap_or("Untitled note")
    .to_string();

  let prompt_terms = extract_prompt_terms(&prompt);
  let current_excerpt = excerpt_for_terms(&note_content, &prompt_terms);
  let related_limit = retrieval.top_k.max(retrieval.rerank_top_k);
  let citation_limit = retrieval.rerank_top_k.max(1);
  let related_hits = collect_related_hits(
    &vault_root,
    &note_path,
    &prompt,
    &prompt_terms,
    related_limit,
  );
  let headings = collect_prefixed_lines(&note_content, '#', 4);
  let bullets = collect_bullet_lines(&note_content, 4);
  let word_count = note_content.split_whitespace().count();

  let mut citations = vec![ChunkCitation {
    note_path: note_path.clone(),
    title_path: vec![note_title.clone()],
    excerpt: current_excerpt.clone(),
    start_offset: 0,
    end_offset: current_excerpt.chars().count(),
  }];

  if let Some(active_vault) = state
    .active_vault
    .lock()
    .map_err(|error| error.to_string())?
    .clone()
  {
    let sqlite = SqliteStore::new(state.sqlite_db_file()?);
    if let Ok(indexed_chunks) = sqlite.find_relevant_chunks(
      &active_vault.id,
      &prompt,
      retrieval.top_k,
      retrieval.rerank_top_k,
    ) {
      for chunk in indexed_chunks {
        if chunk.note_path == note_path {
          continue;
        }
        citations.push(ChunkCitation {
          note_path: chunk.note_path,
          title_path: vec![chunk.title],
          excerpt: chunk.chunk_text,
          start_offset: chunk.start_offset,
          end_offset: chunk.end_offset,
        });
      }
    }
  }

  let related_citations: Vec<ChunkCitation> = related_hits
    .iter()
    .take(citation_limit)
    .filter(|hit| !citations.iter().any(|citation| citation.note_path == hit.note_path))
    .map(|hit| ChunkCitation {
      note_path: hit.note_path.clone(),
      title_path: vec![hit.title.clone()],
      excerpt: hit.excerpt.clone(),
      start_offset: hit.line.unwrap_or(1),
      end_offset: hit.line.unwrap_or(1),
    })
    .collect();
  citations.extend(related_citations);

  let local_answer = build_copilot_answer(
    &note_title,
    word_count,
    &headings,
    &bullets,
    &related_hits,
    &prompt,
  );

  let (answer, usage) = if let Some(config) = config.as_ref().filter(|value| provider_ready(value)) {
    match request_provider_chat(
      config,
      &note_title,
      &note_content,
      &prompt,
      &citations,
      citation_limit,
    ) {
      Ok(result) => result,
      Err(_) => {
        let prompt_tokens = prompt.chars().count().saturating_div(4).max(1);
        let completion_tokens = local_answer.chars().count().saturating_div(4).max(1);
        (
          local_answer.clone(),
          ChatUsage {
            prompt_tokens,
            completion_tokens,
            total_tokens: prompt_tokens + completion_tokens,
          },
        )
      }
    }
  } else {
    let prompt_tokens = prompt.chars().count().saturating_div(4).max(1);
    let completion_tokens = local_answer.chars().count().saturating_div(4).max(1);
    (
      local_answer.clone(),
      ChatUsage {
        prompt_tokens,
        completion_tokens,
        total_tokens: prompt_tokens + completion_tokens,
      },
    )
  };

  let suggestion_body = build_suggestion_payload(&headings, &bullets, &prompt);

  Ok(ChatResponse {
    answer,
    citations,
    suggested_edits: vec![SuggestedEdit {
      id: Uuid::new_v4().to_string(),
      label: "Append copilot summary".into(),
      reason: "Insert a concise note-generated summary that still requires user confirmation.".into(),
      action: "append".into(),
      payload: suggestion_body,
    }],
    usage,
  })
}

#[tauri::command(rename_all = "camelCase")]
pub fn insert_attachment(
  note_path: String,
  source_path: String,
  state: State<'_, AppState>,
) -> Result<AttachmentMeta, String> {
  let provider = LocalAttachmentProvider::new(state.attachments_root()?);
  let attachment = provider
    .save(&note_path, PathBuf::from(source_path).as_path())
    .map_err(|error| error.to_string())?;

  state
    .pending_attachments
    .lock()
    .map_err(|error| error.to_string())?
    .push(attachment.clone());

  Ok(attachment)
}

fn sync_vault_note_count(state: &State<'_, AppState>, vault_root: &Path) -> Result<(), String> {
  let note_count = count_markdown_notes(vault_root).map_err(|error| error.to_string())?;
  let mut updated_vaults = None;

  {
    let mut active_vault = state
      .active_vault
      .lock()
      .map_err(|error| error.to_string())?;
    if let Some(vault) = active_vault.as_mut() {
      if PathBuf::from(&vault.path) == vault_root {
        vault.note_count = note_count;
      }
    }
  }

  {
    let mut vaults = state
      .recent_vaults
      .lock()
      .map_err(|error| error.to_string())?;
    if let Some(vault) = vaults
      .iter_mut()
      .find(|item| PathBuf::from(&item.path) == vault_root)
    {
      vault.note_count = note_count;
      updated_vaults = Some(vaults.clone());
    }
  }

  if let Some(vaults) = updated_vaults {
    if let Some(store) = state
      .recent_store
      .lock()
      .map_err(|error| error.to_string())?
      .as_ref()
    {
      store.save(&vaults).map_err(|error| error.to_string())?;
    }
  }

  Ok(())
}

fn extract_prompt_terms(prompt: &str) -> Vec<String> {
  let mut terms = Vec::new();
  for term in prompt.split(|character: char| !character.is_alphanumeric()) {
    let normalized = term.trim().to_lowercase();
    if normalized.len() >= 3 && !terms.contains(&normalized) {
      terms.push(normalized);
    }
  }

  if terms.is_empty() {
    let fallback = prompt.trim().to_lowercase();
    if !fallback.is_empty() {
      terms.push(fallback);
    }
  }

  terms
}

fn excerpt_for_terms(content: &str, terms: &[String]) -> String {
  for line in content.lines() {
    let normalized = line.to_lowercase();
    if terms.iter().any(|term| normalized.contains(term)) {
      return trim_excerpt(line);
    }
  }

  trim_excerpt(content.lines().find(|line| !line.trim().is_empty()).unwrap_or("No content yet."))
}

fn collect_related_hits(
  vault_root: &Path,
  current_note_path: &str,
  prompt: &str,
  prompt_terms: &[String],
  limit: usize,
) -> Vec<SearchHit> {
  let mut hits = search_markdown_notes(vault_root, prompt, limit).unwrap_or_default();
  if hits.is_empty() {
    for term in prompt_terms {
      let next_hits = search_markdown_notes(vault_root, term, limit).unwrap_or_default();
      for hit in next_hits {
        if !hits.iter().any(|existing| existing.note_path == hit.note_path) {
          hits.push(hit);
        }
      }
      if hits.len() >= limit {
        break;
      }
    }
  }

  hits.retain(|hit| hit.note_path != current_note_path);
  hits.truncate(limit);
  hits
}

fn collect_prefixed_lines(content: &str, prefix: char, limit: usize) -> Vec<String> {
  content
    .lines()
    .filter_map(|line| {
      let trimmed = line.trim();
      if trimmed.starts_with(prefix) {
        Some(trimmed.trim_start_matches(prefix).trim().to_string())
      } else {
        None
      }
    })
    .filter(|line| !line.is_empty())
    .take(limit)
    .collect()
}

fn collect_bullet_lines(content: &str, limit: usize) -> Vec<String> {
  content
    .lines()
    .filter_map(|line| {
      let trimmed = line.trim();
      if trimmed.starts_with("- ") || trimmed.starts_with("* ") {
        Some(trimmed[2..].trim().to_string())
      } else {
        None
      }
    })
    .filter(|line| !line.is_empty())
    .take(limit)
    .collect()
}

fn build_copilot_answer(
  note_title: &str,
  word_count: usize,
  headings: &[String],
  bullets: &[String],
  related_hits: &[SearchHit],
  prompt: &str,
) -> String {
  let heading_summary = if headings.is_empty() {
    "No explicit section headings were found".to_string()
  } else {
    format!("Main sections: {}", headings.join(", "))
  };

  let bullet_summary = if bullets.is_empty() {
    "No bullet list was detected in the current note".to_string()
  } else {
    format!("Key bullets: {}", bullets.join("; "))
  };

  let related_summary = if related_hits.is_empty() {
    "No additional vault notes matched the current prompt".to_string()
  } else {
    format!(
      "Related notes: {}",
      related_hits
        .iter()
        .map(|hit| hit.title.clone())
        .collect::<Vec<_>>()
        .join(", ")
    )
  };

  format!(
    "Current note `{}` has about {} words. {}. {}. {}. Prompt focus: {}.",
    note_title,
    word_count,
    heading_summary,
    bullet_summary,
    related_summary,
    prompt.trim()
  )
}

fn build_suggestion_payload(headings: &[String], bullets: &[String], prompt: &str) -> String {
  let mut lines = vec!["## Copilot Summary".to_string()];
  if !headings.is_empty() {
    lines.push(format!("- Sections worth refining: {}", headings.join(", ")));
  }
  if !bullets.is_empty() {
    lines.push(format!("- Existing action points: {}", bullets.join("; ")));
  }
  lines.push(format!("- Follow-up prompt: {}", prompt.trim()));
  format!("\n\n{}\n", lines.join("\n"))
}

fn trim_excerpt(text: &str) -> String {
  let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
  if compact.chars().count() <= 180 {
    compact
  } else {
    compact.chars().take(177).collect::<String>() + "..."
  }
}

#[derive(Debug, Serialize)]
struct OpenAiChatRequest {
  model: String,
  messages: Vec<OpenAiMessage>,
}

#[derive(Debug, Serialize)]
struct OpenAiMessage {
  role: String,
  content: String,
}

#[derive(Debug, Deserialize)]
struct OpenAiChatResponse {
  choices: Vec<OpenAiChoice>,
  usage: Option<OpenAiUsage>,
}

#[derive(Debug, Deserialize)]
struct OpenAiChoice {
  message: OpenAiAssistantMessage,
}

#[derive(Debug, Deserialize)]
struct OpenAiAssistantMessage {
  content: String,
}

#[derive(Debug, Deserialize)]
struct OpenAiUsage {
  prompt_tokens: Option<usize>,
  completion_tokens: Option<usize>,
  total_tokens: Option<usize>,
}

fn provider_ready(config: &ProviderConfig) -> bool {
  !config.base_url.trim().is_empty()
    && !config.chat_model.trim().is_empty()
    && !config.api_key.trim().is_empty()
}

fn normalize_base_url(base_url: &str) -> String {
  base_url.trim().trim_end_matches('/').to_string()
}

fn provider_client(config: &ProviderConfig) -> Result<Client, String> {
  Client::builder()
    .timeout(Duration::from_millis(config.timeout_ms.max(1000)))
    .build()
    .map_err(|error| error.to_string())
}

fn request_provider_chat(
  config: &ProviderConfig,
  note_title: &str,
  note_content: &str,
  prompt: &str,
  citations: &[ChunkCitation],
  citation_limit: usize,
) -> Result<(String, ChatUsage), String> {
  let client = provider_client(config)?;
  let context = note_content.chars().take(6000).collect::<String>();
  let citation_context = citations
    .iter()
    .take(citation_limit.max(1))
    .map(|citation| format!("- {} :: {}", citation.note_path, citation.excerpt))
    .collect::<Vec<_>>()
    .join("\n");

  let request = OpenAiChatRequest {
    model: config.chat_model.clone(),
    messages: vec![
      OpenAiMessage {
        role: "system".into(),
        content: "You are an AI note copilot. Answer using the provided note and citations. If context is limited, say so briefly and avoid fabrication. Keep responses concise and useful for note-taking.".into(),
      },
      OpenAiMessage {
        role: "user".into(),
        content: format!(
          "Current note title: {}\n\nCurrent note content:\n{}\n\nRetrieved citations:\n{}\n\nUser request: {}",
          note_title,
          context,
          if citation_context.is_empty() { "- No extra citations".into() } else { citation_context },
          prompt,
        ),
      },
    ],
  };

  let response = client
    .post(format!("{}/chat/completions", normalize_base_url(&config.base_url)))
    .header("Authorization", format!("Bearer {}", config.api_key.trim()))
    .json(&request)
    .send()
    .map_err(|error| error.to_string())?;

  if !response.status().is_success() {
    return Err(format!("provider returned status {}", response.status()));
  }

  let payload: OpenAiChatResponse = response.json().map_err(|error| error.to_string())?;
  let answer = payload
    .choices
    .first()
    .map(|choice| choice.message.content.trim().to_string())
    .filter(|content| !content.is_empty())
    .ok_or_else(|| "provider returned no answer".to_string())?;
  let usage = payload.usage.unwrap_or(OpenAiUsage {
    prompt_tokens: None,
    completion_tokens: None,
    total_tokens: None,
  });

  let prompt_tokens = usage.prompt_tokens.unwrap_or_else(|| prompt.chars().count().saturating_div(4).max(1));
  let completion_tokens = usage.completion_tokens.unwrap_or_else(|| answer.chars().count().saturating_div(4).max(1));
  let total_tokens = usage.total_tokens.unwrap_or(prompt_tokens + completion_tokens);

  Ok((
    answer,
    ChatUsage {
      prompt_tokens,
      completion_tokens,
      total_tokens,
    },
  ))
}









