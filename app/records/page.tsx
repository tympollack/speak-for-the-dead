import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import RecordsExplorer, { type UnifiedRecordRow } from '@/components/records/RecordsExplorer';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Browse Records | Speak for the Dead',
  description:
    'Searchable, filterable, and accessible index of federal regulatory incidents and community stories.',
};

export default async function RecordsPage() {
  let initialRows: UnifiedRecordRow[] = [];
  let initialTotal = 0;
  let totalFallenCount = 0;
  let totalSparedCount = 0;

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const supabase = await createClient();

    const [fallenRes, sparedRes, poolRes] = await Promise.all([
      supabase
        .from('unified_globe_skeleton')
        .select('*', { count: 'exact', head: true })
        .eq('outcome_type', 0),
      supabase
        .from('unified_globe_skeleton')
        .select('*', { count: 'exact', head: true })
        .eq('outcome_type', 1),
      supabase
        .from('unified_stories_pool')
        .select('id, pull_quote, verification_tier, created_at, agency_codes', {
          count: 'exact',
        })
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(0, 49),
    ]);

    if (fallenRes.error) {
      console.error('Failed to fetch fallen count:', fallenRes.error.message);
    }
    if (sparedRes.error) {
      console.error('Failed to fetch spared count:', sparedRes.error.message);
    }
    if (poolRes.error) {
      console.error('Failed to fetch records:', poolRes.error.message);
    }

    totalFallenCount = fallenRes.count ?? 0;
    totalSparedCount = sparedRes.count ?? 0;
    initialRows = (poolRes.data ?? []) as UnifiedRecordRow[];
    initialTotal = poolRes.count ?? initialRows.length;
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(160deg, #0A0A0F 0%, #0F0F17 100%)',
        padding: '24px 20px 64px',
      }}
    >
      <div style={{ maxWidth: '1040px', margin: '0 auto' }}>
        <nav
          aria-label="Primary"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '28px',
          }}
        >
          <Link
            href="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              minHeight: '36px',
              color: 'rgba(255, 255, 255, 0.78)',
              textDecoration: 'none',
              fontSize: '0.875rem',
              letterSpacing: '0.04em',
            }}
          >
            ← Back to Truth Globe
          </Link>
          <Link
            href="/submit"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '36px',
              padding: '6px 16px',
              borderRadius: '9999px',
              border: '1px solid rgba(255, 107, 53, 0.5)',
              color: '#FF8C5A',
              textDecoration: 'none',
              fontSize: '0.825rem',
              fontWeight: 600,
            }}
          >
            Add Your Story
          </Link>
        </nav>

        <main>
          <header style={{ marginBottom: '24px' }}>
            <h1
              style={{
                fontSize: 'clamp(1.5rem, 3vw, 2.1rem)',
                fontWeight: 700,
                color: '#F0EEE9',
                marginBottom: '8px',
              }}
            >
              Regulatory Incident &amp; Story Archive
            </h1>
            <p
              style={{
                color: 'rgba(255, 255, 255, 0.72)',
                fontSize: '0.95rem',
                maxWidth: '720px',
              }}
            >
              Search, filter across agencies, and open any documented incident or community testimony
              in an accessible tabular view.
            </p>
          </header>

          <RecordsExplorer
            initialRows={initialRows}
            initialTotal={initialTotal}
            totalFallenCount={totalFallenCount}
            totalSparedCount={totalSparedCount}
          />
        </main>
      </div>
    </div>
  );
}
