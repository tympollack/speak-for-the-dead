import { sanitizeUrl } from '@digitalcanopy/links';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function buildShareUrl(destinationUrl: string, storyId: string): Promise<string> {
  const cleanUrl = sanitizeUrl(destinationUrl);
  if (!cleanUrl) return destinationUrl;
  if (!UUID_REGEX.test(storyId)) return cleanUrl;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);

  try {
    const res = await fetch('/api/shorten', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storyId }),
      signal: controller.signal,
    });
    if (!res.ok) return cleanUrl;
    const data = (await res.json()) as { shortUrl?: string };
    return data.shortUrl ? sanitizeUrl(data.shortUrl) || cleanUrl : cleanUrl;
  } catch {
    return cleanUrl;
  } finally {
    clearTimeout(timer);
  }
}

export { sanitizeUrl };
