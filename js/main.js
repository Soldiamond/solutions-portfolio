/* ============================================================================
   main.js — content loader + renderer
   ----------------------------------------------------------------------------
   Reads window.SITE and window.PROJECTS (set by content.js), injects theme
   variables, and renders every section from data. No section of the page
   hardcodes project cards; if a project doesn't exist in content.js, it
   doesn't exist on the page.
   ========================================================================== */

(() => {
  'use strict';

  const SITE     = window.SITE     || {};
  const PROJECTS = window.PROJECTS || [];
  const designer = SITE.designer   || {};
  const theme    = SITE.theme      || {};

  /* ----------------------------------------------------------- Utilities */

  // Escape user-controlled strings before they enter innerHTML.
  // Content is authored by the designer, but this keeps a stray "<" from
  // breaking markup and closes the door on injected script via content.js.
  const esc = (v) => String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  // Resolve an image path. Returns '' when the path is missing so <img> stays
  // empty and the browser shows the element background instead of a broken icon.
  const img = (p) => (typeof p === 'string' && p.trim()) ? esc(p.trim()) : '';

  // alt fallback: use the project's title, since the designer didn't specify one
  const alt = (p, fallback) => esc(p?.title || fallback || '');

  const $  = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ---------------------------------------------------- Theme injection */
  // SITE.theme values become CSS custom properties on :root. Every color in
  // the stylesheet derives from these three, so this is the entire rebrand.
  const applyTheme = () => {
    const root = document.documentElement.style;
    if (theme.accent)      root.setProperty('--accent', theme.accent);
    if (theme.bg)          root.setProperty('--bg', theme.bg);
    if (theme.text)        root.setProperty('--text', theme.text);
    if (theme.fontHeading) root.setProperty('--font-heading', theme.fontHeading);
    if (theme.fontBody)    root.setProperty('--font-body', theme.fontBody);

    // Keep the mobile browser chrome in sync with the background color
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme && theme.bg) metaTheme.setAttribute('content', theme.bg);
  };

  /* ---------------------------------------------------- Static content */
  // Section registry drives both the nav and the IntersectionObserver that
  // highlights the active link. Add a section id here and both pick it up.
  const SECTIONS = [
    { id: 'home',           label: 'Home' },
    { id: 'featured',       label: 'Featured' },
    { id: 'brand-identity', label: 'Brand' },
    { id: 'logo',           label: 'Logo' },
    { id: 'editorial',      label: 'Editorial' },
    { id: 'social',         label: 'Social' },
    { id: 'about',          label: 'About' },
    { id: 'contact',        label: 'Contact' }
  ];

  const renderNav = () => {
    const links = SECTIONS.map(({ id, label }) =>
      `<li><a class="nav__link" href="#${id}" data-navlink="${id}">${esc(label)}</a></li>`
    ).join('');
    const desktop = $('#navList');
    const overlay = $('#navOverlayList');
    if (desktop) desktop.innerHTML = links;
    if (overlay) overlay.innerHTML = links;

    // Logo text uses the designer's name; fall back to a neutral label.
    const logoText = $('#logoText');
    if (logoText) logoText.textContent = designer.name || 'Portfolio';

    // Socials inside the mobile overlay
    const overlaySocials = $('#navOverlaySocials');
    if (overlaySocials && Array.isArray(designer.socials)) {
      overlaySocials.innerHTML = designer.socials.map(s =>
        `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}</a>`
      ).join('');
    }
  };

  const renderHero = () => {
    const name = designer.name || 'Solution Abiola';
    const title = $('#heroTitle');
    // The headline is split into per-character spans by animations.js.
    // We just supply the text; keep it here so translations/copy changes stay in one place.
    if (title) title.dataset.text = name;

    const tag = $('#heroTagline');
    if (tag) tag.textContent = designer.tagline || 'Bringing Ideas to Life One Pixel at a time';

    const yearEl = $('#heroYear');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  };

  const renderMarquee = () => {
    const track = $('#marqueeTrack');
    if (!track) return;
    // A phrase list assembled from SITE so it never has to be edited in HTML.
    const words = [
      designer.tagline || 'Graphic Design',
      'Brand Identity',
      'Editorial',
      'Art Direction',
      'Social Media Campaigns',
      'LogoMarks'
    ];
    // Content is duplicated for a seamless -50% loop. Aria-hidden on the
    // container means screen readers skip the whole strip.
    const row = words.map(w => `<span>${esc(w)}</span>`).join('');
    track.innerHTML = row + row;
  };

  /* ---------------------------------------------------- Card renderers */

  // Featured / brand / editorial / social cards share structure and differ
  // only in modifiers and whether they show the case-study CTA.
  const cardMarkup = (p) => {
    const thumb = img(p.thumbnail);
    const tags  = Array.isArray(p.tags) && p.tags.length
      ? `<ul class="card__tags">${p.tags.map(t => `<li class="card__tag">${esc(t)}</li>`).join('')}</ul>`
      : '';

    const year   = p.year   ? `<span>${esc(p.year)}</span>`   : '';
    const client = p.client ? `<span>${esc(p.client)}</span>` : '';

   const hasCase = p.caseStudy && typeof p.caseStudy === 'object';
    
    // Determine the button text based on the category
    const ctaLabel = 
      p.category === 'social' ? 'View Campaign' : 
      p.category === 'editorial' ? 'View Spread' : 
      p.category === 'logo' ? 'View Logo System' : 
      'View Brand Study';

    const cta = hasCase
      ? `<button class="card__cta" type="button" data-open-case="${esc(p.id)}" aria-haspopup="dialog">
           <span>${ctaLabel}</span>
           <svg viewBox="0 0 16 16" aria-hidden="true" width="14" height="14">
             <path d="M2 8h11M9 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.5"
                   stroke-linecap="round" stroke-linejoin="round"/>
           </svg>
         </button>`
      : '';

    // The whole card is not a link because there's no per-project page.
    // Cards are articles; interaction is via the CTA button (brand) or hover.
    return `
      <article class="card card--${esc(p.category)}" data-project="${esc(p.id)}" data-reveal>
        <div class="card__media">
          ${thumb
            ? `<img src="${thumb}" alt="${alt(p, 'Project thumbnail')}" loading="lazy" decoding="async" width="800" height="1000">`
            : `<div class="card__media-fallback" aria-hidden="true"></div>`}
        </div>
        <div class="card__body">
          <div class="card__meta">${year}${client}</div>
          <h3 class="card__title">${esc(p.title || 'Untitled')}</h3>
          ${tags}
          ${cta}
        </div>
      </article>`;
  };

  const renderGrid = (selector, items, emptyMessage) => {
    const grid = $(selector);
    if (!grid) return;
    if (!items.length) {
      grid.innerHTML = emptyMessage
        ? `<p class="grid__empty">${esc(emptyMessage)}</p>`
        : '';
      return;
    }
    grid.innerHTML = items.map(cardMarkup).join('');
  };

  const renderAllGrids = () => {
    const byCategory = (c) => PROJECTS.filter(p => p.category === c);

    renderGrid('#featuredGrid',
      PROJECTS.filter(p => p.featured === true),
      'No featured projects yet — set "featured: true" on a project in content.js.');

    renderGrid('#brandGrid',      byCategory('brand-identity'), 'No brand identity work yet.');
    renderGrid('#logoGrid',       byCategory('logo'),           'No logo work yet.');
    renderGrid('#editorialGrid',  byCategory('editorial'),      'No editorial work yet.');

    // Social grid is rendered by filters.js so the chip state and the grid
    // stay in sync. It is still fed from the same PROJECTS array.
    if (window.SocialFilters && typeof window.SocialFilters.mount === 'function') {
      window.SocialFilters.mount(byCategory('social'), cardMarkup);
    } else {
      // Fallback: no filters.js loaded, show everything unfiltered.
      renderGrid('#socialGrid', byCategory('social'), 'No social work yet.');
    }
  };

  /* ---------------------------------------------------- About / Contact */
  const renderAbout = () => {
    const name = designer.name || 'Solution Abiola';
    const avatar = $('#aboutAvatar');
    if (avatar) {
      avatar.src = img(designer.avatar);
      avatar.alt = `Portrait of ${name}`;
    }

    const heading = $('#aboutName');
    if (heading) heading.textContent = name;

    const bio = $('#aboutBio');
    if (bio) bio.textContent = designer.bio || '';

    const listTo = (el, arr, className) => {
      if (!el || !Array.isArray(arr)) return;
      el.innerHTML = arr.map(item => `<li>${esc(item)}</li>`).join('');
      if (className) el.className = className;
    };
    listTo($('#aboutSkills'), designer.skills, 'pill-list');
    listTo($('#aboutTools'),  designer.tools,  'pill-list pill-list--muted');

    const resume = $('#aboutResume');
    if (resume) {
      if (designer.resumeUrl) {
        resume.href = esc(designer.resumeUrl);
      } else {
        // No resume configured — hide the button rather than link nowhere.
        resume.hidden = true;
      }
    }
  };

  const renderContact = () => {
    const email = $('#contactEmail');
    if (email && designer.email) {
      email.href = `mailto:${esc(designer.email)}`;
      email.textContent = designer.email;
    } else if (email) {
      email.hidden = true;
    }

    const phone = $('#contactPhone');
    if (phone && designer.phone) {
      // tel: links must strip spaces and punctuation to work reliably.
      phone.href = `tel:${designer.phone.replace(/[^\d+]/g, '')}`;
      phone.textContent = designer.phone;
    } else if (phone) {
      phone.hidden = true;
    }

    const socials = $('#contactSocials');
    if (socials && Array.isArray(designer.socials)) {
      socials.innerHTML = designer.socials.map(s =>
        `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)} ↗</a></li>`
      ).join('');
    }
  };

  const renderFooter = () => {
    const year = $('#footerYear');
    if (year) year.textContent = String(new Date().getFullYear());
    const name = $('#footerName');
    if (name) name.textContent = designer.name || 'Portfolio';
  };

  /* ---------------------------------------------------- Contact form */
  // No backend: the form composes a mailto: URL and hands it to the OS mail
  // client. Validation is native + a light JS pass so keyboard users get
  // immediate, announced feedback via the aria-live status node.
  const wireContactForm = () => {
    const form = $('#contactForm');
    const status = $('#formStatus');
    if (!form || !status) return;

    const setStatus = (msg, kind = '') => {
      status.textContent = msg;
      status.className = `form-status${kind ? ' is-' + kind : ''}`;
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();

      // Native constraint validation first — gives us :user-invalid styling too
      if (!form.reportValidity()) {
        setStatus('Please fill in every field.', 'error');
        return;
      }

      const data = new FormData(form);
      const name    = String(data.get('name')    || '').trim();
      const email   = String(data.get('email')   || '').trim();
      const message = String(data.get('message') || '').trim();
      const to      = designer.email || '';

      if (!to) {
        setStatus('No contact email is configured in content.js.', 'error');
        return;
      }

      // Build a clean mailto: subject + body. encodeURIComponent on each part
      // so newlines and specials survive the trip through the OS handler.
      const subject = encodeURIComponent(`Portfolio enquiry from ${name}`);
      const body    = encodeURIComponent(`Name: ${name}\nEmail: ${email}\n\n${message}`);
      const href    = `mailto:${to}?subject=${subject}&body=${body}`;

      // Navigate without unloading the SPA layout.
      window.location.href = href;
      setStatus('Opening your mail client…', 'success');
    });
  };

  /* ---------------------------------------------------- Header scroll state */
  // The fixed header gains a background + blur only after the user scrolls,
  // so the hero reads full-bleed at the top of the page.
  const wireHeaderScroll = () => {
    const header = $('#siteHeader');
    if (!header) return;
    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 24);
    onScroll();
    // Passive listener: we never call preventDefault, so the browser can
    // keep the scroll thread unblocked.
    window.addEventListener('scroll', onScroll, { passive: true });
  };

  /* ---------------------------------------------------- Mobile nav */
  // Overlay menu: toggling the button flips aria-expanded, the overlay's
  // .is-open class, and body scroll-lock. Closing via link click is handled
  // here so the overlay is gone by the time the browser jumps to the anchor.
  const wireMobileNav = () => {
    const toggle  = $('#navToggle');
    const overlay = $('#navOverlay');
    if (!toggle || !overlay) return;

    const setOpen = (open) => {
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');

  if (open) overlay.hidden = false;
  // Force a reflow so the opacity transition actually runs when display
  // flips from none to grid. Without this, display:none → grid coalesces
  // and the fade-in is skipped.
  void overlay.offsetHeight;
  overlay.classList.toggle('is-open', open);

  if (!open) {
    // Re-hide after the fade-out, or the overlay vanishes instantly.
    window.setTimeout(() => {
      if (!overlay.classList.contains('is-open')) overlay.hidden = true;
    }, 320);
  }

  document.body.style.overflow = open ? 'hidden' : '';
};

    toggle.addEventListener('click', () => {
      setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });

    overlay.addEventListener('click', (e) => {
      const link = e.target.closest('a');
      if (link) setOpen(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
        toggle.focus();
      }
    });
  };

  /* ---------------------------------------------------- Case-study trigger relay */
  // main.js renders the CTA buttons but brandPanel.js owns the panel. We
  // delegate here so dynamically re-rendered grids (from filters.js) still
  // open the panel without re-binding listeners.
  const wireCaseStudyTriggers = () => {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-open-case]');
      if (!btn) return;
      const id = btn.getAttribute('data-open-case');
      const project = PROJECTS.find(p => p.id === id);
      if (!project) return;
      if (window.BrandPanel && typeof window.BrandPanel.open === 'function') {
        window.BrandPanel.open(project, btn);
      }
    });
  };

  /* ---------------------------------------------------- Boot */
  const init = () => {
    applyTheme();
    renderNav();
    renderHero();
    renderMarquee();
    renderAllGrids();
    renderAbout();
    renderContact();
    renderFooter();
    wireContactForm();
    wireHeaderScroll();
    wireMobileNav();
    wireCaseStudyTriggers();

    // Signal that the DOM is populated. Setting the flag AND dispatching on a
// macrotask covers both orderings: scripts that load after main.js read the
// flag, scripts already waiting catch the event. Defer order can't break it.
document.body.dataset.siteReady = 'true';
setTimeout(() => document.dispatchEvent(new CustomEvent('site:ready')), 0);
  };

  // defer guarantees DOM is parsed; run immediately.
  init();
})();