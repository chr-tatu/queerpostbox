// State
let currentPostcard = null;
let isFlipped = false;
let lastScrollY = window.scrollY;
let currentHoveredItem = null;
let ignoreNextPopstate = false;
let pendingReopenSlug = null; // Forward pressed while the close animation runs
let lastFocusBeforeDialog = null;
let audioPlayer; // set in DOMContentLoaded, because shared.js loads after this file

// Cached DOM references (set in DOMContentLoaded)
let postcardModal, replyModal, sendModal, cardContainer;
let frontImg, backImg, numberEl;
let postcardItems;

// URL of the grid page (where the modal returns to)
const GRID_URL = '/';

// ==================
// Country Filter
// ==================
function initFilters() {
  const filterBtns = document.querySelectorAll('.filter-name');
  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const filterType = btn.dataset.filter;
      const options = document.getElementById(filterType + '-options');
      if (options) {
        btn.classList.toggle('expanded');
        options.classList.toggle('open');
        btn.setAttribute('aria-expanded', btn.classList.contains('expanded'));
      }
    });
  });

  const filterOptions = document.querySelectorAll('.filter-option');
  const clearBtn = document.querySelector('.filter-clear');
  const countryBtn = document.querySelector('.filter-name[data-filter="country"]');

  function applyCountryFilter() {
    const activeCountries = Array.from(filterOptions)
      .filter(o => o.classList.contains('active'))
      .map(o => o.dataset.country);

    if (activeCountries.length === 0) {
      clearBtn.classList.add('active');
      clearBtn.setAttribute('aria-pressed', 'true');
      countryBtn.classList.remove('has-selection');
      clearFilter();
    } else {
      clearBtn.classList.remove('active');
      clearBtn.setAttribute('aria-pressed', 'false');
      countryBtn.classList.add('has-selection');
      postcardItems.forEach(item => {
        if (activeCountries.includes(item.dataset.country)) {
          item.classList.remove('filtered-out');
        } else {
          item.classList.add('filtered-out');
        }
      });
      document.dispatchEvent(new CustomEvent('qp:layoutchange'));
    }
  }

  filterOptions.forEach(option => {
    option.addEventListener('click', () => {
      option.classList.toggle('active');
      option.setAttribute('aria-pressed', option.classList.contains('active'));
      applyCountryFilter();
    });
  });

  clearBtn.addEventListener('click', () => {
    filterOptions.forEach(o => {
      o.classList.remove('active');
      o.setAttribute('aria-pressed', 'false');
    });
    clearBtn.classList.add('active');
    clearBtn.setAttribute('aria-pressed', 'true');
    countryBtn.classList.remove('has-selection');
    clearFilter();
  });

  document.addEventListener('click', function(e) {
    if (!e.target.closest('.filter-name') && !e.target.closest('.filter-options')) {
      filterBtns.forEach(btn => {
        btn.classList.remove('expanded');
        btn.setAttribute('aria-expanded', 'false');
        const filterType = btn.dataset.filter;
        const options = document.getElementById(filterType + '-options');
        if (options) options.classList.remove('open');
      });
    }
  }, { capture: true });
}

function clearFilter() {
  const items = document.querySelectorAll('.postcard-item');
  items.forEach(item => item.classList.remove('filtered-out'));
  document.dispatchEvent(new CustomEvent('qp:layoutchange'));
}

// ==================
// Modal Helpers
// ==================
// Everything outside the topmost open dialog is made inert, so keyboard and
// screen-reader users can't wander behind it.
function updateInert() {
  const dialogs = [postcardModal, replyModal, sendModal].filter(m => m.classList.contains('active'));
  const top = dialogs[dialogs.length - 1] || null;
  const background = [
    document.querySelector('.site-header'),
    document.querySelector('.page-content'),
    document.querySelector('.site-footer'),
    postcardModal, replyModal, sendModal
  ];
  background.forEach(el => {
    if (!el) return;
    el.inert = !!top && el !== top;
  });
}

function setModalActive(modal, active) {
  if (active) {
    lastFocusBeforeDialog = document.activeElement;
    modal.classList.add('active');
    updateInert();
    const focusTarget = modal.querySelector('.reply-close, .send-modal-close, .modal-flip-btn');
    if (focusTarget) focusTarget.focus();
  } else {
    if (!modal.classList.contains('active')) return;
    modal.classList.remove('active');
    updateInert();
    if (lastFocusBeforeDialog && document.contains(lastFocusBeforeDialog)) {
      lastFocusBeforeDialog.focus();
    }
    lastFocusBeforeDialog = null;
  }
}

