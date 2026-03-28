use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultMeta {
  pub id: String,
  pub name: String,
  pub path: String,
  pub opened_at: String,
  pub note_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteTreeNode {
  pub id: String,
  pub name: String,
  pub path: String,
  pub kind: String,
  pub children: Option<Vec<NoteTreeNode>>,
  pub depth: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
  pub note_path: String,
  pub title: String,
  pub excerpt: String,
  pub score: f32,
  pub line: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChunkCitation {
  pub note_path: String,
  pub title_path: Vec<String>,
  pub excerpt: String,
  pub start_offset: usize,
  pub end_offset: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SuggestedEdit {
  pub id: String,
  pub label: String,
  pub reason: String,
  pub action: String,
  pub payload: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatUsage {
  pub prompt_tokens: usize,
  pub completion_tokens: usize,
  pub total_tokens: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatResponse {
  pub answer: String,
  pub citations: Vec<ChunkCitation>,
  pub suggested_edits: Vec<SuggestedEdit>,
  pub usage: ChatUsage,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderConfig {
  pub base_url: String,
  pub api_key: String,
  pub chat_model: String,
  pub embedding_model: String,
  pub reranker_model: Option<String>,
  pub timeout_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct RetrievalSettings {
  pub chunk_size: usize,
  pub chunk_overlap: usize,
  pub top_k: usize,
  pub rerank_top_k: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentMeta {
  pub id: String,
  pub note_path: String,
  pub asset_rel_path: String,
  pub mime: String,
  pub width: Option<u32>,
  pub height: Option<u32>,
  pub hash: String,
  pub source_type: String,
  pub storage_type: String,
  pub remote_url: Option<String>,
  pub sync_status: String,
}



