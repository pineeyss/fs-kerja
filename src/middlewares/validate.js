const validate = (schema, property = 'body') => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[property], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const errors = error.details.map((detail) => ({
        field: detail.path.join('.') || detail.context?.key || 'unknown',
        message: detail.message.replace(/"/g, ''),
      }));

      return res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Data request tidak valid',
        errors,
      });
    }

    req[property] = value;
    return next();
  };
};

module.exports = validate;