// ==================
// Postcard Modal
// ==================
// Fill the modal with a postcard. Returns false if it has no image to show.
function showPostcard(postcardElement) {
  currentPostcard = postcardElement;
  isFlipped = false;

  // Get postcard data
  const imgEl = postcardElement.querySelector('.postcard-image');
  const frontSrc = imgEl ? imgEl.dataset.front : '';
  const backSrc = imgEl ? imgEl.dataset.back : '';
  const title = postcardElement.dataset.title || '';
  const number = postcardElement.dataset.number;

  if (!frontSrc) return false;

  // Set content — preserve aspect ratio before image loads to prevent layout shift
  frontImg.src = frontSrc;
  frontImg.alt = title + ' - Front';
  if (imgEl.naturalWidth && imgEl.naturalHeight) {
    frontImg.style.aspectRatio = imgEl.naturalWidth + '/' + imgEl.naturalHeight;
  } else {
    frontImg.style.aspectRatio = '';
  }

  // Align UI rows to the visible image width (handles object-fit: contain)
  function updateImgWidth() {
    var size = QP.visibleImageSize(frontImg);
    if (!size) return;
    postcardModal.querySelector('.modal-postcard-details')
      .style.setProperty('--img-width', size.width + 'px');
  }
  if (frontImg.complete && frontImg.naturalWidth) {
    requestAnimationFrame(updateImgWidth);
  }
  frontImg.addEventListener('load', function onLoad() {
    updateImgWidth();
    frontImg.removeEventListener('load', onLoad);
  });
  // Recalculate on resize/rotation while modal is open
  if (postcardModal._resizeHandler) {
    window.removeEventListener('resize', postcardModal._resizeHandler);
  }
  postcardModal._resizeHandler = function() {
    updateImgWidth();
    if (postcardModal.querySelector('.modal-read-overlay').classList.contains('active')) {
      updateReadOverlaySize();
    }
  };
  window.addEventListener('resize', postcardModal._resizeHandler);
  backImg.src = backSrc || '';
  backImg.alt = backSrc ? title + ' - Back' : '';
  numberEl.textContent = '#' + number;

  // The reply window shows which postcard is being answered
  replyModal.querySelector('.reply-thumb').src = frontSrc;
  replyModal.querySelectorAll('.reply-number').forEach(el => { el.textContent = '#' + number; });

  // Reset flip state
  cardContainer.classList.remove('flipped');
  updateModalButtons();
  return true;
}

// Left/right arrow keys: swap the open postcard for its visible neighbour
function showAdjacentPostcard(step) {
  const details = postcardModal.querySelector('.modal-postcard-details');
  // Ignore while the open or close animation is running
  if (!currentPostcard || postcardModal._closing || details.classList.contains('fly-hidden')) return;

  const items = Array.from(postcardItems).filter(item =>
    !item.classList.contains('filtered-out') && item.querySelector('.postcard-image'));
  const next = items[items.indexOf(currentPostcard) + step];
  if (!next) return;

  const previous = currentPostcard;
  QP.stopFlipHint();
  closeReadOverlay();
  stopAudio();

  // Start on the front without playing the flip animation
  cardContainer.style.transition = 'none';
  showPostcard(next);
  cardContainer.offsetHeight; // force reflow
  cardContainer.style.transition = '';

  // The close animation flies back to the hidden grid card, so move that along
  if (previous.classList.contains('fly-source')) {
    previous.classList.remove('fly-source');
    previous.style.scale = '';
    next.classList.add('fly-source');
    next.style.scale = '1';
  }
  next.scrollIntoView({ block: 'center', behavior: 'instant' });

  // Replace instead of push: one Back press still returns to the grid
  history.replaceState({ postcardSlug: next.dataset.slug }, '', next.dataset.permalink);
}

// ==================
// Turning cards in the grid
// ==================
// The grid only holds front images. The back is added the first time someone
// turns a card, so nothing extra loads for people who just scroll.
function getGridFlipCard(item) {
  const existing = item.querySelector('.grid-flip');
  if (existing) return existing;

  const front = item.querySelector('.postcard-image');
  if (!front || !front.dataset.back) return null;

  const card = document.createElement('span');
  card.className = 'grid-flip';
  front.replaceWith(card);
  const back = document.createElement('img');
  back.className = 'grid-flip-back';
  back.alt = '';
  back.draggable = false;
  back.src = front.dataset.back;
  card.append(front, back);
  card.offsetHeight; // force layout, so the first turn starts from the front
  return card;
}

function isGridCardFlipped(item) {
  return !!item.querySelector('.grid-flip.flipped');
}

function resetGridCard(item) {
  const card = item.querySelector('.grid-flip');
  if (!card) return;
  card.style.transition = 'none';
  card.classList.remove('flipped');
  card.offsetHeight; // force reflow
  card.style.transition = '';
}

// ==================
// Swipe cue in the grid
// ==================
// One card moves a little under a "Swipe to flip" label. It plays once per page
// load, on the first card that is fully in view. Nothing is stored for this:
// visitors who come back to the grid from another page of the site are
// recognised by the referrer and don't see it again.
const CUE_DELAY = 1000;       // after the page has loaded
const CUE_SCROLL_PAUSE = 600; // after scrolling, so it doesn't play unseen
const CUE_MOVE_MS = 2600;
const CUE_VISIBLE_MS = 5000;
let cueDone = false;
let cueTimer = null;
let cueLabel = null;
let cueAnimations = [];

function scheduleSwipeCue(delay) {
  clearTimeout(cueTimer);
  if (!cueDone) cueTimer = setTimeout(showSwipeCue, delay);
}

