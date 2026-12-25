export class TimeoutError extends Error {
  name = 'TimeoutError';
}

/** Reject with a TimeoutError when the promise takes longer than `ms`. */
export function withTimeout(promise, ms, message) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(message)), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}
