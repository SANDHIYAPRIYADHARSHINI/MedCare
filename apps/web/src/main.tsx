if (window.location.pathname === '/') {
  window.location.replace('/inventory/' + window.location.search + window.location.hash)
} else {
  void import('./patient')
}