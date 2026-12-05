'use client';

import dynamic from 'next/dynamic';
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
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
    pull_quote: string;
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

  /* ── Pre-fetched Pools & Session Locking ────────────────── */
  const sessionLocks = useRef<Map<number, { id: string; pull_quote: string }>>(new Map());
  const anchorPool = useRef<{ id: string; pull_quote: string }[]>([]);
  const unverifiedPool = useRef<{ id: string; pull_quote: string }[]>([]);
  
  const pageOffset = useRef<number>(0);
  const isFetching = useRef<boolean>(false);
  const hasMore = useRef<boolean>(true);

  const fetchPool = useCallback(async (isRefill = false) => {
    if (isFetching.current) return;
    if (isRefill && !hasMore.current) return;
    
    isFetching.current = true;
    
    if (!isRefill) {
      pageOffset.current = 0;
      hasMore.current = true;
      anchorPool.current = [];
      unverifiedPool.current = [];
    }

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

    if (fetchedData && fetchedData.length > 0) {
      pageOffset.current += 1;
      fetchedData.forEach(d => {
        const item = { id: d.id, pull_quote: d.pull_quote || 'A story from Speak for the Dead.' };
        if (d.verification_tier === 'ANCHOR') {
          anchorPool.current.push(item);
        } else {
          unverifiedPool.current.push(item);
        }
      });
      // If we got exactly 100, there might be more. If less, we're done.
      if (fetchedData.length < 100) {
        hasMore.current = false;
      }
    } else {
      hasMore.current = false;
    }
    
    isFetching.current = false;
  }, [activeAgency]);

  // Load initial chunks on mount or agency filter change
  useEffect(() => {
    fetchPool(false);
  }, [fetchPool]);

  const handleParticleHover = useCallback((index: number, is_anchor: boolean) => {
    // 1. Check if already session locked
    if (sessionLocks.current.has(index)) {
      setSelectedParticle(sessionLocks.current.get(index)!);
      return;
    }

    // 2. Otherwise pop from pools (zero network calls)
    let nextStory = null;
    if (is_anchor && anchorPool.current.length > 0) {
      nextStory = anchorPool.current.pop();
    } else if (unverifiedPool.current.length > 0) {
      nextStory = unverifiedPool.current.pop();
    } else if (anchorPool.current.length > 0) {
      nextStory = anchorPool.current.pop();
    }

    // 3. Lock it permanently for this session
    if (nextStory) {
      sessionLocks.current.set(index, nextStory);
      setSelectedParticle(nextStory);
    }

    // 4. Refill trigger
    if (unverifiedPool.current.length < 15 && hasMore.current) {
      fetchPool(true);
    }
  }, [fetchPool]);

  return (
    <div style={wrapperStyle}>
      {/* ── HUD overlay ─────────────────────────────────────── */}
      <div style={{ position: 'relative', zIndex: 50, pointerEvents: 'none' }}>
        <GlobeControls
          activeAgency={activeAgency}
          onAgencyFilter={setActiveAgency}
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
          onParticleHover={handleParticleHover}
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
            &ldquo;{selectedParticle.pull_quote}&rdquo;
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
              onClick={() => setSelectedParticle(null)}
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