function initSwipeCue() {
  const cameFromSite = document.referrer.startsWith(window.location.origin + '/');
  const navigation = performance.getEntriesByType('navigation')[0];
  const type = navigation ? navigation.type : 'navigate';
  // A reload keeps the old referrer, but counts as a new start
  if (type === 'back_forward' || (cameFromSite && type !== 'reload')) {
    cueDone = true;
    return;
  }
  scheduleSwipeCue(CUE_DELAY);
  window.addEventListener('scroll', function onScroll() {
    if (cueDone) window.removeEventListener('scroll', onScroll);
    else scheduleSwipeCue(CUE_SCROLL_PAUSE);
  }, { passive: true });
}

// The first card with a back that is fully in view and clear of the Send button
function findCueCard() {
  const top = document.querySelector('.site-header').getBoundingClientRect().bottom;
  const send = document.querySelector('.send-postcard-btn').getBoundingClientRect();
  return Array.from(postcardItems).find(item => {
    const img = item.querySelector('.postcard-image');
    if (!img || !img.dataset.back) return false;
    const r = item.getBoundingClientRect();
    return r.height > 0 && r.top >= top && r.bottom <= window.innerHeight &&
      (r.bottom <= send.top || r.left >= send.right);
  });
}

function showSwipeCue() {
  // No fitting card yet: the next scroll tries again
  const item = findCueCard();
  if (!item) return;
  const img = item.querySelector('.postcard-image');
  if (!img.complete) {
    scheduleSwipeCue(CUE_SCROLL_PAUSE);
    return;
  }

  cueDone = true;
  const touch = window.matchMedia('(pointer: coarse)').matches;
  cueLabel = document.createElement('span');
  cueLabel.className = 'swipe-cue';
  cueLabel.setAttribute('aria-hidden', 'true'); // useless without sight of the card
  cueLabel.innerHTML = `
    <svg width="26" height="26" viewBox="0 0 26 26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
      <path d="M3 6h20M6 3 3 6l3 3M20 3l3 3-3 3"/>
      <path d="M11 18.5v-6.3a1.6 1.6 0 0 1 3.2 0v4.3l4 .9a2 2 0 0 1 1.6 2.2l-.5 3.9h-7.5L8 19.2a1.5 1.5 0 0 1 2.2-2z"/>
    </svg>`;
  cueLabel.append(touch ? 'Swipe to flip' : 'Drag to flip');
  item.append(cueLabel);
  cueLabel.offsetHeight; // force reflow, so the label fades in
  cueLabel.classList.add('visible');
  cueTimer = setTimeout(stopSwipeCue, CUE_VISIBLE_MS);

  if (QP.prefersReducedMotion() || !img.animate) return;
  const move = (el, frames) => el.animate(
    frames.map(frame => ({ easing: 'ease-in-out', ...frame })), CUE_MOVE_MS);
  cueAnimations = [
    move(img, [
      { transform: 'rotateY(0deg)' },
      { transform: 'rotateY(0deg)', offset: 0.15 },
      { transform: 'rotateY(-22deg)', offset: 0.4 },
      { transform: 'rotateY(14deg)', offset: 0.7 },
      { transform: 'rotateY(0deg)', offset: 0.9 },
      { transform: 'rotateY(0deg)' }
    ]),
    move(cueLabel, [
      { transform: 'translateX(-50%)' },
      { transform: 'translateX(-50%)', offset: 0.15 },
      { transform: 'translateX(calc(-50% - 22px))', offset: 0.4 },
      { transform: 'translateX(calc(-50% + 14px))', offset: 0.7 },
      { transform: 'translateX(-50%)', offset: 0.9 },
      { transform: 'translateX(-50%)' }
    ])
  ];
}

// Also called when a visitor turns or opens a card before the cue has played:
// then it isn't needed any more
function stopSwipeCue() {
  cueDone = true;
  clearTimeout(cueTimer);
  cueAnimations.forEach(animation => animation.cancel());
  cueAnimations = [];
  if (!cueLabel) return;
  const label = cueLabel;
  cueLabel = null;
  label.classList.remove('visible');
  setTimeout(() => label.remove(), 400); // after the fade-out
}

