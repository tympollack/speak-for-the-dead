import {
  createAnalyticsClient,
  type AnalyticsClient,
  type AnalyticsEventName,
  type AnalyticsPayload,
} from '@digitalcanopy/analytics';

let singletonClient: AnalyticsClient | null = null;

export function getAnalyticsClient(): AnalyticsClient {
  if (singletonClient) return singletonClient;

  const endpoint = process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT?.trim();
  singletonClient = createAnalyticsClient({
    appId: 'speak-for-the-dead',
    endpoint: endpoint || undefined,
    enabled: Boolean(endpoint),
  });

  return singletonClient;
}

export function trackSftdEvent(
  name: AnalyticsEventName,
  payload?: AnalyticsPayload,
  path?: string,
): boolean {
  return getAnalyticsClient().track(name, payload, path);
}
