'use client';

import dynamic from 'next/dynamic';
import { useState, useMemo, useRef, useCallback } from 'react';
import { Canvas } from '@react-three/fiber';
import { createClient } from '@/lib/supabase/client';
import { OrbitControls } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import Link from 'next/link';
import GlobeControls from './GlobeControls';
import type { GlobeParticle } from './GlobeParticles';

// Dynamically import GlobeParticles with ssr: false because it uses WebGL
// NOTE: ssr:false must be inside a Client Component (this file is 'use client').
const GlobeParticles = dynamic(() => import('./GlobeParticles'), { ssr: false });

/* ── Props ──────────────────────────────────────────────────── */
interface TruthEngineGlobeProps {
  particles: GlobeParticle[];
  totalFallenCount?: number;
  totalSparedCount?: number;
}

/* ── Component ──────────────────────────────────────────────── */
export default function TruthEngineGlobe({
  particles,
  totalFallenCount,
  totalSparedCount,
}: TruthEngineGlobeProps) {
  const [activeAgency, setActiveAgency] = useState<string | null>(null);
  const [selectedParticle, setSelectedParticle] = useState<{
    id: string;
    pull_quote: string | null;
  } | null>(null);

  /* ── Counts ─────────────────────────────────────────────── */
  const { fallenCount, sparedCount } = useMemo(() => {
    if (totalFallenCount !== undefined && totalSparedCount !== undefined) {
      return { fallenCount: totalFallenCount, sparedCount: totalSparedCount };
    }
    let fallen = 0;
    let spared = 0;
    for (const p of particles) {
      if (p.outcome_type === 0) {
        fallen++;
      } else {
        spared++;
      }
    }
    return { fallenCount: fallen, sparedCount: spared };
  }, [particles, totalFallenCount, totalSparedCount]);

  const quoteCache = useRef<Map<string, string>>(new Map());
  const pendingQuotes = useRef<Map<string, Promise<string>>>(new Map());
  const selectionVersion = useRef(0);

    const supabase = createClient();
    const offset = pageOffset.current * 100;

    let query = supabase
      .from('unified_stories_pool')
      .select('id, pull_quote, verification_tier');

    if (activeAgency) {
      query = query.contains('agency_codes', [activeAgency]);
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .range(offset, offset + 99);

    if (error) {
      console.error('Failed to fetch unified_stories_pool:', error.message);
    }
    const fetchedData = data;

  const closeSelectedParticle = useCallback(() => {
    selectionVersion.current += 1;
    setSelectedParticle(null);
  }, []);

  const handleParticleSelect = useCallback((index: number) => {
    const particle = particles[index];
    if (!particle) return;

    if (activeAgency && !particle.agency_codes.includes(activeAgency)) {
      closeSelectedParticle();
      return;
    }

    const version = ++selectionVersion.current;
    const cachedQuote = quoteCache.current.get(particle.id);

    if (cachedQuote) {
      setSelectedParticle({ id: particle.id, pull_quote: cachedQuote });
      return;
    }

    setSelectedParticle({ id: particle.id, pull_quote: null });

    let pendingQuote = pendingQuotes.current.get(particle.id);
    if (!pendingQuote) {
      pendingQuote = (async () => {
        let quote = 'A story from Speak for the Dead.';
        try {
          const { data, error } = await supabase
            .from('stories')
            .select('pull_quote')
            .eq('id', particle.id)
            .eq('moderation_status', 'APPROVED')
            .maybeSingle();

          if (error) {
            console.error('[TruthEngineGlobe] Failed to fetch story preview:', error);
          } else if (data?.pull_quote) {
            quote = data.pull_quote;
          }
        } catch (err) {
          console.error('[TruthEngineGlobe] Failed to fetch story preview:', err);
        } finally {
          pendingQuotes.current.delete(particle.id);
        }

        quoteCache.current.set(particle.id, quote);
        return quote;
      })();
      pendingQuotes.current.set(particle.id, pendingQuote);
    }

    void pendingQuote.then((quote) => {
      if (selectionVersion.current === version) {
        setSelectedParticle({ id: particle.id, pull_quote: quote });
      }
    });
  }, [activeAgency, closeSelectedParticle, particles, supabase]);

  return (
    <div style={wrapperStyle}>
      {/* ── HUD overlay ─────────────────────────────────────── */}
      <div style={{ position: 'relative', zIndex: 50, pointerEvents: 'none' }}>
        <GlobeControls
          activeAgency={activeAgency}
          onAgencyFilter={handleAgencyFilter}
          fallenCount={fallenCount}
          sparedCount={sparedCount}
        />
      </div>

      {/* ── WebGL Canvas ─────────────────────────────────────── */}
      <div style={{ position: 'absolute', inset: 0, zIndex: 0 }}>
        <Canvas
          camera={{ position: [0, 0, 3], fov: 60 }}
          gl={{ antialias: true, alpha: true }}
          style={{ background: 'transparent', width: '100%', height: '100%' }}
          dpr={[1, 1.5]}
        >
        {/* Lighting */}
        <ambientLight intensity={0.4} />
        <pointLight position={[5, 5, 5]} intensity={1.2} color="#FF6B35" />
        <pointLight position={[-5, -5, -5]} intensity={0.6} color="#4CC9F0" />

        {/* Globe wire-sphere */}
        <GlobeWireSphere activeAgency={activeAgency} />

        {/* Particles */}
        <GlobeParticles
          particles={particles}
          activeAgency={activeAgency}
          onParticleSelect={handleParticleSelect}
        />

        {/* Camera controls */}
        <OrbitControls
          enablePan={false}
          minDistance={1.5}
          maxDistance={8}
          autoRotate
          autoRotateSpeed={0.3}
          enableDamping
          dampingFactor={0.07}
        />

        {/* Post-processing */}
        <EffectComposer>
          <Bloom
            luminanceThreshold={0.05}
            luminanceSmoothing={0.9}
            intensity={2.5}
            resolutionScale={0.5}
          />
        </EffectComposer>
      </Canvas>
      </div>

      {/* ── Particle tooltip ──────────────────────────────────── */}
      {selectedParticle && (
        <div style={tooltipStyle} className="glass">
          {/* Quote */}
          <p className="text-playfair" style={quoteStyle}>
            {selectedParticle.pull_quote
              ? <>&ldquo;{selectedParticle.pull_quote}&rdquo;</>
              : 'Loading their story…'}
          </p>

          {/* Actions */}
          <div style={tooltipActionsStyle}>
            <Link
              href={`/story/${selectedParticle.id}`}
              style={readMoreStyle}
              id={`story-link-${selectedParticle.id}`}
            >
              Read their story&nbsp;→
            </Link>
            <button
              style={closeStyle}
              onClick={closeSelectedParticle}
              aria-label="Close"
              id="tooltip-close"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Wire sphere (globe outline) ─────────────────────────────── */
function GlobeWireSphere({ activeAgency }: { activeAgency: string | null }) {
  const meshRef = useRef<THREE.Mesh>(null!);
  const materialRef = useRef<THREE.MeshBasicMaterial>(null!);

  useFrame(() => {
    // Lerp opacity
    if (materialRef.current) {
      const targetOpacity = activeAgency ? 0.12 : 0.0;
      const currentOpacity = materialRef.current.opacity;
      const deltaO = targetOpacity - currentOpacity;
      if (Math.abs(deltaO) > 0.001) {
        materialRef.current.opacity += deltaO * 0.05;
      }
    }
    
    // Lerp position side-by-side
    if (meshRef.current) {
      const targetX = activeAgency ? -1.0 : 0;
      const currentX = meshRef.current.position.x;
      const deltaX = targetX - currentX;
      if (Math.abs(deltaX) > 0.001) {
        meshRef.current.position.x += deltaX * 0.05;
      }
    }
  });

  return (
    <mesh ref={meshRef}>
      <sphereGeometry args={[1, 36, 36]} />
      <meshBasicMaterial
        ref={materialRef}
        color="#1a1a2e"
        wireframe
        transparent
        opacity={0.0}
      />
    </mesh>
  );
}

/* ── Styles ──────────────────────────────────────────────────── */
const wrapperStyle: React.CSSProperties = {
  position: 'relative',
  width: '100%',
  height: '100vh',
  overflow: 'hidden',
};

const tooltipStyle: React.CSSProperties = {
  position: 'absolute',
  bottom: '10%',
  left: '50%',
  transform: 'translateX(-50%)',
  maxWidth: '520px',
  width: 'calc(100% - 48px)',
  borderRadius: '20px',
  padding: '28px 32px',
  zIndex: 20,
  animation: 'fadeUp 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
  boxShadow: '0 0 60px rgba(255,107,53,0.15), 0 8px 32px rgba(0,0,0,0.6)',
  pointerEvents: 'auto',
};

const quoteStyle: React.CSSProperties = {
  fontSize: '1.05rem',
  lineHeight: 1.75,
  color: 'var(--color-text-primary, #F0EEE9)',
  fontStyle: 'italic',
  marginBottom: '20px',
  letterSpacing: '0.01em',
};

const tooltipActionsStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
};

const readMoreStyle: React.CSSProperties = {
  fontSize: '0.85rem',
  fontWeight: 600,
  color: 'var(--color-warm-primary, #FF6B35)',
  letterSpacing: '0.03em',
  transition: 'opacity 150ms ease',
  textDecoration: 'none',
};

const closeStyle: React.CSSProperties = {
  background: 'rgba(255,255,255,0.06)',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: '50%',
  width: '32px',
  height: '32px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: '1.2rem',
  color: 'var(--color-text-secondary, #A8A6A0)',
  cursor: 'pointer',
  transition: 'background 150ms ease',
  flexShrink: 0,
};
