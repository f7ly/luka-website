// Screens look again every few seconds, and nearly always nothing has changed. The phone says which answer it has
// (x-have, the mark that came with it): the same one again is told in a word instead of sent whole.
const markOf = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('');

export async function sameOrWhole(request, path, answer) {
  const have = request.headers.get('x-have');
  if (!have || request.method !== 'GET' || answer?.status !== 200 || path === '/api/app/catalog' || !/json/.test(answer.headers.get('content-type') || '')) return answer;
  const text = await answer.text(); const mark = await markOf(text);
  const headers = new Headers(answer.headers); headers.delete('content-length'); headers.set('x-mark', mark);
  if (have === mark) { headers.set('x-same', '1'); return new Response('{"same":true}', { status: 200, headers }); }
  return new Response(text, { status: 200, headers });
}
