export const validate = (schema) => {
  return (req, res, next) => {
    // Determine which validation schema and target to use
    const bodySchema = schema.body || schema;
    const paramsSchema = schema.params;
    const target = paramsSchema ? 'params' : 'body';
    const validationSchema = paramsSchema || bodySchema;

    // Validate based on target
    const dataToValidate = target === 'params' ? req.params : req.body;
    const { error, value } = validationSchema.validate(dataToValidate, {
      stripUnknown: true,
    });

    if (error) {
      return res.status(400).json({
        success: false,
        error: 'VALIDATION_ERROR',
        message: error.details[0].message,
      });
    }

    // Update the request with validated data
    if (target === 'params') {
      req.params = value;
    } else {
      req.body = value;
    }
    next();
  };
};