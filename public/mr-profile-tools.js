/* Hide redundant refresh controls on the mobile panels. */
if (['/customer','/picker'].includes(location.pathname)) {
  document.documentElement.classList.add('mr-hide-manual-refresh');
  if (!document.querySelector('link[data-mr-profile-tools]')) {
    const link=document.createElement('link');
    link.rel='stylesheet';link.href='/mr-profile-tools.css';link.dataset.mrProfileTools='1';
    document.head.append(link);
  }
}
