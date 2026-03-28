export type ThemeMode = "light" | "dark" | "system";

export type EditorMode = "wysiwyg" | "source" | "preview";

export interface VaultMeta {
  id: string;
  name: string;
  path: string;
  openedAt: string;
  noteCount: number;
}

export interface NoteTreeNode {
  id: string;
  name: string;
  path: string;
  kind: "file" | "folder";
  children?: NoteTreeNode[];
  depth: number;
}

export interface OpenTab {
  id: string;
  notePath: string;
  title: string;
  content: string;
  isDirty: boolean;
  mode: EditorMode;
  updatedAt: string;
}

export interface SearchHit {
  notePath: string;
  title: string;
  excerpt: string;
  score: number;
  line?: number;
}

export interface ChunkCitation {
  notePath: string;
  titlePath: string[];
  excerpt: string;
  startOffset: number;
  endOffset: number;
}

export interface SuggestedEdit {
  id: string;
  label: string;
  reason: string;
  action: "insert" | "replace-selection" | "append" | "new-note";
  payload: string;
}

export interface ChatUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: string;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
}

export interface ChatResponse {
  answer: string;
  citations: ChunkCitation[];
  suggestedEdits: SuggestedEdit[];
  usage: ChatUsage;
}

export interface ProviderConfig {
  baseUrl: string;
  apiKey: string;
  chatModel: string;
  embeddingModel: string;
  rerankerModel?: string;
  timeoutMs: number;
}

export interface RetrievalSettings {
  chunkSize: number;
  chunkOverlap: number;
  topK: number;
  rerankTopK: number;
}

export interface AttachmentMeta {
  id: string;
  notePath: string;
  assetRelPath: string;
  mime: string;
  width?: number;
  height?: number;
  hash: string;
  sourceType: "drop" | "paste" | "import";
  storageType: "local" | "remote";
  remoteUrl?: string;
  syncStatus: "local-only" | "pending" | "synced";
}

export interface AppearanceSettings {
  theme: ThemeMode;
  sidebarWidth: number;
  aiPanelWidth: number;
  glassMode: "adaptive" | "always" | "reduced";
}

export interface OutlineItem {
  id: string;
  text: string;
  level: number;
  line: number;
}


