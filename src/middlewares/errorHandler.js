const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const statusCode = err.statusCode || 500;
  const isClientError = statusCode >= 400 && statusCode < 500;

  const message = isClientError
    ? err.message || 'Terjadi kesalahan pada permintaan'
    : 'Terjadi kesalahan pada server';

  res.status(statusCode).json({
    status: 'error',
    message,
  });
};

module.exports = errorHandler;
