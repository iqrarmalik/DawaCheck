// Wraps async route handlers so rejected promises reach Express's error handler.
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
