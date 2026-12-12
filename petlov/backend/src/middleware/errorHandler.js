const logger = require('../utils/logger');
const { AppError } = require('../utils/errors');

function notFound(req, res) {
  res.status(404).json({
    error: {
      code: 'not_found',
      message: 'That page or record could not be found.',
    },
  });
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
    return;
  }
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({
      error: { code: 'file_too_large', message: 'That file is larger than the allowed size.' },
    });
    return;
  }
  logger.error('Unhandled request error', {
    requestId: req.requestId,
    path: req.path,
    error: err && err.message,
  });
  res.status(500).json({
    error: {
      code: 'internal_error',
      message: 'Something went wrong. Please try again.',
    },
  });
}

module.exports = { notFound, errorHandler };
