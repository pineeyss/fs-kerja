const readline = require('readline');
const bcrypt = require('bcryptjs');
const pool = require('../src/config/db');

// Helper untuk mengatur raw mode hanya ketika ada perubahan status
const setTerminalRawMode = (enabled) => {
  if (process.stdin.isTTY && typeof process.stdin.setRawMode === 'function') {
    if (Boolean(process.stdin.isRaw) !== Boolean(enabled)) {
      process.stdin.setRawMode(enabled);
    }
  }
};

const restoreTerminal = () => {
  setTerminalRawMode(false);
};

process.on('SIGINT', () => {
  restoreTerminal();
  process.stdout.write('\n');
  process.exit(130);
});

process.on('exit', restoreTerminal);

const ask = (rl, promptText) => {
  return new Promise((resolve) => {
    rl.question(promptText, (answer) => {
      resolve(answer.trim());
    });
  });
};

const askPassword = (promptText) => {
  return new Promise((resolve) => {
    process.stdout.write(promptText);

    if (!process.stdin.isTTY) {
      const rlFallback = readline.createInterface({ input: process.stdin });
      rlFallback.once('line', (line) => {
        rlFallback.close();
        resolve(line);
      });
      return;
    }

    let password = '';
    const wasRaw = Boolean(process.stdin.isRaw);

    // Aktifkan raw mode hanya jika belum aktif
    setTerminalRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');

    let cleanedUp = false;
    const cleanup = () => {
      if (cleanedUp) return;
      cleanedUp = true;
      process.stdin.removeListener('data', onData);
      setTerminalRawMode(wasRaw);
      process.stdin.pause();
    };

    const onData = (chunk) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n' || char === '\u0004') {
          // Tombol Enter ditekan
          cleanup();
          process.stdout.write('\n');
          resolve(password);
          return;
        } else if (char === '\u0003') {
          // Tombol Ctrl+C ditekan
          cleanup();
          process.stdout.write('\n');
          process.exit(130);
        } else if (char === '\u007f' || char === '\b') {
          // Tombol Backspace
          if (password.length > 0) {
            password = password.slice(0, -1);
          }
        } else {
          // Karakter reguler (termasuk spasi)
          password += char;
        }
      }
    };

    process.stdin.on('data', onData);
  });
};

const createOwner = async () => {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    console.log('=== Pembuatan Akun Owner Awal AkutuStocks ===\n');

    const name = await ask(rl, 'Masukkan Nama Owner      : ');
    const email = await ask(rl, 'Masukkan Email Owner     : ');
    rl.close();

    const password = await askPassword('Masukkan Password        : ');

    if (!name || !email || !password) {
      console.error('\nError: Nama, email, dan password tidak boleh kosong.');
      return;
    }

    console.log('\nMemeriksa data di database...');

    // 1. Cek apakah email sudah terdaftar
    const checkQuery = 'SELECT id FROM public.users WHERE email = $1 LIMIT 1';
    const existing = await pool.query(checkQuery, [email]);

    if (existing.rows.length > 0) {
      console.log(`\nPeringatan: Akun dengan email "${email}" sudah terdaftar di database. Proses dibatalkan.`);
      return;
    }

    // 2. Hash password menggunakan bcrypt dengan salt rounds 10
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(password, saltRounds);

    // 3. Simpan data owner ke tabel public.users
    const insertQuery = `
      INSERT INTO public.users (name, email, password_hash, role, is_active)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, name, email, role, is_active
    `;
    const values = [name, email, passwordHash, 'owner', true];

    const result = await pool.query(insertQuery, values);
    const owner = result.rows[0];

    console.log('\nBerhasil! Akun Owner berhasil dibuat:');
    console.log({
      id: owner.id,
      name: owner.name,
      email: owner.email,
      role: owner.role,
      is_active: owner.is_active,
    });
  } catch (error) {
    console.error('\nTerjadi kesalahan saat membuat akun owner:', error.message);
  } finally {
    restoreTerminal();
    await pool.end();
  }
};

createOwner();
