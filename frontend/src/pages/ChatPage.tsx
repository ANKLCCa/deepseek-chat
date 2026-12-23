import { Menu } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  createConversation,
  deleteConversation,
  listConversations,
  renameConversation,
} from "../api/conversations";
import { fetchPublicConfig } from "../api/meta";
import Composer from "../components/chat/Composer";
import MessageList from "../components/chat/MessageList";
import Sidebar from "../components/layout/Sidebar";
import { useAuth } from "../context/AuthContext";
import { useChat } from "../hooks/useChat";
import { ApiError } from "../lib/http";
import type { Conversation, ModelKey, ModelOption, PublicConfig } from "../types";

const DEFAULT_MODELS: ModelOption[] = [
  { key: "flash", name: "deepseek-v4.1-flash" },
  { key: "pro", name: "deepseek-v-Pro" },
];

export default function ChatPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { conversationId } = useParams();
  const activeId = conversationId && /^\d+$/.test(conversationId) ? Number(conversationId) : null;

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [model, setModel] = useState<ModelKey>(() =>
    localStorage.getItem("deepseek_model") === "pro" ? "pro" : "flash",
  );
  const [thinking, setThinking] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [draftAttempt, setDraftAttempt] = useState(0);
  const draftPromiseRef = useRef<Promise<Conversation> | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchPublicConfig(), listConversations()])
      .then(([cfg, convs]) => {
        if (cancelled) return;
        setConfig(cfg);
        setConversations(convs);
      })
      .catch((err) => {
        if (cancelled) return;
        setPageError(err instanceof ApiError ? err.message : "加载数据失败，请稍后重试");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (activeId !== null) return;
    let active = true;
    if (!draftPromiseRef.current) {
      draftPromiseRef.current = createConversation();
    }
    const promise = draftPromiseRef.current;
    promise
      .then((conv) => {
        if (!active) return;
        setPageError(null);
        setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
        navigate(`/chat/${conv.id}`, { replace: true });
      })
      .catch((err) => {
        if (!active) return;
        setPageError(err instanceof ApiError ? err.message : "创建会话失败，请稍后重试");
      })
      .finally(() => {
        if (draftPromiseRef.current === promise) draftPromiseRef.current = null;
      });
    return () => {
      active = false;
    };
  }, [activeId, navigate, draftAttempt]);

  useEffect(() => {
    setPageError(null);
  }, [activeId]);

  const { messages, isStreaming, loadingHistory, historyReady, chatError, sendMessage, stop } = useChat({
    conversationId: activeId,
    onCreateConversation: createConversation,
    onConversationCreated: (conv) => {
      setConversations((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
      navigate(`/chat/${conv.id}`, { replace: true });
    },
    onTitleUpdated: (id, title) => {
      setConversations((prev) => {
        const target = prev.find((c) => c.id === id);
        if (!target) return prev;
        return [{ ...target, title }, ...prev.filter((c) => c.id !== id)];
      });
    },
    onTurnFinished: () => {
      void listConversations()
        .then(setConversations)
        .catch(() => {});
    },
    onEnsureError: setPageError,
  });

  if (!user) return null;

  const models = config?.models?.length ? config.models : DEFAULT_MODELS;
  const activeTitle = conversations.find((c) => c.id === activeId)?.title ?? "新对话";
  const visibleError = pageError ?? chatError;
  const ready = activeId !== null;
  const showMessages = messages.length > 0 || loadingHistory;

  function handleModelChange(next: ModelKey) {
    setModel(next);
    localStorage.setItem("deepseek_model", next);
  }

  async function handleRename(id: number, title: string) {
    setPageError(null);
    const updated = await renameConversation(id, title);
    setConversations((prev) => [updated, ...prev.filter((c) => c.id !== id)]);
  }

  async function handleDelete(id: number) {
    setPageError(null);
    await deleteConversation(id);
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) navigate("/chat");
  }

  function handleNew() {
    setMobileOpen(false);
    if (activeId !== null && messages.length === 0 && !isStreaming && activeTitle === "新对话") {
      return;
    }
    navigate("/chat");
  }

  function handleLogout() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex h-screen overflow-hidden bg-white">
      <Sidebar
        user={user}
        conversations={conversations}
        activeId={activeId}
        busyId={isStreaming ? activeId : null}
        loading={loading}
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        onNew={handleNew}
        onRename={handleRename}
        onDelete={handleDelete}
        onLogout={handleLogout}
      />

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-gray-100 px-4">
          <button
            type="button"
            aria-label="打开侧边栏"
            onClick={() => setMobileOpen(true)}
            className="rounded-md p-1.5 text-gray-600 hover:bg-gray-100 md:hidden"
          >
            <Menu size={20} />
          </button>
          <h1 className="truncate text-base font-medium text-gray-900">{activeTitle}</h1>
        </header>

        {visibleError && (
          <div role="alert" className="mx-4 mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
            {visibleError}
          </div>
        )}

        {!ready ? (
          <section className="flex flex-1 flex-col items-center justify-center gap-3 px-4 text-center text-sm text-gray-500">
            {pageError ? (
              <>
                <p>新建对话失败，请重试。</p>
                <button
                  type="button"
                  onClick={() => {
                    setPageError(null);
                    setDraftAttempt((value) => value + 1);
                  }}
                  className="rounded-lg bg-brand px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-dark"
                >
                  重试
                </button>
              </>
            ) : (
              <p>正在新建对话…</p>
            )}
          </section>
        ) : showMessages ? (
          <MessageList
            messages={messages}
            isStreaming={isStreaming}
            loading={loadingHistory}
            models={models}
          />
        ) : (
          <section className="flex flex-1 flex-col items-center justify-center px-4 text-center">
            <h2 className="text-2xl font-semibold text-gray-900">今天想聊点什么？</h2>
            <p className="mt-2 text-sm text-gray-500">与 DeepChat 开始一段新的对话。</p>
            <p className="mt-3 text-xs text-gray-400">
              可用模型：{models.map((item) => item.name).join(" · ")}
            </p>
          </section>
        )}

        {ready && (
          <div className="shrink-0 bg-white pt-2">
            <Composer
              key={activeId}
              isStreaming={isStreaming}
              disabled={!historyReady || loadingHistory}
              model={model}
              models={models}
              thinking={thinking}
              webSearch={webSearch}
              onModelChange={handleModelChange}
              onThinkingChange={setThinking}
              onWebSearchChange={setWebSearch}
              onSend={(text) => void sendMessage(text, { model, thinking, webSearch })}
              onStop={stop}
            />
          </div>
        )}
      </main>
    </div>
  );
}
