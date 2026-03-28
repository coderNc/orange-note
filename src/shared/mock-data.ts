import type {
  ChatThread,
  NoteTreeNode,
  OpenTab,
  SearchHit,
  VaultMeta,
} from "@/shared/contracts";

export const mockVaults: VaultMeta[] = [
  {
    id: "vault-orange",
    name: "Orange Research",
    path: "D:/Notes/Orange Research",
    openedAt: new Date().toISOString(),
    noteCount: 124,
  },
  {
    id: "vault-product",
    name: "Product Ideas",
    path: "D:/Notes/Product Ideas",
    openedAt: new Date(Date.now() - 86_400_000).toISOString(),
    noteCount: 42,
  },
];

export const mockTree: NoteTreeNode[] = [
  {
    id: "folder-roadmap",
    name: "Roadmap",
    path: "Roadmap",
    kind: "folder",
    depth: 0,
    children: [
      {
        id: "file-v1",
        name: "v1-scope.md",
        path: "Roadmap/v1-scope.md",
        kind: "file",
        depth: 1,
      },
      {
        id: "file-v2",
        name: "v2-notes.md",
        path: "Roadmap/v2-notes.md",
        kind: "file",
        depth: 1,
      },
    ],
  },
  {
    id: "file-daily",
    name: "Daily Digest.md",
    path: "Daily Digest.md",
    kind: "file",
    depth: 0,
  },
];

export const mockTabs: OpenTab[] = [
  {
    id: "tab-v1",
    notePath: "Roadmap/v1-scope.md",
    title: "v1-scope.md",
    content: "# Orange Note v1\n\n## Goals\n\n- Local markdown truth\n- Copilot panel\n- RAG citations\n",
    isDirty: false,
    mode: "wysiwyg",
    updatedAt: new Date().toISOString(),
  },
  {
    id: "tab-daily",
    notePath: "Daily Digest.md",
    title: "Daily Digest.md",
    content: "# Daily Digest\n\n- [ ] Review retrieval latency\n- [ ] Finalize theme tokens\n",
    isDirty: true,
    mode: "source",
    updatedAt: new Date().toISOString(),
  },
];

export const mockSearchHits: SearchHit[] = [
  {
    notePath: "Roadmap/v1-scope.md",
    title: "v1-scope.md",
    excerpt: "Local markdown truth and hybrid retrieval are non-negotiable for v1.",
    score: 0.98,
    line: 3,
  },
  {
    notePath: "Daily Digest.md",
    title: "Daily Digest.md",
    excerpt: "Finalize theme tokens for liquid glass sidebars and readable editor canvas.",
    score: 0.91,
    line: 2,
  },
];

export const mockThreads: ChatThread[] = [
  {
    id: "thread-current-note",
    title: "Current note copilot",
    messages: [
      {
        id: "m1",
        role: "assistant",
        content: "I can summarize the current note, suggest edits, or search your vault for related context.",
        createdAt: new Date().toISOString(),
      },
    ],
  },
];