function openModal(postcardElement, skipAnimation, fromPopstate) {
  if (!showPostcard(postcardElement)) return;
  stopSwipeCue();

  // A card that was turned in the grid opens on its back
  const startOnBack = isGridCardFlipped(postcardElement);
  if (startOnBack) {
    resetGridCard(postcardElement);
    cardContainer.style.transition = 'none';
    flipCard();
    cardContainer.offsetHeight; // force reflow
    cardContainer.style.transition = '';
  }

  const imgEl = postcardElement.querySelector('.postcard-image');
  const title = postcardElement.dataset.title || '';
  const permalink = postcardElement.dataset.permalink;

  // Update URL to real postcard permalink (not when restoring from back/forward)
  if (!fromPopstate) {
    history.pushState({ postcardSlug: postcardElement.dataset.slug }, title, permalink);
  }

  var details = postcardModal.querySelector('.modal-postcard-details');

  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (skipAnimation || !imgEl || reducedMotion) {
    // No animation — just show
    postcardModal.classList.add('active');
    updateInert();
    var backdrop = postcardModal.querySelector('.modal-backdrop');
    backdrop.style.backdropFilter = 'blur(8px)';
    backdrop.style.webkitBackdropFilter = 'blur(8px)';
    backdrop.style.background = 'transparent';
    document.body.style.overflow = 'hidden';
    document.body.classList.add('modal-open');
    postcardModal.querySelector('.modal-flip-btn').focus();
    hintFlip();
    return;
  }

  // --- Fly Animation using a floating clone ---
  var flyAborted = false;
  postcardModal._abortFlyIn = function() { flyAborted = true; };
  var scrollY = window.scrollY;

  // Lock scroll first so all measurements are in the same viewport state (no scrollbar shift)
  postcardElement.style.scale = '1';
  document.body.style.overflow = 'hidden';
  document.body.classList.add('modal-open');
  window.scrollTo(0, scrollY);

  // Measure source position (now in no-scrollbar state)
  var sourceRect = imgEl.getBoundingClientRect();

  // Hide source postcard
  postcardElement.classList.add('fly-source');

  // Show modal invisibly WITH all UI to get correct layout measurements
  details.style.visibility = 'hidden';
  details.style.opacity = '0';
  postcardModal.classList.add('active');
  updateInert();
  details.offsetHeight; // force layout

  // Measure where the front image actually sits (with buttons affecting layout)
  var modalImg = details.querySelector('.modal-front-img');
  var imgRect = modalImg.getBoundingClientRect();
  var imgAspect = imgEl.naturalWidth / imgEl.naturalHeight;

  // Calculate visible image area within element box (object-fit: contain)
  var renderedW, renderedH;
  if (imgRect.width > 0 && imgRect.height > 0) {
    var elemAspect = imgRect.width / imgRect.height;
    if (elemAspect > imgAspect) {
      renderedH = imgRect.height;
      renderedW = imgRect.height * imgAspect;
    } else {
      renderedW = imgRect.width;
      renderedH = imgRect.width / imgAspect;
    }
  } else {
    // Fallback if image hasn't laid out yet
    var modalW = Math.min(window.innerWidth * 0.85, 800);
    if (modalW / (window.innerHeight * 0.65) > imgAspect) {
      renderedH = window.innerHeight * 0.65;
      renderedW = renderedH * imgAspect;
    } else {
      renderedW = modalW;
      renderedH = modalW / imgAspect;
    }
  }
  var destCenterX = imgRect.width > 0 ? imgRect.left + imgRect.width / 2 : window.innerWidth / 2;
  var destCenterY = imgRect.height > 0 ? imgRect.top + imgRect.height / 2 : window.innerHeight / 2;

  // Now hide UI during fly animation (opacity only — no layout change)
  details.classList.add('fly-hidden');

  // Create a floating clone of the grid image
  var clone = imgEl.cloneNode();
  if (startOnBack) {
    clone.removeAttribute('srcset');
    clone.src = imgEl.dataset.back;
  }
  clone.className = 'fly-clone';
  clone.style.cssText = 'position:fixed;z-index:2001;border-radius:4px;pointer-events:none;' +
    'object-fit:contain;background:transparent;' +
    'filter:drop-shadow(0 6px 16px rgba(84,65,171,0.35));' +
    'left:' + sourceRect.left + 'px;top:' + sourceRect.top + 'px;' +
    'width:' + sourceRect.width + 'px;height:' + sourceRect.height + 'px;' +
    'transition:left 0.32s cubic-bezier(0.4,0,0.15,1),top 0.32s cubic-bezier(0.4,0,0.15,1),' +
    'width 0.32s cubic-bezier(0.4,0,0.15,1),height 0.32s cubic-bezier(0.4,0,0.15,1),' +
    'filter 0.32s cubic-bezier(0.4,0,0.15,1);';
  document.body.appendChild(clone);

  // Force reflow
  clone.offsetHeight;

  // Animate clone to modal center
  clone.style.left = (destCenterX - renderedW / 2) + 'px';
  clone.style.top = (destCenterY - renderedH / 2) + 'px';
  clone.style.width = renderedW + 'px';
  clone.style.height = renderedH + 'px';
  clone.style.filter = 'drop-shadow(0 6px 16px rgba(0,0,0,0.35))';

  // Animate backdrop blur in sync with fly animation
  backdrop = postcardModal.querySelector('.modal-backdrop');
  var blurDuration = 320; // match fly transition
  var blurMax = 8;
  var blurStart = performance.now();
  function tickBlurIn(now) {
    if (flyAborted) return;
    var t = Math.min((now - blurStart) / blurDuration, 1);
    // ease-out curve
    var ease = 1 - (1 - t) * (1 - t);
    var blur = (blurMax * ease).toFixed(1);
    backdrop.style.backdropFilter = 'blur(' + blur + 'px)';
    backdrop.style.webkitBackdropFilter = 'blur(' + blur + 'px)';
    if (t < 1) requestAnimationFrame(tickBlurIn);
  }
  requestAnimationFrame(tickBlurIn);

  function onFlyEnd(e) {
    if (e.propertyName !== 'width') return;
    clone.removeEventListener('transitionend', onFlyEnd);
    if (flyAborted) { clone.remove(); return; }
    postcardModal._abortFlyIn = null;
    // Instant swap: remove clone and show modal in the same frame
    clone.remove();
    details.style.visibility = '';
    details.style.opacity = '';
    details.classList.remove('fly-hidden');
    postcardModal.querySelector('.modal-flip-btn').focus();
    hintFlip();
  }
  clone.addEventListener('transitionend', onFlyEnd);

  // Safety timeout
  setTimeout(function() {
    if (clone.parentNode) {
      clone.remove();
      details.style.visibility = '';
      details.style.opacity = '';
      details.classList.remove('fly-hidden');
    }
  }, 500);
}

