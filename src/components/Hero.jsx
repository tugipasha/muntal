import React, { useEffect, useRef, useState } from 'react';
import {
  CARD_SCALE,
  HERO_SCROLL_TURNS,
  HERO_SCROLL_VH_PER_TURN,
  normalizeHeroScrollTurns,
} from '../hero-config.js';

export { CARD_SCALE, HERO_SCROLL_TURNS };

const HERO_TEXT_REVEAL_DELAY_MS = 796;

export function revealHeroTypography() {
  document.body.classList.remove('hero-replaying');
  document.body.classList.add('hero-revealed');
}

export function hideHeroTypography() {
  document.body.classList.remove('hero-revealed');
  document.body.classList.add('hero-replaying');
}

export default function Hero({ scrollStateRef }) {
  const containerRef = useRef(null);
  const [textVisible, setTextVisible] = useState(false);
  const turns = normalizeHeroScrollTurns(HERO_SCROLL_TURNS);
  const extraRunwayVh = turns * HERO_SCROLL_VH_PER_TURN;

  useEffect(() => {
    const heroEl = containerRef.current;
    if (!heroEl) return;

    let cancelled = false;
    let cleanupSpiral = null;
    let revealTimer = null;
    let safetyTimer = null;

    const showText = () => {
      if (cancelled) return;
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      revealHeroTypography();
      setTextVisible(true);
    };

    const scheduleTextReveal = () => {
      if (cancelled) return;
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      if (revealTimer) clearTimeout(revealTimer);
      revealTimer = setTimeout(showText, HERO_TEXT_REVEAL_DELAY_MS);
    };

    const triggerReplayTypography = () => {
      if (revealTimer) clearTimeout(revealTimer);
      if (safetyTimer) clearTimeout(safetyTimer);
      setTextVisible(false);
      hideHeroTypography();
    };

    // Always start hidden on initial load
    document.body.classList.remove('hero-revealed');
    document.body.classList.remove('hero-replaying');

    const handleEarlyScroll = () => {
      if (window.scrollY > 120) {
        showText();
      }
    };
    window.addEventListener('scroll', handleEarlyScroll, { passive: true });

    // Safety fallback only if a hidden tab throttles animation frames forever
    safetyTimer = setTimeout(showText, 6500);

    const startSpiral = () => {
      if (cancelled) return;
      import('../hero-spiral.js')
        .then(({ initHeroSpiral }) => {
          if (cancelled || !containerRef.current) return;
          cleanupSpiral = initHeroSpiral({
            heroEl: containerRef.current,
            scrollStateRef,
            onReplayTypography: triggerReplayTypography,
            onCardsConverged: scheduleTextReveal,
          });
        })
        .catch(() => {
          showText();
        });
    };

    // Defer WebGL bundle + scene initialization until after first paint
    let timerId = null;
    const rafId = requestAnimationFrame(() => {
      timerId = setTimeout(startSpiral, 40);
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (timerId) clearTimeout(timerId);
      if (revealTimer) clearTimeout(revealTimer);
      if (safetyTimer) clearTimeout(safetyTimer);
      window.removeEventListener('scroll', handleEarlyScroll);
      if (cleanupSpiral) cleanupSpiral();
    };
  }, [scrollStateRef]);

  return (
    <div
      className="hero-runway"
      id="hero"
      style={{ '--hero-runway-extra': `${extraRunwayVh}vh` }}
    >
      <section className={`hero${textVisible ? ' is-text-visible' : ''}`} ref={containerRef}>
        <div className="hero__topbar">
          <span className="hero__topbar-spacer"></span>
          <span className="hero__topbar-center"></span>
          <span className="hero__topbar-spacer"></span>
        </div>
        <div className="hero__core">
          <h1 className="hero__title hero__title--brand" id="hero-title">
            MUNTAL
          </h1>
        </div>
        <div className="hero__bottom">
          <span className="hero__bottom-spacer"></span>
          <div className="hero__scroll" aria-hidden="true">
            <span className="hero__scroll-line"></span>
          </div>
        </div>
      </section>
    </div>
  );
}
