
import { api, USE_MOCK } from "./client";
import { mockOk, mockFail } from "./mock/helpers";
import { discrepanciesDb } from "./mock/discrepanciesDb";
import { mockCurrentUser } from "./mock/users";

const ALLOWED = {
  OPEN: ["IN_PROGRESS", "RESOLVED"],
  IN_PROGRESS: ["RESOLVED"],
  RESOLVED: [],
};

/**
 * Mengubah format respons backend menjadi format Monitoring Selisih.
 */
function mapBackendDiscrepancy(item) {
  const source = item.source || "PHYSICAL_COUNT";

  return {
    id: item.id,
    stock_count_id: item.stock_count_id,
    source,
    status: item.status,

    qty_system: Number(item.qty_system ?? 0),
    qty_compare: Number(item.qty_recount ?? item.qty_physical ?? 0),
    difference: Number(
      item.qty_recount != null
        ? Number(item.qty_recount) - Number(item.qty_system)
        : item.difference ?? 0
    ),

    note: item.review_note || item.stock_count_note || "",
    stock_count_note:
      source === "PHYSICAL_COUNT"
        ? item.stock_count_note || ""
        : "",

    import_filename: item.import_filename || null,
    uploaded_by_name: item.uploaded_by_name || null,

    created_at: item.created_at,
    updated_at: item.updated_at || item.recounted_at || item.created_at,

    qty_recount: item.qty_recount,
    recounted_by: item.staff_name || item.recounted_by,
    recounted_at: item.recounted_at,

    validated_by: item.validated_by,
    validated_at: item.validated_at,

    product: {
      id: item.product_id,
      code: item.product_code,
      name: item.product_name,
    },

    warehouse: item.warehouse_id
      ? {
          id: item.warehouse_id,
          code: item.warehouse_code || "",
          name: item.warehouse_name || "Gudang",
        }
      : null,
  };
}

/**
 * Mengambil data selisih dari backend.
 * Filter dan pagination dilakukan di frontend.
 */
export async function listDiscrepancies({
  page = 1,
  limit = 10,
  status = "all",
  source = "all",
  search = "",
} = {}) {
  if (USE_MOCK) {
    const q = search.trim().toLowerCase();

    const rows = discrepanciesDb.filter(
      (d) =>
        (status === "all" || d.status === status) &&
        (source === "all" || d.source === source) &&
        (!q ||
          d.product.name.toLowerCase().includes(q) ||
          d.product.code.toLowerCase().includes(q))
    );

    const total = rows.length;

    const res = await mockOk(
      rows.slice((page - 1) * limit, page * limit).map((d) => ({ ...d })),
      {
        meta: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
        ms: 250,
      }
    );

    return { data: res.data, meta: res.meta };
  }

  const res = await api.get("/stock-counts/discrepancies");

  const allRows = (res.data.data || []).map(mapBackendDiscrepancy);
  const q = search.trim().toLowerCase();

  const filteredRows = allRows.filter((d) => {
    const matchesStatus = status === "all" || d.status === status;
    const matchesSource = source === "all" || d.source === source;

    const matchesSearch =
      !q ||
      d.product.name?.toLowerCase().includes(q) ||
      d.product.code?.toLowerCase().includes(q);

    return matchesStatus && matchesSource && matchesSearch;
  });

  const total = filteredRows.length;
  const start = (page - 1) * limit;

  return {
    data: filteredRows.slice(start, start + limit),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

/**
 * Mengirim hasil pemeriksaan ulang oleh Staff.
 */
export async function recountDiscrepancy(
  id,
  { qty_recount, note } = {}
) {
  if (USE_MOCK) {
    throw new Error(
      "Pemeriksaan ulang belum tersedia pada mode mock."
    );
  }

  const res = await api.patch(
    `/stock-counts/discrepancies/${id}/recount`,
    {
      qty_recount: Number(qty_recount),
      note,
    }
  );

  return res.data.data;
}

/**
 * Validasi hasil pemeriksaan ulang oleh SPV.
 */
export async function validateDiscrepancy(id, { note } = {}) {
  if (USE_MOCK) {
    return updateDiscrepancy(id, {
      status: "RESOLVED",
      note,
    });
  }

  const res = await api.patch(
    `/stock-counts/discrepancies/${id}/validate`,
    {
      status: "selesai",
      note,
    }
  );

  return res.data.data;
}

/**
 * Kompatibilitas dengan halaman lama.
 */
export async function updateDiscrepancy(id, { status, note }) {
  if (USE_MOCK) {
    const d = discrepanciesDb.find((x) => x.id === id);

    if (!d) {
      return mockFail(404, "NOT_FOUND", "Kasus tidak ditemukan.");
    }

    if (!ALLOWED[d.status]?.includes(status)) {
      return mockFail(
        409,
        "INVALID_TRANSITION",
        "Status kasus tidak dapat diubah ke pilihan tersebut."
      );
    }

    d.status = status;

    if (note) d.note = note;

    d.updated_at = new Date().toISOString();

    if (status === "RESOLVED") {
      d.validated_by = mockCurrentUser()?.name ?? "SPV";
      d.validated_at = d.updated_at;
    }

    return (
      await mockOk(
        { ...d },
        { message: "Status kasus diperbarui" }
      )
    ).data;
  }

  if (status === "RESOLVED") {
    return validateDiscrepancy(id, { note });
  }

  throw new Error(
    "Aksi mulai tindak lanjut belum tersedia pada backend Stock Opname."
  );
}
