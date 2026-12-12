(() => {
  const header = document.querySelector('[data-refined-navigation]');
  if (!header) return;
  const menu = header.querySelector('.refined-nav__menu');
  const summary = menu.querySelector('summary');
  const primary = header.querySelector('.refined-nav__primary');
  const primaryLinks = [...primary.querySelectorAll('a[href^="#"]')];
  const sectionLinks = [...header.querySelectorAll('a[href^="#"]:not(.refined-nav__brand)')];
  const sections = [...new Set(sectionLinks.map(link => document.getElementById(link.hash.slice(1))))]
    .filter(Boolean).sort((a, b) => a.compareDocumentPosition(b) & 2 ? 1 : -1);
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Persistent, separate elements for section selection and reading progress.
  const indicator = document.createElement('span');
  indicator.className = 'refined-nav__indicator';
  indicator.setAttribute('aria-hidden', 'true');
  primary.append(indicator);
  const progress = document.createElement('span');
  progress.className = 'refined-nav__progress';
  progress.setAttribute('aria-hidden', 'true');
  header.append(progress);

  let positions = [];
  let activeId = '';
  let primaryId = '';
  let frame = 0;
  let geometryDirty = true;
  let scrollPending = true;
  let lastScrollY = window.scrollY;
  let jump = null;
  const hysteresis = 18;

  function closeDirectory(restoreFocus = false) {
    if (!menu.open) return;
    menu.open = false;
    if (restoreFocus) summary.focus({ preventScroll: true });
  }

  function measure() {
    positions = sections.map(section => ({
      id: section.id,
      top: section.getBoundingClientRect().top + window.scrollY
    }));
    geometryDirty = false;
  }

  function placeIndicator(instant = false) {
    const visible = primaryLinks.filter(link => link.getClientRects().length);
    if (!visible.length || !activeId) return;
    // Intervening subsections retain the preceding major navigation destination.
    const activeIndex = positions.findIndex(item => item.id === activeId);
    let selected = visible[0];
    for (const link of visible) {
      if (positions.findIndex(item => item.id === link.hash.slice(1)) <= activeIndex) selected = link;
    }
    if (primaryId !== selected.hash) {
      primaryId = selected.hash;
      for (const link of primaryLinks) {
        if (link === selected) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
    }
    const parentBox = primary.getBoundingClientRect();
    const linkBox = selected.getBoundingClientRect();
    if (instant || !indicator.classList.contains('is-ready')) indicator.classList.add('is-positioning');
    indicator.style.width = `${linkBox.width}px`;
    indicator.style.transform = `translate3d(${linkBox.left - parentBox.left}px,${linkBox.bottom - parentBox.top - 2}px,0)`;
    indicator.classList.add('is-ready');
    if (indicator.classList.contains('is-positioning')) {
      // Initial placement must not animate from the edge of the navigation.
      indicator.getBoundingClientRect();
      indicator.classList.remove('is-positioning');
    }
  }

  function selectSection(id) {
    if (!id || id === activeId) return;
    activeId = id;
    for (const link of sectionLinks) {
      if (primaryLinks.includes(link)) continue;
      if (link.hash === `#${id}`) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    const matchingLink = sectionLinks.find(link => link.hash === `#${id}`);
    summary.title = matchingLink ? `All sections · Current: ${matchingLink.textContent.trim()}` : 'All sections';
    placeIndicator();
  }

  function readSection(initial = false) {
    if (!positions.length) return;
    const threshold = window.scrollY + header.offsetHeight + 28;
    let index = positions.findIndex(item => item.id === activeId);
    if (initial || index < 0) {
      index = 0;
      while (index + 1 < positions.length && positions[index + 1].top <= threshold) index++;
    } else {
      // Distinct thresholds stop selection oscillating around a section boundary.
      while (index + 1 < positions.length && positions[index + 1].top <= threshold - hysteresis) index++;
      while (index > 0 && positions[index].top > threshold + hysteresis) index--;
    }
    if (window.scrollY <= 2) index = 0;
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 3) index = positions.length - 1;
    selectSection(positions[index].id);
  }

  function update(now) {
    frame = 0;
    const remeasured = geometryDirty;
    if (remeasured) measure();
    const y = window.scrollY;
    const moved = Math.abs(y - lastScrollY) > .5;
    header.classList.toggle('is-scrolled', y > 12);
    const range = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.transform = `scaleX(${range > 0 ? Math.max(0, Math.min(1, y / range)) : 0})`;
    if (jump) {
      if (moved) jump.lastMove = now;
      // The selected destination stays fixed throughout the smooth traversal.
      if (now - jump.started > 120 && (now - jump.lastMove > 140 || now - jump.started > 3000)) jump = null;
      else schedule();
    } else if (!activeId || (scrollPending && moved && !remeasured)) {
      readSection(!activeId);
    }
    if (remeasured) placeIndicator(true);
    lastScrollY = y;
    scrollPending = false;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function refreshGeometry() {
    geometryDirty = true;
    schedule();
  }

  function cancelJump() {
    if (!jump) return;
    jump = null;
    scrollPending = true;
    readSection(true);
    schedule();
  }

  function goToSection(target, focusTarget = false) {
    measure();
    const now = performance.now();
    jump = { started: now, lastMove: now };
    selectSection(target.id);
    const offset = header.offsetHeight + 22;
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - offset);
    if (focusTarget) {
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
    }
    window.scrollTo({ top, behavior: motion.matches ? 'instant' : 'smooth' });
    schedule();
  }

  menu.addEventListener('toggle', () => summary.setAttribute('aria-expanded', String(menu.open)));
  document.addEventListener('pointerdown', event => {
    if (menu.open && !menu.contains(event.target)) closeDirectory(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.open) {
      event.preventDefault();
      closeDirectory(true);
    }
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)) cancelJump();
  });
  window.addEventListener('wheel', cancelJump, { passive: true });
  window.addEventListener('touchstart', cancelJump, { passive: true });
  header.addEventListener('click', event => {
    const anchor = event.target.closest('a');
    if (!anchor || event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const wasOpen = menu.open;
    closeDirectory(false);
    if (!anchor.getAttribute('href').startsWith('#')) return;
    const target = document.getElementById(anchor.hash.slice(1));
    if (!target) return;
    event.preventDefault();
    if (location.hash !== anchor.hash) history.pushState(null, '', anchor.hash);
    goToSection(target, wasOpen || event.detail === 0);
  });
  menu.addEventListener('focusout', () => {
    requestAnimationFrame(() => {
      if (menu.open && !menu.contains(document.activeElement)) closeDirectory(false);
    });
  });
  window.addEventListener('scroll', () => { scrollPending = true; schedule(); }, { passive: true });
  window.addEventListener('resize', refreshGeometry);
  window.addEventListener('hashchange', () => {
    const target = document.getElementById(location.hash.slice(1));
    if (target && sections.includes(target)) goToSection(target);
  });
  window.addEventListener('load', refreshGeometry);
  if (document.fonts) document.fonts.ready.then(refreshGeometry);
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(refreshGeometry);
    sections.forEach(section => observer.observe(section));
    observer.observe(header);
  }
  summary.setAttribute('aria-expanded', String(menu.open));
  // A direct fragment visit uses the same destination lock as a navigation click.
  // Its native smooth scroll can finish inside the scrollspy's hysteresis band.
  const initialTarget = document.getElementById(location.hash.slice(1));
  if (initialTarget && sections.includes(initialTarget)) goToSection(initialTarget);
  schedule();
})();
