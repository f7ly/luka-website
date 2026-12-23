/**
 * Talking to the Worker.
 *
 * `api()` sends JSON, times out after 20 seconds and throws an Error carrying the
 * server's message. Page reads are tied to the open page: when the owner moves to
 * another page, its unfinished requests are cancelled so a late answer can never
 * paint over the new page.
 */
import { t } from './i18n.js';

const TIMEOUT_MS = 20_000;
let pageController = new AbortController();

/** Called by the router whenever a new page starts loading. */
export function startPageRequests() {
  pageController.abort();
  pageController = new AbortController();
  return pageController.signal;
}

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * @param {string} path
 * @param {{method?: string, body?: object|FormData, background?: boolean}} options
 *   `background: true` keeps the request alive across page changes (polling).
 */
export async function api(path, { method = 'GET', body, background = false, timeout = TIMEOUT_MS } = {}) {
  const headers = new Headers();
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers.set('content-type', 'application/json');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), timeout);
  const pageSignal = method === 'GET' && !background ? pageController.signal : null;
  const cancel = () => controller.abort(new DOMException('page changed', 'AbortError'));
  pageSignal?.addEventListener('abort', cancel, { once: true });

  try {
    const response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = [data.error, data.detail, data.message].filter(Boolean).join(' — ')
        || t('The server returned an error ({status}). Try again.', { status: response.status });
      throw new ApiError(message, response.status);
    }
    return data;
  } catch (error) {
    if (controller.signal.aborted) {
      const reason = controller.signal.reason;
      if (reason?.name === 'AbortError') throw reason; // page changed: callers ignore it
      throw new ApiError(t('The server took too long to answer. Try again.'), 0);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    pageSignal?.removeEventListener('abort', cancel);
  }
}

/**
 * Upload one file to storage with progress (0–1).
 * Resolves with the Worker's answer: { url, key, name, size }.
 */
export function uploadFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const data = new FormData();
    data.append('file', file, file.name);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/upload');
    xhr.withCredentials = true;
    xhr.timeout = 15 * 60 * 1000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
    };
    xhr.onload = () => {
      let result = {};
      try { result = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300 && result.url) resolve(result);
      else reject(new ApiError(result.error || t('Upload failed ({status}).', { status: xhr.status }), xhr.status));
    };
    xhr.onerror = () => reject(new ApiError(t('The connection dropped during the upload.'), 0));
    xhr.ontimeout = () => reject(new ApiError(t('The upload took longer than 15 minutes.'), 0));
    xhr.send(data);
  });
}

/** Platform metadata (title + cover) for a Spotify / Apple Music / YouTube link. */
export async function previewLink(url) {
  const data = await api(`/api/media/preview?url=${encodeURIComponent(url)}`, { background: true });
  if (!data.ok) throw new ApiError(data.error || t('This link could not be read.'), 400);
  return data;
}
