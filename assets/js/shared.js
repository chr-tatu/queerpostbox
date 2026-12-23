// Helpers shared by the postcard grid (posts.js) and the postcard page layout.
// Exposed on window.QP because both scripts are plain (non-module) scripts.
(function () {
  var toastTimer = null;

  // Size of the image actually painted inside an <img> using object-fit: contain.
  function visibleImageSize(img) {
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    var rect = img.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    var natRatio = img.naturalWidth / img.naturalHeight;
    if (rect.width / rect.height > natRatio) {
      return { width: rect.height * natRatio, height: rect.height };
    }
    return { width: rect.width, height: rect.width / natRatio };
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

  function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
    prefersReducedMotion: prefersReducedMotion
  };
})();
