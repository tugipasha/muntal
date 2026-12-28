import React, { useState, useEffect, useRef } from 'react';
import { attachFocusTrap } from '../utils/focusTrap.js';

const NAV_ITEMS = [
  { id: 'hero', label: 'Home' },
  { id: 'letters', label: 'Letters' },
  { id: 'committees', label: 'Committees' },
  { id: 'team', label: 'Team' },
  { id: 'apply', label: 'Apply' },
];

export default function Navbar() {
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [hasOpenedMobile, setHasOpenedMobile] = useState(false);
  const [activeSection, setActiveSection] = useState('hero');
  const drawerPanelRef = useRef(null);
  const drawerCloseRef = useRef(null);

  const scrollTo = (targetId) => {
    setActiveSection(targetId);
    setIsMobileOpen(false);
    window.dispatchEvent(new CustomEvent('muntal:scrollTo', { detail: { targetId } }));
  };

  useEffect(() => {
    const sections = NAV_ITEMS.map((item) => item.id);
    let offsets = [];
    let ticking = false;
    let lastActive = 'hero';

    const measureOffsets = () => {
      offsets = sections
        .map((id) => {
          const el =
            document.getElementById(id) ||
            (id === 'letters'
              ? document.getElementById('about') || document.getElementById('manifesto')
              : null);
          return el ? { id, top: el.offsetTop } : null;
        })
        .filter(Boolean);
    };

    const updateActive = () => {
      if (!offsets.length) measureOffsets();
      const scrollPos = window.scrollY + 200;
      let current = 'hero';
      for (let i = 0; i < offsets.length; i++) {
        if (offsets[i].top <= scrollPos) {
          current = offsets[i].id;
        }
      }
      if (current !== lastActive) {
        lastActive = current;
        setActiveSection(current);
      }
    };

    const handleScroll = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          updateActive();
          ticking = false;
        });
        ticking = true;
      }
    };

    const handleResize = () => {
      measureOffsets();
      updateActive();
    };

    let resizeObserver = null;
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(document.documentElement);
    }

    measureOffsets();
    updateActive();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('muntal:reveal', handleResize);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('muntal:reveal', handleResize);
      resizeObserver?.disconnect();
    };
  }, []);

  // Prevent background scroll when mobile drawer is open
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('muntal:scrollLock', { detail: { source: 'nav', locked: isMobileOpen } }));
    return () => {
      window.dispatchEvent(new CustomEvent('muntal:scrollLock', { detail: { source: 'nav', locked: false } }));
    };
  }, [isMobileOpen]);

  // Trap focus and close on Escape while mobile drawer is open
  useEffect(() => {
    if (!isMobileOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsMobileOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    const releaseTrap = attachFocusTrap(drawerPanelRef.current, drawerCloseRef.current);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      releaseTrap();
    };
  }, [isMobileOpen]);

  return (
    <>
      <header className="nav" id="main-nav">
        <div className="nav__brand-group">
          <a
            href="#hero"
            className="nav__mark"
            onClick={(e) => {
              e.preventDefault();
              scrollTo('hero');
            }}
          >
            MUNTAL
          </a>
        </div>

        <div className="nav__nav-group">
          <nav className="nav__links" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => (
              <a
                key={item.id}
                href={`#${item.id}`}
                className={activeSection === item.id ? 'nav__link--active' : ''}
                aria-current={activeSection === item.id ? 'true' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  scrollTo(item.id);
                }}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </div>

        <div className="nav__actions">
          <button
            className="nav__burger"
            id="nav-burger"
            type="button"
            aria-label={isMobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isMobileOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => {
              setHasOpenedMobile(true);
              setIsMobileOpen((prev) => !prev);
            }}
          >
            <span className="nav__burger-bar" aria-hidden="true"></span>
            <span className="nav__burger-bar" aria-hidden="true"></span>
            <span className="nav__burger-bar" aria-hidden="true"></span>
          </button>
        </div>
      </header>

      {hasOpenedMobile && (
        <div
          className={`mobile-nav ${isMobileOpen ? 'is-open' : ''}`}
          id="mobile-nav-drawer"
          role="dialog"
          aria-modal={isMobileOpen ? 'true' : undefined}
          aria-label="Mobile navigation"
          aria-hidden={!isMobileOpen}
        >
          <div
            className="mobile-nav__backdrop"
            aria-hidden="true"
            onClick={() => setIsMobileOpen(false)}
          ></div>
          <div className="mobile-nav__panel" ref={drawerPanelRef}>
            <div className="mobile-nav__header">
              <div className="mobile-nav__brand-group">
                <span className="mobile-nav__mark">MUNTAL</span>
                <span className="mobile-nav__tagline">Where Tomorrow&apos;s Leaders Shape Today&apos;s World</span>
              </div>
              <button
                type="button"
                className="mobile-nav__close"
                id="mobile-nav-close"
                ref={drawerCloseRef}
                aria-label="Close navigation menu"
                onClick={() => setIsMobileOpen(false)}
              >
                <span aria-hidden="true">✕</span>
              </button>
            </div>

            <div className="mobile-nav__body">
              <span className="mobile-nav__kicker">NAVIGATE</span>
              <nav className="mobile-nav__links" aria-label="Mobile menu links">
                {NAV_ITEMS.map((item) => (
                  <a
                    key={item.id}
                    href={`#${item.id}`}
                    className={`mobile-nav__link ${activeSection === item.id ? 'is-active' : ''}`}
                    aria-current={activeSection === item.id ? 'true' : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollTo(item.id);
                    }}
                  >
                    {item.label}
                  </a>
                ))}
              </nav>
            </div>

            <div className="mobile-nav__footer">
              <p className="mobile-nav__copyright">© 2027 MUNTAL. All rights reserved.</p>
              <p className="mobile-nav__author">
                Designed &amp; developed by <strong>Tolga Aydın</strong>
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
