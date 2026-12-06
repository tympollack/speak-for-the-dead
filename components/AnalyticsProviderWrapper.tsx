'use client';

import { useEffect, useMemo } from 'react';
import { usePathname } from 'next/navigation';
import {
  AnalyticsProvider,
  useAnalyticsPageview,
} from '@digitalcanopy/analytics/react';
import { getAnalyticsClient } from '@/lib/analytics';

function RoutePageviewTracker() {
  const pathname = usePathname() || '/';
  useAnalyticsPageview(pathname);
  return null;
}

export default function AnalyticsProviderWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  const client = useMemo(() => getAnalyticsClient(), []);

  useEffect(() => {
    return () => {
      void client.flush();
    };
  }, [client]);

  return (
    <AnalyticsProvider appId="speak-for-the-dead" client={client}>
      <RoutePageviewTracker />
      {children}
    </AnalyticsProvider>
  );
}
