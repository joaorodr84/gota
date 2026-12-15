export class HttpError extends Error {
  constructor(status, code, extra, headers) {
    super(code);
    Object.assign(this, { status, code, extra, headers });
  }
}

export async function readBody(request, limit) {
  // Said up front: refused before a byte of a 2 GB upload is read. A lying header is caught below.
  if (Number(request.headers['content-length']) > limit) throw new HttpError(413, 'too_large');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function readJson(request, limit = 100_000) {
  if (!String(request.headers['content-type']).startsWith('application/json')) {
    throw new HttpError(415, 'expected_json');
  }
  try {
    const value = JSON.parse((await readBody(request, limit)).toString('utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch (error) {
    if (error instanceof HttpError) throw error;
  }
  throw new HttpError(400, 'bad_json');
}

export function send(response, status, body, headers = {}) {
  const isJson = body !== undefined && !Buffer.isBuffer(body);
  response.writeHead(status, {
    ...(isJson && { 'content-type': 'application/json; charset=utf-8' }),
    'cache-control': 'no-store',
    ...headers,
  });
  response.end(isJson ? JSON.stringify(body) : body);
}
