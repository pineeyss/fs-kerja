
import { api, USE_MOCK } from "./client";
import { mockOk } from "./mock/helpers";
import { historyDb } from "./mock/historyDb";
import { mockCurrentUser } from "./mock/users";

function normalizeActivityType(type) {
  const map = {
    masuk: "IN",
    keluar: "OUT",
    pindah_keluar: "TRANSFER_OUT",
    pindah_masuk: "TRANSFER_IN",
    penyesuaian: "ADJUSTMENT",
    stok_fisik: "PHYSICAL_COUNT",
    physical_count: "PHYSICAL_COUNT",
  };

  return map[String(type ?? "").toLowerCase()] ?? type;
}

function normalizeStatus(status) {
  const map = {
    diajukan: "SUBMITTED",
    diterima: "ACCEPTED",
    ditolak: "REJECTED",
  };

  return map[String(status ?? "").toLowerCase()] ?? status ?? null;
}

function flatten(commit) {
  return (commit.items ?? []).map((item) => ({
    id: item.id,
    commit_id: commit.id,
    commit_message: commit.message ?? commit.commit_message ?? null,
    created_at: commit.created_at,

    user: {
      id: commit.user_id,
      name: commit.user_name ?? "Pengguna",
      role: commit.user_role ?? "staff",
    },

    activity_type: normalizeActivityType(item.activity_type),

    product: {
      id: item.product_id,
      code: item.product_code ?? "-",
      name: item.product_name ?? "Barang tidak diketahui",
      category: item.product_category ?? "-",
    },

    warehouse: {
      id: item.warehouse_id,
      code: item.warehouse_code ?? "-",
      name: item.warehouse_name ?? "Gudang tidak diketahui",
    },

    qty_before: Number(item.qty_before ?? 0),
    qty_after: Number(item.qty_after ?? 0),
    reason: item.reason ?? null,

    status: normalizeStatus(commit.status),
    review_note: commit.review_note ?? null,
    reviewed_by: commit.reviewer_name ?? null,
    reviewed_at: commit.reviewed_at ?? null,
  }));
}

function filterHistory(rows, filters) {
  const {
    search = "",
    activity_type = "all",
    status = "all",
    warehouse_id = "all",
    date_from = "",
    date_to = "",
  } = filters;

  const q = search.trim().toLowerCase();
  const from = date_from
    ? new Date(`${date_from}T00:00:00`).getTime()
    : null;
  const to = date_to
    ? new Date(`${date_to}T23:59:59.999`).getTime()
    : null;

  return rows.filter((row) => {
    const time = new Date(row.created_at).getTime();

    return (
      (activity_type === "all" ||
        row.activity_type === activity_type) &&
      (status === "all" || row.status === status) &&
      (warehouse_id === "all" ||
        String(row.warehouse.id) === String(warehouse_id)) &&
      (from === null || time >= from) &&
      (to === null || time <= to) &&
      (!q ||
        [
          row.product.name,
          row.product.code,
          row.user.name,
          row.reason,
          row.commit_message,
          row.commit_id,
        ].some((value) =>
          String(value ?? "").toLowerCase().includes(q)
        ))
    );
  });
}

async function getAllHistoryRows() {
  const response = await api.get("/stock-transactions");
  const commits = Array.isArray(response.data?.data)
    ? response.data.data
    : [];

  return commits.flatMap(flatten);
}

export async function listHistory({
  page = 1,
  limit = 10,
  search = "",
  activity_type = "all",
  status = "all",
  warehouse_id = "all",
  date_from = "",
  date_to = "",
} = {}) {
  if (USE_MOCK) {
    const q = search.trim().toLowerCase();
    const from = date_from
      ? new Date(`${date_from}T00:00:00`).getTime()
      : null;
    const to = date_to
      ? new Date(`${date_to}T23:59:59.999`).getTime()
      : null;

    const me = mockCurrentUser();

    const rows = historyDb.filter((row) => {
      if (me?.role === "staff" && row.user.id !== me.id) {
        return false;
      }

      const time = new Date(row.created_at).getTime();

      return (
        (activity_type === "all" ||
          row.activity_type === activity_type) &&
        (status === "all" || row.status === status) &&
        (warehouse_id === "all" ||
          String(row.warehouse.id) === String(warehouse_id)) &&
        (from === null || time >= from) &&
        (to === null || time <= to) &&
        (!q ||
          [
            row.product.name,
            row.product.code,
            row.user.name,
            row.reason,
            row.commit_message,
            row.commit_id,
          ].some((value) =>
            String(value ?? "").toLowerCase().includes(q)
          ))
      );
    });

    const total = rows.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    const response = await mockOk(
      rows.slice((page - 1) * limit, page * limit),
      {
        meta: { page, limit, total, totalPages },
        ms: 300,
      }
    );

    return {
      data: response.data,
      meta: response.meta,
    };
  }

  const allRows = await getAllHistoryRows();
  const filteredRows = filterHistory(allRows, {
    search,
    activity_type,
    status,
    warehouse_id,
    date_from,
    date_to,
  });

  const total = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit;

  return {
    data: filteredRows.slice(start, start + limit),
    meta: {
      page,
      limit,
      total,
      totalPages,
    },
  };
}

export async function fetchAllHistory(filters = {}) {
  if (USE_MOCK) {
    const result = await listHistory({
      ...filters,
      page: 1,
      limit: 100000,
    });

    return result.data;
  }

  const allRows = await getAllHistoryRows();
  return filterHistory(allRows, filters);
}
