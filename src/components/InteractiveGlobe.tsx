'use client';

import React, { useEffect, useRef } from 'react';
import { Country, AnswerRecord } from '../types/game';
import { COUNTRIES } from '../data/countries';
import { US_STATES } from '../data/usStates';

export interface GlobeView {
  lat: number;
  lng: number;
  altitude: number;
}

interface InteractiveGlobeProps {
  targetCountry: Country | null;
  answers: Record<string, AnswerRecord>;
  onCountryHover: (country: Country | null, coords?: { x: number; y: number }) => void;
  // false = don't light up the target (pick mode & flags mode: lighting it would give the answer away)
  highlightTarget?: boolean;
  isUsStates?: boolean;
  // Pick-on-globe mode props
  pickMode?: boolean;
  armedCode?: string | null;
  wrongFlashCode?: string | null;
  revealFocusCode?: string | null;
  selectableCodes?: Set<string>;
  initialView?: GlobeView;
  onPickClick?: (code: string | null) => void;
}

// Map of ADM0_A3 -> Country/State object for fast lookup
const COUNTRY_MAP = new Map([...COUNTRIES, ...US_STATES].map((c) => [c.code, c]));

const featCode = (feat: any): string => feat.properties.ADM0_A3 || feat.properties.ISO_A3;

