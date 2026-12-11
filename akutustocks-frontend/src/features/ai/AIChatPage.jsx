
import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Send,
  Sparkles,
  UserRound,
  LoaderCircle,
  MessageCircle,
  RotateCcw,
  X,
  Minimize2,
} from "lucide-react";
import { askAI } from "@/services/api/ai.api";
import { getErrorMessage } from "@/services/api/client";

const SUGGESTIONS = [
  "Berapa stok Kopi Arabika di Gudang 1?",
  "Tampilkan selisih stok Kopi Arabika di Gudang 1.",
  "Tampilkan riwayat aktivitas Kopi Arabika di Gudang 1.",
  "Bagaimana prosedur melakukan stok opname di AkutuStocks?",
];

function getSourceLabel(source) {
  const labels = {
    database: "Data database",
    rag: "Panduan AkutuStocks",
    refusal: "Di luar konteks",
    fallback: "Jawaban alternatif",
  };

  return labels[source] || "Asisten AI";
}

export default function AIChatPage() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, loading, open]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  async function handleSend(value = question) {
    const text = value.trim();

    if (!text || loading) return;

    const userMessage = {
      id: Date.now(),
      role: "user",
      content: text,
    };

    setMessages((current) => [...current, userMessage]);
    setQuestion("");
    setError("");
    setLoading(true);

    try {
      const result = await askAI(text);

      setMessages((current) => [
        ...current,
        {
          id: Date.now() + 1,
          role: "assistant",
          content: result?.answer || "AI belum memberikan jawaban.",
          source: result?.source,
          intent: result?.intent,
        },
      ]);
    } catch (err) {
      setError(
        getErrorMessage(
          err,
          "Maaf, terjadi kesalahan saat menghubungi Asisten AI."
        )
      );
    } finally {
      setLoading(false);
      inputRef.current?.focus();
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    handleSend();
  }

  function handleReset() {
    if (loading) return;

    setMessages([]);
    setQuestion("");
    setError("");
    inputRef.current?.focus();
  }

  return (
    <>
      {/* Tombol mengambang Asisten AI */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Buka Asisten AI"
          className="fixed bottom-5 right-5 z-[60] grid size-14 place-items-center rounded-full bg-primary text-white shadow-xl transition hover:scale-105 hover:bg-primary/90"
        >
          <Bot className="size-7" />
        </button>
      )}

      {/* Jendela popup chatbot */}
      {open && (
        <section className="fixed bottom-5 right-5 z-[60] flex h-[min(650px,calc(100dvh-6rem))] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
          {/* Header */}
          <div className="flex shrink-0 items-center gap-3 bg-primary px-4 py-4 text-white">
            <div className="grid size-10 place-items-center rounded-xl bg-white/15">
              <Bot className="size-6" />
            </div>

            <div className="min-w-0 flex-1">
              <p className="font-semibold">AkutuStocks AI</p>
              <p className="text-xs text-white/80">
                Asisten informasi inventaris
              </p>
            </div>

            <button
              type="button"
              onClick={handleReset}
              disabled={loading || messages.length === 0}
              title="Percakapan baru"
              aria-label="Percakapan baru"
              className="grid size-9 place-items-center rounded-lg transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => setOpen(false)}
              title="Minimalkan chatbot"
              aria-label="Minimalkan chatbot"
              className="grid size-9 place-items-center rounded-lg transition hover:bg-white/15"
            >
              <Minimize2 className="size-4" />
            </button>

            <button
              type="button"
              onClick={() => setOpen(false)}
              title="Tutup chatbot"
              aria-label="Tutup chatbot"
              className="grid size-9 place-items-center rounded-lg transition hover:bg-white/15"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* Area percakapan */}
          <div className="flex-1 space-y-4 overflow-y-auto bg-canvas/50 p-4">
            {messages.length === 0 && (
              <div className="flex flex-col items-center py-5 text-center">
                <div className="mb-3 grid size-14 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <Sparkles className="size-7" />
                </div>

                <h2 className="font-semibold text-ink">
                  Halo! Ada yang bisa saya bantu?
                </h2>

                <p className="mt-2 text-xs leading-5 text-ink-muted">
                  Tanyakan informasi stok, selisih barang, riwayat aktivitas,
                  atau prosedur pengelolaan inventaris AkutuStocks.
                </p>
              </div>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex gap-2 ${
                  message.role === "user" ? "flex-row-reverse" : ""
                }`}
              >
                <div
                  className={`grid size-8 shrink-0 place-items-center rounded-lg ${
                    message.role === "user"
                      ? "bg-primary text-white"
                      : "bg-primary/10 text-primary"
                  }`}
                >
                  {message.role === "user" ? (
                    <UserRound className="size-4" />
                  ) : (
                    <Bot className="size-4" />
                  )}
                </div>

                <div
                  className={`max-w-[85%] min-w-0 ${
                    message.role === "user" ? "text-right" : ""
                  }`}
                >
                  <div
                    className={`inline-block whitespace-pre-wrap break-words rounded-2xl px-3 py-2.5 text-left text-sm leading-5 ${
                      message.role === "user"
                        ? "rounded-tr-sm bg-primary text-white"
                        : "rounded-tl-sm border border-line bg-surface text-ink"
                    }`}
                  >
                    {message.content}
                  </div>

                  {message.role === "assistant" && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-ink-muted">
                      {message.source && (
                        <span className="rounded-full bg-primary/10 px-2 py-1 text-primary">
                          {getSourceLabel(message.source)}
                        </span>
                      )}

                      {message.intent && (
                        <span>Intent: {message.intent}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2">
                <div className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Bot className="size-4" />
                </div>

                <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2.5 text-xs text-ink-muted">
                  <LoaderCircle className="size-4 animate-spin" />
                  AI sedang memproses...
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-danger/30 bg-danger/5 px-3 py-2.5 text-xs text-danger-ink">
                {error}
              </div>
            )}

            {/* Pertanyaan template */}
            {!loading && (
              <div className="space-y-2 pt-1">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                  <MessageCircle className="size-3.5" />
                  {messages.length === 0
                    ? "Contoh pertanyaan"
                    : "Pertanyaan lain yang bisa kamu coba"}
                </p>

                <div className="grid gap-2">
                  {SUGGESTIONS.map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => handleSend(item)}
                      className="rounded-xl border border-line bg-surface px-3 py-2 text-left text-xs leading-5 text-ink transition-colors hover:border-primary hover:bg-primary/5"
                    >
                      {item}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Kolom input */}
          <form
            onSubmit={handleSubmit}
            className="shrink-0 border-t border-line bg-surface p-3"
          >
            <div className="flex items-end gap-2 rounded-xl border border-line bg-canvas p-1.5 focus-within:border-primary">
              <textarea
                ref={inputRef}
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="Tulis pertanyaan..."
                rows={1}
                disabled={loading}
                className="max-h-24 min-h-9 flex-1 resize-y bg-transparent px-2.5 py-2 text-sm text-ink outline-none placeholder:text-ink-muted disabled:opacity-50"
              />

              <button
                type="submit"
                disabled={!question.trim() || loading}
                aria-label="Kirim pertanyaan"
                className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="size-4" />
              </button>
            </div>

            <p className="mt-2 text-center text-[10px] text-ink-muted">
              Enter untuk mengirim · Shift + Enter untuk baris baru
            </p>
          </form>
        </section>
      )}
    </>
  );
}
