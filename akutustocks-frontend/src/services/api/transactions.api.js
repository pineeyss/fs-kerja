
import { api, USE_MOCK } from "./client";
import { mockOk, mockFail } from "./mock/helpers";
import { productsDb } from "./mock/productsDb";
import { historyDb } from "./mock/historyDb";
import { notificationsDb } from "./mock/notificationsDb";
import { mockCurrentUser } from "./mock/users";
import { groupCommits } from "./mock/commits";
import { upsertCase, WH as WH_FULL } from "./mock/discrepanciesDb";
import { ACTIVITY_TYPE } from "@/lib/constants";

const WHS = {
  "wh-1": { id: "wh-1", code: "G1", name: "Gudang 1" },
  "wh-2": { id: "wh-2", code: "G2", name: "Gudang 2" },
  "wh-3": { id: "wh-3", code: "G3", name: "Gudang 3" },
};

export async function createCommit({
  items,
  related_commit_id = null,
  message = "",
}) {
  const cleanMessage = typeof message === "string" ? message.trim() : "";

  if (USE_MOCK) {
    const me = mockCurrentUser();
    const now = Date.now();
    const prepared = [];

    const runningStock = new Map();

    const getRunningQty = (product, warehouseId) => {
      const key = `${product.id}:${warehouseId}`;

      if (!runningStock.has(key)) {
        const current =
          product.stocks.find((s) => s.warehouse_id === warehouseId)
            ?.quantity ?? 0;

        runningStock.set(key, current);
      }

      return runningStock.get(key);
    };

    for (const it of items) {
      const p = productsDb.find(
        (x) => x.id === it.product_id && !x.deleted_at
      );

      const st = p?.stocks.find(
        (s) => s.warehouse_id === it.warehouse_id
      );

      if (!p || !st) {
        return mockFail(
          404,
          "NOT_FOUND",
          "Barang atau gudang tidak ditemukan."
        );
      }

      const before = getRunningQty(p, it.warehouse_id);
      const q = it.quantity;

      const plus =
        it.activity_type === "IN" ||
        it.activity_type === "TRANSFER_IN";

      const minus =
        it.activity_type === "OUT" ||
        it.activity_type === "TRANSFER_OUT";

      const after = plus ? before + q : minus ? before - q : q;

      if (after < 0) {
        return mockFail(
          409,
          "INSUFFICIENT_STOCK",
          `Jumlah pada ${p.name} melebihi stok tersedia di gudang ini.`,
          [
            {
              field: "quantity",
              message: `Jumlah pada ${p.name} melebihi stok tersedia di gudang ini.`,
            },
          ]
        );
      }

      runningStock.set(`${p.id}:${it.warehouse_id}`, after);

      prepared.push({ it, p, st, before, after });
    }

    const commitId = `c-${now}`;
    let diffs = 0;

    const rows = prepared.map(({ it, p, st, before, after }, k) => {
      if (it.activity_type === "PHYSICAL_COUNT") {
        st.last_checked_at = new Date(now).toISOString();

        if (after !== before) {
          diffs += 1;

          upsertCase({
            product: p,
            warehouse: WH_FULL[it.warehouse_id],
            source: "PHYSICAL_COUNT",
            sys: before,
            cmp: after,
          });
        }
      } else {
        st.quantity = after;
      }

      return {
        id: `h-${now}-${k}`,
        commit_id: commitId,
        commit_message: cleanMessage || null,
        created_at: new Date(now).toISOString(),
        user: {
          id: me.id,
          name: me.name,
          role: me.role,
        },
        activity_type: it.activity_type,
        product: {
          id: p.id,
          code: p.code,
          name: p.name,
          category: p.category,
        },
        warehouse: WHS[it.warehouse_id],
        qty_before: before,
        qty_after: after,
        reason: it.reason ?? "",
        status: me.role === "staff" ? "SUBMITTED" : null,
        review_note: null,
        reviewed_by: null,
        reviewed_at: null,
        follow_up_commit_id: null,
      };
    });

    historyDb.unshift(...rows);

    if (related_commit_id) {
      historyDb
        .filter((r) => r.commit_id === related_commit_id)
        .forEach((r) => {
          r.follow_up_commit_id = commitId;
        });
    }

    if (diffs) {
      notificationsDb.spv.unshift({
        id: `n-d${now}`,
        type: "DISCREPANCY_NEW",
        message: `${diffs} selisih baru dari stok opname oleh ${me.name}.`,
        ref_id: commitId,
        is_read: false,
        created_at: new Date(now).toISOString(),
      });
    }

    if (me.role === "staff") {
      const summaryLabel =
        items.length > 1
          ? `${items.length} aktivitas stok`
          : `${ACTIVITY_TYPE[items[0].activity_type] ?? "stok"} (${prepared[0].p.name})`;

      notificationsDb.spv.unshift({
        id: `n-${now}`,
        type: "ACTIVITY_SUBMITTED",
        message: `${me.name} mengajukan commit ${summaryLabel}${cleanMessage ? `: "${cleanMessage}"` : ""}.`,
        ref_id: commitId,
        is_read: false,
        created_at: new Date(now).toISOString(),
      });
    }

    const res = await mockOk(
      {
        ...groupCommits(rows)[0],
        message: cleanMessage || null,
        discrepancies_created: diffs,
      },
      { message: "Commit dicatat", ms: 600 }
    );

    return res.data;
  }

  // Normalisasi aktivitas frontend ke format backend
  const normalizedItems = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    if (item.activity_type === "TRANSFER_IN") {
      continue;
    }

    if (item.activity_type === "TRANSFER_OUT") {
      const target = items.find(
        (other, index) =>
          index > i &&
          other.activity_type === "TRANSFER_IN" &&
          other.product_id === item.product_id &&
          other.quantity === item.quantity
      );

      if (!target) {
        throw new Error("Gudang tujuan perpindahan tidak ditemukan.");
      }

      normalizedItems.push({
        product_id: item.product_id,
        activity_type: "pindah",
        warehouse_id: item.warehouse_id,
        target_warehouse_id: target.warehouse_id,
        quantity: item.quantity,
      });

      continue;
    }

    const activityMap = {
      IN: "masuk",
      OUT: "keluar",
      ADJUSTMENT: "penyesuaian",
    };

    const activityType = activityMap[item.activity_type];

    if (!activityType) {
      throw new Error(
        `Jenis aktivitas tidak dikenali: ${item.activity_type}`
      );
    }

    normalizedItems.push({
      product_id: item.product_id,
      activity_type: activityType,
      warehouse_id: item.warehouse_id,
      quantity: item.quantity,
      ...(item.reason ? { reason: item.reason } : {}),
    });
  }

  return (
    await api.post("/stock-transactions", {
      items: normalizedItems,
      message: cleanMessage || undefined,
    })
  ).data.data;
}

export async function createStockCount({
  product_id,
  warehouse_id,
  qty_physical,
  note = "",
}) {
  return (
    await api.post("/stock-counts", {
      product_id,
      warehouse_id,
      qty_physical,
      note: note.trim() || undefined,
    })
  ).data.data;
}
