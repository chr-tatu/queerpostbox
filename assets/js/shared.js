// Helpers shared by the postcard grid (posts.js) and the postcard page layout.
// Exposed on window.QP because both scripts are plain (non-module) scripts.
(function () {
  var toastTimer = null;

  // Size of the image actually painted inside an <img> using object-fit: contain.
  function visibleImageSize(img) {
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    // Not getBoundingClientRect: that shrinks while the card is turning
    var style = getComputedStyle(img);
    var width = parseFloat(style.width);
    var height = parseFloat(style.height);
    if (!width || !height) return null;
    var natRatio = img.naturalWidth / img.naturalHeight;
    if (width / height > natRatio) {
      return { width: height * natRatio, height: height };
    }
    return { width: width, height: width / natRatio };
  }

  function showToast(message) {
    var toast = document.getElementById('share-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove('visible');
      toast.textContent = '';
    }, 2500);
  }

  // Native share sheet where available, otherwise copy the link.
  function share(url, title) {
    if (navigator.share) {
      navigator.share({ title: title, url: url }).catch(function () {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        showToast('Link copied!');
      }).catch(function () {});
    } else {
      var ta = document.createElement('textarea');
      ta.value = url;
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try { if (document.execCommand('copy')) showToast('Link copied!'); } catch {}
      document.body.removeChild(ta);
    }
  }

  // 61.2 seconds -> "1:02". Rounded up, so it only shows 0:00 at the very end.
  function formatTime(seconds) {
    var total = Math.ceil(seconds);
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
  }

  // Plays the voiceover behind a Listen button. While it plays, the button's
  // label counts down the time left; paused, the time left stays. The button
  // changes as soon as the visitor taps, so a slow connection doesn't look like
  // a dead button.
  function createAudioPlayer(button) {
    var label = button.querySelector('span');
    var labelText = label.textContent;
    var audio = null;
    var playing = false;

    function update() {
      var started = audio && (playing || audio.currentTime > 0);
      // The length is unknown until the start of the file has loaded
      var text = started && isFinite(audio.duration)
        ? formatTime(audio.duration - audio.currentTime)
        : labelText;
      if (label.textContent !== text) label.textContent = text;
    }

    function setPlaying(value) {
      playing = value;
      button.classList.toggle('playing', playing);
      button.setAttribute('aria-label', playing ? 'Pause audio' : 'Listen to postcard');
      update();
    }

    function load(src) {
      var loaded = new Audio(src);
      ['loadedmetadata', 'durationchange', 'timeupdate'].forEach(function (name) {
        loaded.addEventListener(name, function () {
          if (loaded === audio) update();
        });
      });
      loaded.addEventListener('ended', function () {
        if (loaded !== audio) return;
        audio.currentTime = 0; // back to "Listen"
        setPlaying(false);
      });
      loaded.addEventListener('error', function () {
        if (loaded !== audio) return;
        audio = null; // the next tap tries again
        setPlaying(false);
      });
      return loaded;
    }

    return {
      toggle: function (src) {
        if (playing) {
          audio.pause();
          setPlaying(false);
          return;
        }
        if (!audio) audio = load(src);
        var current = audio;
        setPlaying(true);
        current.play().catch(function (error) {
          // AbortError: paused again before it had loaded
          if (current === audio && error.name !== 'AbortError') setPlaying(false);
        });
      },
      stop: function () {
        if (audio) audio.pause();
        audio = null;
        setPlaying(false);
      }
    };
  }

  function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // Gives a button the purple border of an active one. After `ms` it fades out
  // again; without `ms` it stays until the next call.
  var TAP_LIGHT_MS = 120;
  var TURN_MS = 600; // the turn of .flipped in posts.css and postcard.css
  var lightTimers = new WeakMap();

  function lightUp(button, ms) {
    if (!button) return;
    clearTimeout(lightTimers.get(button));
    button.classList.add('lit');
    if (ms === undefined) return;
    lightTimers.set(button, setTimeout(function () { button.classList.remove('lit'); }, ms));
  }

  // Every tap on a postcard's button. Capturing, because some handlers stop the event.
  document.addEventListener('click', function (e) {
    lightUp(e.target.closest('.card-btn, .modal-close-btn'), TAP_LIGHT_MS);
  }, true);

  // Turn a postcard by swiping (touch) or by holding the mouse button and
  // dragging. The card follows the pointer and settles on the nearest side.
  //   area:        element that listens for the gesture
  //   getCard:     returns the element to rotate, or null to ignore the gesture
  //   isFlipped:   whether the card currently shows its back
  //   onFlip:      switches the card to its other side
  //   button:      its Flip button, lit up while the card turns (optional)
  // `area` needs `touch-action: pan-y pinch-zoom`, so the browser keeps vertical
  // scrolling and zooming while sideways swipes come here.
  var START_DISTANCE = 8;  // px before a press counts as a drag, not a tap
  var SCREEN_EDGE = 24;    // px left to the phone's own back swipe
  var FLIP_SHARE = 0.3;    // share of the card's width that turns it over
  var FLICK_DISTANCE = 30; // px that are enough for a quick swipe,
  var FLICK_MS = 250;      // meaning one that is over within this time
  var SETTLE_MS = 300;

  function addFlipGesture(area, options) {
    var drag = null;
    var finishSettling = null;

    area.addEventListener('pointerdown', function (e) {
      // A second finger must not drop a turn in progress: its end resets the card
      if (!e.isPrimary || e.button !== 0) return;
      drag = null;
      if (e.pointerType !== 'mouse' &&
          (e.clientX < SCREEN_EDGE || e.clientX > window.innerWidth - SCREEN_EDGE)) return;
      drag = { id: e.pointerId, target: e.target, x: e.clientX, y: e.clientY, time: e.timeStamp, active: false };
    });

    area.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;

      if (!drag.active) {
        if (Math.abs(dy) > START_DISTANCE && Math.abs(dy) >= Math.abs(dx)) { drag = null; return; }
        if (Math.abs(dx) <= START_DISTANCE) return;
        if (finishSettling) finishSettling();
        drag.card = options.getCard(drag.target, e.pointerType);
        if (!drag.card) { drag = null; return; }
        stopFlipHint(true);
        drag.active = true;
        lightUp(options.button);
        drag.width = drag.card.offsetWidth || 1;
        drag.base = options.isFlipped(drag.card) ? -180 : 0;
        area.setPointerCapture(e.pointerId);
      }

      drag.dx = dx;
      if (!prefersReducedMotion()) {
        var turn = Math.max(-180, Math.min(180, dx / drag.width * 180));
        drag.card.style.transition = 'none';
        drag.card.style.transform = 'rotateY(' + (drag.base + turn) + 'deg)';
      }
    });

    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      if (!d.active) return;

      var flick = Math.abs(d.dx) > FLICK_DISTANCE && e.timeStamp - d.time < FLICK_MS;
      var turned = e.type === 'pointerup' && (Math.abs(d.dx) > d.width * FLIP_SHARE || flick);
      if (turned) options.onFlip(d.card);
      lightUp(options.button, SETTLE_MS);
      if (e.type === 'pointerup') swallowClick();
      if (prefersReducedMotion()) return; // the stylesheet cross-fades instead

      // Settle in the direction of the drag, then hand over to the CSS class
      var timer;
      finishSettling = function () {
        clearTimeout(timer);
        finishSettling = null;
        d.card.style.transition = 'none';
        d.card.style.transform = '';
        d.card.offsetHeight; // force reflow, so the hand-over isn't animated
        d.card.style.transition = '';
      };
      d.card.style.transition = 'transform ' + SETTLE_MS + 'ms ease-out';
      d.card.style.transform = 'rotateY(' + (d.base + (turned ? (d.dx > 0 ? 180 : -180) : 0)) + 'deg)';
      timer = setTimeout(finishSettling, SETTLE_MS + 20);
    }
    area.addEventListener('pointerup', end);
    area.addEventListener('pointercancel', end);

    // Keep the browser from treating the swipe as a scroll as well: it would go on
    // coasting after the finger lifts, and the next tap would only stop that
    // instead of pressing the button. Runs after the pointermove above.
    area.addEventListener('touchmove', function (e) {
      if (drag && drag.active && e.cancelable) e.preventDefault();
    }, { passive: false });

    // Browsers would otherwise start dragging the image itself
    area.addEventListener('dragstart', function (e) { e.preventDefault(); });
  }

  // The open card tilts a little, twice with a pause in between, while its Flip
  // button has a purple border: there is another side. Both last 3 seconds.
  // It plays once per page load, and not at all if the visitor has already turned
  // a card; that is only remembered until the page is closed or reloaded, nothing
  // is stored. With reduced motion only the border shows.
  var HINT_DELAY = 500;
  var HINT_MS = 3050;
  var HINT_TILTS = 2;
  var HINT_TILT_EVERY = 1950; // the last tilt ends as the border goes away
  var hintDone = false;
  var hintTimer = null;
  var hintAnimation = null;
  var hintButton = null;

  function showFlipHint(card, button) {
    stopFlipHint();
    if (hintDone) return;
    hintTimer = setTimeout(function () {
      hintDone = true;
      hintButton = button;
      button.classList.add('hinting');
      hintTimer = setTimeout(stopFlipHint, HINT_MS);
      if (prefersReducedMotion() || !card.animate) return;
      hintAnimation = card.animate([
        { transform: 'rotateY(0deg)', easing: 'ease-in-out' },
        { transform: 'rotateY(-14deg)', offset: 0.2, easing: 'ease-in-out' },
        { transform: 'rotateY(5deg)', offset: 0.39, easing: 'ease-in-out' },
        { transform: 'rotateY(0deg)', offset: 0.56 },
        { transform: 'rotateY(0deg)' }
      ], { duration: HINT_TILT_EVERY, iterations: HINT_TILTS });
    }, HINT_DELAY);
  }

  // learned: the visitor turned a card, so the hint has done its job
  function stopFlipHint(learned) {
    if (learned) hintDone = true;
    clearTimeout(hintTimer);
    if (hintAnimation) hintAnimation.cancel();
    if (hintButton) hintButton.classList.remove('hinting');
    hintAnimation = null;
    hintButton = null;
  }

  // Letting go after a drag also fires a click, which would open or close a card.
  // A new press ends this at once: on a busy phone the timer can run late, and
  // would then swallow the visitor's next tap.
  function swallowClick() {
    function stop(e) {
      e.preventDefault();
      e.stopPropagation();
      done();
    }
    function done() {
      clearTimeout(timer);
      window.removeEventListener('click', stop, { capture: true });
      window.removeEventListener('pointerdown', done, { capture: true });
    }
    var timer = setTimeout(done, 50);
    window.addEventListener('click', stop, { capture: true });
    window.addEventListener('pointerdown', done, { capture: true });
  }

  // Compact header on scroll (styled for phones only, see main.css). The gap
  // between the two thresholds stops it flickering around a single point.
  var header = document.querySelector('.site-header');
  function updateHeader() {
    if (window.scrollY > 40) header.classList.add('compact');
    else if (window.scrollY < 10) header.classList.remove('compact');
  }
  if (header) {
    window.addEventListener('scroll', updateHeader, { passive: true });
    updateHeader();
  }

  window.QP = {
    visibleImageSize: visibleImageSize,
    showToast: showToast,
    share: share,
    createAudioPlayer: createAudioPlayer,
    addFlipGesture: addFlipGesture,
    lightUp: lightUp,
    TURN_MS: TURN_MS,
    showFlipHint: showFlipHint,
    stopFlipHint: stopFlipHint,
    prefersReducedMotion: prefersReducedMotion
  };
})();
