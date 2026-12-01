
import { api, USE_MOCK } from "./client";
import { mockOk, mockFail } from "./mock/helpers";
import { notificationsDb } from "./mock/notificationsDb";
import { historyDb } from "./mock/historyDb";
import { mockCurrentUser } from "./mock/users";
import { groupCommits } from "./mock/commits";

export function activityCode(id) {
  return `ACT-${String(id).replace(/[^a-zA-Z0-9]/g, "").slice(-5).toUpperCase().padStart(5, "0")}`;
}

function normalizeActivityType(raw, qtyBefore, qtyAfter) {
  const value = String(raw ?? "").trim().toLowerCase();

  if (["masuk", "barang_masuk", "in"].includes(value)) return "IN";
  if (["keluar", "barang_keluar", "out"].includes(value)) return "OUT";
  if (["pindah_keluar", "transfer_out"].includes(value)) return "TRANSFER_OUT";
  if (["pindah_masuk", "transfer_in"].includes(value)) return "TRANSFER_IN";

  if (["pindah", "transfer"].includes(value)) {
    return Number(qtyAfter) < Number(qtyBefore)
      ? "TRANSFER_OUT"
      : "TRANSFER_IN";
  }

  if (["stok_fisik", "stock_count", "physical_count", "opname"].includes(value)) {
    return "PHYSICAL_COUNT";
  }

  if (["penyesuaian", "adjustment"].includes(value)) return "ADJUSTMENT";

  return raw;
}

function normalizeStatus(raw) {
  const value = String(raw ?? "").trim().toLowerCase();

  if (["diajukan", "submitted"].includes(value)) return "SUBMITTED";
  if (["diterima", "accepted"].includes(value)) return "ACCEPTED";
  if (["ditolak", "rejected"].includes(value)) return "REJECTED";

  return raw;
}

function normalizeCommit(row) {
  const items = (row.items ?? []).map((item) => {
    const qtyBefore = Number(item.qty_before ?? 0);
    const qtyAfter = Number(item.qty_after ?? 0);

    return {
      id: item.id,
      activity_type: normalizeActivityType(
        item.activity_type,
        qtyBefore,
        qtyAfter
      ),
      qty_before: qtyBefore,
      qty_after: qtyAfter,
      reason: item.reason ?? row.message ?? "",
      product: {
        id: item.product_id,
        code: item.product_code ?? "",
        name: item.product_name ?? "",
        category: item.product_category ?? "",
      },
      warehouse: {
        id: item.warehouse_id,
        code: item.warehouse_code ?? "",
        name: item.warehouse_name ?? "",
      },
    };
  });

  return {
    id: row.id,
    created_at: row.created_at,
    status: normalizeStatus(row.status),
    review_note: row.review_note ?? null,
    reviewed_by: row.reviewer_name ?? row.reviewed_by ?? null,
    reviewed_at: row.reviewed_at ?? null,
    follow_up_commit_id: row.follow_up_commit_id ?? null,
    user: {
      id: row.user_id,
      name: row.user_name ?? "Staff",
      role: row.user_role ?? "staff",
    },
    items,
  };
}

function filterActivities(commits, filters) {
  const {
    status = "all",
    search = "",
    activity_type = "all",
    date_from = "",
    date_to = "",
    needs_action = false,
  } = filters;

  const q = search.trim().toLowerCase();

  return commits.filter((commit) => {
    if (status !== "all" && commit.status !== status) return false;

    if (
      needs_action &&
      !(commit.status === "REJECTED" && !commit.follow_up_commit_id)
    ) {
      return false;
    }

    if (
      activity_type !== "all" &&
      !commit.items.some((item) =>
        activity_type === "TRANSFER"
          ? item.activity_type.startsWith("TRANSFER")
          : item.activity_type === activity_type
      )
    ) {
      return false;
    }

    if (date_from) {
      const start = new Date(`${date_from}T00:00:00`).getTime();
      if (new Date(commit.created_at).getTime() < start) return false;
    }

    if (date_to) {
      const end = new Date(`${date_to}T23:59:59.999`).getTime();
      if (new Date(commit.created_at).getTime() > end) return false;
    }

    if (
      q &&
      !activityCode(commit.id).toLowerCase().includes(q) &&
      !commit.user.name.toLowerCase().includes(q) &&
      !commit.items.some((item) =>
        [
          item.product.name,
          item.product.code,
          item.warehouse.name,
          item.reason,
        ].some((value) => String(value ?? "").toLowerCase().includes(q))
      )
    ) {
      return false;
    }

    return true;
  });
}

export async function listActivities({
  page = 1,
  limit = 5,
  status = "all",
  search = "",
  needs_action = false,
  activity_type = "all",
  date_from = "",
  date_to = "",
} = {}) {
  if (USE_MOCK) {
    const me = mockCurrentUser();
    const commits = groupCommits(
      historyDb.filter((row) =>
        me?.role === "staff"
          ? row.user.id === me.id
          : row.user.role === "staff"
      )
    ).filter((commit) => commit.status !== null);

    const filtered = filterActivities(commits, {
      status,
      search,
      needs_action,
      activity_type,
      date_from,
      date_to,
    }).sort((a, b) => b.created_at.localeCompare(a.created_at));

    const total = filtered.length;
    const result = await mockOk(
      filtered.slice((page - 1) * limit, page * limit),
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

    return { data: result.data, meta: result.meta };
  }

  // Backend saat ini hanya menyediakan antrean aktivitas berstatus diajukan.
  const response = await api.get("/stock-transactions");
  const rows = Array.isArray(response.data.data) ? response.data.data : [];

  const commits = rows.map(normalizeCommit);

  const filtered = filterActivities(commits, {
    status,
    search,
    needs_action,
    activity_type,
    date_from,
    date_to,
  }).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  const total = filtered.length;
  const start = (page - 1) * limit;

  return {
    data: filtered.slice(start, start + limit),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function reviewActivity(id, { status, review_note }) {
  if (USE_MOCK) {
    const rows = historyDb.filter((row) => row.commit_id === id);

    if (!rows.length) {
      return mockFail(404, "NOT_FOUND", "Aktivitas tidak ditemukan.");
    }

    if (rows[0].status !== "SUBMITTED") {
      return mockFail(409, "ALREADY_REVIEWED", "Aktivitas ini sudah diperiksa.");
    }

    const me = mockCurrentUser();

    rows.forEach((row) =>
      Object.assign(row, {
        status,
        review_note: review_note || null,
        reviewed_by: me?.name ?? "SPV",
        reviewed_at: new Date().toISOString(),
      })
    );

    notificationsDb.staff.unshift({
      id: `n-${Date.now()}`,
      type: "ACTIVITY_REVIEWED",
      message: `Aktivitas Anda ${
        status === "ACCEPTED" ? "diterima" : "ditolak"
      } oleh ${me?.name ?? "SPV"}.${
        status === "REJECTED" ? " Lihat catatan dan buat penyesuaian." : ""
      }`,
      ref_id: id,
      is_read: false,
      created_at: new Date().toISOString(),
    });

    return (
      await mockOk(groupCommits(rows)[0], {
        message: "Keputusan tersimpan",
      })
    ).data;
  }

  const backendStatus =
    status === "ACCEPTED" ? "diterima" : "ditolak";

  const response = await api.patch(`/activity-reviews/${id}`, {
    status: backendStatus,
    review_note: review_note || "",
  });

  return response.data.data;
}
