import React from 'react';

const FOOTER_LINKS = [
  { id: 'hero', label: 'Home' },
  { id: 'letters', label: 'Letters' },
  { id: 'committees', label: 'Committees' },
  { id: 'team', label: 'Team' },
  { id: 'apply', label: 'Apply' },
];

export default function Footer() {
  const scrollToSection = (e, targetId) => {
    e.preventDefault();
    window.dispatchEvent(new CustomEvent('muntal:scrollTo', { detail: { targetId } }));
  };

  return (
    <footer className="site-footer" id="site-footer">
      <div className="site-footer__container">
        <div className="site-footer__top">
          <a
            href="#hero"
            className="site-footer__brand"
            onClick={(e) => scrollToSection(e, 'hero')}
          >
            <img
              src="/images/muntal-emblem.png"
              alt="MUNTAL emblem"
              className="site-footer__logo"
              width="58"
              height="58"
              loading="lazy"
              decoding="async"
            />
            <div className="site-footer__brand-text">
              <span className="site-footer__wordmark">MUNTAL</span>
              <span className="site-footer__tagline">Posel United Nations Conference</span>
              <span className="site-footer__hashtag">#DiplomacyatIndustry</span>
            </div>
          </a>

          <nav className="site-footer__nav-col" aria-label="Footer navigation">
            <span className="site-footer__nav-kicker">NAVIGATE</span>
            <div className="site-footer__nav">
              {FOOTER_LINKS.map((link) => (
                <a
                  key={link.id}
                  href={`#${link.id}`}
                  onClick={(e) => scrollToSection(e, link.id)}
                >
                  {link.label}
                </a>
              ))}
            </div>
          </nav>
        </div>

        <div className="site-footer__legal-row">
          <p className="site-footer__copyright">
            © 2027 MUNTAL · All rights reserved.
          </p>
          <p className="site-footer__location">Izmir, Türkiye</p>
        </div>
      </div>
    </footer>
  );
}
