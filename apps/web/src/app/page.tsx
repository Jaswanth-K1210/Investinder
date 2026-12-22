import { createHttpClient } from '@investinder/api-client';

export const dynamic = 'force-dynamic';

async function apiStatus(): Promise<string> {
  try {
    const client = createHttpClient({ baseUrl: process.env.API_URL ?? 'http://localhost:4000' });
    return (await client.health()).status === 'ok' ? 'API is up' : 'API is down';
  } catch {
    return 'API is not reachable';
  }
}

export default async function Home() {
  return (
    <main>
      <h1>Investinder</h1>
      <p role="status">{await apiStatus()}</p>
    </main>
  );
}
