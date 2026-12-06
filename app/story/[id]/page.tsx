import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import {
  AtmosphericBadge,
  GlassCard,
  ProgressBar,
} from '@/components/canopy/primitives';
import ShareButton from './ShareButton';

interface StoryPageProps {
  // Next.js 16: params is a Promise — must be awaited
  params: Promise<{ id: string }>;
}

interface UnifiedRecord {
  id: string;
  pull_quote: string;
  narrative: string;
  incident_outcome: string;
  preventability_score: number | null;
  verification_tier: string;
  display_date: string;
  agencies: string[];
  is_federal_record: boolean;
  source_agency_label: string | null;
  employer_or_manufacturer: string | null;
  source_record_id: string | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeIncidentAgency(rawAgency: string | null | undefined): string {
  const upper = (rawAgency ?? '').trim().toUpperCase();
  if (upper === 'CPSC_RECALLS') return 'CPSC';
  return upper || 'OTHER';
}

async function getStoryOrIncident(id: string): Promise<UnifiedRecord | null> {
  if (!UUID_REGEX.test(id)) return null;

  const supabase = await createClient();

  const { data: story, error: storyError } = await supabase
    .from('stories')
    .select(`
      id, pull_quote, narrative, incident_outcome,
      preventability_score, verification_tier, created_at,
      story_analysis_tags ( agency_code, regulations ( name ) )
    `)
    .eq('id', id)
    .eq('moderation_status', 'APPROVED')
    .maybeSingle();

  if (storyError) {
    console.error('Error loading story:', storyError.message);
  }

  if (story) {
    const tags = (story.story_analysis_tags ?? []) as Array<{ agency_code: string | null }>;
    const agencies = [...new Set(tags.map((t) => t.agency_code).filter((a): a is string => Boolean(a)))];

    return {
      id: story.id,
      pull_quote: story.pull_quote ?? 'A story from Speak for the Dead.',
      narrative: story.narrative,
      incident_outcome: story.incident_outcome,
      preventability_score: story.preventability_score,
      verification_tier: story.verification_tier,
      display_date: story.created_at,
      agencies,
      is_federal_record: false,
      source_agency_label: null,
      employer_or_manufacturer: null,
      source_record_id: null,
    };
  }

  const { data: incident, error: incidentError } = await supabase
    .from('federal_incidents')
    .select(`
      id, source_agency, source_record_id, incident_date,
      employer_or_manufacturer, incident_narrative, pull_quote,
      outcome_type, created_at
    `)
    .eq('id', id)
    .maybeSingle();

  if (incidentError) {
    console.error('Error loading federal incident:', incidentError.message);
  }

  if (!incident) return null;

  const normalizedAgency = normalizeIncidentAgency(incident.source_agency);
  const sourceLabel =
    incident.source_agency === 'CPSC_RECALLS' ? 'CPSC Recall' : normalizedAgency;
  const fallbackQuote =
    incident.pull_quote?.trim() ||
    incident.incident_narrative?.slice(0, 255) ||
    'A federal regulatory record from Speak for the Dead.';

  return {
    id: incident.id,
    pull_quote: fallbackQuote,
    narrative: incident.incident_narrative || fallbackQuote,
    incident_outcome: incident.outcome_type === 0 ? 'FATALITY' : 'SPARED',
    preventability_score: null,
    verification_tier: 'ANCHOR',
    display_date: incident.incident_date || incident.created_at,
    agencies: [normalizedAgency],
    is_federal_record: true,
    source_agency_label: sourceLabel,
    employer_or_manufacturer: incident.employer_or_manufacturer || null,
    source_record_id: incident.source_record_id || null,
  };
}

export async function generateMetadata({ params }: StoryPageProps): Promise<Metadata> {
  const { id } = await params;
  const record = await getStoryOrIncident(id);

  if (!record) return { title: 'Story Not Found | Speak for the Dead' };

  return {
    title: record.is_federal_record
      ? 'A Federal Record | Speak for the Dead'
      : 'A Story | Speak for the Dead',
    description: record.pull_quote ?? 'A story from Speak for the Dead.',
    openGraph: {
      description: record.pull_quote ?? undefined,
      type: 'article',
    },
  };
}

const OUTCOME_COLORS: Record<string, string> = {
  FATALITY: 'var(--color-warm-secondary, #C1121F)',
  INJURY:   'var(--color-warm-primary, #FF6B35)',
  ILLNESS:  '#E07A3A',
  NEAR_MISS:'var(--color-cool-primary, #4CC9F0)',
  SPARED:   'var(--color-cool-primary, #4CC9F0)',
};

export default async function StoryPage({ params }: StoryPageProps) {
  const { id } = await params;
  const story = await getStoryOrIncident(id);

  if (!story) notFound();

  const isSpared = story.incident_outcome === 'SPARED' || story.incident_outcome === 'NEAR_MISS';
  const accentColor = OUTCOME_COLORS[story.incident_outcome] ?? 'var(--color-warm-primary)';
  const formattedDate = new Date(story.display_date).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
  });
  const agencies = story.agencies;

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(160deg, #0A0A0F 0%, #0F0F17 100%)',
      padding: '0 20px 60px',
    }}>
      {/* Top accent bar */}
      <div style={{ height: '3px', background: `linear-gradient(90deg, transparent, ${accentColor}, transparent)` }} />

      {/* Nav */}
      <nav aria-label="Breadcrumb" style={{ maxWidth: '760px', margin: '0 auto', padding: '20px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px' }}>
        <Link href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', minHeight: '36px', color: 'rgba(255,255,255,0.7)', textDecoration: 'none', fontSize: '0.875rem', letterSpacing: '0.05em' }}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M9 12L4 7l5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Speak for the Dead
        </Link>
        <Link href="/records" style={{ display: 'inline-flex', alignItems: 'center', minHeight: '36px', color: '#67E8F9', textDecoration: 'none', fontSize: '0.85rem', letterSpacing: '0.04em' }}>
          Browse all records →
        </Link>
      </nav>

      {/* Story card */}
      <main>
      <article style={{ maxWidth: '760px', margin: '0 auto' }}>

        {/* Verification badge */}
        {story.verification_tier === 'ANCHOR' && (
          <div style={{ marginBottom: '24px' }}>
            <AtmosphericBadge
              variant="telemetry"
              statusDot
              size="md"
              label={
                story.is_federal_record
                  ? `⚓ Federal Record · ${story.source_agency_label}`
                  : '⚓ Anchor Story · Document Verified'
              }
            />
          </div>
        )}

        {/* Pull quote */}
        <blockquote style={{
          fontFamily: '"Playfair Display", Georgia, serif',
          fontStyle: 'italic',
          fontSize: 'clamp(1.3rem, 3vw, 1.8rem)',
          lineHeight: 1.65,
          color: '#ffffff',
          margin: '0 0 36px',
          paddingLeft: '24px',
          borderLeft: `4px solid ${accentColor}`,
        }}>
          &ldquo;{story.pull_quote}&rdquo;
        </blockquote>

        {/* Meta badges row */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '32px' }}>
          {/* Outcome */}
          <AtmosphericBadge
            variant={isSpared ? 'telemetry' : story.incident_outcome === 'FATALITY' ? 'error' : 'core'}
            size="md"
            label={story.incident_outcome.replace('_', ' ')}
          />

          {/* Agencies */}
          {agencies.map((a) => (
            <AtmosphericBadge key={a} variant="neutral" size="sm" label={a} />
          ))}

          {/* Date */}
          <span style={{ color: 'rgba(255,255,255,0.68)', fontSize: '0.8rem', marginLeft: 'auto' }}>
            {formattedDate}
          </span>
        </div>

        {/* Preventability bar */}
        {story.preventability_score != null && (
          <div style={{ marginBottom: '36px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ color: 'rgba(255,255,255,0.68)', fontSize: '0.8rem', letterSpacing: '0.04em' }}>PREVENTABILITY</span>
              <span style={{ color: 'rgba(255,255,255,0.85)', fontSize: '0.8rem', fontWeight: 600 }}>{story.preventability_score}/10</span>
            </div>
            <ProgressBar
              size="sm"
              total={10}
              showTooltips={false}
              segments={[
                {
                  id: 'preventability',
                  label: 'Preventability',
                  value: story.preventability_score,
                  color: isSpared ? '#4CC9F0' : '#FF6B35',
                },
              ]}
            />
          </div>
        )}

        {/* Narrative */}
        <GlassCard
          variant="default"
          padding="lg"
          style={{
            borderRadius: 16,
            marginBottom: 32,
            backgroundColor: 'rgba(19, 19, 26, 0.72)',
            borderColor: 'rgba(255, 255, 255, 0.1)',
          }}
        >
          <h2 style={{ color: 'rgba(255,255,255,0.68)', fontSize: '0.75rem', letterSpacing: '0.1em', marginBottom: '20px' }}>
            {story.is_federal_record ? 'INCIDENT RECORD' : 'THEIR STORY'}
          </h2>
          {story.is_federal_record && (story.employer_or_manufacturer || story.source_record_id) && (
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '16px',
              marginBottom: '16px',
              color: 'rgba(255,255,255,0.72)',
              fontSize: '0.85rem',
            }}>
              {story.employer_or_manufacturer && (
                <span>Entity: {story.employer_or_manufacturer}</span>
              )}
              {story.source_record_id && (
                <span>Record ID: {story.source_record_id}</span>
              )}
            </div>
          )}
          <p style={{
            color: 'rgba(255,255,255,0.85)',
            fontSize: '1rem',
            lineHeight: 1.8,
            margin: 0,
            whiteSpace: 'pre-wrap',
          }}>
            {story.narrative}
          </p>
        </GlassCard>

        {/* Actions */}
        <div style={{ display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap' }}>
          <ShareButton storyId={story.id} />
          <Link href="/submit" style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: '36px',
            color: 'rgba(255,255,255,0.72)',
            fontSize: '0.875rem',
            textDecoration: 'underline',
            textUnderlineOffset: '3px',
          }}>
            Add your own story
          </Link>
        </div>
      </article>
      </main>
    </div>
  );
}
