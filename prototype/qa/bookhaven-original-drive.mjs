// Original Bookhaven protected Drive library; NOT the audiobook QA client.
export const ORIGINAL_LIBRARY_HOST = 'brick-bookhaven.brick-ai-os.workers.dev';
const ROOT = '/__bookhaven';
const validId = (v) => typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(v);
export function createOriginalDriveClient({ transport, location = globalThis.location } = {}) {
  const synthetic = transport !== undefined;
  if (synthetic && typeof transport !== 'function') throw new TypeError('Invalid transport.');
  if (!synthetic && (location?.protocol !== 'https:' || location?.hostname !== ORIGINAL_LIBRARY_HOST || location?.port)) {
    throw new Error('DRIVE_NOT_SAME_ORIGIN');
  }
  const fetcher = synthetic ? transport : globalThis.fetch.bind(globalThis);
  function pdfPath(id) {
    if (!validId(id)) throw new TypeError('Invalid opaque book identifier.');
    return ROOT + '/pdf/' + id;
  }
  async function read(path, { method = 'GET', signal, headers } = {}) {
    const res = await fetcher(path, { method, headers, signal, mode:'same-origin', credentials:'same-origin', redirect:'error', cache:'no-store' });
    if (!res.ok) throw Object.assign(new Error('DRIVE_READ_UNAVAILABLE'), { status: res.status });
    return res;
  }
  return Object.freeze({
    mode: synthetic ? 'synthetic' : 'authorized-same-origin',
    pdfPath,
    async catalog({ signal } = {}) {
      const r = await read(ROOT + '/catalog', { signal });
      if (!r.headers.get('content-type')?.includes('application/json')) throw new Error('DRIVE_UNEXPECTED_CONTENT');
      const json = await r.json();
      if (!Array.isArray(json?.books) || !json.books.every(b => b && validId(b.id) && typeof b.title === 'string' && typeof b.theme === 'string')) {
        throw new Error('DRIVE_INVALID_CATALOG');
      }
      return json.books.map(({ id, title, theme }) => ({ id, title, theme }));
    },
    async pdf(id, { range, head = false, signal } = {}) {
      if (range !== undefined && (typeof range !== 'string' || !/^bytes=(?:\d{1,15}-\d{0,15}|-\d{1,15})$/.test(range))) throw new TypeError('Invalid single byte range.');
      const headers = range === undefined ? undefined : { Range: range };
      const r = await read(pdfPath(id), { method: head ? 'HEAD' : 'GET', headers, signal });
      if (!r.headers.get('content-type')?.toLowerCase().startsWith('application/pdf') ||
          (r.status === 206 && !/^bytes \d+-\d+\/\d+$/.test(r.headers.get('content-range') || ''))) throw new Error('DRIVE_UNEXPECTED_CONTENT');
      return r;
    },
  });
}
