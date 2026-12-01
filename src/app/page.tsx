'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import { Country, GameSettings, AnswerRecord, ActiveTrivia } from '../types/game';
import { getCountryPool, createRng, newSeed, shuffle } from '../lib/game';
import { DUEL_SECONDS, DuelScore, duelVerdict, useDuel } from '../lib/useDuel';
import type { GlobeView } from '../components/InteractiveGlobe';
import GameHUD from '../components/GameHUD';
import BlitzHUD from '../components/BlitzHUD';
import GameOverModal from '../components/GameOverModal';
import Landing from '../components/Landing';
import DuelLobby, { DuelCountdown } from '../components/DuelLobby';

const REGION_VIEWS: Record<string, GlobeView> = {
  all: { lat: 20, lng: 10, altitude: 1.75 },
  Africa: { lat: 3, lng: 20, altitude: 1.65 },
  Americas: { lat: 14, lng: -78, altitude: 1.8 },
  Asia: { lat: 34, lng: 90, altitude: 1.65 },
  Europe: { lat: 51, lng: 14, altitude: 1.25 },
  Oceania: { lat: -22, lng: 142, altitude: 1.6 },
  us_states: { lat: 39.5, lng: -98.35, altitude: 1.35 },
};

// Dynamic import for 3D Globe components to prevent SSR issues
const HeroGlobe = dynamic(() => import('../components/HeroGlobe'), { ssr: false });
const InteractiveGlobe = dynamic(() => import('../components/InteractiveGlobe'), { ssr: false });
const FlatMap = dynamic(() => import('../components/FlatMap'), { ssr: false });

