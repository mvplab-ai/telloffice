// Shared by every page: the header, the menu on small screens, and the Copy button on code.
(() => {
  const top = document.querySelector('.top');
  const onScroll = () => top.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  const menu = document.querySelector('.menu'), drawer = document.getElementById('drawer');
  const setMenu = open => { menu.setAttribute('aria-expanded', String(open)); drawer.hidden = !open; };
  menu.addEventListener('click', () => setMenu(drawer.hidden));
  drawer.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !drawer.hidden) { setMenu(false); menu.focus(); } });

  for (const block of document.querySelectorAll('.code')) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'copy'; b.textContent = 'Copy';
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(block.querySelector('code').textContent); b.textContent = 'Copied'; }
      catch { b.textContent = 'Select and copy'; }
      setTimeout(() => { b.textContent = 'Copy'; }, 1600);
    });
    block.append(b);
  }
})();
