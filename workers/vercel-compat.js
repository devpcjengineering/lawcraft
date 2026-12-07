// ตัวแปลงให้ฟังก์ชันสไตล์ Vercel (api/*.js: handler(req, res)) รันบน Cloudflare Workers ได้โดยไม่แก้โค้ดเดิม
// req: { method, url (พาธ+query), headers (ตัวพิมพ์เล็ก), body (JSON ที่แปลงแล้ว) } · res: statusCode / setHeader / status().json()/send()/end()
export async function runNodeHandler(handler, request, { urlOverride } = {}) {
  const url = new URL(request.url);
  const headers = {};
  for (const [k, v] of request.headers) headers[k.toLowerCase()] = v;
  let body;
  const ct = headers['content-type'] || '';
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    const text = await request.text();
    if (/json/i.test(ct)) { try { body = text ? JSON.parse(text) : {}; } catch { body = undefined; } }
    else body = text;
    if (body === undefined) body = null;
  }
  const req = {
    method: request.method,
    url: urlOverride || (url.pathname + url.search),
    headers,
    body: body && typeof body === 'object' ? body : undefined,
    on(ev, cb) { if (ev === 'end') queueMicrotask(cb); return req; },
    destroy() {},
  };
  return new Promise((resolve, reject) => {
    const h = new Headers();
    let done = false;
    const res = {
      statusCode: 200,
      setHeader(k, v) { h.set(k, String(v)); return res; },
      getHeader(k) { return h.get(k) ?? undefined; },
      removeHeader(k) { h.delete(k); return res; },
      status(n) { res.statusCode = n; return res; },
      writeHead(n, hs) { res.statusCode = n; for (const [k, v] of Object.entries(hs || {})) h.set(k, String(v)); return res; },
      json(obj) { if (!h.has('Content-Type')) h.set('Content-Type', 'application/json; charset=utf-8'); return res.end(JSON.stringify(obj)); },
      send(data) {
        if (data && typeof data === 'object' && !(data instanceof Uint8Array) && !(data instanceof ArrayBuffer)) return res.json(data);
        return res.end(data);
      },
      end(data) {
        if (done) return res;
        done = true;
        const noBody = request.method === 'HEAD' || res.statusCode === 204 || res.statusCode === 304 || (res.statusCode >= 300 && res.statusCode < 400 && !data);
        h.delete('content-length');
        resolve(new Response(noBody ? null : (data ?? null), { status: res.statusCode, headers: h }));
        return res;
      },
    };
    Promise.resolve(handler(req, res)).then(() => { if (!done) res.end(); }, reject);
  });
}