function closeModal(fromPopstate) {
  // Nothing to close (e.g. Escape pressed on the grid)
  if (!postcardModal.classList.contains('active') || postcardModal._closing) return;
  postcardModal._closing = true;
  QP.stopFlipHint();

  // Close read overlay
  closeReadOverlay();

  // Stop audio playback
  stopAudio();

  // Abort any in-progress fly-in animation
  if (postcardModal._abortFlyIn) postcardModal._abortFlyIn();

  var details = postcardModal.querySelector('.modal-postcard-details');
  var sourceEl = currentPostcard;

  // Undo the history entry added by openModal instead of stacking a new one,
  // so the Back button doesn't fill up with grid entries.
  if (!fromPopstate) {
    if (history.state && history.state.postcardSlug) {
      ignoreNextPopstate = true;
      history.back();
    } else {
      history.replaceState(null, '', GRID_URL);
    }
  }

  // Try reverse fly animation (needs the grid image, which may still be lazy-loading)
  var sourceImg = sourceEl && sourceEl.querySelector('.postcard-image');
  if (sourceImg && sourceImg.naturalWidth && sourceEl.classList.contains('fly-source')) {

    // Measure where the front image actually renders in the modal
    var modalImg = details.querySelector('.modal-front-img');
    var frontImgRect = modalImg.getBoundingClientRect();

    var imgAspect = sourceImg.naturalWidth / sourceImg.naturalHeight;
    var elemAspect = frontImgRect.width / frontImgRect.height;
    var renderedW, renderedH;
    if (elemAspect > imgAspect) {
      renderedH = frontImgRect.height;
      renderedW = frontImgRect.height * imgAspect;
    } else {
      renderedW = frontImgRect.width;
      renderedH = frontImgRect.width / imgAspect;
    }
    var destCenterX = frontImgRect.left + frontImgRect.width / 2;
    var destCenterY = frontImgRect.top + frontImgRect.height / 2;

    // Measure source position in same viewport state (scroll already locked)
    var scrollY = window.scrollY;
    var sourceRect = sourceImg.getBoundingClientRect();

    // Hide modal UI (buttons disappear first), then create clone
    details.classList.add('fly-hidden');
    details.style.opacity = '0';
    var clone = sourceImg.cloneNode();
    clone.className = 'fly-clone';
    clone.style.cssText = 'position:fixed;z-index:2001;border-radius:4px;pointer-events:none;' +
      'filter:drop-shadow(0 6px 16px rgba(0,0,0,0.35));' +
      'left:' + (destCenterX - renderedW / 2) + 'px;top:' + (destCenterY - renderedH / 2) + 'px;' +
      'width:' + renderedW + 'px;height:' + renderedH + 'px;' +
      'transition:all 0.28s cubic-bezier(0.4, 0, 0.15, 1);';
    document.body.appendChild(clone);

    // Animate backdrop blur out in sync with fly-out
    var backdrop = postcardModal.querySelector('.modal-backdrop');
    var blurOutDuration = 280; // match close fly transition
    var blurOutStart = performance.now();
    function tickBlurOut(now) {
      var t = Math.min((now - blurOutStart) / blurOutDuration, 1);
      var ease = t * t; // ease-in
      var blur = (8 * (1 - ease)).toFixed(1);
      backdrop.style.backdropFilter = 'blur(' + blur + 'px)';
      backdrop.style.webkitBackdropFilter = 'blur(' + blur + 'px)';
      if (t < 1) requestAnimationFrame(tickBlurOut);
    }
    requestAnimationFrame(tickBlurOut);

    // Force reflow
    clone.offsetHeight;

    // Animate clone back to grid position
    clone.style.left = sourceRect.left + 'px';
    clone.style.top = sourceRect.top + 'px';
    clone.style.width = sourceRect.width + 'px';
    clone.style.height = sourceRect.height + 'px';
    clone.style.filter = 'drop-shadow(0 6px 16px rgba(84,65,171,0.35))';

    function onCloseEnd() {
      clone.removeEventListener('transitionend', onCloseEnd);
      // Crossfade: show grid card while fading clone out
      if (sourceEl) sourceEl.classList.remove('fly-source');
      clone.style.transition = 'opacity 0.12s ease';
      clone.style.opacity = '0';
      setTimeout(function() {
        clone.remove();
        finishClose();
      }, 130);
    }
    clone.addEventListener('transitionend', onCloseEnd);

    // Safety timeout
    setTimeout(function() {
      if (clone.parentNode) {
        if (sourceEl) sourceEl.classList.remove('fly-source');
        clone.remove();
        finishClose();
      }
    }, 450);
  } else {
    finishClose();
  }

  var closed = false;
  function finishClose() {
    if (closed) return;
    closed = true;
    postcardModal.classList.remove('active');
    postcardModal._closing = false;
    updateInert();
    details.classList.remove('fly-hidden');
    details.style.opacity = '';
    details.style.visibility = '';
    var backdrop = postcardModal.querySelector('.modal-backdrop');
    backdrop.style.background = '';
    backdrop.style.backdropFilter = '';
    backdrop.style.webkitBackdropFilter = '';
    document.body.style.overflow = '';
    document.body.classList.remove('modal-open');
    if (postcardModal._resizeHandler) {
      window.removeEventListener('resize', postcardModal._resizeHandler);
      postcardModal._resizeHandler = null;
    }
    if (sourceEl) {
      sourceEl.classList.remove('fly-source');
      sourceEl.style.scale = '';
      var opener = sourceEl.querySelector('.postcard-link');
      if (opener) opener.focus({ preventScroll: true });
    }
    currentPostcard = null;
    isFlipped = false;

    if (pendingReopenSlug) {
      var slug = pendingReopenSlug;
      pendingReopenSlug = null;
      openModalBySlug(slug, true);
    }
  }
}

