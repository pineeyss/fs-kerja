
const crypto = require("crypto");
const XLSX = require("xlsx");
const pool = require("../config/db");

const MAX_ROWS = 2000;
const PREVIEW_TTL = 30 * 60 * 1000;
const previews = new Map();

const ALIASES = {
  code: [
    "kode_barang",
    "data_kode_barang",
    "kode",
    "sku",
    "kode_sku",
    "kode_produk",
  ],
  name: [
    "nama_barang",
    "data_nama_barang",
    "nama",
    "nama_produk",
    "produk",
  ],
  qty: [
    "stok",
    "data_stok",
    "qty",
    "jumlah",
    "stok_kasir",
    "stock",
  ],
  warehouse: ["gudang", "warehouse"],
};

function normalize(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function findColumn(headers, aliases) {
  return headers.findIndex((header) =>
    aliases.includes(normalize(header))
  );
}

function parseFile(buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];

  if (!sheet) {
    throw new Error("File tidak memiliki lembar data.");
  }

  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    raw: false,
  });

  if (rows.length < 2) {
    throw new Error("File tidak memiliki data barang.");
  }

  const headers = rows[0].map(normalize);
  const codeIndex = findColumn(headers, ALIASES.code);
  const nameIndex = findColumn(headers, ALIASES.name);
  const qtyIndex = findColumn(headers, ALIASES.qty);
  const warehouseIndex = findColumn(headers, ALIASES.warehouse);

  const columnErrors = [];

  if (codeIndex < 0 && nameIndex < 0) {
    columnErrors.push(
      "Kolom kode barang atau nama barang wajib tersedia."
    );
  }

  if (qtyIndex < 0) {
    columnErrors.push(
      "Kolom stok atau jumlah wajib tersedia."
    );
  }

  const foundColumns = headers.filter(Boolean);

  if (columnErrors.length) {
    return {
      columns_ok: false,
      column_errors: columnErrors,
      found_columns: foundColumns,
      rows: [],
    };
  }

  const dataRows = rows.slice(1).filter((row) =>
    row.some((value) => String(value ?? "").trim() !== "")
  );

  if (dataRows.length > MAX_ROWS) {
    throw new Error(`Jumlah baris maksimal ${MAX_ROWS}.`);
  }

  const parsedRows = dataRows.map((row, index) => {
    const rawQty = String(row[qtyIndex] ?? "")
      .trim()
      .replace(",", ".");

    const qty = Number(rawQty);
    const validNumber =
      rawQty !== "" && Number.isInteger(qty);

    let invalidReason = null;

    if (!validNumber) {
      invalidReason = "Jumlah stok harus berupa bilangan bulat.";
    } else if (qty < 0) {
      invalidReason = "Jumlah stok tidak boleh negatif.";
    }

    return {
      row: index + 2,
      code: String(
        codeIndex >= 0 ? row[codeIndex] ?? "" : ""
      ).trim(),
      name: String(
        nameIndex >= 0 ? row[nameIndex] ?? "" : ""
      ).trim(),
      qty: validNumber ? qty : null,
      warehouse: String(
        warehouseIndex >= 0 ? row[warehouseIndex] ?? "" : ""
      ).trim(),
      is_valid: !invalidReason,
      invalid_reason: invalidReason,
    };
  });

  return {
    columns_ok: true,
    column_errors: [],
    found_columns: foundColumns,
    rows: parsedRows,
  };
}

async function getProducts(client) {
  const result = await client.query(`
    SELECT
      p.id,
      p.code,
      p.name,
      COALESCE(SUM(s.quantity), 0)::integer AS total_stock
    FROM products p
    LEFT JOIN stocks s ON s.product_id = p.id
    WHERE p.deleted_at IS NULL
    GROUP BY p.id, p.code, p.name
    ORDER BY p.name
  `);

  return result.rows;
}

async function getWarehouses(client) {
  const result = await client.query(`
    SELECT id, code, name
    FROM warehouses
    ORDER BY name
  `);

  return result.rows;
}

function findWarehouse(value, warehouses) {
  if (!value) return null;

  const target = normalize(value);

  return (
    warehouses.find(
      (warehouse) =>
        normalize(warehouse.code) === target ||
        normalize(warehouse.name) === target
    ) ?? null
  );
}

async function getWarehouseStock(client, productId, warehouseId) {
  const result = await client.query(
    `
      SELECT COALESCE(quantity, 0)::integer AS quantity
      FROM stocks
      WHERE product_id = $1
        AND warehouse_id = $2
    `,
    [productId, warehouseId]
  );

  return result.rows[0]?.quantity ?? 0;
}

function findCandidates(name, products) {
  const target = normalize(name);

  if (!target) return [];

  return products
    .map((product) => {
      const productName = normalize(product.name);

      return {
        product,
        score:
          productName === target
            ? 3
            : productName.includes(target) ||
                target.includes(productName)
              ? 1
              : 0,
      };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ product }) => product);
}

