import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Bot,
  ChevronDown,
  Database,
  FileText,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Paperclip,
  Plus,
  SendHorizontal,
  Sparkles,
  WandSparkles,
} from "lucide-react";
import type { ChatMessage, ChatResponse, ChatThread, ChunkCitation, ProviderConfig, RetrievalSettings, SuggestedEdit } from "@/shared/contracts";
import { tauri } from "@/shared/tauri";
import { useSettingsStore } from "@/features/settings/settings-store";
import "./ai-panel.css";

type CopilotThread = ChatThread & {
  notePath: string;
  citations: ChunkCitation[];
  suggestedEdits: SuggestedEdit[];
};

interface PersistedCopilotState {
  activeThreadId: string;
  threads: CopilotThread[];
}

interface CopilotFallbackCopy {
  answer: string;
  citationTitle: string;
  citationExcerpt: string;
  editLabel: string;
  editReason: string;
  editPayload: string;
}

export interface CopilotPanelProps {
  notePath?: string;
  noteTitle?: string;
  className?: string;
  onApplySuggestion?: (edit: SuggestedEdit) => void;
}

const createMessageId = () => crypto.randomUUID();
const COPILOT_STORAGE_PREFIX = "orange-note.copilot";

const buildThread = (notePath: string, title: string): CopilotThread => ({
  id: createMessageId(),
  title,
  messages: [],
  notePath,
  citations: [],
  suggestedEdits: [],
});

const buildAssistantMessage = (content: string): ChatMessage => ({
  id: createMessageId(),
  role: "assistant",
  content,
  createdAt: new Date().toISOString(),
});

const buildUserMessage = (content: string): ChatMessage => ({
  id: createMessageId(),
  role: "user",
  content,
  createdAt: new Date().toISOString(),
});

function copilotStorageKey(notePath: string) {
  return `${COPILOT_STORAGE_PREFIX}:${encodeURIComponent(notePath)}`;
}

function seedThreads(notePath: string, firstThreadTitle: string): PersistedCopilotState {
  const thread = buildThread(notePath, firstThreadTitle);
  return {
    activeThreadId: thread.id,
    threads: [thread],
  };
}

function loadPersistedThreads(notePath: string, firstThreadTitle: string): PersistedCopilotState {
  if (typeof window === "undefined") {
    return seedThreads(notePath, firstThreadTitle);
  }

  try {
    const raw = window.localStorage.getItem(copilotStorageKey(notePath));
    if (!raw) {
      return seedThreads(notePath, firstThreadTitle);
    }

    const parsed = JSON.parse(raw) as Partial<PersistedCopilotState>;
    const threads = Array.isArray(parsed.threads)
      ? parsed.threads
          .filter((thread): thread is CopilotThread => Boolean(thread?.id && Array.isArray(thread?.messages)))
          .map((thread) => ({
            ...thread,
            notePath,
          }))
      : [];

    if (!threads.length) {
      return seedThreads(notePath, firstThreadTitle);
    }

    const activeThreadId =
      parsed.activeThreadId && threads.some((thread) => thread.id === parsed.activeThreadId)
        ? parsed.activeThreadId
        : threads[0].id;

    return { activeThreadId, threads };
  } catch {
    return seedThreads(notePath, firstThreadTitle);
  }
}

function persistThreads(notePath: string, state: PersistedCopilotState) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(copilotStorageKey(notePath), JSON.stringify(state));
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function threadPreview(messages: ChatMessage[], fallback: string) {
  const last = messages[messages.length - 1];
  return last?.content.slice(0, 46) ?? fallback;
}

function safeNoteTitle(noteTitle?: string, notePath?: string) {
  return noteTitle ?? notePath ?? "Untitled note";
}

async function requestCopilotResponse(
  notePath: string,
  prompt: string,
  retrieval: RetrievalSettings,
  copy: CopilotFallbackCopy,
  config?: ProviderConfig,
): Promise<ChatResponse> {
  try {
    return await tauri.chatWithNote(notePath, prompt, retrieval, config);
  } catch {
    return {
      answer: copy.answer,
      citations: [
        {
          notePath,
          titlePath: [safeNoteTitle(undefined, notePath), copy.citationTitle],
          excerpt: copy.citationExcerpt,
          startOffset: 0,
          endOffset: 74,
        },
      ],
      suggestedEdits: [
        {
          id: createMessageId(),
          label: copy.editLabel,
          reason: copy.editReason,
          action: "append",
          payload: copy.editPayload,
        },
      ],
      usage: {
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
      },
    };
  }
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const { t } = useTranslation();
  const isUser = message.role === "user";

  return (
    <article className={`ai-message ${isUser ? "is-user" : "is-assistant"}`}>
      <div className="ai-message-meta">
        <span>{isUser ? t("ai.you") : t("ai.copilot")}</span>
        <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
      </div>
      <p>{message.content}</p>
    </article>
  );
}

