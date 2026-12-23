/* ============================================================================
   animations.js — motion layer
   ----------------------------------------------------------------------------
   Four responsibilities:
     1. Hero intro — split the headline into per-char spans, run the intro.
     2. Scroll reveals — IntersectionObserver adds .in-view, --i staggers siblings.
     3. Active nav — IntersectionObserver highlights the section in view.
     4. Custom cursor — pointer-follow accent circle on fine-pointer devices.

   Every effect respects prefers-reduced-motion. If the user asks for less
   motion, we bail out entirely and let style.css/animations.css render the
   static end-states.
   ========================================================================== */

(() => {
  'use strict';

  /* ---------------------------------------------------- Motion prefs */

  // One shared check so every effect makes the same decision.
  const reduceMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const prefersReducedMotion = () => reduceMotionQuery.matches;

  // Fine pointer = mouse / trackpad. We only mount the custom cursor here.
  const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
  const hasFinePointer = () => finePointerQuery.matches;

  /* ---------------------------------------------------- Hero intro */

  // Split a string into per-character spans. Whitespace is preserved as a
  // non-breaking space span so the browser doesn't collapse it between chars.
  // Returns the HTML string; caller assigns it via innerHTML.
  const splitChars = (text) => {
    let delayIndex = 0;
    return Array.from(text).map((ch) => {
      // Collapse whitespace runs into a single visual space
      if (ch === ' ') {
        return `<span class="char char--space" aria-hidden="true">&nbsp;</span>`;
      }
      // Per-char delay: 24ms apart so 15 chars land in ~360ms of stagger.
      const delay = delayIndex * 24;
      delayIndex += 1;
      return `<span class="char" style="--d:${delay}ms">${ch}</span>`;
    }).join('');
  };

  // Screen readers should hear the name once, not read out individual letters.
  // We replace the visible text with an aria-labelled alternative.
  const setupHeroTitle = () => {
    const title = document.getElementById('heroTitle');
    if (!title) return;

    const text = title.dataset.text || title.textContent || '';
    if (!text.trim()) return;

    // Wrap the whole thing in an aria-label so assistive tech reads it clean.
    title.setAttribute('aria-label', text);
    // Inner spans are aria-hidden so the letter-by-letter DOM is skipped.
    title.innerHTML = `<span aria-hidden="true">${splitChars(text)}</span>`;
  };

  // Add .is-ready to <body> once fonts have loaded (or after a timeout). The
  // CSS keys the intro off this class, so it's the single "go" signal.
  const startHeroIntro = () => {
    if (prefersReducedMotion()) {
      // Reduced motion: skip the whole thing. CSS end-states handle it.
      document.body.classList.add('is-ready');
      return;
    }

    const fire = () => document.body.classList.add('is-ready');

    // document.fonts.ready resolves when all webfonts are done; without it,
    // FOUT would shift the character spans mid-animation.
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      // Race the font promise against a short cap so a slow CDN can't hang the hero.
      const timeout = new Promise((resolve) => setTimeout(resolve, 600));
      Promise.race([document.fonts.ready, timeout]).then(fire).catch(fire);
    } else {
      // No Font Loading API: fire on the next frame so layout has settled.
      requestAnimationFrame(fire);
    }
  };

  /* ---------------------------------------------------- Scroll reveals */

  // Assign a --i index to sibling [data-reveal] elements so their transition
  // delays cascade. Without this, a row of cards enters in perfect sync and
  // the effect reads as one block instead of a sequence.
  const staggerSiblings = () => {
    const groups = new Map();
    document.querySelectorAll('[data-reveal]').forEach((el) => {
      const parent = el.parentElement;
      if (!parent) return;
      if (!groups.has(parent)) groups.set(parent, []);
      groups.get(parent).push(el);
    });
    groups.forEach((children) => {
      children.forEach((el, i) => {
        // Cap the stagger at 6 so grids with 20 items don't take 2 seconds.
        el.style.setProperty('--i', String(Math.min(i, 6)));
      });
    });
  };

  const initScrollReveals = () => {
    const targets = document.querySelectorAll('[data-reveal]');
    if (!targets.length) return;

    // Reduced motion: reveal everything immediately, skip the observer.
    if (prefersReducedMotion()) {
      targets.forEach((el) => el.classList.add('in-view'));
      return;
    }

    // Observer config: reveal once the element is ~12% into the viewport,
    // and stop observing as soon as it's shown (no fade-out on the way up).
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('in-view');
        io.unobserve(entry.target);
      });
    }, {
      // -8% bottom margin pulls the trigger just before the element fully
      // clears the fold, which reads as "already in view" rather than "popped".
      rootMargin: '0px 0px -8% 0px',
      threshold: 0.12
    });

    targets.forEach((el) => io.observe(el));

    // If a user prefers reduced motion mid-session, kill the observer and
    // reveal everything. matchMedia change events are supported everywhere
    // we care about; the addEventListener fallback covers very old Safari.
    const onPrefChange = (e) => {
      if (!e.matches) return;
      io.disconnect();
      targets.forEach((el) => el.classList.add('in-view'));
    };
    if (typeof reduceMotionQuery.addEventListener === 'function') {
      reduceMotionQuery.addEventListener('change', onPrefChange);
    } else if (typeof reduceMotionQuery.addListener === 'function') {
      reduceMotionQuery.addListener(onPrefChange);
    }
  };

  /* ---------------------------------------------------- Active nav link */

  // Highlight the nav link for whichever section currently occupies the
  // top third of the viewport. Uses an observer rather than scroll math so
  // it stays correct when sections resize (images loading, filters firing).
  const initActiveNav = () => {
    const sections = document.querySelectorAll('main [id][data-section]');
    const links = document.querySelectorAll('[data-navlink]');
    if (!sections.length || !links.length) return;

    // Map of id -> link elements (desktop + overlay share the same ids).
    const linksById = new Map();
    links.forEach((a) => {
      const id = a.getAttribute('data-navlink');
      if (!linksById.has(id)) linksById.set(id, []);
      linksById.get(id).push(a);
    });

    const setActive = (id) => {
      linksById.forEach((nodes, key) => {
        const active = key === id;
        nodes.forEach((n) => n.classList.toggle('is-active', active));
      });
    };

    // Section visibility percentages are tracked so we always highlight the
    // one with the largest slice of the viewport, not just the first to enter.
    const visible = new Map();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        visible.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0);
      });
      let bestId = null;
      let bestRatio = 0;
      visible.forEach((ratio, id) => {
        if (ratio > bestRatio) { bestRatio = ratio; bestId = id; }
      });
      if (bestId) setActive(bestId);
    }, {
      // Multiple thresholds give us a smooth ratio readout between cutoffs.
      threshold: [0.15, 0.35, 0.55, 0.75],
      rootMargin: '-15% 0px -55% 0px'
    });

    sections.forEach((s) => io.observe(s));

    // Always start on Home so a reload at the top of the page looks right.
    setActive('home');
  };

  /* ---------------------------------------------------- Custom cursor */

  // Small accent circle that trails the pointer. Uses transform for movement
  // so it stays on the compositor thread. Hover detection is delegated on
  // document so it survives dynamically rendered cards and chips.
  const initCursor = () => {
    const cursor = document.getElementById('cursor');
    if (!cursor) return;

    // Never mount on touch devices or when motion is reduced.
    if (!hasFinePointer() || prefersReducedMotion()) return;

    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    let currentX = x;
    let currentY = y;

    // Trail factor: 1 = snap, 0 = frozen. 0.18 gives a soft, deliberate lag.
    const TRAIL = 0.18;

    const onMove = (e) => {
      x = e.clientX;
      y = e.clientY;
      if (!cursor.classList.contains('is-active')) cursor.classList.add('is-active');
    };

    // Interactive elements grow the cursor. We listen on capture so the
    // hover state updates even if an inner handler stops propagation.
    const HOVER_SELECTOR = 'a, button, [role="button"], .chip, [data-open-case]';
    const onOver = (e) => {
      if (e.target.closest?.(HOVER_SELECTOR)) cursor.classList.add('is-hovering');
    };
    const onOut = (e) => {
      if (e.target.closest?.(HOVER_SELECTOR)) cursor.classList.remove('is-hovering');
    };

    // Hide when the pointer leaves the window entirely.
    const onLeave = () => cursor.classList.remove('is-active');

    const tick = () => {
      currentX += (x - currentX) * TRAIL;
      currentY += (y - currentY) * TRAIL;
      // translate3d keeps this on the GPU layer.
      cursor.style.transform = `translate3d(${currentX}px, ${currentY}px, 0) translate(-50%, -50%)`;
      requestAnimationFrame(tick);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerover', onOver, { passive: true });
    window.addEventListener('pointerout',  onOut,  { passive: true });
    document.addEventListener('mouseleave', onLeave);
    requestAnimationFrame(tick);

    // If the user switches to a coarse pointer (e.g. tablet mode), stop.
    const onPointerChange = (e) => {
      if (!e.matches) return;
      cursor.classList.remove('is-active', 'is-hovering');
    };
    if (typeof finePointerQuery.addEventListener === 'function') {
      finePointerQuery.addEventListener('change', onPointerChange);
    }
  };

  /* ---------------------------------------------------- Marquee safety */

  // The marquee loop is pure CSS. The only thing JS needs to do is make sure
  // the track has content to loop; main.js already duplicated it. We just
  // pause the animation while the tab is hidden — a small win for battery.
  const initMarquee = () => {
    const track = document.getElementById('marqueeTrack');
    if (!track || prefersReducedMotion()) return;

    const setPaused = (paused) => {
      track.style.animationPlayState = paused ? 'paused' : 'running';
    };
    document.addEventListener('visibilitychange', () => {
      setPaused(document.hidden);
    });
  };

  /* ---------------------------------------------------- Boot */

  // Called on DOMContentLoaded. main.js dispatches 'site:ready' after it
  // populates the DOM, so we wait for that before observing dynamically
  // rendered cards.
  const init = () => {
    setupHeroTitle();
    startHeroIntro();

    // Nav/active state can start immediately — sections exist in the markup.
    initActiveNav();
    initCursor();
    initMarquee();

    // Stagger + scroll reveals must run AFTER main.js and filters.js have
    // injected cards and chips, otherwise they'd observe an empty grid.
    const onReady = () => {
      staggerSiblings();
      initScrollReveals();
    };

    // If main.js already fired (unlikely with defer order, but safe), run now.
    if (document.body.dataset.siteReady === 'true') {
      onReady();
    } else {
      document.addEventListener('site:ready', onReady, { once: true });
    }

    // filters.js also re-renders the social grid on chip clicks. New cards
    // need their stagger indices and reveal targets set. We re-run both when
    // filters tells us the grid changed.
    document.addEventListener('social:rendered', () => {
      staggerSiblings();
      // Only observe cards that aren't already .in-view; the observer from
      // initScrollReveals is scoped to the initial target set, so we create
      // a short-lived observer for the newly injected nodes.
      const fresh = document.querySelectorAll('[data-reveal]:not(.in-view)');
      if (!fresh.length) return;
      if (prefersReducedMotion()) {
        fresh.forEach((el) => el.classList.add('in-view'));
        return;
      }
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('in-view');
          io.unobserve(entry.target);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
      fresh.forEach((el) => io.observe(el));
    });
  };

  // defer means the DOM is parsed when this runs; still guard on readyState
  // so we behave correctly if the script is ever loaded dynamically.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();