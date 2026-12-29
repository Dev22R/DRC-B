/** Validate req.body, req.query, and req.params using Zod v4 schemas. */
export function validate({ body, query, params }) {
  return (req, _res, next) => {
    try {
      if (body) req.body = body.parse(req.body);
      if (query) req.validatedQuery = query.parse(req.query);
      if (params) req.validatedParams = params.parse(req.params);
      next();
    } catch (err) {
      next(err);
    }
  };
}
