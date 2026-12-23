// Contract reconstructed statically from the authorized, deployed QA Worker.
// No credentials, URLs to other origins, uploads, or automatic API calls.
export const QA_BOOK_ID = 'sample:2';
export const QA_HOST = 'brick-bookhaven-audiolibros-qa.brick-ai-os.workers.dev';
const ROOT = '/__bookhaven/audio/' + encodeURIComponent(QA_BOOK_ID);
const ordinal = (n) => {
  if (!Number.isSafeInteger(n) || n < 1) throw new TypeError('Ordinals must be positive integers.');
  return n;
};

export function createQAClient({ transport, location = globalThis.location } = {}) {
  const synthetic = transport !== undefined;
  if (synthetic && typeof transport !== 'function') throw new TypeError('Invalid transport.');
  if (!synthetic && (location?.protocol !== 'https:' || location?.hostname !== QA_HOST || location?.port)) {
    throw new Error('QA_NOT_SAME_ORIGIN');
  }
  const fetcher = synthetic ? transport : globalThis.fetch.bind(globalThis);
  async function call(suffix, method, signal, payload) {
    const init = { method, mode: 'same-origin', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal };
    if (payload !== undefined) {
      init.headers = { 'Content-Type': 'application/json' };
      init.body = JSON.stringify(payload);
    }
    const result = await fetcher(ROOT + suffix, init);
    if (!result.ok) {
      let code = 'QA_HTTP_ERROR';
      try {
        const body = await result.json();
        if (typeof body?.error === 'string' && /^[A-Z_]{2,48}$/.test(body.error)) code = body.error;
      } catch { /* do not expose returned HTML/body */ }
      throw Object.assign(new Error(code), { status: result.status });
    }
    if (!result.headers.get('content-type')?.includes('application/json')) throw new Error('QA_UNEXPECTED_CONTENT');
    return result.json();
  }
  return Object.freeze({
    mode: synthetic ? 'synthetic' : 'authorized-same-origin',
    status: ({ signal } = {}) => call('/status', 'GET', signal),
    request: ({ signal } = {}) => call('/request', 'POST', signal),
    index: (ch, { signal } = {}) => call('/index/' + ordinal(ch), 'GET', signal),
    block: (ch, blk, { signal } = {}) => call('/block/' + ordinal(ch) + '/' + ordinal(blk), 'GET', signal),
    progress: ({ signal } = {}) => call('/progress', 'GET', signal),
    saveProgress: ({ chapter, block, paragraph, revision }, { signal } = {}) => {
      if (typeof revision !== 'string' || !/^\d{1,18}$/.test(revision)) throw new TypeError('Invalid revision.');
      return call('/progress', 'PUT', signal, { chapter: ordinal(chapter), block: ordinal(block), paragraph: ordinal(paragraph), revision });
    },
  });
}
