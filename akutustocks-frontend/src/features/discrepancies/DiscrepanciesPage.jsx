import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  keepPreviousData,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileWarning,
  Hourglass,
  Info,
  Package,
  Search,
} from "lucide-react";

import PageHeader from "@/components/common/PageHeader";
import StatCard from "@/components/common/StatCard";
import StatusBadge from "@/components/common/StatusBadge";
import DataTable from "@/components/common/DataTable";
import Pagination from "@/components/common/Pagination";
import { ErrorState, LoadingState } from "@/components/common/states";
import Button from "@/components/ui/Button";
import Drawer from "@/components/ui/Drawer";
import Modal from "@/components/ui/Modal";
import Select from "@/components/ui/Select";

import { useAuth } from "@/features/auth/AuthContext";
import { fmtDateTime } from "@/features/history/historyUtils";
import { DISCREPANCY_SOURCE, DISCREPANCY_STATUS } from "@/lib/constants";
import { useDebouncedValue } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/services/api/client";
import {
  listDiscrepancies,
  validateDiscrepancy,
} from "@/services/api/discrepancies.api";

const PAGE_SIZE = 10;

const STATUS_VALUES = [
  "belum_dicek",
  "sedang_dicek_ulang",
  "menunggu_validasi",
  "selesai",
];

const caseCode = (id) =>
  `SEL-${String(id)
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(-4)
    .toUpperCase()
    .padStart(4, "0")}`;

const signed = (n) => (n > 0 ? `+${n}` : String(n));

const fmtDay = (iso) =>
  new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));

const activeBtnCls = "bg-primary text-white shadow-card";
const inactiveBtnCls =
  "border border-line bg-surface text-ink-muted hover:bg-canvas hover:text-ink";

const resolveTotal = (res) => {
  if (!res) return undefined;
  const candidate =
    res?.meta?.total ??
    res?.meta?.total_items ??
    res?.meta?.count ??
    res?.total ??
    (Array.isArray(res?.data) ? res.data.length : undefined);
  return typeof candidate === "number" ? candidate : undefined;
};

function CatalogSubNav() {
  const { pathname } = useLocation();
  const { user } = useAuth();

  if (user?.role !== "spv" && user?.role !== "owner") return null;

  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const isSelisihActive =
    normalizedPath === "/barang/selisih" ||
    normalizedPath.startsWith("/barang/selisih/") ||
    normalizedPath === "/selisih" ||
    normalizedPath.startsWith("/selisih/");

  const isBarangActive = normalizedPath === "/barang";

  return (
    <div
      className="mb-4 flex flex-wrap items-center gap-2"
      role="navigation"
      aria-label="Halaman Manajemen Data Barang"
    >
      <NavLink
        to="/barang"
        className={cn(
          "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
          isBarangActive ? activeBtnCls : inactiveBtnCls
        )}
      >
        <Package className="size-4" aria-hidden="true" />
        Data Barang
      </NavLink>

      <NavLink
        to="/barang/selisih"
        className={cn(
          "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
          isSelisihActive ? activeBtnCls : inactiveBtnCls
        )}
      >
        <AlertTriangle className="size-4" aria-hidden="true" />
        Monitoring Selisih
      </NavLink>
    </div>
  );
}

