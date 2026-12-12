import type { ErrorRequestHandler, RequestHandler } from 'express';

/** A path no route answered. */
export const notFound: RequestHandler = (req, res) => {
  res.status(404).json({
    success: false,
    error: { code: 'NOT_FOUND', message: `No endpoint for ${req.method} ${req.path}.` },
    requestId: req.requestId,
  });
};

/** Messages for the errors raised before a route runs, mostly by the JSON body parser. */
const KNOWN: Record<string, { code: string; message: string }> = {
  'entity.parse.failed': { code: 'BODY_INVALID_JSON', message: 'The request body is not valid JSON.' },
  'entity.too.large': { code: 'BODY_TOO_LARGE', message: 'The request body is too large (limit 10 MB).' },
  'encoding.unsupported': { code: 'BODY_ENCODING_UNSUPPORTED', message: 'The request body uses an unsupported encoding.' },
};

/**
 * The last middleware: answers any error a route passed on or threw. A client error keeps
 * its status with a readable message; anything else is a 500 that names only the request
 * id, with the detail written to the log instead of the response.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  const raw = Number(err?.status ?? err?.statusCode);
  const status = raw >= 400 && raw < 600 ? raw : 500;
  const known = KNOWN[err?.type as string];

  if (status >= 500) {
    console.error(JSON.stringify({
      level: 'error',
      event: 'unhandled_error',
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      message: err instanceof Error ? err.message : String(err),
    }));
  }

  res.status(status).json({
    success: false,
    error: known ?? (status >= 500
      ? { code: 'INTERNAL_ERROR', message: 'Something went wrong on the server. Quote the request id if you report it.' }
      : { code: 'REQUEST_INVALID', message: err?.expose && err?.message ? err.message : 'The request could not be processed.' }),
    requestId: req.requestId,
  });
};
