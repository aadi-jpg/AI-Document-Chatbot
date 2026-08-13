import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { ChevronLeft, ChevronRight, FolderUp } from "lucide-react";
import {
  listChats,
  createChat,
  deleteChat,
  updateChatTitle,
  getHistory,
  uploadDocument,
  filterFilenames,
  ask,
  errorMessage,
  logout,
} from "../api/client";

const ALLOWED_EXTENSIONS = ["pdf", "docx", "pptx"];
const FOLDER_UPLOAD_SIZE_CAP_BYTES = 100 * 1024 * 1024;
const UPLOAD_CONCURRENCY = 3;

function fileExtension(filename) {
  const idx = filename.lastIndexOf(".");
  return idx === -1 ? "" : filename.slice(idx + 1).toLowerCase();
}

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ChatPage() {
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState(null); // {type: 'ok'|'error', text}
  const [renamingChatId, setRenamingChatId] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("sidebarCollapsed") === "true";
    } catch {
      return false;
    }
  });
  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const scrollRef = useRef(null);
  const renameInputRef = useRef(null);
  const skipRenameSaveRef = useRef(false);
  const navigate = useNavigate();

  // Folder upload flow: 'purpose' -> 'matching' -> 'uploading' -> 'summary'
  const [folderStage, setFolderStage] = useState(null);
  const [folderCandidates, setFolderCandidates] = useState([]); // File[]
  const [purposeText, setPurposeText] = useState("");
  const [folderPlan, setFolderPlan] = useState(null); // { toUpload, excludedByPurpose, excludedBySize }
  const [folderProgress, setFolderProgress] = useState({ current: 0, total: 0 });
  const [folderSummary, setFolderSummary] = useState(null);

  useEffect(() => {
    if (renamingChatId && renameInputRef.current) {
      renameInputRef.current.focus();
      renameInputRef.current.select();
    }
  }, [renamingChatId]);

  useEffect(() => {
    try {
      localStorage.setItem("sidebarCollapsed", String(sidebarCollapsed));
    } catch {
      /* ignore storage failures (e.g. private browsing) */
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    refreshChats();
  }, []);

  useEffect(() => {
    if (activeChatId) loadHistory(activeChatId);
  }, [activeChatId]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  async function refreshChats() {
    try {
      const data = await listChats();
      setChats(data);
      if (!activeChatId && data.length) setActiveChatId(data[0].chat_id);
    } catch {
      /* handled by axios interceptor for 401 */
    }
  }

  async function loadHistory(chatId) {
    try {
      const data = await getHistory(chatId);
      setMessages(data);
    } catch {
      setMessages([]);
    }
  }

  async function handleNewChat() {
    const chat = await createChat("New chat");
    setChats((prev) => [chat, ...prev]);
    setActiveChatId(chat.chat_id);
    setMessages([]);
  }

  async function handleDeleteChat(chatId, e) {
    e.stopPropagation();
    await deleteChat(chatId);
    const remaining = chats.filter((c) => c.chat_id !== chatId);
    setChats(remaining);
    if (activeChatId === chatId) {
      setActiveChatId(remaining[0]?.chat_id ?? null);
      setMessages([]);
    }
    if (renamingChatId === chatId) setRenamingChatId(null);
  }

  function startRename(chat, e) {
    e.stopPropagation();
    setRenamingChatId(chat.chat_id);
    setRenameValue(chat.title || "");
  }

  function cancelRename(e) {
    skipRenameSaveRef.current = true;
    setRenamingChatId(null);
    e?.currentTarget?.blur();
  }

  async function commitRename(chat) {
    if (skipRenameSaveRef.current) {
      skipRenameSaveRef.current = false;
      setRenamingChatId(null);
      return;
    }
    const newTitle = renameValue.trim();
    setRenamingChatId(null);
    if (!newTitle || newTitle === chat.title) return;

    const previousTitle = chat.title;
    setChats((prev) =>
      prev.map((c) => (c.chat_id === chat.chat_id ? { ...c, title: newTitle } : c)),
    );
    try {
      await updateChatTitle(chat.chat_id, newTitle);
    } catch {
      setChats((prev) =>
        prev.map((c) => (c.chat_id === chat.chat_id ? { ...c, title: previousTitle } : c)),
      );
    }
  }

  async function handleUpload(e) {
    const file = e.target.files?.[0];
    if (!file || !activeChatId) return;
    setUploading(true);
    setUploadNote(null);
    try {
      const res = await uploadDocument(activeChatId, file);
      setUploadNote({ type: "ok", text: `${file.name} indexed · ${res.chunks_stored ?? "?"} passages` });
    } catch (err) {
      setUploadNote({ type: "error", text: errorMessage ? errorMessage(err) : "Upload failed." });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  function handleFolderSelect(e) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length || !activeChatId) return;
    const candidates = files.filter((f) => ALLOWED_EXTENSIONS.includes(fileExtension(f.name)));
    if (!candidates.length) {
      setUploadNote({ type: "error", text: "No PDF, DOCX, or PPTX files found in that folder." });
      return;
    }
    setFolderCandidates(candidates);
    setPurposeText("");
    setFolderPlan(null);
    setFolderSummary(null);
    setFolderStage("purpose");
  }

  function closeFolderModal() {
    setFolderStage(null);
    setFolderCandidates([]);
    setPurposeText("");
    setFolderPlan(null);
    setFolderProgress({ current: 0, total: 0 });
    setFolderSummary(null);
  }

  async function handleFolderPurposeSubmit(e) {
    e.preventDefault();
    setFolderStage("matching");
    try {
      const filenames = folderCandidates.map((f) => f.name);
      console.log("[folder-upload] filter-filenames request", { filenames, purpose: purposeText.trim() });
      const results = await filterFilenames(filenames, purposeText.trim());
      console.log("[folder-upload] filter-filenames results", results);
      const byName = new Map(folderCandidates.map((f) => [f.name, f]));

      const matched = results.filter((r) => r.matched);
      const excludedByPurpose = results.filter((r) => !r.matched);

      let runningSize = 0;
      const toUpload = [];
      const excludedBySize = [];
      for (const r of matched) {
        const file = byName.get(r.filename);
        if (!file) {
          console.warn(
            `[folder-upload] filter-filenames returned "${r.filename}" but it doesn't match any selected file name`,
            { candidateNames: folderCandidates.map((f) => f.name) },
          );
          continue;
        }
        if (runningSize + file.size <= FOLDER_UPLOAD_SIZE_CAP_BYTES) {
          runningSize += file.size;
          toUpload.push({ file, score: r.score });
        } else {
          excludedBySize.push({ filename: r.filename, size: file.size });
        }
      }

      console.log("[folder-upload] plan", {
        toUpload: toUpload.map((t) => t.file.name),
        excludedByPurpose: excludedByPurpose.map((r) => r.filename),
        excludedBySize: excludedBySize.map((f) => f.filename),
      });

      setFolderPlan({ toUpload, excludedByPurpose, excludedBySize });
      setFolderProgress({ current: 0, total: toUpload.length });
      setFolderStage("uploading");
    } catch (err) {
      console.error("[folder-upload] filter-filenames failed", err);
      setUploadNote({ type: "error", text: errorMessage ? errorMessage(err) : "Could not match filenames." });
      closeFolderModal();
    }
  }

  useEffect(() => {
    if (folderStage !== "uploading" || !folderPlan) return;
    let cancelled = false;

    async function run() {
      const queue = [...folderPlan.toUpload];
      const uploaded = [];
      const failed = [];
      let completed = 0;

      console.log("[folder-upload] starting uploads", {
        chatId: activeChatId,
        files: queue.map((item) => item.file.name),
        concurrency: UPLOAD_CONCURRENCY,
      });

      async function worker() {
        while (queue.length) {
          const item = queue.shift();
          if (!item) return;
          console.log(`[folder-upload] uploading "${item.file.name}" to chat ${activeChatId}`);
          try {
            const res = await uploadDocument(activeChatId, item.file);
            console.log(`[folder-upload] uploaded "${item.file.name}"`, res);
            uploaded.push(item.file.name);
          } catch (err) {
            console.error(`[folder-upload] FAILED "${item.file.name}"`, err, errorMessage ? errorMessage(err) : err);
            failed.push(item.file.name);
          }
          completed += 1;
          if (!cancelled) setFolderProgress({ current: completed, total: folderPlan.toUpload.length });
        }
      }

      await Promise.all(Array.from({ length: UPLOAD_CONCURRENCY }, worker));
      if (cancelled) return;

      console.log("[folder-upload] done", { uploaded, failed });

      setFolderSummary({
        uploaded,
        failed,
        excludedByPurpose: folderPlan.excludedByPurpose,
        excludedBySize: folderPlan.excludedBySize,
      });
      setFolderStage("summary");
      refreshChats();
    }

    run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folderStage]);

  async function handleAsk(e) {
    e.preventDefault();
    if (!question.trim() || !activeChatId || asking) return;
    const q = question.trim();
    setQuestion("");
    setMessages((prev) => [...prev, { role: "user", content: q, timestamp: Date.now() }]);
    setAsking(true);
    try {
      const res = await ask(activeChatId, q);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.answer, sources: res.sources, timestamp: Date.now() },
      ]);
      refreshChats(); // picks up auto-generated title after first message
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: errorMessage ? errorMessage(err) : "Something went wrong answering that.", error: true },
      ]);
    } finally {
      setAsking(false);
    }
  }

  function handleLogout() {
    logout?.();
    navigate("/login");
  }

  const activeChat = chats.find((c) => c.chat_id === activeChatId);

  return (
    <div className="h-screen w-full flex relative" style={{ background: "var(--paper)" }}>
      {/* Sidebar */}
      <aside
        className={`flex-shrink-0 overflow-hidden transition-all duration-300 ease-in-out ${
          sidebarCollapsed ? "w-0" : "w-72"
        }`}
        style={{ background: "var(--ink)", color: "var(--paper)" }}
      >
        <div className="w-72 h-full flex flex-col">
          <div className="p-4 flex items-center gap-2">
            <span
              className="text-lg"
              style={{ fontFamily: "var(--font-display)", fontWeight: 600, color: "var(--paper)" }}
            >
              AI-Chatbot
            </span>
          </div>

          <div className="px-4 pb-3">
            <button
              onClick={handleNewChat}
              className="w-full rounded-md py-2 text-sm font-medium flex items-center justify-center gap-1.5"
              style={{ background: "var(--teal)", color: "var(--paper)" }}
            >
              <span className="text-base leading-none">+</span> New chat
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto thin-scroll px-2 space-y-0.5">
            {chats.map((chat) => {
              const active = chat.chat_id === activeChatId;
              const isRenaming = renamingChatId === chat.chat_id;
              return (
                <div
                  key={chat.chat_id}
                  role="button"
                  tabIndex={0}
                  onClick={() => !isRenaming && setActiveChatId(chat.chat_id)}
                  onKeyDown={(e) => {
                    if (!isRenaming && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      setActiveChatId(chat.chat_id);
                    }
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-md flex items-center justify-between group text-sm transition-colors cursor-pointer"
                  style={{
                    background: active ? "var(--ink-soft)" : "transparent",
                    color: active ? "var(--paper)" : "#a9aec4",
                  }}
                >
                  {isRenaming ? (
                    <input
                      ref={renameInputRef}
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === "Enter") {
                          e.currentTarget.blur();
                        } else if (e.key === "Escape") {
                          cancelRename(e);
                        }
                      }}
                      onBlur={() => commitRename(chat)}
                      className="flex-1 min-w-0 bg-transparent outline-none border-b text-sm"
                      style={{ color: "var(--paper)", borderColor: "var(--teal)" }}
                    />
                  ) : (
                    <span
                      className="truncate"
                      onDoubleClick={(e) => startRename(chat, e)}
                    >
                      {chat.title || "New chat"}
                    </span>
                  )}
                  <span
                    onClick={(e) => handleDeleteChat(chat.chat_id, e)}
                    className="opacity-0 group-hover:opacity-100 text-xs px-1.5"
                    style={{ color: "var(--rust)" }}
                    aria-label="Delete chat"
                  >
                    ×
                  </span>
                </div>
              );
            })}
            {chats.length === 0 && (
              <p className="text-xs px-3 py-4" style={{ color: "#6c7290" }}>
                No chats yet. Start one above.
              </p>
            )}
          </nav>

          <div className="p-3 border-t" style={{ borderColor: "var(--ink-soft)" }}>
            <button
              onClick={handleLogout}
              className="text-xs w-full text-left px-2 py-2"
              style={{ color: "#8489a3" }}
            >
              Log out
            </button>
          </div>
        </div>
      </aside>

      {/* Sidebar toggle — slides in sync with the sidebar's width transition */}
      <button
        onClick={() => setSidebarCollapsed((v) => !v)}
        aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="absolute top-1/2 z-20 flex items-center justify-center w-7 h-7 rounded-full transition-all duration-300 ease-in-out"
        style={{
          left: sidebarCollapsed ? "0px" : "18rem",
          transform: "translate(-50%, -50%)",
          background: sidebarCollapsed ? "var(--paper)" : "var(--ink)",
          color: sidebarCollapsed ? "var(--ink)" : "var(--paper)",
          border: "1px solid var(--line)",
        }}
      >
        {sidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
      </button>

      {/* Main */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* header */}
        <div
          className="h-14 flex items-center justify-between px-6 flex-shrink-0"
          style={{ borderBottom: "1px solid var(--line)" }}
        >
          <span className="text-sm font-medium truncate">{activeChat?.title || "New chat"}</span>
          <div className="flex items-center gap-2">
            <label
              className="text-sm px-3 py-1.5 rounded-md cursor-pointer flex items-center gap-2"
              style={{ border: "1px solid var(--line)", color: "var(--teal-dark)" }}
            >
              {uploading ? "Indexing…" : "Upload document"}
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.pptx"
                onChange={handleUpload}
                disabled={uploading || !activeChatId}
                className="hidden"
              />
            </label>
            <label
              className="p-1.5 rounded-md cursor-pointer flex items-center"
              title="Upload folder"
              style={{ border: "1px solid var(--line)", color: "var(--teal-dark)" }}
            >
              <FolderUp size={16} />
              <input
                ref={folderInputRef}
                type="file"
                webkitdirectory="true"
                directory="true"
                multiple
                onChange={handleFolderSelect}
                disabled={!activeChatId}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {folderStage && (
          <FolderUploadModal
            stage={folderStage}
            candidates={folderCandidates}
            purposeText={purposeText}
            setPurposeText={setPurposeText}
            onSubmitPurpose={handleFolderPurposeSubmit}
            onCancel={closeFolderModal}
            plan={folderPlan}
            progress={folderProgress}
            summary={folderSummary}
          />
        )}

        {uploadNote && (
          <div
            className="px-6 py-2 text-xs"
            style={{
              background: uploadNote.type === "ok" ? "#e7f2ee" : "var(--rust-soft)",
              color: uploadNote.type === "ok" ? "var(--teal-dark)" : "var(--rust)",
            }}
          >
            {uploadNote.text}
          </div>
        )}

        {/* messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto thin-scroll px-6 py-6 space-y-5">
          {messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center px-8">
              <p className="text-2xl mb-2" style={{ fontFamily: "var(--font-display)", fontWeight: 500, color: "var(--ink)" }}>
                Ask something about your documents
              </p>
              <p className="text-sm max-w-sm" style={{ color: "var(--muted)" }}>
                Upload a PDF, Word file, or slide deck above, then ask a question —
                answers are grounded in what you uploaded, with sources shown.
              </p>
            </div>
          )}

          {messages.map((m, i) => (
            <MessageBubble key={i} message={m} />
          ))}

          {asking && (
            <div className="msg-in flex items-center gap-2 text-sm" style={{ color: "var(--muted)" }}>
              <Dot /> <Dot delay="0.15s" /> <Dot delay="0.3s" />
            </div>
          )}
        </div>

        {/* input */}
        <form onSubmit={handleAsk} className="p-4 flex-shrink-0" style={{ borderTop: "1px solid var(--line)" }}>
          <div
            className="flex items-center gap-2 rounded-lg px-3 py-2"
            style={{ border: "1px solid var(--line)", background: "#fff" }}
          >
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={activeChatId ? "Ask a question about this document…" : "Start a chat first"}
              disabled={!activeChatId}
              className="flex-1 text-sm outline-none bg-transparent"
            />
            <button
              type="submit"
              disabled={!question.trim() || asking || !activeChatId}
              className="text-sm px-4 py-1.5 rounded-md font-medium disabled:opacity-40"
              style={{ background: "var(--teal)", color: "var(--paper)" }}
            >
              Send
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}