function ValidationDialog({ item, onClose, onDone }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const mutation = useMutation({
    mutationFn: () =>
      validateDiscrepancy(item.id, {
        note: note.trim() || undefined,
      }),

    onSuccess: () => {
      toast.success("Hasil Stock Opname berhasil divalidasi.");
      setNote("");
      setError("");
      onDone();
    },

    onError: (e) => {
      setError(
        getErrorMessage(e, "Validasi Stock Opname gagal.")
      );
    },
  });

  const submit = (e) => {
    e.preventDefault();
    setError("");
    mutation.mutate();
  };

  return (
    <Modal
      open={Boolean(item)}
      onClose={onClose}
      busy={mutation.isPending}
      title="Validasi hasil Stock Opname?"
      description={
        item
          ? `${caseCode(item.id)} · ${item.product.name}`
          : ""
      }
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="rounded-lg bg-canvas p-3 text-[13px] text-ink-muted">
          <p>
            Hasil hitung ulang Staff akan ditandai selesai setelah
            divalidasi.
          </p>
          <p className="mt-2 font-semibold text-ink">
            Jumlah stok sistem: {item?.qty_system ?? 0}
          </p>
          <p className="font-semibold text-ink">
            Hasil hitung ulang: {item?.qty_recount ?? 0}
          </p>
        </div>

        <div>
          <label
            htmlFor="catatan-validasi"
            className="mb-1.5 block text-sm font-medium"
          >
            Catatan validasi (opsional)
          </label>

          <textarea
            id="catatan-validasi"
            rows={3}
            maxLength={300}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              setError("");
            }}
            className={cn(
              "w-full rounded-lg border bg-surface px-3 py-2.5 text-sm",
              error ? "border-danger" : "border-line"
            )}
          />

          {error && (
            <p className="mt-1.5 text-[13px] font-medium text-danger-ink">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={onClose}
            disabled={mutation.isPending}
          >
            Batal
          </Button>

          <Button type="submit" loading={mutation.isPending}>
            <CheckCircle2 className="size-4" />
            Validasi dan Selesaikan
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function DetailDrawer({ item, onClose, onValidate, canValidate }) {
  const d = item;
  const isImport = d?.source === "KASIR_PINTAR";
  const status = d ? DISCREPANCY_STATUS[d.status] : null;
  const showValidateAction = Boolean(
    canValidate && !isImport && d?.status === "menunggu_validasi"
  );

  const timeline =
    d &&
    [
      {
        at: d.created_at,
        title: "Selisih ditemukan",
        text: isImport
          ? `Stok sistem ${d.qty_system}, jumlah import ${d.qty_compare}, selisih ${signed(d.difference)}.`
          : `Stok sistem ${d.qty_system}, stok fisik ${d.qty_compare}, selisih ${signed(d.difference)}.`,
      },
      !isImport && d.recounted_at && {
        at: d.recounted_at,
        title: "Hitung ulang oleh Staff",
        text: `${d.recounted_by ?? "Staff"} menghitung ulang sebanyak ${d.qty_recount} unit.`,
      },
      !isImport && d.validated_at && {
        at: d.validated_at,
        title: "Validasi selesai",
        text: `${d.validated_by ?? "SPV"} menyelesaikan validasi.`,
      },
    ].filter(Boolean);

  return (
    <Drawer
      open={Boolean(d)}
      onClose={onClose}
      title="Detail Kasus Selisih"
      footer={
        d ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Tutup
            </Button>

            {showValidateAction && (
              <Button onClick={() => onValidate(d)}>
                <CheckCircle2 className="size-4" />
                Validasi Hasil
              </Button>
            )}
          </>
        ) : null
      }
    >
      {d && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-primary/10 px-2 py-1 text-xs font-bold text-primary">
              {caseCode(d.id)}
            </span>

            <StatusBadge tone={status?.tone ?? "neutral"}>
              {status?.label ?? d.status}
            </StatusBadge>

            <span className="rounded bg-canvas px-2 py-1 text-xs font-medium text-ink-muted">
              {DISCREPANCY_SOURCE[d.source] ?? "Stok Fisik"}
            </span>
          </div>

          <div>
            <p className="font-display text-lg font-semibold leading-snug">
              {d.product.name}
            </p>

            <p className="text-sm text-ink-muted">
              {d.product.code} ·{" "}
              {d.warehouse?.name ??
                (isImport
                  ? "Total Seluruh Gudang"
                  : "Gudang tidak diketahui")}
            </p>
          </div>

          {isImport && d.import_filename && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                File Import
              </h3>
              <p className="rounded-lg bg-canvas p-3 text-sm">
                {d.import_filename}
              </p>
            </section>
          )}

          <div
            className="grid grid-cols-3 gap-2 text-center"
            role="group"
            aria-label="Perbandingan stok"
          >
            <div className="rounded-lg border border-line p-3">
              <p className="text-xs text-ink-muted">Stok sistem</p>
              <p className="font-display text-xl font-semibold tabular-nums">
                {d.qty_system}
              </p>
            </div>

            <div className="rounded-lg border border-line p-3">
              <p className="text-xs text-ink-muted">
                {isImport
                  ? "Jumlah Import"
                  : d.qty_recount != null
                    ? "Hitung ulang"
                    : "Stok fisik"}
              </p>
              <p className="font-display text-xl font-semibold tabular-nums">
                {d.qty_compare}
              </p>
            </div>

            <div className="rounded-lg border border-primary/30 bg-primary/5 p-3">
              <p className="text-xs text-primary">Selisih</p>
              <p
                className={cn(
                  "font-display text-xl font-semibold tabular-nums",
                  d.difference < 0
                    ? "text-danger-ink"
                    : "text-warning-ink"
                )}
              >
                {signed(d.difference)}
              </p>
            </div>
          </div>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              {isImport ? "Catatan Import" : "Catatan Stock Opname"}
            </h3>

            <p className="rounded-lg bg-canvas p-3 text-sm">
              {isImport
                ? d.note || "Tidak ada catatan."
                : d.stock_count_note || "Tidak ada catatan."}
            </p>
          </section>

          {!isImport && d.note && d.note !== d.stock_count_note && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Catatan Pemeriksaan / Validasi
              </h3>

              <p className="rounded-lg bg-canvas p-3 text-sm">
                {d.note}
              </p>
            </section>
          )}

          <section aria-labelledby="kronologi">
            <h3
              id="kronologi"
              className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-muted"
            >
              Kronologi
            </h3>

            <ol className="relative space-y-4 border-l-2 border-line pl-5">
              {timeline?.map((t, i) => (
                <li key={i} className="relative">
                  <span
                    className="absolute -left-[27px] top-1 size-3 rounded-full bg-primary ring-4 ring-surface"
                    aria-hidden="true"
                  />

                  <p className="text-sm font-semibold">
                    {t.title}
                    <span className="font-normal text-ink-muted">
                      {" "}· {fmtDateTime(t.at)}
                    </span>
                  </p>

                  <p className="text-sm text-ink-muted">{t.text}</p>
                </li>
              ))}
            </ol>
          </section>

          {!isImport && d.status === "menunggu_validasi" && (
            <p className="flex items-start gap-2 rounded-lg bg-info/10 p-3 text-[13px] text-info-ink">
              <Info className="mt-0.5 size-4 shrink-0" />
              Hasil hitung ulang sudah dikirim Staff dan menunggu validasi SPV.
            </p>
          )}
        </div>
      )}
    </Drawer>
  );
}