async function buildPreviewItem(
  client,
  row,
  products,
  warehouses,
  hasWarehouseColumn
) {
  if (!row.is_valid) {
    return {
      ...row,
      warehouse_label: row.warehouse || "Tidak ditentukan",
      scope: null,
      status: "INVALID",
      issue: row.invalid_reason,
      product: null,
      system_qty: null,
      difference: null,
      candidates: [],
    };
  }

  const warehouse = hasWarehouseColumn
    ? findWarehouse(row.warehouse, warehouses)
    : null;

  if (hasWarehouseColumn && !warehouse) {
    return {
      ...row,
      warehouse_label: row.warehouse,
      scope: null,
      status: "UNMATCHED",
      issue: `Gudang "${row.warehouse}" tidak ditemukan.`,
      product: null,
      system_qty: null,
      difference: null,
      candidates: [],
    };
  }

  const product = products.find(
    (item) =>
      row.code &&
      normalize(item.code) === normalize(row.code)
  );

  if (product) {
    const systemQty = warehouse
      ? await getWarehouseStock(client, product.id, warehouse.id)
      : Number(product.total_stock);

    const difference = row.qty - systemQty;

    return {
      ...row,
      warehouse_label: warehouse?.name ?? "Total seluruh gudang",
      scope: warehouse
        ? {
            id: warehouse.id,
            code: warehouse.code,
            name: warehouse.name,
          }
        : null,
      status: difference === 0 ? "SAME" : "DIFFERENT",
      issue:
        difference === 0
          ? "Jumlah sesuai."
          : "Terdapat perbedaan jumlah stok.",
      product: {
        id: product.id,
        code: product.code,
        name: product.name,
      },
      system_qty: systemQty,
      difference,
      candidates: [],
    };
  }

  const candidates = findCandidates(row.name, products);

  const candidateResults = await Promise.all(
    candidates.map(async (candidate) => ({
      product: {
        id: candidate.id,
        code: candidate.code,
        name: candidate.name,
      },
      system_qty: warehouse
        ? await getWarehouseStock(
            client,
            candidate.id,
            warehouse.id
          )
        : Number(candidate.total_stock),
    }))
  );

  return {
    ...row,
    warehouse_label: "Total seluruh gudang",
    scope: null,
    status: candidateResults.length ? "CANDIDATE" : "UNMATCHED",
    issue: candidateResults.length
      ? "Kode tidak cocok. Perlu konfirmasi SPV."
      : "Produk tidak ditemukan.",
    product: null,
    system_qty: null,
    difference: null,
    candidates: candidateResults,
  };
}

async function previewImport({ buffer, filename, userId }) {
  const parsed = parseFile(buffer);

  if (!parsed.columns_ok) {
    return {
      import_id: null,
      filename,
      total_rows: 0,
      columns_ok: false,
      column_errors: parsed.column_errors,
      found_columns: parsed.found_columns,
      preview: [],
      items: [],
    };
  }

  const client = await pool.connect();

  try {
    const [products, warehouses] = await Promise.all([
      getProducts(client),
      getWarehouses(client),
    ]);

    const hasWarehouseColumn = parsed.found_columns.some(
      (header) => ALIASES.warehouse.includes(header)
    );

    const items = [];

    for (const row of parsed.rows) {
      items.push(
        await buildPreviewItem(
          client,
          row,
          products,
          warehouses,
          hasWarehouseColumn
        )
      );
    }

    const importId = crypto.randomUUID();

    previews.set(importId, {
      userId,
      filename,
      items,
      expiresAt: Date.now() + PREVIEW_TTL,
      processing: false,
    });

    return {
      import_id: importId,
      filename,
      total_rows: items.length,
      columns_ok: true,
      column_errors: [],
      found_columns: parsed.found_columns,
      preview: items.slice(0, 10).map((item) => ({
        row: item.row,
        code: item.code,
        name: item.name,
        qty: item.qty,
        warehouse: item.warehouse_label,
        status: item.status,
        issue: item.issue,
      })),
      items,
      summary: {
        valid: items.filter((item) => item.is_valid).length,
        invalid: items.filter((item) => !item.is_valid).length,
      },
    };
  } finally {
    client.release();
  }
}

function buildBulkValues(rows, columns) {
  const values = [];
  const placeholders = rows.map((row, rowIndex) => {
    const rowPlaceholders = row.map((value, columnIndex) => {
      values.push(value);
      return `$${rowIndex * columns + columnIndex + 1}`;
    });

    return `(${rowPlaceholders.join(", ")})`;
  });

  return {
    values,
    placeholders: placeholders.join(", "),
  };
}

