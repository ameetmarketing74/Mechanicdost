import { API, callerHeaders, sessionToken } from '@/lib/session';

/** Sends the CRM's calls to the API with the sign-in kept in a cookie that page scripts cannot read. */
async function forward(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const token = await sessionToken();
  if (!token) return Response.json({ error: 'signed_out' }, { status: 401 });
  const { path } = await params;
  const type = request.headers.get('content-type');
  try {
    const response = await fetch(`${API}/v1/${path.map(encodeURIComponent).join('/')}${new URL(request.url).search}`, {
      method: request.method, cache: 'no-store',
      headers: { ...callerHeaders(request), authorization: `Bearer ${token}`, ...(type && { 'content-type': type }) },
      body: request.method === 'GET' ? undefined : await request.arrayBuffer(),
    });
    const headers = new Headers();
    for (const name of ['content-type', 'cache-control', 'x-content-type-options']) if (response.headers.get(name)) headers.set(name, response.headers.get(name)!);
    return new Response(response.body, { status: response.status, headers });
  } catch {
    return Response.json({ error: 'offline' }, { status: 502 });
  }
}
export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };
