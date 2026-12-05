import { LinksClient, sanitizeUrl } from '@digitalcanopy/links';

let defaultLinksClient: LinksClient | null = null;

export function getLinksClient(): LinksClient {
  if (defaultLinksClient) return defaultLinksClient;

  defaultLinksClient = new LinksClient({
    baseUrl: process.env.NEXT_PUBLIC_LINKS_URL || 'https://links.sunshade.icu',
    apiKey: process.env.NEXT_PUBLIC_LINKS_API_KEY,
    enableFallback: true,
    timeoutMs: 2500,
  });

  return defaultLinksClient;
}

export async function buildShareUrl(destinationUrl: string, storyId: string): Promise<string> {
  const cleanUrl = sanitizeUrl(destinationUrl);
  if (!cleanUrl) return destinationUrl;

  if (!process.env.NEXT_PUBLIC_LINKS_API_KEY) {
    return cleanUrl;
  }

  const result = await getLinksClient().shortenUrl({
    destination: cleanUrl,
    channel: 'share',
    campaign: 'sftd-story',
    metadata: { story_id: storyId },
  });

  return result.shortUrl || cleanUrl;
}

export { sanitizeUrl };
