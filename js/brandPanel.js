/* ============================================================================
   brandPanel.js — "Behind the Brand" slide-over
   ----------------------------------------------------------------------------
   Owns the #brandPanel dialog end to end. Renders a project's caseStudy into
   the panel, traps focus while open, handles ESC / backdrop / close-button
   dismissal, autoplays videos on open, pauses them on close, and restores
   focus to the element that triggered it.

   Public API:
     window.BrandPanel.open(project, triggerEl)
   ========================================================================== */

(() => {
  'use strict';

  /* ---------------------------------------------------- Element cache */
  // Grabbed lazily on first open so the script doesn't assume DOM order.
  const els = {};
  const cacheEls = () => {
    if (els.panel) return;
    els.panel       = document.getElementById('brandPanel');
    els.surface     = els.panel?.querySelector('.panel__surface');
    els.scroll      = document.getElementById('brandPanelScroll');
    els.eyebrow     = document.getElementById('brandPanelEyebrow');
    els.title       = document.getElementById('brandPanelTitle');
    els.meta        = document.getElementById('brandPanelMeta');
    els.cover       = document.getElementById('brandPanelCover');
    els.body        = document.getElementById('brandPanelBody');
    els.closeBtn    = els.panel?.querySelector('.panel__close');
  };

  /* ---------------------------------------------------- State */
  let lastTrigger = null;     // element to return focus to on close
  let openProject = null;     // currently rendered project
  const videos = [];          // live video elements in the panel

  /* ---------------------------------------------------- Utilities */

  const esc = (v) => String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const prefersReducedMotion = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Focusable-element query used by the focus trap. Excludes disabled and
  // tabindex="-1" elements, which are not part of the tab order.
  const FOCUSABLE = [
    'a[href]', 'button:not([disabled])', 'input:not([disabled])',
    'select:not([disabled])', 'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(',');

  const getFocusable = (root) =>
    Array.from(root.querySelectorAll(FOCUSABLE))
      .filter((el) => !el.hasAttribute('hidden') && el.offsetParent !== null);

  /* ---------------------------------------------------- Markup builders */

  // A single long-form text block. Skipped entirely when the field is empty,
  // so adding a caseStudy with just { overview, challenge } renders cleanly.
  const caseBlock = (label, text) => {
    if (!text || !String(text).trim()) return '';
    return `
      <section class="case-block">
        <h3 class="case-block__label">${esc(label)}</h3>
        <p>${esc(text)}</p>
      </section>`;
  };

  const deliverablesBlock = (list) => {
    if (!Array.isArray(list) || !list.length) return '';
    return `
      <section class="case-block">
        <h3 class="case-block__label">Deliverables</h3>
        <ul class="case-deliverables">
          ${list.map((d) => `<li>${esc(d)}</li>`).join('')}
        </ul>
      </section>`;
  };

  // Video block. MP4 is the primary source; WebM is optional. Both get a
  // poster so a missing file degrades to a still image, not a black box.
  // Autoplay is muted + playsinline per browser policy; the user can unmute
  // with the panel control, which then requires a click to start playing
  // from most browsers — that's expected, not a bug.
  const videoBlock = (v, index) => {
    if (!v || !v.src) return '';
    const poster = v.poster ? `poster="${esc(v.poster)}"` : '';
    const webm   = v.webm  ? `<source src="${esc(v.webm)}" type="video/webm">` : '';
    const caption = v.caption || '';
    const capId = `case-video-caption-${index}`;

    return `
      <figure class="case-video">
        <div class="case-video__frame">
          <video
            muted
            loop
            playsinline
            preload="metadata"
            ${poster}
            aria-label="${esc(caption || 'Logo animation')}"
            aria-describedby="${caption ? capId : ''}">
            <source src="${esc(v.src)}" type="video/mp4">
            ${webm}
          </video>
        </div>
        <figcaption class="case-video__controls">
          <span class="case-video__caption" ${caption ? `id="${capId}"` : ''}>${esc(caption)}</span>
          <div class="case-video__buttons">
            <button class="case-video__btn" type="button" data-video-action="toggle">Pause</button>
            <button class="case-video__btn" type="button" data-video-action="mute">Unmute</button>
          </div>
        </figcaption>
      </figure>`;
  };

  const videosBlock = (list) => {
    if (!Array.isArray(list) || !list.length) return '';
    return `
      <section class="case-videos" aria-label="Logo animations">
        ${list.map(videoBlock).join('')}
      </section>`;
  };

  const galleryBlock = (list, altBase) => {
    if (!Array.isArray(list) || !list.length) return '';
    return `
      <section class="case-gallery" aria-label="Project gallery">
        ${list.map((src, i) => `
          <img src="${esc(src)}" alt="${esc(altBase)} — image ${i + 1}"
               loading="lazy" decoding="async">
        `).join('')}
      </section>`;
  };

  /* ---------------------------------------------------- Render */

  const render = (project) => {
    const cs = project.caseStudy || {};
    const name = project.title || 'Brand Study';

    // Header
    els.eyebrow.textContent = 'Behind the Work';
    els.title.textContent   = name;

    // Meta line: client · year, with only the parts that exist
    const metaParts = [project.client, project.year].filter(Boolean);
    els.meta.textContent = metaParts.join(' · ');

    // Cover — swap only if the project defines one, otherwise fall back to
    // the thumbnail, otherwise hide the cover element entirely.
    const coverSrc = project.cover || project.thumbnail || '';
    if (coverSrc) {
      els.cover.src = coverSrc;
      els.cover.alt = `${name} — cover`;
      els.cover.parentElement.hidden = false;
    } else {
      els.cover.parentElement.hidden = true;
    }

    // Body — assemble section-by-section. Empty sections produce no HTML,
    // which is what makes caseStudy fields optional-safe.
    const blocks = [
      caseBlock('Overview',  cs.overview),
      caseBlock('Challenge', cs.challenge),
      caseBlock('Approach',  cs.approach),
      caseBlock('Outcome',   cs.outcome),
      videosBlock(cs.videos),
      caseBlock('Deeper Brand Info', cs.deeperInfo),
      deliverablesBlock(cs.deliverables),
      galleryBlock(project.gallery, name)
    ].filter(Boolean);

    // If the designer filled in only some fields, show what we have. If they
    // filled in nothing, tell the user rather than rendering an empty panel.
    els.body.innerHTML = blocks.length
      ? blocks.join('')
      : `<p class="case-block"><em>No case study details have been added for this project yet.</em></p>`;

    // Collect video elements for playback control
    videos.length = 0;
    els.body.querySelectorAll('video').forEach((v) => videos.push(v));
  };

  /* ---------------------------------------------------- Video controls */

  // Attempt autoplay. Browsers may still refuse for various reasons (rare
  // when muted + playsinline, but possible). Swallow the promise rejection
  // so we don't spam the console — the poster frame is the fallback.
  const playAll = () => {
    videos.forEach((v) => {
      v.muted = true;
      const p = v.play();
      if (p && typeof p.catch === 'function') p.catch(() => { /* poster shows */ });
      syncVideoButtons(v);
    });
  };

  const pauseAll = () => videos.forEach((v) => v.pause());

  // Keep the two per-video buttons in sync with the video's actual state.
  // Source of truth is the element, not our intent — the browser can fire
  // its own pause events (tab blur, policy) that we need to reflect.
  const syncVideoButtons = (v) => {
    const fig = v.closest('.case-video');
    if (!fig) return;
    const toggle = fig.querySelector('[data-video-action="toggle"]');
    const mute   = fig.querySelector('[data-video-action="mute"]');
    if (toggle) toggle.textContent = v.paused ? 'Play' : 'Pause';
    if (mute)   mute.textContent   = v.muted  ? 'Unmute' : 'Mute';
  };

  // Delegated click handling for all in-panel video controls. Survives any
  // re-render because it's bound once to the body container.
  const wireVideoControls = () => {
    els.body.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-video-action]');
      if (!btn) return;
      const v = btn.closest('.case-video')?.querySelector('video');
      if (!v) return;

      const action = btn.dataset.videoAction;
      if (action === 'toggle') {
        if (v.paused) {
          const p = v.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } else {
          v.pause();
        }
      } else if (action === 'mute') {
        v.muted = !v.muted;
        // Unmuting without a prior gesture is fine here because the click
        // itself is the gesture. No need to re-trigger play().
      }
      syncVideoButtons(v);
    });

    // Reflect browser-initiated state changes on the buttons.
    els.body.addEventListener('play',  (e) => { if (e.target.tagName === 'VIDEO') syncVideoButtons(e.target); }, true);
    els.body.addEventListener('pause', (e) => { if (e.target.tagName === 'VIDEO') syncVideoButtons(e.target); }, true);
    els.body.addEventListener('volumechange', (e) => { if (e.target.tagName === 'VIDEO') syncVideoButtons(e.target); }, true);
  };

  /* ---------------------------------------------------- Focus trap */

  // Keeps Tab and Shift+Tab inside the panel. Without this, a keyboard user
  // can tab out to the page behind the dialog, which is visually hidden but
  // still focusable.
  const onKeydownTrap = (e) => {
    if (e.key !== 'Tab') return;
    const focusable = getFocusable(els.surface);
    if (!focusable.length) { e.preventDefault(); return; }
    const first = focusable[0];
    const last  = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (e.shiftKey && active === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  /* ---------------------------------------------------- Open / close */

  // Elements behind the dialog should not be reachable. We apply `inert`
  // where supported (better than aria-hidden because it also blocks focus),
  // and fall back to aria-hidden for older engines.
  const setBackgroundInert = (inert) => {
    const targets = [
      document.querySelector('.site-header'),
      document.querySelector('main'),
      document.querySelector('.site-footer'),
      document.querySelector('.marquee')
    ].filter(Boolean);
    targets.forEach((el) => {
      if (inert) {
        if ('inert' in el) el.inert = true;
        else el.setAttribute('aria-hidden', 'true');
      } else {
        if ('inert' in el) el.inert = false;
        else el.removeAttribute('aria-hidden');
      }
    });
  };

  const open = (project, triggerEl) => {
    cacheEls();
    if (!els.panel || !project) return;

    // Refuse to open a second time while already animating in — re-opening
    // would double-play videos and confuse focus restoration.
    if (els.panel.classList.contains('is-open')) return;

    lastTrigger = triggerEl || null;
    openProject = project;

    render(project);

    // Unhide, then add .is-open on the next frame so the CSS transition
    // actually runs. `hidden` has display:grid (see style.css) which would
    // otherwise swallow the transition on the first open.
    els.panel.hidden = false;
    requestAnimationFrame(() => {
      els.panel.classList.add('is-open');
      // Move focus to the close button — the standard "first focusable" for
      // a dialog. Screen readers will announce the dialog title on mount.
      els.closeBtn?.focus();

      // Start videos after the panel is visibly open. Reduced-motion users
      // skip autoplay but keep manual controls, because the video itself is
      // the content, not decoration.
      if (!prefersReducedMotion()) playAll();
      else syncVideoButtonsAll();
    });

    setBackgroundInert(true);

    // Lock body scroll. Store the previous value so we can restore it
    // rather than assume it was empty (main.js may also have set it for
    // the mobile nav — unlikely to overlap, but defensive).
    els.panel.dataset.prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    document.addEventListener('keydown', onKeydownTrap);
    document.addEventListener('keydown', onGlobalKeydown);
    // Track the scroll position so we can restore it on close.
    els.panel.dataset.prevScrollY = String(window.scrollY);
  };

  const syncVideoButtonsAll = () => videos.forEach(syncVideoButtons);

  const close = () => {
    cacheEls();
    if (!els.panel || !els.panel.classList.contains('is-open')) return;

    els.panel.classList.remove('is-open');
    pauseAll();

    // Wait out the slide-out transition before hiding, or the panel would
    // disappear instantly. Timeout matches --dur-slow in style.css (620ms).
    const hideDelay = prefersReducedMotion() ? 0 : 620;
    window.setTimeout(() => {
      // Guard against a fast reopen: only hide if still closed.
      if (els.panel.classList.contains('is-open')) return;
      els.panel.hidden = true;
      // Clear heavy content so images/videos release their resources.
      els.body.innerHTML = '';
      videos.length = 0;
      els.cover.removeAttribute('src');
    }, hideDelay);

    setBackgroundInert(false);

    // Restore body scroll to whatever it was before.
    const prev = els.panel.dataset.prevBodyOverflow;
    document.body.style.overflow = prev ?? '';

    // Restore focus to the card that opened the panel, but only if it's
    // still in the DOM — filters.js may have swapped it out while the
    // panel was open.
    if (lastTrigger && document.contains(lastTrigger)) {
      lastTrigger.focus();
    }
    lastTrigger = null;
    openProject = null;

    document.removeEventListener('keydown', onKeydownTrap);
    document.removeEventListener('keydown', onGlobalKeydown);
  };

  // ESC closes the panel. Bound at document level rather than on the panel
  // itself because focus may be on a control that stops propagation.
  const onGlobalKeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    }
  };

  /* ---------------------------------------------------- Wiring */

  const init = () => {
    cacheEls();
    if (!els.panel) return;

    // Close button and backdrop share the same marker. The backdrop is a
    // sibling of the surface inside the dialog, so a click on it means
    // "outside the panel content" — safe to close.
    els.panel.addEventListener('click', (e) => {
      const trigger = e.target.closest('[data-panel-close]');
      if (trigger) close();
    });

    // If a video is missing (404), remove the whole figure rather than
    // leaving a black box with broken controls.
    els.body.addEventListener('error', (e) => {
      const v = e.target;
      if (v.tagName !== 'VIDEO' && v.tagName !== 'SOURCE') return;
      const fig = (v.tagName === 'VIDEO' ? v : v.closest('video'))?.closest('.case-video');
      if (fig) fig.hidden = true;
    }, true);
  };

  // Public API
  window.BrandPanel = { open, close };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();