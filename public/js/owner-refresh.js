// A small round button, shown only to the signed-in owner, that reloads the site with the latest version.
export function showOwnerRefresh() {
  if (document.querySelector('.owner-refresh')) return;
  const arabic = document.documentElement.lang === 'ar';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'owner-refresh';
  button.setAttribute('aria-label', arabic ? 'تحديث الموقع' : 'Refresh the site');
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/></svg>';
  button.addEventListener('click', () => {
    button.classList.add('is-spinning');
    setTimeout(() => location.reload(), 350);
  });
  document.body.append(button);
}
