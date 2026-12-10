
const express = require('express');
const cors = require('cors');
const errorHandler = require('./middlewares/errorHandler');

const authRoutes = require('./routes/auth.routes');
const userRoutes = require('./routes/user.routes');
const productRoutes = require('./routes/product.routes');
const warehouseRoutes = require('./routes/warehouse.routes');
const inventoryRoutes = require('./routes/inventory.routes');
const stockTransactionRoutes = require('./routes/stock-transaction.routes');
const activityReviewRoutes = require('./routes/activity-review.routes');
const stockCountRoutes = require('./routes/stock-count.routes');
const stockCountReviewRoutes = require('./routes/stock-count-review.routes');
const notificationRoutes = require('./routes/notification.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const importRoutes = require('./routes/import.routes');
const aiRoutes = require('./routes/ai.routes');
const reportRoutes = require('./routes/report.routes');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/v1/health', (req, res) => {
  res.json({
    success: true,
    message: 'AkutuStocks API berjalan',
    data: { time: new Date().toISOString() },
  });
});

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/warehouses', warehouseRoutes);
app.use('/api/v1/inventory', inventoryRoutes);
app.use('/api/v1/stock-transactions', stockTransactionRoutes);
app.use('/api/v1/activity-reviews', activityReviewRoutes);
app.use('/api/v1/stock-counts', stockCountRoutes);
app.use('/api/v1/stock-counts', stockCountReviewRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/imports', importRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/v1/reports', reportRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    code: 'NOT_FOUND',
    message: 'Endpoint tidak ditemukan',
  });
});

app.use(errorHandler);

module.exports = app;
