// Transitions entre les pages, zoom sur les images et diaporamas.
// Sans JavaScript, le blog reste entièrement lisible.
(() => {
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pause = ms => new Promise(r => setTimeout(r, calme ? 0 : ms));
  const racine = document.documentElement;
  const accueil = new URL(document.querySelector('.site-title').href).pathname;
  const $ = (s, d = document) => d.querySelector(s);
  let nettoyages = [];

  // --- Zoom : un clic sur une image de l'article l'agrandit
  function zoom(img) {
    const r = img.getBoundingClientRect(), l = innerWidth, h = innerHeight, marge = l < 700 ? 12 : 48;
    const ratio = (img.naturalWidth || r.width) / (img.naturalHeight || r.height);
    const large = Math.min(l - 2 * marge, (h - 2 * marge) * ratio), haut = large / ratio;
    const fond = document.createElement('div'), copie = img.cloneNode();
    fond.className = 'zoom';
    fond.setAttribute('role', 'dialog');
    fond.setAttribute('aria-modal', 'true');
    fond.setAttribute('aria-label', 'Image agrandie, Échap pour fermer');
    fond.tabIndex = -1;
    copie.removeAttribute('role'); copie.removeAttribute('tabindex'); copie.removeAttribute('class');
    copie.style.cssText = `left:${(l - large) / 2}px;top:${(h - haut) / 2}px;width:${large}px;height:${haut}px`;
    const depart = `translate(${r.left + r.width / 2 - l / 2}px,${r.top + r.height / 2 - h / 2}px) scale(${r.width / large})`;
    copie.style.transform = depart;
    fond.append(copie);
    document.body.append(fond);
    fond.getBoundingClientRect();
    fond.classList.add('ouvert');
    copie.style.transform = 'none';
    fond.focus({ preventScroll: true });
    let ferme = false;
    const fermer = async () => {
      if (ferme) return;
      ferme = true;
      removeEventListener('scroll', fermer);
      removeEventListener('resize', fermer);
      fond.classList.remove('ouvert');
      copie.style.transform = depart;
      await pause(300);
      fond.remove();
      if (img.isConnected) img.focus({ preventScroll: true });
    };
    fond.addEventListener('click', fermer);
    fond.addEventListener('keydown', e => { if (['Escape', 'Enter', ' ', 'Tab'].includes(e.key)) { e.preventDefault(); fermer(); } });
    addEventListener('scroll', fermer, { passive: true });
    addEventListener('resize', fermer);
    nettoyages.push(fermer);
  }

  // --- Diaporama : avance seul quand il est visible, s'arrête dès qu'on y touche
  function diaporama(bloc) {
    const images = [...bloc.querySelectorAll('img')];
    if (images.length < 2) return;
    const points = document.createElement('div');
    points.className = 'points';
    let n = 0, visible = false, auto = !calme;
    const montrer = i => {
      n = (i + images.length) % images.length;
      images.forEach((im, k) => { im.classList.toggle('vue', k === n); im.tabIndex = k === n ? 0 : -1; im.setAttribute('aria-hidden', k !== n); });
      [...points.children].forEach((p, k) => p.setAttribute('aria-current', k === n));
    };
    images.forEach((_, k) => {
      const p = document.createElement('button');
      p.type = 'button';
      p.setAttribute('aria-label', `Image ${k + 1} sur ${images.length}`);
      p.addEventListener('click', () => { auto = false; montrer(k); });
      points.append(p);
    });
    bloc.classList.add('actif');
    bloc.after(points);
    montrer(0);
    let x0 = null;
    bloc.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    bloc.addEventListener('touchend', e => {
      const dx = e.changedTouches[0].clientX - x0;
      if (Math.abs(dx) > 40) { auto = false; montrer(n + (dx < 0 ? 1 : -1)); }
    });
    const vue = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: .5 });
    vue.observe(bloc);
    const minuterie = setInterval(() => { if (auto && visible && !bloc.matches(':hover') && !$('.zoom')) montrer(n + 1); }, 4000);
    nettoyages.push(() => { clearInterval(minuterie); vue.disconnect(); });
  }

  function preparer() {
    document.querySelectorAll('.prose img').forEach(img => {
      if (img.closest('a')) return;
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', 'Agrandir l’image' + (img.alt ? ' : ' + img.alt : ''));
      img.addEventListener('click', () => zoom(img));
      img.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zoom(img); } });
    });
    document.querySelectorAll('.prose .diaporama').forEach(diaporama);
  }

  // --- Transitions : la page s'efface, la suivante apparaît, l'en-tête ne bouge pas
  let ici = location.pathname + location.search, vers = ici, tour = 0;
  async function aller(url, y) {
    const moi = ++tour, u = new URL(url);
    vers = u.pathname + u.search;
    racine.classList.add('sortie');
    try {
      const [rep] = await Promise.all([fetch(url), pause(280)]);
      if (!rep.ok || !(rep.headers.get('content-type') || '').includes('html')) throw 0;
      const doc = new DOMParser().parseFromString(await rep.text(), 'text/html');
      if (moi !== tour) return;
      const neuf = $('main', doc);
      if (!neuf) throw 0;
      nettoyages.forEach(f => f());
      nettoyages = [];
      if (y === undefined) history.pushState({}, '', url);
      ici = location.pathname + location.search;
      document.title = doc.title;
      document.body.className = doc.body.className;
      $('main').replaceWith(document.adoptNode(neuf));
      $('.site-header nav').replaceWith(document.adoptNode($('.site-header nav', doc)));
      preparer();
      const cible = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (cible && !y) cible.scrollIntoView(); else scrollTo(0, y || 0);
      const titre = $('main h1');
      if (titre) { titre.tabIndex = -1; titre.focus({ preventScroll: true }); }
      racine.classList.add('entree');
      racine.classList.remove('sortie');
      await pause(600);
      if (moi === tour) racine.classList.remove('entree');
    } catch (e) {
      if (moi === tour) location.href = url;
    }
  }

  addEventListener('click', e => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
    const u = new URL(a.href);
    if (u.origin !== location.origin || !u.pathname.startsWith(accueil) || /\.\w+$/.test(u.pathname)) return;
    if (u.pathname + u.search === vers) { if (!u.hash) { e.preventDefault(); scrollTo({ top: 0, behavior: calme ? 'auto' : 'smooth' }); } return; }
    e.preventDefault();
    aller(u.href);
  });

  history.scrollRestoration = 'manual';
  let attente;
  addEventListener('scroll', () => {
    clearTimeout(attente);
    attente = setTimeout(() => { if (!racine.classList.contains('sortie')) history.replaceState({ y: scrollY }, ''); }, 120);
  }, { passive: true });
  addEventListener('popstate', e => {
    clearTimeout(attente);
    const y = e.state && e.state.y;
    if (location.pathname + location.search === ici) { tour++; vers = ici; racine.classList.remove('sortie'); if (y !== undefined && y !== null) scrollTo(0, y); return; }
    aller(location.href, y || 0);
  });
  if (history.state && history.state.y) scrollTo(0, history.state.y);

  preparer();
})();