// Hint that the open card has another side (only if it has one)
function hintFlip() {
  if (isFlipped || !currentPostcard || !backImg.getAttribute('src')) return;
  QP.showFlipHint(cardContainer, postcardModal.querySelector('.modal-flip-btn'));
}

function flipCard() {
  QP.stopFlipHint(true);
  closeReadOverlay();
  isFlipped = !isFlipped;
  cardContainer.classList.toggle('flipped', isFlipped);
  QP.lightUp(postcardModal.querySelector('.modal-flip-btn'), QP.TURN_MS);
  updateModalButtons();
}

function updateModalButtons() {
  const listenBtn = postcardModal.querySelector('.modal-listen-btn');
  const readBtn = postcardModal.querySelector('.modal-read-btn');

  // Listen button: visible if postcard has audio, regardless of flip state
  const hasAudio = currentPostcard && currentPostcard.dataset.audio;
  listenBtn.style.display = hasAudio ? 'flex' : 'none';

  // Read button: visible only when flipped and postcard has content
  const hasContent = currentPostcard && currentPostcard.dataset.content;
  readBtn.style.display = (isFlipped && hasContent) ? 'flex' : 'none';
}

function stopAudio() {
  audioPlayer.stop();
}

function toggleAudio() {
  if (!currentPostcard || !currentPostcard.dataset.audio) return;
  audioPlayer.toggle(currentPostcard.dataset.audio);
}

function updateReadOverlaySize() {
  var overlay = postcardModal.querySelector('.modal-read-overlay');
  var img = backImg;
  if (!img.naturalWidth || !img.naturalHeight) {
    // Retry once when image loads
    img.addEventListener('load', function onLoad() {
      img.removeEventListener('load', onLoad);
      if (overlay.classList.contains('active')) updateReadOverlaySize();
    });
    return;
  }
  var size = QP.visibleImageSize(img);
  if (!size) return;
  overlay.style.setProperty('--visible-img-width', size.width + 'px');
  overlay.style.setProperty('--visible-img-height', size.height + 'px');
}

function toggleReadOverlay() {
  var overlay = postcardModal.querySelector('.modal-read-overlay');
  var readBtn = postcardModal.querySelector('.modal-read-btn');
  var isActive = overlay.classList.contains('active');

  if (isActive) {
    overlay.classList.remove('active');
    readBtn.classList.remove('reading');
    readBtn.setAttribute('aria-label', 'Read transcript');
  } else {
    if (currentPostcard && currentPostcard.dataset.content) {
      postcardModal.querySelector('.modal-read-text').textContent = currentPostcard.dataset.content;
    }
    updateReadOverlaySize();
    overlay.classList.add('active');
    readBtn.classList.add('reading');
    readBtn.setAttribute('aria-label', 'Hide transcript');
  }
}

function closeReadOverlay() {
  var overlay = postcardModal.querySelector('.modal-read-overlay');
  var readBtn = postcardModal.querySelector('.modal-read-btn');
  overlay.classList.remove('active');
  readBtn.classList.remove('reading');
  readBtn.setAttribute('aria-label', 'Read transcript');
}

function sharePostcard() {
  if (!currentPostcard) return;
  QP.share(window.location.origin + currentPostcard.dataset.permalink,
    currentPostcard.dataset.title || '');
}

function openModalBySlug(slug, fromPopstate) {
  const postcardElement = Array.from(postcardItems).find(item => item.dataset.slug === slug);
  if (postcardElement) {
    openModal(postcardElement, true, fromPopstate);
  }
}

