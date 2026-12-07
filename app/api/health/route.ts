import { createHealthRouteHandler } from '@digitalcanopy/health';

export const GET = createHealthRouteHandler({
  appId: 'speak-for-the-dead',
  displayName: 'Speak for the Dead',
});
