let getToken: (() => Promise<string>) | undefined;

export async function initialize() {
  const { demo } = await request<{ demo: boolean }>('/mode');
  if (!demo) {
    const { app, authentication } = await import('@microsoft/teams-js');
    await app.initialize();
    getToken = () => authentication.getAuthToken();
  }
  return demo;
}

export async function response(path: string, method = 'GET', body?: unknown) {
  const headers = new Headers();
  if (getToken) headers.set('Authorization', 'Bearer ' + await getToken());
  if (body) headers.set('Content-Type', 'application/json');
  const res = await fetch('/api' + path, { method, headers, body: JSON.stringify(body) });
  if (!res.ok) {
    const message = await res.json().catch(() => ({}));
    throw new Error(message.error || 'Request failed. Please try again.');
  }
  return res;
}

export async function request<T>(path: string, method?: string, body?: unknown): Promise<T> {
  return (await response(path, method, body)).json();
}