export default function DiscrepanciesPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const canValidate = user?.role === "spv";

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [source, setSource] = useState("all");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState(null);
  const [validationItem, setValidationItem] = useState(null);

  const search = useDebouncedValue(query);
  const key = JSON.stringify({ status, source, search });

  const list = useQuery({
    queryKey: ["discrepancies", "list", key, page],
    queryFn: async () => {
      const res = await listDiscrepancies({
        page,
        limit: PAGE_SIZE,
        status,
        source,
        search,
      });
      console.log("[DiscrepanciesPage] list res:", res);
      return res;
    },
    placeholderData: keepPreviousData,
  });

  const counts = useQueries({
    queries: STATUS_VALUES.map((s) => ({
      queryKey: ["discrepancies", "count", s],
      queryFn: async () => {
        const res = await listDiscrepancies({
          page: 1,
          limit: 10000,
          status: s,
        });
        console.log(`[DiscrepanciesPage] count(${s}) res:`, res);
        return res;
      },
    })),
  });

  const [uncheckedQuery, recountingQuery, waitingQuery, completedQuery] = counts;
  const unchecked = uncheckedQuery?.data;
  const recounting = recountingQuery?.data;
  const waiting = waitingQuery?.data;
  const completed = completedQuery?.data;

  const openUnits = [
    ...(unchecked?.data ?? []),
    ...(recounting?.data ?? []),
    ...(waiting?.data ?? []),
  ].reduce((sum, item) => sum + Math.abs(item.difference), 0);

  const meta = list.data?.meta;
  const rows = list.data?.data ?? [];

  const filterChange = (setter) => (event) => {
    const value = event.target.value;
    setter(value);
    setPage(1);
  };

  const finish = () => {
    setValidationItem(null);
    setDetail(null);
    qc.invalidateQueries({ queryKey: ["discrepancies"] });
  };

  const columns = [
    {
      key: "id",
      header: "ID Kasus",
      cell: (d) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDetail(d);
          }}
          className="font-semibold text-primary hover:underline"
        >
          {caseCode(d.id)}
        </button>
      ),
    },
    {
      key: "product",
      header: "Barang / Kode",
      className: "min-w-44",
      cell: (d) => (
        <div>
          <p className="font-medium">{d.product.name}</p>
          <p className="text-xs text-ink-muted">{d.product.code}</p>
        </div>
      ),
    },
    {
      key: "warehouse",
      header: "Gudang",
      cell: (d) =>
        d.warehouse?.name ??
        (d.source === "KASIR_PINTAR"
          ? "Total Seluruh Gudang"
          : "-"),
    },
    {
      key: "source",
      header: "Sumber",
      cell: (d) => DISCREPANCY_SOURCE[d.source] ?? "Stok Fisik",
    },
    {
      key: "system",
      header: "Sistem",
      align: "right",
      cell: (d) => (
        <span className="tabular-nums">{d.qty_system}</span>
      ),
    },
    {
      key: "physical",
      header: "Jumlah Pembanding",
      align: "right",
      cell: (d) => (
        <span className="tabular-nums">{d.qty_compare}</span>
      ),
    },
    {
      key: "difference",
      header: "Selisih",
      align: "right",
      cell: (d) => (
        <b
          className={cn(
            "tabular-nums",
            d.difference < 0
              ? "text-danger-ink"
              : "text-warning-ink"
          )}
        >
          {signed(d.difference)}
        </b>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      cell: (d) => {
        const s = DISCREPANCY_STATUS[d.status];

        return (
          <StatusBadge tone={s?.tone ?? "neutral"}>
            {s?.label ?? d.status}
          </StatusBadge>
        );
      },
    },
    {
      key: "date",
      header: "Ditemukan",
      cell: (d) => (
        <span className="whitespace-nowrap">
          {fmtDay(d.created_at)}
        </span>
      ),
    },
    {
      key: "action",
      header: "Aksi",
      align: "right",
      cell: (d) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setDetail(d);
          }}
          className="grid size-9 place-items-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink"
          aria-label={`Lihat detail ${caseCode(d.id)}`}
          title="Lihat detail"
        >
          <Eye className="size-[18px]" />
        </button>
      ),
    },
  ];

  return (
    <>
      <CatalogSubNav />

      <PageHeader
        title="Monitoring Selisih"
        description="Pantau perbedaan stok dari import Kasir Pintar dan Stock Opname fisik."
      />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <StatCard
          label="Belum Dicek"
          value={resolveTotal(unchecked) ?? "—"}
          unit="Kasus"
          icon={FileWarning}
          tone="danger"
          caption="Kasus selisih yang belum ditindaklanjuti"
        />

        <StatCard
          label="Sedang Dicek Ulang"
          value={resolveTotal(recounting) ?? "—"}
          unit="Kasus"
          icon={Hourglass}
          tone="warning"
          caption="Sedang diperiksa kembali oleh Staff"
        />

        <StatCard
          label="Menunggu Validasi"
          value={resolveTotal(waiting) ?? "—"}
          unit="Kasus"
          icon={AlertTriangle}
          tone="info"
          caption="Hasil hitung ulang menunggu SPV"
        />

        <StatCard
          label="Selesai"
          value={resolveTotal(completed) ?? "—"}
          unit="Kasus"
          icon={CheckCircle2}
          tone="success"
          caption="Kasus sudah divalidasi"
        />
      </div>

      <div className="mt-4 rounded-lg bg-info/10 p-3 text-sm text-info-ink">
        Total selisih yang belum selesai:{" "}
        <strong>{openUnits}</strong> unit
      </div>

      <section className="mt-5 rounded-card bg-surface p-6 shadow-card">
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <label htmlFor="cari-selisih" className="sr-only">
              Cari nama barang atau kode
            </label>

            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />

            <input
              id="cari-selisih"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama barang atau kode…"
              className="h-11 w-full rounded-lg border border-line bg-canvas pl-9 pr-3 text-sm"
            />
          </div>

          <Select
            label="Status kasus"
            hideLabel
            value={status}
            onChange={filterChange(setStatus)}
            options={[
              { value: "all", label: "Semua status" },
              ...STATUS_VALUES.map((value) => ({
                value,
                label: DISCREPANCY_STATUS[value].label,
              })),
            ]}
            className="w-52"
            selectClassName="bg-canvas"
          />

          <Select
            label="Sumber pembanding"
            hideLabel
            value={source}
            onChange={filterChange(setSource)}
            options={[
              { value: "all", label: "Semua sumber" },
              ...Object.entries(DISCREPANCY_SOURCE).map(
                ([value, label]) => ({ value, label })
              ),
            ]}
            className="w-44"
            selectClassName="bg-canvas"
          />
        </div>

        {list.isLoading ? (
          <LoadingState label="Memuat kasus selisih…" />
        ) : list.isError ? (
          <ErrorState
            message={getErrorMessage(list.error)}
            onRetry={list.refetch}
          />
        ) : (
          <>
            <DataTable
              dense
              caption="Daftar kasus selisih stok"
              columns={columns}
              rows={rows}
              onRowClick={setDetail}
              emptyTitle="Tidak ada kasus selisih"
              emptyDescription="Kasus akan muncul dari hasil Stock Opname atau import Kasir Pintar."
            />

            <Pagination
              page={meta?.page ?? 1}
              pageCount={meta?.totalPages ?? 1}
              onChange={(p) =>
                setPage(
                  Math.min(
                    Math.max(1, p),
                    meta?.totalPages ?? 1
                  )
                )
              }
              summary={`Menampilkan ${
                meta?.total
                  ? (meta.page - 1) * meta.limit + 1
                  : 0
              } - ${
                meta
                  ? Math.min(meta.page * meta.limit, meta.total)
                  : 0
              } dari ${meta?.total ?? 0} kasus`}
            />
          </>
        )}
      </section>

      <DetailDrawer
        item={detail}
        onClose={() => setDetail(null)}
        onValidate={(item) => setValidationItem(item)}
        canValidate={canValidate}
      />

      {canValidate && (
        <ValidationDialog
          item={validationItem}
          onClose={() => setValidationItem(null)}
          onDone={finish}
        />
      )}
    </>
  );
}