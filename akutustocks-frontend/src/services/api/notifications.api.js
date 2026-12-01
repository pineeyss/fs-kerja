
import { api, USE_MOCK } from "./client";
import { mockOk, mockFail } from "./mock/helpers";
import { notificationsDb } from "./mock/notificationsDb";
import { mockCurrentUser } from "./mock/users";

export const NOTIF_CATEGORY = {
  activity: ["pengajuan_aktivitas", "review_aktivitas"],
  discrepancy: ["validasi_selisih_stok"],
  schedule: ["pengingat_pemeriksaan"],
  stock: ["stok_rendah"],
};

// Notifikasi yang masih membutuhkan tindakan pengguna.
export const ACTIONABLE = [
  "pengajuan_aktivitas",
  "pengingat_pemeriksaan",
  "stok_rendah",
];

const mine = () => notificationsDb[mockCurrentUser()?.role ?? "staff"] ?? [];

export async function listNotifications({
  page = 1,
  limit = 10,
  category = "all",
  is_read,
  date_from = "",
  search = "",
  unread,
} = {}) {
  const read = unread ? false : is_read;

  if (USE_MOCK) {
    const q = search.trim().toLowerCase();
    const from = date_from
      ? new Date(`${date_from}T00:00:00`).getTime()
      : null;

    const rows = mine()
      .filter(
        (n) =>
          (category === "all" ||
            NOTIF_CATEGORY[category]?.includes(n.type)) &&
          (read === undefined || n.is_read === read) &&
          (from === null ||
            new Date(n.created_at).getTime() >= from) &&
          (!q || n.message.toLowerCase().includes(q))
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const total = rows.length;

    const res = await mockOk(
      rows
        .slice((page - 1) * limit, page * limit)
        .map((n) => ({ ...n })),
      {
        meta: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
        ms: 150,
      }
    );

    return { data: res.data, meta: res.meta };
  }

  const params = { page, limit };

  if (category !== "all") params.category = category;
  if (read !== undefined) params.is_read = read;
  if (date_from) params.date_from = date_from;
  if (search.trim()) params.search = search.trim();

  const res = await api.get("/notifications", { params });

  return {
    data: res.data.data,
    meta: res.data.meta,
  };
}

export async function markNotificationRead(id) {
  if (USE_MOCK) {
    const n = mine().find((x) => x.id === id);

    if (!n) {
      return mockFail(404, "NOT_FOUND", "Notifikasi tidak ditemukan.");
    }

    n.is_read = true;
    return (await mockOk(null, { ms: 100 })).data;
  }

  return (await api.patch(`/notifications/${id}/read`)).data.data;
}

export async function markAllNotificationsRead() {
  if (USE_MOCK) {
    mine().forEach((n) => {
      n.is_read = true;
    });

    return (await mockOk(null, { ms: 100 })).data;
  }

  return (await api.patch("/notifications/read-all")).data.data;
}