function MessageBubble({ message }) {
  const isUser = message.role === "user";
  return (
    <div className={`msg-in flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[75%] ${isUser ? "items-end" : "items-start"} flex flex-col gap-1.5`}>
        <div
          className="px-4 py-2.5 rounded-2xl text-sm leading-relaxed"
          style={
            isUser
              ? { background: "var(--ink)", color: "var(--paper)", borderBottomRightRadius: "4px" }
              : message.error
              ? { background: "var(--rust-soft)", color: "var(--rust)", borderBottomLeftRadius: "4px" }
              : { background: "var(--paper-dim)", color: "var(--text)", borderBottomLeftRadius: "4px" }
          }
        >
          {isUser ? (
            message.content
          ) : (
            <div className="prose prose-sm max-w-none prose-p:my-2 prose-headings:mt-3 prose-headings:mb-1.5 prose-ul:my-1.5 prose-ol:my-1.5 prose-strong:text-inherit prose-headings:text-inherit prose-p:text-inherit prose-li:text-inherit">
              <ReactMarkdown>{message.content}</ReactMarkdown>
            </div>
          )}
        </div>
        {!isUser && message.sources && message.sources.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-1">
            {message.sources.map((s, i) => (
              <span
                key={i}
                className="text-xs px-2 py-0.5 rounded"
                style={{
                  fontFamily: "var(--font-mono)",
                  background: "var(--rust-soft)",
                  color: "var(--rust)",
                  border: "1px solid #e8c9b3",
                }}
              >
                {s.filename}
                {s.chunk_index !== undefined ? ` · chunk ${s.chunk_index}` : ""}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FolderUploadModal({
  stage,
  candidates,
  purposeText,
  setPurposeText,
  onSubmitPurpose,
  onCancel,
  plan,
  progress,
  summary,
}) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center"
      style={{ background: "rgba(20, 20, 30, 0.4)" }}
    >
      <div
        className="w-full max-w-md rounded-lg p-5 flex flex-col gap-4"
        style={{ background: "#fff", border: "1px solid var(--line)" }}
      >
        {stage === "purpose" && (
          <form onSubmit={onSubmitPurpose} className="flex flex-col gap-4">
            <div>
              <p className="text-sm font-medium" style={{ color: "var(--ink)" }}>
                Upload folder
              </p>
              <p className="text-xs mt-1" style={{ color: "var(--muted)" }}>
                {candidates.length} file{candidates.length === 1 ? "" : "s"} found (PDF/DOCX/PPTX)
              </p>
            </div>
            <input
              autoFocus
              value={purposeText}
              onChange={(e) => setPurposeText(e.target.value)}
              placeholder="What are you looking for? Leave blank to upload everything."
              className="text-sm px-3 py-2 rounded-md outline-none"
              style={{ border: "1px solid var(--line)" }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="text-sm px-3 py-1.5 rounded-md"
                style={{ border: "1px solid var(--line)", color: "var(--muted)" }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="text-sm px-3 py-1.5 rounded-md font-medium"
                style={{ background: "var(--teal)", color: "var(--paper)" }}
              >
                Upload
              </button>
            </div>
          </form>
        )}

        {stage === "matching" && (
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Matching files against your purpose…
          </p>
        )}

        {stage === "uploading" && plan && (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium" style={{ color: "var(--ink)" }}>
              Uploading {progress.current} of {progress.total}…
            </p>
            <ul className="text-xs max-h-48 overflow-y-auto thin-scroll space-y-1">
              {plan.toUpload.map(({ file, score }, i) => (
                <li key={i} className="flex justify-between gap-2" style={{ color: "var(--text)" }}>
                  <span className="truncate">{file.name}</span>
                  {score != null && (
                    <span style={{ color: "var(--muted)" }}>{score.toFixed(2)}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {stage === "summary" && summary && (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium" style={{ color: "var(--ink)" }}>
              Folder upload complete
            </p>
            <div className="text-xs space-y-3 max-h-72 overflow-y-auto thin-scroll">
              <div>
                <p className="font-medium mb-1" style={{ color: "var(--teal-dark)" }}>
                  Uploaded ({summary.uploaded.length})
                </p>
                {summary.uploaded.map((name, i) => (
                  <p key={i} style={{ color: "var(--text)" }}>{name}</p>
                ))}
              </div>
              {summary.failed.length > 0 && (
                <div>
                  <p className="font-medium mb-1" style={{ color: "var(--rust)" }}>
                    Failed ({summary.failed.length})
                  </p>
                  {summary.failed.map((name, i) => (
                    <p key={i} style={{ color: "var(--text)" }}>{name}</p>
                  ))}
                </div>
              )}
              {summary.excludedByPurpose.length > 0 && (
                <div>
                  <p className="font-medium mb-1" style={{ color: "var(--muted)" }}>
                    Excluded by purpose filter ({summary.excludedByPurpose.length})
                  </p>
                  {summary.excludedByPurpose.map((r, i) => (
                    <p key={i} className="flex justify-between gap-2" style={{ color: "var(--muted)" }}>
                      <span className="truncate">{r.filename}</span>
                      <span>{r.score != null ? r.score.toFixed(2) : "—"}</span>
                    </p>
                  ))}
                </div>
              )}
              {summary.excludedBySize.length > 0 && (
                <div>
                  <p className="font-medium mb-1" style={{ color: "var(--rust)" }}>
                    Excluded — over 100MB combined size cap ({summary.excludedBySize.length})
                  </p>
                  {summary.excludedBySize.map((f, i) => (
                    <p key={i} className="flex justify-between gap-2" style={{ color: "var(--muted)" }}>
                      <span className="truncate">{f.filename}</span>
                      <span>{formatBytes(f.size)}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
            <div className="flex justify-end">
              <button
                onClick={onCancel}
                className="text-sm px-3 py-1.5 rounded-md font-medium"
                style={{ background: "var(--teal)", color: "var(--paper)" }}
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Dot({ delay = "0s" }) {
  return (
    <span
      className="inline-block w-1.5 h-1.5 rounded-full"
      style={{
        background: "var(--muted)",
        animation: "fadeUp 0.9s ease-in-out infinite alternate",
        animationDelay: delay,
      }}
    />
  );
}
