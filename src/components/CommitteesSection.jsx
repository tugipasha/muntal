import React, { useState, useEffect, useRef, useCallback } from 'react';
import { COMMITTEES } from '../committees-data.js';
import { computeCommitteeCardLayout, easeOutCubic, shortestStepDelta, normalizeAngle } from '../utils/carouselMath.js';

export default function CommitteesSection({ onOpenDossier }) {
  const total = COMMITTEES.length;
  const anglePerItem = 360 / total;

  const [currentStep, setCurrentStep] = useState(2);

  const sectionRef = useRef(null);
  const stageRef = useRef(null);
  const trackRef = useRef(null);
  const cylinderState = useRef({ angle: -2 * (360 / total) });
  const currentStepRef = useRef(2);
  const tweenRafRef = useRef(null);
  const dragSuppressClickUntilRef = useRef(0);
  const isInteractingRef = useRef(false);
  const isDraggingRef = useRef(false);
  const autoRotateTimerRef = useRef(null);
  const onOpenDossierRef = useRef(onOpenDossier);
  onOpenDossierRef.current = onOpenDossier;

  const stopTween = useCallback(() => {
    if (tweenRafRef.current) {
      cancelAnimationFrame(tweenRafRef.current);
      tweenRafRef.current = null;
    }
  }, []);

  // Position committee cards on the 3D revolving cylinder
  const renderCylinder = useCallback((angleDeg) => {
    if (!trackRef.current) return;
    const cards = trackRef.current.querySelectorAll('.committees-cylinder-card');
    if (!cards.length) return;

    const width = window.innerWidth;

    cards.forEach((card, idx) => {
      const { x, z, rotateY, scale, opacity, zIndex, isCenter, isAdjacent } =
        computeCommitteeCardLayout(idx, angleDeg, anglePerItem, width);

      const effectiveZ = isCenter ? z + 36 : z - 28;
      card.classList.toggle('is-active', isCenter);
      card.classList.toggle('is-adjacent', isAdjacent);
      if (isCenter) card.setAttribute('aria-current', 'true');
      else card.removeAttribute('aria-current');
      card.style.pointerEvents = isCenter || isAdjacent ? 'auto' : 'none';
      card.style.visibility = opacity === 0 ? 'hidden' : 'visible';
      card.style.transform = `translate3d(${x}px, 0, ${effectiveZ}px) rotateY(${rotateY}deg) scale(${scale})`;
      card.style.opacity = opacity;
      card.style.zIndex = isCenter ? 200 : zIndex;
    });
  }, [anglePerItem]);

  // Smooth rotation animation to target step
  const rotateToStep = useCallback((step, animate = true) => {
    const targetAngle = -step * anglePerItem;
    currentStepRef.current = step;
    setCurrentStep(step);
    stopTween();

    if (animate) {
      const startAngle = cylinderState.current.angle;
      const startTime = performance.now();
      const duration = 850;

      const stepFrame = (now) => {
        const t = Math.min(1, (now - startTime) / duration);
        const eased = easeOutCubic(t);
        cylinderState.current.angle = startAngle + (targetAngle - startAngle) * eased;
        renderCylinder(cylinderState.current.angle);

        if (t < 1) {
          tweenRafRef.current = requestAnimationFrame(stepFrame);
        } else {
          tweenRafRef.current = null;
          const safeStep = ((step % total) + total) % total;
          currentStepRef.current = safeStep;
          setCurrentStep(safeStep);
          cylinderState.current.angle = -safeStep * anglePerItem;
          renderCylinder(cylinderState.current.angle);
        }
      };

      tweenRafRef.current = requestAnimationFrame(stepFrame);
    } else {
      cylinderState.current.angle = targetAngle;
      renderCylinder(cylinderState.current.angle);
    }
  }, [anglePerItem, total, renderCylinder, stopTween]);

  const next = useCallback(() => {
    rotateToStep(currentStep + 1, true);
  }, [currentStep, rotateToStep]);

  const prev = useCallback(() => {
    rotateToStep(currentStep - 1, true);
  }, [currentStep, rotateToStep]);

  const goToIndex = useCallback((targetIndex) => {
    const normDiff = shortestStepDelta(currentStep, targetIndex, total);
    rotateToStep(currentStep + normDiff, true);
  }, [currentStep, total, rotateToStep]);

  // Initial layout and resize handler
  useEffect(() => {
    renderCylinder(cylinderState.current.angle);

    const handleResize = () => {
      renderCylinder(cylinderState.current.angle);
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
      stopTween();
    };
  }, [renderCylinder, stopTween]);

  // Auto-rotation interval: rotates continuously every 3.8s ONLY when visible on screen
  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    let isVisible = false;

    const stopAutoRotate = () => {
      if (autoRotateTimerRef.current) {
        clearInterval(autoRotateTimerRef.current);
        autoRotateTimerRef.current = null;
      }
    };

    const startAutoRotate = () => {
      stopAutoRotate();
      if (!isVisible) return;
      autoRotateTimerRef.current = setInterval(() => {
        if (!isInteractingRef.current && !isDraggingRef.current && isVisible) {
          next();
        }
      }, 3800);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
        if (isVisible) {
          startAutoRotate();
        } else {
          stopAutoRotate();
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      stopAutoRotate();
    };
  }, [next]);

  // Touch and Mouse drag gesture to spin the cylinder freely without breaking vertical scroll
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTime = 0;
    let velocityX = 0;
    let startAngle = 0;
    let maxMove = 0;
    let tapStartTime = 0;
    let tapTargetCard = null;
    let wasMidTween = false;
    let isPointerDown = false;
    let gestureAxis = null; // 'x' | 'y' | null
    let activePointerType = null; // 'touch' | 'mouse'
    let lastTouchTime = 0;
    let resumeTimeout = null;

    const handlePause = () => {
      isInteractingRef.current = true;
      if (resumeTimeout) clearTimeout(resumeTimeout);
    };

    const handleResume = () => {
      if (resumeTimeout) clearTimeout(resumeTimeout);
      resumeTimeout = setTimeout(() => {
        isInteractingRef.current = false;
      }, 3200);
    };

    const onPointerEnter = (e) => {
      if (e.pointerType === 'mouse') handlePause();
    };

    const onPointerLeave = (e) => {
      if (e.pointerType === 'mouse') handleResume();
    };

    const findCardIndexFromEvent = (target, clientX, clientY) => {
      const direct = target?.closest?.('.committees-cylinder-card');
      if (direct && direct.dataset.index !== undefined) {
        return Number(direct.dataset.index);
      }
      if (typeof clientX === 'number' && typeof clientY === 'number') {
        const hit = document.elementFromPoint(clientX, clientY)?.closest?.('.committees-cylinder-card');
        if (hit && hit.dataset.index !== undefined) {
          return Number(hit.dataset.index);
        }
      }
      return -1;
    };

    const handleTapCard = (idx) => {
      if (idx < 0 || idx >= total) return;
      const baseAngle = idx * anglePerItem;
      const norm = normalizeAngle(baseAngle + cylinderState.current.angle);
      if (Math.abs(norm) < anglePerItem * 0.85) {
        // Always snap cleanly to the tapped committee and open its dossier immediately
        const normDiff = shortestStepDelta(currentStepRef.current, idx, total);
        if (normDiff !== 0 || Math.abs(norm) > 0.5) {
          rotateToStep(idx, false);
        }
        onOpenDossierRef.current?.(idx);
      } else {
        const normDiff = shortestStepDelta(currentStepRef.current, idx, total);
        rotateToStep(currentStepRef.current + normDiff, true);
      }
    };

    const beginDrag = (clientX, clientY, type, target) => {
      handlePause();
      wasMidTween = Boolean(tweenRafRef.current);
      startX = clientX;
      startY = clientY;
      lastX = clientX;
      tapStartTime = performance.now();
      lastTime = tapStartTime;
      maxMove = 0;
      tapTargetCard = type === 'touch' ? target?.closest?.('.committees-cylinder-card') || null : null;
      velocityX = 0;
      startAngle = cylinderState.current.angle;
      isPointerDown = true;
      activePointerType = type;
      gestureAxis = type === 'mouse' ? 'x' : null;
      isDraggingRef.current = false;
      stopTween();
    };

    const moveDrag = (clientX, clientY, e) => {
      if (!isPointerDown) return;
      const diffX = clientX - startX;
      const diffY = clientY - startY;
      const dist = Math.hypot(diffX, diffY);
      if (dist > maxMove) maxMove = dist;

      if (gestureAxis === null) {
        // Generous 14px deadzone so natural thumb wobble never cancels a tap
        if (Math.abs(diffX) < 14 && Math.abs(diffY) < 14) return;
        gestureAxis = Math.abs(diffX) >= Math.abs(diffY) ? 'x' : 'y';
      }

      if (gestureAxis === 'y') {
        // Vertical scroll intent: release carousel drag immediately
        isPointerDown = false;
        isDraggingRef.current = false;
        activePointerType = null;
        tapTargetCard = null;
        if (wasMidTween) {
          const nearestStep = Math.round(-cylinderState.current.angle / anglePerItem);
          rotateToStep(nearestStep, true);
        }
        handleResume();
        return;
      }

      if (e && e.cancelable) {
        e.preventDefault();
      }

      if (Math.abs(diffX) > 14) {
        isDraggingRef.current = true;
      }

      const now = performance.now();
      const dt = Math.max(now - lastTime, 1);
      velocityX = (clientX - lastX) / dt;
      lastX = clientX;
      lastTime = now;

      const dragSensitivity = window.innerWidth < 768 ? 200 : 320;
      const deltaAngle = (diffX / dragSensitivity) * anglePerItem;
      cylinderState.current.angle = startAngle + deltaAngle;
      renderCylinder(cylinderState.current.angle);
    };

    const finishDrag = (clientX, clientY, cancelled = false, pointerType = activePointerType) => {
      if (!isPointerDown) return;
      const wasHorizontal = gestureAxis === 'x';
      const didDrag = isDraggingRef.current;
      const elapsed = performance.now() - tapStartTime;
      const savedCard = tapTargetCard;
      const savedMaxMove = maxMove;
      const savedWasMidTween = wasMidTween;

      isPointerDown = false;
      gestureAxis = null;
      activePointerType = null;
      tapTargetCard = null;
      wasMidTween = false;

      // Direct, instant tap handling on touch devices (never rely on flaky synthetic click over 3D CSS)
      if (pointerType === 'touch' && !cancelled && !didDrag && savedMaxMove <= 14 && elapsed < 650) {
        const tappedIdx = findCardIndexFromEvent(savedCard, clientX, clientY);
        isDraggingRef.current = false;
        dragSuppressClickUntilRef.current = performance.now() + 500;
        if (tappedIdx >= 0) {
          handleTapCard(tappedIdx);
        } else if (savedWasMidTween) {
          const nearestStep = Math.round(-cylinderState.current.angle / anglePerItem);
          rotateToStep(nearestStep, true);
        }
        handleResume();
        return;
      }

      if (didDrag && wasHorizontal) {
        dragSuppressClickUntilRef.current = performance.now() + 360;
      }
      isDraggingRef.current = false;

      if (wasHorizontal && !cancelled) {
        const diffX = clientX - startX;
        const startStep = Math.round(-startAngle / anglePerItem);
        const draggedStep = Math.round(-cylinderState.current.angle / anglePerItem);

        if (draggedStep !== startStep) {
          rotateToStep(draggedStep, true);
        } else if (Math.abs(diffX) > 28 || Math.abs(velocityX) > 0.35) {
          if (diffX < 0 || velocityX < -0.35) rotateToStep(currentStepRef.current + 1, true);
          else rotateToStep(currentStepRef.current - 1, true);
        } else {
          rotateToStep(startStep, true);
        }
      } else if (wasHorizontal || savedWasMidTween) {
        const nearestStep = Math.round(-cylinderState.current.angle / anglePerItem);
        rotateToStep(nearestStep, true);
      }

      handleResume();
    };

    const onTouchStart = (e) => {
      if (e.touches.length !== 1) {
        if (isPointerDown && activePointerType === 'touch') {
          finishDrag(lastX, startY, true, 'touch');
        }
        return;
      }
      lastTouchTime = performance.now();
      const t = e.touches[0];
      beginDrag(t.clientX, t.clientY, 'touch', e.target);
    };

    const onTouchMove = (e) => {
      if (!isPointerDown || activePointerType !== 'touch') return;
      if (e.touches.length !== 1) {
        finishDrag(lastX, startY, true, 'touch');
        return;
      }
      lastTouchTime = performance.now();
      const t = e.touches[0];
      moveDrag(t.clientX, t.clientY, e);
    };

    const onTouchEnd = (e) => {
      if (!isPointerDown || activePointerType !== 'touch') return;
      lastTouchTime = performance.now();
      const t = e.changedTouches[0];
      finishDrag(t ? t.clientX : lastX, t ? t.clientY : startY, false, 'touch');
    };

    const onTouchCancel = () => {
      if (!isPointerDown || activePointerType !== 'touch') return;
      finishDrag(lastX, startY, true, 'touch');
    };

    const onMouseDown = (e) => {
      if (e.button !== 0) return;
      if (performance.now() - lastTouchTime < 500) return;
      beginDrag(e.clientX, e.clientY, 'mouse', e.target);
    };

    const onMouseMove = (e) => {
      if (isPointerDown && activePointerType === 'mouse') {
        moveDrag(e.clientX, e.clientY, e);
      }
    };

    const onMouseUp = (e) => {
      if (isPointerDown && activePointerType === 'mouse') {
        finishDrag(e.clientX, e.clientY, false, 'mouse');
      }
    };

    stage.addEventListener('pointerenter', onPointerEnter);
    stage.addEventListener('pointerleave', onPointerLeave);
    stage.addEventListener('touchstart', onTouchStart, { passive: true });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('touchend', onTouchEnd, { passive: true });
    stage.addEventListener('touchcancel', onTouchCancel, { passive: true });
    stage.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      stage.removeEventListener('pointerenter', onPointerEnter);
      stage.removeEventListener('pointerleave', onPointerLeave);
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('touchend', onTouchEnd);
      stage.removeEventListener('touchcancel', onTouchCancel);
      stage.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      if (resumeTimeout) clearTimeout(resumeTimeout);
    };
  }, [anglePerItem, renderCylinder, rotateToStep, stopTween, total]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!sectionRef.current) return;
      const rect = sectionRef.current.getBoundingClientRect();
      const inView = rect.top < window.innerHeight && rect.bottom > 0;
      if (inView) {
        if (e.key === 'ArrowLeft') prev();
        else if (e.key === 'ArrowRight') next();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [prev, next]);

  const activateCard = useCallback((idx) => {
    const baseAngle = idx * anglePerItem;
    const norm = normalizeAngle(baseAngle + cylinderState.current.angle);
    if (Math.abs(norm) < anglePerItem * 0.85) {
      onOpenDossier && onOpenDossier(idx);
    } else {
      goToIndex(idx);
    }
  }, [anglePerItem, goToIndex, onOpenDossier]);

  return (
    <section
      className="section committees-section"
      id="committees"
      ref={sectionRef}
      aria-label="Committees"
    >
      <div className="team-editorial-backdrop" aria-hidden="true">
        <div className="team-backdrop-glow"></div>
        <div className="team-backdrop-grid"></div>
      </div>

      <div className="committees__container">
        <div className="committees__header">
          <div className="committees__meta-row">
            <span className="committees__label reveal-text">02 — COMMITTEES</span>
            <span className="committees__hashtag reveal-text">#DiplomaticArchitecture</span>
          </div>
        </div>

        <div className="committees-cylinder-stage-wrapper">
          <div className="committees-cylinder-stage" ref={stageRef}>
            <div className="committees-cylinder-track" ref={trackRef}>
              {COMMITTEES.map((comm, idx) => (
                <div
                  key={comm.id}
                  className="committees-cylinder-card"
                  data-index={idx}
                  role="button"
                  tabIndex={0}
                  aria-label={`View ${comm.code}, ${comm.name}`}
                  onClick={() => {
                    if (isDraggingRef.current || performance.now() < dragSuppressClickUntilRef.current) return;
                    activateCard(idx);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      activateCard(idx);
                    }
                  }}
                >
                  <div className="team-poster-frame">
                    <div className="team-poster__photo-wrapper">
                      <picture className="team-poster__picture">
                        <source srcSet={comm.image.replace(/\.jpe?g$/i, '.avif')} type="image/avif" />
                        <source srcSet={comm.image.replace(/\.jpe?g$/i, '.webp')} type="image/webp" />
                        <img
                          src={comm.image}
                          alt={`${comm.code} — ${comm.name}`}
                          className="team-poster__photo committee-poster__photo"
                          loading="lazy"
                          decoding="async"
                          width="300"
                          height="400"
                          draggable="false"
                        />
                      </picture>
                    </div>
                    <div className="team-poster__sheen" aria-hidden="true"></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
