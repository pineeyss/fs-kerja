
const aiClientService = require('../services/ai-client.service');
const aiDataService = require('../services/ai-data.service');
const pool = require('../config/db');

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

    // Tahap 3: Mengirim pertanyaan dan data ke layanan GenAI.
    const aiResponse = await aiClientService.askAI({
      question,
      intent,
      data,
    });

    if (!aiResponse.answer) {
      throw new Error('Layanan AI tidak memberikan jawaban');
    }

    // Simpan riwayat penggunaan AI.
    await pool.query(
      `INSERT INTO ai_inference_logs
       (user_id, question, intent, score, answer)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        userId,
        question,
        intent,
        confidence,
        aiResponse.answer,
      ]
    );

    return res.status(200).json({
      success: true,
      message: 'Pertanyaan AI berhasil diproses',
      data: {
        question,
        intent: aiResponse.intent || intent,
        confidence,
        answer: aiResponse.answer,
        source: aiResponse.source || 'fallback',
        notice: aiResponse.notice || null,
        notice_code: aiResponse.notice_code || null,
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  askAI,
};
