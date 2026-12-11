const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const pool = require('../src/config/db');

const DEFAULT_CSV_PATH = '/Users/ravinaeka/Downloads/stok_barang_akutustocks.csv';
const MAX_RACK_LENGTH = 30;
const WAREHOUSE_CODE_MAP = {
  '1': 'GD1',
  '2': 'GD2',
  '3': 'GD3',
};

/**
 * Normalisasi header atau nilai teks agar konsisten saat dicocokkan.
 */
function normalizeHeader(value) {
  return String(value ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

/**
 * Membaca dan memvalidasi isi file CSV menggunakan library xlsx (sesuai pola import.service.js).
 * File asli hanya dibaca (read-only) dan tidak pernah dimodifikasi.
 */
function parseStockCsv(csvPath) {
  if (!fs.existsSync(csvPath)) {
    throw new Error(`File CSV tidak ditemukan: ${csvPath}`);
  }

  const rawText = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  const workbook = XLSX.read(Buffer.from(rawText, 'utf8'), { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : null;

  if (!sheet) {
    throw new Error('File CSV tidak memiliki lembar data.');
  }

  const rawRows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  if (rawRows.length < 2) {
    throw new Error('File CSV tidak memiliki baris data.');
  }

  const headers = rawRows[0].map(normalizeHeader);
  const codeIdx = headers.indexOf('kode_barang');
  const warehouseIdx = headers.indexOf('id_gudang');
  const rackIdx = headers.indexOf('letak_rak');

  const missingColumns = [];
  if (codeIdx < 0) missingColumns.push('kode_barang');
  if (warehouseIdx < 0) missingColumns.push('id_gudang');
  if (rackIdx < 0) missingColumns.push('letak_rak');

  if (missingColumns.length > 0) {
    throw new Error(`Kolom wajib tidak ditemukan pada CSV: ${missingColumns.join(', ')}`);
  }

  const nonEmptyRows = rawRows
    .slice(1)
    .map((row, index) => ({ row, lineNumber: index + 2 }))
    .filter(({ row }) => row.some((cell) => String(cell ?? '').trim() !== ''));

  if (nonEmptyRows.length === 0) {
    throw new Error('Jumlah baris data CSV adalah 0. Proses dibatalkan.');
  }

  const parsedRows = [];
  const validationErrors = [];
  const seenPairs = new Set();

  for (const { row, lineNumber } of nonEmptyRows) {
    const kodeBarang = String(row[codeIdx] ?? '').trim();
    const idGudang = String(row[warehouseIdx] ?? '').trim();
    const letakRak = String(row[rackIdx] ?? '').trim();

    if (!kodeBarang) {
      validationErrors.push(`Baris ${lineNumber}: kode_barang kosong.`);
      continue;
    }

    const warehouseCode = WAREHOUSE_CODE_MAP[idGudang];
    if (!warehouseCode) {
      validationErrors.push(`Baris ${lineNumber}: id_gudang "${idGudang}" tidak dikenal (harus 1, 2, atau 3).`);
      continue;
    }

    if (!letakRak) {
      validationErrors.push(`Baris ${lineNumber}: letak_rak kosong untuk ${kodeBarang} (gudang ${idGudang}).`);
      continue;
    }

    if (letakRak.length > MAX_RACK_LENGTH) {
      validationErrors.push(
        `Baris ${lineNumber}: letak_rak "${letakRak}" melebihi ${MAX_RACK_LENGTH} karakter.`
      );
      continue;
    }

    const pairKey = `${kodeBarang}::${warehouseCode}`;
    if (seenPairs.has(pairKey)) {
      validationErrors.push(
        `Baris ${lineNumber}: duplikasi pasangan kode_barang "${kodeBarang}" dan id_gudang "${idGudang}".`
      );
      continue;
    }
    seenPairs.add(pairKey);

    parsedRows.push({
      lineNumber,
      kodeBarang,
      idGudang,
      warehouseCode,
      letakRak,
    });
  }

  return {
    totalDataRows: nonEmptyRows.length,
    parsedRows,
    validationErrors,
  };
}

/**
 * Memastikan kolom rack_location sudah tersedia di tabel public.stocks.
 */
async function ensureRackColumnExists(client) {
  const result = await client.query(
    `SELECT column_name, data_type, character_maximum_length
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'stocks'
       AND column_name = 'rack_location'
     LIMIT 1`
  );

  if (result.rows.length === 0) {
    throw new Error('Kolom public.stocks.rack_location belum ditemukan di database.');
  }
}

/**
 * Menjalankan proses backfill rack_location secara idempoten dalam satu transaksi database.
 */
async function backfillRackLocations({ csvPath, dryRun = false }) {
  const { totalDataRows, parsedRows, validationErrors } = parseStockCsv(csvPath);

  if (validationErrors.length > 0) {
    const preview = validationErrors.slice(0, 10).join('\n  - ');
    throw new Error(
      `Validasi CSV gagal (${validationErrors.length} error):\n  - ${preview}`
    );
  }

  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await ensureRackColumnExists(client);

    const targetWarehouseCodes = Object.values(WAREHOUSE_CODE_MAP);
    const warehouseResult = await client.query(
      `SELECT id, code, name
       FROM warehouses
       WHERE code = ANY($1::text[])`,
      [targetWarehouseCodes]
    );
    const warehouseByCode = new Map(warehouseResult.rows.map((w) => [w.code, w]));

    const uniqueProductCodes = [...new Set(parsedRows.map((r) => r.kodeBarang))];
    const productResult = await client.query(
      `SELECT id, code, deleted_at
       FROM products
       WHERE code = ANY($1::text[])`,
      [uniqueProductCodes]
    );
    const productByCode = new Map(productResult.rows.map((p) => [p.code, p]));

    const stockResult = await client.query(
      `SELECT product_id, warehouse_id, rack_location
       FROM stocks
       WHERE product_id = ANY($1::uuid[])
         AND warehouse_id = ANY($2::uuid[])`,
      [
        productResult.rows.map((p) => p.id),
        warehouseResult.rows.map((w) => w.id),
      ]
    );
    const stockByPair = new Map(
      stockResult.rows.map((s) => [`${s.product_id}::${s.warehouse_id}`, s])
    );

    const unmatchedProducts = [];
    const unmatchedWarehouses = [];
    const unmatchedStocks = [];
    const matchedPayloads = [];
    let alreadySyncedCount = 0;

    for (const item of parsedRows) {
      const product = productByCode.get(item.kodeBarang);
      if (!product) {
        unmatchedProducts.push(item);
        continue;
      }

      const warehouse = warehouseByCode.get(item.warehouseCode);
      if (!warehouse) {
        unmatchedWarehouses.push(item);
        continue;
      }

      const existingStock = stockByPair.get(`${product.id}::${warehouse.id}`);
      if (!existingStock) {
        unmatchedStocks.push(item);
        continue;
      }

      if (existingStock.rack_location === item.letakRak) {
        alreadySyncedCount += 1;
        continue;
      }

      matchedPayloads.push({
        product_id: product.id,
        warehouse_id: warehouse.id,
        rack_location: item.letakRak,
      });
    }

    await client.query('BEGIN');
    transactionStarted = true;

    let updatedCount = 0;

    if (matchedPayloads.length > 0) {
      const updateResult = await client.query(
        `UPDATE stocks AS s
         SET rack_location = v.rack_location
         FROM jsonb_to_recordset($1::jsonb)
           AS v(product_id uuid, warehouse_id uuid, rack_location varchar(30))
         WHERE s.product_id = v.product_id
           AND s.warehouse_id = v.warehouse_id
           AND s.rack_location IS DISTINCT FROM v.rack_location`,
        [JSON.stringify(matchedPayloads)]
      );
      updatedCount = updateResult.rowCount;
    }

    if (dryRun) {
      await client.query('ROLLBACK');
      transactionStarted = false;
    } else {
      await client.query('COMMIT');
      transactionStarted = false;
    }

    const totalMatchedStocks =
      parsedRows.length -
      unmatchedProducts.length -
      unmatchedWarehouses.length -
      unmatchedStocks.length;

    const totalUnmatched =
      unmatchedProducts.length + unmatchedWarehouses.length + unmatchedStocks.length;

    console.log('=== LAPORAN BACKFILL RACK_LOCATION ===');
    console.log(`Mode                       : ${dryRun ? 'DRY-RUN (ROLLBACK)' : 'COMMIT'}`);
    console.log(`File CSV                   : ${csvPath}`);
    console.log(`Total baris data CSV       : ${totalDataRows}`);
    console.log(`Baris valid diproses       : ${parsedRows.length}`);
    console.log(`Cocok di tabel stocks      : ${totalMatchedStocks}`);
    console.log(`Berhasil diperbarui        : ${updatedCount}`);
    console.log(`Sudah sesuai (idempotent)  : ${alreadySyncedCount}`);
    console.log(`Total tidak cocok          : ${totalUnmatched}`);
    console.log(`  - Produk tidak ditemukan : ${unmatchedProducts.length}`);
    console.log(`  - Gudang tidak ditemukan : ${unmatchedWarehouses.length}`);
    console.log(`  - Baris stocks belum ada : ${unmatchedStocks.length}`);

    if (totalUnmatched > 0) {
      console.log('\nDetail baris tidak cocok (maksimal 20 baris pertama):');
      const samples = [
        ...unmatchedProducts.map((x) => `Baris ${x.lineNumber}: produk ${x.kodeBarang} tidak ditemukan`),
        ...unmatchedWarehouses.map((x) => `Baris ${x.lineNumber}: gudang ${x.idGudang} (${x.warehouseCode}) tidak ditemukan`),
        ...unmatchedStocks.map((x) => `Baris ${x.lineNumber}: stok (${x.kodeBarang}, ${x.warehouseCode}) belum ada di tabel stocks`),
      ];
      samples.slice(0, 20).forEach((msg) => console.log(`  - ${msg}`));
    }
  } catch (err) {
    if (transactionStarted) {
      await client.query('ROLLBACK');
    }
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

function parseCliArgs(argv) {
  const args = argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const pathArg = args.find((arg) => !arg.startsWith('--'));
  return {
    csvPath: pathArg ? path.resolve(pathArg) : DEFAULT_CSV_PATH,
    dryRun,
  };
}

if (require.main === module) {
  const options = parseCliArgs(process.argv);
  backfillRackLocations(options).catch((error) => {
    console.error('Backfill gagal:', error.message);
    process.exit(1);
  });
}

module.exports = {
  parseStockCsv,
  backfillRackLocations,
};