function CitationCard({ citation }: { citation: ChunkCitation }) {
  const { t } = useTranslation();

  return (
    <article className="ai-result-card">
      <div className="ai-result-card__header">
        <div>
          <p className="ai-result-card__kicker">{t("ai.citation")}</p>
          <strong>{citation.titlePath.at(-1) ?? citation.notePath}</strong>
        </div>
      </div>
      <p>{citation.excerpt}</p>
      <div className="ai-result-card__chips">
        <span className="ai-chip">{citation.notePath}</span>
        <span className="ai-chip">
          {citation.startOffset} - {citation.endOffset}
        </span>
      </div>
    </article>
  );
}

function SuggestedEditCard({ edit, onApply }: { edit: SuggestedEdit; onApply: (edit: SuggestedEdit) => void }) {
  const { t } = useTranslation();

  return (
    <article className="ai-result-card">
      <div className="ai-result-card__header">
        <div>
          <p className="ai-result-card__kicker">{t("ai.suggestedEdit")}</p>
          <strong>{edit.label}</strong>
        </div>
        <span className="ai-action-pill">{edit.action}</span>
      </div>
      <p>{edit.reason}</p>
      <pre>{edit.payload}</pre>
      <button type="button" className="ai-apply-button" onClick={() => onApply(edit)}>
        <WandSparkles size={14} /> {t("ai.applySuggestion")}
      </button>
    </article>
  );
}

