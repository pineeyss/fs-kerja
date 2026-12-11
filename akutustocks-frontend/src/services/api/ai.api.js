
import { api } from "./client";

/**
 * Mengirim pertanyaan pengguna ke layanan AI melalui backend AkutuStocks.
 * Token autentikasi otomatis disertakan oleh interceptor Axios.
 */
export async function askAI(question) {
  const response = await api.post(
    "/ai/ask",
    {
      question: question.trim(),
    },
    {
      timeout: 35000,
    }
  );

  return response.data.data;
}
