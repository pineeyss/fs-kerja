
const aiClientService = require('../services/ai-client.service');
const aiDataService = require('../services/ai-data.service');
const pool = require('../config/db');

const STOCK_OPNAME_GUIDE = [
  'Tahapan stok opname di AkutuStocks:',
  '',
  '1. Staff memilih barang dan gudang yang akan diperiksa.',
  '2. Staff menghitung jumlah fisik barang dan memasukkan hasilnya ke sistem.',
  '3. Sistem membandingkan jumlah fisik dengan stok yang tercatat di database.',
  '4. Jika terdapat perbedaan, sistem membuat catatan selisih dengan status belum_dicek.',
  '5. Staff melakukan pemeriksaan atau penghitungan ulang dan mengisi jumlah hasil pemeriksaan ulang beserta catatan jika diperlukan.',
  '6. Setelah hasil pemeriksaan ulang dikirim, status menjadi menunggu_validasi.',
  '7. SPV memeriksa dan memvalidasi hasil pemeriksaan ulang.',
  '8. Setelah validasi berhasil, status selisih menjadi selesai dan Staff menerima notifikasi.',
  '',
  'Catatan penting:',
  '- Hasil hitung fisik tidak langsung mengubah stok sistem.',
  '- Proses validasi stok opname tidak otomatis melakukan penyesuaian jumlah stok.',
  '- Perubahan stok harus mengikuti proses transaksi penyesuaian yang berlaku di AkutuStocks.',
].join('\n');

const askAI = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const userRole = req.user.role;
    const question = req.body.question.trim();

    // Tahap 1: Mengenali maksud pertanyaan.
    const prediction = await aiClientService.predictIntent(question);

    const intent = prediction.intent;
    const confidence = Number(prediction.confidence);

    if (!intent || !Number.isFinite(confidence)) {
      throw new Error('Format respons prediksi AI tidak valid');
    }

    // Tahap 2: Mengambil data sesuai maksud dan hak akses pengguna.
    const data = await aiDataService.getAIData(
      intent,
      question,
      { id: userId, role: userRole }
    );

    let answer;
    let source;
    let notice = null;
    let notice_code = null;

    if (intent === 'prosedur_stok') {
      // Jawaban prosedur mengikuti PRD dan implementasi backend.
      answer = STOCK_OPNAME_GUIDE;
      source = 'panduan_akutustocks';
    } else {
      // Intent lainnya tetap menggunakan layanan GenAI eksternal.
      const aiResponse = await aiClientService.askAI({
        question,
        intent,
        data,
      });

      if (!aiResponse.answer) {
        throw new Error('Layanan AI tidak memberikan jawaban');
      }

      answer = aiResponse.answer;
      source = aiResponse.source || 'fallback';
      notice = aiResponse.notice || null;
      notice_code = aiResponse.notice_code || null;
    }

    // Simpan riwayat penggunaan AI.
    await pool.query(
      `INSERT INTO ai_inference_logs
       (user_id, question, intent, score, answer)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, question, intent, confidence, answer]
    );

    return res.status(200).json({
      success: true,
      message: 'Pertanyaan AI berhasil diproses',
      data: {
        question,
        intent,
        confidence,
        answer,
        source,
        notice,
        notice_code,
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  askAI,
};
