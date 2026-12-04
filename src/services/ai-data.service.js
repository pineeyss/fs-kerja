
const pool = require('../config/db');

const TIME_ZONE = 'Asia/Jakarta';
const MAX_STOCK_ROWS = 30;
const MAX_HISTORY_ROWS = 10;

function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSimilarity(question, candidate) {
  const q = normalize(question);
  const c = normalize(candidate);

  if (!q || !c) return 0;
  if (q.includes(c)) return 1;

  const words = c.split(' ').filter(Boolean);
  if (!words.length) return 0;

  const matched = words.filter((word) => q.includes(word)).length;
  return matched / words.length;
}

async function resolveEntities(question) {
  const [productsResult, warehousesResult] = await Promise.all([
    pool.query(
      `SELECT code, name, category
       FROM products
       WHERE deleted_at IS NULL`
    ),
    pool.query(
      `SELECT code, name
       FROM warehouses`
    ),
  ]);

  const normalizedQuestion = normalize(question);

  const products = productsResult.rows
    .map((product) => {
      const codeMatch = normalizedQuestion.includes(
        normalize(product.code)
      );

      const nameScore = getSimilarity(question, product.name);

      return {
        ...product,
        score: codeMatch ? 1 : nameScore,
      };
    })
    .filter((product) => product.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

  const warehouses = warehousesResult.rows
    .map((warehouse) => {
      const code = normalize(warehouse.code);
      const name = normalize(warehouse.name);

      const number = code.replace(/[^0-9]/g, '');
      const aliases = [
        code,
        name,
        number ? `gudang ${number}` : '',
        number ? `gdg ${number}` : '',
        number ? `gd ${number}` : '',
      ].filter(Boolean);

      const positions = aliases
        .map((alias) => normalizedQuestion.indexOf(alias))
        .filter((position) => position >= 0);

      return {
        ...warehouse,
        position: positions.length ? Math.min(...positions) : -1,
      };
    })
    .filter((warehouse) => warehouse.position >= 0)
    .sort((a, b) => a.position - b.position);

  const categories = [
    ...new Set(
      productsResult.rows
        .map((product) => product.category)
        .filter(Boolean)
    ),
  ];

  const matchedCategory = categories.find((category) =>
    normalizedQuestion.includes(normalize(category))
  );

  return {
    products,
    warehouses,
    category: matchedCategory || null,
  };
}

function applyUserScope(conditions, values, user, column) {
  if (user.role === 'staff') {
    values.push(user.id);
    conditions.push(`${column} = $${values.length}::uuid`);
  }
}

async function getStockData(entities, user) {
  const { products, warehouses, category } = entities;

  if (!products.length && !warehouses.length && !category) {
    return [];
  }

  const conditions = ['p.deleted_at IS NULL'];
  const values = [];

  if (products.length) {
    values.push(products.map((product) => product.code));
    conditions.push(`p.code = ANY($${values.length})`);
  }

  if (warehouses.length) {
    values.push(warehouses.map((warehouse) => warehouse.code));
    conditions.push(`w.code = ANY($${values.length})`);
  }

  if (category) {
    values.push(category);
    conditions.push(`p.category = $${values.length}`);
  }

  applyUserScope(conditions, values, user, 'sc.user_id');

  const result = await pool.query(
    `SELECT
       TO_CHAR(
         sc.created_at AT TIME ZONE '${TIME_ZONE}',
         'YYYY-MM-DD HH24:MI'
       ) AS waktu,
       sci.activity_type AS aktivitas,
       p.name AS barang,
       w.name AS gudang,
       sci.qty_before AS jumlah_sebelum,
       sci.qty_after AS jumlah_sesudah,
       sci.reason AS alasan,
       sc.status
     FROM stock_commit_items sci
     JOIN stock_commits sc ON sc.id = sci.commit_id
     JOIN products p ON p.id = sci.product_id
     JOIN warehouses w ON w.id = sci.warehouse_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY sc.created_at DESC
     LIMIT ${MAX_HISTORY_ROWS}`,
    values
  );

  return result.rows;
}

async function getDiscrepancyData(entities, user) {
  const { products, warehouses } = entities;

  const conditions = [];
  const values = [];

  if (products.length) {
    values.push(products.map((product) => product.code));
    conditions.push(`p.code = ANY($${values.length})`);
  }

  if (warehouses.length) {
    values.push(warehouses.map((warehouse) => warehouse.code));
    conditions.push(`w.code = ANY($${values.length})`);
  }

  applyUserScope(conditions, values, user, 'sc.user_id');

  if (!products.length && !warehouses.length) {
    conditions.push(`scd.status <> 'selesai'`);
  }

  const result = await pool.query(
    `SELECT
       p.name AS barang,
       w.name AS gudang,
       sc.qty_system AS stok_tercatat,
       COALESCE(scd.qty_recount, sc.qty_physical) AS stok_fisik,
       COALESCE(scd.qty_recount, sc.qty_physical) - sc.qty_system AS selisih,
       scd.status,
       COALESCE(scd.note, sc.note) AS tindak_lanjut,
       TO_CHAR(
         sc.created_at AT TIME ZONE '${TIME_ZONE}',
         'YYYY-MM-DD HH24:MI'
       ) AS tanggal_hitung
     FROM stock_count_discrepancies scd
     JOIN stock_counts sc ON sc.id = scd.stock_count_id
     JOIN products p ON p.id = sc.product_id
     JOIN warehouses w ON w.id = sc.warehouse_id
     WHERE ${conditions.length ? conditions.join(' AND ') : 'TRUE'}
     ORDER BY sc.created_at DESC
     LIMIT ${MAX_STOCK_ROWS}`,
    values
  );

  return result.rows;
}

async function getActivityData(entities, question, user) {
  const { products, warehouses } = entities;

  const conditions = [];
  const values = [];

  if (products.length) {
    values.push(products.map((product) => product.code));
    conditions.push(`p.code = ANY($${values.length})`);
  }

  if (warehouses.length) {
    values.push(warehouses.map((warehouse) => warehouse.code));
    conditions.push(`w.code = ANY($${values.length})`);
  }

  applyUserScope(conditions, values, user, 'sc.user_id');

  const normalizedQuestion = normalize(question);

  if (normalizedQuestion.includes('masuk')) {
    conditions.push(`sci.activity_type = 'masuk'`);
  } else if (normalizedQuestion.includes('keluar')) {
    conditions.push(`sci.activity_type = 'keluar'`);
  } else if (
    normalizedQuestion.includes('pindah') ||
    normalizedQuestion.includes('transfer')
  ) {
    conditions.push(
      `sci.activity_type IN ('pindah', 'pindah_keluar', 'pindah_masuk')`
    );
  }

  const result = await pool.query(
    `SELECT
       TO_CHAR(
         sc.created_at AT TIME ZONE '${TIME_ZONE}',
         'YYYY-MM-DD HH24:MI'
       ) AS waktu,
       sci.activity_type AS aktivitas,
       p.name AS barang,
       w.name AS gudang,
       sci.qty_before AS jumlah_sebelum,
       sci.qty_after AS jumlah_sesudah,
       sci.reason AS alasan,
       sc.status
     FROM stock_commit_items sci
     JOIN stock_commits sc ON sc.id = sci.commit_id
     JOIN products p ON p.id = sci.product_id
     JOIN warehouses w ON w.id = sci.warehouse_id
     WHERE ${conditions.length ? conditions.join(' AND ') : 'TRUE'}
     ORDER BY sc.created_at DESC
     LIMIT ${MAX_HISTORY_ROWS}`,
    values
  );

  return result.rows;
}

async function getAIData(intent, question, user) {
  const entities = await resolveEntities(question);

  switch (intent) {
    case 'cek_stok':
      return getStockData(entities, user);

    case 'status_selisih':
      return getDiscrepancyData(entities, user);

    case 'riwayat_aktivitas':
      return getActivityData(entities, question, user);

    case 'prosedur_stok':
    case 'di_luar_konteks':
      return [];

    default:
      return [];
  }
}

module.exports = {
  getAIData,
  resolveEntities,
};
