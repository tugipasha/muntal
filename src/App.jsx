import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import Lenis from 'lenis';

import Navbar from './components/Navbar.jsx';
import Hero from './components/Hero.jsx';
import ScrollProgressBar from './components/ScrollProgressBar.jsx';
import { HERO_SCROLL_VH_PER_TURN } from './hero-config.js';

const Letters = lazy(() => import('./components/Letters.jsx'));
const CommitteesSection = lazy(() => import('./components/CommitteesSection.jsx'));
const TeamSection = lazy(() => import('./components/TeamSection.jsx'));
const ApplySection = lazy(() => import('./components/ApplySection.jsx'));
const CommitteeDossierModal = lazy(() => import('./components/CommitteeDossierModal.jsx'));
const ApplyModal = lazy(() => import('./components/ApplyModal.jsx'));

function DeferredSection({ id, minHeight = '90vh', children }) {
  const [mounted, setMounted] = useState(false);
  const holderRef = useRef(null);

  useEffect(() => {
    if (mounted) return;
    const el = holderRef.current;
    if (!el || !('IntersectionObserver' in window)) {
      setMounted(true);
      return;
    }

    const mountNow = () => setMounted(true);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect();
          mountNow();
        }
      },
      { rootMargin: '1600px 0px', threshold: 0 }
    );
    observer.observe(el);

    let idleId = null;
    let fallbackTimer = null;
    const delayMs = id === 'letters' ? 250 : id === 'committees' ? 500 : id === 'team' ? 750 : 950;
    if (typeof window.requestIdleCallback === 'function') {
      fallbackTimer = setTimeout(() => {
        idleId = window.requestIdleCallback(
          () => {
            observer.disconnect();
            mountNow();
          },
          { timeout: 1000 }
        );
      }, delayMs);
    } else {
      fallbackTimer = setTimeout(() => {
        observer.disconnect();
        mountNow();
      }, delayMs);
    }

    const handleReveal = (e) => {
      if (!e?.detail || e.detail === id) {
        observer.disconnect();
        mountNow();
      }
    };
    const handleHashJump = () => {
      if (window.location.hash === `#${id}`) {
        observer.disconnect();
        mountNow();
      }
    };
    window.addEventListener('muntal:reveal', handleReveal);
    window.addEventListener('hashchange', handleHashJump);

    return () => {
      observer.disconnect();
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      }
      window.removeEventListener('muntal:reveal', handleReveal);
      window.removeEventListener('hashchange', handleHashJump);
    };
  }, [id, mounted]);

  if (mounted) {
    return (
      <Suspense fallback={<section className="section" id={id} style={{ minHeight }} aria-hidden="true" />}>
        {children}
      </Suspense>
    );
  }

  return <section className="section" id={id} ref={holderRef} style={{ minHeight }} aria-hidden="true" />;
}

