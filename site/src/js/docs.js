// The documentation: search, the menu on small screens, and the mark on the section you read.
(() => {
  const side = document.querySelector('.side'), toggle = document.querySelector('.side-toggle');
  toggle?.addEventListener('click', () => { const open = side.classList.toggle('open'); toggle.setAttribute('aria-expanded', String(open)); });

  /* search: the index loads the first time you use the box */
  const q = document.getElementById('q'), hits = document.getElementById('hits');
  if (q) {
    let index = null, at = -1;
    const load = async () => { index ??= await fetch('/docs/search.json').then(r => r.json()).catch(() => []); return index; };
    const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const close = () => { hits.hidden = true; at = -1; };
    const show = async () => {
      const terms = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.length) return close();
      const found = [];
      for (const p of await load()) {
        const title = p.t.toLowerCase(), heads = p.h.join(' \n ').toLowerCase(), text = p.x.toLowerCase();
        let score = 0, ok = true;
        for (const t of terms) {
          const s = (title.includes(t) ? 12 : 0) + (heads.includes(t) ? 5 : 0) + (p.d.toLowerCase().includes(t) ? 3 : 0) + (text.includes(t) ? 1 : 0);
          if (!s) { ok = false; break; } score += s;
        }
        if (!ok) continue;
        const i = text.indexOf(terms[0]), from = Math.max(0, i - 50);
        const cut = i < 0 ? p.d : (from ? '…' : '') + p.x.slice(from, i + 90).trim() + '…';
        found.push({ p, score, cut });
      }
      found.sort((a, b) => b.score - a.score);
      hits.innerHTML = found.length
        ? found.slice(0, 8).map(f => `<a href="${f.p.u}"><b>${esc(f.p.t)}</b><small>${esc(f.p.s)}</small><span>${esc(f.cut)}</span></a>`).join('')
        : '<p>No page has those words. Try one word, or a different word.</p>';
      hits.hidden = false; at = -1;
    };
    q.addEventListener('input', show);
    q.addEventListener('focus', () => { load(); if (q.value) show(); });
    q.addEventListener('keydown', e => {
      const links = [...hits.querySelectorAll('a')];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); if (!links.length) return;
        at = (at + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
        links.forEach((l, i) => l.classList.toggle('at', i === at)); links[at].scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter') { const l = links[Math.max(at, 0)]; if (l) location.href = l.href; }
      else if (e.key === 'Escape') { close(); q.blur(); }
    });
    addEventListener('click', e => { if (!e.target.closest('.search')) close(); });
    addEventListener('keydown', e => { if (e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) { e.preventDefault(); side.classList.add('open'); q.focus(); } });
  }

  /* mark the section that is on screen */
  const links = [...document.querySelectorAll('.toc a')];
  if (links.length && 'IntersectionObserver' in window) {
    const byId = new Map(links.map(a => [a.hash.slice(1), a]));
    const seen = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) { links.forEach(a => a.classList.remove('here')); byId.get(e.target.id)?.classList.add('here'); }
    }, { rootMargin: '-80px 0px -70% 0px' });
    for (const id of byId.keys()) { const h = document.getElementById(id); if (h) seen.observe(h); }
  }
})();
