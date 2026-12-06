'use client';

import { useMemo, useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/* ── Types ──────────────────────────────────────────────────── */
export interface GlobeParticle {
  id: string;
  outcome_type: 0 | 1;
  agency_codes: string[];
  is_anchor: boolean;
}

interface GlobeParticlesProps {
  particles: GlobeParticle[];
  activeAgencies: string[];
  onParticleSelect: (index: number) => void;
}

/* ── Seeded pseudo-random (mulberry32) ──────────────────────── */
function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── Random point on unit sphere surface ────────────────────── */
function randomSpherePoint(rand: () => number): [number, number, number] {
  const theta = rand() * Math.PI * 2;
  const phi = Math.acos(2 * rand() - 1);
  return [
    Math.sin(phi) * Math.cos(theta),
    Math.sin(phi) * Math.sin(theta),
    Math.cos(phi),
  ];
}

/* ── Color per outcome ──────────────────────────────────────── */
function outcomeColor(
  outcome_type: 0 | 1,
  is_anchor: boolean
): [number, number, number] {
  const boost = is_anchor ? 1.15 : 1.0;
  if (outcome_type === 0) {
    // Fallen (FATALITY/INJURY/ILLNESS) -> Warm Red/Orange
    return [1.0 * boost, 0.42 * boost, 0.16 * boost];
  } else {
    // Spared (SPARED/NEAR_MISS) -> Cool Blue/Cyan
    return [0.24 * boost, 0.76 * boost, 0.96 * boost];
  }
}

/* ── Soft circular particle sprite ──────────────────────────── */
function createParticleTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.35, 'rgba(255, 255, 255, 0.85)');
  gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.25)');
  gradient.addColorStop(1.0, 'rgba(255, 255, 255, 0)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/* ── Component ──────────────────────────────────────────────── */
export default function GlobeParticles({
  particles,
  activeAgencies,
  onParticleSelect,
}: GlobeParticlesProps) {
  const { camera, gl } = useThree();
  const pointsRef = useRef<THREE.Points>(null!);
  const positionsRef = useRef<Float32Array>(new Float32Array(0));
  const targetRef = useRef<Float32Array>(new Float32Array(0));

  const count = particles.length;
  const activeAgencySet = useMemo(() => new Set(activeAgencies), [activeAgencies]);
  const hasAgencyFilter = activeAgencySet.size > 0;

  /* ── Scattered positions (stable, index-seeded) ─────────── */
  const scatteredPositions = useMemo<Float32Array>(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const rand = seededRandom(i * 31337 + 7);
      const [x, y, z] = randomSpherePoint(rand);
      arr[i * 3]     = x * 0.85;
      arr[i * 3 + 1] = y * 0.85;
      arr[i * 3 + 2] = z * 0.85;
    }
    return arr;
  }, [count]);

  /* ── Writable position buffer owned by the geometry ─────── */
  const geometryPositions = useMemo<Float32Array>(
    () => new Float32Array(scatteredPositions),
    [scatteredPositions],
  );

  /* ── Clustered positions (agency filter active) ──────────── */
  const clusteredPositions = useMemo<Float32Array>(() => {
    if (!hasAgencyFilter) return scatteredPositions;

    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      const matches = p.agency_codes.some((code) => activeAgencySet.has(code));
      const rand = seededRandom(i * 31337 + 13);
      const [bx, by, bz] = randomSpherePoint(rand);

      if (matches) {
        // Column layout: shift right
        const clusterRand = seededRandom(i * 99991 + 3);
        const radius = clusterRand() * 0.35;
        const theta = clusterRand() * Math.PI * 2;
        const y = (clusterRand() - 0.5) * 1.5; // spanning -0.75 to 0.75

        arr[i * 3]     = Math.cos(theta) * radius + 1.0;
        arr[i * 3 + 1] = y;
        arr[i * 3 + 2] = Math.sin(theta) * radius;
      } else {
        // Globe layout: shift left (keep normal size, don't expand too much if side-by-side)
        arr[i * 3]     = bx * 0.85 - 1.0;
        arr[i * 3 + 1] = by * 0.85;
        arr[i * 3 + 2] = bz * 0.85;
      }
    }
    return arr;
  }, [activeAgencySet, count, hasAgencyFilter, particles, scatteredPositions]);

  /* ── Target Opacities ────────────────────────────────────── */
  const targetOpacities = useMemo<Float32Array>(() => {
    const arr = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      if (!hasAgencyFilter) {
        // Keep additive opacity balanced so dense fields stay starry without blowing out.
        arr[i] = p.outcome_type === 0 ? 0.92 : 0.58;
      } else {
        const matches = p.agency_codes.some((code) => activeAgencySet.has(code));
        // Full intensity on the filtered column; subtle ghost on the background sphere.
        arr[i] = matches ? 1.0 : 0.03;
      }
    }
    return arr;
  }, [activeAgencySet, count, hasAgencyFilter, particles]);

  /* ── Colors ─────────────────────────────────────────────── */
  const colors = useMemo<Float32Array>(() => {
    // We use an RGBA buffer (4 values per particle)
    const arr = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      const [r, g, b] = outcomeColor(p.outcome_type, p.is_anchor);
      arr[i * 4]     = Math.min(r, 1.0);
      arr[i * 4 + 1] = Math.min(g, 1.0);
      arr[i * 4 + 2] = Math.min(b, 1.0);
      arr[i * 4 + 3] = p.outcome_type === 0 ? 0.92 : 0.58; // Initial alpha
    }
    return arr;
  }, [count, particles]);

  /* ── Density-scaled point size & circular sprite ─────────── */
  const matchedCount = useMemo(() => {
    if (!hasAgencyFilter) return count;
    let matches = 0;
    for (let i = 0; i < count; i++) {
      if (particles[i].agency_codes.some((code) => activeAgencySet.has(code))) {
        matches++;
      }
    }
    return matches;
  }, [activeAgencySet, count, hasAgencyFilter, particles]);

  const pointSize = useMemo(() => {
    if (count <= 0) return 0.035;
    if (hasAgencyFilter) {
      return Math.max(
        0.02,
        Math.min(0.038, 1.25 / Math.sqrt(Math.max(matchedCount, 1))),
      );
    }
    return Math.max(0.015, Math.min(0.035, 1.5 / Math.sqrt(count)));
  }, [count, hasAgencyFilter, matchedCount]);

  const particleTexture = useMemo(() => createParticleTexture(), []);
  useEffect(() => {
    return () => {
      particleTexture?.dispose();
    };
  }, [particleTexture]);

  /* ── Sizes ───────────────────────────────────────────────── */
  const sizes = useMemo<Float32Array>(() => {
    const arr = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const p = particles[i];
      arr[i] = p.is_anchor ? 0.045 : (p.outcome_type === 0 ? 0.038 : 0.032);
    }
    return arr;
  }, [count, particles]);

  /* ── Sync current & target refs on mount / filter change ─── */
  useEffect(() => {
    if (positionsRef.current.length !== count * 3) {
      positionsRef.current = new Float32Array(scatteredPositions);
    }
    targetRef.current = clusteredPositions;
  }, [clusteredPositions, count, scatteredPositions]);

  /* ── Animation loop: lerp toward target positions and opacities ─── */
  useFrame(() => {
    if (!pointsRef.current) return;
    const curPos = positionsRef.current;
    const tgtPos = targetRef.current;
    const geo = pointsRef.current.geometry as THREE.BufferGeometry;
    
    // Lerp positions
    let posDirty = false;
    if (curPos && tgtPos && curPos.length === tgtPos.length) {
      for (let i = 0; i < curPos.length; i++) {
        const delta = tgtPos[i] - curPos[i];
        if (Math.abs(delta) > 0.0001) {
          curPos[i] += delta * 0.05;
          posDirty = true;
        }
      }
      if (posDirty) {
        const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
        posAttr.set(curPos);
        posAttr.needsUpdate = true;
        geo.computeBoundingSphere();
      }
    }

    // Lerp opacities
    let colorDirty = false;
    const colorAttr = geo.getAttribute('color') as THREE.BufferAttribute;
    const curColors = colorAttr.array as Float32Array;
    if (curColors && curColors.length === count * 4) {
      for (let i = 0; i < count; i++) {
        const curAlpha = curColors[i * 4 + 3];
        const tgtAlpha = targetOpacities[i];
        const deltaAlpha = tgtAlpha - curAlpha;
        
        if (Math.abs(deltaAlpha) > 0.001) {
          curColors[i * 4 + 3] += deltaAlpha * 0.05;
          colorDirty = true;
        }
      }
      if (colorDirty) {
        colorAttr.needsUpdate = true;
      }
    }
  });

  /* ── Debounced Hover Handling ────────────────────────────── */
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRaycast = useRef<number>(0);
  const pointerStart = useRef<{
    x: number;
    y: number;
    pointerId: number;
    time: number;
  } | null>(null);

  useEffect(() => {
    const canvas = gl.domElement;
    const particleRaycaster = new THREE.Raycaster();
    const particleWorldPos = new THREE.Vector3();
    const particleViewPos = new THREE.Vector3();
    const projectedPoint = new THREE.Vector3();

    if (particleRaycaster.params.Points) {
      // Coarse raycast radius; exact sprite-size check happens per candidate below.
      particleRaycaster.params.Points.threshold = Math.max(pointSize, 0.05);
    }

    const hitTestParticle = (
      clientX: number,
      clientY: number,
      pointerType: string,
    ) => {
      if (!pointsRef.current) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      pointsRef.current.updateMatrixWorld();
      camera.updateMatrixWorld();

      const posAttr = pointsRef.current.geometry.getAttribute('position') as
        | THREE.BufferAttribute
        | undefined;
      if (!posAttr) return null;

      const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

      particleRaycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
      const hits = particleRaycaster.intersectObject(pointsRef.current);

      const halfTan =
        camera instanceof THREE.PerspectiveCamera
          ? Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5))
          : null;
      const touchMarginPx = pointerType === 'touch' ? 10 : 1.5;

      let best: {
        index: number;
        directHit: boolean;
        pixelDist: number;
        camDist: number;
      } | null = null;

      for (const hit of hits) {
        if (hit.index === undefined) continue;
        const p = particles[hit.index];
        if (!p) continue;
        if (
          hasAgencyFilter &&
          !p.agency_codes.some((code) => activeAgencySet.has(code))
        ) {
          continue;
        }

        particleWorldPos
          .fromBufferAttribute(posAttr, hit.index)
          .applyMatrix4(pointsRef.current.matrixWorld);
        particleViewPos
          .copy(particleWorldPos)
          .applyMatrix4(camera.matrixWorldInverse);
        if (particleViewPos.z >= 0) continue;

        const viewDepth = -particleViewPos.z;
        projectedPoint.copy(particleWorldPos).project(camera);
        const pxX = rect.left + (projectedPoint.x + 1) * 0.5 * rect.width;
        const pxY = rect.top + (-projectedPoint.y + 1) * 0.5 * rect.height;
        const pixelDist = Math.hypot(clientX - pxX, clientY - pxY);

        const spriteRadiusPx =
          halfTan !== null
            ? (pointSize * 0.5 * rect.height) / (2 * viewDepth * halfTan)
            : 0;

        if (halfTan !== null) {
          if (pixelDist > spriteRadiusPx + touchMarginPx) continue;
        } else if ((hit.distanceToRay ?? 0) > pointSize * 0.5) {
          continue;
        }

        const directHit = halfTan !== null ? pixelDist <= spriteRadiusPx : true;

        if (
          !best ||
          (directHit && !best.directHit) ||
          (directHit === best.directHit &&
            (pixelDist < best.pixelDist ||
              (pixelDist === best.pixelDist && hit.distance < best.camDist)))
        ) {
          best = {
            index: hit.index,
            directHit,
            pixelDist,
            camDist: hit.distance,
          };
        }
      }

      return best?.index ?? null;
    };

    const clearHover = () => {
      document.body.style.cursor = 'auto';
      if (hoverTimer.current) {
        clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (e.buttons !== 0) {
        clearHover();
        return;
      }

      const now = performance.now();
      if (now - lastRaycast.current < 100) return;
      lastRaycast.current = now;

      const idx = hitTestParticle(e.clientX, e.clientY, e.pointerType);
      if (idx !== null) {
        document.body.style.cursor = 'pointer';
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        hoverTimer.current = setTimeout(() => {
          onParticleSelect(idx);
        }, 200);
      } else {
        clearHover();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      clearHover();
      pointerStart.current = {
        x: e.clientX,
        y: e.clientY,
        pointerId: e.pointerId,
        time: performance.now(),
      };
    };

    const onPointerUp = (e: PointerEvent) => {
      const start = pointerStart.current;
      pointerStart.current = null;
      if (!start || start.pointerId !== e.pointerId) return;

      const movement = Math.hypot(e.clientX - start.x, e.clientY - start.y);
      const elapsed = performance.now() - start.time;
      if (movement > 8 || elapsed > 700) return;

      const idx = hitTestParticle(e.clientX, e.clientY, e.pointerType);
      if (idx !== null) {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        onParticleSelect(idx);
      }
    };

    const onPointerCancel = () => {
      pointerStart.current = null;
    };

    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('pointerleave', clearHover);

    return () => {
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('pointerleave', clearHover);
      clearHover();
    };
  }, [activeAgencySet, camera, gl, hasAgencyFilter, onParticleSelect, particles, pointSize]);

  if (count === 0) return null;

  return (
    <points ref={pointsRef}>
      <bufferGeometry key={count}>
        <bufferAttribute
          attach="attributes-position"
          args={[geometryPositions, 3]}
        />
        <bufferAttribute
          attach="attributes-color"
          args={[colors, 4]}
        />
        <bufferAttribute
          attach="attributes-size"
          args={[sizes, 1]}
        />
      </bufferGeometry>
      <pointsMaterial
        vertexColors
        map={particleTexture ?? undefined}
        alphaTest={0.01}
        size={pointSize}
        sizeAttenuation
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}
