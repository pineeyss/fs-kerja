import { useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import { EmptyState } from "@/components/common/states";
import { api, getErrorMessage } from "@/services/api/client";

const raw = (import.meta.env.VITE_STREAMLIT_URL ?? "").trim();
const url =
  /^https:\/\//i.test(raw) ||
  /^http:\/\/localhost(:\d+)?(\/|$)/i.test(raw)
    ? raw
    : "";

export default function AnalysisTab() {
  const [ticket, setTicket] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!url) return;

    let cancelled = false;

    const requestTicket = async () => {
      setLoading(true);
      setError("");
      setTicket("");

      try {
        const response = await api.post("/auth/streamlit-ticket");
        const newTicket = response?.data?.data?.ticket;

        if (!newTicket) {
          throw new Error("Backend tidak memberikan tiket Streamlit.");
        }

        if (!cancelled) setTicket(newTicket);
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, "Gagal menghubungkan dashboard."));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    requestTicket();

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (!url) {
    return (
      <div className="rounded-card bg-surface shadow-card">
        <EmptyState
          title="Dashboard analisis belum terhubung"
          description="Isi VITE_STREAMLIT_URL di file .env setelah dashboard di-deploy, lalu jalankan ulang aplikasi."
          action={
            <BarChart3
              className="mx-auto size-6 text-ink-muted"
              aria-hidden="true"
            />
          }
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-[560px] items-center justify-center rounded-card bg-surface shadow-card">
        <p className="text-sm text-ink-muted">
          Menghubungkan dashboard analisis...
        </p>
      </div>
    );
  }

  if (error || !ticket) {
    return (
      <div className="flex min-h-[300px] flex-col items-center justify-center gap-3 rounded-card bg-surface p-6 text-center shadow-card">
        <BarChart3 className="size-8 text-ink-muted" aria-hidden="true" />
        <p className="text-sm text-ink">
          {error || "Tiket dashboard tidak tersedia."}
        </p>
        <button
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-white"
        >
          Coba hubungkan lagi
        </button>
      </div>
    );
  }

  const iframeUrl = new URL(url);
  iframeUrl.searchParams.set("ticket", ticket);

  return (
    <div className="overflow-hidden rounded-card bg-surface shadow-card">
      <iframe
        key={ticket}
        title="Dashboard analisis stok (Streamlit)"
        src={iframeUrl.toString()}
        sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        referrerPolicy="no-referrer"
        className="h-[80vh] min-h-[560px] w-full border-0"
      />
    </div>
  );
}
