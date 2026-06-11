const BACKOFF_MS = [50, 150, 450, 900, 1500];
const MAX_ATTEMPTS = 50;
const TRANSIENT_CODES = [112, 251, 24];

export const retryTransaction = async (txFn) => {
  let lastError;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    try {
      return await txFn(attempt); // pass attempt number so txFn can create a fresh session
    } catch (err) {
      lastError = err;

      const isTransient =
        TRANSIENT_CODES.includes(err.code) ||
        err.errorLabels?.includes('TransientTransactionError') ||
        err.errorLabels?.includes('UnknownTransactionCommitResult');

      if (!isTransient) throw err;

      if (attempt < MAX_ATTEMPTS - 1) {
        const jitter = Math.floor(Math.random() * 100) 
        // ← connection is released by txFn before this point (see controller fix below)
        await new Promise(r => setTimeout(r, BACKOFF_MS[attempt] + jitter));
      }
    }
  }

  throw lastError;
};