export default function App() {
  const scrollStateRef = useRef({
    scrollProgress: 0,
    heroTurnProgress: 0,
    heroTurnCount: 0,
    postHeroProgress: 0,
    scrollVelocity: 0,
    spinVelocity: 0,
    rotationDecay: 0.9,
  });

  const lenisRef = useRef(null);
  const lockSourcesRef = useRef(new Set());

  const [dossierState, setDossierState] = useState({
    isOpen: false,
    activeIndex: 2,
  });

  const [applyState, setApplyState] = useState({
    isOpen: false,
    trackKey: 'delegate',
    initialCommittee: '',
  });

  // Smooth inertial scrolling (Lenis) + passive scroll state synced to hero spiral
  useEffect(() => {
    let lastY = window.scrollY;
    let lastTime = performance.now();
    let cachedRunwayDistance = 0;
    let cachedHeroHeight = window.innerHeight || 800;
    let cachedLimit = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);

    const measureLayout = () => {
      const runwayEl = document.getElementById('hero');
      const heroEl = runwayEl?.querySelector('.hero');
      cachedHeroHeight = heroEl?.offsetHeight || window.innerHeight || 800;
      cachedRunwayDistance = runwayEl && heroEl
        ? Math.max(0, runwayEl.offsetHeight - heroEl.offsetHeight)
        : 0;
      cachedLimit = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    };

    const updateScrollState = (overrideY, overrideVelocity) => {
      const now = performance.now();
      const y = Math.max(0, typeof overrideY === 'number' ? overrideY : window.scrollY);
      const dt = Math.max(now - lastTime, 16);
      const rawVelocity = typeof overrideVelocity === 'number'
        ? overrideVelocity
        : ((y - lastY) / dt) * 16;
      const clampedVel = Math.max(-60, Math.min(60, rawVelocity));

      const pxPerTurn = Math.max(cachedHeroHeight * (HERO_SCROLL_VH_PER_TURN / 100), 1);
      const heroTurnProgress = cachedRunwayDistance > 0
        ? Math.min(Math.max(y / cachedRunwayDistance, 0), 1)
        : 0;
      const heroTurnCount = y / pxPerTurn;
      const postHeroSpan = Math.max(cachedLimit - cachedRunwayDistance, 1);
      const postHeroProgress = Math.min(Math.max((y - cachedRunwayDistance) / postHeroSpan, 0), 1);

      scrollStateRef.current.scrollProgress = Math.min(Math.max(y / cachedLimit, 0), 1);
      scrollStateRef.current.heroTurnProgress = heroTurnProgress;
      scrollStateRef.current.heroTurnCount = heroTurnCount;
      scrollStateRef.current.postHeroProgress = postHeroProgress;
      scrollStateRef.current.scrollVelocity = clampedVel;
      scrollStateRef.current.spinVelocity += clampedVel * 0.0028;

      lastY = y;
      lastTime = now;
    };

    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.065,
      smoothWheel: true,
      syncTouch: false,
      wheelMultiplier: 0.9,
      touchMultiplier: 1.0,
    });
    lenisRef.current = lenis;
    lenis.on('scroll', ({ scroll, velocity }) => {
      updateScrollState(scroll, velocity);
    });

    const handleResize = () => {
      measureLayout();
      lenis?.resize();
      updateScrollState();
    };

    const handleScrollTo = (e) => {
      const targetId = e?.detail?.targetId;
      const immediate = Boolean(e?.detail?.immediate);
      if (!targetId) return;

      window.dispatchEvent(new CustomEvent('muntal:reveal'));

      requestAnimationFrame(() => {
        const el = document.getElementById(targetId);
        if (!el) return;
        measureLayout();
        lenis?.resize();

        lenis.scrollTo(el, {
          duration: immediate ? 0 : 1.15,
          immediate,
        });
      });
    };

    const applyScrollLockState = () => {
      const shouldLock = lockSourcesRef.current.size > 0;
      document.documentElement.classList.toggle('is-scroll-locked', shouldLock);
      document.body.classList.toggle('is-scroll-locked', shouldLock);
      document.body.style.overflow = shouldLock ? 'hidden' : '';
      if (!lenis) return;
      if (shouldLock) lenis.stop();
      else lenis.start();
    };

    const handleScrollLock = (e) => {
      const source = e?.detail?.source || 'external';
      const locked = Boolean(e?.detail?.locked);
      if (locked) lockSourcesRef.current.add(source);
      else lockSourcesRef.current.delete(source);
      applyScrollLockState();
    };

    let resizeRaf = null;
    let resizeObserver = null;
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => {
        if (resizeRaf) return;
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = null;
          measureLayout();
          lenis?.resize();
        });
      });
      resizeObserver.observe(document.documentElement);
    }

    measureLayout();
    updateScrollState();
    window.addEventListener('resize', handleResize, { passive: true });
    window.visualViewport?.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('muntal:scrollTo', handleScrollTo);
    window.addEventListener('muntal:scrollLock', handleScrollLock);

    return () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      window.removeEventListener('muntal:scrollTo', handleScrollTo);
      window.removeEventListener('muntal:scrollLock', handleScrollLock);
      document.documentElement.classList.remove('is-scroll-locked');
      document.body.classList.remove('is-scroll-locked');
      document.body.style.overflow = '';
      resizeObserver?.disconnect();
      lenis?.destroy();
      lenisRef.current = null;
    };
  }, []);

  // Keep canonical and og:url synced with the active origin (SPA-safe)
  useEffect(() => {
    const cleanUrl = `${window.location.origin}${window.location.pathname}`;
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', cleanUrl);

    let ogUrl = document.querySelector('meta[property="og:url"]');
    if (!ogUrl) {
      ogUrl = document.createElement('meta');
      ogUrl.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrl);
    }
    ogUrl.setAttribute('content', cleanUrl);
  }, []);

  // Pause Lenis and lock background while modals are open (single source of truth)
  useEffect(() => {
    const sync = (source, locked) => {
      window.dispatchEvent(new CustomEvent('muntal:scrollLock', { detail: { source, locked } }));
    };
    sync('dossier', dossierState.isOpen);
    sync('apply', applyState.isOpen);
    document.body.classList.toggle('apply-modal-open', dossierState.isOpen || applyState.isOpen);
    return () => {
      document.body.classList.remove('apply-modal-open');
    };
  }, [dossierState.isOpen, applyState.isOpen]);

  const handleOpenDossier = useCallback((index) => {
    setDossierState({ isOpen: true, activeIndex: index });
  }, []);

  const handleCloseDossier = useCallback(() => {
    setDossierState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const handleOpenApply = useCallback((trackKey = 'delegate', committee = '') => {
    setApplyState({
      isOpen: true,
      trackKey,
      initialCommittee: committee,
    });
  }, []);

  const handleCloseApply = useCallback(() => {
    setApplyState((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const handleApplyForCommittee = useCallback((commCode) => {
    handleCloseDossier();
    handleOpenApply('delegate', commCode);
  }, [handleCloseDossier, handleOpenApply]);

  return (
    <>
      <a
        href="#main-content"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          const mainEl = document.getElementById('main-content');
          if (mainEl) mainEl.focus({ preventScroll: true });
          window.dispatchEvent(new CustomEvent('muntal:scrollTo', { detail: { targetId: 'letters' } }));
        }}
      >
        Skip to content
      </a>
      <ScrollProgressBar />
      <div className="grain" aria-hidden="true"></div>

      <Navbar />

      <main className="sections-stack" id="main-content" tabIndex={-1}>
        <Hero scrollStateRef={scrollStateRef} />
        <DeferredSection id="letters" minHeight="85vh">
          <Letters />
        </DeferredSection>
        <DeferredSection id="committees" minHeight="100vh">
          <CommitteesSection onOpenDossier={handleOpenDossier} />
        </DeferredSection>
        <DeferredSection id="team" minHeight="100vh">
          <TeamSection />
        </DeferredSection>
        <DeferredSection id="apply" minHeight="90vh">
          <ApplySection onOpenApply={handleOpenApply} />
        </DeferredSection>
      </main>

      <Suspense fallback={null}>
        {dossierState.isOpen && (
          <CommitteeDossierModal
            isOpen={dossierState.isOpen}
            activeIndex={dossierState.activeIndex}
            onClose={handleCloseDossier}
            onApplyForCommittee={handleApplyForCommittee}
          />
        )}

        {applyState.isOpen && (
          <ApplyModal
            isOpen={applyState.isOpen}
            trackKey={applyState.trackKey}
            initialCommittee={applyState.initialCommittee}
            onClose={handleCloseApply}
          />
        )}
      </Suspense>
    </>
  );
}
