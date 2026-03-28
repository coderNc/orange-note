import { invoke } from "@tauri-apps/api/core";
import type {
  AttachmentMeta,
  ChatResponse,
  NoteTreeNode,
  ProviderConfig,
  RetrievalSettings,
  SearchHit,
  VaultMeta,
} from "@/shared/contracts";

export const tauri = {
  listRecentVaults: () => invoke<VaultMeta[]>("list_recent_vaults"),
  openVault: (vaultPath?: string) => invoke<VaultMeta>("open_vault", { vaultPath }),
  listNoteTree: (vaultPath?: string) =>
    invoke<NoteTreeNode[]>("list_vault_tree", { vaultPath }),
  readNote: (notePath: string) => invoke<string>("read_note", { notePath }),
  saveNote: (notePath: string, content: string) =>
    invoke<void>("save_note", { notePath, content }),
  createNote: (parentPath: string, title: string) =>
    invoke<string>("create_note", { parentPath, title }),
  createFolder: (parentPath: string, title: string) =>
    invoke<string>("create_note", {
      parentPath,
      title: title.endsWith("/") || title.endsWith("\\") ? title : `${title}/`,
    }),
  renameNote: (fromPath: string, toPath: string) =>
    invoke<string>("rename_note", { fromPath, toPath }),
  renameFolder: (fromPath: string, toPath: string) =>
    invoke<string>("rename_folder", { fromPath, toPath }),
  deleteNote: (notePath: string) => invoke<boolean>("delete_note", { notePath }),
  deleteFolder: (folderPath: string) => invoke<boolean>("delete_folder", { folderPath }),
  searchNotes: (query: string, retrieval: RetrievalSettings) => invoke<SearchHit[]>("search_notes", { query, retrieval }),
  rebuildIndex: (retrieval: RetrievalSettings) => invoke<void>("rebuild_index", { retrieval }),
  getRetrievalSettings: () => invoke<RetrievalSettings>("get_retrieval_settings"),
  setRetrievalSettings: (settings: RetrievalSettings) =>
    invoke<RetrievalSettings>("set_retrieval_settings", { settings }),
  testProviderConnection: (config: ProviderConfig) =>
    invoke<boolean>("test_provider_connection", { config }),
  chatWithNote: (notePath: string, prompt: string, retrieval: RetrievalSettings, config?: ProviderConfig) =>
    invoke<ChatResponse>("chat_with_note", { notePath, prompt, config, retrieval }),
  insertAttachment: (notePath: string, sourcePath: string) =>
    invoke<AttachmentMeta>("insert_attachment", { notePath, sourcePath }),
};
