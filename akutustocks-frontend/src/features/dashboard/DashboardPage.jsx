import WarehouseFilter from "@/components/layout/WarehouseFilter";
import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Boxes,
  FileWarning,
  Package,
  Search,
  TrendingUp,
  TriangleAlert,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import StatCard from "@/components/common/StatCard";
import StatusBadge from "@/components/common/StatusBadge";
import StockStatusBadge from "@/components/common/StockStatusBadge";
import DataTable from "@/components/common/DataTable";
import Select from "@/components/ui/Select";
import { useWarehouse } from "@/app/providers/WarehouseContext";

import { getDashboard } from "@/services/api/dashboard.api";
import { listProducts } from "@/services/api/products.api";
import { fetchAllHistory } from "@/services/api/history.api";
import { listDiscrepancies } from "@/services/api/discrepancies.api";
import { summarizeProduct } from "@/lib/stock";

const BAR_COLORS = ["#004aad", "#5585c8", "#8fb0dd"];

const fmtDate = (iso) => {
  if (!iso) return "-";

  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";

  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
};

function Card({ title, right, children, className = "" }) {
  return (
    <section className={`rounded-card bg-surface p-6 shadow-card ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-display text-base font-semibold">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function getFlowData(history, period, warehouseId) {
  const totalDays = Number(period);
  const today = new Date();
  const dates = [];

  for (let i = totalDays - 1; i >= 0; i -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - i);

    const key = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");

    dates.push({
      key,
      label: new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "short",
      }).format(date),
      masuk: 0,
      keluar: 0,
    });
  }

  const dateMap = new Map(dates.map((item) => [item.key, item]));

  history.forEach((item) => {
    if (item.status !== "ACCEPTED") return;

    const activityType = String(item.activity_type || "").toUpperCase();

    if (activityType !== "IN" && activityType !== "OUT") return;

    const transactionWarehouseId =
      item.warehouse?.id || item.warehouse_id || item.warehouseId;

    if (
      warehouseId !== "all" &&
      transactionWarehouseId &&
      transactionWarehouseId !== warehouseId
    ) {
      return;
    }

    const date = new Date(item.created_at);
    if (Number.isNaN(date.getTime())) return;

    const key = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");

    const target = dateMap.get(key);
    if (!target) return;

    const quantity = Math.abs(
      Number(item.qty_after ?? 0) - Number(item.qty_before ?? 0)
    );

    if (activityType === "IN") {
      target.masuk += quantity;
    } else {
      target.keluar += quantity;
    }
  });

  return dates;
}

export default function DashboardPage() {
  const { warehouseId } = useWarehouse();

  const [period, setPeriod] = useState("7");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const dashboardQuery = useQuery({
    queryKey: ["dashboard"],
    queryFn: getDashboard,
  });

  const productsQuery = useQuery({
    queryKey: ["products"],
    queryFn: listProducts,
  });

  const historyQuery = useQuery({
    queryKey: ["history"],
    queryFn: () => fetchAllHistory(),
  });

    const discrepanciesQuery = useQuery({
      queryKey: ["discrepancies", "dashboard"],
      queryFn: () =>
        listDiscrepancies({
          page: 1,
          limit: 10000,
        }),
    });

  const dashboard = dashboardQuery.data;
  const summary = dashboard?.summary ?? {};

  const products = Array.isArray(productsQuery.data)
    ? productsQuery.data
    : [];

  const history = Array.isArray(historyQuery.data)
    ? historyQuery.data
    : Array.isArray(historyQuery.data?.data)
      ? historyQuery.data.data
      : [];

  const discrepancies = Array.isArray(discrepanciesQuery.data?.data)
    ? discrepanciesQuery.data.data
    : [];

  const filteredDiscrepancies =
    warehouseId === "all"
      ? discrepancies
      : discrepancies.filter(
          (item) => item.warehouse?.id === warehouseId
        );

  const openDiscrepancies = filteredDiscrepancies.filter(
    (item) => item.status !== "selesai"
  ).length;

  const resolvedDiscrepancies = filteredDiscrepancies.filter(
    (item) => item.status === "selesai"
  ).length;

  const warehouseRows = useMemo(() => {
    const rows = dashboard?.stock_by_warehouse ?? [];

    return warehouseId === "all"
      ? rows
      : rows.filter((item) => item.warehouse_id === warehouseId);
  }, [dashboard, warehouseId]);

  const totalStock = warehouseRows.reduce(
    (total, item) => total + Number(item.total_stock ?? 0),
    0
  );

  const summarizedProducts = useMemo(
    () => products.map((product) => summarizeProduct(product)),
    [products]
  );

  const attentionRows = useMemo(() => {
    return summarizedProducts.flatMap((product) => {
      const stocks = product.stocks ?? [];
      const minStock = Number(product.min_stock ?? 0);

      return stocks
        .filter((stock) => {
          const matchesWarehouse =
            warehouseId === "all" || stock.warehouse_id === warehouseId;

          return (
            matchesWarehouse &&
            Number(stock.quantity ?? 0) <= minStock
          );
        })
        .map((stock) => ({
          id: `${product.id}-${stock.warehouse_id}`,
          name: product.name,
          code: product.code,
          warehouse: stock.warehouse_name || stock.warehouse_code || "-",
          warehouseId: stock.warehouse_id,
          checkedAt: stock.last_checked_at,
          qty: Number(stock.quantity ?? 0),
          min: minStock,
          status: Number(stock.quantity ?? 0) <= 0 ? "OUT" : "LOW",
        }));
    });
  }, [summarizedProducts, warehouseId]);

  const lowStockProducts = useMemo(() => {
    const uniqueProducts = new Map();

    attentionRows.forEach((row) => {
      uniqueProducts.set(row.code, row);
    });

    return [...uniqueProducts.values()];
  }, [attentionRows]);

  const nearMinimumRows = useMemo(
    () => lowStockProducts.slice(0, 5),
    [lowStockProducts]
  );

  const rows = useMemo(() => {
    const keyword = query.trim().toLowerCase();

    return attentionRows.filter((row) => {
      const matchesStatus =
        statusFilter === "all" || row.status === statusFilter;

      const matchesQuery =
        !keyword ||
        `${row.name} ${row.code} ${row.warehouse}`
          .toLowerCase()
          .includes(keyword);

      return matchesStatus && matchesQuery;
    });
  }, [attentionRows, statusFilter, query]);

  const flow = useMemo(
    () => getFlowData(history, period, warehouseId),
    [history, period, warehouseId]
  );

  const totalIn = flow.reduce((total, item) => total + item.masuk, 0);
  const totalOut = flow.reduce((total, item) => total + item.keluar, 0);

  const columns = [
    {
      key: "name",
      header: "Nama Produk",
      cell: (row) => (
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"
          >
            <Package className="size-4" />
          </span>
          <span className="font-medium">{row.name}</span>
        </div>
      ),
    },
    {
      key: "code",
      header: "Kode",
      cell: (row) => (
        <span className="tabular-nums">{row.code}</span>
      ),
    },
    { key: "warehouse", header: "Gudang" },
    {
      key: "checkedAt",
      header: "Tanggal Pengecekan",
      cell: (row) => fmtDate(row.checkedAt),
    },
    {
      key: "qty",
      header: "Stok",
      align: "right",
      cell: (row) => (
        <span className="font-semibold tabular-nums">{row.qty}</span>
      ),
    },
    {
      key: "min",
      header: "Min.",
      align: "right",
      cell: (row) => (
        <span className="tabular-nums">{row.min}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      align: "center",
      cell: (row) => <StockStatusBadge status={row.status} />,
    },
  ];

  if (dashboardQuery.isLoading || productsQuery.isLoading) {
    return (
      <div className="rounded-card bg-surface p-6 shadow-card">
        <p className="text-sm text-ink-muted">
          Memuat data dashboard...
        </p>
      </div>
    );
  }

  if (dashboardQuery.isError || productsQuery.isError) {
    return (
      <div className="rounded-card bg-surface p-6 shadow-card">
        <h2 className="font-semibold text-danger-ink">
          Data dashboard gagal dimuat
        </h2>
        <p className="mt-2 text-sm text-ink-muted">
          Periksa koneksi backend, lalu coba muat ulang halaman.
        </p>
      </div>
    );
  }

  return (
    <>
      <h1 className="sr-only">Dashboard</h1>

      <div className="mb-5 flex justify-end">
        <WarehouseFilter />
      </div>

      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Total Barang"
          value={summary.total_products ?? 0}
          unit="SKU"
          caption={`${totalStock.toLocaleString("id-ID")} unit`}
          icon={Package}
          tone="info"
          footer={
            <span className="text-ink-muted">
              Jumlah stok pada gudang terpilih
            </span>
          }
        />

        <StatCard
          label="Stok Menipis"
          value={lowStockProducts.length}
          unit="Barang"
          caption="Barang perlu diperiksa"
          icon={Boxes}
          tone="warning"
          footer={
            <span className="inline-flex items-center gap-1.5 font-semibold text-warning-ink">
              <TriangleAlert className="size-4" aria-hidden="true" />
              Perlu restok
            </span>
          }
        />

        <StatCard
          label="Selisih Stok"
          value={openDiscrepancies}
          unit="Kasus"
          caption={`${resolvedDiscrepancies} kasus selesai`}
          icon={FileWarning}
          tone="danger"
          footer={
            <span className="inline-flex items-center gap-1.5 font-semibold text-danger-ink">
              <TriangleAlert className="size-4" aria-hidden="true" />
              Perlu tindak lanjut
            </span>
          }
        />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <Card
          title="Stok per Gudang"
          right={
            <span className="rounded-lg bg-canvas px-3 py-1.5 text-xs text-ink-muted">
              Posisi saat ini
            </span>
          }
        >
          {warehouseRows.length > 0 ? (
            <div role="img" aria-label="Diagram batang stok per gudang">
              <ResponsiveContainer width="100%" height={230}>
                <BarChart
                  data={warehouseRows.map((item) => ({
                    id: item.warehouse_id,
                    name: item.warehouse_name,
                    total: Number(item.total_stock ?? 0),
                  }))}
                  margin={{ top: 18, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e4e7ec"
                  />
                  <XAxis
                    dataKey="name"
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    width={38}
                  />
                  <Tooltip
                    formatter={(value) => [`${value} unit`, "Stok"]}
                    cursor={{ fill: "#f7f8fa" }}
                  />
                  <Bar
                    dataKey="total"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={52}
                  >
                    {warehouseRows.map((item, index) => (
                      <Cell
                        key={item.warehouse_id}
                        fill={BAR_COLORS[index % BAR_COLORS.length]}
                      />
                    ))}
                    <LabelList
                      dataKey="total"
                      position="top"
                      fontSize={12}
                      fontWeight={600}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-12 text-center text-sm text-ink-muted">
              Belum ada data stok gudang.
            </p>
          )}

          <p className="mt-2 text-xs text-ink-muted">
            Satuan: unit. Data diambil dari stok masing-masing gudang.
          </p>
        </Card>

        <Card
          title="Barang Masuk & Keluar"
          right={
            <Select
              label="Periode"
              hideLabel
              value={period}
              onChange={(event) => setPeriod(event.target.value)}
              options={[
                { value: "7", label: "7 Hari Terakhir" },
                { value: "30", label: "30 Hari Terakhir" },
              ]}
              className="w-40"
              selectClassName="h-9 bg-canvas text-xs"
            />
          }
        >
          <p className="mb-2 flex flex-wrap gap-x-4 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-0.5 w-4 bg-[#e8456b]"
                aria-hidden="true"
              />
              {totalIn} unit masuk
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-0.5 w-4 border-t-2 border-dashed border-[#4a3df0]"
                aria-hidden="true"
              />
              {totalOut} unit keluar
            </span>
          </p>

          {historyQuery.isError ? (
            <p className="py-12 text-center text-sm text-ink-muted">
              Data riwayat transaksi gagal dimuat.
            </p>
          ) : (
            <div
              role="img"
              aria-label={`Grafik barang masuk ${totalIn} unit dan keluar ${totalOut} unit`}
            >
              <ResponsiveContainer width="100%" height={200}>
                <LineChart
                  data={flow}
                  margin={{ top: 8, right: 20, left: 0, bottom: 0 }}
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#e4e7ec"
                  />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    fontSize={12}
                    width={38}
                  />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="masuk"
                    name="Masuk"
                    stroke="#e8456b"
                    strokeWidth={2.5}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="keluar"
                    name="Keluar"
                    stroke="#4a3df0"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card
          title="Stok Mendekati Batas Minimum"
          className="lg:col-span-2 xl:col-span-1"
        >
          {nearMinimumRows.length > 0 ? (
            <ul className="space-y-3.5">
              {nearMinimumRows.map((product) => {
                const percentage =
                  product.min > 0
                    ? Math.min(
                        100,
                        Math.round((product.qty / product.min) * 100)
                      )
                    : 0;

                return (
                  <li key={product.id}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="truncate">{product.name}</span>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-primary">
                        {product.qty} / {product.min}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {product.warehouse}
                    </p>
                    <div
                      className="mt-1.5 h-2.5 overflow-hidden rounded-sm bg-line"
                      role="img"
                      aria-label={`${percentage}% dari batas minimum`}
                    >
                      <div
                        className={
                          percentage < 50
                            ? "h-full bg-danger"
                            : "h-full bg-primary"
                        }
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-8 text-center text-sm text-ink-muted">
              Tidak ada stok yang mendekati batas minimum.
            </p>
          )}

          <p className="mt-3 text-xs text-ink-muted">
            Stok saat ini dibandingkan dengan batas minimum.
          </p>
        </Card>
      </div>

      <section className="mt-5 rounded-card bg-surface p-6 shadow-card">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold">
            Barang Perlu Perhatian
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <label htmlFor="cari-perhatian" className="sr-only">
                Cari nama barang atau kode
              </label>
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                id="cari-perhatian"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari nama barang atau kode…"
                className="h-11 w-64 rounded-lg border border-line bg-canvas pl-9 pr-3 text-sm"
              />
            </div>

            <Select
              label="Filter status"
              hideLabel
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              options={[
                { value: "all", label: "Semua status" },
                { value: "LOW", label: "Stok Menipis" },
                { value: "OUT", label: "Stok Habis" },
              ]}
              className="w-44"
              selectClassName="bg-canvas"
            />
          </div>
        </div>

        <DataTable
          caption="Barang yang stoknya menipis atau habis"
          columns={columns}
          rows={rows}
          emptyTitle="Tidak ada barang yang perlu perhatian"
          emptyDescription="Coba ubah kata kunci, filter status, atau pilihan gudang."
        />
      </section>
    </>
  );
}
