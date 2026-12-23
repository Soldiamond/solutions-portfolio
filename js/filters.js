/* ============================================================================
   filters.js — social sub-category chips + FLIP animation
   ----------------------------------------------------------------------------
   Owns the Social section's chip row and its grid state. Renders every social
   card once, then toggles visibility when a chip is clicked. Uses the FLIP
   technique (First, Last, Invert, Play) so the remaining cards animate from
   their old grid positions to their new ones instead of jumping.

   Public API (consumed by main.js):
     window.SocialFilters.mount(items, cardMarkup)
       items:      array of PROJECTS entries with category === "social"
       cardMarkup: template function (project) => HTML string
   ========================================================================== */

(() => {
  'use strict';

  /* ---------------------------------------------------- Filter definitions */
  // Add a new chip here AND use the same value in content.js `subcategory`.
  // Nothing else needs to change: chips, filter logic, and status text all
  // read from this list.
  const SUBCATEGORIES = [
    { value: 'all',         label: 'All' },
    { value: 'church',      label: 'Church' },
    { value: 'real-estate', label: 'Real Estate' },
    { value: 'fintech',     label: 'Fintech' },
    { value: 'food',        label: 'Food' },
    { value: 'product',     label: 'Products' },
    { value: 'awareness',   label: 'Awareness' }
  ];

  // Matches the transition duration on .card.is-flipping in animations.css.
  // Used only to schedule the cleanup that removes the class.
  const FLIP_DURATION = 480;

  const prefersReducedMotion = () =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------------------------------------------- FLIP primitives */

  /**
   * Snap an element to an inverted state with transitions disabled, force a
   * layout commit, then release the transition so the browser animates from
   * the inverted state back to the element's natural position.
   *
   *   el:                element to animate
   *   invertTransform:   the inverted CSS transform (e.g. translate(dx, dy))
   */
  const flipPlay = (el, invertTransform) => {
    // Add the transition-bearing class, then override it with transition:none
    // so the invert is a synchronous snap rather than an animated move.
    el.classList.add('is-flipping');
    el.style.transitionProperty = 'none';
    el.style.transform = invertTransform;

    // Reading offsetWidth forces the browser to commit the inverted transform
    // as the current computed value. Without this the next two style changes
    // would be coalesced and no transition would fire.
    void el.offsetWidth;

    // Re-enable the class's transition (by clearing the inline override) and
    // clear the inverted transform. The browser interpolates from the current
    // computed transform (the invert) to the natural one.
    el.style.transitionProperty = '';
    el.style.transform = '';

    // Remove the class once the transition window has elapsed.
    window.setTimeout(() => {
      el.classList.remove('is-flipping');
    }, FLIP_DURATION + 20);
  };

  /**
   * Run a visibility mutation inside a FLIP cycle.
   *   grid:    the grid container (kept for signature clarity / future use)
   *   cardEls: every card in the grid
   *   mutate:  callback that toggles display on the cards
   */
  const runFlip = (grid, cardEls, mutate) => {
    // Reduced motion: skip the whole performance, just apply the change.
    if (prefersReducedMotion()) {
      mutate();
      return;
    }

    // FIRST — snapshot positions of cards that are currently visible.
    // display:none elements return a zero-size rect, so we filter them out.
    const firstRects = new Map();
    cardEls.forEach((el) => {
      if (el.style.display !== 'none') {
        firstRects.set(el, el.getBoundingClientRect());
      }
    });

    // MUTATE — apply the new visibility.
    mutate();

    // LAST + INVERT + PLAY — for cards that were visible before and after,
    // compute how far they moved and animate from the old spot to the new.
    cardEls.forEach((el) => {
      const oldRect = firstRects.get(el);
      const isVisible = el.style.display !== 'none';

      // Card is still visible: FLIP it.
      if (oldRect && isVisible) {
        const newRect = el.getBoundingClientRect();
        const dx = oldRect.left - newRect.left;
        const dy = oldRect.top  - newRect.top;

        // Ignore sub-pixel movement — animating those causes visible shimmer.
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          flipPlay(el, `translate(${dx}px, ${dy}px)`);
        }
      }

      // Cards that just appeared or just disappeared are NOT animated here.
      //   - Entering cards are handled by the reveal system: once visible,
      //     the IntersectionObserver adds .in-view and they fade in.
      //   - Leaving cards would need absolute positioning to animate out
      //     without disturbing the reflow; the FLIP on their neighbours
      //     already carries the motion, so we hide them instantly.
    });
  };

  /* ---------------------------------------------------- Mount */

  const mount = (items, cardMarkup) => {
    const grid     = document.getElementById('socialGrid');
    const chipsEl  = document.getElementById('socialFilters');
    const statusEl = document.getElementById('socialStatus');
    if (!grid || !chipsEl) return;

    // The static HTML declares role="tablist" on the container. A tablist
    // contract requires tabpanels, and each chip to be a tab — neither is
    // true here. The correct ARIA for filter pills is a group of toggle
    // buttons with aria-pressed. We correct the role here rather than
    // shipping a misleading contract.
    chipsEl.setAttribute('role', 'group');

    // Render every social card up front. Filtering only toggles visibility,
    // which keeps the FLIP maths simple and preserves reveal state across
    // filter changes.
    grid.innerHTML = items.map(cardMarkup).join('');

    // Cache element + data pairs. Matching by id avoids relying on DOM order.
    const cards = Array.from(grid.querySelectorAll('.card'))
      .map((el) => {
        const project = items.find((p) => p.id === el.dataset.project);
        return project ? { el, project } : null;
      })
      .filter(Boolean);

    const cardEls = cards.map((c) => c.el);

    // Empty-state paragraph lives just after the grid so it doesn't pollute
    // the grid's children list (which the FLIP loop relies on).
    const emptyEl = document.createElement('p');
    emptyEl.className = 'grid__empty';
    emptyEl.hidden = true;
    emptyEl.textContent = 'No projects in this category yet.';
    grid.insertAdjacentElement('afterend', emptyEl);

    // Build the chip row. Roving tabindex: only the active chip is tabbable;
    // arrow keys move between them. This matches the ARIA tablist pattern
    // for automatic activation, applied to a button group.
    chipsEl.innerHTML = SUBCATEGORIES.map((s) => {
      const selected = s.value === 'all';
      return `<button type="button" class="chip"
                data-filter="${s.value}"
                aria-pressed="${selected}"
                tabindex="${selected ? 0 : -1}">${s.label}</button>`;
    }).join('');

    const chipButtons = () => Array.from(chipsEl.querySelectorAll('[data-filter]'));

    let currentValue = 'all';
    // Real-estate projects live in Brand Identity; keep them out of the
    // default All view here, they appear under their own chip.
    cards.forEach(({ el, project }) => {
      if (project.category !== 'social') el.style.display = 'none';
    });

    // Announce the current filter + match count via the aria-live status node.
    const updateStatus = (count) => {
      if (!statusEl) return;
      const label = SUBCATEGORIES.find((s) => s.value === currentValue)?.label || currentValue;
      statusEl.textContent = `${count} ${count === 1 ? 'project' : 'projects'} — ${label}`;
    };

    const applyFilter = (value) => {
      if (value === currentValue) return;
      currentValue = value;

      // Update chip state and roving tabindex together so a chip that is
      // selected is also the one Tab lands on.
      chipButtons().forEach((btn) => {
        const selected = btn.dataset.filter === value;
        btn.setAttribute('aria-pressed', String(selected));
        btn.tabIndex = selected ? 0 : -1;
      });

      // Count matches before mutating, so we can update the status and
      // empty-state without a second pass.
      const matchingCount = cards.reduce(
        (n, { project }) => n + ((value === 'all' ? project.category === 'social' : project.subcategory === value) ? 1 : 0),
        0
      );

      runFlip(grid, cardEls, () => {
        cards.forEach(({ el, project }) => {
          const matches = value === 'all' ? project.category === 'social' : project.subcategory === value;
          // Inline display is used (rather than the `hidden` attribute)
          // because .card sets display:flex, which overrides the UA's
          // default [hidden]{display:none}. Setting display:'' reverts to
          // the class-provided value.
          el.style.display = matches ? '' : 'none';
        });
      });

      emptyEl.hidden = matchingCount > 0;
      updateStatus(matchingCount);
    };

    // Click delegation — one listener for the whole chip row, so the chips
    // could be replaced without rebinding.
    chipsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (btn) applyFilter(btn.dataset.filter);
    });

    // Arrow-key navigation with automatic activation. Home/End jump to the
    // ends. Tab still lands on the currently-selected chip via roving tabindex.
    chipsEl.addEventListener('keydown', (e) => {
      const buttons = chipButtons();
      const idx = buttons.indexOf(document.activeElement);
      if (idx === -1) return;

      let nextIdx = null;
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown': nextIdx = (idx + 1) % buttons.length; break;
        case 'ArrowLeft':
        case 'ArrowUp':   nextIdx = (idx - 1 + buttons.length) % buttons.length; break;
        case 'Home':      nextIdx = 0; break;
        case 'End':       nextIdx = buttons.length - 1; break;
      }
      if (nextIdx === null) return;

      e.preventDefault();
      const next = buttons[nextIdx];
      next.focus();
      applyFilter(next.dataset.filter);
    });

    // Initial announcement so the count is read when the section first
    // becomes visible.
    updateStatus(cards.filter(({ project }) => project.category === 'social').length);
  };

  // Public API. Exposed so main.js can hand us the social projects and its
  // own card template — keeping one consistent renderer for all sections.
  window.SocialFilters = { mount, SUBCATEGORIES };
})();