export function CurrentNoteCopilotPanel({
  notePath = "Roadmap/v1-scope.md",
  noteTitle,
  onApplySuggestion,
  className,
}: CopilotPanelProps) {
  const { t } = useTranslation();
  const providerConfig = useSettingsStore((state) => state.ai);
  const retrieval = useSettingsStore((state) => state.retrieval);
  const fallbackCopy: CopilotFallbackCopy = {
    answer: t("ai.fallbackAnswer"),
    citationTitle: t("ai.fallbackCitationTitle"),
    citationExcerpt: t("ai.fallbackCitationExcerpt"),
    editLabel: t("ai.fallbackEditLabel"),
    editReason: t("ai.fallbackEditReason"),
    editPayload: t("ai.fallbackEditPayload"),
  };
  const [threads, setThreads] = useState<CopilotThread[]>(() =>
    loadPersistedThreads(notePath, t("ai.threadLabel", { count: 1 })).threads,
  );
  const [activeThreadId, setActiveThreadId] = useState<string>(
    () => loadPersistedThreads(notePath, t("ai.threadLabel", { count: 1 })).activeThreadId,
  );
  const [prompt, setPrompt] = useState("");
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    const nextState = loadPersistedThreads(notePath, t("ai.threadLabel", { count: 1 }));
    setThreads(nextState.threads);
    setActiveThreadId(nextState.activeThreadId);
    setPrompt("");
  }, [notePath, t]);

  useEffect(() => {
    if (!activeThreadId && threads[0]) {
      setActiveThreadId(threads[0].id);
    }
  }, [activeThreadId, threads]);

  useEffect(() => {
    if (!threads.length) {
      return;
    }

    persistThreads(notePath, {
      activeThreadId: activeThreadId || threads[0].id,
      threads,
    });
  }, [activeThreadId, notePath, threads]);

  const activeThread = threads.find((thread) => thread.id === activeThreadId) ?? threads[0];
  const historyCount = threads.filter((thread) => thread.messages.length > 0).length;
  const hasConversation = Boolean(activeThread?.messages.length);
  const panelTitle = safeNoteTitle(noteTitle, notePath);

  const createThread = () => {
    const nextThread = buildThread(notePath, t("ai.threadLabel", { count: threads.length + 1 }));
    setThreads((current) => [nextThread, ...current]);
    setActiveThreadId(nextThread.id);
    setPrompt("");
  };

  const applySuggestion = (edit: SuggestedEdit) => {
    onApplySuggestion?.(edit);
    setThreads((current) =>
      current.map((thread) =>
        thread.id === activeThreadId
          ? {
              ...thread,
              messages: [...thread.messages, buildAssistantMessage(t("ai.suggestionRecorded", { label: edit.label }))],
            }
          : thread,
      ),
    );
  };

  const sendPrompt = async (preset?: string) => {
    const question = (preset ?? prompt).trim();
    if (!question || !activeThread || isSending) {
      return;
    }

    const threadId = activeThread.id;
    const targetNotePath = activeThread.notePath;
    const userMessage = buildUserMessage(question);
    setPrompt("");
    setIsSending(true);

    setThreads((current) =>
      current.map((thread) =>
        thread.id === threadId
          ? { ...thread, messages: [...thread.messages, userMessage] }
          : thread,
      ),
    );

    const response = await requestCopilotResponse(targetNotePath, question, retrieval, fallbackCopy, providerConfig);
    const assistantMessage = buildAssistantMessage(response.answer);

    setThreads((current) =>
      current.map((thread) =>
        thread.id === threadId
          ? {
              ...thread,
              messages: [...thread.messages, assistantMessage],
              citations: response.citations,
              suggestedEdits: response.suggestedEdits,
            }
          : thread,
      ),
    );

    setIsSending(false);
  };

  return (
    <aside className={`ai-panel ${className ?? ""}`}>
      <header className="ai-panel__header">
        <div className="ai-panel__title">
          <span>{t("ai.threads")}</span>
          <span>({historyCount})</span>
          <ChevronDown size={14} />
        </div>
        <button type="button" className="ai-panel__icon-button" onClick={createThread}>
          <Plus size={16} />
        </button>
      </header>

      {historyCount > 0 ? (
        <div className="ai-thread-pills">
          {threads
            .filter((thread) => thread.messages.length > 0)
            .map((thread) => (
              <button
                key={thread.id}
                type="button"
                className={`ai-thread-pill ${thread.id === activeThread?.id ? "is-active" : ""}`}
                onClick={() => setActiveThreadId(thread.id)}
              >
                <strong>{thread.title}</strong>
                <span>{threadPreview(thread.messages, t("ai.noMessagesYet"))}</span>
              </button>
            ))}
        </div>
      ) : null}

      <section className={`ai-stage note-grid-background ${hasConversation ? "" : "is-empty"}`}>
        {hasConversation ? (
          <>
            <div className="ai-message-stream" aria-live="polite">
              {activeThread?.messages.map((message) => (
                <MessageBubble key={message.id} message={message} />
              ))}
            </div>

            {(activeThread?.citations.length || activeThread?.suggestedEdits.length) ? (
              <div className="ai-results">
                {activeThread?.citations.map((citation, index) => (
                  <CitationCard key={`${citation.notePath}-${index}`} citation={citation} />
                ))}
                {activeThread?.suggestedEdits.map((edit) => (
                  <SuggestedEditCard key={edit.id} edit={edit} onApply={applySuggestion} />
                ))}
              </div>
            ) : null}
          </>
        ) : (
          <div className="ai-empty-state">
            <div className="ai-empty-state__icon">
              <Bot size={26} />
            </div>
            <div>
              <h2 className="ai-empty-state__title">{t("ai.startTitle")}</h2>
              <p className="ai-empty-state__subtitle">{t("ai.startSubtitle")}</p>
            </div>
            <div className="ai-quick-actions">
              <button type="button" className="ai-quick-button" onClick={() => void sendPrompt(t("ai.quickDraftPrompt"))}>
                {t("ai.quickDraft")}
              </button>
              <button type="button" className="ai-quick-button" onClick={() => void sendPrompt(t("ai.quickSummarizePrompt"))}>
                {t("ai.quickSummarize")}
              </button>
              <button type="button" className="ai-quick-button" onClick={() => void sendPrompt(t("ai.quickBrainstormPrompt"))}>
                {t("ai.quickBrainstorm")}
              </button>
            </div>
          </div>
        )}
      </section>

      <footer className="ai-composer">
        <div className="ai-composer__note">
          <Sparkles size={14} />
          <span>@ {panelTitle}</span>
        </div>
        <textarea
          value={prompt}
          placeholder={t("ai.composerPlaceholder")}
          onChange={(event) => setPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              void sendPrompt();
            }
          }}
        />
        <div className="ai-composer__toolbar">
          <div className="ai-composer__icons">
            <button type="button" className="ai-tool-button" aria-label={t("ai.newThread")} onClick={createThread}>
              <MessageSquarePlus size={15} />
            </button>
            <button type="button" className="ai-tool-button" aria-label={t("ai.contextSource")}>
              <Database size={15} />
            </button>
            <button type="button" className="ai-tool-button" aria-label={t("ai.referenceNote")}>
              <FileText size={15} />
            </button>
            <button type="button" className="ai-tool-button" aria-label={t("ai.attachImage")}>
              <ImagePlus size={15} />
            </button>
            <button type="button" className="ai-tool-button" aria-label={t("ai.attachFile")}>
              <Paperclip size={15} />
            </button>
          </div>
          <button type="button" className="ai-send-button" onClick={() => void sendPrompt()}>
            {isSending ? <Loader2 className="ai-spin" size={16} /> : <SendHorizontal size={16} />}
          </button>
        </div>
      </footer>
    </aside>
  );
}
