import { LogOut, MessageSquare, Pencil, Plus, Trash2, User as UserIcon, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../../lib/http";
import { isImeComposing } from "../../lib/ime";
import type { Conversation, User } from "../../types";

interface SidebarProps {
  user: User;
  conversations: Conversation[];
  activeId: number | null;
  busyId?: number | null;
  loading: boolean;
  open: boolean;
  onClose: () => void;
  onNew: () => void;
  onRename: (id: number, title: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onLogout: () => void;
}

export default function Sidebar({
  user,
  conversations,
  activeId,
  busyId = null,
  loading,
  open,
  onClose,
  onNew,
  onRename,
  onDelete,
  onLogout,
}: SidebarProps) {
  const [renameTarget, setRenameTarget] = useState<Conversation | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  function openRename(conversation: Conversation) {
    setRenameTarget(conversation);
    setRenameValue(conversation.title);
    setRenameError(null);
  }

  async function submitRename() {
    if (!renameTarget) return;
    const title = renameValue.trim();
    if (!title) {
      setRenameError("标题不能为空");
      return;
    }
    if (title.length > 100) {
      setRenameError("标题不能超过 100 个字符");
      return;
    }
    setRenaming(true);
    setRenameError(null);
    try {
      await onRename(renameTarget.id, title);
      setRenameTarget(null);
    } catch (err) {
      setRenameError(err instanceof ApiError ? err.message : "重命名失败，请稍后重试");
    } finally {
      setRenaming(false);
    }
  }

  function openDelete(conversation: Conversation) {
    setDeleteTarget(conversation);
    setDeleteError(null);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete(deleteTarget.id);
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : "删除失败，请稍后重试");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={onClose} aria-hidden="true" />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] shrink-0 flex-col border-r border-gray-200 bg-[#f9fafb] transition-transform md:static md:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-4 py-4">
          <span className="text-lg font-semibold text-brand">DeepChat</span>
          <button
            type="button"
            aria-label="关闭侧边栏"
            onClick={onClose}
            className="rounded-md p-1 text-gray-500 hover:bg-gray-200 md:hidden"
          >
            <X size={18} />
          </button>
        </div>

        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={onNew}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-medium text-gray-700 shadow-sm transition hover:border-brand/40 hover:text-brand"
          >
            <Plus size={16} />
            新建对话
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {loading ? (
            <p className="px-2 py-4 text-center text-xs text-gray-400">加载中…</p>
          ) : conversations.length === 0 ? (
            <p className="px-2 py-4 text-center text-xs text-gray-400">还没有会话，开始第一次对话吧</p>
          ) : (
            <ul className="space-y-1">
              {conversations.map((conversation) => {
                const active = conversation.id === activeId;
                return (
                  <li key={conversation.id} className="group relative">
                    <Link
                      to={`/chat/${conversation.id}`}
                      aria-current={active ? "page" : undefined}
                      onClick={onClose}
                      className={`flex items-center gap-2 rounded-lg py-2 pl-2 pr-16 text-sm transition ${
                        active ? "bg-[#e8edff] font-medium text-brand" : "text-gray-700 hover:bg-gray-200/70"
                      }`}
                    >
                      <MessageSquare size={15} className="shrink-0" aria-hidden="true" />
                      <span className="truncate">{conversation.title}</span>
                    </Link>
                    <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                      <button
                        type="button"
                        aria-label="重命名会话"
                        onClick={() => openRename(conversation)}
                        className="rounded p-1 text-gray-400 hover:bg-white hover:text-gray-700"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label="删除会话"
                        disabled={busyId === conversation.id}
                        title={busyId === conversation.id ? "生成中，暂不能删除" : "删除会话"}
                        onClick={() => openDelete(conversation)}
                        className="rounded p-1 text-gray-400 hover:bg-white hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center gap-2 border-t border-gray-200 px-3 py-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#e8edff] text-brand">
              <UserIcon size={14} />
            </span>
            <span className="truncate text-sm text-gray-700">{user.username}</span>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-gray-500 hover:bg-gray-200 hover:text-gray-800"
          >
            <LogOut size={14} />
            退出登录
          </button>
        </div>
      </aside>

      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4">
          <div role="dialog" aria-modal="true" aria-labelledby="rename-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h3 id="rename-title" className="text-base font-semibold text-gray-900">
              重命名会话
            </h3>
            <label htmlFor="rename-title-input" className="mt-4 mb-1 block text-sm text-gray-600">
              会话标题
            </label>
            <input
              id="rename-title-input"
              value={renameValue}
              maxLength={120}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !isImeComposing(e)) void submitRename();
              }}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
              autoFocus
            />
            {renameError && (
              <p role="alert" className="mt-2 text-sm text-red-600">
                {renameError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="rounded-lg px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void submitRename()}
                disabled={renaming}
                className="rounded-lg bg-brand px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-60"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4">
          <div role="dialog" aria-modal="true" aria-labelledby="delete-title" className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <h3 id="delete-title" className="text-base font-semibold text-gray-900">
              删除会话
            </h3>
            <p className="mt-3 text-sm text-gray-600">
              确定删除“{deleteTarget.title}”吗？删除后会话和消息将无法恢复。
            </p>
            {deleteError && (
              <p role="alert" className="mt-2 text-sm text-red-600">
                {deleteError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-100"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                disabled={deleting}
                className="rounded-lg bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                删除
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
