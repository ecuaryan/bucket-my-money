// "Try the demo": on wide screens, any demo link loads the live app into the
// hero phone (once) instead of opening a tab. Phones and small windows keep
// the plain link, which opens the demo in a new tab. Served from the same
// origin because the site CSP is script-src 'self' (no inline scripts).
;(function () {
  var phone = document.querySelector('[data-demo-phone]')
  if (!phone) return
  var wide = window.matchMedia('(min-width: 768px)')
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  function loadDemo(href) {
    if (phone.hasAttribute('data-live')) return
    var template = phone.querySelector('template[data-demo-frame]')
    var link = phone.querySelector('a[data-demo]')
    if (!template || !link) return
    var frame = template.content.firstElementChild.cloneNode(true)
    frame.src = href
    phone.setAttribute('data-live', '')
    link.replaceWith(frame)
  }

  document.addEventListener('click', function (event) {
    var link = event.target.closest && event.target.closest('a[data-demo]')
    if (!link || !wide.matches) return
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    loadDemo(link.href)
    phone.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' })
  })
})()