export default function InteractiveGlobe({
  targetCountry,
  answers,
  onCountryHover,
  highlightTarget = true,
  isUsStates = false,
  pickMode = false,
  armedCode = null,
  wrongFlashCode = null,
  revealFocusCode = null,
  selectableCodes,
  initialView,
  onPickClick,
}: InteractiveGlobeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const globeRef = useRef<any>(null);
  const worldDataRef = useRef<any>(null);
  const usStatesDataRef = useRef<any>(null);

  // Accessors read from refs so globe.gl callbacks always see the latest props
  const targetRef = useRef(targetCountry);
  const answersRef = useRef(answers);
  const hoveredCodeRef = useRef<string | null>(null);
  const onHoverRef = useRef(onCountryHover);
  const highlightRef = useRef(highlightTarget);
  const isUsStatesRef = useRef(isUsStates);
  const pickModeRef = useRef(pickMode);
  const armedCodeRef = useRef(armedCode);
  const wrongFlashCodeRef = useRef(wrongFlashCode);
  const revealFocusCodeRef = useRef(revealFocusCode);
  const selectableCodesRef = useRef(selectableCodes);
  const initialViewRef = useRef(initialView);
  const onPickClickRef = useRef(onPickClick);

  // Drag vs click & polygon-vs-ocean click deduplication
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const wasDragRef = useRef(false);
  const lastPolygonClickRef = useRef(0);

  // Code of the polygon to light up lime in standard Atlas mode
  const litCode = () => (highlightRef.current && !pickModeRef.current ? targetRef.current?.code : undefined);

  const isInPool = (code: string) =>
    !pickModeRef.current || !selectableCodesRef.current || selectableCodesRef.current.has(code);

  const isSelectable = (code: string) => {
    if (!pickModeRef.current) return true;
    if (!isInPool(code)) return false;
    const st = answersRef.current[code]?.status;
    return !st || st === 'skipped';
  };

  // Sync refs before the other effects below run
  useEffect(() => {
    targetRef.current = targetCountry;
    highlightRef.current = highlightTarget;
    answersRef.current = answers;
    onHoverRef.current = onCountryHover;
    isUsStatesRef.current = isUsStates;
    pickModeRef.current = pickMode;
    armedCodeRef.current = armedCode;
    wrongFlashCodeRef.current = wrongFlashCode;
    revealFocusCodeRef.current = revealFocusCode;
    selectableCodesRef.current = selectableCodes;
    initialViewRef.current = initialView;
    onPickClickRef.current = onPickClick;
  });

  const getFeatures = (showUsStates: boolean) => {
    if (!worldDataRef.current) return [];
    if (showUsStates && usStatesDataRef.current) {
      const worldMinusUsa = worldDataRef.current.features.filter((f: any) => featCode(f) !== 'USA');
      return [...worldMinusUsa, ...usStatesDataRef.current.features];
    }
    return worldDataRef.current.features;
  };

  // Re-assign polygon accessors (new function identities force globe.gl to re-evaluate)
  const refreshPolygons = () => {
    const globe = globeRef.current;
    if (!globe) return;

    globe
      .polygonAltitude((feat: any) => {
        const code = featCode(feat);
        if (code === armedCodeRef.current) return 0.055; // Juts outward prominently on 1st click
        if (code === revealFocusCodeRef.current) return 0.055; // Real answer pops up on miss/reveal
        if (code === wrongFlashCodeRef.current) return 0.04; // Brief pop on wrong pick
        if (code === litCode()) return 0.045; // Standard Atlas target
        if (code === hoveredCodeRef.current && isSelectable(code)) return 0.025;
        if (answersRef.current[code]) return 0.02;
        return 0.008;
      })
      .polygonCapColor((feat: any) => {
        const code = featCode(feat);
        // 1. Temporary wrong click flash
        if (code === wrongFlashCodeRef.current) return '#ef4444';
        // 2. Armed pick (1st click): Acid Lime
        if (code === armedCodeRef.current) return '#e5ff42';
        // 3. Revealed real target after miss/reveal
        if (code === revealFocusCodeRef.current) return '#f87171';
        // 4. Current Target in standard Atlas mode: Acid Lime
        if (code === litCode()) return '#e5ff42';
        // 5. Answered status
        const record = answersRef.current[code];
        if (record?.status === 'correct') return '#10b981'; // Emerald
        if (record?.status === 'revealed') return '#f87171'; // Coral / Red
        if (record?.status === 'partial') return '#eab308'; // Yellow: state right, capital not
        if (record?.status === 'skipped') return '#fb923c'; // Amber
        // 6. Out-of-region dimmed land in pick mode
        if (pickModeRef.current && !isInPool(code)) return '#1d3129';
        // 7. Default land (slightly lifted when hovered)
        return code === hoveredCodeRef.current && isSelectable(code) ? '#33574a' : '#274137';
      })
      .polygonSideColor((feat: any) => {
        const code = featCode(feat);
        if (code === wrongFlashCodeRef.current) return 'rgba(239, 68, 68, 0.5)';
        if (code === armedCodeRef.current) return 'rgba(229, 255, 66, 0.55)';
        if (code === revealFocusCodeRef.current) return 'rgba(248, 113, 113, 0.45)';
        if (code === litCode()) return 'rgba(229, 255, 66, 0.4)';
        const record = answersRef.current[code];
        if (record?.status === 'correct') return 'rgba(16, 185, 129, 0.3)';
        if (record?.status === 'revealed') return 'rgba(248, 113, 113, 0.3)';
        if (record?.status === 'partial') return 'rgba(234, 179, 8, 0.35)';
        if (record?.status === 'skipped') return 'rgba(251, 146, 60, 0.3)';
        return '#1a2c25';
      })
      .polygonStrokeColor((feat: any) => {
        const code = featCode(feat);
        if (
          code === armedCodeRef.current ||
          code === revealFocusCodeRef.current ||
          code === wrongFlashCodeRef.current ||
          code === litCode()
        ) {
          return '#ffffff';
        }
        if (code === hoveredCodeRef.current && isSelectable(code)) return '#ffffff';
        if (pickModeRef.current && !isInPool(code)) return 'rgba(245, 245, 241, 0.12)';
        if (code && code.startsWith('US-')) return 'rgba(245, 245, 241, 0.45)';
        return 'rgba(245, 245, 241, 0.25)';
      });
  };

  const flyToTarget = (ms: number) => {
    const target = targetRef.current;
    if (!globeRef.current || !target) return;
    globeRef.current.pointOfView({ lat: target.lat, lng: target.lng, altitude: target.altitude }, ms);
  };

  // Initialize Globe
  useEffect(() => {
    let isMounted = true;
    let handleResize: (() => void) | null = null;
    const container = containerRef.current;

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
      wasDragRef.current = false;
    };
    const onPointerMove = (e: PointerEvent) => {
      const start = pointerDownPosRef.current;
      if (!start) return;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) {
        wasDragRef.current = true;
      }
    };
    const onPointerUp = () => {
      pointerDownPosRef.current = null;
    };

    if (container) {
      container.addEventListener('pointerdown', onPointerDown);
      container.addEventListener('pointermove', onPointerMove);
      container.addEventListener('pointerup', onPointerUp);
    }

    Promise.all([
      import('globe.gl'),
      fetch('/data/ne_110m.geojson').then((res) => res.json()),
      fetch('/data/us_states.geojson').then((res) => res.json()),
    ])
      .then(([GlobeModule, worldData, usStatesData]) => {
        if (!isMounted || !containerRef.current) return;

        worldDataRef.current = worldData;
        usStatesDataRef.current = usStatesData;

        const Globe = GlobeModule.default;
        const el = containerRef.current;
        el.innerHTML = '';

        const features = getFeatures(isUsStatesRef.current);

        const globe = new (Globe as any)(el)
          .width(el.clientWidth || window.innerWidth)
          .height(el.clientHeight || window.innerHeight)
          .backgroundColor('rgba(0, 0, 0, 0)')
          .showGlobe(true)
          .showAtmosphere(true)
          .atmosphereColor('#628c7d')
          .atmosphereAltitude(0.2)
          .globeImageUrl('/img/earth-dark.jpg')
          .polygonsData(features)
          .polygonsTransitionDuration(220)
          .onPolygonHover((feat: any) => {
            const code = feat ? featCode(feat) : null;
            if (code !== hoveredCodeRef.current) {
              hoveredCodeRef.current = code;
              refreshPolygons();
            }

            // Only show the info card if the country/state has already been answered
            const country = code && answersRef.current[code] ? COUNTRY_MAP.get(code) : undefined;
            onHoverRef.current(country ?? null);
            el.style.cursor = code && isSelectable(code) ? 'pointer' : 'grab';
          })
          .onPolygonClick((feat: any) => {
            lastPolygonClickRef.current = performance.now();
            if (!pickModeRef.current || wasDragRef.current) return;
            const code = feat ? featCode(feat) : null;
            if (code && isSelectable(code)) {
              onPickClickRef.current?.(code);
            } else {
              onPickClickRef.current?.(null);
            }
          })
          .onGlobeClick(() => {
            if (!pickModeRef.current || wasDragRef.current) return;
            if (performance.now() - lastPolygonClickRef.current < 80) return;
            onPickClickRef.current?.(null);
          });

        const controls = globe.controls();
        if (controls) {
          controls.autoRotate = false;
          controls.enableZoom = true;
          controls.minDistance = 100;
          controls.maxDistance = 450;
        }

        globeRef.current = globe;
        refreshPolygons();

        if (pickModeRef.current) {
          if (initialViewRef.current) {
            globe.pointOfView(initialViewRef.current, 0);
          }
        } else {
          flyToTarget(0);
        }

        handleResize = () => {
          if (containerRef.current && globeRef.current) {
            globeRef.current.width(containerRef.current.clientWidth);
            globeRef.current.height(containerRef.current.clientHeight);
          }
        };
        window.addEventListener('resize', handleResize);
      })
      .catch((err) => {
        console.error('Error initializing interactive globe:', err);
      });

    return () => {
      isMounted = false;
      if (handleResize) window.removeEventListener('resize', handleResize);
      if (container) {
        container.removeEventListener('pointerdown', onPointerDown);
        container.removeEventListener('pointermove', onPointerMove);
        container.removeEventListener('pointerup', onPointerUp);
      }
      try {
        globeRef.current?._destructor?.();
      } catch (e) {
        // ignore
      }
      globeRef.current = null;
    };
  }, []);

  // Update polygons data when switching to/from US states mode
  useEffect(() => {
    if (!globeRef.current || !worldDataRef.current) return;
    const features = getFeatures(isUsStates);
    globeRef.current.polygonsData(features);
    refreshPolygons();
  }, [isUsStates]);

  // Update polygon colors and altitudes whenever game or pick state changes
  useEffect(() => {
    refreshPolygons();
  }, [targetCountry, answers, pickMode, armedCode, wrongFlashCode, revealFocusCode, selectableCodes]);

  // Smooth camera swoop to new target country/state (disabled in pickMode and review/gameover)
  useEffect(() => {
    if (!pickMode && highlightTarget) {
      flyToTarget(1100);
    }
  }, [targetCountry, pickMode, highlightTarget]);

  // In pickMode, fly to the real answer when the player misses or clicks Reveal
  useEffect(() => {
    if (!pickMode || !revealFocusCode || !globeRef.current) return;
    const country = COUNTRY_MAP.get(revealFocusCode);
    if (!country) return;
    globeRef.current.pointOfView({ lat: country.lat, lng: country.lng, altitude: country.altitude }, 900);
  }, [pickMode, revealFocusCode]);

  return (
    <div className="absolute inset-0 w-full h-full flex items-center justify-center overflow-hidden z-0">
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
}
