const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const statusCode = err.statusCode || 500;
  const isClientError = statusCode >= 400 && statusCode < 500;

  if (!isClientError) {
    console.error(`[Server Error] ${req.method} ${req.originalUrl || req.url}`);
    console.error(`Message: ${err.message}`);
    console.error(err.stack);
  }

  const message = isClientError
    ? err.message || 'Terjadi kesalahan pada permintaan'
    : 'Terjadi kesalahan pada server';

  res.status(statusCode).json({
    status: 'error',
    message,
  });
};

module.exports = errorHandler;