export default function EarthleHome() {
  // Game state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  const [isReviewingAtlas, setIsReviewingAtlas] = useState(false);

  // Settings
  const [settings, setSettings] = useState<GameSettings>({
    mode: 'countries',
    inputType: 'type',
    continent: 'all',
    durationSeconds: 900, // 15 mins default
  });

  // Landing Scroll State
  const [scrollProgress, setScrollProgress] = useState(0);

  // Active game session data
  const [countryQueue, setCountryQueue] = useState<Country[]>([]);
  const [currentCountryIndex, setCurrentCountryIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerRecord>>({});
  const [streak, setStreak] = useState(0);
  const [maxStreak, setMaxStreak] = useState(0);
  const [timeLeft, setTimeLeft] = useState(900);
  const [timeSpent, setTimeSpent] = useState(0);
  const [runSeed, setRunSeed] = useState(0);
  // Set while in a duel: the clock counts down to this shared moment instead of ticking on its own
  const [duelEndsAt, setDuelEndsAt] = useState<number | null>(null);

  // Hover & Trivia interaction
  const [hoveredCountry, setHoveredCountry] = useState<Country | null>(null);
  const [activeTrivia, setActiveTrivia] = useState<ActiveTrivia | null>(null);
  const [revealedCountry, setRevealedCountry] = useState<Country | null>(null);
  const [showMissing, setShowMissing] = useState(false);

  // Pick-on-globe mode state (1st click arms & extrudes, 2nd click or Enter submits)
  const [armedCode, setArmedCode] = useState<string | null>(null);
  const [wrongFlashCode, setWrongFlashCode] = useState<string | null>(null);
  const [revealFocusCode, setRevealFocusCode] = useState<string | null>(null);
  const [pickFeedback, setPickFeedback] = useState<{ type: 'correct' | 'wrong' | 'reveal'; message: string } | null>(null);
  const [pickLocked, setPickLocked] = useState(false);
  const pickTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearPickTimers = () => {
    pickTimersRef.current.forEach(clearTimeout);
    pickTimersRef.current = [];
  };

  const resetPickUi = () => {
    clearPickTimers();
    setArmedCode(null);
    setWrongFlashCode(null);
    setRevealFocusCode(null);
    setPickFeedback(null);
    setPickLocked(false);
  };

  useEffect(() => () => clearPickTimers(), []);

  // Track scroll on landing page (with staged choreography)
  useEffect(() => {
    if (isPlaying) return;

    const handleScroll = () => {
      const scrollY = window.scrollY;
      const windowHeight = window.innerHeight;
      const progress = Math.min(1, Math.max(0, scrollY / (windowHeight * 1.15)));
      setScrollProgress(progress);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isPlaying]);

  // Lock body scroll when playing
  useEffect(() => {
    if (isPlaying) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'auto';
    }
    return () => {
      document.body.style.overflow = 'auto';
    };
  }, [isPlaying]);

  // Countries playable under current settings
  const availableCountries = useMemo(
    () => getCountryPool({ mode: settings.mode, continent: settings.continent }),
    [settings.mode, settings.continent]
  );

  // Start / Launch Game
  const startGame = (customSettings?: Partial<GameSettings>, seed = newSeed()) => {
    const activeSettings = { ...settings, ...customSettings };
    if (activeSettings.mode === 'us_states' && activeSettings.inputType === 'mcq') {
      activeSettings.inputType = 'type';
    }
    setSettings(activeSettings);

    // Fresh random seed every run (a same-order duel shares one); nothing is persisted
    setRunSeed(seed);
    setCountryQueue(shuffle(getCountryPool(activeSettings), createRng(seed)));
    setCurrentCountryIndex(0);
    setAnswers({});
    setStreak(0);
    setMaxStreak(0);
    setTimeLeft(activeSettings.durationSeconds);
    setTimeSpent(0);
    setIsGameOver(false);
    setIsReviewingAtlas(false);
    setActiveTrivia(null);
    setHoveredCountry(null);
    setRevealedCountry(null);
    resetPickUi();
    setIsPlaying(true);
  };

  // Both pressed Start: the board mounts behind the countdown so the clock starts on a ready globe
  const duel = useDuel((config, startsAt) => {
    setDuelEndsAt(startsAt + DUEL_SECONDS * 1000);
    startGame(
      { mode: config.mode, continent: config.continent, durationSeconds: DUEL_SECONDS },
      config.order === 'same' ? config.seed : undefined
    );
  });
  const { sendScore } = duel;
  const inDuel = duelEndsAt !== null;

  const myDuelScore = useMemo<DuelScore>(() => {
    const correct = Object.values(answers).filter((a) => a.status === 'correct');
    const startsAt = duel.state.startsAt ?? 0;
    return {
      score: correct.length,
      lastCorrectMs: correct.length ? Math.max(...correct.map((a) => a.timestamp)) - startsAt : null,
      finished: isGameOver || isReviewingAtlas,
    };
  }, [answers, isGameOver, isReviewingAtlas, duel.state.startsAt]);

  // Keep the rival's top bar live
  useEffect(() => {
    if (inDuel) sendScore(myDuelScore);
  }, [inDuel, myDuelScore, sendScore]);

  const rival = inDuel
    ? { score: duel.state.rival.score, left: duel.state.rivalLeft && !duel.state.rival.finished }
    : undefined;

  // Target Country
  const targetCountry = countryQueue[currentCountryIndex] || null;

  // Flags (typing/MCQ) and Blitz use the flat map; Flags + Pick uses the 3D globe just like Atlas
  const isBlitz = settings.mode === 'blitz';
  const isPick = settings.inputType === 'pick' && !isBlitz;
  const usesMap = (settings.mode === 'flags' && !isPick) || isBlitz;

  const selectableCodes = useMemo(() => new Set(countryQueue.map((c) => c.code)), [countryQueue]);
  const initialPickView =
    settings.mode === 'us_states'
      ? REGION_VIEWS.us_states
      : REGION_VIEWS[settings.continent] ?? REGION_VIEWS.all;

  // Once a Blitz run ends, whatever wasn't named counts as missed (red on the map)
  const finalAnswers = useMemo(() => {
    if (!isBlitz || (!isGameOver && !isReviewingAtlas)) return answers;
    const all = { ...answers };
    for (const c of countryQueue) {
      all[c.code] ??= { countryCode: c.code, status: 'revealed', attempts: 0, timestamp: 0 };
    }
    return all;
  }, [isBlitz, isGameOver, isReviewingAtlas, answers, countryQueue]);

  const lastAnswered = useMemo(() => {
    const latest = Object.values(answers)
      .filter((a) => a.status !== 'skipped')
      .sort((a, b) => b.timestamp - a.timestamp)[0];
    return latest ? countryQueue.find((c) => c.code === latest.countryCode) ?? null : null;
  }, [answers, countryQueue]);

  // Game clock: elapsed time always ticks, countdown only when timed
  useEffect(() => {
    if (!isPlaying || isGameOver || isReviewingAtlas) return;
    const timed = settings.durationSeconds > 0; // 0 = unlimited zen mode

    // Duels read the shared deadline, so a throttled background tab can't fall behind
    if (duelEndsAt !== null) {
      const timer = setInterval(() => {
        const left = Math.min(DUEL_SECONDS, Math.max(0, Math.ceil((duelEndsAt - Date.now()) / 1000)));
        setTimeLeft(left);
        setTimeSpent(DUEL_SECONDS - left);
        if (left === 0) setIsGameOver(true);
      }, 250);
      return () => clearInterval(timer);
    }

    const timer = setInterval(() => {
      setTimeSpent((prev) => prev + 1);
      if (!timed) return;
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setIsGameOver(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isPlaying, isGameOver, isReviewingAtlas, settings.durationSeconds, duelEndsAt]);

  // Move to next country in queue or finish game
  const advanceToNext = () => {
    if (currentCountryIndex + 1 < countryQueue.length) {
      setCurrentCountryIndex((prev) => prev + 1);
    } else {
      setIsGameOver(true);
    }
  };

  const recordAnswer = (code: string, status: AnswerRecord['status']) => {
    setAnswers((prev) => ({
      ...prev,
      [code]: {
        countryCode: code,
        status,
        attempts: (prev[code]?.attempts ?? 0) + 1,
        timestamp: Date.now(),
      },
    }));
  };

  // Submit Answer (correctness is decided by the HUD)
  const handleSubmitAnswer = (isCorrect: boolean) => {
    if (!targetCountry) return;

    recordAnswer(targetCountry.code, isCorrect ? 'correct' : 'revealed');

    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setMaxStreak((prev) => Math.max(prev, nextStreak));

      // Occasional surprise trivia (18% random chance or on milestone streak)
      if ((Math.random() < 0.18 || nextStreak % 5 === 0) && targetCountry.trivia) {
        setActiveTrivia({
          country: targetCountry,
          text: targetCountry.trivia,
          id: String(Date.now()),
        });
      }
    } else {
      setStreak(0);
    }

    advanceToNext();
  };

  // Confirm an armed territory in pick-on-globe mode (2nd click or Enter)
  const confirmPick = (code: string) => {
    if (!targetCountry || pickLocked || revealedCountry || isGameOver) return;
    clearPickTimers();
    setArmedCode(null);

    if (code === targetCountry.code) {
      const msg =
        settings.mode === 'capitals'
          ? `✓ Correct! ${targetCountry.capital} is in ${targetCountry.name}`
          : `✓ Correct! That is ${targetCountry.name}`;
      setPickFeedback({ type: 'correct', message: msg });
      pickTimersRef.current.push(setTimeout(() => setPickFeedback(null), 1200));
      handleSubmitAnswer(true);
    } else {
      setPickLocked(true);
      setWrongFlashCode(code);
      setRevealFocusCode(targetCountry.code);
      recordAnswer(targetCountry.code, 'revealed');
      setStreak(0);
      const msg =
        settings.mode === 'capitals'
          ? `✕ Wrong — ${targetCountry.capital} is in ${targetCountry.name}`
          : settings.mode === 'flags'
            ? `✕ Wrong — ${targetCountry.name}`
            : '✕ Wrong';
      setPickFeedback({ type: 'wrong', message: msg });

      pickTimersRef.current.push(
        setTimeout(() => {
          setWrongFlashCode(null);
          setRevealFocusCode(null);
          setPickFeedback(null);
          setPickLocked(false);
          advanceToNext();
        }, 1900)
      );
    }
  };

  // Click handler from the 3D globe in pick mode: 1st click arms, 2nd click confirms
  const handlePickClick = (code: string | null) => {
    if (!isPick || !targetCountry || pickLocked || revealedCountry || isGameOver) return;
    if (!code) {
      setArmedCode(null);
      return;
    }
    if (!selectableCodes.has(code)) return;
    const status = answers[code]?.status;
    if (status && status !== 'skipped') return;

    if (armedCode === code) {
      confirmPick(code);
    } else {
      setArmedCode(code);
    }
  };

  // Skip Country (marked skipped, moves to back of queue)
  const handleSkip = (isPartial = false) => {
    if (!targetCountry) return;
    setArmedCode(null);
    setStreak(0);
    recordAnswer(targetCountry.code, isPartial ? 'partial' : 'skipped');

    // Re-insert into queue at the end
    setCountryQueue((prev) => {
      const remaining = [...prev];
      const [skipped] = remaining.splice(currentCountryIndex, 1);
      return [...remaining, skipped];
    });
  };

  // Reveal Answer ("What's the answer?")
  const handleReveal = (isPartial = false) => {
    if (!targetCountry) return;

    setArmedCode(null);
    if (isPick) {
      setRevealFocusCode(targetCountry.code);
    }
    setStreak(0);
    recordAnswer(targetCountry.code, isPartial ? 'partial' : 'revealed');

    // Show the revealed country card so the player can actually learn what the country was!
    setRevealedCountry(targetCountry);
  };

  // Continue to next question after reviewing revealed answer
  const handleConfirmNext = () => {
    setRevealedCountry(null);
    setRevealFocusCode(null);
    advanceToNext();
  };

  // Blitz hint: everything still unnamed glows for 2 seconds
  const handleShowMissing = () => {
    if (showMissing) return;
    setShowMissing(true);
    setTimeout(() => setShowMissing(false), 2000);
  };
  const glowing = useMemo(
    () => (isBlitz && showMissing && !isGameOver && !isReviewingAtlas ? countryQueue.filter((c) => !answers[c.code]) : []),
    [isBlitz, showMissing, isGameOver, isReviewingAtlas, countryQueue, answers]
  );

  // Blitz: any country, any order; naming the last one ends the run
  const handleBlitzFound = (country: Country) => {
    recordAnswer(country.code, 'correct');
    if (Object.keys(answers).length + 1 >= countryQueue.length) setIsGameOver(true);
  };

  // Exit Game
  const handleExit = () => {
    resetPickUi();
    setIsPlaying(false);
    setIsGameOver(false);
    setIsReviewingAtlas(false);
    setDuelEndsAt(null);
    duel.leave();
  };

  return (
    <main className="relative min-h-screen bg-[#1c2c26] text-[#f5f5f1] overflow-x-hidden selection:bg-[#e5ff42] selection:text-[#1c2c26]">
      {/* ---------------- ACTIVE GAME MODE ---------------- */}
      {isPlaying ? (
        <div className="fixed inset-0 z-40 bg-[#1c2c26]">
          {/* Interactive 3D WebGL Globe */}
          {usesMap ? (
            // Split screen: map panel right of the game panel (desktop), above it (mobile)
            <div className="absolute inset-x-0 top-0 bottom-[44%] md:bottom-0 md:left-[380px] md:border-l border-[#275f4b]/50">
              <FlatMap
                answers={finalAnswers}
                focusCountry={lastAnswered}
                onCountryHover={(country) => setHoveredCountry(country)}
                darkBorders={isBlitz}
                glowing={glowing}
              />
            </div>
          ) : (
            <InteractiveGlobe
              targetCountry={targetCountry}
              answers={answers}
              onCountryHover={(country) => setHoveredCountry(country)}
              highlightTarget={!isPick && !isGameOver && !isReviewingAtlas}
              isUsStates={settings.mode === 'us_states'}
              pickMode={isPick && !isGameOver && !isReviewingAtlas}
              armedCode={isGameOver || isReviewingAtlas ? null : armedCode}
              wrongFlashCode={isGameOver || isReviewingAtlas ? null : wrongFlashCode}
              revealFocusCode={isGameOver || isReviewingAtlas ? null : revealFocusCode}
              selectableCodes={selectableCodes}
              initialView={initialPickView}
              onPickClick={handlePickClick}
            />
          )}

          {/* In-Game HUD */}
          {isBlitz && !isGameOver && (
            <BlitzHUD
              settings={settings}
              countries={countryQueue}
              answers={finalAnswers}
              timeLeft={timeLeft}
              hoveredCountry={hoveredCountry}
              reviewing={isReviewingAtlas}
              showingMissing={showMissing}
              onShowMissing={handleShowMissing}
              onFound={handleBlitzFound}
              onFinish={() => setIsGameOver(true)}
              onExit={handleExit}
              rival={rival}
            />
          )}
          {!isBlitz && targetCountry && !isGameOver && (
            <GameHUD
              settings={settings}
              targetCountry={targetCountry}
              totalCountries={countryQueue.length}
              revealedCountry={revealedCountry}
              answers={answers}
              streak={streak}
              timeLeft={timeLeft}
              hoveredCountry={hoveredCountry}
              activeTrivia={activeTrivia}
              onDismissTrivia={() => setActiveTrivia(null)}
              onSubmitAnswer={handleSubmitAnswer}
              onSkip={handleSkip}
              onReveal={handleReveal}
              onConfirmNext={handleConfirmNext}
              onExit={handleExit}
              rival={rival}
              armedCode={armedCode}
              pickFeedback={pickFeedback}
              pickLocked={pickLocked}
              onConfirmPick={() => armedCode && confirmPick(armedCode)}
              onClearPick={() => setArmedCode(null)}
            />
          )}

          {/* Game Over Summary Modal */}
          {isGameOver && (
            <GameOverModal
              settings={settings}
              answers={finalAnswers}
              totalCountries={countryQueue.length}
              runSeed={runSeed}
              maxStreak={maxStreak}
              timeSpentSeconds={timeSpent}
              onPlayAgain={() => (inDuel ? handleExit() : startGame())}
              onReviewAtlas={() => {
                setIsGameOver(false);
                setIsReviewingAtlas(true);
              }}
              duel={
                inDuel
                  ? {
                      verdict: duelVerdict(myDuelScore, duel.state.rival, duel.state.rivalLeft),
                      rivalScore: duel.state.rival.score,
                      rivalLeft: duel.state.rivalLeft && !duel.state.rival.finished,
                    }
                  : undefined
              }
            />
          )}

          {inDuel && duel.state.startsAt !== null && <DuelCountdown startsAt={duel.state.startsAt} />}

          {/* Review Mode Banner (Allows spinning globe to inspect answered world) */}
          {isReviewingAtlas && (
            <div className="absolute top-6 left-1/2 -translate-x-1/2 z-50 glass-panel px-6 py-3 rounded-full flex items-center gap-4 shadow-2xl">
              <span className="text-sm font-semibold text-[#f5f5f1]">
                Atlas Review: Hover over green/coral countries to explore
              </span>
              <button
                onClick={handleExit}
                className="px-4 py-1.5 rounded-full bg-[#e5ff42] text-[#1c2c26] text-xs font-bold hover:bg-[#d4ee38]"
              >
                Return to Menu
              </button>
            </div>
          )}
        </div>
      ) : (
        /* ---------------- LANDING / PRESENTATION MODE ---------------- */
        <div className="relative">
          {/* Spinning 3D Earth behind the hero */}
          <HeroGlobe scrollProgress={scrollProgress} />
          <Landing
            settings={settings}
            onSettingsChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
            availableCount={availableCountries.length}
            worldCount={getCountryPool({ mode: settings.mode, continent: 'all' }).length}
            onStart={startGame}
            duelError={duel.state.error}
            onCreateDuel={duel.create}
            onJoinDuel={duel.join}
          />
          {duel.state.phase !== 'idle' && (
            <DuelLobby
              duel={duel.state}
              inputType={settings.inputType}
              onInputChange={(inputType) => setSettings((s) => ({ ...s, inputType }))}
              onReady={duel.setReady}
              onLeave={duel.leave}
            />
          )}
        </div>
      )}
    </main>
  );
}