async function confirmImport(importId, mappings, userId) {
  const preview = previews.get(importId);

  if (!preview || preview.expiresAt < Date.now()) {
    previews.delete(importId);
    throw new Error(
      "Pratinjau import sudah kedaluwarsa. Silakan unggah ulang file."
    );
  }

  if (preview.userId !== userId) {
    throw new Error(
      "Anda tidak memiliki akses ke pratinjau import ini."
    );
  }

  if (preview.processing) {
    throw new Error(
      "Import ini sedang diproses. Silakan tunggu hingga selesai."
    );
  }

  const validItems = preview.items.filter(
    (item) => item.is_valid
  );

  if (validItems.length === 0) {
    throw new Error(
      "Tidak ada baris valid yang dapat diimpor."
    );
  }

  // Kunci preview agar tidak bisa diproses dua kali secara bersamaan.
  preview.processing = true;

  const mappingByRow = new Map(
    (mappings ?? []).map((item) => [
      Number(item.row),
      item.product_id,
    ])
  );

  let client;
  let transactionStarted = false;

  try {
    client = await pool.connect();

    await client.query("BEGIN");
    transactionStarted = true;

    const resolvedItems = validItems.map((item) => {
      let product = item.product;
      let systemQty = item.system_qty;

      if (item.status === "CANDIDATE") {
        const selectedId = mappingByRow.get(item.row);

        const selected = item.candidates.find(
          (candidate) => candidate.product.id === selectedId
        );

        if (selected) {
          product = selected.product;
          systemQty = selected.system_qty;
        }
      }

      const difference =
        product && systemQty !== null
          ? item.qty - systemQty
          : null;

      const result = !product
        ? "tidak_ditemukan"
        : difference === 0
          ? "sesuai"
          : "beda_jumlah";

      return {
        ...item,
        id: crypto.randomUUID(),
        product,
        systemQty,
        difference,
        result,
      };
    });

    const matchedCount = resolvedItems.filter(
      (item) => item.result === "sesuai"
    ).length;

    const mismatchCount = resolvedItems.filter(
      (item) => item.result === "beda_jumlah"
    ).length;

    const notFoundCount = resolvedItems.filter(
      (item) => item.result === "tidak_ditemukan"
    ).length;

    const batchResult = await client.query(
      `
        INSERT INTO import_batches (
          uploaded_by,
          filename,
          total_rows,
          matched_count,
          mismatch_count,
          not_found_count
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING *
      `,
      [
        userId,
        preview.filename,
        resolvedItems.length,
        matchedCount,
        mismatchCount,
        notFoundCount,
      ]
    );

    const batch = batchResult.rows[0];

    // Simpan seluruh import_items sekaligus.
    const importRows = resolvedItems.map((item) => [
      item.id,
      batch.id,
      item.code || "-",
      item.name || null,
      item.qty,
      item.product?.id ?? null,
      item.systemQty,
      item.result,
    ]);

    const importInsert = buildBulkValues(importRows, 8);

    await client.query(
      `
        INSERT INTO import_items (
          id,
          batch_id,
          product_code,
          product_name,
          qty_import,
          product_id,
          qty_system,
          result
        )
        VALUES ${importInsert.placeholders}
      `,
      importInsert.values
    );

    // Buat seluruh discrepancy sekaligus untuk baris yang berbeda stok.
    const discrepancyRows = resolvedItems
      .filter((item) => item.result === "beda_jumlah")
      .map((item) => [
        item.id,
        item.product.id,
        item.scope?.id ?? null,
        item.systemQty,
        item.qty,
        item.difference,
        "belum_dicek",
        "Selisih ditemukan dari import Kasir Pintar.",
      ]);

    if (discrepancyRows.length > 0) {
      const discrepancyInsert = buildBulkValues(
        discrepancyRows,
        8
      );

      await client.query(
        `
          INSERT INTO discrepancies (
            import_item_id,
            product_id,
            warehouse_id,
            qty_system,
            qty_import,
            difference,
            status,
            note
          )
          VALUES ${discrepancyInsert.placeholders}
        `,
        discrepancyInsert.values
      );
    }

    await client.query("COMMIT");
    transactionStarted = false;

    // Preview dihapus setelah transaksi berhasil agar tidak bisa diulang.
    previews.delete(importId);

    return {
      batch,
      discrepancies_created: discrepancyRows.length,
      discrepancies_updated: 0,
      excluded_invalid_rows:
        preview.items.length - validItems.length,
    };
  } catch (error) {
    if (client && transactionStarted) {
      await client.query("ROLLBACK");
    }

    // Jika gagal, izinkan pengguna mencoba kembali.
    if (previews.get(importId) === preview) {
      preview.processing = false;
    }

    throw error;
  } finally {
    if (client) {
      client.release();
    }
  }
}

async function listImports({ page = 1, limit = 5 }) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 5));
  const offset = (safePage - 1) * safeLimit;

  const [dataResult, countResult] = await Promise.all([
    pool.query(
      `
        SELECT
          b.*,
          u.name AS uploaded_by_name
        FROM import_batches b
        LEFT JOIN users u ON u.id = b.uploaded_by
        ORDER BY b.created_at DESC
        LIMIT $1 OFFSET $2
      `,
      [safeLimit, offset]
    ),
    pool.query(
      "SELECT COUNT(*)::integer AS total FROM import_batches"
    ),
  ]);

  const total = countResult.rows[0].total;

  return {
    data: dataResult.rows,
    meta: {
      page: safePage,
      limit: safeLimit,
      total,
      total_pages: Math.ceil(total / safeLimit),
    },
  };
}

module.exports = {
  previewImport,
  confirmImport,
  listImports,
};
