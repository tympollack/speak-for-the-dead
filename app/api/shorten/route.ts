import { NextRequest, NextResponse } from 'next/server';
import { LinksClient, sanitizeUrl } from '@digitalcanopy/links';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getRequestOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0].trim();
  const host = forwardedHost || request.headers.get('host') || request.nextUrl.host;
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  const proto = forwardedProto || request.nextUrl.protocol.replace(/:$/, '');
  if (host) return `${proto}://${host}`;
  return (process.env.NEXT_PUBLIC_APP_URL || 'https://speak.sunshade.icu').replace(/\/+$/, '');
}

export async function POST(request: NextRequest) {
  let body: { storyId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const storyId = typeof body?.storyId === 'string' ? body.storyId.trim() : '';
  if (!UUID_REGEX.test(storyId)) {
    return NextResponse.json({ error: 'Invalid storyId' }, { status: 400 });
  }

  const origin = getRequestOrigin(request);
  const destination = sanitizeUrl(`${origin}/story/${storyId}`);

  const apiKey = process.env.LINKS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ shortUrl: destination, shortened: false });
  }

  const client = new LinksClient({
    baseUrl: process.env.LINKS_URL || 'https://links.sunshade.icu',
    apiKey,
    enableFallback: true,
    timeoutMs: 2500,
  });

  const result = await client.shortenUrl({
    destination,
    channel: 'share',
    campaign: 'sftd-story',
    metadata: { story_id: storyId },
  });

  return NextResponse.json({
    shortUrl: result.shortUrl || destination,
    shortened: Boolean(result.shortUrl && result.shortUrl !== destination),
  });
}