// ==================
// Event Listeners
// ==================
document.addEventListener('DOMContentLoaded', function() {
  // Cache DOM references
  postcardModal = document.getElementById('postcard-modal');
  replyModal = document.getElementById('reply-modal');
  sendModal = document.getElementById('send-modal');
  cardContainer = postcardModal.querySelector('.modal-card-container');
  frontImg = postcardModal.querySelector('.modal-front-img');
  backImg = postcardModal.querySelector('.modal-back-img');
  numberEl = postcardModal.querySelector('.modal-postcard-number');
  audioPlayer = QP.createAudioPlayer(postcardModal.querySelector('.modal-listen-btn'));

  postcardItems = document.querySelectorAll('.postcard-item');

  initFilters();

  // Delegated click handler for postcard grid
  document.getElementById('postcard-grid').addEventListener('click', function(e) {
    const item = e.target.closest('.postcard-item');
    if (!item) return;
    // Cards are real links: let the browser handle "open in new tab/window",
    // and cards without an image, which have nothing to show in the modal
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!item.querySelector('.postcard-image')) return;
    e.preventDefault();
    openModal(item);
  });

  // Swipe or drag sideways to turn a card, in the grid and in the modal
  QP.addFlipGesture(document.getElementById('postcard-grid'), {
    getCard: target => {
      const item = target.closest('.postcard-item');
      if (!item) return null;
      stopSwipeCue();
      return getGridFlipCard(item);
    },
    isFlipped: card => card.classList.contains('flipped'),
    onFlip: card => card.classList.toggle('flipped')
  });
  QP.addFlipGesture(cardContainer, {
    getCard: (target, pointerType) => {
      if (!backImg.getAttribute('src')) return null;
      // Leave the mouse free to select text in the transcript
      if (pointerType === 'mouse' && target.closest('.modal-read-overlay.active')) return null;
      return cardContainer;
    },
    isFlipped: () => isFlipped,
    onFlip: flipCard,
    button: postcardModal.querySelector('.modal-flip-btn')
  });

  // A press on the moving card ends the cue
  document.getElementById('postcard-grid').addEventListener('pointerdown', e => {
    if (cueLabel && cueLabel.parentNode.contains(e.target)) stopSwipeCue();
  });

  // Flip button
  postcardModal.querySelector('.modal-flip-btn').addEventListener('click', function(e) {
    e.stopPropagation();
    flipCard();
  });

  // Close modal on backdrop or close button click
  postcardModal.addEventListener('click', function(e) {
    if (e.target === postcardModal || e.target.closest('.modal-backdrop')) {
      closeModal();
    }
  });
  postcardModal.querySelector('.modal-close-btn').addEventListener('click', function() { closeModal(); });

  // Reply button
  postcardModal.querySelector('.modal-reply-btn').addEventListener('click', function(e) {
    e.stopPropagation();
    setModalActive(replyModal, true);
  });

  // Reply close
  replyModal.querySelector('.reply-close').addEventListener('click', function(e) {
    e.stopPropagation();
    setModalActive(replyModal, false);
  });

  // Reply overlay click → close reply
  replyModal.addEventListener('click', function(e) {
    if (e.target === this) {
      setModalActive(replyModal, false);
    }
  });

  // Send postcard button
  document.querySelector('.send-postcard-btn').addEventListener('click', function(e) {
    e.stopPropagation();
    setModalActive(sendModal, true);
  });

  // Send modal close
  sendModal.querySelector('.send-modal-close').addEventListener('click', function(e) {
    e.stopPropagation();
    setModalActive(sendModal, false);
  });

  // Send modal overlay click → close
  sendModal.addEventListener('click', function(e) {
    if (e.target === this) {
      setModalActive(sendModal, false);
    }
  });

  // Escape key
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') {
      if (sendModal.classList.contains('active')) {
        setModalActive(sendModal, false);
      } else if (replyModal.classList.contains('active')) {
        setModalActive(replyModal, false);
      } else {
        closeModal();
      }
    }

    // Leave browser shortcuts such as Alt+Left (Back) alone
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') &&
        !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
        postcardModal.classList.contains('active') &&
        !replyModal.classList.contains('active')) {
      e.preventDefault();
      showAdjacentPostcard(e.key === 'ArrowRight' ? 1 : -1);
    }
  });

  // Browser back/forward
  window.addEventListener('popstate', function(event) {
    if (ignoreNextPopstate) {
      ignoreNextPopstate = false;
      return;
    }
    if (event.state && event.state.postcardSlug) {
      if (postcardModal._closing) {
        // Reopen once the running close animation has finished
        pendingReopenSlug = event.state.postcardSlug;
      } else if (!postcardModal.classList.contains('active')) {
        openModalBySlug(event.state.postcardSlug, true);
      }
    } else {
      pendingReopenSlug = null;
      closeModal(true);
    }
  });

  // Handle direct links (hash-based for backward compat)
  const hash = window.location.hash.substring(1);
  if (hash) {
    openModalBySlug(hash);
  }

  if (!cueDone) initSwipeCue();

  // Listen button — toggle audio playback
  postcardModal.querySelector('.modal-listen-btn').addEventListener('click', function(e) {
    e.stopPropagation();
    toggleAudio();
  });

  // Read button — toggle transcript overlay
  postcardModal.querySelector('.modal-read-btn').addEventListener('click', function(e) {
    e.stopPropagation();
    toggleReadOverlay();
  });

  // Share button — native share sheet with clipboard fallback
  postcardModal.querySelector('.modal-share-btn').addEventListener('click', function(e) {
    e.stopPropagation();
    sharePostcard();
  });

  // ==================
  // Card positions cache
  // ==================
  // Scroll and hover effects need each card's centre. Measuring every card on
  // every animation frame forces a layout per card, which gets slow with
  // hundreds of postcards, so positions are measured once (in page
  // coordinates) and refreshed only when the layout actually changes.
  var grid = document.getElementById('postcard-grid');
  var allItems = Array.from(postcardItems);
  var cardOffsets = new Array(allItems.length).fill(0);
  var cardRandomFactors = allItems.map(function() { return 0.6 + Math.random() * 0.8; }); // 0.6 to 1.4
  var cardCenters = [];      // [{ x, y }] in page coordinates, null if hidden
  var positionsDirty = true;

  function measureCards() {
    var scrollX = window.scrollX;
    var scrollY = window.scrollY;
    cardCenters = allItems.map(function(item, i) {
      if (item.classList.contains('filtered-out')) return null;
      var rect = item.getBoundingClientRect();
      // Remove the inertia offset currently applied so we cache the resting spot
      return {
        x: rect.left + rect.width / 2 + scrollX,
        y: rect.top + rect.height / 2 + scrollY - cardOffsets[i],
        h: rect.height
      };
    });
    positionsDirty = false;
  }

  function invalidatePositions() { positionsDirty = true; }
  window.addEventListener('resize', invalidatePositions);
  document.addEventListener('qp:layoutchange', invalidatePositions);
  if ('ResizeObserver' in window) {
    // Fires when lazy-loaded images change the grid's height
    new ResizeObserver(invalidatePositions).observe(grid);
  } else {
    window.addEventListener('load', invalidatePositions);
  }

  // Effects are decorative: skip them for people who prefer reduced motion
  var reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  // ==================
  // Scroll Inertia Effect
  // ==================
  var scrollDelta = 0;
  var inertiaRunning = false;

  window.addEventListener('scroll', function() {
    var currentY = window.scrollY;
    scrollDelta += currentY - lastScrollY;
    lastScrollY = currentY;

    if (reducedMotionQuery.matches) return;
    if (!inertiaRunning) {
      inertiaRunning = true;
      requestAnimationFrame(tickInertia);
    }
  }, { passive: true });

  function tickInertia() {
    if (positionsDirty) measureCards();

    var anyMoving = false;
    var viewTop = window.scrollY;
    var viewHeight = window.innerHeight;
    var viewCenter = viewTop + viewHeight / 2;
    var margin = viewHeight; // also animate cards just outside the viewport

    // Read phase is done (cache only); below we only write styles.
    for (var i = 0; i < allItems.length; i++) {
      var item = allItems[i];
      var pos = cardCenters[i];

      if (!pos || pos.y + pos.h / 2 < viewTop - margin || pos.y - pos.h / 2 > viewTop + viewHeight + margin) {
        // Hidden or far off-screen: no animation needed
        if (cardOffsets[i] !== 0) {
          cardOffsets[i] = 0;
          item.style.transform = '';
        }
        continue;
      }

      // Cards further from viewport center get more lag
      var distFromCenter = Math.abs(pos.y - viewCenter) / (viewHeight / 2);
      var lagFactor = 0.4 + Math.min(distFromCenter, 1) * 0.6; // 0.4 to 1.0

      var offset = cardOffsets[i] + scrollDelta * lagFactor * cardRandomFactors[i] * 0.7;
      offset = Math.max(-50, Math.min(50, offset)); // clamp
      offset *= 0.9; // ease back toward 0 ("catching up" feel)

      if (Math.abs(offset) > 0.3) {
        cardOffsets[i] = offset;
        item.style.transform = 'translateY(' + offset.toFixed(1) + 'px)';
        anyMoving = true;
      } else if (cardOffsets[i] !== 0) {
        cardOffsets[i] = 0;
        item.style.transform = '';
      }
    }

    scrollDelta = 0;

    if (anyMoving) {
      requestAnimationFrame(tickInertia);
    } else {
      inertiaRunning = false;
    }
  }

  // ==================
  // Neighbor Displacement on Hover
  // ==================
  function clearNeighborShifts() {
    allItems.forEach(function(item) {
      if (item.style.translate) item.style.translate = '';
    });
  }

  function shiftNeighbors(hoveredItem) {
    if (positionsDirty) measureCards();
    var h = cardCenters[allItems.indexOf(hoveredItem)];
    if (!h) return;

    allItems.forEach(function(item, i) {
      var pos = cardCenters[i];
      if (item === hoveredItem || !pos) return;
      var dx = pos.x - h.x;
      var dy = pos.y - h.y;
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist === 0 || dist >= 750) return;

      // Strength tiers: immediate neighbors get strong push, farther ones lighter
      var strength = dist < 250 ? 8 : dist < 500 ? 4 : 2;
      item.style.translate = (dx / dist * strength).toFixed(1) + 'px ' + (dy / dist * strength).toFixed(1) + 'px';
    });
  }

  grid.addEventListener('mouseover', function(e) {
    if (reducedMotionQuery.matches) return;
    var item = e.target.closest('.postcard-item');
    if (!item) {
      // Cursor is over grid gaps — clear displacement
      if (currentHoveredItem) {
        clearNeighborShifts();
        currentHoveredItem = null;
      }
      return;
    }
    if (item === currentHoveredItem) return;
    clearNeighborShifts();
    currentHoveredItem = item;
    shiftNeighbors(item);
  });

  grid.addEventListener('mouseleave', function() {
    clearNeighborShifts();
    currentHoveredItem = null;
  });
});
