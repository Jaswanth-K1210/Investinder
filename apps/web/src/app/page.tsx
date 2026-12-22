import { guestApi } from '@/api';

export const dynamic = 'force-dynamic';

async function apiStatus(): Promise<string> {
  try {
    return (await guestApi().health()).status === 'ok' ? 'API is up' : 'API is down';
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
