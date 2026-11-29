require('dotenv').config();
const app = require('./app');
const { runStockCheckReminders } = require('./services/stock-check-reminder.service');

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  runStockCheckReminders().catch(err => console.error('Gagal menjalankan pengingat stok:', err));
  setInterval(() => {
    runStockCheckReminders().catch(err => console.error('Gagal menjalankan pengingat stok:', err));
  }, 24 * 60 * 60 * 1000);
  console.log(`Server berjalan di http://localhost:${PORT}`);
});
