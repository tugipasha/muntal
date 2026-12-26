import React, { useEffect, useRef } from 'react';

export default function ScrollProgressBar() {
  const barRef = useRef(null);

  useEffect(() => {
    let ticking = false;
    let totalScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);

    const measure = () => {
      totalScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
    };

    const updateProgress = () => {
      if (!barRef.current) return;
      if (totalScroll <= 0) {
        barRef.current.style.transform = 'scaleX(0)';
        return;
      }
      const ratio = Math.min(Math.max(window.scrollY / totalScroll, 0), 1);
      barRef.current.style.transform = `scaleX(${ratio})`;
    };

    const handleScroll = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          updateProgress();
          ticking = false;
        });
        ticking = true;
      }
    };

    const handleResize = () => {
      measure();
      updateProgress();
    };

    let resizeObserver = null;
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(document.documentElement);
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize, { passive: true });
    measure();
    updateProgress();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
    };
  }, []);

  return (
    <div className="scroll-progress-container" aria-hidden="true">
      <div
        className="scroll-progress-bar"
        ref={barRef}
        style={{ transform: 'scaleX(0)' }}
      />
    </div>
  );
}
