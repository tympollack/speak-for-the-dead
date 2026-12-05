import type { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import GlobeSection from '@/components/globe/GlobeSection';
import AuthGateButton from '@/components/AuthGateButton';

export const metadata: Metadata = {
  title: 'Speak for the Dead',
  description:
    'Every story is an evidence point. Every cluster is a systemic failure. The human cost of regulatory rollback, in real time.',
};

const MAX_GLOBE_PARTICLES = 10000;
const MAX_FALLEN_SAMPLE = 5000;
const PAGE_SIZE = 1000;

interface SkeletonRow {
  id: string;
  outcome_type: number;
  is_anchor: boolean | null;
  agency_codes: string[] | null;
}

async function fetchOutcomePages(
  supabase: Awaited<ReturnType<typeof createClient>>,
  outcomeType: 0 | 1,
  targetCount: number,
): Promise<SkeletonRow[]> {
  if (targetCount <= 0) return [];

  const pages = Math.ceil(targetCount / PAGE_SIZE);
  const results = await Promise.all(
    Array.from({ length: pages }, (_, i) => {
      const from = i * PAGE_SIZE;
      const to = Math.min((i + 1) * PAGE_SIZE - 1, targetCount - 1);
      return supabase
        .from('unified_globe_skeleton')
        .select('id, outcome_type, is_anchor, agency_codes')
        .eq('outcome_type', outcomeType)
        .order('id', { ascending: true })
        .range(from, to);
    }),
  );

  const rows: SkeletonRow[] = [];
  for (const res of results) {
    if (res.error) {
      console.error('Failed to fetch unified_globe_skeleton page:', res.error.message);
      continue;
    }
    if (res.data) {
      rows.push(...(res.data as SkeletonRow[]));
    }
  }
  return rows;
}

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  let totalFallenCount = 0;
  let totalSparedCount = 0;
  let particles: SkeletonRow[] = [];

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    const supabase = await createClient();

    const [fallenCountRes, sparedCountRes] = await Promise.all([
      supabase
        .from('unified_globe_skeleton')
        .select('*', { count: 'exact', head: true })
        .eq('outcome_type', 0),
      supabase
        .from('unified_globe_skeleton')
        .select('*', { count: 'exact', head: true })
        .eq('outcome_type', 1),
    ]);

    if (fallenCountRes.error) {
      console.error('Failed to fetch fallen count:', fallenCountRes.error.message);
    }
    if (sparedCountRes.error) {
      console.error('Failed to fetch spared count:', sparedCountRes.error.message);
    }

    totalFallenCount = fallenCountRes.count ?? 0;
    totalSparedCount = sparedCountRes.count ?? 0;

    // Ensure Fallen particles are represented even when Spared records dominate volume,
    // while keeping total WebGL particles capped at MAX_GLOBE_PARTICLES.
    const fallenTarget = Math.min(totalFallenCount, MAX_FALLEN_SAMPLE);
    const sparedTarget = Math.min(totalSparedCount, MAX_GLOBE_PARTICLES - fallenTarget);

    const [fallenRows, sparedRows] = await Promise.all([
      fetchOutcomePages(supabase, 0, fallenTarget),
      fetchOutcomePages(supabase, 1, sparedTarget),
    ]);

    particles = [...fallenRows, ...sparedRows];
  }

  return (
    <>
      {/* Full-viewport globe — map DB verification_tier to the boolean GlobeParticle expects */}
      <div style={{ position: 'fixed', inset: 0, zIndex: 0 }}>
        <GlobeSection
          particles={particles.map((p) => ({
            id: String(p.id),
            outcome_type: p.outcome_type === 0 ? 0 : 1,
            is_anchor: !!p.is_anchor,
            agency_codes: Array.isArray(p.agency_codes) ? p.agency_codes : [],
          }))}
          totalFallenCount={totalFallenCount}
          totalSparedCount={totalSparedCount}
        />
      </div>

      {/* Ambient radial glow behind globe */}
      <div style={{
        position: 'fixed', inset: 0, zIndex: 1, pointerEvents: 'none',
        background: 'radial-gradient(ellipse 60% 60% at 50% 50%, rgba(255,107,53,0.04) 0%, transparent 70%)',
      }} />

      {/* Top title — fades into the globe */}
      <div style={{
        position: 'fixed', top: '50%', left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 2, pointerEvents: 'none',
        textAlign: 'center',
        opacity: 0.12,
      }}>
        <h1 style={{
          fontSize: 'clamp(2rem, 6vw, 5rem)',
          fontWeight: 700,
          letterSpacing: '0.12em',
          color: '#ffffff',
          margin: 0,
          lineHeight: 1.1,
        }}>
          SPEAK FOR THE DEAD
        </h1>
        <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '1rem', letterSpacing: '0.06em', marginTop: '12px' }}>
          THE HUMAN COST OF REGULATORY FAILURE, IN REAL TIME.
        </p>
      </div>

      {/* CTA — bottom center */}
      <div style={{
        position: 'fixed', bottom: '20px', left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 5, textAlign: 'center',
      }}>
        {/* CTA button — handles SunShade Hub auth handoff */}
        <AuthGateButton />
        <p style={{ color: 'rgba(255,255,255,0.62)', fontSize: '0.68rem', marginTop: '6px', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>
          Anonymous &middot; Zero friction &middot; One minute
        </p>
      </div>
    </>
  );
}
