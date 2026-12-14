export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? 'server_error');
    this.status = status;
    this.body = body;
  }
}

let onSignedOut = () => {};
export const whenSignedOut = (handler) => (onSignedOut = handler);

export async function api(method, path, { json, file } = {}) {
  const headers = { 'x-gota': '1' };
  if (json) headers['content-type'] = 'application/json';
  if (file) {
    headers['content-type'] = 'application/pdf';
    headers['x-file-name'] = encodeURIComponent(file.name);
  }
  const response = await fetch(`/api${path}`, { method, headers, body: file ?? (json && JSON.stringify(json)) });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && path !== '/login') onSignedOut();
    throw new ApiError(response.status, body);
  }
  return body;
}
