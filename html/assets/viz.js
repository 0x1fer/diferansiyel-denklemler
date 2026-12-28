/* Etkileşimli arayüzler: çekirdek.
   Oynatıcı kullanan bileşenler çözümü baştan sona yürütüp "kare" (frame) listesi üretir; ortak oynatıcı bu
   kareleri oynatır, ileri/geri sarar ve kod panelinde ilgili satırı vurgular. */
(function () {
  'use strict';
  const V = (window.BZV = { reg: {} });

  // ------------------------------------------------------------ küçük yardımcılar
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  };
  const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  V.esc = esc;
  V.el = el;

  // ------------------------------------------------------------ FLIP: anahtarlı öğeleri eski yerinden yeni yerine kaydır
  V.flip = function (box, html, dur) {
    const old = new Map();
    if (dur) box.querySelectorAll('[data-k]').forEach((e) => old.set(e.dataset.k, e.getBoundingClientRect()));
    box.innerHTML = html;
    if (!dur || !box.animate) return;
    box.querySelectorAll('[data-k]').forEach((e) => {
      const o = old.get(e.dataset.k);
      if (!o) {
        e.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: dur, easing: 'ease-out' });
        return;
      }
      const n = e.getBoundingClientRect();
      const dx = o.left - n.left;
      const dy = o.top - n.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5)
        e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], {
          duration: dur,
          easing: 'cubic-bezier(.25,.8,.25,1)',
        });
    });
  };

  // ------------------------------------------------------------ oynatıcı
  const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 5, 8];
  V.Player = function (host, cfg) {
    const P = this;
    P.cfg = cfg;
    P.frames = [];
    P.i = 0;
    P.timer = 0;
    P.speed = cfg.speed || 3;
    P.view = cfg.views ? cfg.views[0][0] : null;

    const card = el('div', 'viz-card');
    card.tabIndex = 0;
    const head = el('div', 'viz-head');
    P.msg = el('div', 'viz-msg');
    P.stats = el('div', 'viz-stats');
    head.append(P.msg, P.stats);
    if (cfg.views) {
      const seg = el('div', 'viz-seg');
      P.setView = (k) => {
        P.view = k;
        seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === k));
      };
      cfg.views.forEach(([k, label]) => {
        const b = el('button', k === P.view ? 'on' : '', esc(label));
        b.type = 'button';
        b.dataset.v = k;
        b.onclick = () => {
          P.setView(k);
          P.show(0);
        };
        seg.append(b);
      });
      head.append(seg);
    }
    P.stage = el('div', 'viz-stage');
    if (cfg.stageClass) P.stage.classList.add(...cfg.stageClass.split(' '));
    const legend = el('div', 'viz-legend');
    (cfg.legend || []).forEach(([c, label]) => legend.append(el('span', '', `<i class="sw ${c}"></i>${esc(label)}`)));

    const prog = el('div', 'viz-prog');
    P.slider = el('input');
    P.slider.type = 'range';
    P.slider.min = 0;
    P.slider.value = 0;
    P.slider.setAttribute('aria-label', 'Adım');
    P.pct = el('span', 'viz-pct', '0%');
    prog.append(P.slider, P.pct);
    P.slider.oninput = () => {
      P.pause();
      P.go(+P.slider.value, 0);
    };

    const ctrl = el('div', 'viz-ctrl');
    const left = el('div', 'viz-cl');
    P.playBtn = el('button', 'viz-btn primary', 'Oynat');
    P.playBtn.type = 'button';
    P.playBtn.onclick = () => (P.timer ? P.pause() : P.play());
    const prev = el('button', 'viz-btn sq', '‹');
    prev.type = 'button';
    prev.title = 'Önceki adım';
    prev.onclick = () => {
      P.pause();
      P.go(P.i - 1);
    };
    const next = el('button', 'viz-btn sq', '›');
    next.type = 'button';
    next.title = 'Sonraki adım';
    next.onclick = () => {
      P.pause();
      P.go(P.i + 1);
    };
    left.append(P.playBtn, prev, next);
    (cfg.buttons || []).forEach(([label, fn, title]) => {
      const b = el('button', 'viz-btn', esc(label));
      b.type = 'button';
      if (title) b.title = title;
      b.onclick = () => fn(P);
      left.append(b);
    });
    P.stepLbl = el('span', 'viz-step', 'Adım 0 / 0');
    left.append(P.stepLbl);
    const right = el('div', 'viz-cr');
    const sp = el('label', 'viz-rng', '<span>Hız <b></b></span>');
    const spIn = el('input');
    spIn.type = 'range';
    spIn.min = 0;
    spIn.max = SPEEDS.length - 1;
    spIn.value = P.speed;
    const spLbl = sp.querySelector('b');
    const setSp = () => {
      P.speed = +spIn.value;
      spLbl.textContent = SPEEDS[P.speed] + '×';
      if (P.timer) {
        P.pause();
        P.play();
      }
    };
    spIn.oninput = setSp;
    sp.append(spIn);
    right.append(sp);
    if (cfg.size) {
      const sz = el('label', 'viz-rng', '<span>Boyut <b></b></span>');
      const szIn = el('input');
      szIn.type = 'range';
      szIn.min = cfg.size.min;
      szIn.max = cfg.size.max;
      szIn.value = cfg.size.val;
      const szLbl = sz.querySelector('b');
      szLbl.textContent = szIn.value + ' eleman';
      szIn.oninput = () => (szLbl.textContent = szIn.value + ' eleman');
      szIn.onchange = () => cfg.size.onChange(+szIn.value, P);
      P.sizeIn = szIn;
      sz.append(szIn);
      right.append(sz);
    }
    ctrl.append(left, right);
    P.ops = el('div', 'viz-ops');
    const code = el('div', 'viz-code');
    code.append(el('div', 'viz-code-h', 'KOD <span></span>'));
    P.codeTitle = code.querySelector('.viz-code-h span');
    P.codeBox = el('pre', '');
    code.append(P.codeBox);
    P.codeKey = null;

    card.append(head, P.stage, legend, prog, ctrl, P.ops);
    if (cfg.code) card.append(code);
    host.append(card);
    host.bzPlayer = P;
    setSp();

    card.addEventListener('keydown', (e) => {
      if (e.target !== card) return;
      if (e.key === 'ArrowRight') {
        P.pause();
        P.go(P.i + 1);
        e.preventDefault();
      } else if (e.key === 'ArrowLeft') {
        P.pause();
        P.go(P.i - 1);
        e.preventDefault();
      } else if (e.key === ' ') {
        P.timer ? P.pause() : P.play();
        e.preventDefault();
      }
    });
    P.card = card;
  };
  const PP = V.Player.prototype;
  PP.delay = function () {
    return 900 / SPEEDS[this.speed];
  };
  PP.dur = function () {
    return reduced() ? 0 : Math.min(480, this.delay() * 0.8);
  };
  PP.load = function (frames, autoplay) {
    this.pause();
    this.frames = frames;
    this.slider.max = Math.max(0, frames.length - 1);
    this.i = 0;
    this.show(0);
    if (autoplay) this.play();
  };
  PP.go = function (i, dur) {
    if (!this.frames.length) return;
    i = Math.max(0, Math.min(this.frames.length - 1, i));
    this.i = i;
    this.show(dur == null ? this.dur() : dur);
  };
  PP.show = function (dur) {
    const f = this.frames[this.i];
    if (!f) return;
    const N = this.frames.length;
    this.slider.value = this.i;
    const pct = N > 1 ? Math.round((100 * this.i) / (N - 1)) : 100;
    this.pct.textContent = pct + '%';
    this.slider.style.setProperty('--p', pct + '%');
    this.stepLbl.textContent = `Adım ${this.i + 1} / ${N}`;
    this.msg.innerHTML = f.msg || '';
    const st = this.cfg.stats || [];
    this.stats.innerHTML = st
      .filter(([k]) => f.st && f.st[k] != null)
      .map(([k, label, tip]) => `<span${tip ? ` title="${esc(tip)}"` : ''}>${esc(label)}: <b>${f.st[k]}</b></span>`)
      .join('<i>·</i>');
    this.cfg.render(f, dur || 0, this);
    if (this.cfg.code) this.hl(f);
    if (this.i >= N - 1 && this.timer) this.pause();
    this.playBtn.textContent = this.timer ? 'Duraklat' : this.i >= N - 1 && N > 1 ? 'Tekrar oynat' : 'Oynat';
  };
  PP.hl = function (f) {
    const key = f.code || 'main';
    if (key !== this.codeKey) {
      const c = this.cfg.code[key] || [];
      this.codeKey = key;
      this.codeTitle.textContent = this.cfg.codeTitles ? this.cfg.codeTitles[key] || '' : '';
      this.codeBox.innerHTML = c
        .map((ln, k) => `<span class="ln" data-n="${k + 1}"><i>${k + 1}</i>${hlCode(ln)}</span>`)
        .join('');
    }
    const lines = [].concat(f.line || []);
    this.codeBox.querySelectorAll('.ln').forEach((e) => e.classList.toggle('on', lines.includes(+e.dataset.n)));
  };
  PP.play = function () {
    if (this.i >= this.frames.length - 1) {
      this.i = 0;
      this.show(0);
    }
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (this.i >= this.frames.length - 1) return this.pause();
      this.i++;
      this.show(this.dur());
    }, this.delay());
    this.playBtn.textContent = 'Duraklat';
  };
  PP.pause = function () {
    clearInterval(this.timer);
    this.timer = 0;
    const N = this.frames.length;
    this.playBtn.textContent = this.i >= N - 1 && N > 1 ? 'Tekrar oynat' : 'Oynat';
  };
  PP.say = function (html) {
    this.msg.innerHTML = html;
  };

  const KW = /\b(for|while|if|else|return|break|NULL|true|false|new|delete|void|int|double)\b/g;
  function hlCode(s) {
    let out = esc(s);
    const ci = out.indexOf('//');
    let tail = '';
    if (ci >= 0) {
      tail = '<span class="c">' + out.slice(ci) + '</span>';
      out = out.slice(0, ci);
    }
    out = out.replace(KW, '<span class="k">$1</span>').replace(/\b(\d+)\b/g, '<span class="n">$1</span>');
    return out + tail;
  }

  // ------------------------------------------------------------ kontrol satırı (giriş + düğmeler)
  V.opsRow = function (P, label, ph, hint, buttons, val) {
    const row = el('div', 'viz-row');
    if (label) row.append(el('span', 'viz-lbl', esc(label)));
    const inp = el('input', 'viz-in');
    inp.type = 'text';
    inp.placeholder = ph || '';
    if (val != null) inp.value = val;
    row.append(inp);
    buttons.forEach(([t, fn, cls]) => {
      const b = el('button', 'viz-btn' + (cls ? ' ' + cls : ''), esc(t));
      b.type = 'button';
      b.onclick = () => fn(inp.value, inp);
      row.append(b);
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        buttons[0][1](inp.value, inp);
      }
    });
    if (hint) row.append(el('span', 'viz-hint', esc(hint)));
    P.ops.append(row);
    return inp;
  };
  V.btnRow = function (P, label, buttons) {
    const row = el('div', 'viz-row');
    if (label) row.append(el('span', 'viz-lbl', esc(label)));
    buttons.forEach(([t, fn, cls, title]) => {
      const b = el('button', 'viz-btn' + (cls ? ' ' + cls : ''), esc(t));
      b.type = 'button';
      if (title) b.title = title;
      b.onclick = () => fn(b);
      row.append(b);
    });
    P.ops.append(row);
    return row;
  };

  // ------------------------------------------------------------ başlatma (görünür olunca kur)
  V.init = function () {
    const boxes = document.querySelectorAll('.viz[data-viz]');
    const build = (box) => {
      if (box.dataset.ready) return;
      box.dataset.ready = '1';
      const f = V.reg[box.dataset.viz];
      if (!f) {
        box.textContent = 'Animasyon bulunamadı: ' + box.dataset.viz;
        return;
      }
      try {
        f(box, box.dataset.init || '');
      } catch (err) {
        box.textContent = 'Animasyon yüklenemedi.';
        console.error(err);
      }
    };
    if (!('IntersectionObserver' in window)) return boxes.forEach(build);
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            io.unobserve(e.target);
            build(e.target);
          }
        }),
      { rootMargin: '400px 0px' }
    );
    boxes.forEach((b) => io.observe(b));
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(V.init));
  else setTimeout(V.init);
})();

/* Ortak grafik ve arayüz yardımcıları (BZV.G). Bütün konular kullanabilir; stilleri konu01.css içindeki "gr-" sınıflarıdır.
   G.say(2.5) "2,5"   G.tsay(-1/6) "-\\frac{1}{6}" (KaTeX için)   G.mat(tex) satır içi formül HTML'i   G.matd(tex) ortalı formül
   G.kart(host, ad)   G.secim, G.kaydir, G.dugme, G.canli   G.sahne(ust, (W) => svgMetni, tikla)
   G.duzlem({W, H, x: [a, b], y: [c, d]}) -> .egri(f, sinif) .nokta .parca .alan .yazi .svg(ad) */
(function () {
  'use strict';
  const V = window.BZV;
  const el = V.el;
  const G = (V.G = {});
  let kimlik = 0;

  // ---------------------------------------------------------------- sayı yazımı
  G.say = (v, d = 2) => {
    const r = Math.round(v * 10 ** d) / 10 ** d;
    return String(r === 0 ? 0 : r).replace('-', '−').replace('.', ',');
  };
  // Küçük paydalı kesirse \frac, değilse ondalık
  G.tsay = (v, enb = 24) => {
    if (Math.abs(v) < 1e-9) return '0';
    for (let q = 1; q <= enb; q++) {
      const p = v * q;
      if (Math.abs(p - Math.round(p)) < 1e-9) {
        const a = Math.abs(Math.round(p));
        return (v < 0 ? '-' : '') + (q === 1 ? a : `\\frac{${a}}{${q}}`);
      }
    }
    return (v < 0 ? '-' : '') + String(Math.round(Math.abs(v) * 100) / 100).replace('.', '{,}');
  };
  // Toplamda terim: işareti önünde. ekle('x', 1.5) -> "+\frac{3}{2}x", katsayı 0 ise boş
  G.terim = (k, ad) => {
    if (Math.abs(k) < 1e-9) return '';
    const a = Math.abs(k);
    return (k < 0 ? '-' : '+') + (ad && Math.abs(a - 1) < 1e-9 ? '' : G.tsay(a)) + (ad || '');
  };
  G.bas = (s) => s.replace(/^\+/, '') || '0'; // baştaki artıyı at
  G.par = (v) => (v < 0 ? `\\left(${G.tsay(v)}\\right)` : G.tsay(v)); // eksi sayı paranteze
  G.uslu = (v, n) => `${v >= 0 && !Number.isInteger(v) ? `\\left(${G.tsay(v)}\\right)` : G.par(v)}^{${n}}`; // üs alınacak sayı: eksi ve kesir parantezli

  // ---------------------------------------------------------------- KaTeX (arayüz ilk kurulurken yüklenir)
  let istek = false;
  function yukle() {
    if (istek || window.katex) return;
    istek = true;
    const s = document.createElement('script');
    s.src = 'assets/katex/katex.min.js';
    s.onload = () =>
      document.querySelectorAll('[data-tex]').forEach((e) => {
        e.innerHTML = cevir(e.dataset.tex, e.classList.contains('gr-md'));
      });
    document.head.append(s);
  }
  const cevir = (t, d) => window.katex.renderToString(t, { displayMode: !!d, throwOnError: false, strict: 'ignore', output: 'html' });
  const yaz = (t, d) => {
    yukle();
    return `<span class="${d ? 'gr-md' : 'gr-m'}" data-tex="${V.esc(t)}">${window.katex ? cevir(t, d) : V.esc(t.replace(/\\[a-z]+|[{}]/gi, ' '))}</span>`;
  };
  G.mat = (t) => yaz(t, false);
  G.matd = (t) => yaz(t, true);

  // ---------------------------------------------------------------- kart ve denetimler
  G.kart = (host, ad) => {
    const c = el('div', 'viz-card gr');
    c.setAttribute('role', 'group');
    c.setAttribute('aria-label', ad);
    c.append(el('p', 'gr-ad', V.esc(ad)));
    host.append(c);
    return c;
  };
  G.kaydir = (ust, ad, o, fn) => {
    const l = el('label', 'gr-kay', `<span><span class="gr-kad">${ad}</span> <output></output></span>`);
    const i = el('input');
    i.type = 'range';
    i.min = o.min;
    i.max = o.max;
    i.step = o.step || 1;
    i.value = o.val;
    l.append(i);
    ust.append(l);
    const cik = l.querySelector('output');
    const yz = () => {
      cik.textContent = (o.yaz || G.say)(+i.value);
      i.setAttribute('aria-valuetext', cik.textContent);
      i.style.setProperty('--p', (100 * (i.value - i.min)) / (i.max - i.min) + '%');
    };
    i.oninput = () => {
      yz();
      fn(+i.value);
    };
    yz();
    return {
      el: l,
      set(v) {
        i.value = v;
        yz();
      },
      ad(h) {
        l.querySelector('.gr-kad').innerHTML = h;
      },
      goster(b) {
        l.style.display = b ? '' : 'none';
      },
    };
  };
  G.secim = (ust, ad, liste, ilk, fn) => {
    const s = el('div', 'viz-seg gr-seg');
    s.setAttribute('role', 'group');
    s.setAttribute('aria-label', ad);
    const sec = (k) =>
      s.querySelectorAll('button').forEach((b) => {
        b.classList.toggle('on', b.dataset.v === k);
        b.setAttribute('aria-pressed', b.dataset.v === k);
      });
    liste.forEach(([k, h]) => {
      const b = el('button', '', h);
      b.type = 'button';
      b.dataset.v = k;
      b.onclick = () => {
        sec(k);
        fn(k);
      };
      s.append(b);
    });
    ust.append(s);
    sec(ilk);
    return sec;
  };
  G.dugme = (ust, t, fn, cls) => {
    const b = el('button', 'viz-btn ' + (cls || ''), t);
    b.type = 'button';
    b.onclick = fn;
    ust.append(b);
    return b;
  };
  G.canli = () => {
    const m = el('div', 'gr-acik');
    m.setAttribute('aria-live', 'polite');
    return m;
  };

  // Genişliğe göre çizilen sahne: yazılar telefonda da aynı boyda kalır. tikla(px, py, W) isteğe bağlı.
  G.sahne = (ust, ciz, tikla) => {
    const s = el('div', 'viz-stage gr-sahne');
    ust.append(s);
    let W = 0;
    const yap = () => {
      W = Math.max(250, Math.min(680, Math.floor(s.clientWidth - 16)));
      s.innerHTML = ciz(W);
    };
    if (window.ResizeObserver)
      new ResizeObserver(() => {
        if (Math.abs(Math.min(680, s.clientWidth - 16) - W) > 2) yap();
      }).observe(s);
    if (tikla) {
      s.classList.add('gr-tik');
      s.addEventListener('click', (e) => {
        const v = s.querySelector('svg');
        const r = v.getBoundingClientRect();
        tikla(((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * W) / r.width, W);
      });
    }
    return yap;
  };

  // ---------------------------------------------------------------- koordinat düzlemi
  G.duzlem = (o) => {
    const { W, H } = o;
    const [a, b] = o.x;
    const [c, d] = o.y;
    const P = { l: 14, r: 22, t: 20, b: 14 };
    const sx = (x) => P.l + ((x - a) / (b - a)) * (W - P.l - P.r);
    const sy = (y) => P.t + ((d - y) / (d - c)) * (H - P.t - P.b);
    const n = (v) => v.toFixed(1);
    const id = 'gr' + ++kimlik;
    let alt = '';
    let govde = '';
    let ust = '';
    const xa = Math.min(Math.max(0, a), b);
    const ya = Math.min(Math.max(0, c), d);
    const adim = (r, px) => [1, 2, 5, 10, 20, 50].find((k) => (k / r) * px >= 30) || 100;
    const ax = o.xadim || adim(b - a, W);
    const ay = o.yadim || adim(d - c, H);
    let iz = '';
    for (let x = Math.ceil(a / ax) * ax; x <= b + 1e-9; x += ax) {
      iz += `<line class="gr-iz" x1="${n(sx(x))}" x2="${n(sx(x))}" y1="${P.t}" y2="${H - P.b}"/>`;
      if (Math.abs(x) > 1e-9) iz += `<text class="gr-t" text-anchor="middle" x="${n(sx(x))}" y="${n(sy(ya) + 15)}">${G.say(x)}</text>`;
    }
    for (let y = Math.ceil(c / ay) * ay; y <= d + 1e-9; y += ay) {
      iz += `<line class="gr-iz" y1="${n(sy(y))}" y2="${n(sy(y))}" x1="${P.l}" x2="${W - P.r}"/>`;
      if (Math.abs(y) > 1e-9) iz += `<text class="gr-t" text-anchor="end" x="${n(sx(xa) - 6)}" y="${n(sy(y) + 4)}">${G.say(y)}</text>`;
    }
    const eks =
      `<path class="gr-eks" d="M${P.l},${n(sy(ya))}H${W - P.r + 6}m-6,-4l6,4l-6,4M${n(sx(xa))},${H - P.b}V${P.t - 8}m-4,6l4,-6l4,6"/>` +
      `<text class="gr-e" x="${W - P.r + 10}" y="${n(sy(ya) + 5)}">${o.xad || 'x'}</text><text class="gr-e" text-anchor="start" x="${n(sx(xa) + 9)}" y="${P.t - 5}">${o.yad || 'y'}</text>`;
    const D = {
      sx,
      sy,
      tx: (px) => a + ((px - P.l) / (W - P.l - P.r)) * (b - a),
      ty: (py) => d - ((py - P.t) / (H - P.t - P.b)) * (d - c),
      egri(f, cls = '', dom) {
        const [u, v] = dom || [a, b];
        const N = 160;
        let p = '';
        let acik = false;
        for (let i = 0; i <= N; i++) {
          const x = u + ((v - u) * i) / N;
          const y = f(x);
          if (!isFinite(y)) {
            acik = false;
            continue;
          }
          const yy = Math.max(-3000, Math.min(3000, sy(y)));
          p += (acik ? 'L' : 'M') + n(sx(x)) + ',' + n(yy);
          acik = true;
        }
        govde += `<path class="gr-c ${cls}" d="${p}"/>`;
        return D;
      },
      cizgi(noktalar, cls = '') {
        if (noktalar.length > 1) govde += `<path class="gr-c ${cls}" d="M${noktalar.map(([x, y]) => n(sx(x)) + ',' + n(sy(y))).join('L')}"/>`;
        return D;
      },
      // (x, y) noktasından geçen, eğimi m olan kısa teğet parçası; r piksel
      teget(x, y, m, cls = '', r = 34) {
        const ux = sx(1) - sx(0);
        const uy = -(sy(1) - sy(0)) * m;
        const L = Math.hypot(ux, uy);
        const [p, q] = [(ux / L) * r, (uy / L) * r];
        ust += `<line class="gr-teg ${cls}" x1="${n(sx(x) - p)}" y1="${n(sy(y) + q)}" x2="${n(sx(x) + p)}" y2="${n(sy(y) - q)}"/>`;
        return D;
      },
      alan(kose, cls = '') {
        alt += `<path class="gr-alan ${cls}" d="M${kose.map(([x, y]) => n(sx(x)) + ',' + n(sy(y))).join('L')}Z"/>`;
        return D;
      },
      nokta(x, y, cls = '') {
        ust += `<circle class="gr-n ${cls}" cx="${n(sx(x))}" cy="${n(sy(y))}" r="5.5"/>`;
        return D;
      },
      yazi(x, y, t, cls = '', dx = 0, dy = 0, yer = 'start') {
        ust += `<text class="gr-y ${cls}" text-anchor="${yer}" x="${n(sx(x) + dx)}" y="${n(sy(y) + dy)}">${t}</text>`;
        return D;
      },
      svg: (ad) =>
        `<svg class="gr-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${V.esc(ad)}"><defs><clipPath id="${id}"><rect x="${P.l}" y="${P.t}" width="${W - P.l - P.r}" height="${H - P.t - P.b}"/></clipPath></defs>` +
        `<g clip-path="url(#${id})">${alt}</g>${iz}${eks}<g clip-path="url(#${id})">${govde}</g>${ust}</svg>`,
    };
    return D;
  };
})();

/* Ortak: örtük eğri çizimi. BZV.G.kontur(D, F, C, sinif) F(x, y) = C eğrisini D düzlemine çizer.
   Yürüyen kareler yöntemi: ızgara kenarlarındaki geçişler bulunur, parçalar uç uca eklenip tek yol yapılır. */
(function () {
  'use strict';
  const G = window.BZV.G;
  // [[x, y], ...] listelerinden oluşan yollar. kut: [a, b, c, d], n: ızgara sayısı
  G.konturYol = (F, C, [a, b, c, d], n = 72) => {
    const dx = (b - a) / n;
    const dy = (d - c) / n;
    const V = [];
    for (let i = 0; i <= n; i++) {
      V[i] = [];
      for (let j = 0; j <= n; j++) V[i][j] = F(a + i * dx, c + j * dy) - C || 1e-12;
    }
    const nokta = new Map(); // kenar kimliği -> [x, y]
    const komsu = new Map(); // kenar kimliği -> bağlı kenarlar
    const yat = (i, j) => {
      const k = 'h' + i + ',' + j;
      if (!nokta.has(k)) nokta.set(k, [a + (i + V[i][j] / (V[i][j] - V[i + 1][j])) * dx, c + j * dy]);
      return k;
    };
    const dus = (i, j) => {
      const k = 'v' + i + ',' + j;
      if (!nokta.has(k)) nokta.set(k, [a + i * dx, c + (j + V[i][j] / (V[i][j] - V[i][j + 1])) * dy]);
      return k;
    };
    const bagla = (p, q) => {
      if (!komsu.has(p)) komsu.set(p, []);
      if (!komsu.has(q)) komsu.set(q, []);
      komsu.get(p).push(q);
      komsu.get(q).push(p);
    };
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const s = [V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]];
        if (!s.every(isFinite)) continue;
        const K = [];
        if (s[0] > 0 !== s[1] > 0) K.push(yat(i, j));
        if (s[1] > 0 !== s[2] > 0) K.push(dus(i + 1, j));
        if (s[2] > 0 !== s[3] > 0) K.push(yat(i, j + 1));
        if (s[3] > 0 !== s[0] > 0) K.push(dus(i, j));
        if (K.length === 2) bagla(K[0], K[1]);
        else if (K.length === 4) {
          // eyer karesi: ortadaki değerin işaretine göre eşle
          const m = F(a + (i + 0.5) * dx, c + (j + 0.5) * dy) - C;
          if (m > 0 === s[0] > 0) bagla(K[0], K[1]), bagla(K[2], K[3]);
          else bagla(K[0], K[3]), bagla(K[1], K[2]);
        }
      }
    const gor = new Set();
    const yollar = [];
    const yuru = (k) => {
      const Y = [];
      while (k && !gor.has(k)) {
        gor.add(k);
        Y.push(nokta.get(k));
        k = komsu.get(k).find((q) => !gor.has(q));
      }
      return Y;
    };
    for (const [k, L] of komsu) if (L.length === 1 && !gor.has(k)) yollar.push(yuru(k));
    for (const k of komsu.keys())
      if (!gor.has(k)) {
        const Y = yuru(k);
        Y.push(Y[0]);
        yollar.push(Y);
      }
    return yollar;
  };
  G.kontur = (D, kut, F, C, sinif = '', n) => {
    G.konturYol(F, C, kut, n).forEach((Y) => D.cizgi(Y, sinif));
    return D;
  };
})();

/* Konu 1 arayüzleri: siniflandir, egriAilesi, denemeMakinesi, kosulKarsilastir, varlikTeklik */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas, par } = G;

  // ---------------------------------------------------------------- 1) sınıflandırıcı
  // Parça: [tex, tür]. tür: 1,2,3 = o mertebeden türev içerir; y; k = katsayı; s = sağ taraf; o = işaret
  const DEN = [
    { ad: 'y″ − 5y′ + 6y = 0', t: [["y''", 2], ['-', 'o'], ['5', 'k'], ["y'", 1], ['+', 'o'], ['6', 'k'], ['y', 'y'], ['=', 'o'], ['0', 's']], m: 2, d: 1, l: 1, hom: 1, sab: 1 },
    { ad: 'y″ − (y′)³·y = 0', t: [["y''", 2], ['-', 'o'], ["(y')^3", 1], ['\\cdot', 'o'], ['y', 'y'], ['=', 'o'], ['0', 's']], m: 2, d: 1, l: 0, boz: [2, 4],
      dn: "\\((y')^3\\) teriminin 3'ü sayılmaz, çünkü en yüksek türev o değil.", ln: "\\(y'\\) türevi 3. kuvvette, üstelik \\(y\\) ile çarpılmış. İkisi de kalıba uymaz." },
    { ad: '(y″)² − (y″)³ = 0', t: [["(y'')^2", 2], ['-', 'o'], ["(y'')^3", 2], ['=', 'o'], ['0', 's']], m: 2, d: 3, l: 0, boz: [0, 2],
      dn: "\\(y''\\) türevinin iki kuvveti var: 2 ve 3. Büyüğü alınır.", ln: "\\(y''\\) ikinci ve üçüncü kuvvette." },
    { ad: '√(y′) = y', t: [["\\sqrt{y'}", 1], ['=', 'o'], ['y', 'y']], m: 1, d: 1, l: 0, boz: [0],
      dn: "Türev kök içinde. Önce iki tarafın karesi alınır: \\(y'=y^2\\). Şimdi \\(y'\\) birinci kuvvette.", ln: "Türev kök içinde. Karesi alınsa bile \\(y^2\\) çıkar, \\(y\\) ikinci kuvvette olur." },
    { ad: '√(y′) − y′ = 1', t: [["\\sqrt{y'}", 1], ['-', 'o'], ["y'", 1], ['=', 'o'], ['1', 's']], m: 1, d: 2, l: 0, boz: [0],
      dn: "Köklü terim yalnız bırakılır, sonra kare alınır: \\(y'=(y'+1)^2\\), yani \\((y')^2+y'+1=0\\). \\(y'\\) türevinin en büyük kuvveti 2.", ln: "\\(\\sqrt{y'}\\) birinci kuvvet değildir." },
    { ad: 'y′ = sin y', t: [["y'", 1], ['=', 'o'], ['\\sin y', 'y']], m: 1, d: 1, l: 0, boz: [2],
      dn: "Sinüsün içinde \\(y\\) var, türev yok. Derece yalnız türevlere bakar, bu yüzden derece vardır.", ln: "\\(y\\), sinüs fonksiyonunun içinde. Derecenin 1 olması lineerlik için yetmez." },
    { ad: 'ln y′ = sin y″', t: [["\\ln y'", 1], ['=', 'o'], ["\\sin y''", 2]], m: 2, d: 0, l: 0, boz: [0, 2],
      dn: "Türevler \\(\\ln\\) ve \\(\\sin\\) içinde. Kuvvet alarak dışarı çıkarılamaz, denklem türevlere göre polinom yapılamaz.", ln: "Türevler \\(\\ln\\) ve \\(\\sin\\) fonksiyonlarının içinde." },
    { ad: 'x³y‴ − 5x²y″ + 6xy′ + 3y = ln x', t: [['x^3', 'k'], ["y'''", 3], ['-', 'o'], ['5x^2', 'k'], ["y''", 2], ['+', 'o'], ['6x', 'k'], ["y'", 1], ['+', 'o'], ['3', 'k'], ['y', 'y'], ['=', 'o'], ['\\ln x', 's']], m: 3, d: 1, l: 1, hom: 0, sab: 0,
      dn: "\\(x^3\\) ve \\(5x^2\\) içindeki kuvvetler \\(x\\)'e aittir, derece için sayılmaz." },
    { ad: 'y‴ − 2x³y″ + y′ = 0', t: [["y'''", 3], ['-', 'o'], ['2x^3', 'k'], ["y''", 2], ['+', 'o'], ["y'", 1], ['=', 'o'], ['0', 's']], m: 3, d: 1, l: 1, hom: 1, sab: 0 },
    { ad: '3y″ + y′ = eˣ cos x', t: [['3', 'k'], ["y''", 2], ['+', 'o'], ["y'", 1], ['=', 'o'], ['e^x\\cos x', 's']], m: 2, d: 1, l: 1, hom: 0, sab: 1 },
    { ad: '(y″)³ − 4(y‴)² + y′ − 2y⁵ = 2x', t: [["(y'')^3", 2], ['-', 'o'], ['4', 'k'], ["(y''')^2", 3], ['+', 'o'], ["y'", 1], ['-', 'o'], ['2', 'k'], ['y^5', 'y'], ['=', 'o'], ['2x', 's']], m: 3, d: 2, l: 0, boz: [0, 3, 8],
      dn: "En yüksek türev \\(y'''\\) ve kuvveti 2. \\((y'')^3\\) içindeki 3 ile \\(y^5\\) içindeki 5 sayılmaz.", ln: "\\((y'')^3\\), \\((y''')^2\\) ve \\(y^5\\) birinci kuvvette değil." },
    { ad: 'y³y‴ + xy″ − y′ = 0', t: [['y^3', 'y'], ["y'''", 3], ['+', 'o'], ['x', 'k'], ["y''", 2], ['-', 'o'], ["y'", 1], ['=', 'o'], ['0', 's']], m: 3, d: 1, l: 0, boz: [0, 1],
      ln: "\\(y'''\\) türevinin katsayısı \\(y^3\\). Katsayı yalnız \\(x\\)'e bağlı olmalıydı." },
    { ad: 'y″ + y′ = eʸ − 1', t: [["y''", 2], ['+', 'o'], ["y'", 1], ['=', 'o'], ['e^y', 'y'], ['-', 'o'], ['1', 's']], m: 2, d: 1, l: 0, boz: [4],
      dn: "Türevler hiçbir fonksiyonun içinde değil. \\(e^y\\) içinde yalnız \\(y\\) var.", ln: "\\(y\\) üssün içinde." },
  ];
  // "\( ... \)" parçalarını formüle çevir
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));
  const UST = { 1: "y'", 2: "y''", 3: "y'''" };

  V.reg.siniflandir = function (host) {
    const c = G.kart(host, 'Denklemi sınıflandır');
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    DEN.forEach((d, i) => s.append(new Option(`${i + 1}. ${d.ad}`, i)));
    ust.append(s);
    G.dugme(ust, 'Sıradaki denklem', () => sec((+s.value + 1) % DEN.length));
    const den = el('div', 'k1-den');
    const oz = el('ul', 'k1-ozet');
    const soru = el('div');
    c.append(ust, den, oz, soru);
    s.onchange = () => sec(+s.value);
    let D;
    let adim; // 0 mertebe, 1 derece, 2 lineer, 3 homojen + katsayı, 4 bitti
    let ver; // verilen cevap ya da null
    const ADIM = [
      { ad: 'Mertebe', s: 'Mertebesi kaç?', o: [[1, '1'], [2, '2'], [3, '3']], d: () => D.m },
      { ad: 'Derece', s: 'Derecesi kaç?', o: [[1, '1'], [2, '2'], [3, '3'], [0, 'Derecesi yok']], d: () => D.d },
      { ad: 'Lineerlik', s: 'Lineer mi?', o: [[1, 'Lineer'], [0, 'Lineer değil']], d: () => D.l },
      { ad: 'Alt sınıf', s: 'Homojen mi, katsayıları sabit mi?', o: [[11, 'Homojen, sabit'], [10, 'Homojen, değişken'], [1, 'Homojen değil, sabit'], [0, 'Homojen değil, değişken']], d: () => D.hom * 10 + D.sab },
    ];
    const metin = (i) => ADIM[i].o.find((x) => x[0] === ADIM[i].d())[1];
    function neden(i) {
      if (i === 0) {
        const hep = [...new Set(D.t.map((x) => x[1]).filter((x) => x > 0))].sort();
        return `Denklemdeki türevler: ${hep.map((k) => mat(UST[k])).join(', ')}. En yükseği ${mat(UST[D.m])}, öyleyse mertebe <b>${D.m}</b>. Üs değil, türev işareti sayılır.`;
      }
      if (i === 1) return (D.dn ? met(D.dn) : `En yüksek türev ${mat(UST[D.m])} birinci kuvvette.`) + (D.d ? ` Derece <b>${D.d}</b>.` : ' <b>Derecesi yok</b>.');
      if (i === 2)
        return D.l
          ? `${mat('y')} ve bütün türevleri birinci kuvvette, birbiriyle çarpılmıyor ve hiçbir fonksiyonun içinde değil. Katsayılar ve sağ taraf yalnız ${mat('x')} içeriyor ya da sabit. <b>Lineer.</b>`
          : met(D.ln) + ' <b>Lineer değil.</b> Bozan terimler kırmızı.';
      return (
        (D.hom ? 'Sağ taraf 0: <b>homojen</b>. ' : 'Sağ taraf (mavi) sıfır değil: <b>homojen olmayan</b>. ') +
        (D.sab ? `Bütün katsayılar sayı: <b>sabit katsayılı</b>.` : `Katsayılarda ${mat('x')} var: <b>değişken katsayılı</b>.`) +
        ' (Önünde bir şey yazmayan terimin katsayısı 1.)'
      );
    }
    function boya(i, [, tur], k) {
      if (i < 0) return '';
      if (i === 0) return tur === D.m ? 'enb' : tur > 0 ? 'tur' : '';
      if (i === 1) return tur === D.m ? 'enb' : '';
      if (i === 2) return D.l ? (tur > 0 || tur === 'y' ? 'iyi' : '') : D.boz.includes(k) ? 'boz' : '';
      return tur === 'k' ? 'iyi' : tur === 's' ? 'sag' : '';
    }
    function sec(i) {
      s.value = i;
      D = DEN[i];
      adim = 0;
      ver = null;
      ciz();
    }
    function ciz(odak) {
      const g = ver === null ? adim - 1 : adim;
      den.innerHTML = D.t.map((p, k) => `<span class="k1-t ${boya(g, p, k)}">${mat(p[0])}</span>`).join('');
      oz.innerHTML = ADIM.slice(0, D.l ? 4 : 3)
        .map((a, i) => `<li class="${i === adim ? 'on' : ''}">${i + 1}. ${a.ad}${i < adim || (i === adim && ver !== null) ? ': <b>' + metin(i) + '</b>' : ''}</li>`)
        .join('');
      soru.innerHTML = '';
      const A = ADIM[adim];
      soru.append(el('p', 'k1-soru', A.s));
      const r = el('div', 'k1-sec');
      A.o.forEach(([v, t]) => {
        const b = G.dugme(r, t, () => {
          ver = v;
          ciz(true);
        }, ver === null ? 'primary-soft' : v === A.d() ? 'dogru' : v === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      soru.append(r);
      const ac = G.canli();
      soru.append(ac);
      if (ver === null) {
        if (adim === 0) ac.innerHTML = '<p class="gr-not">Önce kendin cevapla. Doğru ya da yanlış, gerekçesi hemen yazılır.</p>';
        return;
      }
      const dg = ver === A.d();
      ac.innerHTML = `<p class="gr-hukum ${dg ? 'ok' : 'kotu'}">${dg ? 'Doğru' : 'Değil. Doğrusu: ' + metin(adim)}</p><p>${neden(adim)}</p>`;
      const son = adim === (D.l ? 3 : 2);
      const b = G.dugme(soru, son ? 'Sıradaki denklem' : 'Sonraki adım: ' + ADIM[adim + 1].ad.toLocaleLowerCase('tr'), () => {
        if (son) return sec((DEN.indexOf(D) + 1) % DEN.length), odakla();
        adim++;
        ver = null;
        ciz();
        odakla();
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    const odakla = () => soru.querySelector('.k1-sec button').focus({ preventScroll: true });
    sec(0);
  };

  // ---------------------------------------------------------------- 2) eğri ailesi
  const AILE = {
    parabol: {
      d: "y'=x", g: 'y=\\frac{x^2}{2}+C', f: (x, C) => (x * x) / 2 + C, x: [-3.2, 3.2], y: [-3.5, 5.5], cs: [-3, -2, -1, 0, 1, 2, 3], C: 1, p: [0, 1],
      yz: (C) => 'y=\\frac{x^2}{2}' + terim(C),
      coz: (x, y) => [y - (x * x) / 2],
      hesap: (x, y) => `${tsay(y)}=\\frac{${G.uslu(x, 2)}}{2}+C\\ \\Rightarrow\\ C=${tsay(y - (x * x) / 2)}`,
    },
    ustel: {
      d: "y'=y", g: 'y=C\\,e^{x}', f: (x, C) => C * Math.exp(x), x: [-3.2, 3.2], y: [-4, 5], cs: [-3, -2, -1, -0.5, 0, 0.5, 1, 2, 3], C: 1, p: [0, 1],
      yz: (C) => (C === 0 ? 'y=0' : `y=${C === 1 ? '' : C === -1 ? '-' : tsay(C)}e^{x}`),
      coz: (x, y) => [y * Math.exp(-x)],
      hesap: (x, y) => `${tsay(y)}=C\\,e^{${tsay(x)}}\\ \\Rightarrow\\ C=${tsay(y)}\\,e^{${tsay(-x)}}${x === 0 || y === 0 ? '=' : '\\approx'}${tsay(y * Math.exp(-x))}`,
    },
    clairaut: {
      d: "y=xy'-(y')^2", g: 'y=Cx-C^2', f: (x, C) => C * x - C * C, x: [-5, 5], y: [-4, 6], cs: [-2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5], C: 1, p: [1, -2],
      ayk: (x) => (x * x) / 4,
      yz: (C) => 'y=' + bas(terim(C, 'x') + terim(-C * C)),
      coz: (x, y) => {
        const D = x * x - 4 * y;
        return D < 0 ? [] : D === 0 ? [x / 2] : [(x + Math.sqrt(D)) / 2, (x - Math.sqrt(D)) / 2];
      },
      hesap: (x, y) => `${tsay(y)}=${bas(terim(x, 'C'))}${x ? '' : '\\cdot C'}-C^2\\ \\Rightarrow\\ C^2${terim(-x, 'C')}${terim(y)}=0`,
    },
  };
  V.reg.egriAilesi = function (host, ver) {
    let k = AILE[ver] ? ver : 'parabol';
    let mod = 'C';
    let C = AILE[k].C;
    let [x0, y0] = AILE[k].p;
    const c = G.kart(host, 'Genel çözüm bir eğri ailesidir');
    G.secim(c, 'Denklem', [['parabol', "y′ = x"], ['ustel', "y′ = y"], ['clairaut', "y = xy′ − (y′)²"]], k, (v) => {
      k = v;
      C = AILE[k].C;
      [x0, y0] = AILE[k].p;
      kC.set(C);
      kx.set(x0);
      ky.set(y0);
      ciz();
    });
    c.append(el('br'));
    const secMod = G.secim(c, 'Ne yapalım?', [['C', 'C değerini ben seçeyim'], ['p', 'Noktayı ben seçeyim']], 'C', (v) => {
      mod = v;
      ciz();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const sahne = G.sahne(sol, (W) => cizim(W), (px, py, W) => {
      const A = AILE[k];
      const D = G.duzlem({ W, H: yuk(W), x: A.x, y: A.y });
      const yv = (v, a) => Math.min(a, Math.max(-a, Math.round(v * 2) / 2));
      x0 = yv(D.tx(px), 3);
      y0 = yv(D.ty(py), 4);
      kx.set(x0);
      ky.set(y0);
      mod = 'p';
      secMod('p');
      ciz();
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kC = G.kaydir(r, 'C =', { min: -3, max: 3, step: 0.5, val: C }, (v) => ((C = v), ciz()));
    const kx = G.kaydir(r, 'x₀ =', { min: -3, max: 3, step: 0.5, val: x0 }, (v) => ((x0 = v), ciz()));
    const ky = G.kaydir(r, 'y₀ =', { min: -4, max: 4, step: 0.5, val: y0 }, (v) => ((y0 = v), ciz()));
    const yuk = (W) => Math.round(Math.min(380, Math.max(270, W * 0.78)));
    function cizim(W) {
      const A = AILE[k];
      const D = G.duzlem({ W, H: yuk(W), x: A.x, y: A.y });
      A.cs.forEach((q) => D.egri((x) => A.f(x, q)));
      if (A.ayk) D.egri(A.ayk, 'ayk');
      const L = mod === 'C' ? [C] : A.coz(x0, y0);
      L.forEach((q, i) => D.egri((x) => A.f(x, q), i ? 'iki' : 'ana'));
      if (mod === 'C' && A.ayk) D.nokta(2 * C, C * C, 'ok');
      if (mod === 'p') D.nokta(x0, y0, L.length ? '' : 'kotu').yazi(x0, y0, `(${say(x0)}; ${say(y0)})`, 'vur', x0 < 0 || x0 > A.x[1] * 0.5 ? -10 : 10, -10, x0 < 0 || x0 > A.x[1] * 0.5 ? 'end' : 'start');
      return D.svg(`${A.d} denkleminin çözüm eğrileri`);
    }
    function ciz() {
      const A = AILE[k];
      kC.goster(mod === 'C');
      kx.goster(mod === 'p');
      ky.goster(mod === 'p');
      sahne();
      let h = `<p>Denklem ${mat(A.d)}, genel çözüm ${mat(A.g)}.</p>`;
      if (mod === 'C') {
        h += `<p class="gr-hukum ok">C = ${say(C)} için bir özel çözüm</p>${matd(A.yz(C))}`;
        if (C === 0 && k !== 'parabol') h += `<p class="gr-not">${mat('y=0')}: bu özel çözümün adı <b>aşikâr çözüm</b>.</p>`;
        else if (k === 'parabol') h += '<p>C eğriyi yalnız yukarı aşağı kaydırıyor. Aynı x değerinde bütün eğrilerin eğimi aynı, çünkü eğim yalnız x değerine bağlı.</p>';
        else if (k === 'ustel') h += `<p>C çarpan olduğu için eğriyi düşeyde ${C < 0 ? 'geriyor ve ters çeviriyor' : 'geriyor'}. Her noktada eğim, o noktanın y değerine eşit.</p>`;
        if (A.ayk) h += `<p>Kesikli kırmızı parabol ${mat('y=\\frac{x^2}{4}')} aykırı çözümdür. Seçtiğin doğru ona ${mat(`x=2C=${tsay(2 * C)}`)} noktasında (yeşil) teğet. Hangi C değerini seçersen seç bir doğru elde edersin, parabol hiç çıkmaz.</p>`;
      } else {
        const L = A.coz(x0, y0);
        h += `<p>Koşul: ${mat(`y(${tsay(x0)})=${tsay(y0)}`)}. Genel çözümde yerine yaz:</p>${matd(A.hesap(x0, y0))}`;
        if (k === 'clairaut') {
          const Dl = x0 * x0 - 4 * y0;
          h += `<p>Diskriminant: ${mat(`${G.uslu(-x0, 2)}-4\\cdot${par(y0)}=${tsay(Dl)}`)}</p>`;
          if (!L.length) h += '<p class="gr-hukum kotu">Bu noktadan çözüm geçmiyor</p><p>Nokta parabolün üstünde kalıyor. Oradan parabole teğet çizilemez, gerçek C değeri yok.</p>';
          else if (L.length === 1) h += `<p class="gr-hukum ara">Tek C var: ${say(L[0])}</p><p>Nokta parabolün tam üzerinde. Buradan teğet doğru da, aykırı çözümün kendisi de geçiyor. Yani çözüm yine tek değil.</p>`;
          else h += `<p class="gr-hukum ara">İki eğri geçiyor</p><p>${L.map((q) => mat(`C${Number.isInteger(2 * q) ? '=' : '\\approx'}${Number.isInteger(2 * q) ? tsay(q) : tsay(q, 1)}`)).join(' ve ')}. Denklem lineer olmadığı için bir noktadan iki çözüm geçebiliyor.</p>`;
        } else {
          h += `<p class="gr-hukum ok">Tek bir eğri seçildi</p><p>Bir koşul, bir sabiti belirledi. Noktayı oynat: her noktadan ailenin yalnız bir eğrisi geçer.</p>`;
          if (k === 'ustel' && y0 === 0) h += `<p class="gr-not">${mat('y_0=0')} olunca ${mat('C=0')}: aşikâr çözüm ${mat('y=0')}.</p>`;
        }
      }
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 3) e^{mx} ve x^m denemesi
  const DM = [
    { ad: "y″ − 5y′ + 6y = 0", b: 'e', t: [[1, 2], [-5, 1], [6, 0]], y: [-4, 20] },
    { ad: "y‴ − 2y″ − 3y′ = 0", b: 'e', t: [[1, 3], [-2, 2], [-3, 1]], y: [-15, 20] },
    { ad: "x²y″ + 2xy′ − 12y = 0", b: 'x', t: [[1, 2], [2, 1], [-12, 0]], y: [-16, 16] },
    { ad: "x²y″ − 4xy′ + 6y = 0", b: 'x', t: [[1, 2], [-4, 1], [6, 0]], y: [-4, 20] },
    { ad: "x²y″ + 6xy′ + 4y = 0", b: 'x', t: [[1, 2], [6, 1], [4, 0]], y: [-6, 20] },
    { ad: "2x²y″ + 3xy′ − y = 0", b: 'x', t: [[2, 2], [3, 1], [-1, 0]], y: [-6, 20] },
  ];
  const carp = (b, n, m) => (b === 'e' ? m ** n : n === 2 ? m * (m - 1) : n === 1 ? m : 1);
  const P = (q, m) => q.t.reduce((s, [k, n]) => s + k * carp(q.b, n, m), 0);
  const kokler = (q) => {
    const L = [];
    for (let m = -5; m <= 5; m += 0.5) if (Math.abs(P(q, m)) < 1e-9) L.push(m);
    return L;
  };
  V.reg.denemeMakinesi = function (host) {
    const c = G.kart(host, 'm değerini dene, kalanı sıfırla');
    let i = 0;
    let m = 1;
    let bul = new Set();
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    DM.forEach((q, j) => s.append(new Option(`${q.ad}   (${q.b === 'e' ? 'y = e^(mx)' : 'y = x^m'})`, j)));
    s.onchange = () => {
      i = +s.value;
      bul = new Set();
      ciz();
    };
    ust.append(s);
    c.append(ust);
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    g.style.marginTop = '12px';
    c.append(g);
    const sahne = G.sahne(sol, (W) => {
      const q = DM[i];
      const v = P(q, m);
      const D = G.duzlem({ W, H: Math.round(Math.min(340, Math.max(250, W * 0.7))), x: [-5.4, 5.4], y: q.y, xad: 'm', yad: 'parantezin değeri', yadim: 5 });
      D.egri((x) => P(q, x), 'aile');
      kokler(q).forEach((r, j, L) => bul.has(r) && D.nokta(r, 0, 'ok').yazi(r, 0, `m = ${say(r)}`, 'ok', 0, j === 0 && L.length === 3 ? -12 : 32, j === 0 ? 'end' : j === L.length - 1 ? 'start' : 'middle'));
      const vy = Math.min(q.y[1], Math.max(q.y[0], v));
      if (Math.abs(v) > 1e-9) D.cizgi([[m, 0], [m, vy]], 'ayk').nokta(m, vy, 'kotu');
      return D.svg(`Parantezin m değerine göre grafiği, m = ${say(m)} için ${say(v)}`);
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const km = G.kaydir(r, 'm =', { min: -5, max: 5, step: 0.5, val: m }, (v) => ((m = v), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    G.dugme(r2, 'Bütün m değerlerini göster', () => {
      kokler(DM[i]).forEach((x) => bul.add(x));
      ciz();
    });
    function ciz() {
      const q = DM[i];
      const v = P(q, m);
      const kok = Math.abs(v) < 1e-9;
      if (kok) bul.add(m);
      sahne();
      const yer = (n) => (q.b === 'e' ? (n ? (n === 1 ? 'm' : `m^${n}`) : '') : n === 2 ? 'm(m-1)' : n ? 'm' : '');
      const say2 = (n) => (q.b === 'e' ? (n > 1 ? G.uslu(m, n) : par(m)) : n === 2 ? `${par(m)}\\cdot${par(m - 1)}` : par(m));
      const gen = bas(q.t.map(([k, n]) => terim(k, yer(n))).join(''));
      const ac1 = bas(q.t.map(([k, n]) => (n ? terim(k) + '\\cdot' + say2(n) : terim(k))).join('')).replace(/(^|[+-])1\\cdot/g, '$1');
      const T = q.b === 'e' ? `e^{${m === 0 ? '0' : bas(terim(m, 'x'))}}` : `x^{${tsay(m)}}`;
      const F = kokler(q);
      ac.innerHTML =
        `<p>${mat(q.b === 'e' ? 'y=e^{mx}' : 'y=x^m')} yerine yazılınca parantezin içi:</p>${matd(gen)}<p>${mat(`m=${tsay(m)}`)} için:</p>${matd(`${ac1}=${tsay(v)}`)}` +
        (kok
          ? `<p class="gr-hukum ok">Kalan 0: ${mat('y=' + (m === 0 ? '1' : m === 1 && q.b === 'x' ? 'x' : T))} çözümdür</p>`
          : `<p class="gr-hukum kotu">Çözüm değil</p><p>Sol taraf ${mat(`${tsay(v)}\\cdot ${T}`)} oluyor. ${mat(T)} sıfır olmadığı için sonuç da sıfır olmaz.</p>`) +
        `<p class="gr-not">Bulunan: ${bul.size} / ${F.length}. ${bul.size === F.length ? 'Hepsi tamam: ' + [...bul].sort((a, b) => a - b).map((x) => mat('m=' + tsay(x))).join(', ') + '.' : 'Eğrinin yatay ekseni kestiği yerleri ara.'}</p>`;
    }
    km.set(m);
    ciz();
  };

  // ---------------------------------------------------------------- 4) başlangıç ve sınır koşulu
  // y'' = x,  y' = x²/2 + c1,  y = x³/6 + c1 x + c2
  const KOS = {
    bdp: { ad: 'Başlangıç: y(−1), y′(−1)', a: 'y(-1)', b: "y'(-1)", A: 0, B: 1, tur: 'Başlangıç değer problemi: iki koşul da x = −1 noktasında.', c1: (A, B) => B - 0.5, h: (A, B) => `\\frac12+c_1=${tsay(B)}\\Rightarrow c_1=${tsay(B - 0.5)}` },
    yd: { ad: 'Sınır: y(−1), y′(2)', a: 'y(-1)', b: "y'(2)", A: 0, B: 1, tur: 'Sınır değer problemi: koşullar x = −1 ve x = 2 noktalarında.', c1: (A, B) => B - 2, h: (A, B) => `2+c_1=${tsay(B)}\\Rightarrow c_1=${tsay(B - 2)}` },
    yy: { ad: 'Sınır: y(−1), y(2)', a: 'y(-1)', b: 'y(2)', A: 0, B: 1, tur: 'Sınır değer problemi: iki uçta da değer verilmiş.', c1: (A, B) => (B - A) / 3 - 0.5 },
    dd: { ad: 'Sınır: y′(−1), y′(2)', a: "y'(-1)", b: "y'(2)", A: 1, B: 1, tur: 'Sınır değer problemi: iki uçta da yalnız eğim verilmiş.' },
  };
  V.reg.kosulKarsilastir = function (host) {
    const c = G.kart(host, 'y″ = x için iki koşul: başlangıç mı, sınır mı?');
    let k = 'bdp';
    let { A, B } = KOS.bdp;
    G.secim(c, 'Koşulların türü', Object.entries(KOS).map(([q, v]) => [q, v.ad]), 'bdp', (v) => ayar(v, KOS[v].A, KOS[v].B));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const f = (x, c1, c2) => x ** 3 / 6 + c1 * x + c2;
    const durum = () => {
      if (k !== 'dd') {
        const c1 = KOS[k].c1(A, B);
        return { n: 1, c1, c2: A + 1 / 6 + c1 };
      }
      return Math.abs(B - A - 1.5) < 1e-9 ? { n: 9, c1: A - 0.5 } : { n: 0 };
    };
    const sahne = G.sahne(sol, (W) => {
      const s = durum();
      const D = G.duzlem({ W, H: Math.round(Math.min(380, Math.max(280, W * 0.78))), x: [-2.6, 3.4], y: [-5, 5] });
      if (s.n === 1) {
        D.egri((x) => f(x, s.c1, s.c2), 'ana');
        D.nokta(-1, A);
        if (k === 'yy') D.nokta(2, B);
        else {
          const xb = k === 'bdp' ? -1 : 2;
          const yb = f(xb, s.c1, s.c2);
          if (Math.abs(yb) < 5) D.teget(xb, yb, B).nokta(xb, yb);
        }
      } else {
        const L = [-4, -3, -2, -1, 0, 1, 2, 3, 4];
        if (s.n) L.forEach((q) => D.egri((x) => f(x, s.c1, q), 'aile'));
        L.filter((q) => q % 2 === 0).forEach((q) => {
          const y1 = s.n ? f(-1, s.c1, q) : q;
          const y2 = s.n ? f(2, s.c1, q) : q;
          if (Math.abs(y1) < 4.6) D.teget(-1, y1, A, '', 15);
          if (Math.abs(y2) < 4.6) D.teget(2, y2, B, '', 15);
        });
      }
      return D.svg(s.n === 1 ? 'Koşulları sağlayan tek çözüm eğrisi' : s.n ? 'Koşulları sağlayan sonsuz eğri' : 'Çözüm yok, yalnız istenen eğimler çizili');
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kA = G.kaydir(r, '', { min: -2, max: 3, step: 0.5, val: A }, (v) => ((A = v), ciz()));
    const kB = G.kaydir(r, '', { min: -2, max: 3, step: 0.5, val: B }, (v) => ((B = v), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    G.dugme(r2, 'Çözümü olmayan örnek', () => ayar('dd', 1, 1), 'primary-soft');
    G.dugme(r2, 'Sonsuz çözümlü örnek', () => ayar('dd', 0.5, 2), 'primary-soft');
    function ayar(q, a, b) {
      k = q;
      A = a;
      B = b;
      c.querySelectorAll('.gr-seg button').forEach((x) => {
        x.classList.toggle('on', x.dataset.v === q);
        x.setAttribute('aria-pressed', x.dataset.v === q);
      });
      kA.ad(mat(KOS[k].a) + ' =');
      kB.ad(mat(KOS[k].b) + ' =');
      kA.set(a);
      kB.set(b);
      ciz();
    }
    function ciz() {
      sahne();
      const s = durum();
      const K = KOS[k];
      let h = `<p>${K.tur}</p>`;
      if (k === 'dd') {
        h += `<p>${mat("y'=\\frac{x^2}{2}+c_1")} içinde yalnız ${mat('c_1')} var:</p>${matd(`x=-1:\\ \\frac12+c_1=${tsay(A)}\\Rightarrow c_1=${tsay(A - 0.5)}`)}${matd(`x=2:\\ 2+c_1=${tsay(B)}\\Rightarrow c_1=${tsay(B - 2)}`)}`;
        h += s.n
          ? `<p class="gr-hukum ara">Sonsuz çözüm</p><p>İki koşul aynı ${mat('c_1')} değerini verdi. ${mat('c_2')} için hiç bilgi yok: eğri yukarı aşağı serbestçe kayar.</p>`
          : `<p class="gr-hukum kotu">Çözüm yok</p><p>${mat('c_1')} aynı anda iki farklı sayı olamaz. Denklem, eğimin ${mat('-1')} ile ${mat('2')} arasında tam ${mat('\\frac32')} artmasını zorunlu kılıyor. Sen ${mat(tsay(B - A))} istedin.</p>`;
      } else {
        if (k === 'yy') h += matd(`-\\frac16-c_1+c_2=${tsay(A)}`) + matd(`\\frac86+2c_1+c_2=${tsay(B)}`) + `<p>İkinciden birinciyi çıkar: ${mat(`\\frac32+3c_1=${tsay(B - A)}`)}, buradan ${mat(`c_1=${tsay(s.c1)}`)}.</p>`;
        else h += `<p>Önce türev koşulu, çünkü içinde yalnız ${mat('c_1')} var:</p>${matd(K.h(A, B))}`;
        h += `<p>${mat(`y(-1)=${tsay(A)}`)} koşulundan:</p>${matd(`-\\frac16-${par(s.c1)}+c_2=${tsay(A)}\\Rightarrow c_2=${tsay(s.c2)}`)}`;
        h += `<p class="gr-hukum ok">Tek çözüm</p>${matd('y=\\frac{x^3}{6}' + terim(s.c1, 'x') + terim(s.c2))}`;
        if (k === 'bdp') h += '<p class="gr-not">Değerleri nasıl değiştirirsen değiştir tek çözüm çıkar: nokta eğrinin yerini, eğim yönünü belirler.</p>';
      }
      ac.innerHTML = h;
    }
    ayar('bdp', 0, 1);
  };

  // ---------------------------------------------------------------- 5) varlık ve teklik
  const VT = {
    kok: { ad: 'y′ = √(y − x) + 1/x', d: "y'=\\sqrt{y-x}+\\frac1x", fy: '\\frac{\\partial f}{\\partial y}=\\frac{1}{2\\sqrt{y-x}}', f: (x, y) => Math.sqrt(y - x) + 1 / x },
    iki: { ad: 'y′ = 2√y', d: "y'=2\\sqrt{y}", fy: '\\frac{\\partial f}{\\partial y}=\\frac{1}{\\sqrt{y}}' },
  };
  V.reg.varlikTeklik = function (host) {
    const c = G.kart(host, 'Başlangıç noktasını seç: çözüm var mı, tek mi?');
    let k = 'kok';
    let x0 = 1;
    let y0 = 2;
    G.secim(c, 'Denklem', Object.entries(VT).map(([q, v]) => [q, v.ad]), 'kok', (v) => ((k = v), ciz()));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const yuk = (W) => Math.round(Math.min(400, Math.max(290, W * 0.86)));
    const kut = (W) => G.duzlem({ W, H: yuk(W), x: [-3.6, 3.6], y: [-3.6, 3.6] });
    // Sayısal çözüm (Runge-Kutta 4), bölgeden çıkınca durur
    function yol(yon) {
      const F = VT.kok.f;
      const L = [[x0, y0]];
      let [x, y] = [x0, y0];
      for (let i = 0; i < 4000; i++) {
        const h = yon * Math.min(0.01, Math.abs(x) / 20);
        const a = F(x, y);
        const b = F(x + h / 2, y + (h * a) / 2);
        const d = F(x + h / 2, y + (h * b) / 2);
        const e = F(x + h, y + h * d);
        x += h;
        y += (h * (a + 2 * b + 2 * d + e)) / 6;
        if (!isFinite(y) || y <= x || Math.abs(x) < 0.01 || Math.abs(x) > 3.6 || Math.abs(y) > 6) break;
        L.push([x, y]);
      }
      return L;
    }
    const hal = () => {
      if (k === 'kok') return x0 === 0 ? 'sifir' : y0 < x0 ? 'yok' : y0 === x0 ? 'sinir' : 'iyi';
      return y0 < 0 ? 'yok' : y0 === 0 ? 'sinir' : 'iyi';
    };
    const sahne = G.sahne(sol, (W) => {
      const D = kut(W);
      const u = 3.6;
      const s = hal();
      if (k === 'kok') {
        D.alan([[-u, -u], [u, u], [-u, u]], 'ok').alan([[-u, -u], [u, u], [u, -u]], 'kotu').cizgi([[-u, -u], [u, u]], 'ayk').cizgi([[0, -u], [0, u]], 'ayk');
        if (s === 'iyi') D.cizgi(yol(-1).reverse().concat(yol(1).slice(1)), 'ana');
        D.yazi(-2.4, -2.4, 'y = x', 'ayk', 10, 16).yazi(0, -3.1, 'x = 0', 'ayk', 8, 0);
      } else {
        D.alan([[-u, 0], [u, 0], [u, u], [-u, u]], 'ok').alan([[-u, 0], [u, 0], [u, -u], [-u, -u]], 'kotu').cizgi([[-u, 0], [u, 0]], 'ayk');
        const x1 = x0 - Math.sqrt(Math.max(0, y0));
        if (s === 'iyi') D.egri((x) => (x - x1) ** 2, 'ana', [Math.max(-u, x1), u]);
        if (s === 'sinir') D.egri((x) => (x - x0) ** 2, 'ana', [x0, u]).cizgi([[-u, 0], [u, 0]], 'iki');
      }
      D.nokta(x0, y0, s === 'iyi' ? 'ok' : s === 'sinir' ? '' : 'kotu').yazi(x0, y0, `(${say(x0)}; ${say(y0)})`, '', x0 > 1.6 ? -10 : 10, y0 > 3 ? 20 : -10, x0 > 1.6 ? 'end' : 'start');
      return D.svg('Varlık ve teklik bölgesi, seçilen başlangıç noktası');
    }, (px, py, W) => {
      const D = kut(W);
      const yv = (v) => Math.min(3, Math.max(-3, Math.round(v * 2) / 2));
      x0 = yv(D.tx(px));
      y0 = yv(D.ty(py));
      kx.set(x0);
      ky.set(y0);
      ciz();
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kx = G.kaydir(r, 'x₀ =', { min: -3, max: 3, step: 0.5, val: x0 }, (v) => ((x0 = v), ciz()));
    const ky = G.kaydir(r, 'y₀ =', { min: -3, max: 3, step: 0.5, val: y0 }, (v) => ((y0 = v), ciz()));
    function ciz() {
      sahne();
      const s = hal();
      const ic = k === 'kok' ? y0 - x0 : y0;
      const icT = k === 'kok' ? `y_0-x_0=${tsay(ic)}` : `y_0=${tsay(y0)}`;
      let h = `<p>${mat(VT[k].d)}, \u2002 ${mat(VT[k].fy)}</p>`;
      if (s === 'sifir') h += `<p class="gr-hukum kotu">Problem kurulamaz</p><p>${mat('x_0=0')} seçildi. ${mat('\\frac1x')} burada tanımsız, denklem eğim söyleyemiyor.</p>`;
      else if (s === 'yok') h += `<p class="gr-hukum kotu">Problem kurulamaz</p><p>${mat(icT)} eksi. Kökün içi eksi olduğu için ${mat('f')} tanımsız.</p>`;
      else if (s === 'sinir') {
        h += `<p class="gr-hukum ara">Teklik garanti edilmez</p><p>${mat(icT)}. ${mat('f')} hesaplanabiliyor, ama ${mat('\\frac{\\partial f}{\\partial y}')} için payda sıfır oluyor. Teorem uygulanamaz.</p>`;
        if (k === 'iki') h += `<p>Gerçekten de iki çözüm var: ${mat('y=0')} ve sağa doğru ${mat('y=' + (x0 === 0 ? 'x^2' : `(x${terim(-x0)})^2`))}.</p>`;
      } else {
        h += `<p class="gr-hukum ok">Çözüm var ve tek</p><p>${mat(icT + '>0')}${k === 'kok' ? ` ve ${mat(`x_0=${tsay(x0)}\\neq0`)}` : ''}. ${mat('f')} ve ${mat('\\frac{\\partial f}{\\partial y}')} bu noktanın çevresinde sürekli.</p>`;
        h += k === 'kok'
          ? `<p>Kalın eğri bu çözümdür (sayısal hesapla çizildi). ${x0 > 0 ? 'Aralığı sıfırın sağında kalır.' : 'Aralığı sıfırın solunda kalır.'} Eğri ${mat('x=0')} doğrusunu geçemez.</p>`
          : `<p>Kalın eğri bu çözümdür. Yatay eksene değdiği noktada teklik biter, bu yüzden garanti yalnız ${mat('x_0')} çevresindeki bir aralık içindir.</p>`;
      }
      ac.innerHTML = h;
    }
    ciz();
  };
})();

/* Konu 2 arayüzleri: aileEgim, yolSec, yokEt, cemberAile */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas, par } = G;
  // "\( ... \)" parçalarını formüle çevir
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));
  const od = (v) => say(v, 4).replace('−', '-').replace(',', '{,}'); // kesir içinde ondalık yazım
  const odp = (v) => (v < 0 ? `(${od(v)})` : od(v));
  const yakin = (v) => Math.abs(v) < 1e-9;
  const cember = (a, b, r) => Array.from({ length: 121 }, (_, i) => [a + r * Math.cos((i * Math.PI) / 60), b + r * Math.sin((i * Math.PI) / 60)]);

  // ---------------------------------------------------------------- 1) eğimi iki yoldan hesapla
  const es = (v) => (yakin(v * 24 - Math.round(v * 24)) || yakin(v * 7 - Math.round(v * 7)) ? '=' : '\\approx');
  const AILE = {
    kup: {
      ad: 'y = Cx³', g: 'y=Cx^3', d: "y'=\\frac{3y}{x}", p: [1, 2], x: [-3.2, 3.2], y: [-4, 4], cs: [-3, -2, -1, -0.4, -0.1, 0, 0.1, 0.4, 1, 2, 3],
      f: (x, C) => C * x ** 3, C: (x, y) => y / x ** 3, m: (x, y) => (3 * y) / x, yok: (x) => x === 0 && '\\(x_0=0\\): denklemde \\(x\\) paydada. Orijinden bütün eğriler birlikte geçer, \\(C\\) bulunamaz.',
      h: (x, y, C) => [`C=\\frac{y}{x^3}=${tsay(C)}`, `y'=3Cx^2=3\\cdot${par(C)}\\cdot${G.uslu(x, 2)}`, `y'=\\frac{3\\cdot${odp(y)}}{${od(x)}}`],
    },
    dogru: {
      ad: 'y = C(x + 1)', g: 'y=C(x+1)', d: "y'=\\frac{y}{x+1}", p: [1, 1], x: [-3.2, 3.2], y: [-4, 4], cs: [-3, -2, -1, -0.5, -0.2, 0, 0.2, 0.5, 1, 2, 3],
      f: (x, C) => C * (x + 1), C: (x, y) => y / (x + 1), m: (x, y) => y / (x + 1), yok: (x) => x === -1 && '\\(x_0=-1\\): bütün doğrular \\((-1,0)\\) noktasından geçer. Burada \\(x+1=0\\) olur, \\(C\\) bulunamaz.',
      h: (x, y, C) => [`C=\\frac{y}{x+1}=${tsay(C)}`, `y'=C=${tsay(C)}`, `y'=\\frac{${od(y)}}{${od(x)}+1}`],
    },
    parabol: {
      ad: 'y = Cx² + x', g: 'y=Cx^2+x', d: "y'=\\frac{2y}{x}-1", p: [1, 2], x: [-3.2, 3.2], y: [-4, 4], cs: [-3, -2, -1, -0.5, -0.2, 0, 0.2, 0.5, 1, 2, 3],
      f: (x, C) => C * x * x + x, C: (x, y) => (y - x) / (x * x), m: (x, y) => (2 * y) / x - 1, yok: (x) => x === 0 && '\\(x_0=0\\): denklemde \\(x\\) paydada. Bütün paraboller orijinden geçer, \\(C\\) bulunamaz.',
      h: (x, y, C) => [`C=\\frac{y-x}{x^2}=${tsay(C)}`, `y'=2Cx+1=2\\cdot${par(C)}\\cdot${par(x)}+1`, `y'=\\frac{2\\cdot${odp(y)}}{${od(x)}}-1`],
    },
    cember: {
      ad: 'x² + y² = C²', g: 'x^2+y^2=C^2', d: "y'=-\\frac{x}{y}", p: [1.5, 2], x: [-3.6, 3.6], y: [-3.6, 3.6], cs: [0.5, 1, 1.5, 2, 2.5, 3, 3.5], kap: 1,
      C: (x, y) => Math.hypot(x, y), m: (x, y) => -x / y, yok: (x, y) => y === 0 && '\\(y_0=0\\): denklemde \\(y\\) paydada. Çemberin bu noktasında teğet düşeydir, eğim tanımsızdır.',
      h: (x, y) => [`C^2=x^2+y^2=${tsay(x * x + y * y)}`, `\\begin{aligned}y&=${y < 0 ? '-' : ''}\\sqrt{C^2-x^2}\\\\[2pt]y'&=\\frac{${y < 0 ? '' : '-'}x}{\\sqrt{C^2-x^2}}=\\frac{${od(y < 0 ? x : -x)}}{\\sqrt{${od(y * y)}}}#\\end{aligned}`, `y'=-\\frac{${odp(x)}}{${odp(y)}}`],
    },
  };
  V.reg.aileEgim = function (host, ver) {
    let k = AILE[ver] ? ver : 'kup';
    let [x0, y0] = AILE[k].p;
    let alan = false;
    const c = G.kart(host, 'Aynı eğim, iki hesap');
    G.secim(c, 'Aile', Object.entries(AILE).map(([q, A]) => [q, A.ad]), k, (v) => {
      k = v;
      kur(...AILE[k].p);
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const duz = (W) => G.duzlem({ W, H: AILE[k].kap ? W - 2 : Math.round(Math.min(420, Math.max(280, W * 0.84))), x: AILE[k].x, y: AILE[k].y });
    const yv = (v) => Math.min(3, Math.max(-3, Math.round(v * 2) / 2));
    const sahne = G.sahne(sol, (W) => {
      const A = AILE[k];
      const D = duz(W);
      const ciz1 = (C, s) => (A.kap ? D.cizgi(cember(0, 0, C), s) : D.egri((x) => A.f(x, C), s));
      A.cs.forEach((C) => ciz1(C, ''));
      if (alan) for (let x = -3; x <= 3; x += 0.5) for (let y = -3; y <= 3; y += 0.5) if (!A.yok(x, y)) D.teget(x, y, A.m(x, y), 'k2-alan', 7);
      const y = A.yok(x0, y0);
      const sag = x0 > 1.5; // sağ kenarda etiket sola; hep teğetin boş yanına
      if (!y) {
        ciz1(A.C(x0, y0), 'ana');
        D.teget(x0, y0, A.m(x0, y0), '', 42);
      }
      D.nokta(x0, y0, y ? 'kotu' : '').yazi(x0, y0, `(${say(x0)}; ${say(y0)})`, 'vur', sag ? -12 : 12, (A.m(x0, y0) > 0) === sag ? -12 : 24, sag ? 'end' : 'start');
      return D.svg(`${A.ad} ailesi, seçilen noktadan geçen eğri ve teğeti`);
    }, (px, py, W) => {
      const D = duz(W);
      kur(yv(D.tx(px)), yv(D.ty(py)));
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kx = G.kaydir(r, 'x₀ =', { min: -3, max: 3, step: 0.5, val: x0 }, (v) => ((x0 = v), yaz()));
    const ky = G.kaydir(r, 'y₀ =', { min: -3, max: 3, step: 0.5, val: y0 }, (v) => ((y0 = v), yaz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    const b = G.dugme(r2, 'Eğim alanını göster', () => {
      alan = !alan;
      b.textContent = alan ? 'Eğim alanını gizle' : 'Eğim alanını göster';
      b.setAttribute('aria-pressed', alan);
      yaz();
    }, 'primary-soft');
    b.setAttribute('aria-pressed', 'false');
    function kur(x, y) {
      x0 = x;
      y0 = y;
      kx.set(x);
      ky.set(y);
      yaz();
    }
    function yaz() {
      const A = AILE[k];
      sahne();
      let h = `<p>Aile ${mat(A.g)}, denklemi ${mat(A.d)}.</p>`;
      const yok = A.yok(x0, y0);
      if (yok) h += `<p class="gr-hukum kotu">Bu noktada eğim okunamıyor</p><p>${met(yok)}</p>`;
      else {
        const m = A.m(x0, y0);
        const [a1, a2, a3] = A.h(x0, y0, A.C(x0, y0));
        const son = `${es(m)}${tsay(m)}`;
        h += `<p><b>1. Eğriyi bilerek.</b> Önce bu noktadan geçen eğrinin sabiti bulunur, sonra türevi alınır:</p>${matd(a1)}${matd(k === 'dogru' ? a2 : a2.includes('#') ? a2.replace('#', son) : a2 + son)}`;
        h += `<p><b>2. Yalnız denklemle.</b> Sabit sorulmaz, noktanın koordinatları yeter:</p>${matd(a3 + son)}`;
        h += `<p class="gr-hukum ok">İki hesap aynı: eğim ${mat(tsay(m))}</p>`;
        h += alan
          ? '<p>Küçük çizgiler denklemin her noktada söylediği eğimdir. Kalın eğri her yerde bu çizgilere paralel gidiyor: aile, denklemin çözümleridir.</p>'
          : '<p class="gr-not">Noktayı oynat ya da şekle dokun. Eğri değişir, sabit değişir, ama kullandığın denklem hep aynı kalır.</p>';
      }
      ac.innerHTML = h;
    }
    yaz();
  };

  // ---------------------------------------------------------------- 2) hangi yolu seçmeli?
  const YOL = { yal: 'Sabiti yalnız bırak, türev al', top: 'Taraf tarafa topla ya da çıkar', cek: 'Sabitleri çek, yerine yaz', ora: 'Türevi oranla', ozd: 'Özdeşlik kullan', det: 'Determinant' };
  // t: [parça, sabit mi]; y: yol -> [2 rahat | 1 işler ama uzun | 0 uymaz, açıklama]
  const KARAR = [
    { ad: 'y = c / sin x', t: [['y=\\dfrac{1}{\\sin x}\\,\\cdot'], ['c', 1]], n: 1, sn: '\\(c\\) tek sabit. Bir türev yeter, denklem 1. mertebeden çıkar.', son: "y'\\sin x+y\\cos x=0", s: '2.36',
      y: { yal: [2, '\\(\\sin x\\) ile çarp: \\(y\\sin x=c\\). Sabit tek başına kaldı. Çarpımın türevini al, sağ taraf 0 olur.'], cek: [1, "\\(c=y\\sin x\\) çekip \\(y'=-\\frac{c\\cos x}{\\sin^2x}\\) içine yazabilirsin. Doğru sonucu verir, ama bölümün türevi gerektiği için daha uzundur."], top: [0, 'Tek sabitli terim var. Birbirini götürecek ikinci bir satır eşi yok.'], ozd: [0, 'Özdeşlik, sabit sinüsün içindeyken gerekir. Burada \\(c\\) yalnız bir çarpan.'] } },
    { ad: 'y = c₁e⁻²ˣ + c₂e³ˣ', t: [['y='], ['c_1', 1], ['e^{-2x}+'], ['c_2', 1], ['e^{3x}']], n: 2, sn: 'İki terimi birleştiremezsin, üsler farklı. İki sabit, iki türev.', son: "y''-y'-6y=0", s: '2.24',
      y: { top: [2, "Türev alınca terimler değişmez, yalnız katsayıları değişir. \\(y'+2y=5c_2e^{3x}\\) işlemi \\(c_1\\)'i hemen siler."], cek: [1, "\\(c_1e^{-2x}\\) ve \\(c_2e^{3x}\\)'i bulup yerine yazabilirsin. Çekmek için zaten taraf tarafa işlem yapman gerekir, bir adım daha uzundur."], ozd: [0, 'Üstel terimler arasında \\(\\sin^2+\\cos^2=1\\) gibi bir özdeşlik yok.'], ora: [0, "\\(y\\) ve \\(y'\\) içinde iki ayrı sabit var. Bölünce sadeleşmezler. Oranlama tek sabit kaldığında işler."] } },
    { ad: 'y = c₁x + c₂e⁻ˣ', t: [['y='], ['c_1', 1], ['x+'], ['c_2', 1], ['e^{-x}']], n: 2, sn: '\\(x\\) ile \\(e^{-x}\\) farklı fonksiyonlar. İki sabit, iki türev.', son: "(x+1)y''+xy'-y=0", s: '2.19',
      y: { cek: [2, "\\(y''=c_2e^{-x}\\): en altta tek sabit kaldı. Oradan \\(c_1=y'+y''\\) çıkar, ikisini aileye yaz."], det: [1, 'İşler: \\(u_1=x\\), \\(u_2=e^{-x}\\). Ama sabitler burada iki satırda çekiliyor, determinant açmak daha uzun.'], ozd: [0, 'Sabitler çarpan durumunda. Özdeşlik kullanacak bir yer yok.'], ora: [0, "\\(y'=c_1-c_2e^{-x}\\) içinde iki sabit var. Oranlayınca sadeleşmez."] } },
    { ad: 'y = sin(x + c₁) + c₂', t: [['y=\\sin(x+'], ['c_1', 1], [')+'], ['c_2', 1]], n: 2, sn: '\\(c_1\\) dalgayı yana, \\(c_2\\) yukarı kaydırır. İki bağımsız sabit.', son: "(y')^2+(y'')^2=1", s: '2.21',
      y: { ozd: [2, "\\(y'=\\cos(x+c_1)\\), \\(y''=-\\sin(x+c_1)\\). Aynı açının kosinüsü ve sinüsü: kareleri toplamı 1. \\(c_1\\)'i hiç bulmadan kurtulursun."], cek: [0, '\\(c_1\\) fonksiyonun içinde. Çekmek için \\(\\arcsin\\) gerekir, işler karışır.'], top: [0, "Toplayıp çıkarmak sinüsün içindeki \\(c_1\\)'i yok etmez."], det: [0, 'Determinant, sabitler çarpan ise kullanılır. \\(c_1\\) burada çarpan değil.'] } },
    { ad: 'y = c₁ + c₂ ln x', t: [['y='], ['c_1', 1], ['+'], ['c_2', 1], ['\\ln x']], n: 2, sn: 'Biri toplamda, biri çarpan. İki sabit, iki türev.', son: "xy''+y'=0", s: '2.16',
      y: { yal: [2, "Türevde \\(c_1\\) kaybolur: \\(y'=\\frac{c_2}{x}\\). \\(x\\) ile çarp, \\(xy'=c_2\\). Bir türev daha al, bitti."], ora: [1, "Bu da kısa: \\(\\frac{y''}{y'}=-\\frac1x\\). Yalnız \\(y'\\neq0\\) gerektiğini unutma, sonucu paydasız yaz."], ozd: [0, 'Logaritma için kullanılacak bir özdeşlik yok, sabit de içeride değil.'], top: [1, "\\(x^2y''=-c_2\\) ile \\(xy'=c_2\\) toplanır, yine sıfır çıkar. İşler, ama önce satırları \\(x\\) ile çarpman gerekir."] } },
    { ad: '(x − c₁)² + y² = c₂²', t: [['(x-'], ['c_1', 1], [')^2+y^2='], ['c_2^2', 1]], n: 2, sn: 'Merkezin yeri ve yarıçap: iki sabit, iki türev.', son: "1+(y')^2+yy''=0", s: '2.6',
      y: { yal: [2, "\\(c_2^2\\) zaten yalnız: kapalı türev al, \\(x-c_1+yy'=0\\). Şimdi \\(c_1\\) yalnız: bir türev daha."], cek: [1, "Önce \\(y=\\pm\\sqrt{c_2^2-(x-c_1)^2}\\) yazıp türev alabilirsin. Köklü türevler işi çok uzatır."], top: [0, 'Sabitler karenin içinde. Satırları toplamak onları silmez.'], det: [0, 'Sabitler çarpan değil, birinci kuvvette de değil. Determinant uygulanamaz.'] } },
    { ad: 'y = c₁x² + c₂e⁻³ˣ + 4', t: [['y='], ['c_1', 1], ['x^2+'], ['c_2', 1], ['e^{-3x}+4']], n: 2, sn: '4 keyfi değil, bellidir. İki sabit, iki türev.', son: "\\begin{aligned}&x(3x+2)y''+(9x^2-2)y'\\\\&-6(3x+1)(y-4)=0\\end{aligned}", s: '2.18',
      y: { det: [2, '\\(u=y-4\\) de. Sütunlar \\(u\\), \\(x^2\\), \\(e^{-3x}\\). Üstel çarpan sütundan atılır, yalnız sayılar ve \\(x\\) kuvvetleri kalır.'], cek: [2, "\\(y''+3y'=2c_1(3x+1)\\) ile \\(c_1\\) çekilir, sonra \\(c_2e^{-3x}\\). Bu da iyi bir yol, kesirleri toplarken dikkat et."], ozd: [0, 'Sabitler çarpan durumunda, özdeşlik gerekmez.'], ora: [0, 'Hiçbir satırda sabit tek başına kalmıyor, oran sadeleşmez.'] } },
    { ad: 'y = c₁eˣ⁺ᶜ²', t: [['y='], ['c_1', 1], ['e^{x+'], ['c_2', 1], ['}']], tam: 'y=c_1e^{x+c_2}', n: 1, sn: '\\(c_1e^{x+c_2}=(c_1e^{c_2})\\,e^x=C\\,e^x\\). İki harf, ama birleşince \\(\\textbf{tek}\\) keyfi sayı.', son: "y'=y", s: 'Ek 3',
      y: { ora: [2, "\\(y'=Ce^x\\) ile \\(y=Ce^x\\) aynı: \\(\\frac{y'}{y}=1\\). Sabit tek adımda sadeleşti."], yal: [1, '\\(ye^{-x}=C\\) yazıp türev alabilirsin. Doğru, bir satır daha uzun.'], ozd: [0, 'Üsteki sabit zaten çarpana dönüşüyor, özdeşlik gerekmez.'], det: [0, 'Tek sabit kaldı, 3×3 determinant için ikinci fonksiyon yok.'] } },
    { ad: '(x − c₁)² + (y − c₂)² = r², r belli', t: [['(x-'], ['c_1', 1], [')^2+(y-'], ['c_2', 1], [')^2=r^2']], n: 2, sn: '\\(r\\) verilmiş bir sayı, keyfi değil. Yalnız merkezin iki koordinatı keyfi.', son: "\\big(1+(y')^2\\big)^3=r^2(y'')^2", s: '2.7',
      y: { cek: [2, "İki kapalı türevden \\(y-c_2\\) ve \\(x-c_1\\) blokları çekilir, çember denklemine yazılır. \\(r\\) sonuçta kalır."], yal: [0, 'Sabitler iki ayrı karenin içinde. İkisi birden yalnız bırakılamaz, üçüncü bir türev ise mertebeyi gereksiz büyütür.'], top: [0, 'Satırları toplamak karenin içindeki sabitleri silmez.'], det: [0, 'Sabitler çarpan değil, determinant uygulanamaz.'] } },
    { ad: 'y = c₁ + c₂x + c₃e⁻²ˣ', t: [['y='], ['c_1', 1], ['+'], ['c_2', 1], ['x+'], ['c_3', 1], ['e^{-2x}']], n: 3, sn: 'Üç ayrı fonksiyon (\\(1\\), \\(x\\), \\(e^{-2x}\\)), üç sabit, üç türev.', son: "y'''+2y''=0", s: '2.29',
      y: { ora: [2, "İki türevde \\(c_1\\) ve \\(c_2\\) gider. \\(\\frac{y'''}{y''}=\\frac{-8c_3e^{-2x}}{4c_3e^{-2x}}=-2\\)."], cek: [1, 'Üç sabiti de çekmek işler. Ama ilk ikisi türevde kendiliğinden kayboluyor, onlarla uğraşma.'], ozd: [0, 'Özdeşlik kullanacak bir yer yok.'], yal: [1, "\\(y''e^{2x}=4c_3\\) yazıp türev alabilirsin. Doğru, oranlamak daha kısa."] } },
  ];
  V.reg.yolSec = function (host) {
    const c = G.kart(host, 'Kaç sabit var, hangi yol rahat?');
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Aile seç');
    KARAR.forEach((d, i) => s.append(new Option(`${i + 1}. ${d.ad}`, i)));
    ust.append(s);
    G.dugme(ust, 'Sıradaki aile', () => sec((+s.value + 1) % KARAR.length));
    const den = el('div', 'k1-den');
    const oz = el('ul', 'k1-ozet');
    const soru = el('div');
    c.append(ust, den, oz, soru);
    s.onchange = () => sec(+s.value);
    let D;
    let n; // sabit sorusuna verilen cevap
    let adim;
    let dene; // denenen yollar
    function sec(i) {
      s.value = i;
      D = KARAR[i];
      n = null;
      adim = 0;
      dene = [];
      ciz();
    }
    const odakla = (q) => soru.querySelector(q)?.focus({ preventScroll: true });
    const bulundu = () => dene.some((q) => D.y[q][0] === 2);
    function ciz() {
      const boya = n !== null;
      den.innerHTML = D.tam ? `<span class="k1-t ${boya ? 'enb' : ''}">${mat(D.tam)}</span>` : D.t.map(([p, sb]) => `<span class="k2-b ${sb && boya ? 'sab' : ''}">${mat(p)}</span>`).join('');
      oz.innerHTML =
        `<li class="${adim === 0 ? 'on' : ''}">1. Sabit sayısı${boya ? `: <b>${D.n}</b>` : ''}</li>` +
        `<li class="${adim === 1 ? 'on' : ''}">2. Yol${bulundu() ? `: <b>${YOL[dene.find((q) => D.y[q][0] === 2)]}</b>` : ''}</li>`;
      soru.innerHTML = '';
      soru.append(el('p', 'k1-soru', adim ? 'Sabitleri nasıl yok edelim?' : 'Kaç gerçek keyfi sabit var?'));
      const r = el('div', 'k1-sec');
      if (!adim)
        [1, 2, 3].forEach((v) => {
          const b = G.dugme(r, String(v), () => {
            n = v;
            ciz();
            odakla('.k2-ileri');
          }, !boya ? 'primary-soft' : v === D.n ? 'dogru' : v === n ? 'yanlis' : '');
          b.disabled = boya;
        });
      else
        Object.keys(D.y).forEach((q) => {
          const p = D.y[q][0];
          G.dugme(r, YOL[q], () => {
            dene = dene.filter((z) => z !== q).concat(q);
            ciz();
            odakla('.son');
          }, dene.includes(q) ? (p === 2 ? 'dogru' : p ? 'k2-ara' : 'yanlis') + (dene.at(-1) === q ? ' son' : '') : 'primary-soft');
        });
      soru.append(r);
      const ac = G.canli();
      soru.append(ac);
      if (!adim) {
        if (!boya) return void (ac.innerHTML = '<p class="gr-not">Harfleri değil, birbirinden bağımsız sabitleri say. Verilmiş sayılar keyfi değildir.</p>');
        const dg = n === D.n;
        ac.innerHTML = `<p class="gr-hukum ${dg ? 'ok' : 'kotu'}">${dg ? 'Doğru' : 'Değil. Doğrusu: ' + D.n}</p><p>${met(D.sn).replace(/\\textbf\{(.+?)\}/g, '$1')}</p>`;
        G.dugme(soru, 'Sonraki adım: yolu seç', () => {
          adim = 1;
          ciz();
          odakla('.k1-sec button');
        }, 'primary k2-ileri');
        return;
      }
      if (!dene.length) return void (ac.innerHTML = '<p class="gr-not">Birini seç. İstersen hepsini dene, her birinin neden uygun olup olmadığı yazılır.</p>');
      const [p, ne] = D.y[dene.at(-1)];
      ac.innerHTML =
        `<p class="gr-hukum ${p === 2 ? 'ok' : p ? 'ara' : 'kotu'}">${p === 2 ? 'Rahat yol' : p ? 'İşler, ama daha uzun' : 'Bu aileye uymaz'}</p><p>${met(ne)}</p>` +
        (p === 2 ? `<p>Sonuç (Soru ${D.s}):</p>`.replace('Soru Ek', 'Ek') + matd(D.son) : '');
      if (bulundu()) G.dugme(soru, 'Sıradaki aile', () => (sec((KARAR.indexOf(D) + 1) % KARAR.length), odakla('.k1-sec button')), 'primary');
    }
    sec(0);
  };

  // ---------------------------------------------------------------- 3) yok etme oynatıcısı
  // Satır: [etiket, sol, [[parça, tür], ...]]; tür a,b,d = c1,c2,c3 taşıyan terim. Kare: [mesaj, görünen, etkin, silinen]
  const YOK = {
    ustel: {
      ad: 'c₁e⁻ˣ + c₂e²ˣ',
      S: {
        1: ['1', 'y', [['c_1e^{-x}', 'a'], ['+'], ['c_2e^{2x}', 'b']]],
        2: ['2', "y'", [['-c_1e^{-x}', 'a'], ['+'], ['2c_2e^{2x}', 'b']]],
        3: ['3', "y''", [['c_1e^{-x}', 'a'], ['+'], ['4c_2e^{2x}', 'b']]],
        4: ['(2)+(3)', "y'+y''", [['6c_2e^{2x}', 'b']]],
        5: ['(3)−2·(2)', "y''-2y'", [['3c_1e^{-x}', 'a']]],
        6: ['(1)’e yaz', 'y', [["\\dfrac{y''-2y'}{3}", 'a'], ['+'], ["\\dfrac{y'+y''}{6}", 'b']]],
        7: ['6 ile çarp', '6y', [["2y''-4y'+y'+y''=3y''-3y'"]]],
        8: ['sonuç', "y''-y'-2y", [['0']]],
      },
      K: [
        ['İki renk, iki keyfi sabit. Öyleyse iki türev gerekir.', [1], [1]],
        ["Birinci türev. \\(e^{-x}\\) önüne \\(-1\\), \\(e^{2x}\\) önüne 2 gelir.", [1, 2], [2]],
        ["İkinci türev. Üç satırımız, iki bilinmeyen sabitimiz var. Artık sabitleri yok edebiliriz.", [1, 2, 3], [3]],
        ["(2) ile (3)'te \\(c_1\\) terimleri zıt işaretli. Toplarsan birbirini götürür, yalnız \\(c_2\\) kalır.", [1, 2, 3, 4], [2, 3, 4], { 2: [0], 3: [0] }],
        ["\\(c_2\\) için (2)'yi 2 ile çarpıp (3)'ten çıkar: \\(4-2\\cdot2=0\\). Bu kez \\(c_2\\) gider, \\(1+2=3\\) tane \\(c_1e^{-x}\\) kalır.", [1, 2, 3, 4, 5], [2, 3, 5], { 2: [2], 3: [2] }],
        ["(4) ve (5)'ten iki bloğu çek ve aileye yaz. Artık hiçbir yerde sabit yok. Ama henüz bitmedi: kesirler duruyor.", [1, 4, 5, 6], [4, 5, 6]],
        ['Paydaları temizlemek için 6 ile çarp, aynı türevleri topla.', [6, 7], [7]],
        ["3'e böl ve bir tarafa topla. Üsler \\(-1\\) ve \\(2\\): toplam 1, çarpım \\(-2\\). Denklem \\(y''-(1)y'+(-2)y=0\\), uyuyor.", [1, 7, 8], [8]],
      ],
    },
    kare: {
      ad: 'x² + c₁eˣ + c₂e³ˣ',
      S: {
        1: ['1', 'y', [['x^2'], ['+'], ['c_1e^{x}', 'a'], ['+'], ['c_2e^{3x}', 'b']]],
        2: ['2', "y'", [['2x'], ['+'], ['c_1e^{x}', 'a'], ['+'], ['3c_2e^{3x}', 'b']]],
        3: ['3', "y''", [['2'], ['+'], ['c_1e^{x}', 'a'], ['+'], ['9c_2e^{3x}', 'b']]],
        4: ['(2)−(1)', "y'-y", [['2x-x^2'], ['+'], ['2c_2e^{3x}', 'b']]],
        5: ['(3)−(2)', "y''-y'", [['2-2x'], ['+'], ['6c_2e^{3x}', 'b']]],
        6: ['(5)−3·(4)', "(y''-y')-3(y'-y)", [['(2-2x)-3(2x-x^2)']]],
        7: ['sonuç', "y''-4y'+3y", [['3x^2-8x+2']]],
      },
      K: [
        ["İki sabit var. Renksiz \\(x^2\\) teriminin önünde sabit yok: onu yok etmeyeceğiz, taşıyacağız.", [1], [1]],
        ["Birinci türev. \\(x^2\\) terimi \\(2x\\) oldu.", [1, 2], [2]],
        ['İkinci türev. \\(c_1e^x\\) üç satırda da aynı duruyor. Bu, çıkarma yapmanın işaretidir.', [1, 2, 3], [3]],
        ["(2)'den (1)'i çıkar. \\(c_1e^x\\) gider.", [1, 2, 3, 4], [1, 2, 4], { 1: [2], 2: [2] }],
        ["(3)'ten (2)'yi çıkar. \\(c_1e^x\\) yine gider. Artık iki satırda yalnız \\(c_2\\) var.", [1, 2, 3, 4, 5], [2, 3, 5], { 2: [2], 3: [2] }],
        ['\\(6=3\\cdot2\\). (5)’ten (4)’ün 3 katını çıkarınca \\(c_2\\) de gider.', [4, 5, 6], [4, 5, 6], { 4: [2], 5: [2] }],
        ["Aç ve topla. Taşınan \\(x^2\\), sağ tarafı oluşturdu. Üslerin toplamı 4, çarpımı 3: sol taraf doğru.", [1, 6, 7], [7]],
      ],
    },
    karisik: {
      ad: 'c₁x + c₂e⁻ˣ',
      S: {
        1: ['1', 'y', [['c_1x', 'a'], ['+'], ['c_2e^{-x}', 'b']]],
        2: ['2', "y'", [['c_1', 'a'], ['-'], ['c_2e^{-x}', 'b']]],
        3: ['3', "y''", [['c_2e^{-x}', 'b']]],
        4: ['(2)+(3)', "y'+y''", [['c_1', 'a']]],
        5: ['(1)’e yaz', 'y', [["(y'+y'')\\,x", 'a'], ['+'], ["y''", 'b']]],
        6: ['sonuç', "(x+1)y''+xy'-y", [['0']]],
      },
      K: [
        ['İki sabit, iki türev. Bu kez terimlerden biri kuvvet, biri üstel.', [1], [1]],
        ["\\((c_1x)'=c_1\\). Türevde \\(x\\) kaldı diye düşünme, kalan sabittir.", [1, 2], [2]],
        ["\\(c_1\\)'in türevi 0. En alt satırda tek sabit kaldı: işe buradan başla.", [1, 2, 3], [3]],
        ["(2) ile (3)'ü topla, \\(c_2e^{-x}\\) gider ve \\(c_1\\) yalnız kalır.", [1, 2, 3, 4], [2, 3, 4], { 2: [2], 3: [0] }],
        ["(1)'de \\(c_1\\) yerine \\(y'+y''\\), \\(c_2e^{-x}\\) yerine \\(y''\\) yaz.", [1, 3, 4, 5], [3, 4, 5]],
        ["Topla: \\(y''\\) hem \\(x\\) ile hem tek başına var, katsayısı \\(x+1\\). Katsayılar \\(x\\) içeriyor: lineer, homojen, değişken katsayılı.", [1, 5, 6], [6]],
      ],
    },
    kuvvet: {
      ad: 'c₁x + c₂x² + c₃x³',
      S: {
        1: ['1', 'y', [['c_1x', 'a'], ['+'], ['c_2x^2', 'b'], ['+'], ['c_3x^3', 'd']]],
        2: ['2', "y'", [['c_1', 'a'], ['+'], ['2c_2x', 'b'], ['+'], ['3c_3x^2', 'd']]],
        3: ['3', "y''", [['2c_2', 'b'], ['+'], ['6c_3x', 'd']]],
        4: ['4', "y'''", [['6c_3', 'd']]],
        5: ['(4)’ten', 'c_3', [["\\dfrac{y'''}{6}", 'd']]],
        6: ['(3)’ten', 'c_2', [["\\dfrac{y''-xy'''}{2}", 'b']]],
        7: ['(2)’den', 'c_1', [["y'-xy''+\\dfrac{x^2y'''}{2}", 'a']]],
        8: ['(1)’e yaz', 'y', [["xy'-\\dfrac{x^2}{2}y''+\\dfrac{x^3}{6}y'''"]]],
        9: ['sonuç', "x^3y'''-3x^2y''+6xy'-6y", [['0']]],
      },
      K: [
        ['Üç renk, üç sabit: üç türev alınacak.', [1], [1]],
        ["Birinci türev. \\((c_1x)'=c_1\\).", [1, 2], [2]],
        ['İkinci türev. \\(c_1\\) kayboldu.', [1, 2, 3], [3]],
        ['Üçüncü türev. \\(c_2\\) de kayboldu. En altta tek sabit: merdiveni aşağıdan yukarı çık.', [1, 2, 3, 4], [4]],
        ["(4)'ten \\(c_3\\) hemen çıkar.", [1, 2, 3, 4, 5], [4, 5]],
        ["(3)'te \\(6c_3x=xy'''\\) yaz, \\(c_2\\) yalnız kalır.", [1, 2, 3, 5, 6], [3, 5, 6]],
        ["(2)'de ikisini de yaz: \\(y'-x(y''-xy''')-\\frac{x^2y'''}{2}\\). \\(y'''\\) terimleri \\(1-\\frac12=\\frac12\\) olur.", [1, 2, 5, 6, 7], [2, 5, 6, 7]],
        ["Üçünü (1)'e yaz ve topla. \\(y''\\): \\(-1+\\frac12=-\\frac12\\). \\(y'''\\): \\(\\frac12-\\frac12+\\frac16=\\frac16\\).", [1, 5, 6, 7, 8], [8]],
        ['6 ile çarp, bir tarafa topla. \\(y=x\\), \\(x^2\\), \\(x^3\\) koyup sınayabilirsin: üçü de 0 verir.', [1, 8, 9], [9]],
      ],
    },
    cember: {
      ad: '(x − c₁)² + y² = c₂²',
      S: {
        1: ['1', '(x-c_1)^2+y^2', [['c_2^2', 'b']]],
        2: ['türev', "2(x-c_1)+2y\\,y'", [['0']]],
        3: ['2’ye böl', "x+y\\,y'", [['c_1', 'a']]],
        4: ['türev', "1+(y\\,y')'", [['0']]],
        5: ['çarpım', "(y\\,y')'", [["y'\\cdot y'+y\\cdot y''"]]],
        6: ['sonuç', "1+(y')^2+y\\,y''", [['0']]],
      },
      K: [
        ['Merkez \\((c_1,0)\\), yarıçap \\(c_2\\): iki sabit. \\(c_2^2\\) sağda yalnız duruyor.', [1], [1]],
        ["Kapalı türev al. Yalnız duran sabitin türevi 0. \\((y^2)'=2yy'\\) içindeki \\(y'\\) çarpanını unutma.", [1, 2], [2], { 1: [0] }],
        ["2'ye böl ve \\(c_1\\)'i sağa al. Şimdi o yalnız kaldı.", [1, 2, 3], [3]],
        ["Bir türev daha al. \\(c_1\\)'in türevi 0.", [1, 3, 4], [4], { 3: [0] }],
        ["\\(y\\,y'\\) bir çarpım. Birincinin türevi çarpı ikinci, artı birinci çarpı ikincinin türevi. Defterdeki \\(y'\\cdot y''\\) hatası burada yapılmış.", [1, 4, 5], [5]],
        ['Yerine yaz. Sabit kalmadı. İki sabit, 2. mertebe. \\((y\')^2\\) ve \\(yy\'\'\\) yüzünden lineer değil.', [1, 4, 5, 6], [6]],
      ],
    },
    sinus: {
      ad: 'sin(x + c₁) + c₂',
      S: {
        1: ['1', 'y', [['\\sin(x+c_1)', 'a'], ['+'], ['c_2', 'b']]],
        2: ['2', "y'", [['\\cos(x+c_1)', 'a']]],
        3: ['3', "y''", [['-\\sin(x+c_1)', 'a']]],
        4: ['kareler', "(y')^2+(y'')^2", [['\\cos^2(x+c_1)+\\sin^2(x+c_1)', 'a']]],
        5: ['sonuç', "(y')^2+(y'')^2", [['1']]],
      },
      K: [
        ['İki sabit var, ama \\(c_1\\) sinüsün içinde. Onu çekmek zor.', [1], [1]],
        ['Birinci türevde \\(c_2\\) kaybolur.', [1, 2], [2], { 1: [2] }],
        ['İkinci türev. Aynı açının kosinüsü ve sinüsü elimizde.', [1, 2, 3], [3]],
        ['Karelerini topla.', [1, 2, 3, 4], [2, 3, 4]],
        ["\\(\\sin^2+\\cos^2=1\\), açı ne olursa olsun. \\(c_1\\) hiç hesaplanmadan gitti. 2. mertebe, 2. derece.", [1, 4, 5], [5], { 4: [0] }],
      ],
    },
  };
  V.reg.yokEt = function (host) {
    let k = 'ustel';
    const ust = el('div', 'k2-ust');
    host.append(ust);
    const P = new V.Player(host, {
      speed: 1,
      stageClass: 'k2-sahne',
      render(f, sure, P) {
        const S = YOK[k].S;
        P.msg.innerHTML = met(f.m);
        const sat = f.g.map((q) => {
          const [et, sol, sag] = S[q];
          const sil = (f.s || {})[q] || [];
          const pr = sag.map(([t, tur], i) => `<span class="k2-p ${tur || ''} ${sil.includes(i) ? 'sil' : ''}">${mat(t)}</span>`).join('');
          return `<div class="k2-s ${f.e.includes(q) ? 'on' : ''} ${et === 'sonuç' ? 'son' : ''}" data-k="${k}${q}"><span class="k2-e">${/^\d$/.test(et) ? `(${et})` : et}</span><span class="k2-f">${mat(sol)}<span class="k2-esit">${mat('=')}</span>${pr}</span></div>`;
        });
        V.flip(P.stage, sat.join(''), sure);
      },
    });
    P.card.setAttribute('aria-label', 'Sabitleri yok etme oynatıcısı');
    P.msg.setAttribute('aria-live', 'polite');
    // Okuma payı: açılışta en yavaş hız
    const hiz = P.card.querySelector('.viz-cr input');
    hiz.value = 0;
    hiz.oninput();
    const yuk = () => P.load(YOK[k].K.map(([m, g, e, s]) => ({ m, g, e, s })));
    G.secim(ust, 'Aile', Object.entries(YOK).map(([q, v]) => [q, v.ad]), k, (v) => {
      k = v;
      yuk();
    });
    const lj = P.card.querySelector('.viz-legend');
    lj.innerHTML = '<span><i class="k2-r a"></i>c₁ taşıyan</span><span><i class="k2-r b"></i>c₂ taşıyan</span><span><i class="k2-r d"></i>c₃ taşıyan</span><span><i class="k2-r sil"></i>bu adımda silinen</span>';
    yuk();
  };

  // ---------------------------------------------------------------- 4) çember aileleri
  // kural(a,b,r): aile üyesi mi; F: denklemin sol tarafı eksi sağ tarafı
  const CEM = {
    ori: { ad: 'Merkez orijinde', n: 1, d: "x+yy'=0", bas: [0, 0, 2], uy: (a, b) => !a && !b, sart: 'merkezi orijinde olmalı', keyfi: 'r', aile: [1, 1.5, 2, 2.5, 3, 3.5].map((r) => [0, 0, r]),
      F: (o) => o.x + o.y * o.p, yz: (o) => `${n2(o.x)}${ek(o.y)}\\cdot${pr(o.p)}` },
    bir: { ad: 'Merkez x ekseninde, r = 1', n: 1, d: "y^2\\big(1+(y')^2\\big)=1", bas: [1, 0, 1], uy: (a, b, r) => !b && r === 1, sart: 'merkezi x ekseninde ve yarıçapı 1 olmalı', keyfi: 'a', aile: [-3, -2, -1, 0, 1, 2, 3].map((a) => [a, 0, 1]),
      F: (o) => o.y ** 2 * (1 + o.p ** 2) - 1, yz: (o) => `${pr(o.y)}^2\\big(1+${pr(o.p)}^2\\big)-1` },
    xek: { ad: 'Merkez x ekseninde, r keyfi', n: 2, d: "1+(y')^2+yy''=0", bas: [1, 0, 2], uy: (a, b) => !b, sart: 'merkezi x ekseninde olmalı', keyfi: 'a, r', aile: [[-3, 0, 1], [-1.5, 0, 2], [0, 0, 1], [2.5, 0, 1.5], [3, 0, 0.5]],
      F: (o) => 1 + o.p ** 2 + o.y * o.q, yz: (o) => `1+${pr(o.p)}^2${ek(o.y)}\\cdot${pr(o.q)}` },
    sab: { ad: 'Merkez keyfi, r = 2', n: 2, d: "\\big(1+(y')^2\\big)^3=4(y'')^2", bas: [1, 1, 2], uy: (a, b, r) => r === 2, sart: 'yarıçapı 2 olmalı', keyfi: 'a, b', aile: [[-2.5, -1, 2], [-1, 1.5, 2], [2.5, -1.5, 2], [0, 0, 2]],
      F: (o) => (1 + o.p ** 2) ** 3 - 4 * o.q ** 2, yz: (o) => `\\big(1+${pr(o.p)}^2\\big)^3-4\\cdot${pr(o.q)}^2` },
    gen: { ad: 'Bütün çemberler', n: 3, d: "\\big(1+(y')^2\\big)y'''=3y'(y'')^2", bas: [-1, 0.5, 1.5], uy: () => true, sart: '', keyfi: 'a, b, r', aile: [[2, 1, 1], [-2.5, -1.5, 1.5], [1.5, -1.5, 2], [3, 0, 0.5]],
      F: (o) => (1 + o.p ** 2) * o.u - 3 * o.p * o.q ** 2, yz: (o) => `\\begin{aligned}&\\big(1+${pr(o.p)}^2\\big)\\cdot${pr(o.u)}\\\\&-3\\cdot${pr(o.p)}\\cdot${pr(o.q)}^2#\\end{aligned}` },
  };
  const n2 = (v) => (Math.abs(v) < 0.005 ? '0' : say(v).replace('−', '-').replace(',', '{,}'));
  const pr = (v) => (v < -0.005 ? `(${n2(v)})` : n2(v));
  const ek = (v) => (v < -0.005 ? '' : '+') + n2(v);
  V.reg.cemberAile = function (host) {
    let k = 'ori';
    let [a, b, r] = CEM.ori.bas;
    let th = 60;
    const c = G.kart(host, 'Çember ailede mi? Denklem söylesin');
    G.secim(c, 'Aile', Object.entries(CEM).map(([q, v]) => [q, v.ad]), k, (v) => {
      k = v;
      geri();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const nokta = () => {
      const t = (th * Math.PI) / 180;
      const [cs, sn] = [Math.cos(t), Math.sin(t)];
      return { x: a + r * cs, y: b + r * sn, p: -cs / sn, q: -1 / (r * sn ** 3), u: (-3 * cs) / (r * r * sn ** 5) };
    };
    const dik = () => th % 180 === 0;
    const sahne = G.sahne(sol, (W) => {
      const D = G.duzlem({ W, H: Math.round(34 + ((W - 36) * 8) / 10), x: [-5, 5], y: [-4, 4] });
      const o = nokta();
      const uy = CEM[k].uy(a, b, r);
      CEM[k].aile.forEach((q) => D.cizgi(cember(...q)));
      D.cizgi(cember(a, b, r), uy ? 'ana' : 'ayk').cizgi([[a, b], [o.x, o.y]], 'aile');
      if (dik()) D.cizgi([[o.x, o.y - 1], [o.x, o.y + 1]], 'iki');
      else D.teget(o.x, o.y, o.p, '', 46);
      D.nokta(a, b, 'ok').nokta(o.x, o.y);
      const sag = o.x < a;
      D.yazi(o.x, o.y, '(x; y)', 'vur', sag ? -12 : 12, o.y < b ? 20 : -10, sag ? 'end' : 'start');
      return D.svg(`Merkezi (${say(a)}; ${say(b)}), yarıçapı ${say(r)} olan çember, seçilen noktada yarıçap ve teğet`);
    });
    const ac = G.canli();
    g.append(ac);
    const kay = el('div', 'gr-kaylar');
    sol.append(kay);
    const ka = G.kaydir(kay, 'merkez a =', { min: -3, max: 3, step: 0.5, val: a }, (v) => ((a = v), yaz()));
    const kb = G.kaydir(kay, 'merkez b =', { min: -2, max: 2, step: 0.5, val: b }, (v) => ((b = v), yaz()));
    const kr = G.kaydir(kay, 'yarıçap r =', { min: 0.5, max: 3, step: 0.5, val: r }, (v) => ((r = v), yaz()));
    G.kaydir(kay, 'noktanın açısı', { min: 0, max: 360, step: 15, val: th, yaz: (v) => v + '°' }, (v) => ((th = v), yaz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    G.dugme(r2, 'Ailedeki bir çembere dön', geri, 'primary-soft');
    function geri() {
      [a, b, r] = CEM[k].bas;
      ka.set(a);
      kb.set(b);
      kr.set(r);
      yaz();
    }
    function yaz() {
      sahne();
      const A = CEM[k];
      const uy = A.uy(a, b, r);
      let h = `<p>Keyfi olan: <b>${A.keyfi}</b>. ${A.n} sabit, ${A.n}. mertebe:</p>${matd(A.d)}`;
      if (dik()) {
        ac.innerHTML = h + `<p class="gr-hukum ara">Teğet düşey</p><p>Bu noktada yarıçap yatay, teğet düşeydir. ${mat("y'")} tanımsız olduğu için denklem burada denenemez. Açıyı biraz değiştir.</p>`;
        return;
      }
      const o = nokta();
      const F = A.F(o);
      const sifir = Math.abs(F) < 1e-7;
      h += `<p>Noktadaki değerler (yaklaşık):</p>${matd(`x=${n2(o.x)},\\quad y=${n2(o.y)},\\quad y'=${n2(o.p)}`)}`;
      if (A.n > 1) h += matd(`y''=${n2(o.q)}${A.n > 2 ? `,\\quad y'''=${n2(o.u)}` : ''}`);
      h += `<p>Hepsini sola alıp yerine yaz:</p>${matd(((t, e) => (t.includes('#') ? t.replace('#', e) : t + e))(A.yz(o), sifir ? '=0' : `\\approx${n2(F)}`))}`;
      if (uy) h += `<p class="gr-hukum ok">Çember ailede, denklem sağlanıyor</p><p>${k === 'gen' ? 'Merkezi, yarıçapı ve noktayı nasıl değiştirirsen değiştir sonuç 0 kalır.' : `Keyfi harfleri (${A.keyfi}) değiştir: çember değişir, sonuç 0 kalır. Öteki harflerden birini değiştirince ne olduğuna da bak.`}</p>`;
      else if (sifir) h += `<p class="gr-hukum ara">Yalnız bu noktada sağlanıyor</p><p>Çember ailede değil: ${A.sart}. Burada rastlantıyla 0 çıktı. Açıyı değiştirince bozulur. Denklem \u201cher noktada\u201d sağlanmalıdır.</p>`;
      else h += `<p class="gr-hukum kotu">Çember ailede değil, denklem bozuldu</p><p>Bu ailenin çemberinin ${A.sart}. Denklem yalnız kendi ailesini kabul ediyor.</p>`;
      if (k === 'ori' && uy) h += `<p class="gr-not">Yarıçapın eğimi ${mat('\\frac yx')}, teğetinki ${mat('-\\frac xy')}. Çarpımları ${mat('-1')}: teğet yarıçapa dik.</p>`;
      ac.innerHTML = h;
    }
    yaz();
  };
})();

/* Konu 3 arayüzleri: ayrilirMi, ayirOynat, sabitAc, kayipCozum, yonAlani */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, par } = G;
  // "\( ... \)" parçalarını formüle çevir
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));

  // ---------------------------------------------------------------- 1) ayrılabilir mi?
  // c: çarpanlar [yalnız x, yalnız y]; yoksa ayrılmaz. n: dört sayı testi için x1, x2, y1, y2
  const AY = [
    { ad: "y′ = e^(x−y)", d: "y'=e^{x-y}", f: (x, y) => Math.exp(x - y), c: ['e^x', 'e^{-y}'], a: 'e^y\\,dy=e^x\\,dx', n: [0, 1, 0, 1], w: 'Üstteki toplam ya da çıkarma, aşağıda çarpıma döner: \\(e^{a+b}=e^a\\cdot e^b\\).' },
    { ad: "y′ = x + y", d: "y'=x+y", f: (x, y) => x + y, n: [0, 1, 1, 2], w: 'Toplam var, ortak çarpan yok. \\(x+y\\) ile bölersen solda hem \\(x\\) hem \\(y\\) kalır.' },
    { ad: "y′ = xy + x + y + 1", d: "y'=xy+x+y+1", f: (x, y) => (x + 1) * (y + 1), c: ['(x+1)', '(y+1)'], a: '\\frac{dy}{y+1}=(x+1)\\,dx', n: [0, 1, 1, 2], w: 'Toplam gibi durur, ama gruplanınca \\(x(y+1)+(y+1)\\) olur ve \\(y+1\\) ortaktır.' },
    { ad: "y′ = e^(xy)", d: "y'=e^{xy}", f: (x, y) => Math.exp(x * y), n: [0, 1, 0, 1], w: 'Üstte toplam değil çarpım var. \\(e^{xy}\\), \\(e^x\\cdot e^y\\) değildir.' },
    { ad: "(4y + yx²)y′ = x(2 + y²)", d: "(4y+yx^2)\\,y'=x(2+y^2)", f: (x, y) => (x * (2 + y * y)) / (y * (4 + x * x)), c: ['\\dfrac{x}{4+x^2}', '\\dfrac{2+y^2}{y}'], a: '\\frac{y\\,dy}{2+y^2}=\\frac{x\\,dx}{4+x^2}', n: [1, 2, 1, 2], w: 'Solda \\(y\\) ortak: \\(y(4+x^2)\\). Sonra \\(y\'\\) yalnız bırakılır.' },
    { ad: "y′ = 9 − y²", d: "y'=9-y^2", f: (x, y) => 9 - y * y, c: ['1', '(9-y^2)'], a: '\\frac{dy}{9-y^2}=dx', n: [0, 1, 0, 1], w: 'Sağda \\(x\\) hiç yok. O zaman yalnız \\(x\\) içeren çarpan \\(1\\) sayılır.' },
    { ad: "y′ = (x + y)/(x − y)", d: "y'=\\frac{x+y}{x-y}", f: (x, y) => (x + y) / (x - y), n: [3, 4, 1, 2], w: 'Pay da payda da toplam, hiçbiri çarpanlarına ayrılmaz. Bu tür 4. konuda başka yolla çözülür.' },
    { ad: "y′ = e^(2x + 2 ln y)", d: "y'=e^{2x+2\\ln y}", f: (x, y) => Math.exp(2 * x) * y * y, c: ['e^{2x}', 'y^2'], a: '\\frac{dy}{y^2}=e^{2x}\\,dx', n: [0, 1, 1, 2], w: '\\(e^{2\\ln y}=y^2\\) olduğundan üs çarpıma açılır.' },
    { ad: "cos y·y′ + 2x − 2x sin y = 0", d: "(\\cos y)\\,y'+2x-2x\\sin y=0", f: (x, y) => (2 * x * (Math.sin(y) - 1)) / Math.cos(y), c: ['2x', '\\dfrac{\\sin y-1}{\\cos y}'], a: '\\frac{\\cos y}{\\sin y-1}\\,dy=2x\\,dx', n: [1, 2, 0, 1], w: 'Son iki terimde \\(2x\\) ortaktır: \\(2x(1-\\sin y)\\).' },
    { ad: "y′ = x² + y²", d: "y'=x^2+y^2", f: (x, y) => x * x + y * y, n: [0, 1, 0, 1], w: 'İki kare toplamı gerçek sayılarda çarpanlarına ayrılmaz.' },
    { ad: "dy = x²y dx + x³ dy", d: 'dy=x^2y\\,dx+x^3\\,dy', f: (x, y) => (x * x * y) / (1 - x ** 3), c: ['\\dfrac{x^2}{1-x^3}', 'y'], a: '\\frac{dy}{y}=\\frac{x^2}{1-x^3}\\,dx', n: [2, 3, 1, 2], w: 'Önce \\(dy\\) terimleri bir tarafta toplanır: \\((1-x^3)\\,dy=x^2y\\,dx\\).' },
  ];
  V.reg.ayrilirMi = function (host) {
    const c = G.kart(host, 'Bu denklem değişkenlerine ayrılır mı?');
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    AY.forEach((d, i) => s.append(new Option(`${i + 1}. ${d.ad}`, i)));
    ust.append(s);
    G.dugme(ust, 'Sıradaki denklem', () => sec((+s.value + 1) % AY.length));
    const den = el('div', 'k1-den');
    const soru = el('div');
    c.append(ust, den, soru);
    s.onchange = () => sec(+s.value);
    let D;
    let ver;
    function sec(i) {
      s.value = i;
      D = AY[i];
      ver = null;
      ciz();
    }
    const yaz = (v) => tsay(v, 60);
    const es2 = (v) => (yaz(v).includes('{,}') ? '\\approx' : '='); // ondalık yazıldıysa yaklaşık
    function test() {
      const [a, b, p, q] = D.n;
      const f = D.f;
      const S = [f(a, p), f(b, q), f(a, q), f(b, p)];
      const [u, v] = [S[0] * S[1], S[2] * S[3]];
      const es = Math.abs(u - v) < 1e-9 * Math.max(1, Math.abs(u));
      const h = (x, y, val, cl) => `<td class="${cl}">${mat(`f(${x},${y})${es2(val)}${yaz(val)}`)}</td>`;
      return (
        `<p><b>Dört sayı testi.</b> Çapraz çarpımları karşılaştır:</p><table class="k3-tab"><tr>${h(a, p, S[0], 'a')}${h(a, q, S[2], 'b')}</tr><tr>${h(b, p, S[3], 'b')}${h(b, q, S[1], 'a')}</tr></table>` +
        `<p>${mat(`f(${a},${p})\\cdot f(${b},${q})${es2(u)}${yaz(u)}`)}, \u2002 ${mat(`f(${a},${q})\\cdot f(${b},${p})${es2(v)}${yaz(v)}`)}. ` +
        (es ? 'Eşit çıktı: ayrılmaya engel yok, bulduğun çarpanlarla uyumlu.</p>' : '<b>Eşit değil:</b> bu denklem hiçbir cebir oyunuyla ayrılmaz.</p>')
      );
    }
    function ciz(odak) {
      den.innerHTML = mat(D.d);
      soru.innerHTML = '';
      const ok = !!D.c;
      const r = el('div', 'k1-sec');
      [[true, 'Ayrılabilir'], [false, 'Ayrılamaz']].forEach(([v, t]) => {
        const b = G.dugme(r, t, () => {
          ver = v;
          ciz(true);
        }, ver === null ? 'primary-soft' : v === ok ? 'dogru' : v === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      const ac = G.canli();
      soru.append(r, ac);
      if (ver === null) {
        ac.innerHTML = '<p class="gr-not">Sağ tarafı “yalnız x” çarpı “yalnız y” biçiminde yazmayı dene, sonra cevapla.</p>';
        return;
      }
      let h = `<p class="gr-hukum ${ver === ok ? 'ok' : 'kotu'}">${ver === ok ? 'Doğru' : 'Yanlış. Doğrusu'}: ${ok ? 'ayrılabilir' : 'ayrılamaz'}</p><p>${met(D.w)}</p>`;
      if (ok)
        h += `<div class="k3-carp"><span>${mat("y'=")}</span><span class="k3-p x">${mat(D.c[0])}<small>yalnız x</small></span><span>${mat('\\cdot')}</span><span class="k3-p y">${mat(D.c[1])}<small>yalnız y</small></span></div><p>Ayrılmış hâli:</p>${matd(D.a)}`;
      ac.innerHTML = h + test();
      const b = G.dugme(soru, 'Sıradaki denklem', () => {
        sec((AY.indexOf(D) + 1) % AY.length);
        soru.querySelector('.k1-sec button').focus({ preventScroll: true });
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    sec(0);
  };

  // ---------------------------------------------------------------- 2) ayırma oynatıcısı
  // Kare: L ve R tarafı; her taraf {p: ön ek, u: pay parçaları, a: payda parçaları}. Parça: [anahtar, tex, renk]
  const dy = ['dy', 'dy', 'y'];
  const dx = ['dx', 'dx', 'x'];
  const T = (k, t, c = '') => [k, t, c];
  const OY = [
    {
      ad: "y′ = (x + 1)/(y − 1)",
      k: [
        { L: { u: [T('yy', "y'", 'y')] }, R: { u: [T('g', 'x+1', 'x')], a: [T('h', 'y-1', 'y')] }, m: 'Sağ taraf \\((x+1)\\cdot\\frac{1}{y-1}\\): yalnız \\(x\\) çarpı yalnız \\(y\\). <b>Ayrılabilir.</b>', s: "y'=\\frac{x+1}{y-1}" },
        { L: { u: [dy], a: [dx] }, R: { u: [T('g', 'x+1', 'x')], a: [T('h', 'y-1', 'y')] }, m: "\\(y'\\) yerine \\(\\frac{dy}{dx}\\) yaz. Böylece \\(dx\\) ve \\(dy\\) taşınabilir iki parça olur.", s: '\\frac{dy}{dx}=\\frac{x+1}{y-1}' },
        { L: { u: [T('h', '(y-1)', 'y'), dy] }, R: { u: [T('g', '(x+1)', 'x'), dx] }, m: 'Çapraz çarp. \\(y-1\\) sola, \\(dx\\) sağa geçti. Çarptığımız için <b>kaybolan çözüm yok</b>.', s: '(y-1)\\,dy=(x+1)\\,dx' },
        { L: { p: '\\int', u: [T('h', '(y-1)', 'y'), dy] }, R: { p: '\\int', u: [T('g', '(x+1)', 'x'), dx] }, m: 'Her tarafta tek harf kaldı. Artık iki tarafın da integrali alınabilir.', s: '\\int(y-1)\\,dy=\\int(x+1)\\,dx' },
        { L: { u: [T('H', '(y-1)^2', 'y')], a: [T('i1', '2')] }, R: { u: [T('K', '(x+1)^2', 'x')], a: [T('i2', '2')], e: [T('C', '+C_1', 'c')] }, m: '\\(\\int u\\,du=\\frac{u^2}{2}\\) iki tarafta da aynı kural. Sabit <b>bu satırda</b> ve tek tane yazılır.', s: '\\frac{(y-1)^2}{2}=\\frac{(x+1)^2}{2}+C_1' },
        { L: { u: [T('H', '(y-1)^2', 'y')] }, R: { u: [T('K', '(x+1)^2', 'x')], e: [T('C', '+C', 'c')] }, m: '\\(2\\) ile çarp. \\(2C_1\\) de keyfi bir sayıdır, adına \\(C\\) de. Çözüm kapalı biçimde kalabilir.', s: '(y-1)^2-(x+1)^2=C', son: 1 },
      ],
    },
    {
      ad: "y′ + (y − 1) cos x = 0",
      k: [
        { L: { u: [T('yy', "y'", 'y'), T('ar', '+'), T('h', '(y-1)', 'y'), T('g', '\\cos x', 'x')] }, R: { u: [T('sf', '0')] }, m: 'İkinci terim bir çarpım: \\((y-1)\\) çarpı \\(\\cos x\\). <b>Ayrılabilir.</b>', s: "y'+(y-1)\\cos x=0" },
        { L: { u: [dy], a: [dx] }, R: { u: [T('ek', '-'), T('h', '(y-1)', 'y'), T('g', '\\cos x', 'x')] }, m: 'İkinci terimi sağa at, <b>işareti değişir</b>. Solda \\(\\frac{dy}{dx}\\) kaldı.', s: '\\frac{dy}{dx}=-(y-1)\\cos x' },
        { L: { u: [dy], a: [T('h', 'y-1', 'y')] }, R: { u: [T('ek', '-'), T('g', '\\cos x', 'x'), dx] }, m: '\\(y-1\\) ile böl, \\(dx\\) ile çarp. Bölmek \\(y\\neq1\\) demektir.', kay: 'y=1', s: '\\frac{dy}{y-1}=-\\cos x\\,dx' },
        { L: { p: '\\int', u: [dy], a: [T('h', 'y-1', 'y')] }, R: { p: '\\int', u: [T('ek', '-'), T('g', '\\cos x', 'x'), dx] }, m: 'İki tarafın integralini al. Solda pay, paydanın türevidir: logaritma çıkacak.', kay: 'y=1', s: '\\int\\frac{dy}{y-1}=-\\int\\cos x\\,dx' },
        { L: { u: [T('H', '\\ln|y-1|', 'y')] }, R: { u: [T('K', '-\\sin x', 'x')], e: [T('C', '+C_1', 'c')] }, m: 'Mutlak değeri unutma: \\(y-1\\) eksi de olabilir.', kay: 'y=1', s: '\\ln|y-1|=-\\sin x+C_1' },
        { L: { u: [T('H', 'y-1', 'y')] }, R: { u: [T('C', '\\pm e^{C_1}', 'c'), T('K', 'e^{-\\sin x}', 'x')] }, m: '\\(e\\) üssüne al. Üstteki toplam, aşağıda <b>çarpan</b> olur. Mutlak değer açılınca \\(\\pm\\) gelir.', kay: 'y=1', s: 'y-1=\\pm e^{C_1}\\,e^{-\\sin x}' },
        { L: { u: [T('H', 'y', 'y')] }, R: { u: [T('bir', '1+', 'y'), T('C', 'C', 'c'), T('K', 'e^{-\\sin x}', 'x')] }, m: '\\(\\pm e^{C_1}=C\\). Aday \\(y=1\\) denklemi sağlar ve \\(C=0\\) ile çıkar. Demek ki <b>kaybolmadı</b>.', s: 'y=1+C\\,e^{-\\sin x}', son: 1 },
      ],
    },
    {
      ad: "cos y·y′ + 2x − 2x sin y = 0, y(0) = 0",
      k: [
        { L: { u: [T('c', '\\cos y', 'y'), T('yy', "y'", 'y'), T('ar', '+2x-2x\\sin y')] }, R: { u: [T('sf', '0')] }, m: 'Üç terim var. Son ikisinde ortak çarpan ara.', s: "\\cos y\\,y'+2x-2x\\sin y=0" },
        { L: { u: [T('c', '\\cos y', 'y'), T('yy', "y'", 'y'), T('ar', '+'), T('g', '2x', 'x'), T('h', '(1-\\sin y)', 'y')] }, R: { u: [T('sf', '0')] }, m: '\\(2x\\) ortak: \\(2x-2x\\sin y=2x(1-\\sin y)\\). Çarpım oldu, <b>ayrılabilir</b>.', s: "\\cos y\\,y'+2x(1-\\sin y)=0" },
        { L: { u: [T('c', '\\cos y', 'y'), dy], a: [dx] }, R: { u: [T('g', '2x', 'x'), T('h', '(\\sin y-1)', 'y')] }, m: 'Sağa at. Eksiyi parantezin içine alınca \\(-(1-\\sin y)=\\sin y-1\\) olur.', s: '\\cos y\\,\\frac{dy}{dx}=2x(\\sin y-1)' },
        { L: { u: [T('c', '\\cos y', 'y'), dy], a: [T('h', '\\sin y-1', 'y')] }, R: { u: [T('g', '2x', 'x'), dx] }, m: '\\(\\sin y-1\\) ile böl, \\(dx\\) ile çarp.', kay: '\\sin y=1', s: '\\frac{\\cos y\\,dy}{\\sin y-1}=2x\\,dx' },
        { L: { u: [T('H', '\\ln|\\sin y-1|', 'y')] }, R: { u: [T('K', 'x^2', 'x')], e: [T('C', '+C_1', 'c')] }, m: 'Solda \\(u=\\sin y-1\\), \\(du=\\cos y\\,dy\\): pay hazır, sonuç \\(\\ln|u|\\).', kay: '\\sin y=1', s: '\\ln|\\sin y-1|=x^2+C_1' },
        { L: { u: [T('H', '\\sin y-1', 'y')] }, R: { u: [T('C', 'C', 'c'), T('K', 'e^{x^2}', 'x')] }, m: '\\(e\\) üssüne al, \\(\\pm e^{C_1}=C\\) de.', kay: '\\sin y=1', s: '\\sin y-1=C\\,e^{x^2}' },
        { L: { u: [T('H', '0-1', 'y')] }, R: { u: [T('C', 'C', 'c'), T('K', '\\cdot e^{0}', 'x')] }, m: '<b>Koşul:</b> \\(x=0\\), \\(y=0\\) yaz. \\(\\sin0=0\\), \\(e^0=1\\). Buradan \\(C=-1\\).', s: 'C=-1' },
        { L: { u: [T('H', '\\sin y', 'y')] }, R: { u: [T('bir', '1'), T('C', '-', 'c'), T('K', 'e^{x^2}', 'x')] }, m: 'Sonuç. Aday \\(\\sin y=1\\) denklemi sağlar, ama \\(y(0)=0\\) koşulunu sağlamaz.', s: '\\sin y=1-e^{x^2}', son: 1 },
      ],
    },
    {
      ad: "y′ = 9 − y², y(0) = 0",
      k: [
        { L: { u: [T('yy', "y'", 'y')] }, R: { u: [T('h', '9-y^2', 'y')] }, m: 'Sağda yalnız \\(y\\) var, \\(x\\) içeren çarpan \\(1\\). <b>Ayrılabilir.</b>', s: "y'=9-y^2" },
        { L: { u: [dy], a: [dx] }, R: { u: [T('h', '9-y^2', 'y')] }, m: "\\(y'\\) yerine \\(\\frac{dy}{dx}\\) yaz.", s: '\\frac{dy}{dx}=9-y^2' },
        { L: { u: [dy], a: [T('h', '9-y^2', 'y')] }, R: { u: [dx] }, m: '\\(9-y^2\\) ile böl, \\(dx\\) ile çarp. Bölünen ifade \\(y=3\\) ve \\(y=-3\\) için sıfırdır.', kay: 'y=\\pm3', s: '\\frac{dy}{9-y^2}=dx' },
        { L: { p: '\\int', u: [T('b1', '\\frac16\\left(\\frac{1}{3-y}+\\frac{1}{3+y}\\right)', 'y'), dy] }, R: { p: '\\int', u: [dx] }, m: 'Payda çarpanlara ayrılıyor: \\((3-y)(3+y)\\). Basit kesirlerde \\(A=B=\\frac16\\).', kay: 'y=\\pm3', s: '\\frac16\\int\\left(\\frac1{3-y}+\\frac1{3+y}\\right)dy=\\int dx' },
        { L: { u: [T('H', '\\frac16\\ln\\left|\\frac{3+y}{3-y}\\right|', 'y')] }, R: { u: [T('K', 'x', 'x')], e: [T('C', '+C', 'c')] }, m: '\\(\\int\\frac{dy}{3-y}=-\\ln|3-y|\\): <b>eksi</b>, kesri ters çeviren şeydir.', kay: 'y=\\pm3', s: '\\frac16\\ln\\left|\\frac{3+y}{3-y}\\right|=x+C' },
        { L: { u: [T('H', '\\frac16\\ln1', 'y')] }, R: { u: [T('K', '0', 'x')], e: [T('C', '+C', 'c')] }, m: '<b>Koşul:</b> \\(x=0\\), \\(y=0\\). \\(\\ln1=0\\) olduğundan \\(C=0\\).', s: 'C=0' },
        { L: { u: [T('H', '3+y', 'y')], a: [T('H2', '3-y', 'y')] }, R: { u: [T('K', 'e^{6x}', 'x')] }, m: '\\(6\\) ile çarp, \\(e\\) üssüne al. \\(y=\\pm3\\) denklemi sağlar, koşulu sağlamaz.', s: '\\frac{3+y}{3-y}=e^{6x}', son: 1 },
      ],
    },
  ];
  V.reg.ayirOynat = function (host) {
    const ust = el('div', 'k1-ust k3-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    OY.forEach((d, i) => s.append(new Option(d.ad, i)));
    ust.append(s);
    host.append(ust);
    const par1 = (l) => l.map(([k, t, c]) => `<span class="k3-t ${c}" data-k="${k}">${mat(t)}</span>`).join('');
    const taraf = (o) =>
      `<span class="k3-taraf">${o.p ? `<span class="k3-int" data-k="p">${mat('\\displaystyle' + o.p)}</span>` : ''}<span class="k3-kesir"><span class="k3-u">${par1(o.u)}</span>${o.a ? `<span class="k3-a">${par1(o.a)}</span>` : ''}</span>${o.e ? par1(o.e) : ''}</span>`;
    const P = new V.Player(host, {
      speed: 1,
      stageClass: 'k3-sahne',
      legend: [['k3-lx', 'yalnız x'], ['k3-ly', 'yalnız y'], ['k3-lc', 'sabit']],
      render(f, sure, Q) {
        Q.msg.innerHTML = met(f.m); // formül kitaplığı sonradan yüklenebilir, bu yüzden metin her karede çevrilir
        if (!Q.den) {
          Q.den = el('div', 'k3-den');
          Q.kay = el('div', 'k3-kay');
          Q.kagit = el('ol', 'k3-kagit');
          Q.kagit.setAttribute('aria-label', 'Kâğıda yazılan satırlar');
          Q.stage.append(Q.den, Q.kay, Q.kagit);
        }
        V.flip(Q.den, taraf(f.L).replace('data-k="p"', 'data-k="pL"') + `<span class="k3-esit">${mat('=')}</span>` + taraf(f.R).replace('data-k="p"', 'data-k="pR"'), sure);
        Q.kay.innerHTML = f.kay ? `Kenara not: ${mat(f.kay)} kaybolmuş olabilir` : '';
        Q.kay.classList.toggle('on', !!f.kay);
        Q.kagit.innerHTML = Q.frames.map((g, i) => `<li class="${i === Q.i ? 'on' : i > Q.i ? 'gizli' : ''} ${g.son ? 'son' : ''}">${mat(g.s)}</li>`).join('');
      },
    });
    const d0 = P.delay;
    P.delay = () => d0.call(P) * 2.4; // açıklamayı okumaya yetsin
    P.msg.setAttribute('aria-live', 'polite');
    const yukle = () => P.load(OY[+s.value].k);
    s.onchange = yukle;
    yukle();
  };

  // ---------------------------------------------------------------- 3) sabitin açılışı
  V.reg.sabitAc = function (host) {
    const c = G.kart(host, 'C₁ ve ± işaretinden C nasıl doğar?');
    let c1 = 0;
    let im = 1;
    G.secim(c, 'Mutlak değerin açılışı', [['1', 'y − 1 > 0 (artı)'], ['-1', 'y − 1 < 0 (eksi)'], ['0', 'y = 1 (elle eklenen)']], '1', (v) => ((im = +v), ciz()));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const K = () => im * Math.exp(c1);
    const f = (k) => (x) => 1 + k * Math.exp(-Math.sin(x));
    const sahne = G.sahne(sol, (W) => {
      const D = G.duzlem({ W, H: Math.round(Math.min(340, Math.max(250, W * 0.7))), x: [-6.5, 6.5], y: [-5, 7] });
      [-2, -1, -0.4, 0.4, 1, 2].forEach((k) => D.egri(f(k)));
      D.cizgi([[-6.5, 1], [6.5, 1]], im ? 'ayk' : 'ana');
      if (im) D.egri(f(K()), 'ana');
      return D.svg(`y = 1 + C e^(−sin x) eğrisi, C = ${say(K())}`);
    });
    // C sayı doğrusu
    const dogru = G.sahne(sol, (W) => {
      const X = (v) => 16 + ((v + 4.6) / 9.2) * (W - 32);
      const k = K();
      let h = `<path class="gr-eks" d="M12,34H${W - 12}"/>`;
      for (let v = -4; v <= 4; v++) h += `<path class="gr-iz" d="M${X(v)},29v10"/><text class="gr-t" text-anchor="middle" x="${X(v)}" y="54">${say(v)}</text>`;
      if (im) h += `<path class="k3-yol ${im < 0 ? 'eksi' : ''}" d="M${X(0) + im * 8},34H${im > 0 ? W - 14 : 14}"/>`;
      h += `<circle class="k3-bos ${im ? '' : 'dolu'}" cx="${X(0)}" cy="34" r="6"/>`;
      if (im) h += `<circle class="gr-n" cx="${X(k)}" cy="34" r="6"/>`;
      h += `<text class="gr-y" text-anchor="middle" x="${Math.min(W - 40, Math.max(40, X(k)))}" y="18">C ${im && c1 ? '≈' : '='} ${say(k)}</text>`;
      return `<svg class="gr-svg" width="${W}" height="62" viewBox="0 0 ${W} 62" role="img" aria-label="C sayı doğrusunda ${say(k)}">${h}</svg>`;
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const k1 = G.kaydir(r, 'C₁ =', { min: -4, max: 1.5, step: 0.5, val: 0 }, (v) => ((c1 = v), ciz()));
    function ciz() {
      sahne();
      dogru();
      k1.goster(im !== 0);
      const k = K();
      if (!im) {
        ac.innerHTML = `<p>${mat('y=1')} doğrusunu denkleme yaz: ${mat("y'=0")} ve ${mat('(1-1)\\cos x=0')}. Sağlanır.</p><p class="gr-hukum ara">C = 0 elle eklendi</p><p>${mat('y-1')} ile böldüğümüz için bu çözüm işlemden çıkmadı. ${mat('y=1+0\\cdot e^{-\\sin x}')} olduğundan formüle ${mat('C=0')} izni vermek yeter. Artık ${mat('C')} her gerçek sayıdır.</p>`;
        return;
      }
      const t = c1 ? `${im > 0 ? '' : '-'}e^{${tsay(c1)}}\\approx${tsay(k)}` : `${im > 0 ? '' : '-'}e^{0}=${tsay(k)}`;
      ac.innerHTML =
        matd('\\ln|y-1|=-\\sin x' + (terim(c1) || '+0')) +
        matd(`|y-1|=e^{${tsay(c1)}}\\,e^{-\\sin x}`) +
        `<p>${mat(im > 0 ? 'y-1>0' : 'y-1<0')} seçildi: mutlak değer <b>${im > 0 ? 'artı' : 'eksi'}</b> ile açılır.</p>` +
        matd(`C=${t}`) +
        `<p class="gr-hukum ok">Eğri y = 1 doğrusunun ${im > 0 ? 'üstünde' : 'altında'}</p>` +
        (c1 <= -3
          ? `<p>${mat('C_1')} küçüldükçe ${mat('e^{C_1}')} sıfıra yaklaşır, eğri kesikli doğruya yapışır. Ama ${mat('e^{C_1}')} hiçbir zaman tam ${mat('0')} olmaz.</p>`
          : im < 0
            ? `<p>Yalnız ${mat('k=e^{C_1}')} yazılsaydı bu eğrilerin hepsi kaybolurdu.</p>`
            : `<p>${mat('C_1')} hangi değeri alırsa alsın ${mat('e^{C_1}>0')}. Eksi ${mat('C')} için öteki işareti seç.</p>`);
    }
    ciz();
  };

  // ---------------------------------------------------------------- 4) kaybolan çözüm
  const KY = {
    kare: {
      ad: "y′ = y²", d: "y'=y^2", b: 'y^2', g: 'y=-\\frac{1}{x+C}', x: [-5, 5], y: [-4, 4], harf: 'C',
      l: [-200, -50, -20, -8, -4, -2, -1, 0, 1, 2, 4, 8, 20, 50, 200], i: 8,
      f: (k) => (x) => -1 / (x + k), kop: (k) => -k, s: [[0, 'y=0', null]], sagda: 1,
      m: (k) => (Math.abs(k) >= 20 ? `${mat('x=1')} noktasında ${mat(`y=-\\frac{1}{${1 + k}}\\approx${(-1 / (1 + k)).toFixed(3).replace('.', '{,}')}`)}. Çok küçük, ama sıfır değil. Payda ne kadar büyürse büyüsün kesrin payı ${mat('-1')}.` : `Kesrin payı ${mat('-1')} olduğundan ${mat('y')} hiçbir ${mat('x')} için sıfır olmaz. ${mat('C')} değerini en uçlara götür.`),
      son: () => `${mat('y=0')} formülden hiçbir ${mat('C')} ile çıkmaz. Cevaba <b>“ayrıca y = 0”</b> yazılır.`,
    },
    dokuz: {
      ad: "y′ = 9 − y²", d: "y'=9-y^2", b: '9-y^2', g: '\\frac{3+y}{3-y}=C\\,e^{6x}', x: [-1.6, 1.6], y: [-7, 7], harf: 'C',
      l: [-1000, -50, -5, -1, -0.2, -0.02, 0, 0.02, 0.2, 1, 5, 50, 1000, 100000], i: 9,
      f: (k) => (x) => (3 * (k * Math.exp(6 * x) - 1)) / (k * Math.exp(6 * x) + 1), kop: (k) => (k < 0 ? -Math.log(-k) / 6 : null), s: [[-3, 'y=-3', 0], [3, 'y=3', null]],
      m: (k) => (k === 0 ? `Sol tarafın payı sıfır olmalı: ${mat('3+y=0')}, yani ${mat('y=-3')}.` : Math.abs(k) >= 1000 ? `${mat('C')} büyüdükçe eğri ${mat('y=3')} doğrusuna yaklaşır. ${mat('y=3')} olması için ${mat('C')} sonsuz olmalıydı, öyle bir sayı yok.` : k > 0 ? `${mat('C>0')}: eğri iki sabit çözümün <b>arasında</b> kalır, soldan ${mat('-3')}, sağdan ${mat('3')} doğrusuna yaklaşır.` : `${mat('C<0')}: eğri iki parçadır, biri ${mat('y=3')} üstünde, öteki ${mat('y=-3')} altında.`),
      son: () => `${mat('y=-3')}, ${mat('C=0')} ile çıkar. ${mat('y=3')} çıkmaz, cevaba <b>“ayrıca y = 3”</b> yazılır.`,
    },
    cos: {
      ad: "y′ + (y − 1)cos x = 0", d: "y'+(y-1)\\cos x=0", b: 'y-1', g: 'y=1+C\\,e^{-\\sin x}', x: [-6.5, 6.5], y: [-4, 6], harf: 'C',
      l: [-3, -2, -1, -0.5, -0.2, 0, 0.2, 0.5, 1, 2, 3], i: 8,
      f: (k) => (x) => 1 + k * Math.exp(-Math.sin(x)), s: [[1, 'y=1', 0]],
      m: (k) => (k === 0 ? `Üstel terim silindi, geriye ${mat('y=1')} kaldı. Bölerken dışladığımız çözüm formülün içindeymiş.` : `Eğri kesikli doğrunun ${k > 0 ? 'üstünde' : 'altında'}. ${mat('C')} değerini sıfıra götür.`),
      son: () => `${mat('y=1')}, ${mat('C=0')} ile çıkar. Ayrıca yazmaya <b>gerek yok</b>, yalnız ${mat('C=0')} serbest bırakılır.`,
    },
    kok: {
      ad: "y′ = √(1 − y²)", d: "y'=\\sqrt{1-y^2}", b: '\\sqrt{1-y^2}', g: 'y=\\sin(x+C)', x: [-5, 5], y: [-2, 2], harf: 'C',
      l: [-3, -2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2, 2.5, 3], i: 6,
      f: (k) => (x) => (Math.abs(x + k) <= Math.PI / 2 ? Math.sin(x + k) : NaN), s: [[1, 'y=1', null], [-1, 'y=-1', null]],
      m: (k) => `${mat('C')} eğriyi yalnız ${k > 0 ? 'sola' : k < 0 ? 'sağa' : 'sağa sola'} kaydırır, düzleştirmez. Çizilen parça ${mat('-\\frac{\\pi}{2}\\le x+C\\le\\frac{\\pi}{2}')} aralığıdır, çünkü kök yüzünden ${mat("y'\\ge0")} olmalı.`,
      son: () => `${mat('y=1')} ve ${mat('y=-1')} çıkmaz, ikisi de <b>ayrıca</b> yazılır.`,
    },
  };
  V.reg.kayipCozum = function (host) {
    const c = G.kart(host, 'C ile sabit çözüme ulaşılıyor mu?');
    let k = 'kare';
    let i = KY.kare.i;
    G.secim(c, 'Denklem', Object.entries(KY).map(([q, v]) => [q, v.ad]), 'kare', (v) => {
      k = v;
      i = KY[k].i;
      kur();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const sahne = G.sahne(sol, (W) => {
      const A = KY[k];
      const D = G.duzlem({ W, H: Math.round(Math.min(370, Math.max(270, W * 0.76))), x: A.x, y: A.y });
      const C = A.l[i];
      const parca = (q, cls) => {
        const p = A.kop ? A.kop(q) : null;
        if (p == null || p <= A.x[0] || p >= A.x[1]) return D.egri(A.f(q), cls);
        const e = (A.x[1] - A.x[0]) / 400;
        D.egri(A.f(q), cls, [A.x[0], p - e]);
        return D.egri(A.f(q), cls, [p + e, A.x[1]]);
      };
      A.l.forEach((q, j) => j % 2 === A.i % 2 && Math.abs(q) < 100 && parca(q, ''));
      A.s.forEach(([y]) => D.cizgi([[A.x[0], y], [A.x[1], y]], 'ayk'));
      parca(C, 'ana');
      A.s.forEach(([y, t]) => D.yazi(A.x[A.sagda ? 1 : 0], y, t.replace('-', '−').replace('=', ' = '), 'ayk', A.sagda ? -4 : 8, y < 0 ? 18 : -8, A.sagda ? 'end' : 'start'));
      return D.svg(`${A.ad} denkleminin çözümleri, C = ${say(C)}`);
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    let kC;
    function kur() {
      r.innerHTML = '';
      kC = G.kaydir(r, 'C =', { min: 0, max: KY[k].l.length - 1, step: 1, val: i, yaz: (v) => say(KY[k].l[v]) }, (v) => ((i = v), ciz()));
      ciz();
    }
    function ciz() {
      const A = KY[k];
      const C = A.l[i];
      sahne();
      const vur = A.s.find((q) => q[2] === C);
      ac.innerHTML =
        `<p>${mat(A.d)}. Ayırırken ${mat(A.b)} ile bölündü. Sıfır yapan değerler: ${A.s.map((q) => mat(q[1])).join(', ')}.</p>${matd(A.g)}` +
        `<p class="gr-hukum ${vur ? 'ok' : 'ara'}">${vur ? `C = ${say(C)}: sabit çözüm formülden çıktı` : `C = ${say(C)}: sabit çözüm değil`}</p><p>${A.m(C)}</p><p class="gr-not">Sonuç: ${A.son()}</p>`;
    }
    kur();
  };

  // ---------------------------------------------------------------- 5) yön alanı ve sürüklenen başlangıç noktası
  const yak = (v) => (Math.abs(v * 24 - Math.round(v * 24)) < 1e-9 ? '=' : '\\approx');
  const TUM = 'Çözüm her x için geçerli.';
  const arl = (a, b) => `Geçerli aralık: ${a === -Infinity ? mat(`x<${tsay(b)}`) : b === Infinity ? mat(`x>${tsay(a)}`) : mat(`${tsay(a)}<x<${tsay(b)}`)}.`;
  const YA = {
    sinus: {
      ad: "y′ = sin x / y", d: "y'=\\frac{\\sin x}{y}", x: [-7, 7], y: [-4.5, 4.5], p: [0, -2], f: (x, y) => Math.sin(x) / y,
      yas: (x, y) => (y === 0 ? `${mat('y_0=0')} paydayı sıfır yapar. Denklem burada eğim söyleyemez.` : ''),
      coz(x0, y0) {
        const C = y0 * y0 + 2 * Math.cos(x0);
        let [a, b] = [-Infinity, Infinity];
        if (C <= 2) {
          const t = Math.acos(C / 2);
          const n = Math.floor(x0 / (2 * Math.PI));
          [a, b] = [2 * Math.PI * n + t, 2 * Math.PI * (n + 1) - t];
        }
        const s = y0 < 0 ? '-' : '';
        return {
          a, b, y: (x) => Math.sign(y0) * Math.sqrt(C - 2 * Math.cos(x)),
          h: matd('y^2=C-2\\cos x') + matd(`C=${G.uslu(y0, 2)}+2\\cos${par(x0)}${x0 === 0 ? '=' : '\\approx'}${tsay(C)}`) + matd(`y=${s}\\sqrt{${tsay(C)}-2\\cos x}`),
          n: `<p>${mat('y_0')} ${y0 < 0 ? 'eksi, bu yüzden <b>eksi</b>' : 'artı, bu yüzden <b>artı</b>'} kök seçildi. Eğri ${mat('y=0')} doğrusunu geçemez.</p><p>${C > 2 ? TUM : `Kökün içi sıfır olunca çözüm biter. ${arl(a, b)}`}</p>`,
        };
      },
    },
    patla: {
      ad: "y′ = 2xy²", d: "y'=2xy^2", x: [-3.6, 3.6], y: [-4, 5], p: [0, 1], f: (x, y) => 2 * x * y * y, s: [0],
      yas: () => '',
      coz(x0, y0) {
        if (y0 === 0) return { a: -Infinity, b: Infinity, y: () => 0, h: matd('y=0'), n: `<p>${mat('y_0=0')}: bölerken kaybolan sabit çözümün üstündesin. ${mat('-\\frac1y=x^2+C')} burada yazılamaz, cevap doğrudan ${mat('y=0')}.</p>` };
        const C = -1 / y0 - x0 * x0;
        let [a, b] = [-Infinity, Infinity];
        if (C <= 1e-12) {
          const q = Math.sqrt(Math.max(0, -C));
          [a, b] = x0 > q ? [q, Infinity] : x0 < -q ? [-Infinity, -q] : [-q, q];
        }
        return {
          a, b, y: (x) => -1 / (x * x + C),
          h: matd('-\\frac1y=x^2+C') + matd(`C=-\\frac{1}{${tsay(y0)}}-${G.uslu(x0, 2)}${yak(C)}${tsay(C)}`) + matd(`y=-\\frac{1}{x^2${terim(C)}}`),
          n: `<p>${C > 1e-12 ? `Payda hiç sıfır olmaz. ${TUM}` : `Payda sıfır olunca eğri sonsuza kaçar. Yalnız ${mat('x_0')} değerini içeren parça bu problemin çözümüdür. ${arl(a, b)}`}</p>`,
        };
      },
    },
    hiper: {
      ad: "y′ = (x + 1)/(y − 1)", d: "y'=\\frac{x+1}{y-1}", x: [-5, 4], y: [-3.5, 5], p: [0, 3], f: (x, y) => (x + 1) / (y - 1), t: 1,
      yas: (x, y) => (y === 1 ? `${mat('y_0=1')} paydayı sıfır yapar. Denklem burada eğim söyleyemez.` : ''),
      coz(x0, y0) {
        const C = (y0 - 1) ** 2 - (x0 + 1) ** 2;
        const s = Math.sign(y0 - 1);
        let [a, b] = [-Infinity, Infinity];
        if (C <= 0) {
          const q = Math.sqrt(-C);
          [a, b] = x0 + 1 > 0 ? [-1 + q, Infinity] : [-Infinity, -1 - q];
        }
        return {
          a, b, y: (x) => 1 + s * Math.sqrt(Math.max(0, (x + 1) ** 2 + C)),
          h: matd('(y-1)^2-(x+1)^2=C') + matd(`C=${G.uslu(y0 - 1, 2)}-${G.uslu(x0 + 1, 2)}=${tsay(C)}`) + matd(`y=1${s < 0 ? '-' : '+'}\\sqrt{(x+1)^2${terim(C)}}`),
          n: `<p>${mat(`y_0-1${s < 0 ? '<' : '>'}0`)}, bu yüzden <b>${s < 0 ? 'eksi' : 'artı'}</b> kök. Eğri kesikli ${mat('y=1')} doğrusunun ${s < 0 ? 'altında' : 'üstünde'} kalır.</p><p>${C > 0 ? TUM : C === 0 ? `${mat('C=0')}: kök açılır, eğri bir doğru parçasıdır. ${mat('x=-1')} noktasında ${mat('y=1')} olur, payda sıfırdır. ${arl(a, b)}` : `Eğri ${mat('y=1')} doğrusuna dik iner ve orada biter. ${arl(a, b)}`}</p>`,
        };
      },
    },
    dalga: {
      ad: "y′ = −(y − 1)cos x", d: "y'=-(y-1)\\cos x", x: [-7, 7], y: [-4, 6], p: [0, 3], f: (x, y) => -(y - 1) * Math.cos(x), s: [1],
      yas: () => '',
      coz(x0, y0) {
        const C = (y0 - 1) * Math.exp(Math.sin(x0));
        return {
          a: -Infinity, b: Infinity, y: (x) => 1 + C * Math.exp(-Math.sin(x)),
          h: matd('y=1+C\\,e^{-\\sin x}') + matd(`C=(y_0-1)\\,e^{\\sin x_0}=${par(y0 - 1)}\\cdot e^{\\sin${par(x0)}}${x0 === 0 || y0 === 1 ? '=' : '\\approx'}${tsay(C)}`),
          n: y0 === 1 ? `<p>${mat('C=0')}: sabit çözüm ${mat('y=1')}. Bu kez formül onu da veriyor.</p><p>${TUM}</p>` : `<p>${mat(`y_0${y0 > 1 ? '>' : '<'}1`)} olduğundan ${mat(`C${y0 > 1 ? '>' : '<'}0`)}. Eğri ${mat('y=1')} doğrusunu geçemez, çünkü o da bir çözümdür ve bir noktadan yalnız bir çözüm geçer.</p><p>${TUM}</p>`,
        };
      },
    },
  };
  V.reg.yonAlani = function (host) {
    const c = G.kart(host, 'Başlangıç noktasını sürükle, çözüm eğrisini izle');
    let k = 'sinus';
    let [x0, y0] = YA.sinus.p;
    G.secim(c, 'Denklem', Object.entries(YA).map(([q, v]) => [q, v.ad]), k, (v) => {
      k = v;
      [x0, y0] = YA[k].p;
      ayar();
      ciz();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const kut = (W) => G.duzlem({ W, H: Math.round(Math.min(400, Math.max(290, W * 0.8))), x: YA[k].x, y: YA[k].y });
    const sinir = () => ({ x: [Math.ceil(YA[k].x[0] + 0.5), Math.floor(YA[k].x[1] - 0.5)], y: [Math.ceil(YA[k].y[0] + 0.4), Math.floor(YA[k].y[1] - 0.4)] });
    const git = (px, py, W) => {
      const D = kut(W);
      const S = sinir();
      const yv = (v, [a, b]) => Math.min(b, Math.max(a, Math.round(v * 2) / 2));
      const [a, b] = [yv(D.tx(px), S.x), yv(D.ty(py), S.y)];
      if (a === x0 && b === y0) return;
      [x0, y0] = [a, b];
      kx.set(x0);
      ky.set(y0);
      ciz();
    };
    const sahne = G.sahne(sol, (W) => {
      const A = YA[k];
      const D = kut(W);
      const N = Math.round(W / 34);
      const M = Math.round(D.sy(A.y[0]) / 30);
      for (let i = 0; i < N; i++)
        for (let j = 0; j < M; j++) {
          const x = A.x[0] + ((i + 0.5) / N) * (A.x[1] - A.x[0]);
          const y = A.y[0] + ((j + 0.5) / M) * (A.y[1] - A.y[0]);
          const m = A.f(x, y);
          D.teget(x, y, Math.max(-1e4, Math.min(1e4, m)) || 0, 'k3-yon', 9);
        }
      (A.s || []).forEach((y) => D.cizgi([[A.x[0], y], [A.x[1], y]], 'aile'));
      if (A.t) D.cizgi([[A.x[0], A.t], [A.x[1], A.t]], 'ayk');
      const uy = A.yas(x0, y0);
      if (!uy) {
        const s = A.coz(x0, y0);
        const e = 1e-6;
        // İki yarıyı uçlara doğru sıklaştır: dik biten eğriler tam çizilsin
        const cz = (uc, son) => {
          const L = [];
          for (let i = 0; i <= 240; i++) {
            const t = 1 - (1 - i / 240) ** 3;
            const x = x0 + (uc - x0) * t;
            const y = s.y(x);
            if (!isFinite(y) || Math.abs(y) > 60) break;
            L.push([x, y]);
          }
          D.cizgi(L, 'ana');
          if (son && uc > A.x[0] && uc < A.x[1]) D.cizgi([[uc, A.y[0]], [uc, A.y[1]]], 'k3-uc');
        };
        cz(Math.max(A.x[0], s.a + e), s.a > A.x[0]);
        cz(Math.min(A.x[1], s.b - e), s.b < A.x[1]);
      }
      const sag = D.sx(x0) > W * 0.6;
      const alt = D.sy(y0) < 50;
      D.nokta(x0, y0, uy ? 'kotu' : '').yazi(x0, y0, `(${say(x0)}; ${say(y0)})`, 'vur', sag ? -12 : 12, alt ? 22 : -12, sag ? 'end' : 'start');
      return D.svg(`${A.ad} denkleminin yön alanı ve (${say(x0)}; ${say(y0)}) noktasından geçen çözüm`);
    }, git);
    // Sürükleme: noktanın yakınından tutulunca sayfa kaymaz
    const st = sol.querySelector('.gr-sahne');
    st.classList.add('k3-sur');
    let tut = false;
    const yer = (e) => {
      const r = st.querySelector('svg').getBoundingClientRect();
      const W = +st.querySelector('svg').getAttribute('width');
      return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * W) / r.width, W];
    };
    const yakin = (e) => {
      const [px, py, W] = yer(e);
      const D = kut(W);
      return Math.hypot(px - D.sx(x0), py - D.sy(y0)) < 34;
    };
    st.addEventListener('touchstart', (e) => e.touches.length === 1 && yakin(e.touches[0]) && e.preventDefault(), { passive: false });
    st.addEventListener('pointerdown', (e) => {
      if (!yakin(e)) return;
      tut = true;
      try {
        st.setPointerCapture(e.pointerId);
      } catch (_) { /* yapay olaylarda yakalama yok */ }
    });
    st.addEventListener('pointermove', (e) => tut && git(...yer(e)));
    ['pointerup', 'pointercancel'].forEach((o) => st.addEventListener(o, () => (tut = false)));
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    let kx;
    let ky;
    function ayar() {
      const S = sinir();
      r.innerHTML = '';
      kx = G.kaydir(r, 'x₀ =', { min: S.x[0], max: S.x[1], step: 0.5, val: x0 }, (v) => ((x0 = v), ciz()));
      ky = G.kaydir(r, 'y₀ =', { min: S.y[0], max: S.y[1], step: 0.5, val: y0 }, (v) => ((y0 = v), ciz()));
    }
    function ciz() {
      sahne();
      const A = YA[k];
      const uy = A.yas(x0, y0);
      let h = `<p>${mat(A.d)}, \u2002 ${mat(`y(${tsay(x0)})=${tsay(y0)}`)}</p>`;
      if (uy) h += `<p class="gr-hukum kotu">Problem kurulamaz</p><p>${uy}</p>`;
      else {
        const s = A.coz(x0, y0);
        const m = A.f(x0, y0);
        h += `${s.h}<p class="gr-hukum ok">Tek çözüm eğrisi</p>${s.n}<p class="gr-not">Noktadaki eğim: ${mat(`f(x_0,y_0)${yak(m)}${tsay(m)}`)}. Eğri oradaki kısa çizgiye teğettir.</p>`;
      }
      ac.innerHTML = h;
    }
    ayar();
    ciz();
  };
})();

/* Konu 4 arayüzleri: olcekIsin, homojenMi, vOynat, teleskop, otele */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas, par } = G;
  // "\( ... \)" parçalarını formüle çevir
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));
  const kis = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------------------------------------------------------------- 1) ışın üzerinde eğim
  // f: eğim. on: t'li yazım (x = t, y = vt). son: t'ler sadeleştikten sonra kalan
  const OI = {
    a: { ad: 'y′ = (x + y)/(x − y)', d: "y'=\\frac{x+y}{x-y}", h: 1, f: (x, y) => (x + y) / (x - y),
      on: (v) => `\\frac{t${terim(v, 't')}}{t${terim(-v, 't')}}`, son: (v) => `\\frac{t\\,(1${terim(v)})}{t\\,(1${terim(-v)})}` },
    b: { ad: 'y′ = (x² − y²)/(2xy)', d: "y'=\\frac{x^2-y^2}{2xy}", h: 1, f: (x, y) => (x * x - y * y) / (2 * x * y),
      on: (v) => `\\frac{t^2${terim(-v * v, 't^2')}}{2\\cdot t\\cdot ${par(v)}\\,t}`, son: (v) => `\\frac{t^2\\,(1${terim(-v * v)})}{t^2\\,(${tsay(2 * v)})}` },
    c: { ad: 'y′ = y/x − cos(y/x)', d: "y'=\\frac yx-\\cos\\frac yx", h: 1, f: (x, y) => y / x - Math.cos(y / x),
      on: (v) => `\\frac{${bas(terim(v, 't'))}}{t}-\\cos\\frac{${bas(terim(v, 't'))}}{t}`, son: (v) => `${tsay(v)}-\\cos${par(v)}` },
    d: { ad: 'y′ = (x² − y²)/y', d: "y'=\\frac{x^2-y^2}{y}", h: 0, f: (x, y) => (x * x - y * y) / y,
      on: (v) => `\\frac{t^2${terim(-v * v, 't^2')}}{${bas(terim(v, 't'))}}`, son: (v) => `t\\cdot ${par((1 - v * v) / v)}`, n: 'Pay 2., payda 1. dereceden. Bir \\(t\\) artıyor, bu yüzden uzaklaştıkça eğim büyüyor.' },
    e: { ad: 'y′ = x + y', d: "y'=x+y", h: 0, f: (x, y) => x + y,
      on: (v) => `t${terim(v, 't')}`, son: (v) => `t\\cdot ${par(1 + v)}`, n: '\\(x+y\\) homojen bir fonksiyon, ama derecesi 1. Dışarıda bir \\(t\\) kalıyor, denklem homojen değil.' },
    f: { ad: 'y′ = (x − y + 2)/(x + y − 2)', d: "y'=\\frac{x-y+2}{x+y-2}", h: 0, f: (x, y) => (x - y + 2) / (x + y - 2),
      on: (v) => `\\frac{t${terim(-v, 't')}+2}{t${terim(v, 't')}-2}`, son: (v) => `\\frac{${bas(terim(1 - v, 't') + '+2')}}{${bas(terim(1 + v, 't') + '-2')}}`, n: 'Sabitler (+2 ve −2) yüzünden \\(t\\) sadeleşemiyor.' },
  };
  V.reg.olcekIsin = function (host) {
    const c = G.kart(host, 'Işın üzerinde yürü: eğim değişiyor mu?');
    let k = 'a';
    let v = 0.5;
    let t = 1;
    G.secim(c, 'Denklem', Object.entries(OI).map(([q, o]) => [q, o.ad]), k, (q) => ((k = q), ciz()));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const T = [0.5, 1, 1.5, 2, 2.5, 3];
    const sahne = G.sahne(sol, (W) => {
      const D = G.duzlem({ W, H: Math.round(kis(W * 0.8, 270, 400)), x: [-0.4, 3.9], y: [-3.4, 3.4] });
      const O = OI[k];
      for (let q = -1; q <= 1; q += 0.5) if (q !== v) D.cizgi([[0, 0], [3.6, 3.6 * q]]);
      D.cizgi([[0, 0], [3.6, 3.6 * v]], 'ana');
      T.forEach((s) => {
        const m = O.f(s, v * s);
        if (Math.abs(s - t) > 1e-9) D.teget(s, v * s, isFinite(m) ? kis(m, -1e6, 1e6) : 1e9, 'k4-sol', 17);
      });
      const m = O.f(t, v * t);
      if (!isNaN(m)) D.teget(t, v * t, isFinite(m) ? kis(m, -1e6, 1e6) : 1e9, '', 30);
      const asagi = v < 0;
      D.nokta(t, v * t).yazi(t, v * t, `(${say(t)}; ${say(v * t)})`, 'vur', 6, asagi ? 34 : -28, t > 2.4 ? 'end' : 'start');
      return D.svg(`${O.ad} denkleminde y = ${say(v)}x ışını üzerindeki eğimler`);
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    G.kaydir(r, 'ışın: y/x =', { min: -1, max: 1, step: 0.25, val: v }, (q) => ((v = q), ciz()));
    G.kaydir(r, 'büyütme: t =', { min: 0.5, max: 3, step: 0.25, val: t }, (q) => ((t = q), ciz()));
    function ciz() {
      sahne();
      const O = OI[k];
      const m = O.f(t, v * t);
      const y = bas(terim(v, 't'));
      let h = `<p>${mat(O.d)}</p><p>Nokta ${mat(`x=t,\\ y=${y}`)}. Eğim:</p>`;
      if (!isFinite(m)) {
        h += `<p class="gr-hukum ara">Burada payda sıfır</p><p>${k === 'f' ? 'Bu noktada eğim hesaplanamıyor. ' + mat('t') + ' değerini değiştir.' : O.h ? 'Bu ışının <b>her</b> noktasında payda sıfır. Yani durum yine ışın boyunca aynı. Başka bir ışın seç.' : 'Bu ışında payda hep sıfır. Başka bir ışın seç.'}</p>`;
        ac.innerHTML = h;
        return;
      }
      h += matd(O.on(v)) + matd('=' + O.son(v) + (k === 'c' || !O.h ? '' : `=${tsay(m)}`));
      const say3 = T.map((s) => [s, O.f(s, v * s)]);
      h += `<div class="k4-tablo"><table><tr><th>${mat('t')}</th>${say3.map(([s]) => `<td class="${s === t ? 'on' : ''}">${say(s, 1)}</td>`).join('')}</tr><tr><th>eğim</th>${say3.map(([s, q]) => `<td class="${s === t ? 'on' : ''}">${isFinite(q) ? say(q) : '–'}</td>`).join('')}</tr></table></div>`;
      const sabit = say3.every(([, q]) => isFinite(q) && Math.abs(q - say3[0][1]) < 1e-9);
      if (O.h) h += `<p class="gr-hukum ok">Eğim hep ${say(m)}: homojen</p><p>${k === 'c' ? mat('t') + ' kesrin içinde sadeleşti.' : 'Üstteki ve alttaki ' + mat('t') + ' sadeleşti.'} Eğimi yalnız ${mat(`\\frac yx=${tsay(v)}`)} oranı belirliyor. Işını değiştirirsen eğim değişir, ${mat('t')} değerini değiştirirsen değişmez.</p>`;
      else if (sabit) h += `<p class="gr-hukum ara">Bu ışında eğim sabit çıktı, ama yanılma</p><p>Homojen olması için <b>her</b> ışında sabit kalmalı. ${mat('\\frac yx')} değerini değiştir ve yeniden bak.</p>`;
      else h += `<p class="gr-hukum kotu">Eğim t ile değişiyor: homojen değil</p><p>${met(O.n)}</p>`;
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 2) türü tanı
  // Parça: [tex, derece]. derece null: işaret, rozet yok; 'x' homojenliği bozan parça
  const TUR = { hom: 'Homojen', kes: 'Sabitli, doğrular kesişiyor', par: 'Sabitli, doğrular paralel', hic: 'Hiçbiri' };
  const HM = [
    { ad: "y′ = (x + y)/(x − y)", t: [['x', 1], ['+', null], ['y', 1], ['\\Big/', null], ['x', 1], ['-', null], ['y', 1]], c: 'hom', n: 'Üstte ve altta bütün terimler 1. dereceden. Bölümün derecesi \\(1-1=0\\).', i: '\\(y=vx\\)' },
    { ad: "(x² + y²)dx − 2xy dy = 0", t: [['x^2', 2], ['+', null], ['y^2', 2], ['\\ \\big|\\ ', null], ['2xy', 2]], c: 'hom', n: '\\(M=x^2+y^2\\) ve \\(N=-2xy\\), ikisi de 2. dereceden.', i: '\\(y=vx\\)' },
    { ad: "(x² − y²)dx − y dy = 0", t: [['x^2', 2], ['-', null], ['y^2', 2], ['\\ \\big|\\ ', null], ['y', 1]], c: 'hic', n: '\\(M\\) 2. dereceden, \\(N\\) 1. dereceden. Dereceler eşit değil. Kare olduğu için doğru denklemi de değil.' },
    { ad: "x y′ = y − x e^(y/x)", t: [['x', 1], ["y'", null], ['=', null], ['y', 1], ['-', null], ['x\\,e^{y/x}', 1]], c: 'hom', n: '\\(e^{y/x}\\) içi 0. dereceden, bu yüzden \\(x\\,e^{y/x}\\) 1. dereceden. \\(x\\)\'e bölünce yalnız \\(\\frac yx\\) kalır.', i: '\\(y=vx\\)' },
    { ad: "y′ = (x − y + 2)/(x + y − 2)", t: [['x', 1], ['-', null], ['y', 1], ['+', null], ['2', 0], ['\\Big/', null], ['x', 1], ['+', null], ['y', 1], ['-', null], ['2', 0]], c: 'kes', n: 'Sabitler bozuyor. \\(a_1b_2-a_2b_1=1\\cdot1-1\\cdot(-1)=2\\neq0\\): doğrular kesişir.', i: '\\(x=X+h,\\ y=Y+k\\)' },
    { ad: "y′ = (x − 2y + 2)/(−2x + 4y − 3)", t: [['x', 1], ['-', null], ['2y', 1], ['+', null], ['2', 0], ['\\Big/', null], ['-2x', 1], ['+', null], ['4y', 1], ['-', null], ['3', 0]], c: 'par', n: '\\(1\\cdot4-(-2)\\cdot(-2)=0\\): doğrular paralel. Payda \\(-2(x-2y)-3\\).', i: '\\(u=x-2y\\)' },
    { ad: "y′ = x² + y", t: [["y'", null], ['=', null], ['x^2', 2], ['+', null], ['y', 1]], c: 'hic', n: 'Terimlerin dereceleri 2 ve 1, farklı. Doğruların oranı da değil.' },
    { ad: "x y′ = y(1 + ln y − ln x)", t: [['x', 1], ["y'", null], ['=', null], ['y', 1], ['\\big(1+\\ln y-\\ln x\\big)', 0]], c: 'hom', n: '\\(\\ln y-\\ln x=\\ln\\frac yx\\), 0. dereceden. Geriye \\(\\frac yx\\big(1+\\ln\\frac yx\\big)\\) kalır.', i: '\\(y=vx\\)' },
    { ad: "(3x − 4y − 3)y′ = y − x + 1", t: [['3x', 1], ['-', null], ['4y', 1], ['-', null], ['3', 0], ['\\ \\big|\\ ', null], ['y', 1], ['-', null], ['x', 1], ['+', null], ['1', 0]], c: 'kes', n: '\\(y\'=\\frac{-x+y+1}{3x-4y-3}\\). \\((-1)(-4)-3\\cdot1=1\\neq0\\): doğrular kesişir.', i: '\\(x=X+1,\\ y=Y\\)' },
    { ad: "y′ = y/x + sin x", t: [["y'", null], ['=', null], ['\\frac yx', 0], ['+', null], ['\\sin x', 'x']], c: 'hic', n: '\\(\\sin x\\) içinde \\(x\\) tek başına. \\(\\sin(tx)\\) içinden \\(t\\) çıkmaz, derecesi yoktur.' },
    { ad: "(x − y + 2)dx + (2x − 2y − 2)dy = 0", t: [['x', 1], ['-', null], ['y', 1], ['+', null], ['2', 0], ['\\ \\big|\\ ', null], ['2x', 1], ['-', null], ['2y', 1], ['-', null], ['2', 0]], c: 'par', n: '\\(2x-2y=2(x-y)\\). \\(1\\cdot(-2)-2\\cdot(-1)=0\\): doğrular paralel.', i: '\\(u=x-y\\)' },
    { ad: "x y y′ = y² − x√(x² + y²)", t: [['xy', 2], ["y'", null], ['=', null], ['y^2', 2], ['-', null], ['x\\sqrt{x^2+y^2}', 2]], c: 'hom', n: 'Karekök dereceyi ikiye böler: \\(\\sqrt{x^2+y^2}\\) 1. derece, \\(x\\) ile çarpılınca 2. derece. Bütün terimler 2. dereceden.', i: '\\(y=vx\\)' },
    { ad: "y′ = 2(y + 2)²/(x + y − 1)²", t: [['(', null], ['y', 1], ['+', null], ['2', 0], [')^2', null], ['\\Big/', null], ['(', null], ['x', 1], ['+', null], ['y', 1], ['-', null], ['1', 0], [')^2', null]], c: 'kes', n: 'İki doğrunun oranının karesi. \\(0\\cdot1-1\\cdot1=-1\\neq0\\): doğrular kesişir.', i: '\\(x=X+3,\\ y=Y-2\\)' },
  ];
  V.reg.homojenMi = function (host) {
    const c = G.kart(host, 'Hangi tür?');
    let i = 0;
    let ver = null;
    const dogru = new Set();
    const gor = new Set();
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    HM.forEach((d, j) => s.append(new Option(`${j + 1}. ${d.ad}`, j)));
    ust.append(s);
    G.dugme(ust, 'Sıradaki denklem', () => sec((i + 1) % HM.length));
    const den = el('div', 'k1-den k4-den');
    const soru = el('div');
    c.append(ust, den, soru);
    s.onchange = () => sec(+s.value);
    function sec(j) {
      i = j;
      s.value = j;
      ver = null;
      ciz();
    }
    function ciz() {
      const D = HM[i];
      den.innerHTML = D.t
        .map(([t, d]) => {
          if (d === null || ver === null) return `<span class="k4-p">${mat(t)}</span>`;
          const der = D.t.map((q) => q[1]).filter((q) => q !== null);
          const kot = d === 'x' || (D.c === 'hic' ? !der.includes('x') && d === Math.min(...der) : D.c !== 'hom' && d === 0);
          return `<span class="k4-p ${kot ? 'boz' : 'iyi'}">${mat(t)}<small>${d === 'x' ? 'yok' : d + '. der.'}</small></span>`;
        })
        .join('');
      soru.innerHTML = '';
      soru.append(el('p', 'k1-soru', 'Bu denklem hangi türden?'));
      const r = el('div', 'k1-sec');
      Object.entries(TUR).forEach(([q, ad]) => {
        const b = G.dugme(r, ad, () => {
          ver = q;
          gor.add(i);
          if (q === D.c) dogru.add(i);
          ciz();
          soru.querySelector('.viz-btn.primary').focus({ preventScroll: true });
        }, ver === null ? 'primary-soft' : q === D.c ? 'dogru' : q === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      soru.append(r);
      const ac = G.canli();
      soru.append(ac);
      if (ver === null) {
        ac.innerHTML = '<p class="gr-not">Önce sabit terim var mı diye bak, sonra terimlerin derecelerini say. Seçince dereceler denklemin altına yazılır.</p>';
        return;
      }
      const ok = ver === D.c;
      ac.innerHTML =
        `<p class="gr-hukum ${ok ? 'ok' : 'kotu'}">${ok ? 'Doğru' : 'Değil. Doğrusu: ' + TUR[D.c]}</p><p>${met(D.n)}</p>` +
        (D.i ? `<p>İlk hamle: ${met(D.i)}</p>` : '<p>Bu konunun yöntemi burada işlemez.</p>') +
        `<p class="gr-not">Doğru bilinen: ${dogru.size}, bakılan: ${gor.size} / ${HM.length}</p>`;
      G.dugme(soru, 'Sıradaki denklem', () => {
        sec((i + 1) % HM.length);
        soru.querySelector('.k1-sec button').focus({ preventScroll: true });
      }, 'primary');
    }
    ciz();
  };

  // ---------------------------------------------------------------- 3) çözüm oynatıcısı
  // Renkler: @v v'li, @x x'li parça (KaTeX \textcolor adı CSS'te temaya çevrilir)
  const ren = (s) => s.replace(/@v\{([^@]*?)\}@/g, '\\textcolor{blue}{$1}').replace(/@x\{([^@]*?)\}@/g, '\\textcolor{orange}{$1}');
  const VO = [
    { ad: 'y′ = (x + y)/(x − y)', k: [
      ["y'=\\frac{x+y}{x-y}", 'Pay ve payda 1. dereceden, bölüm 0. dereceden. <b>Homojen</b>, öyleyse \\(y=vx\\).', 'tür'],
      ["@v{v}@+@x{x}@\\frac{dv}{dx}=\\frac{x+vx}{x-vx}", "\\(y\\) yerine \\(vx\\), \\(y'\\) yerine çarpım kuralından gelen \\(v+x\\frac{dv}{dx}\\) yazıldı.", 'yerine yaz'],
      ["@v{v}@+@x{x}@\\frac{dv}{dx}=@v{\\frac{1+v}{1-v}}@", 'Üstteki ve alttaki \\(x\\) sadeleşti. Sağda yalnız \\(v\\) kaldı. Denklem homojen olduğu için bu <b>her zaman</b> olur.', 'sadeleştir'],
      ["@x{x}@\\frac{dv}{dx}=@v{\\frac{1+v}{1-v}-v}@=@v{\\frac{1+v^2}{1-v}}@", '\\(v\\) sağa geçti. Pay: \\(1+v-v(1-v)=1+v^2\\).', 'v geçir'],
      ["@v{\\frac{1-v}{1+v^2}\\,dv}@=@x{\\frac{dx}{x}}@", 'Kesir ters dönüp sola geçti. Solda yalnız \\(v\\), sağda yalnız \\(x\\): <b>ayrıldı</b>.', 'ayır'],
      ["@v{\\arctan v-\\tfrac12\\ln(1+v^2)}@=@x{\\ln|x|}@+C", 'Kesir ikiye bölündü: \\(\\frac{1}{1+v^2}\\) ve \\(\\frac{v}{1+v^2}\\). Sabit bu satırda yazılır.', 'integral'],
      ["\\arctan\\frac yx-\\tfrac12\\ln\\Big(1+\\frac{y^2}{x^2}\\Big)=\\ln|x|+C", '\\(v=\\frac yx\\) ile geri dönüldü. Sonuçta \\(v\\) kalmadı.', 'geri dön'],
    ] },
    { ad: 'x y′ = y − x e^(y/x)', k: [
      ["x\\,y'=y-x\\,e^{y/x}", '\\(x\\)\'e bölünce \\(y\'=\\frac yx-e^{y/x}\\): yalnız \\(\\frac yx\\) var. <b>Homojen.</b>', 'tür'],
      ["@v{v}@+@x{x}@\\frac{dv}{dx}=@v{v-e^{v}}@", '\\(y=vx\\), \\(y\'=v+x\\frac{dv}{dx}\\) ve \\(\\frac yx=v\\) yazıldı.', 'yerine yaz'],
      ["@x{x}@\\frac{dv}{dx}=@v{-e^{v}}@", 'İki taraftaki \\(v\\) sadeleşti. Sağ tarafta ayrıca bir \\(\\frac yx\\) varsa hep böyle olur.', 'v geçir'],
      ["@v{-e^{-v}\\,dv}@=@x{\\frac{dx}{x}}@", '\\(\\frac{1}{e^v}=e^{-v}\\). Eksi sola alındı.', 'ayır'],
      ["@v{e^{-v}}@=@x{\\ln|x|}@+C", '\\(\\int e^{-v}dv=-e^{-v}\\). Öndeki eksi ile birlikte artı oldu.', 'integral'],
      ["e^{-y/x}=\\ln|x|+C", '\\(v=\\frac yx\\) yazıldı. 2025 vizesinin 2. sorusu bu.', 'geri dön'],
    ] },
    { ad: '(x² − y²)dx − 2xy dy = 0', k: [
      ["(x^2-y^2)\\,dx-2xy\\,dy=0", '\\(M\\) ve \\(N\\) ikisi de 2. dereceden. <b>Homojen.</b>', 'tür'],
      ["\\frac{dy}{dx}=\\frac{x^2-y^2}{2xy}", "Önce \\(y'\\) yalnız bırakılır. \\(-2xy\\,dy\\) karşıya geçince artı oldu.", "y' çek"],
      ["@v{v}@+@x{x}@\\frac{dv}{dx}=\\frac{x^2-v^2x^2}{2x\\cdot vx}=@v{\\frac{1-v^2}{2v}}@", '\\(y=vx\\) yazıldı, \\(x^2\\)\'ler sadeleşti.', 'yerine yaz'],
      ["@x{x}@\\frac{dv}{dx}=@v{\\frac{1-v^2}{2v}-v}@=@v{\\frac{1-3v^2}{2v}}@", '\\(v=\\frac{2v^2}{2v}\\) diye yazılıp çıkarıldı.', 'v geçir'],
      ["@v{\\frac{2v}{1-3v^2}\\,dv}@=@x{\\frac{dx}{x}}@", 'Ayrıldı. Kenara not: \\(1-3v^2=0\\) ise bölme yapılamaz, \\(y=\\pm\\frac{x}{\\sqrt3}\\) ayrıca denenir.', 'ayır'],
      ["@v{-\\tfrac13\\ln|1-3v^2|}@=@x{\\ln|x|}@+C_1", 'Alt tarafın türevi \\(-6v\\), üstte ise \\(2v\\) var. Bu yüzden önüne \\(-\\frac13\\) geldi.', 'integral'],
      ["1-3v^2=\\frac{C}{x^3}", '\\(-3\\) ile çarpıldı, \\(-3\\ln|x|=\\ln|x|^{-3}\\) yazıldı, logaritma açıldı.', 'ln aç'],
      ["x^3-3xy^2=C", '\\(v=\\frac yx\\) yazılıp \\(x^3\\) ile çarpıldı. \\(y=\\pm\\frac{x}{\\sqrt3}\\) doğruları \\(C=0\\) ile çıkıyor, kayıp yok.', 'geri dön'],
    ] },
    { ad: 'y′ = (x − y + 2)/(x + y − 2)  (kesişen)', k: [
      ["\\frac{dy}{dx}=\\frac{x-y+2}{x+y-2}", 'Sabitler var, homojen değil. \\(1\\cdot1-1\\cdot(-1)=2\\neq0\\): doğrular <b>kesişir</b>.', 'tür'],
      ["\\begin{aligned}&x-y+2=0\\\\&x+y-2=0\\end{aligned}\\ \\Rightarrow\\ (h,k)=(0,2)", 'İki denklem toplanır: \\(2x=0\\). Sonra \\(y=2\\).', 'kesim noktası'],
      ["x=X,\\ y=Y+2:\\quad\\frac{dY}{dX}=\\frac{X-Y}{X+Y}", 'Pay: \\(X-(Y+2)+2=X-Y\\). Payda: \\(X+(Y+2)-2=X+Y\\). Sabitler gitti, <b>homojen</b> oldu.', 'kaydır'],
      ["@v{v}@+@x{X}@\\frac{dv}{dX}=@v{\\frac{1-v}{1+v}}@", '\\(Y=vX\\) yazıldı, \\(X\\)\'ler sadeleşti.', 'yerine yaz'],
      ["@v{\\frac{1+v}{v^2+2v-1}\\,dv}@=@x{-\\frac{dX}{X}}@", '\\(v\\) geçirildi: \\(X\\frac{dv}{dX}=-\\frac{v^2+2v-1}{1+v}\\). Sonra ayrıldı.', 'ayır'],
      ["@v{\\tfrac12\\ln|v^2+2v-1|}@=@x{-\\ln|X|}@+\\tfrac12\\ln|C|", 'Paydanın türevi \\(2(1+v)\\), pay \\(1+v\\): önüne \\(\\frac12\\) gelir.', 'integral'],
      ["Y^2+2XY-X^2=C", '\\(2\\) ile çarpıldı, \\(v=\\frac YX\\) yazıldı, \\(X^2\\) ile çarpıldı. Daha bitmedi: harfler hâlâ büyük.', '1. geri dönüş'],
      ["(y-2)^2+2x(y-2)-x^2=C", '\\(X=x\\), \\(Y=y-2\\) yazıldı. Kaydırma yaptıysan <b>iki kez</b> geri dönersin.', '2. geri dönüş'],
    ] },
    { ad: 'y′ = (x − 2y + 2)/(−2x + 4y − 3)  (paralel)', k: [
      ["\\frac{dy}{dx}=\\frac{x-2y+2}{-2x+4y-3}", '\\(1\\cdot4-(-2)(-2)=0\\): doğrular <b>paralel</b>, kesim noktası yok. Kaydırma işlemez.', 'tür'],
      ["\\frac{dy}{dx}=\\frac{(x-2y)+2}{-2\\,(x-2y)-3}", 'Pay da payda da aynı paketi içeriyor: \\(x-2y\\).', 'paketi gör'],
      ["@v{u}@=x-2y,\\qquad\\frac{du}{dx}=1-2\\frac{dy}{dx}", 'Pakete \\(u\\) adı verildi ve \\(x\\)\'e göre türevi alındı.', 'u seç'],
      ["\\frac{du}{dx}=1+@v{\\frac{2(u+2)}{2u+3}}@=@v{\\frac{4u+7}{2u+3}}@", "\\(y'\\) yerine \\(-\\frac{u+2}{2u+3}\\) yazıldı. Sağda yalnız \\(u\\) var.", 'yerine yaz'],
      ["@v{\\frac{2u+3}{4u+7}\\,du}@=@x{dx}@", 'Ayrıldı. Sağda \\(\\frac{dx}{x}\\) değil, yalın \\(dx\\) var.', 'ayır'],
      ["@v{\\tfrac12\\Big[u-\\tfrac14\\ln|4u+7|\\Big]}@=@x{x}@+C", '\\(2u+3=\\frac12(4u+7)-\\frac12\\) yazılıp kesir bölündü.', 'integral'],
      ["\\tfrac12\\Big[x-2y-\\tfrac14\\ln|4x-8y+7|\\Big]=x+C", '\\(u=x-2y\\) yazıldı. 02.08.2015 sınavının 4. sorusu bu.', 'geri dön'],
    ] },
  ];
  V.reg.vOynat = function (host) {
    const ust = el('div', 'k1-ust k4-sec');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    VO.forEach((d, j) => s.append(new Option(`${j + 1}. ${d.ad}`, j)));
    ust.append(s);
    host.append(ust);
    const P = new V.Player(host, {
      speed: 1,
      stageClass: 'k4-sayfa',
      legend: [['k4-lv', "v'li (ya da u'lu) taraf"], ['k4-lx', "x'li taraf"]],
      render(f, sure, O) {
        O.stage.innerHTML = f.L.map(([t, , ad], j) => `<div class="k4-sat ${j === f.i ? 'on' : ''}"><span class="k4-no">${j + 1}. ${ad}</span><div class="k4-fo">${matd(ren(t))}</div></div>`).join('');
        const son = O.stage.lastElementChild;
        if (sure && son.animate) son.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: sure, easing: 'ease-out' });
      },
    });
    P.card.setAttribute('aria-label', 'Homojen denklem çözümü, adım adım. Sağ ve sol ok tuşları adımı değiştirir.');
    const yukle = () => {
      const D = VO[+s.value];
      P.load(D.k.map((q, i) => ({ i, L: D.k.slice(0, i + 1), msg: `<b>${i + 1}. ${q[2]}.</b> ${met(q[1])}` })));
    };
    s.onchange = yukle;
    yukle();
  };

  // ---------------------------------------------------------------- 4) teleskop aynası
  // X(y): aynanın x'i, d(y): dX/dy, en: |y| üst sınırı
  const AY = {
    par: { ad: 'Parabol', X: (y, C) => (y * y - C * C) / (2 * C), d: (y, C) => y / C, en: () => 9 },
    cem: { ad: 'Çember yayı', X: (y, C) => C / 2 - Math.sqrt(C * C - y * y), d: (y, C) => y / Math.sqrt(C * C - y * y), en: (C) => C * 0.97 },
    duz: { ad: 'Düz ayna', X: (y, C) => -C / 2 + y * 0.5, d: () => 0.5, en: () => 9 },
  };
  V.reg.teleskop = function (host) {
    const c = G.kart(host, 'Işını gönder: orijinden geçiyor mu?');
    let k = 'par';
    let C = 1.5;
    let y0 = 1.25;
    let cok = false;
    G.secim(c, 'Aynanın biçimi', Object.entries(AY).map(([q, o]) => [q, o.ad]), k, (q) => ((k = q), ciz()));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    // Yansıma: gelen yön (-1, 0), teğet doğrultusu (d, 1). r = 2(g·t)t - g
    const yansi = (y) => {
      const A = AY[k];
      const x = A.X(y, C);
      const m = A.d(y, C);
      const L = Math.hypot(m, 1);
      const [tx, ty] = [m / L, 1 / L];
      const s = -tx;
      const [rx, ry] = [2 * s * tx + 1, 2 * s * ty];
      const kes = Math.abs(ry) < 1e-9 ? null : x - (y * rx) / ry; // y = 0 doğrusunu kestiği yer
      const ileri = Math.abs(ry) < 1e-9 ? false : -y / ry > 0;
      return { x, tx, ty, rx, ry, kes, ileri };
    };
    const Xa = [-2, 5];
    const Ya = [-2.4, 2.4];
    const sahne = G.sahne(sol, (W) => {
      const H = Math.round(((W - 36) * (Ya[1] - Ya[0])) / (Xa[1] - Xa[0]) + 34);
      const D = G.duzlem({ W, H, x: Xa, y: Ya, xadim: W < 420 ? 2 : 1, yadim: 1 });
      const A = AY[k];
      const u = Math.min(2.3, A.en(C));
      const N = [];
      for (let i = 0; i <= 80; i++) {
        const y = -u + (2 * u * i) / 80;
        N.push([A.X(y, C), y]);
      }
      const ok = (x1, y1, x2, y2, cls, p) => {
        D.cizgi([[x1, y1], [x2, y2]], cls);
        const [mx, my] = [x1 + (x2 - x1) * p, y1 + (y2 - y1) * p];
        const a = Math.atan2(y2 - y1, x2 - x1);
        D.cizgi([[mx - 0.2 * Math.cos(a - 0.45), my - 0.2 * Math.sin(a - 0.45)], [mx, my], [mx - 0.2 * Math.cos(a + 0.45), my - 0.2 * Math.sin(a + 0.45)]], cls);
      };
      const isin = (y, ince) => {
        const R = yansi(y);
        ok(4.9, y, R.x, y, 'k4-gel ' + ince, 0.45);
        const son = R.ileri && Math.abs(R.kes) < 40 ? [R.kes, 0] : [R.x + 9 * R.rx, y + 9 * R.ry];
        const uz = R.ileri && Math.abs(R.kes) < 40 ? 1.25 : 1; // ekseni biraz geçsin
        const bx = R.x + (son[0] - R.x) * uz;
        const by = y + (son[1] - y) * uz;
        const boy = Math.hypot(bx - R.x, by - y);
        ok(R.x, y, bx, by, 'k4-yan ' + ince, Math.min(0.45, 1.2 / boy));
        return R;
      };
      if (cok) [-2, -1.6, -1.2, -0.8, -0.4, 0.4, 0.8, 1.2, 1.6, 2].filter((y) => Math.abs(y) <= u).forEach((y) => isin(y, 'ince'));
      D.cizgi(N, 'ana');
      const vur = Math.abs(y0) <= u;
      if (!cok && vur) {
        const R = isin(y0, '');
        D.cizgi([[R.x - 1.5 * R.tx, y0 - 1.5 * R.ty], [R.x + 1.5 * R.tx, y0 + 1.5 * R.ty]], 'k4-teg');
        if (Math.abs(y0) > 0.4) {
          const yay = (a, b, r) => {
            const L = [];
            for (let i = 0; i <= 20; i++) L.push([R.x + r * Math.cos(a + ((b - a) * i) / 20), y0 + r * Math.sin(a + ((b - a) * i) / 20)]);
            D.cizgi(L, 'k4-yay');
            const o = (a + b) / 2;
            D.yazi(R.x + (r + 0.2) * Math.cos(o), y0 + (r + 0.2) * Math.sin(o), 'θ', '', 0, 5, 'middle');
          };
          const to = Math.atan2(R.ty, R.tx); // teğetin açısı, 0 ile π arası
          const a = to <= Math.PI / 2 ? to : to - Math.PI; // ışınla yaptığı dar açı
          const b = a > 0 ? a - Math.PI : a + Math.PI; // teğetin öteki ucu
          yay(0, a, 0.42);
          yay(b, b + a, 0.42);
        }
        D.nokta(R.x, y0).yazi(R.x, y0, 'P', '', y0 < 0 && k !== 'duz' ? 4 : -12, y0 > 0 ? -8 : k === 'duz' ? 18 : 27, y0 < 0 && k !== 'duz' ? 'middle' : 'end');
      }
      if (!cok && !vur) ok(4.9, y0, -1.9, y0, 'k4-gel', 0.4);
      D.nokta(0, 0, 'ok');
      return D.svg(`${A.ad}: gelen ışınlar ve yansımaları`);
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const ky = G.kaydir(r, 'ışının yüksekliği y =', { min: -2, max: 2, step: 0.25, val: y0 }, (q) => ((y0 = q), ciz()));
    G.kaydir(r, 'aynanın sabiti C =', { min: 0.5, max: 2.5, step: 0.25, val: C }, (q) => ((C = q), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    const bt = G.dugme(r2, '', () => {
      cok = !cok;
      ciz();
    }, 'primary-soft');
    function ciz() {
      bt.textContent = cok ? 'Tek ışına dön' : 'Bütün ışınları gönder';
      ky.goster(!cok);
      sahne();
      const u = Math.min(2.3, AY[k].en(C));
      let h = '';
      if (k === 'par') h += `<p>Ayna: ${mat(`y^2=2Cx+C^2`)}, ${mat(`C=${tsay(C)}`)} için</p>${matd(`y^2=${bas(terim(2 * C, 'x'))}+${tsay(C * C)}`)}`;
      else if (k === 'cem') h += `<p>Ayna: yarıçapı ${mat(tsay(C))} olan bir çember yayı. Tepe noktası paraboldekiyle aynı yerde.</p>`;
      else h += '<p>Ayna: eğimi 2 olan düz bir doğru. Eğimi hiçbir noktada değişmiyor.</p>';
      if (cok) {
        const L = [0.4, 0.8, 1.2, 1.6, 2].filter((y) => y <= u).map((y) => yansi(y));
        if (k === 'par') h += `<p class="gr-hukum ok">Hepsi orijinden geçiyor</p><p>Paralel gelen bütün ışınlar tek noktada toplandı. O nokta parabolün <b>odağıdır</b>. ${mat('C')} değerini değiştirince ayna yassılaşır ya da derinleşir, ama odak yerinden oynamaz.</p>`;
        else if (k === 'cem') h += `<p class="gr-hukum kotu">Işınlar dağılıyor</p><p>Yansıyanlar ekseni ${mat(`x\\approx ${tsay(+Math.min(...L.map((q) => q.kes)).toFixed(2), 1)}`)} ile ${mat(`x\\approx ${tsay(+Math.max(...L.map((q) => q.kes)).toFixed(2), 1)}`)} arasında kesiyor. Ortadaki ışınlar orijine yakın geçiyor, kenardakiler uzağa düşüyor. Görüntü bulanık olur.</p>`;
        else h += '<p class="gr-hukum kotu">Hiç toplanmıyor</p><p>Eğim her yerde aynı olduğu için bütün ışınlar aynı yöne döner, paralel kalır.</p>';
      } else if (Math.abs(y0) > u) h += '<p class="gr-hukum ara">Işın aynaya değmiyor</p><p>Bu yükseklikte ayna yok. Işını ortaya yaklaştır ya da C değerini büyüt.</p>';
      else {
        const R = yansi(y0);
        if (y0 === 0 && k !== 'duz') h += '<p class="gr-hukum ok">Tam ortadan gelen ışın geri döner</p><p>Teğet burada dik. Işın aynaya dik çarpar ve geldiği yoldan orijinden geçerek geri gider.</p>';
        else {
          const egim = R.ty / R.tx;
          const th = (Math.atan(Math.abs(egim)) * 180) / Math.PI;
          h += `<p>${mat(`P=(${tsay(+R.x.toFixed(2), 1)};\\ ${tsay(+y0.toFixed(2), 4)})`)}. Teğetin eğimi ${mat(`y'\\approx ${tsay(+egim.toFixed(2), 1)}`)}, ışınla yaptığı açı ${mat(`\\theta\\approx ${tsay(+th.toFixed(1), 1)}^\\circ`)}. Yansıyan ışın teğetle <b>aynı açıyı</b> yapar.</p>`;
          const uz = Math.hypot(R.x, y0);
          if (k === 'par') h += `<p class="gr-hukum ok">Orijinden geçti</p><p>Denklemin istediği eğim:</p>${matd(`\\frac{-x+\\sqrt{x^2+y^2}}{y}\\approx\\frac{${tsay(+(-R.x).toFixed(2), 1)}+${tsay(+uz.toFixed(2), 1)}}{${tsay(y0)}}\\approx ${tsay(+((uz - R.x) / y0).toFixed(2), 1)}`)}<p>Teğetin eğimiyle aynı. Işını oynat, her yükseklikte tutar.</p>`;
          else if (R.kes !== null && R.ileri) h += `<p class="gr-hukum kotu">Orijini ıskaladı</p><p>Ekseni ${mat(`x\\approx ${tsay(+R.kes.toFixed(2), 1)}`)} noktasında kesti. Denklem burada ${mat(`y'\\approx ${tsay(+((uz - R.x) / y0).toFixed(2), 1)}`)} eğimini ister, aynanın eğimi ise ${mat(tsay(+egim.toFixed(2), 1))}.</p>`;
          else h += `<p class="gr-hukum kotu">Orijinden geçmiyor</p><p>Yansıyan ışın eksene hiç dönmüyor. Bu noktada aynanın eğimi ${mat(tsay(+egim.toFixed(2), 1))}, denklemin istediği ise ${y0 ? mat(tsay(+((uz - R.x) / y0).toFixed(2), 1)) : 'dik bir teğet'}.</p>`;
        }
      }
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 5) orijini öteleme
  const lin = (a, b, s, x = 'x', y = 'y') => bas(terim(a, x) + terim(b, y) + terim(s));
  const OT = [
    { ad: 'Soru 4.14', p: [1, -1, 2], q: [1, 1, -2] },
    { ad: 'Soru 4.15', p: [0, 1, 2], q: [1, 1, -1], kare: 1 },
    { ad: 'Soru 4.29', p: [-1, 1, 1], q: [3, -4, -3] },
    { ad: 'Ek 3', p: [1, 3, -4], q: [3, 1, -4] },
    { ad: 'Soru 4.24', p: [1, -2, 2], q: [-2, 4, -3], u: 'u=x-2y', ug: "y'=\\frac{u+2}{-2u-3}" },
    { ad: 'Soru 4.33', p: [3, -4, -2], q: [3, -4, -3], u: 'u=3x-4y', ug: "y'=\\frac{u-2}{u-3}" },
  ];
  V.reg.otele = function (host) {
    const c = G.kart(host, 'Orijini taşı, sabitleri sıfırla');
    let i = 0;
    let h0 = 0;
    let k0 = 0;
    G.secim(c, 'Denklem', OT.map((o, j) => [String(j), o.ad]), '0', (q) => {
      i = +q;
      git(0, 0);
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const S = 4.4;
    const duz = (W) => G.duzlem({ W, H: Math.round(kis(W * 0.86, 290, 430)), x: [-S, S], y: [-S, S] });
    const kesim = (o) => {
      const [a1, b1, c1] = o.p;
      const [a2, b2, c2] = o.q;
      const d = a1 * b2 - a2 * b1;
      return d ? [(b1 * c2 - b2 * c1) / d, (a2 * c1 - a1 * c2) / d] : null;
    };
    const uclar = ([a, b, s]) => (b ? [[-6, (6 * a - s) / b], [6, (-6 * a - s) / b]] : [[-s / a, -6], [-s / a, 6]]);
    const deg = ([a, b, s]) => a * h0 + b * k0 + s;
    const sahne = G.sahne(sol, (W) => {
      const D = duz(W);
      const o = OT[i];
      const [s1, s2] = [deg(o.p), deg(o.q)];
      D.cizgi(uclar(o.p), 'k4-d1').cizgi(uclar(o.q), 'k4-d2');
      D.cizgi([[-6, k0], [6, k0]], 'k4-yeni').cizgi([[h0, -6], [h0, 6]], 'k4-yeni');
      D.yazi(S, k0, 'X', '', -6, k0 > 3.6 ? 18 : -8, 'end').yazi(h0, S, 'Y', '', h0 > 3.6 ? -8 : 8, 14, h0 > 3.6 ? 'end' : 'start');
      const ok = !s1 && !s2;
      if (ok) {
        const f = (X, Y) => {
          const z = (o.p[0] * X + o.p[1] * Y) / (o.q[0] * X + o.q[1] * Y);
          return o.kare ? 2 * z * z : z;
        };
        const yon = h0 > 0.5 ? -1 : 1;
        [1, 2, 3].forEach((n) => D.teget(h0 + yon * n, k0 + yon * n * 0.5, f(1, 0.5), '', 13));
        D.cizgi([[h0, k0], [h0 + yon * 3.4, k0 + yon * 1.7]]);
      }
      D.nokta(h0, k0, ok ? 'ok' : '').yazi(h0, k0, `(${say(h0)}; ${say(k0)})`, ok ? 'ok' : 'vur', h0 > 2 ? -9 : 9, k0 < -3.4 || (ok && h0 > 0.5) ? -10 : 19, h0 > 2 ? 'end' : 'start');
      return D.svg(`İki doğru ve ${say(h0)}, ${say(k0)} noktasına taşınmış yeni eksenler`);
    }, (px, py, W) => {
      const D = duz(W);
      const yv = (q) => kis(Math.round(q * 2) / 2, -4, 4);
      git(yv(D.tx(px)), yv(D.ty(py)));
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kh = G.kaydir(r, 'h =', { min: -4, max: 4, step: 0.5, val: 0 }, (q) => ((h0 = q), ciz()));
    const kk = G.kaydir(r, 'k =', { min: -4, max: 4, step: 0.5, val: 0 }, (q) => ((k0 = q), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    G.dugme(r2, 'Başa dön', () => git(0, 0));
    const bk = G.dugme(r2, 'Kesim noktasına taşı', () => {
      const K = kesim(OT[i]);
      if (K) git(...K);
    }, 'primary-soft');
    function git(a, b) {
      h0 = a;
      k0 = b;
      kh.set(a);
      kk.set(b);
      ciz();
    }
    function ciz() {
      const o = OT[i];
      sahne();
      const K = kesim(o);
      bk.style.display = K ? '' : 'none';
      const [s1, s2] = [deg(o.p), deg(o.q)];
      const sar = (P) => (o.kare ? `2\\left(${P}\\right)^2` : P);
      const hes = ([a, b, s]) => bas([a && terim(a) + `\\cdot${par(h0)}`, b && terim(b) + `\\cdot${par(k0)}`].filter(Boolean).join('') + terim(s)).replace(/(^|[+-])1\\cdot/g, '$1');
      let h = matd(`y'=${sar(`\\frac{${lin(...o.p)}}{${lin(...o.q)}}`)}`);
      h += `<p>${mat(`x=X${terim(h0)},\\ \\ y=Y${terim(k0)}`)} yazınca kalan sabitler:</p>`;
      h += `<ul class="k4-sab"><li class="d1 ${s1 ? '' : 'ok'}">üst: ${mat(`${hes(o.p)}=${tsay(s1)}`)}</li><li class="d2 ${s2 ? '' : 'ok'}">alt: ${mat(`${hes(o.q)}=${tsay(s2)}`)}</li></ul>`;
      h += matd(`\\frac{dY}{dX}=${sar(`\\frac{${lin(o.p[0], o.p[1], s1, 'X', 'Y')}}{${lin(o.q[0], o.q[1], s2, 'X', 'Y')}}`)}`);
      if (!s1 && !s2) h += '<p class="gr-hukum ok">İki sabit de sıfır: homojen oldu</p><p>Yeni orijin iki doğrunun da üzerinde. Yeni orijinden çıkan ışın üzerindeki turuncu eğimler birbirine paralel. Şimdi ' + mat('Y=vX') + ' ile devam et.</p>';
      else if (K) h += !s1 || !s2
        ? `<p class="gr-hukum ara">Bir sabit gitti, öteki duruyor</p><p>Yeni orijin yalnız ${!s1 ? 'mavi' : 'yeşil'} doğrunun üzerinde. O doğru boyunca ilerle, ${!s1 ? 'yeşil' : 'mavi'} doğruyla buluştuğu yere git.</p>`
        : '<p class="gr-hukum kotu">Sabitler duruyor</p><p>Bir sabitin sıfır olması için yeni orijin o doğrunun <b>üzerinde</b> olmalı. İkisi birden ancak kesim noktasında sıfırlanır.</p>';
      else h += `<p class="gr-hukum ${!s1 || !s2 ? 'ara' : 'kotu'}">${!s1 || !s2 ? 'Biri sıfırlanınca öteki kalıyor' : 'Sabitler duruyor'}</p><p>Doğrular paralel, ortak noktaları yok. Nereye gidersen git iki sabit birden sıfır olmaz. Onun yerine paket kullan: ${mat(o.u)}. O zaman ${mat(o.ug)} olur ve denklem ayrılır.</p>`;
      ac.innerHTML = h;
    }
    ciz();
  };
})();

/* Konu 5 arayüzleri: seviyeEgim, tamlikTesti, yolFarki, hOynat, gSecimi */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas, par } = G;
  const yv = (v, a, b, q = 2) => Math.min(b, Math.max(a, Math.round(v * q) / q));
  const yukseklik = (W) => Math.round(Math.min(400, Math.max(290, W * 0.82)));

  // ---------------------------------------------------------------- 1) seviye eğrisi, teğet ve dF
  const FN = {
    x2y: { ad: 'F = x²y', t: 'x^2y', f: (x, y) => x * x * y, m: (x, y) => 2 * x * y, n: (x) => x * x, M: '2xy', N: 'x^2', x: [-3.4, 3.4], y: [-3.4, 3.4], C: [-12, -8, -4, -2, -1, 1, 2, 4, 8, 12], p: [1, 2] },
    hip: { ad: 'F = x² + 3xy + 2y²', t: 'x^2+3xy+2y^2', f: (x, y) => x * x + 3 * x * y + 2 * y * y, m: (x, y) => 2 * x + 3 * y, n: (x, y) => 3 * x + 4 * y, M: '2x+3y', N: '3x+4y', x: [-3.4, 3.4], y: [-3.4, 3.4], C: [-1, -0.5, 0, 1, 2, 5, 10, 18, 30], p: [1, 1] },
    kub: { ad: 'F = x³/3 − xy²', t: '\\frac{x^3}{3}-xy^2', f: (x, y) => x ** 3 / 3 - x * y * y, m: (x, y) => x * x - y * y, n: (x, y) => -2 * x * y, M: 'x^2-y^2', N: '-2xy', x: [-3.4, 3.4], y: [-3.4, 3.4], C: [-12, -6, -3, -1, 0, 1, 3, 6, 12], p: [2, 1] },
    bdp: { ad: 'F = x²y − 3x³ + y² − 7y', t: 'x^2y-3x^3+y^2-7y', f: (x, y) => x * x * y - 3 * x ** 3 + y * y - 7 * y, m: (x, y) => 2 * x * y - 9 * x * x, n: (x, y) => 2 * y + x * x - 7, M: '2xy-9x^2', N: '2y+x^2-7', x: [-2.2, 2.6], y: [-1, 6.4], C: [-24, -18, -12, -8, -4, 0, 6, 14], p: [0, 2] },
  };
  V.reg.seviyeEgim = function (host) {
    const c = G.kart(host, 'Noktaya dokun: seviye eğrisi, teğet ve dF');
    let k = 'x2y';
    let [x0, y0] = FN[k].p;
    let yon = 't';
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Fonksiyon seç');
    Object.entries(FN).forEach(([q, v]) => s.append(new Option(v.ad, q)));
    s.onchange = () => {
      k = s.value;
      [x0, y0] = FN[k].p;
      ayar();
    };
    ust.append(s);
    c.append(ust);
    const u2 = el('div', 'gr-sat');
    c.append(u2);
    G.secim(u2, 'Küçük adımın yönü', [['t', 'Teğet boyunca'], ['x', 'Yalnız sağa (dx)'], ['y', 'Yalnız yukarı (dy)']], 't', (v) => ((yon = v), ciz()));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const duz = (W) => G.duzlem({ W, H: yukseklik(W), x: FN[k].x, y: FN[k].y });
    const adim = () => {
      const A = FN[k];
      const [m, n] = [A.m(x0, y0), A.n(x0, y0)];
      if (yon === 'x') return [0.1, 0];
      if (yon === 'y') return [0, 0.1];
      const L = Math.hypot(m, n);
      if (L < 1e-9) return null;
      const is = n < -1e-9 || (Math.abs(n) < 1e-9 && m > 0) ? -1 : 1; // sağa ya da yukarı bak
      return [(0.1 * n * is) / L, (-0.1 * m * is) / L];
    };
    const sahne = G.sahne(sol, (W) => {
      const A = FN[k];
      const D = duz(W);
      const kut = [...A.x, ...A.y];
      A.C.forEach((q) => G.kontur(D, kut, A.f, q, '', 60));
      G.kontur(D, kut, A.f, A.f(x0, y0), 'ana', 110);
      const a = adim();
      if (a) {
        const ux = D.sx(1) - D.sx(0);
        const uy = D.sy(0) - D.sy(1);
        if (yon === 't') D.teget(x0, y0, Math.abs(a[0]) < 1e-9 ? 1e6 : a[1] / a[0], '', 44);
        else D.cizgi([[x0, y0], [x0 + (yon === 'x' ? 48 / ux : 0), y0 + (yon === 'y' ? 48 / uy : 0)]], yon === 'x' ? 'k5-sag' : 'k5-ust');
      }
      const sag = x0 > (A.x[0] + A.x[1]) / 2;
      D.nokta(x0, y0).yazi(x0, y0, `(${say(x0)}; ${say(y0)})`, 'vur', sag ? -11 : 11, y0 > A.y[1] - 0.9 ? 24 : -11, sag ? 'end' : 'start');
      return D.svg(`${A.ad} seviye eğrileri, seçili nokta (${say(x0)}; ${say(y0)})`);
    }, (px, py, W) => {
      const A = FN[k];
      const D = duz(W);
      x0 = yv(D.tx(px), Math.ceil(A.x[0]), Math.floor(A.x[1]));
      y0 = yv(D.ty(py), Math.ceil(A.y[0]), Math.floor(A.y[1]));
      kx.set(x0);
      ky.set(y0);
      ciz();
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kx = G.kaydir(r, 'x₀ =', { min: -3, max: 3, step: 0.5, val: x0 }, (v) => ((x0 = v), ciz()));
    const ky = G.kaydir(r, 'y₀ =', { min: -3, max: 3, step: 0.5, val: y0 }, (v) => ((y0 = v), ciz()));
    function ayar() {
      const A = FN[k];
      [[kx, A.x], [ky, A.y]].forEach(([q, [a, b]]) => {
        const i = q.el.querySelector('input');
        i.min = Math.ceil(a);
        i.max = Math.floor(b);
      });
      kx.set(x0);
      ky.set(y0);
      ciz();
    }
    function ciz() {
      sahne();
      const A = FN[k];
      const [m, n, C] = [A.m(x0, y0), A.n(x0, y0), A.f(x0, y0)];
      let h = `<p>${mat('F=' + A.t)}</p><p>${mat(`M=F_x=${A.M}=${tsay(m)}`)}<br>${mat(`N=F_y=${A.N}=${tsay(n)}`)}</p>`;
      h += `<p>Kalın eğri: ${mat(`F=${tsay(C)}`)}. ${
        Math.abs(n) > 1e-9
          ? `Teğetin eğimi ${mat(`-\\frac{M}{N}=${tsay(-m / n)}`)}.`
          : Math.abs(m) > 1e-9
            ? `${mat('N=0')}, <b>teğet dikey</b>: ${mat('-\\frac MN')} hesaplanamaz.`
            : `${mat('M=N=0')}: burada denklem eğim söylemiyor.`
      }</p>`;
      const a = adim();
      if (a) {
        const dF = m * a[0] + n * a[1];
        const ger = A.f(x0 + a[0], y0 + a[1]) - C;
        h += `<p>Küçük adım: ${mat(`dx=${ond(a[0])},\\ dy=${ond(a[1])}`)}</p>${matd(`dF=M\\,dx+N\\,dy=${ond(dF)}`)}<p>Gerçek değişim: ${mat(ond(ger))}</p>`;
        h += Math.abs(dF) < 1e-9
          ? `<p class="gr-hukum ok">dF = 0: ${yon === 't' ? 'eğri boyunca gidiyorsun' : 'bu yön de eğriye teğet'}</p><p>Teğet yönünde ${mat('M\\,dx')} ile ${mat('N\\,dy')} birbirini götürür. ${mat('F=C')} eğrisi bu yüzden ${mat('M\\,dx+N\\,dy=0')} denkleminin çözümüdür. ${Math.abs(ger) > 5e-5 ? 'Gerçek değişimdeki küçük fark, eğrinin teğetten bükülerek ayrılmasındandır. Adım küçüldükçe kaybolur.' : ''}</p>`
          : `<p class="gr-hukum ara">dF ≠ 0: eğriden ayrıldın</p><p>${yon === 'x' ? `${mat('dy=0')} olduğu için yalnız ${mat('M\\,dx')} kaldı.` : `${mat('dx=0')} olduğu için yalnız ${mat('N\\,dy')} kaldı.`} ${dF > 0 ? 'F büyüdü' : 'F küçüldü'}, başka bir seviye eğrisine geçtin.</p>`;
      }
      ac.innerHTML = h;
    }
    ayar();
  };
  const ond = (v) => {
    const r = Math.round(v * 1e4) / 1e4;
    return String(r === 0 ? 0 : r).replace('.', '{,}');
  };

  // ---------------------------------------------------------------- 2) tamlık testi
  // Terim: [tex, türevi]; türevi '0' ise terim yok olur. Seçenek: [tex, yanlışsa nedeni]; ilki doğrudur.
  const TT = [
    { ad: '(xy² − y) dx + (x²y + sin y − x) dy = 0', d: '(xy^2-y)\\,dx+(x^2y+\\sin y-x)\\,dy=0', M: [['xy^2', '2xy'], ['-y', '-1']], N: [['x^2y', '2xy'], ['+\\sin y', '0'], ['-x', '-1']],
      Ns: [['x^2y+\\sin y-x'], ['xy^2-y', "Bu, dx'in önündeki ifade: M."], ['x^2y+\\sin y', "−x terimi de dy'nin parantezinde."]],
      My: [['2xy-1'], ['y^2', "x'e göre türev almışsın. M, y'ye göre türetilir."], ['2xy', "−y teriminin y'ye göre türevi −1'dir."]],
      Nx: [['2xy-1'], ['x^2+\\cos y', "y'ye göre türev almışsın. N, x'e göre türetilir."], ['2xy+\\cos y-1', "sin y içinde x yok, x'e göre türevi 0'dır."]], tam: 1 },
    { ad: '(x² + y²) dx − 2xy dy = 0', d: '(x^2+y^2)\\,dx-2xy\\,dy=0', M: [['x^2', '0'], ['+y^2', '2y']], N: [['-2xy', '-2y']],
      Ns: [['-2xy'], ['2xy', "dy'nin önündeki eksi işareti N'nin parçasıdır."], ['x^2+y^2', "Bu, dx'in önündeki ifade: M."]],
      My: [['2y'], ['2x', "x'e göre türev almışsın. M, y'ye göre türetilir."], ['2x+2y', "x² içinde y yok, y'ye göre türevi 0'dır."]],
      Nx: [['-2y'], ['-2x', "y'ye göre türev almışsın. N, x'e göre türetilir."], ['2y', "Eksi işareti kayboldu."]], tam: 0,
      son: "İşaretler ters. Eksiyi atlasaydın denklemi yanlışlıkla tam sanacaktın." },
    { ad: '(x² + y) dy = (−2xy + 3x²) dx', d: '(x^2+y)\\,dy=(-2xy+3x^2)\\,dx', duz: '(-2xy+3x^2)\\,dx+(-x^2-y)\\,dy=0', M: [['-2xy', '-2x'], ['+3x^2', '0']], N: [['-x^2', '-2x'], ['-y', '0']],
      ns: "M = −2xy + 3x² olacak biçimde her şeyi bir tarafa topla. N hangisi olur?",
      Ns: [['-x^2-y'], ['x^2+y', "dy'li terim karşıya geçince işareti değişir."], ['x^2-y', 'Eksi, parantezin iki terimine de dağılır.']],
      My: [['-2x'], ['-2y+6x', "x'e göre türev almışsın."], ['-2x+6x', "3x² içinde y yok, y'ye göre türevi 0'dır."]],
      Nx: [['-2x'], ['-1', "y'ye göre türev almışsın."], ['-2x-1', "−y içinde x yok, x'e göre türevi 0'dır."]], tam: 1 },
    { ad: 'x·e^(xy) dy + (cos x + y·e^(xy)) dx = 0', d: 'xe^{xy}\\,dy+(\\cos x+ye^{xy})\\,dx=0', duz: '(\\cos x+ye^{xy})\\,dx+xe^{xy}\\,dy=0', M: [['\\cos x', '0'], ['+ye^{xy}', 'e^{xy}+xye^{xy}']], N: [['xe^{xy}', 'e^{xy}+xye^{xy}']],
      Ns: [['xe^{xy}'], ['\\cos x+ye^{xy}', "Sıraya kanma: N, dy'nin önündekidir. Burada dy'li terim önce yazılmış."], ['ye^{xy}', "Bu, dx'in parantezindeki bir terim."]],
      My: [['e^{xy}+xye^{xy}'], ['xye^{xy}', "Çarpım türevi: baştaki y'nin de türevi alınır, e^(xy) terimi eksik."], ['-\\sin x+y^2e^{xy}', "x'e göre türev almışsın."]],
      Nx: [['e^{xy}+xye^{xy}'], ['x^2e^{xy}', "y'ye göre türev almışsın."], ['ye^{xy}', "Çarpım türevi eksik: baştaki x'in de türevi var, zincirden gelen terimde x çarpanı kalır."]], tam: 1 },
    { ad: '(y/x) dx + (y³ + ln x) dy = 0', d: '\\frac yx\\,dx+(y^3+\\ln x)\\,dy=0', M: [['\\frac yx', '\\frac1x']], N: [['y^3', '0'], ['+\\ln x', '\\frac1x']],
      Ns: [['y^3+\\ln x'], ['\\frac yx', "Bu, dx'in önündeki ifade: M."], ['\\ln x', "y³ terimi de dy'nin parantezinde."]],
      My: [['\\frac1x'], ['-\\frac{y}{x^2}', "x'e göre türev almışsın."], ['\\ln x', "Bu bir integral. 1/x burada yalnız katsayı."]],
      Nx: [['\\frac1x'], ['3y^2', "y'ye göre türev almışsın."], ['3y^2+\\frac1x', "y³ içinde x yok, x'e göre türevi 0'dır."]], tam: 1 },
    { ad: 'y dx − x dy = 0', d: 'y\\,dx-x\\,dy=0', M: [['y', '1']], N: [['-x', '-1']],
      Ns: [['-x'], ['x', "dy'nin önündeki eksi işareti N'nin parçasıdır."], ['y', "Bu, dx'in önündeki ifade: M."]],
      My: [['1'], ['0', "Bu, x'e göre türev. M, y'ye göre türetilir."], ['y', 'Bu M\'nin kendisi, türevi değil.']],
      Nx: [['-1'], ['0', "Bu, y'ye göre türev. N, x'e göre türetilir."], ['1', 'Eksi işareti kayboldu.']], tam: 0,
      son: 'Tam değil, ama değişkenlerine ayrılabilir. Tam olmamak çözülemez demek değildir.' },
    { ad: '(3x² + 3y² sin 3x) dx + (6y² − 2y cos 3x) dy = 0', d: '(3x^2+3y^2\\sin3x)\\,dx+(6y^2-2y\\cos3x)\\,dy=0', M: [['3x^2', '0'], ['+3y^2\\sin3x', '6y\\sin3x']], N: [['6y^2', '0'], ['-2y\\cos3x', '6y\\sin3x']],
      Ns: [['6y^2-2y\\cos3x'], ['3x^2+3y^2\\sin3x', "Bu, dx'in önündeki ifade: M."], ['6y^2+2y\\cos3x', 'Parantezin içindeki eksiye dikkat.']],
      My: [['6y\\sin3x'], ['6x+9y^2\\cos3x', "x'e göre türev almışsın."], ['18y\\cos3x', "sin 3x içinde y yok, katsayı gibi olduğu yerde kalır."]],
      Nx: [['6y\\sin3x'], ['12y-2\\cos3x', "y'ye göre türev almışsın."], ['2y\\sin3x', "Zincir kuralı: cos 3x'in türevi −3 sin 3x'tir, 3 çarpanı eksik."]], tam: 1 },
    { ad: 'dy/dx = (5x⁴ + 2xy) / (3y² − x²)', d: '\\frac{dy}{dx}=\\frac{5x^4+2xy}{3y^2-x^2}', duz: '(5x^4+2xy)\\,dx+(x^2-3y^2)\\,dy=0', M: [['5x^4', '0'], ['+2xy', '2x']], N: [['x^2', '2x'], ['-3y^2', '0']],
      ns: 'M = 5x⁴ + 2xy olacak biçimde her şeyi sola topla. N hangisi olur?',
      Ns: [['x^2-3y^2'], ['3y^2-x^2', 'Payda dy ile birlikte karşıya geçer, işareti değişir.'], ['-3y^2-x^2', 'Eksi, parantezin iki terimine de dağılır: −(3y² − x²) = x² − 3y².']],
      My: [['2x'], ['20x^3+2y', "x'e göre türev almışsın."], ['5x^4+2x', "5x⁴ içinde y yok, y'ye göre türevi 0'dır."]],
      Nx: [['2x'], ['-6y', "y'ye göre türev almışsın."], ['2x-6y', "−3y² içinde x yok, x'e göre türevi 0'dır."]], tam: 1 },
  ];
  V.reg.tamlikTesti = function (host) {
    const c = G.kart(host, 'Tamlık testi: N, iki türev, karar');
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    TT.forEach((d, i) => s.append(new Option(`${i + 1}. ${d.ad}`, i)));
    ust.append(s);
    G.dugme(ust, 'Sıradaki denklem', () => sec((+s.value + 1) % TT.length));
    const den = el('div', 'gr-sat');
    const oz = el('ul', 'k1-ozet');
    const ter = el('div', 'k5-terimler');
    const soru = el('div');
    c.append(ust, den, oz, ter, soru);
    s.onchange = () => sec(+s.value);
    let D;
    let adim;
    let ver;
    const ADIM = [
      { ad: 'N', s: () => D.ns || "dy'nin önündeki N hangisi?", o: () => D.Ns, d: (t) => `${mat('N=' + t)}.${D.duz ? ` Düzenlenmiş denklem: ${matd(D.duz)}` : ' İşaretiyle birlikte okundu.'}` },
      { ad: 'M_y', s: () => "M'nin y'ye göre türevi hangisi? (x sabit)", o: () => D.My, d: (t) => `${mat('M_y=' + t)}. ${D.M.some((q) => q[1] === '0') ? "İçinde y olmayan terimler yok oldu (soluk)." : "Her terimde y var, hiçbiri yok olmadı."}` },
      { ad: 'N_x', s: () => "N'nin x'e göre türevi hangisi? (y sabit)", o: () => D.Nx, d: (t) => `${mat('N_x=' + t)}. ${D.N.some((q) => q[1] === '0') ? 'İçinde x olmayan terimler yok oldu (soluk).' : 'Her terimde x var, hiçbiri yok olmadı.'}` },
      { ad: 'Karar', s: () => 'Denklem tam mı?', o: () => (D.tam ? [['Tam'], ['Tam değil', 'İki türev aynı çıktı.']] : [['Tam değil'], ['Tam', 'İki türev farklı çıktı.']]), d: () => `${mat(`M_y=${D.My[0][0]}`)} ve ${mat(`N_x=${D.Nx[0][0]}`)}. ${D.tam ? 'Her noktada eşit: <b>tam</b>.' : 'Eşit değil: <b>tam değil</b>.'} ${D.son || ''}` },
    ];
    const bitti = (i) => i < adim || (i === adim && ver !== null);
    function kol(ad, L, tureyen, acik) {
      return `<div class="k5-kol"><h5>${ad}</h5>${L.map(([t, d]) => `<div class="k5-t ${acik && d === '0' ? 'yok' : ''}">${mat(t)}${acik ? `<i>→</i>${mat(d)}${d === '0' ? `<span class="k5-tur">içinde ${tureyen} yok</span>` : ''}` : ''}</div>`).join('')}</div>`;
    }
    function sec(i) {
      s.value = i;
      D = TT[i];
      adim = 0;
      ver = null;
      ciz();
    }
    function ciz(odak) {
      den.innerHTML = matd(D.d);
      oz.innerHTML = ADIM.map((a, i) => `<li class="${i === adim ? 'on' : ''}">${i + 1}. ${i === 1 || i === 2 ? mat(a.ad) : a.ad}</li>`).join('');
      ter.innerHTML = bitti(0) ? kol("M'nin terimleri" + (bitti(1) ? " ve y'ye göre türevleri" : ''), D.M, 'y', bitti(1)) + kol("N'nin terimleri" + (bitti(2) ? " ve x'e göre türevleri" : ''), D.N, 'x', bitti(2)) : '';
      ter.style.display = bitti(0) ? '' : 'none';
      soru.innerHTML = '';
      const A = ADIM[adim];
      soru.append(el('p', 'k1-soru', V.esc(A.s())));
      const O = A.o();
      const kay = adim === 3 ? (D.tam ? 0 : 1) : (TT.indexOf(D) + adim * 2) % O.length;
      const r = el('div', 'k1-sec');
      O.map((_, j) => (j + kay) % O.length).forEach((j) => {
        const b = G.dugme(r, adim === 3 ? O[j][0] : mat(O[j][0]), () => {
          ver = j;
          ciz(true);
        }, ver === null ? 'primary-soft' : j === 0 ? 'dogru' : j === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      soru.append(r);
      const ac = G.canli();
      soru.append(ac);
      if (ver === null) {
        if (adim === 0) ac.innerHTML = '<p class="gr-not">Önce kendin cevapla. Yanlışsa hangi kuralın atlandığı yazılır.</p>';
        return;
      }
      ac.innerHTML = `<p class="gr-hukum ${ver === 0 ? 'ok' : 'kotu'}">${ver === 0 ? 'Doğru' : 'Değil. ' + V.esc(O[ver][1])}</p><p>${A.d(O[0][0])}</p>`;
      const b = G.dugme(soru, adim === 3 ? 'Sıradaki denklem' : 'Sonraki adım', () => {
        if (adim === 3) sec((TT.indexOf(D) + 1) % TT.length);
        else {
          adim++;
          ver = null;
          ciz();
        }
        soru.querySelector('.k1-sec button').focus({ preventScroll: true });
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    sec(0);
  };

  // ---------------------------------------------------------------- 3) iki yol: (Axy + 3y²)dx + (x² + Bxy)dy
  V.reg.yolFarki = function (host) {
    const c = G.kart(host, 'İki yoldan git: toplam aynı mı?');
    let A = 4;
    let B = 2;
    let a = 1;
    let b = 1.5;
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const duz = (W) => G.duzlem({ W, H: yukseklik(W), x: [-0.35, 2.4], y: [-0.35, 2.4] });
    const sahne = G.sahne(sol, (W) => {
      const D = duz(W);
      D.cizgi([[0, 0], [a, 0], [a, b]], 'k5-sag').cizgi([[0, 0], [0, b], [a, b]], 'k5-ust');
      D.yazi(a / 2, 0, '1. yol', 'k5-ysag', 0, -9, 'middle').yazi(a, b / 2, 'x = ' + say(a), 'k5-ysag', 9, 4);
      D.yazi(a / 2, b, '2. yol, y = ' + say(b), 'k5-yust', 0, -11, 'middle');
      D.nokta(0, 0, 'ok').nokta(a, b).yazi(a, b, `(${say(a)}; ${say(b)})`, 'vur', 10, 18);
      return D.svg(`Başlangıçtan (${say(a)}; ${say(b)}) noktasına iki yol`);
    }, (px, py, W) => {
      const D = duz(W);
      a = yv(D.tx(px), 0.5, 2);
      b = yv(D.ty(py), 0.5, 2);
      ka.set(a);
      kb.set(b);
      ciz();
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kA = G.kaydir(r, 'A =', { min: 0, max: 8, val: A }, (v) => ((A = v), ciz()));
    const kB = G.kaydir(r, 'B =', { min: 0, max: 8, val: B }, (v) => ((B = v), ciz()));
    const ka = G.kaydir(r, 'bitiş x =', { min: 0.5, max: 2, step: 0.5, val: a }, (v) => ((a = v), ciz()));
    const kb = G.kaydir(r, 'bitiş y =', { min: 0.5, max: 2, step: 0.5, val: b }, (v) => ((b = v), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    G.dugme(r2, 'Tamlığı sağlayan A ve B', () => {
      A = 2;
      B = 6;
      kA.set(A);
      kB.set(B);
      ciz();
    }, 'primary-soft');
    function ciz() {
      sahne();
      const y1 = a * a * b + (B * a * b * b) / 2;
      const y2 = (A * a * a * b) / 2 + 3 * a * b * b;
      const tam = A === 2 && B === 6;
      const es = Math.abs(y1 - y2) < 1e-9;
      const kat = (k, h) => (k === 0 ? '' : k === 1 ? h : k + h);
      const M = [kat(A, 'xy'), '3y^2'].filter(Boolean).join('+');
      const N = ['x^2', kat(B, 'xy')].filter(Boolean).join('+');
      const My = [kat(A, 'x'), '6y'].filter(Boolean).join('+');
      const Nx = ['2x', kat(B, 'y')].filter(Boolean).join('+');
      ac.innerHTML =
        `<p>${mat('M=' + M)}, \u2002 ${mat('N=' + N)}</p>` +
        `<p class="k5-r1">1. yol (sağa, sonra yukarı)</p><p>Altta ${mat('y=0')}, orada ${mat('M=0')}: katkı yok. Sağ kenarda ${mat(`x=${tsay(a)}`)}:</p>${matd(`\\int_0^{${tsay(b)}}N\\,dy=${tsay(y1)}`)}` +
        `<p class="k5-r2">2. yol (yukarı, sonra sağa)</p><p>Solda ${mat('x=0')}, orada ${mat('N=0')}: katkı yok. Üst kenarda ${mat(`y=${tsay(b)}`)}:</p>${matd(`\\int_0^{${tsay(a)}}M\\,dx=${tsay(y2)}`)}` +
        `<p>Test: ${mat(`M_y=${My}`)}, \u2002 ${mat(`N_x=${Nx}`)}</p>` +
        (tam
          ? `<p class="gr-hukum ok">Aynı: ${say(y1)}. Denklem tam</p><p>${mat('M_y=N_x')}. Bitiş noktasını oynat, iki toplam hep eşit kalır. Ortak değer ${mat('F(x,y)=x^2y+3xy^2')} fonksiyonunun o noktadaki değeridir.</p>`
          : es
            ? `<p class="gr-hukum ara">Bu noktada rastlantıyla eşit</p><p>${mat('M_y\\neq N_x')}, denklem tam değil. Bitiş noktasını değiştir, eşitlik bozulur.</p>`
            : `<p class="gr-hukum kotu">Farklı: ${say(y1)} ve ${say(y2)}. Tam değil</p><p>Toplam yola bağlı. Demek ki yüksekliği bu ifadeyle değişen bir ${mat('F')} yok. ${A !== 2 ? `${mat('x')} katsayıları farklı: ${mat(A + '\\neq2')}.` : ''} ${B !== 6 ? `${mat('y')} katsayıları farklı: ${mat('6\\neq' + B)}.` : ''}</p>`);
    }
    ciz();
  };

  // ---------------------------------------------------------------- 4) çözüm oynatıcısı
  // O: ortak terimler, X: yalnız x'li, Y: yalnız y'li (hepsi işaretli tex); Oy: ortağın y'ye göre türevi; Ys: h'(y)
  const OY = [
    { ad: 'Soru 5.2: (xy² − y) dx + (x²y + sin y − x) dy = 0', M: 'xy^2-y', N: 'x^2y+\\sin y-x', T: '2xy-1', O: '\\frac{x^2y^2}{2}-xy', X: '', Y: '-\\cos y', Oy: 'x^2y-x', Ys: '\\sin y' },
    { ad: 'Soru 5.3: (2xy − 9x²) dx + (2y + x² − 7) dy = 0, y(0) = 2', M: '2xy-9x^2', N: '2y+x^2-7', T: '2x', O: 'x^2y', X: '-3x^3', Y: '+y^2-7y', Oy: 'x^2', Ys: '2y-7', kos: ['x=0,\\ y=2', '0-0+2^2-7\\cdot2=-10', '-10'] },
    { ad: 'Soru 5.5: (2x + 3y) dx + (3x + 4y) dy = 0', M: '2x+3y', N: '3x+4y', T: '3', O: '3xy', X: 'x^2', Y: '+2y^2', Oy: '3x', Ys: '4y' },
    { ad: 'Soru 5.10: (3x² + 3y² sin 3x) dx + (6y² − 2y cos 3x) dy = 0, y(0) = 2', M: '3x^2+3y^2\\sin3x', N: '6y^2-2y\\cos3x', T: '6y\\sin3x', O: '-y^2\\cos3x', X: 'x^3', Y: '+2y^3', Oy: '-2y\\cos3x', Ys: '6y^2', kos: ['x=0,\\ y=2', '0-2^2\\cdot1+2\\cdot2^3=12', '12'] },
    { ad: 'Soru 5.15: (y·e^(xy) + 2) dx + (x·e^(xy) − 2y) dy = 0', M: 'ye^{xy}+2', N: 'xe^{xy}-2y', T: 'e^{xy}+xye^{xy}', O: 'e^{xy}', X: '+2x', Y: '-y^2', Oy: 'xe^{xy}', Ys: '-2y' },
  ];
  const ek = (t) => (t && !/^[+-]/.test(t) ? '+' + t : t); // öne gelmeyen parçaya artı koy
  const sil = (t) => t.replace(/^\+/, '');
  // Parçaları sırayla yaz: [tex, sınıf]; boşlar atlanır, ilkinin artısı silinir
  const parca = (...L) => {
    const K = L.filter(([t]) => t);
    return K.map(([t, s], i) => [i ? ek(t) : sil(t), s]);
  };
  // X önce mi, ortak önce mi: işaretsiz başlayan X öne alınır
  const intM = (q, x, o, son) => (q.X && !/^[+-]/.test(q.X) ? parca([q.X, x], [q.O, o], son) : parca([q.O, o], [q.X, x], son));
  function kareler(q, tur) {
    const L = [];
    const F = [];
    const ekle = (et, sabit, p, msg) => {
      L.push({ et, sabit, p });
      F.push({ n: L.length, msg, L });
    };
    ekle('Denklem', '', [[`(${q.M})\\,dx`], [`+(${q.N})\\,dy=0`]], `<b>M ve N'yi oku.</b> ${mat('M=' + q.M)}, ${mat('N=' + q.N)}. İşaretler içeride.`);
    ekle('Test', '', [[`M_y=${q.T}`], [`N_x=${q.T}`]], `<b>Tam mı?</b> ${mat('M')} fonksiyonunu ${mat('y')}'ye, ${mat('N')} fonksiyonunu ${mat('x')}'e göre türet. İkisi eşit, denklem tam.`);
    const sonuc = intM(q, '', '', [q.Y, '']).map(([t]) => t).join('');
    if (tur === 'h') {
      ekle("x'e göre integral", 'y sabit', [['F=\\displaystyle\\int(' + q.M + ')\\,dx'], ['+h(y)', 'k5-yy']], `<b>Neden h(y)?</b> ${mat('F_x=M')} olduğundan ${mat('x')}'e göre integral alınır. ${mat('x')}'e göre türevi sıfır olan her şey sabit yerine geçer: ${mat('h(y)')}.`);
      ekle('İntegralin sonucu', 'y sabit', [['F='], ...intM(q, '', '', ['h(y)', 'k5-yy'])], `${mat('y')} harfleri katsayı gibi dışarıda kaldı. Şimdi bilinmeyen tek şey ${mat('h(y)')}.`);
      ekle("y'ye göre türev", 'x sabit', [['F_y='], ...parca([q.Oy, 'k5-ort'], ["h'(y)", 'k5-yy'])], `Bu kez ${mat('x')} sabit. ${q.X ? `Yalnız ${mat('x')} içeren ${mat(sil(q.X))} terimi yok oldu.` : 'Bütün terimlerde y var, hiçbiri yok olmadı.'}`);
      ekle("N'ye eşitle", '', [...parca([`\\cancel{${q.Oy}}`, 'k5-ort'], ["h'(y)", 'k5-yy']), ['='], ...parca([`\\cancel{${q.Oy}}`, 'k5-ort'], [q.Ys, 'k5-yy'])], `<b>İkinci bilgi:</b> ${mat('F_y=N')}. ${mat('x')} içeren terimler iki tarafta aynı, birbirini götürür. ${mat('M_y=N_x')} bunu garanti eder.`);
      ekle("h'(y)", '', [["h'(y)=" + q.Ys, 'k5-yy']], `<b>Denetim:</b> sağda ${mat('x')} kalmadı. Kalsaydı bir yerde hata var demekti.`);
      ekle('h(y)', '', [[`h(y)=\\displaystyle\\int(${q.Ys})\\,dy=${sil(q.Y)}`, 'k5-yy']], `${mat('y')}'ye göre integral al. Buradaki sabit en sondaki ${mat('C')}'ye katılır, yazmasan da olur.`);
    } else {
      ekle("M'nin integrali", 'y sabit', [['\\displaystyle\\int M\\,dx+C(y)='], ...intM(q, '', '', ['C(y)', 'k5-yy'])], `${mat('x')}'e göre integral. Eksik olabilecek parça yalnız ${mat('y')}'ye bağlı: ${mat('C(y)')}.`);
      ekle("N'nin integrali", 'x sabit', [['\\displaystyle\\int N\\,dy+C(x)='], ...parca([q.O, ''], [q.Y, ''], ['C(x)', 'k5-yx'])], `${mat('y')}'ye göre integral. Eksik olabilecek parça yalnız ${mat('x')}'e bağlı: ${mat('C(x)')}. İki satır da aynı ${mat('F')}.`);
      ekle('Ortak', '', [[sil(q.O), 'k5-ort']], `<b>Ortak terimler.</b> ${mat('x')} ve ${mat('y')}'yi birlikte içerenler iki satırda da var. ${mat('F')}'ye <b>bir kez</b> yazılır.`);
      ekle('C(y)', '', [['C(y)=' + sil(q.Y), 'k5-yy']], `Yalnız ${mat('y')}'li terim ilk satırda yok, ikincide var. İlk satırın eksiği ${mat('C(y)')} odur.`);
      ekle('C(x)', '', [['C(x)=' + (q.X ? sil(q.X) : '0'), 'k5-yx']], q.X ? `Yalnız ${mat('x')}'li terim ikinci satırda yok, ilkinde var. İkinci satırın eksiği ${mat('C(x)')} odur.` : `İlk satırda yalnız ${mat('x')}'li terim yok. Öyleyse ${mat('C(x)=0')} alınır.`);
    }
    const kutu = q.kos ? '' : 'k5-son';
    ekle(q.kos ? 'Genel çözüm' : 'Çözüm', '', [[`${sonuc}=C`, kutu]], `<b>F'yi yaz ve C'ye eşitle.</b> ${tur === 'h' ? `${mat('h(y)')} yerine kondu.` : 'Ortak bir kez, sonra yalnız x\'li ve yalnız y\'li terimler.'} Kontrol: ${mat('F_x=M')}, ${mat('F_y=N')}.`);
    if (q.kos) {
      ekle('Koşul', '', [[q.kos[0] + ':'], ['C=' + q.kos[1]]], `<b>Koşulu yerine yaz.</b> ${mat('y(0)=2')}, yani ${mat(q.kos[0])}. Önce kuvveti al, sonra çarp.`);
      ekle('Çözüm', '', [[`${sonuc}=${q.kos[2]}`, 'k5-son']], `Sabit bulundu. Aileden, ${mat('(0,2)')} noktasından geçen eğri seçildi.`);
    }
    return F;
  }
  V.reg.hOynat = function (host) {
    let i = 0;
    const P = new V.Player(host, {
      views: [['h', 'h(y) yöntemi'], ['k', 'Kısa yol']],
      stageClass: 'k5-sahne',
      render(f, sure, Q) {
        if (f.tur !== Q.view) {
          // görünüm düğmesi: aynı denklemi öteki yöntemle baştan yükle
          yukle();
          return;
        }
        Q.stage.innerHTML =
          f.L.map((s, j) => `<div class="k5-satir ${j >= f.n ? 'gizli' : ''} ${j === f.n - 1 ? 'on' : ''}" ${j >= f.n ? 'aria-hidden="true"' : ''}><div class="k5-et">${s.et}${s.sabit ? `<small>${s.sabit}</small>` : ''}</div><div class="k5-ic">${s.p.map(([t, c]) => `<span class="${c || ''}">${mat(t)}</span>`).join('')}</div></div>`).join('') +
          `<div class="k5-anah"><span><i class="k5-ort"></i>x ve y birlikte</span>${Q.view === 'k' ? "<span><i class=\"k5-yx\"></i>yalnız x'li</span>" : ''}<span><i class="k5-yy"></i>yalnız y'li</span></div>`;
        if (sure && Q.stage.animate) {
          const o = Q.stage.querySelector('.k5-satir.on');
          if (o) o.animate([{ opacity: 0.25, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: sure, easing: 'ease-out' });
        }
      },
    });
    // okunacak satır çok: en yavaş hızla başla
    const hiz = P.card.querySelector('.viz-rng input');
    hiz.value = 0;
    hiz.oninput();
    const r = el('div', 'k5-secr');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    OY.forEach((q, j) => s.append(new Option(q.ad, j)));
    s.onchange = () => {
      i = +s.value;
      yukle();
    };
    r.append(s);
    P.ops.append(r);
    function yukle() {
      const t = P.view;
      P.load(kareler(OY[i], t).map((f) => ({ ...f, tur: t })));
    }
    yukle();
  };

  // ---------------------------------------------------------------- 5) keyfi g(y)
  const GS = {
    0: { ad: 'g = 0', g: () => 0, I: () => 0, gt: '', It: '' },
    1: { ad: 'g = 2y', g: (y) => 2 * y, I: (y) => y * y, gt: '+2y', It: '+y^2' },
    2: { ad: 'g = −6', g: () => -6, I: (y) => -6 * y, gt: '-6', It: '-6y' },
    3: { ad: 'g = 3y²', g: (y) => 3 * y * y, I: (y) => y ** 3, gt: '+3y^2', It: '+y^3' },
  };
  V.reg.gSecimi = function (host) {
    const c = G.kart(host, 'g(y) değişir, tamlık bozulmaz');
    let k = '1';
    let x0 = 1;
    let y0 = 1;
    G.secim(c, 'g(y) seç', Object.entries(GS).map(([q, v]) => [q, v.ad]), k, (v) => ((k = v), ciz()));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const K = [-3.4, 3.4, -3.4, 3.4];
    const duz = (W) => G.duzlem({ W, H: yukseklik(W), x: [K[0], K[1]], y: [K[2], K[3]] });
    const F = (q) => (x, y) => x * x * y - x * y * y + x * y + GS[q].I(y);
    const sahne = G.sahne(sol, (W) => {
      const D = duz(W);
      const f = F(k);
      [-16, -8, -4, -2, 0, 2, 4, 8, 16].forEach((q) => G.kontur(D, K, f, q, '', 64));
      if (k !== '0') G.kontur(D, K, F('0'), F('0')(x0, y0), 'ayk', 100);
      G.kontur(D, K, f, f(x0, y0), 'ana', 110);
      const m = 2 * x0 * y0 - y0 * y0 + y0;
      const n = x0 * x0 - 2 * x0 * y0 + x0 + GS[k].g(y0);
      if (Math.hypot(m, n) > 1e-9) D.teget(x0, y0, Math.abs(n) < 1e-9 ? 1e6 : -m / n, '', 30);
      D.nokta(x0, y0).yazi(x0, y0, `(${say(x0)}; ${say(y0)})`, 'vur', x0 > 1 ? -11 : 11, y0 > 2.4 ? 24 : -11, x0 > 1 ? 'end' : 'start');
      return D.svg(`${GS[k].ad} için çözüm eğrileri`);
    }, (px, py, W) => {
      const D = duz(W);
      x0 = yv(D.tx(px), -3, 3);
      y0 = yv(D.ty(py), -3, 3);
      kx.set(x0);
      ky.set(y0);
      ciz();
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kx = G.kaydir(r, 'x₀ =', { min: -3, max: 3, step: 0.5, val: x0 }, (v) => ((x0 = v), ciz()));
    const ky = G.kaydir(r, 'y₀ =', { min: -3, max: 3, step: 0.5, val: y0 }, (v) => ((y0 = v), ciz()));
    function ciz() {
      sahne();
      const q = GS[k];
      const m = 2 * x0 * y0 - y0 * y0 + y0;
      const n = x0 * x0 - 2 * x0 * y0 + x0 + q.g(y0);
      const n0 = x0 * x0 - 2 * x0 * y0 + x0;
      const eg = (a, b) => (Math.abs(b) > 1e-9 ? mat(tsay(-a / b)) : Math.abs(a) > 1e-9 ? 'dikey teğet' : 'belirsiz');
      ac.innerHTML =
        `<p>${mat('M=2xy-y^2+y')}<br>${mat('N=x^2-2xy+x' + q.gt)}</p>` +
        `<p>${mat('M_y=2x-2y+1')}<br>${mat('N_x=2x-2y+1')}</p>` +
        `<p class="gr-hukum ok">${mat('M_y=N_x')}: tam</p>` +
        `<p>${k === '0' ? `${mat('g=0')}, eklenen terim yok.` : `Eklenen ${mat(sil(q.gt))} teriminde ${mat('x')} yok. ${mat('x')}'e göre türevi sıfır, bu yüzden ${mat('N_x')} değişmedi.`}</p>` +
        `<p>Çözüm:</p>${matd('x^2y-xy^2+xy' + q.It + '=C')}` +
        `<p>Seçili noktada ${mat(`C=${tsay(F(k)(x0, y0))}`)}, eğim: ${eg(m, n)}.${k === '0' ? '' : ` ${mat('g=0')} olsaydı eğim: ${eg(m, n0)}.`}</p>` +
        `<p class="gr-not">${k === '0' ? 'Başka bir g seç. Aynı noktadan geçen eğrinin nasıl değiştiğini kesikli çizgiyle karşılaştırabilirsin.' : `Kalın eğri bu ${mat('g')} için, kesikli kırmızı eğri ${mat('g=0')} için aynı noktadan geçen çözüm. İki ayrı denklem, ikisi de tam.`}</p>`;
    }
    ciz();
  };
})();

/* Konu 6 arayüzleri: carpanGor, carpanKarar, usAra, carpanOynat
   Denklem verisindeki "s" dizileri tex/dogrula/konu06.py tarafından sympy ile sınanır. */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas } = G;
  const yv = (v, a, b, q = 4) => Math.min(b, Math.max(a, Math.round(v * q) / q));
  const fn = (t) => new Function('x', 'y', `with(Math){return ${t.replace(/\^/g, '**')}}`);
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));

  // ---------------------------------------------------------------- 1) çarpan neyi değiştirir
  // mu: [ifade, iyi mi]; mt: [ad, tex, (muM)_y tex, (muN)_x tex, açıklama]
  const GOR = [
    { ad: 'y dx + 2x dy = 0', s: ['y', '2*x', 'x*y^2'], t: 'y\\,dx+2x\\,dy=0', x: [-0.3, 4.2], y: [-0.35, 3.2], C: [0.25, 1, 2, 4, 8, 14, 22], p: [1, 2],
      mu: [['1', 0], ['y', 1], ['1/sqrt(x)', 1], ['1/(x*y)', 1], ['x', 0]],
      mt: [['1', '1', '1', '2'], ['y', 'y', '2y', '2y'], ['1/√x', '\\frac1{\\sqrt x}', '\\frac1{\\sqrt x}', '\\frac1{\\sqrt x}'], ['1/(xy)', '\\frac1{xy}', '0', '0'], ['x', 'x', 'x', '4x']] },
    { ad: '6xy dx + (4y + 9x²) dy = 0', s: ['6*x*y', '4*y+9*x^2', '3*x^2*y^3+y^4'], t: '6xy\\,dx+(4y+9x^2)\\,dy=0', x: [-0.2, 2.6], y: [-0.22, 2], C: [0.02, 0.2, 1, 3, 7, 14, 28, 50], p: [1, 1],
      mu: [['1', 0], ['y', 0], ['y^2', 1], ['x^2', 0]],
      mt: [['1', '1', '6x', '18x'], ['y', 'y', '12xy', '18xy'], ['y²', 'y^2', '18xy^2', '18xy^2'], ['x²', 'x^2', '6x^3', '8xy+36x^3']] },
    { ad: '(y² + x²y) dx + (x³ − 2xy) dy = 0', s: ['y^2+x^2*y', 'x^3-2*x*y', 'x*y-y^2/x'], t: '(y^2+x^2y)\\,dx+(x^3-2xy)\\,dy=0', x: [-0.25, 3.2], y: [-0.45, 4], C: [-12, -5, -2, -0.6, 0.6, 2, 4], p: [2, 1],
      mu: [['1', 0], ['1/x', 0], ['1/x^2', 1], ['y', 0]],
      mt: [['1', '1', '2y+x^2', '3x^2-2y'], ['1/x', '\\frac1x', '\\frac{2y}x+x', '2x'], ['1/x²', '\\frac1{x^2}', '\\frac{2y}{x^2}+1', '\\frac{2y}{x^2}+1'], ['y', 'y', '3y^2+2x^2y', '3x^2y-2y^2']] },
  ];
  V.reg.carpanGor = function (host) {
    const c = G.kart(host, 'Çarpan neyi değiştirir, neyi değiştirmez?');
    let q = GOR[0];
    let i = 0;
    let [x0, y0] = q.p;
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    GOR.forEach((d, j) => s.append(new Option(d.ad, j)));
    ust.append(s);
    c.append(ust);
    const u2 = el('div', 'gr-sat k6-mu');
    c.append(u2);
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const duz = (W) => G.duzlem({ W, H: Math.round(Math.min(380, Math.max(270, W * 0.76))), x: q.x, y: q.y });
    // Çapraz türevler: orta fark, polinom ve kökler için yeterli
    const h = 1e-4;
    const turev = (f, dx, dy) => (f(x0 + dx * h, y0 + dy * h) - f(x0 - dx * h, y0 - dy * h)) / (2 * h);
    const ok = (D, vx, vy, boy, cls) => {
      const L = Math.hypot(vx, vy);
      if (L < 1e-9) return;
      const ex = D.sx(1) - D.sx(0);
      const ey = D.sy(0) - D.sy(1);
      // eğriye dik görünsün diye eksen ölçeklerine göre düzelt
      const [px, py] = [vx / ex, vy / ey];
      const P = Math.hypot(px * ex, py * ey);
      const [bx, by] = [x0 + (px * boy) / P, y0 + (py * boy) / P];
      const a = Math.atan2(py * ey, px * ex);
      const uc = (f) => [bx - (9 * Math.cos(a + f)) / ex, by - (9 * Math.sin(a + f)) / ey];
      D.cizgi([[x0, y0], [bx, by]], cls).cizgi([uc(0.45), [bx, by], uc(-0.45)], cls);
    };
    const sahne = G.sahne(sol, (W) => {
      const D = duz(W);
      const [M, N, F] = q.s.map(fn);
      const kut = [1e-3, q.x[1], 1e-3, q.y[1]];
      q.C.forEach((k) => G.kontur(D, kut, F, k, '', 60));
      G.kontur(D, kut, F, F(x0, y0), 'ana', 110);
      const mu = fn(q.mu[i][0])(x0, y0);
      const boy = 26;
      ok(D, M(x0, y0), N(x0, y0), boy, 'k6-once');
      ok(D, M(x0, y0), N(x0, y0), Math.min(96, Math.max(9, boy * mu)), 'k6-sonra');
      const sag = x0 > q.x[1] * 0.2; // sol alt köşe: eğri ve oktan uzak
      D.nokta(x0, y0).yazi(x0, y0, `(${say(x0)}; ${say(y0)})`, 'vur', sag ? -11 : 9, q === GOR[2] && sag ? -9 : 21, sag ? 'end' : 'start');
      return D.svg(`${q.ad} çözüm eğrileri, seçili nokta (${say(x0)}; ${say(y0)}), çarpan ${q.mt[i][0]}`);
    }, (px, py, W) => {
      const D = duz(W);
      x0 = yv(D.tx(px), 0.25, Math.floor(q.x[1] * 4) / 4 - 0.25);
      y0 = yv(D.ty(py), 0.25, Math.floor(q.y[1] * 4) / 4 - 0.25);
      kx.set(x0);
      ky.set(y0);
      ciz();
    });
    const ac = G.canli();
    g.append(ac);
    const lej = el('div', 'k6-lej', `<span><i class="a"></i>(M, N) oku</span><span><i class="b"></i>(μM, μN) oku</span>`);
    sol.append(lej);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kx = G.kaydir(r, 'x₀ =', { min: 0.25, max: 4, step: 0.25, val: x0 }, (v) => ((x0 = v), ciz()));
    const ky = G.kaydir(r, 'y₀ =', { min: 0.25, max: 3, step: 0.25, val: y0 }, (v) => ((y0 = v), ciz()));
    function denklem() {
      [x0, y0] = q.p;
      i = 0;
      u2.innerHTML = '';
      G.secim(u2, 'Çarpan seç', q.mt.map((t, j) => [String(j), `μ = ${t[0]}`]), '0', (v) => ((i = +v), ciz()));
      [[kx, q.x, x0], [ky, q.y, y0]].forEach(([k, [, b], v]) => {
        k.el.querySelector('input').max = Math.floor(b * 4) / 4 - 0.25;
        k.set(v);
      });
      ciz();
    }
    s.onchange = () => {
      q = GOR[+s.value];
      denklem();
    };
    const yak = (v) => (Math.abs(v - Math.round(v * 100) / 100) < 1e-6 ? '=' : '\\approx') + String(Math.round(v * 100) / 100 || 0).replace('.', '{,}');
    // sabit türevde ("0" gibi) aynı sayıyı iki kez yazma
    const deger = (t, v) => (/^-?\d+$/.test(t) ? t : t + yak(v));
    function ciz() {
      sahne();
      const [M, N] = q.s.map(fn);
      const mu = fn(q.mu[i][0]);
      const [mv, nv, u] = [M(x0, y0), N(x0, y0), mu(x0, y0)];
      const a = turev((X, Y) => mu(X, Y) * M(X, Y), 0, 1);
      const b = turev((X, Y) => mu(X, Y) * N(X, Y), 1, 0);
      const [, t, ty, tx] = q.mt[i];
      const iyi = q.mu[i][1];
      const tek = i === 0;
      let H = `<p>${mat(q.t)}</p><p class="k6-bas">Değişmeyen: eğim</p><p>${
        Math.abs(nv) < 1e-9 ? `${mat('N=0')}: teğet dikey. Çarpan bunu da değiştirmez.` : tek ? mat(`-\\frac MN${yak(-mv / nv)}`) : mat(`-\\frac{\\mu M}{\\mu N}=-\\frac MN${yak(-mv / nv)}`)
      }</p>`;
      H += `<p class="k6-bas">Değişen: okun boyu ve türevler</p>`;
      H += tek ? `<p>${mat('\\mu=1')}: denklem olduğu gibi.</p>` : `<p>${mat(`\\mu=${t}${yak(u)}`)}. Ok ${Math.abs(u - 1) < 1e-9 ? 'bu noktada aynı boyda kalır' : u > 1 ? `${say(u)} katına uzar` : `${say(u)} katına kısalır`}, yönü aynı kalır.</p>`;
      const [L1, L2] = tek ? ['M_y', 'N_x'] : ['(\\mu M)_y', '(\\mu N)_x'];
      H += `<p>${mat(`${L1}=${deger(ty, a)}`)}<br>${mat(`${L2}=${deger(tx, b)}`)}</p>`;
      const es = Math.abs(a - b) < 1e-5;
      H += iyi
        ? `<p class="gr-hukum ok">Fark her noktada 0: tam oldu</p><p>İki türev aynı ifade. Noktayı oynat, eşitlik bozulmaz. Bu ${mat('\\mu')} bir integral çarpanıdır.</p>`
        : es
          ? `<p class="gr-hukum ara">Bu noktada rastlantıyla eşit</p><p>İfadeler farklı. Noktayı oynatınca eşitlik bozulur, ${tek ? 'denklem tam değildir' : 'bu çarpan işe yaramaz'}.</p>`
          : `<p class="gr-hukum kotu">Fark ${say(a - b)}: tam değil</p><p>${tek ? 'Yukarıdan bir çarpan seç ve farkın ne olduğuna bak.' : 'Eğriler ve eğim yine aynı, ama bu çarpan türevleri eşitlemedi.'}</p>`;
      ac.innerHTML = H;
    }
    denklem();
  };

  // ---------------------------------------------------------------- 2) karar arayüzü
  // s: [M, N, fark, M_y, N_x, kesir, mu]; c: N | M | iki | yok
  // F: fark şıkları, U: çarpan şıkları (ilki doğru; ikincisi yanlışsa nedeni); b1, b2: iki bölme; y: çarpılmış denklemin ortak türevi
  const KAR = [
    { ad: '(4xy + 3y² − x) dx + x(x + 2y) dy = 0', c: 'N', s: ['4*x*y+3*y^2-x', 'x*(x+2*y)', '2*(x+2*y)', '4*x+6*y', '2*x+2*y', '2/x', 'x^2'],
      d: '(4xy+3y^2-x)\\,dx+x(x+2y)\\,dy=0', My: '4x+6y', Nx: '2x+2y',
      F: [['2(x+2y)'], ['-2(x+2y)', 'Sıra ters: önce \\(M_y\\) yazılır, ondan \\(N_x\\) çıkarılır.'], ['6x+8y', 'Türevler toplanmış, çıkarılması gerekir.']],
      b1: '\\frac{2\\cancel{(x+2y)}}{x\\cancel{(x+2y)}}=\\frac2x', b2: '\\frac{2(x+2y)}{-(4xy+3y^2-x)}',
      U: [['x^2'], ['2x', '\\(e^{2\\ln x}\\) ifadesinde 2 çarpan değil üs olur.'], ['e^{2/x}', 'Önce \\(\\frac2x\\) kesrinin integrali alınır.']], y: '4x^3+6x^2y' },
    { ad: 'xy dx + (2x² + 3y² − 20) dy = 0', c: 'M', s: ['x*y', '2*x^2+3*y^2-20', '-3*x', 'x', '4*x', '3/y', 'y^3'],
      d: 'xy\\,dx+(2x^2+3y^2-20)\\,dy=0', My: 'x', Nx: '4x',
      F: [['-3x'], ['3x', 'Sıra ters: \\(M_y-N_x=x-4x\\).'], ['y-4x', '\\(M_y\\) için \\(y\\)\'ye göre türev alınır: \\((xy)_y=x\\).']],
      b1: '\\frac{-3x}{2x^2+3y^2-20}', b2: '\\frac{-3\\cancel x}{-\\cancel xy}=\\frac3y',
      U: [['y^3'], ['y^{-3}', '\\(-M\\) yerine \\(M\\)\'ye bölersen işaret ters çıkar.'], ['3y', '3 çarpan değil üs olur: \\(e^{3\\ln y}=y^3\\).']], y: '4xy^3' },
    { ad: '(x + y)y dx + (2y + x − 1) dy = 0', c: 'N', s: ['(x+y)*y', '2*y+x-1', 'x+2*y-1', 'x+2*y', '1+0*x', '1+0*x', 'exp(x)'],
      d: '(x+y)y\\,dx+(2y+x-1)\\,dy=0', My: 'x+2y', Nx: '1',
      F: [['x+2y-1'], ['x+2y+1', 'İşaret: \\(N_x=1\\) çıkarılır.'], ['x+y-1', '\\((xy+y^2)_y=x+2y\\), \\(y^2\\)\'nin türevi \\(2y\\)\'dir.']],
      b1: '\\frac{x+2y-1}{2y+x-1}=1', b2: '\\frac{x+2y-1}{-(x+y)y}',
      U: [['e^x'], ['x', '1\'in integrali \\(x\\), ama çarpan \\(e^{x}\\)\'tir.'], ['1', 'Kesir 1 çıktı, çarpan değil. Önce integral, sonra \\(e\\) üssü.']], y: 'xe^x+2ye^x' },
    { ad: '(y⁴ + xy) dx + (xy³ − x²) dy = 0', c: 'M', s: ['y^4+x*y', 'x*y^3-x^2', '3*(y^3+x)', '4*y^3+x', 'y^3-2*x', '-3/y', 'y^-3'],
      d: '(y^4+xy)\\,dx+(xy^3-x^2)\\,dy=0', My: '4y^3+x', Nx: 'y^3-2x',
      F: [['3(y^3+x)'], ['3y^3-x', 'Eksi, \\(-2x\\)\'e de dağılır: \\(x-(-2x)=3x\\).'], ['5y^3-x', 'Türevler toplanmış, çıkarılması gerekir.']],
      b1: '\\frac{3(y^3+x)}{x(y^3-x)}', b2: '\\frac{3\\cancel{(y^3+x)}}{-y\\cancel{(y^3+x)}}=-\\frac3y',
      not: '\\(y^3+x\\) ile \\(y^3-x\\) aynı çarpan değildir, sadeleşmez.',
      U: [['y^{-3}'], ['y^3', 'Eksi işareti kayboldu: \\(e^{-3\\ln y}=y^{-3}\\).'], ['-y^3', 'Eksi, üssün işaretidir, çarpanın önüne geçmez.']], y: '1-\\frac{2x}{y^3}', kayip: 1 },
    { ad: '(x² + y + x² ln x) dx − x dy = 0', c: 'N', s: ['x^2+y+x^2*log(x)', '-x', '2+0*x', '1+0*x', '-1+0*x', '-2/x', 'x^-2'],
      d: '(x^2+y+x^2\\ln x)\\,dx-x\\,dy=0', My: '1', Nx: '-1',
      F: [['2'], ['0', '\\(N=-x\\), türevi \\(-1\\). \\(1-(-1)=2\\).'], ['-2', 'Sıra ters: \\(M_y-N_x=1-(-1)\\).']],
      b1: '\\frac2{-x}=-\\frac2x', b2: '\\frac2{-(x^2+y+x^2\\ln x)}',
      U: [['\\frac1{x^2}'], ['x^2', 'Paydadaki \\(N=-x\\) eksili. Kesir \\(-\\frac2x\\).'], ['-2x', '\\(-2\\) çarpan değil üs olur.']], y: '\\frac1{x^2}' },
    { ad: '(x − x²y³) dy − (y + xy⁴) dx = 0', c: 'M', s: ['-y-x*y^4', 'x-x^2*y^3', '-2*(1+x*y^3)', '-1-4*x*y^3', '1-2*x*y^3', '-2/y', 'y^-2'],
      d: '(x-x^2y^3)\\,dy-(y+xy^4)\\,dx=0', My: '-1-4xy^3', Nx: '1-2xy^3',
      F: [['-2(1+xy^3)'], ['-6xy^3', '\\(-1-1=-2\\) unutulmuş, \\(xy^3\\)\'lüler toplanmış.'], ['2(1+xy^3)', '\\(M\\) işaretiyle okunur: \\(M=-(y+xy^4)\\).']],
      b1: '\\frac{-2(1+xy^3)}{x(1-xy^3)}', b2: '\\frac{-2\\cancel{(1+xy^3)}}{y\\cancel{(1+xy^3)}}=-\\frac2y',
      not: '\\(M=-y-xy^4\\) olduğundan \\(-M=y(1+xy^3)\\) artılıdır.',
      U: [['\\frac1{y^2}'], ['y^2', 'Eksi işareti kayboldu.'], ['e^{-2y}', '\\(-\\frac2y\\)\'nin integrali \\(-2\\ln y\\)\'dir, \\(-2y\\) değil.']], y: '\\frac1{y^2}-2xy', kayip: 1 },
    { ad: 'cos x dx + (1 + 2/y) sin x dy = 0', c: 'iki', s: ['cos(x)', '(1+2/y)*sin(x)', '-(1+2/y)*cos(x)', '0*x', '(1+2/y)*cos(x)', '-cos(x)/sin(x)', '1/sin(x)'],
      d: '\\cos x\\,dx+\\Big(1+\\frac2y\\Big)\\sin x\\,dy=0', My: '0', Nx: '\\Big(1+\\frac2y\\Big)\\cos x',
      F: [['-\\Big(1+\\frac2y\\Big)\\cos x'], ['\\Big(1+\\frac2y\\Big)\\cos x', '\\(0\\)\'dan çıkarınca eksi kalır.'], ['-\\sin x', '\\(M=\\cos x\\) içinde \\(y\\) yok, \\(M_y=0\\).']],
      b1: '\\frac{-\\cancel{(1+\\frac2y)}\\cos x}{\\cancel{(1+\\frac2y)}\\sin x}=-\\frac{\\cos x}{\\sin x}', b2: '\\frac{-(1+\\frac2y)\\cancel{\\cos x}}{-\\cancel{\\cos x}}=1+\\frac2y',
      U: [['y^2e^y\\ \\text{ya da}\\ \\frac1{\\sin x}'], ['e^y+y^2', 'Üsteki toplam çarpım olur: \\(e^{y+2\\ln y}=e^y\\cdot y^2\\).'], ['\\sin x', '\\(e^{-\\ln|\\sin x|}=\\frac1{\\sin x}\\), eksi kaybolmuş.']], y: '(y^2+2y)e^y\\cos x\\ \\ (\\mu=y^2e^y)' },
    { ad: '6xy dx + (4y + 9x²) dy = 0', c: 'M', s: ['6*x*y', '4*y+9*x^2', '-12*x', '6*x', '18*x', '2/y', 'y^2'],
      d: '6xy\\,dx+(4y+9x^2)\\,dy=0', My: '6x', Nx: '18x',
      F: [['-12x'], ['12x', 'Sıra ters: \\(6x-18x\\).'], ['6x-18x-4', '\\(4y\\) içinde \\(x\\) yok, \\(x\\)\'e göre türevi 0\'dır.']],
      b1: '\\frac{-12x}{4y+9x^2}', b2: '\\frac{-12\\cancel x}{-6\\cancel xy}=\\frac2y',
      U: [['y^2'], ['y^{-2}', '\\(-M\\) yerine \\(M\\)\'ye bölersen işaret ters çıkar.'], ['e^{2y}', '\\(\\frac2y\\)\'nin integrali \\(2\\ln y\\)\'dir.']], y: '18xy^2' },
    { ad: '(e²ˣ + 3y) dx + dy = 0', c: 'N', s: ['exp(2*x)+3*y', '1+0*x', '3+0*x', '3+0*x', '0*x', '3+0*x', 'exp(3*x)'],
      d: '(e^{2x}+3y)\\,dx+dy=0', My: '3', Nx: '0',
      F: [['3'], ['2e^{2x}+3', '\\(e^{2x}\\) içinde \\(y\\) yok, \\(y\\)\'ye göre türevi 0\'dır.'], ['2', '\\(N=1\\) sabittir, türevi \\(0\\)\'dır, \\(1\\) değil.']],
      b1: '\\frac31=3', b2: '\\frac3{-(e^{2x}+3y)}',
      U: [['e^{3x}'], ['x^3', 'Kesir \\(\\frac3x\\) olsaydı \\(x^3\\) olurdu. Burada sabit 3.'], ['3x', 'Bu yalnız integral. \\(e\\) üssü alınmamış.']], y: '3e^{3x}' },
    { ad: '(3y + 4xy²) dx + (2x + 3x²y) dy = 0', c: 'yok', s: ['3*y+4*x*y^2', '2*x+3*x^2*y', '1+2*x*y', '3+8*x*y', '2+6*x*y'],
      d: '(3y+4xy^2)\\,dx+(2x+3x^2y)\\,dy=0', My: '3+8xy', Nx: '2+6xy',
      F: [['1+2xy'], ['5+14xy', 'Türevler toplanmış, çıkarılması gerekir.'], ['1-2xy', '\\(8xy-6xy=+2xy\\).']],
      b1: '\\frac{1+2xy}{x(2+3xy)}', b2: '\\frac{1+2xy}{-y(3+4xy)}',
      U: [['x^2y'], ['x^2', 'İki bölme de temiz çıkmadı. Yalnız \\(x\\)\'e bağlı çarpan yok.'], ['y', 'İki bölme de temiz çıkmadı. Yalnız \\(y\\)\'ye bağlı çarpan yok.']], us: '\\(1+2xy=m(2+3xy)-n(3+4xy)\\) eşitliğinden \\(m=2\\), \\(n=1\\).', y: '6x^2y+12x^3y^2' },
    { ad: '(sin²x + cos²y) dx − tan x · sin 2y dy = 0', c: 'N', s: ['sin(x)^2+cos(y)^2', '-tan(x)*sin(2*y)', 'sin(2*y)*tan(x)^2', '-sin(2*y)', '-sin(2*y)/cos(x)^2', '-tan(x)', 'cos(x)'],
      d: '(\\sin^2x+\\cos^2y)\\,dx-\\tan x\\,\\sin2y\\,dy=0', My: '-\\sin2y', Nx: '-\\sec^2x\\,\\sin2y',
      F: [['\\sin2y\\,\\tan^2x'], ['-\\sin2y\\,\\tan^2x', 'Sıra ters. \\(\\sec^2x-1=\\tan^2x\\) artılı kalır.'], ['\\sin2y\\,\\sec^2x', '\\(M_y=-\\sin2y\\) terimi unutulmuş.']],
      b1: '\\frac{\\cancel{\\sin2y}\\,\\tan^2x}{-\\tan x\\,\\cancel{\\sin2y}}=-\\tan x', b2: '\\frac{\\sin2y\\,\\tan^2x}{-(\\sin^2x+\\cos^2y)}',
      U: [['\\cos x'], ['\\frac1{\\cos x}', '\\(\\int-\\tan x\\,dx=+\\ln|\\cos x|\\).'], ['-\\sec^2x', 'Bu bir türev. Burada integral gerekir.']], y: '-\\cos x\\,\\sin2y' },
  ];
  const KARAR = [['N', "N'ye bölünce yalnız x"], ['M', "−M'ye bölünce yalnız y"], ['iki', 'İkisi de temiz'], ['yok', 'İkisi de değil']];
  V.reg.carpanKarar = function (host) {
    const c = G.kart(host, 'Hangi çarpan? Fark, iki bölme, karar');
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    KAR.forEach((d, i) => s.append(new Option(`${i + 1}. ${d.ad}`, i)));
    ust.append(s);
    G.dugme(ust, 'Sıradaki denklem', () => sec((+s.value + 1) % KAR.length));
    const den = el('div', 'gr-sat');
    const oz = el('ul', 'k1-ozet');
    const tab = el('div', 'k6-bol');
    const soru = el('div');
    c.append(ust, den, oz, tab, soru);
    s.onchange = () => sec(+s.value);
    let D;
    let adim;
    let ver;
    const xy = () => [D.c === 'N' || D.c === 'iki', D.c === 'M' || D.c === 'iki'];
    const ADIM = [
      { ad: 'Fark', s: () => `${mat('M_y=' + D.My)} ve ${mat('N_x=' + D.Nx)}. ${mat('M_y-N_x')} hangisi?`, o: () => D.F.map(([t, n]) => [mat(t), n]), d: () => `${mat('M_y-N_x=' + D.F[0][0])}. Eşit değiller, denklem tam değil. Farkı çarpanlarına ayrılmış yazmak bölmeyi kolaylaştırır.` },
      {
        ad: 'Bölme',
        s: () => `Farkı önce ${mat('N')}'ye, sonra ${mat('-M')}'ye böl. Hangisi tek değişkenli kalıyor?`,
        o: () => {
          const k = KARAR.find((q) => q[0] === D.c);
          return [k, ...KARAR.filter((q) => q !== k)].map(([, t], i) => [t, i ? 'Aşağıdaki iki kesre bak.' : '']);
        },
        d: () => {
          const [a, b] = xy();
          return (a && b ? 'İki kesir de tek değişkenli. İstediğini seç, iki ayrı çarpan bulursun.' : a ? `İlk kesirde ${mat('y')} kalmadı: çarpan ${mat('\\mu(x)')}. İkinciye bakmaya gerek yoktu.` : b ? `İlk kesirde ${mat('y')} kaldı, ikincisinde ${mat('x')} kalmadı: çarpan ${mat('\\mu(y)')}.` : `İkisinde de iki değişken birden var. Tek değişkenli çarpan yok, ${mat('\\mu=x^my^n')} denenir.`) + (D.not ? ' ' + met(D.not) : '');
        },
      },
      { ad: 'Çarpan', s: () => (D.c === 'yok' ? `${mat('\\mu=x^my^n')} biçiminde hangisi çalışır?` : `Kesrin integralini al, ${mat('e')} üssünü yaz. ${mat('\\mu')} hangisi?`), o: () => D.U.map(([t, n]) => [mat(t), n]),
        d: () => `${mat('\\mu=' + D.U[0][0])}. ${D.us ? met(D.us) + ' ' : ''}Çarpılmış denklemde iki türev de ${mat(D.y)}: <b>tam oldu</b>.${D.kayip ? ` Bölerken ${mat('y=0')} çözümü kaybolur, cevaba ayrıca yazılır.` : ''}` },
    ];
    const satir = (ad, t, temiz, tek, kalan) => `<div class="k6-kes ${temiz ? 'iyi' : ''}"><h5>${ad}</h5><div class="k6-f">${mat('\\displaystyle ' + t)}</div><p>${temiz ? `✓ ${tek}` : `✗ ${kalan}`}</p></div>`;
    function sec(i) {
      s.value = i;
      D = KAR[i];
      adim = 0;
      ver = null;
      ciz();
    }
    function ciz(odak) {
      den.innerHTML = matd(D.d);
      oz.innerHTML = ADIM.map((a, i) => `<li class="${i === adim ? 'on' : ''}">${i + 1}. ${a.ad}</li>`).join('');
      const acik = adim > 1 || (adim === 1 && ver !== null);
      const [a, b] = xy();
      const kx = D.b1.endsWith('=1') || D.b1.endsWith('=3') ? 'sabit, içinde y yok' : 'yalnız x';
      tab.innerHTML = acik ? satir(`i) ${mat('\\frac{M_y-N_x}{N}')}`, D.b1, a, kx, 'y kaldı') + satir(`ii) ${mat('\\frac{M_y-N_x}{-M}')}`, D.b2, b, 'yalnız y', 'x kaldı') : '';
      tab.style.display = acik ? '' : 'none';
      soru.innerHTML = '';
      const A = ADIM[adim];
      soru.append(el('p', 'k1-soru', A.s()));
      const O = A.o();
      const sira = adim === 1 ? KARAR.map(([, t]) => O.findIndex((q) => q[0] === t)) : O.map((_, j) => (j + KAR.indexOf(D) + adim) % O.length);
      const r = el('div', 'k1-sec');
      sira.forEach((j) => {
        const d = G.dugme(r, O[j][0], () => {
          ver = j;
          ciz(true);
        }, ver === null ? 'primary-soft' : j === 0 ? 'dogru' : j === ver ? 'yanlis' : '');
        d.disabled = ver !== null;
      });
      soru.append(r);
      const ac = G.canli();
      soru.append(ac);
      if (ver === null) {
        if (adim === 0) ac.innerHTML = '<p class="gr-not">Önce kendin cevapla. Yanlışsa hangi kuralın atlandığı yazılır.</p>';
        return;
      }
      ac.innerHTML = `<p class="gr-hukum ${ver === 0 ? 'ok' : 'kotu'}">${ver === 0 ? 'Doğru' : 'Değil. ' + met(O[ver][1])}</p><p>${A.d()}</p>`;
      const son = adim === 2;
      const d = G.dugme(soru, son ? 'Sıradaki denklem' : 'Sonraki adım', () => {
        if (son) sec((KAR.indexOf(D) + 1) % KAR.length);
        else {
          adim++;
          ver = null;
          ciz();
        }
        soru.querySelector('.k1-sec button').focus({ preventScroll: true });
      }, 'primary');
      if (odak) d.focus({ preventScroll: true });
    }
    sec(0);
  };

  // ---------------------------------------------------------------- 3) x^m y^n arama
  // t: her ortak kuvvet için a: M'deki, b: N'deki katsayı; k: [i, j] kuvvetleri; koşul a(n+j+1) = b(m+i+1); c = a(j+1) - b(i+1)
  const US = [
    { ad: '(3y + 4xy²) dx + (2x + 3x²y) dy = 0', s: ['3*y+4*x*y^2', '2*x+3*x^2*y'], t: [{ k: [0, 0], a: 3, b: 2, c: 1 }, { k: [1, 1], a: 4, b: 3, c: 2 }], h: [2, 1], F: 'x^3y^2+x^4y^3=C', d: '(3y+4xy^2)\\,dx+(2x+3x^2y)\\,dy=0' },
    { ad: 'Soru 6.15: y(xy + 3) dx + x(3 + 4xy) dy = 0', s: ['y*(x*y+3)', 'x*(3+4*x*y)'], t: [{ k: [0, 0], a: 3, b: 3, c: 0 }, { k: [1, 1], a: 1, b: 4, c: -6 }], h: [-2, -2], F: '\\ln|x|+4\\ln|y|-\\frac3{xy}=C', d: 'y(xy+3)\\,dx+x(3+4xy)\\,dy=0' },
    { ad: 'Soru 6.8: (2xy + 4x³y²) dx + (3x² + 4x⁴y) dy = 0', s: ['2*x*y+4*x^3*y^2', '3*x^2+4*x^4*y'], t: [{ k: [1, 0], a: 2, b: 3, c: -4 }, { k: [3, 1], a: 4, b: 4, c: -8 }], h: [0, 2], F: 'x^2y^3+x^4y^4=C', d: '(2xy+4x^3y^2)\\,dx+(3x^2+4x^4y)\\,dy=0' },
    { ad: 'y dx + 2x dy = 0', s: ['y', '2*x'], t: [{ k: [0, 0], a: 1, b: 2, c: -1 }], h: [0, 1], F: 'xy^2=C', d: 'y\\,dx+2x\\,dy=0' },
    { ad: 'Soru 6.16: −y dx + x dy = 0', s: ['-y', 'x'], t: [{ k: [0, 0], a: -1, b: 1, c: -2 }], h: [-1, -1], F: 'y=Cx', d: '-y\\,dx+x\\,dy=0' },
  ];
  const kuv = (h, v) => (v === 0 ? '' : v === 1 ? h : `${h}^{${v}}`);
  const usTex = (p, q) => {
    const [P, Q] = [[p, 'x'], [q, 'y']].reduce(([a, b], [v, h]) => (v > 0 ? [a + kuv(h, v), b] : v < 0 ? [a, b + kuv(h, -v)] : [a, b]), ['', '']);
    return Q ? `\\frac{${P || 1}}{${Q}}` : P || '1';
  };
  const ust2 = (h, k) => (k === 0 ? `${h}` : `${h}+${k}`);
  V.reg.usAra = function (host) {
    const c = G.kart(host, 'm ve n değerini ara');
    let q = US[0];
    let m = 0;
    let n = 0;
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    US.forEach((d, j) => s.append(new Option(d.ad, j)));
    s.onchange = () => {
      q = US[+s.value];
      git(0, 0);
    };
    ust.append(s);
    c.append(ust);
    const g = el('div', 'gr-iki');
    g.style.marginTop = '12px';
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const duz = (W) => G.duzlem({ W, H: Math.round(Math.min(370, Math.max(270, W * 0.8))), x: [-3.6, 3.6], y: [-3.6, 3.6], xad: 'm', yad: 'n', xadim: 1, yadim: 1 });
    const kalan = (t) => t.a * n - t.b * m + t.c;
    const sahne = G.sahne(sol, (W) => {
      const D = duz(W);
      q.t.forEach((t, j) => D.egri((x) => (t.b * x - t.c) / t.a, j ? 'k6-iki' : 'ana'));
      const iyi = q.t.every((t) => kalan(t) === 0);
      const sag = m > 1;
      D.nokta(m, n, iyi ? 'ok' : 'kotu').yazi(m, n, `(${say(m)}; ${say(n)})`, iyi ? 'ok' : 'vur', sag ? -11 : 11, n > 2 ? 22 : -11, sag ? 'end' : 'start');
      return D.svg(`m n düzleminde tamlık doğruları, seçili nokta m = ${say(m)}, n = ${say(n)}`);
    }, (px, py, W) => {
      const D = duz(W);
      git(yv(D.tx(px), -3, 3, 1), yv(D.ty(py), -3, 3, 1));
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const km = G.kaydir(r, 'm =', { min: -3, max: 3, val: m }, (v) => ((m = v), ciz()));
    const kn = G.kaydir(r, 'n =', { min: -3, max: 3, val: n }, (v) => ((n = v), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    G.dugme(r2, 'Çalışan bir çarpan göster', () => git(...q.h), 'primary-soft');
    function git(a, b) {
      m = a;
      n = b;
      km.set(m);
      kn.set(n);
      ciz();
    }
    function ciz() {
      sahne();
      const iyi = q.t.every((t) => kalan(t) === 0);
      const kac = q.t.filter((t) => kalan(t) === 0).length;
      let H = `<p>${mat(q.d)}</p><p>${mat(`\\mu=x^{${m}}y^{${n}}=${usTex(m, n)}`)}</p><p>Katsayılar (solda ${mat('(\\mu M)_y')}, sağda ${mat('(\\mu N)_x')}):</p>`;
      q.t.forEach((t, j) => {
        const L = t.a * (n + t.k[1] + 1);
        const R = t.b * (m + t.k[0] + 1);
        const on = (k, h) => (k === 1 ? '' : k === -1 ? '-' : k) + (Math.abs(k) === 1 ? h.replace(/^\(|\)$/g, (z) => (k === 1 ? '' : z)) : h);
        const kosul = `${on(t.a, `(${ust2('n', t.k[1] + 1)})`)}=${on(t.b, `(${ust2('m', t.k[0] + 1)})`)}`;
        H += `<div class="k6-kat ${j ? 'iki' : ''}"><div>${mat(`${t.k[0] ? `x^{${ust2('m', t.k[0])}}` : 'x^m'}${t.k[1] ? `y^{${ust2('n', t.k[1])}}` : 'y^n'}:`)} ${mat(kosul)}</div><div>${mat(`${tsay(L)}${L === R ? '=' : '\\neq'}${tsay(R)}`)} ${L === R ? '<b class="ok">✓</b>' : '<b class="kotu">✗</b>'}</div></div>`;
      });
      if (iyi)
        H += `<p class="gr-hukum ok">Çarpan bulundu: test tutuyor</p><p>${q.t.length > 1 ? 'Nokta iki doğrunun kesişiminde. İki koşul birden sağlandı, başka bir m, n çifti yok.' : 'Tek koşul var, tek doğru var. Doğrunun <b>her noktası</b> bir çarpan verir: bu denklemin sonsuz çarpanı var.'}</p><p>${q.t.length > 1 ? 'Çözüm:' : 'Hangi çarpanı seçersen seç, eğriler aynı:'}</p>${matd(q.F)}`;
      else
        H += `<p class="gr-hukum ${kac ? 'ara' : 'kotu'}">${kac ? 'Bir koşul sağlandı, öteki sağlanmadı' : q.t.length > 1 ? 'İki koşul da sağlanmadı' : 'Koşul sağlanmadı'}</p><p>${kac ? 'Nokta bir doğrunun üstünde. O doğru boyunca ilerle, öteki doğruyla kesiştiği yere git.' : 'Noktayı doğrunun üzerine getir. Bir doğru, bir kuvvetin katsayılarını eşitleyen bütün m, n çiftleridir.'}</p>`;
      ac.innerHTML = H;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 4) çözüm oynatıcısı
  // s: [M, N, mu, F]; a: satırlar [etiket, parçalar, açıklama]; parça: tex ya da [tex, sınıf]
  const OY = [
    { ad: 'Soru 6.1: (4xy + 3y² − x) dx + x(x + 2y) dy = 0', s: ['4*x*y+3*y^2-x', 'x*(x+2*y)', 'x^2', 'x^4*y+x^3*y^2-x^4/4'], a: [
      ['Denklem', ['(4xy+3y^2-x)\\,dx', '+(x^2+2xy)\\,dy=0'], '<b>M ve N\'yi oku.</b> \\(N=x(x+2y)=x^2+2xy\\).'],
      ['Test', ['M_y=4x+6y', ['\\neq', 'k6-kir'], 'N_x=2x+2y'], '<b>Tam mı?</b> İki türev farklı, tam değil. İntegral çarpanı arayacağız.'],
      ['Fark', ['M_y-N_x=2x+4y=2(x+2y)'], '<b>Çarpanlarına ayır.</b> Böylece bölerken neyin sadeleşeceği görünür.'],
      ['i) N\'ye böl', ['\\frac{2\\cancel{(x+2y)}}{x\\cancel{(x+2y)}}=', ['\\frac2x', 'k6-iyi']], 'Geriye yalnız \\(x\\) kaldı. Çarpan \\(\\mu(x)\\) olacak, ikinci bölmeye gerek yok.'],
      ['Çarpan', ['\\mu=e^{\\int\\frac2x\\,dx}=e^{2\\ln|x|}=', ['x^2', 'k6-mu2']], '<b>2 üs oldu.</b> \\(2\\ln|x|=\\ln x^2\\), sonra \\(e\\) ile \\(\\ln\\) birbirini götürdü.'],
      ['Çarp', ['(4x^3y+3x^2y^2-x^3)\\,dx', '+(x^4+2x^3y)\\,dy=0'], '<b>Her terimi çarp.</b> Hem \\(M\\) hem \\(N\\), terim terim.'],
      ['Yeniden test', ['4x^3+6x^2y', ['=', 'k6-iyi'], '4x^3+6x^2y'], '<b>Yeni M ve N ile.</b> Eşit, artık tam. Eşit çıkmasaydı geri dönüp hatayı arardık.'],
      ['x\'e göre integral', ['F=x^4y+x^3y^2-\\frac{x^4}4+h(y)'], '\\(y\\) sabit sayıldı. Sabit yerine \\(h(y)\\) yazılır.'],
      ['h(y)', ['F_y=x^4+2x^3y+h\'(y)', '\\Rightarrow\\ h\'(y)=0'], '\\(F_y\\) <b>yeni</b> \\(N\\)\'ye eşitlenir. Fark yok, \\(h\\) sabit.'],
      ['Çözüm', [['x^4y+x^3y^2-\\frac{x^4}4=C', 'k6-son']], '<b>F = C.</b> Kontrol: \\(F_x=x^2M\\) ve \\(F_y=x^2N\\).']] },
    { ad: 'Soru 6.5: (y⁴ + xy) dx + (xy³ − x²) dy = 0', s: ['y^4+x*y', 'x*y^3-x^2', 'y^-3', 'x*y+x^2/(2*y^2)'], a: [
      ['Denklem', ['(y^4+xy)\\,dx', '+(xy^3-x^2)\\,dy=0'], '<b>M ve N\'yi oku.</b> \\(M=y^4+xy\\), \\(N=xy^3-x^2\\).'],
      ['Test', ['M_y=4y^3+x', ['\\neq', 'k6-kir'], 'N_x=y^3-2x'], 'İki türev farklı, denklem tam değil.'],
      ['Fark', ['M_y-N_x=3y^3+3x=3(y^3+x)'], 'Eksi, \\(-2x\\)\'e de dağıldı: \\(x+2x=3x\\).'],
      ['i) N\'ye böl', ['\\frac{3(y^3+x)}{x(y^3-x)}', ['y\\text{ kaldı}', 'k6-kir']], '\\(y^3+x\\) ile \\(y^3-x\\) farklı, sadeleşmez. \\(\\mu(x)\\) yok.'],
      ['ii) −M\'ye böl', ['\\frac{3\\cancel{(y^3+x)}}{-y\\cancel{(y^3+x)}}=', ['-\\frac3y', 'k6-iyi']], 'Yalnız \\(y\\) kaldı: \\(\\mu(y)\\) var.'],
      ['Çarpan', ['\\mu=e^{-3\\ln|y|}\\ \\Rightarrow\\ \\mu=', ['\\frac1{y^3}', 'k6-mu2']], '\\(-3\\) üs oldu. \\(\\frac1{y^3}\\) ile çarpmak \\(y^3\\)\'e bölmektir, bu yüzden \\(y\\neq0\\) kabul ettik.'],
      ['Çarp', ['\\Big(y+\\frac x{y^2}\\Big)dx', '+\\Big(x-\\frac{x^2}{y^3}\\Big)dy=0'], 'Dört terimin dördü de \\(y^3\\)\'e bölündü.'],
      ['Yeniden test', ['1-\\frac{2x}{y^3}', ['=', 'k6-iyi'], '1-\\frac{2x}{y^3}'], '<b>Tam oldu.</b> \\(xy^{-2}\\)\'nin \\(y\\)\'ye göre türevi \\(-2xy^{-3}\\)\'tür.'],
      ['x\'e göre integral', ['F=xy+\\frac{x^2}{2y^2}+h(y)'], '\\(y\\) sabit sayıldı.'],
      ['h(y)', ['F_y=x-\\frac{x^2}{y^3}+h\'(y)', '\\Rightarrow\\ h\'(y)=0'], 'Yeni \\(N\\) ile aynı, eksik parça yok.'],
      ['Çözüm', [['xy+\\frac{x^2}{2y^2}=C', 'k6-son']], '<b>F = C.</b>'],
      ['Kaybolan', ['M(x,0)=0\\ \\Rightarrow', ['y=0', 'k6-son']], '<b>Bölerken kaybolanı geri al.</b> \\(y=0\\) baştaki denklemi sağlar, ama hiçbir \\(C\\) onu vermez. Ayrıca yazılır.']] },
    { ad: 'Soru 6.6: (x² + y + x² ln x) dx − x dy = 0', s: ['x^2+y+x^2*log(x)', '-x', 'x^-2', 'x*log(x)-y/x'], a: [
      ['Denklem', ['(x^2+y+x^2\\ln x)\\,dx', '-x\\,dy=0'], '<b>M ve N\'yi oku.</b> \\(N=-x\\), eksi içeride. \\(\\ln x\\) olduğundan \\(x>0\\).'],
      ['Test', ['M_y=1', ['\\neq', 'k6-kir'], 'N_x=-1'], 'Tam değil.'],
      ['Fark', ['M_y-N_x=1-(-1)=2'], 'Eksinin eksisi artı.'],
      ['i) N\'ye böl', ['\\frac2{-x}=', ['-\\frac2x', 'k6-iyi']], 'Yalnız \\(x\\): çarpan \\(\\mu(x)\\).'],
      ['Çarpan', ['\\mu=e^{-2\\ln x}=', ['\\frac1{x^2}', 'k6-mu2']], '\\(-2\\) üs oldu.'],
      ['Çarp', ['\\Big(1+\\frac y{x^2}+\\ln x\\Big)dx', '-\\frac1x\\,dy=0'], '<b>Baştaki 1\'i unutma:</b> \\(\\frac{x^2}{x^2}=1\\). Unutursan ikinci test bunu yakalamaz.'],
      ['Yeniden test', ['\\frac1{x^2}', ['=', 'k6-iyi'], '\\frac1{x^2}'], 'Tam oldu.'],
      ['y\'ye göre integral', ['F=-\\frac yx+k(x)'], 'Yeni \\(N\\) tek terimli, oradan başlamak kolay. Sabit yerine bu kez \\(k(x)\\).'],
      ['k(x)', ['\\frac y{x^2}+k\'(x)=1+\\frac y{x^2}+\\ln x', '\\Rightarrow\\ k\'(x)=1+\\ln x'], '\\(F_x\\) yeni \\(M\\)\'ye eşitlendi, \\(y\\)\'li terimler sadeleşti.'],
      ['İntegral', ['k(x)=x+(x\\ln x-x)=x\\ln x'], '\\(\\int\\ln x\\,dx=x\\ln x-x\\).'],
      ['Çözüm', [['x\\ln x-\\frac yx=C', 'k6-son']], '<b>F = C.</b> \\(x>0\\) olduğundan \\(x=0\\) aranmaz, kayıp yok.']] },
    { ad: 'Soru 6.11: 2y(x + y + 2) dx + (y² − x² − 4x − 1) dy = 0', s: ['2*y*(x+y+2)', 'y^2-x^2-4*x-1', 'y^-2', 'x^2/y+2*x+4*x/y+y+1/y'], a: [
      ['Denklem', ['2y(x+y+2)\\,dx', '+(y^2-x^2-4x-1)\\,dy=0'], '<b>M\'yi aç:</b> \\(M=2xy+2y^2+4y\\).'],
      ['Test', ['M_y=2x+4y+4', ['\\neq', 'k6-kir'], 'N_x=-2x-4'], 'Tam değil.'],
      ['Fark', ['M_y-N_x=4x+4y+8=4(x+y+2)'], '4 parantezine al. \\(x+y+2\\), \\(M\\)\'nin içinde de var.'],
      ['i) N\'ye böl', ['\\frac{4(x+y+2)}{y^2-x^2-4x-1}', ['y\\text{ kaldı}', 'k6-kir']], 'Sadeleşmedi. \\(\\mu(x)\\) yok.'],
      ['ii) −M\'ye böl', ['\\frac{4\\cancel{(x+y+2)}}{-2y\\cancel{(x+y+2)}}=', ['-\\frac2y', 'k6-iyi']], 'Yalnız \\(y\\) kaldı.'],
      ['Çarpan', ['\\mu=e^{-2\\ln|y|}=', ['\\frac1{y^2}', 'k6-mu2']], '\\(y\\neq0\\) kabul ettik, sonda \\(y=0\\)\'a bakacağız.'],
      ['Çarp', ['\\Big(\\frac{2x}y+2+\\frac4y\\Big)dx', '+\\Big(1-\\frac{x^2}{y^2}-\\frac{4x}{y^2}-\\frac1{y^2}\\Big)dy=0'], 'Yedi terimin hepsi \\(y^2\\)\'ye bölündü.'],
      ['Yeniden test', ['-\\frac{2x}{y^2}-\\frac4{y^2}', ['=', 'k6-iyi'], '-\\frac{2x}{y^2}-\\frac4{y^2}'], 'Tam oldu.'],
      ['x\'e göre integral', ['F=\\frac{x^2}y+2x+\\frac{4x}y+h(y)'], '\\(y\\) sabit.'],
      ['h(y)', ['h\'(y)=1-\\frac1{y^2}', '\\Rightarrow\\ h(y)=y+\\frac1y'], '\\(F_y\\) yeni \\(N\\)\'ye eşitlenince \\(x\\)\'li terimler sadeleşti. \\(x\\) kalsaydı hata arardık.'],
      ['Çözüm', [['\\frac{x^2}y+2x+\\frac{4x}y+y+\\frac1y=C', 'k6-son']], '<b>F = C.</b>'],
      ['Kaybolan', ['M(x,0)=0\\ \\Rightarrow', ['y=0', 'k6-son']], '\\(y=0\\) da baştaki denklemi sağlar.']] },
  ];
  V.reg.carpanOynat = function (host) {
    const P = new V.Player(host, {
      stageClass: 'k6-sahne',
      speed: 0,
      render(f, sure, Q) {
        Q.stage.innerHTML = f.a.map(([et, p], j) => `<div class="k6-satir ${j > f.n ? 'gizli' : ''} ${j === f.n ? 'on' : ''}" ${j > f.n ? 'aria-hidden="true"' : ''}><div class="k6-et">${V.esc(et)}</div><div class="k6-ic">${p.map((t) => `<span class="${Array.isArray(t) ? t[1] : ''}">${mat('\\displaystyle ' + [].concat(t)[0])}</span>`).join('')}</div></div>`).join('');
        const o = sure && Q.stage.querySelector('.k6-satir.on');
        if (o && o.animate) o.animate([{ opacity: 0.25, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: sure, easing: 'ease-out' });
      },
    });
    // okunacak satır çok: en yavaş hızla başla
    const hiz = P.card.querySelector('.viz-rng input');
    hiz.value = 0;
    hiz.oninput();
    const r = el('div', 'k5-secr');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    OY.forEach((q, j) => s.append(new Option(q.ad, j)));
    s.onchange = () => yukle(+s.value);
    r.append(s);
    P.ops.append(r);
    const yukle = (i) => P.load(OY[i].a.map((t, n) => ({ n, a: OY[i].a, msg: met(t[2]) })));
    yukle(0);
  };

  V.k6veri = { gor: GOR, karar: KAR, us: US, oynat: OY }; // doğrulama betiği okur
})();

/* Konu 7 arayüzleri: muAra, lineerOynat, yapiGor, noktaAralik, kimeGore */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas, par } = G;
  // "\( ... \)" parçalarını formüle çevir
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));
  // "exp(-3*x)*x" gibi bir yazımı işleve çevir (aynı yazımı doğrulama betiği sympy ile okur)
  const fn = (s, h = 'x') => new Function(h, 'const {exp, sin, cos, log} = Math; return ' + s);
  const renk = (L) => `<ul class="k7-ren">${L.map(([c, t]) => `<li><i class="${c}"></i>${t}</li>`).join('')}</ul>`;
  const kutu = (W, k, a, b) => Math.round(Math.min(b, Math.max(a, W * k)));
  function acilir(ust, ad, liste, sec) {
    const r = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', ad);
    liste.forEach((q, i) => s.append(new Option(q, i)));
    s.onchange = () => sec(+s.value);
    r.append(s);
    ust.append(r);
    return s;
  }

  // ---------------------------------------------------------------- 1) doğru çarpanı ara
  // aday: [mu, mu', mu*p (TeX), aynıları hesap yazımıyla, açıklama]
  const MU = [
    { ad: 'p = 2/x', p: '\\frac{2}{x}', f: '2/x', dog: 2, x: [0.05, 3.2], y: [-1, 12], ip: '\\int\\frac{2}{x}\\,dx=2\\ln x=\\ln x^2', a: [
      ['1', '0', '\\frac{2}{x}', '1', '0', '2/x', 'Çarpmamakla aynı şey. \\(\\mu\'=0\\) olur, ama \\(y\\) teriminin katsayısı \\(\\frac{2}{x}\\).'],
      ['x', '1', '2', 'x', '1', '2', 'İkisi de sabit, ama 1 ile 2 eşit değil. \\(x\\) yetmedi, bir kuvvet daha gerekiyor.'],
      ['x^2', '2x', '2x', 'x**2', '2*x', '2*x', ''],
      ['x^3', '3x^2', '2x^2', 'x**3', '3*x**2', '2*x**2', 'Bu kez kuvvet fazla: katsayı 3 oldu, 2 olmalıydı.'],
      ['e^{2x}', '2e^{2x}', '\\frac{2e^{2x}}{x}', 'exp(2*x)', '2*exp(2*x)', '2*exp(2*x)/x', 'Bu, \\(p=2\\) olsaydı doğru çarpandı. Denklem \\(x\\)\'e bölünmeden \\(p\\) okununca bu hata çıkar.'],
    ] },
    { ad: 'p = −1/x', p: '-\\frac{1}{x}', f: '-1/x', dog: 1, x: [0.05, 3.2], y: [-6, 4], ip: '\\int-\\frac{1}{x}\\,dx=-\\ln x=\\ln x^{-1}', a: [
      ['x', '1', '-1', 'x', '1', '-1', 'İşaret ters çıktı. \\(p\\)\'nin eksisi unutulursa bu çarpan bulunur.'],
      ['\\frac{1}{x}', '-\\frac{1}{x^2}', '-\\frac{1}{x^2}', '1/x', '-1/x**2', '-1/x**2', ''],
      ['-\\ln x', '-\\frac{1}{x}', '\\frac{\\ln x}{x}', '-log(x)', '-1/x', 'log(x)/x', 'Bu yalnız \\(\\int p\\,dx\\). Çarpan bunun kendisi değil, \\(e\\) üssüdür.'],
      ['\\frac{5}{x}', '-\\frac{5}{x^2}', '-\\frac{5}{x^2}', '5/x', '-5/x**2', '-5/x**2', 'Bu da çalışır. 5 her terimden sadeleşir, bu yüzden \\(\\int p\\,dx\\) alırken sabit yazılmaz.'],
      ['e^{-x}', '-e^{-x}', '-\\frac{e^{-x}}{x}', 'exp(-x)', '-exp(-x)', '-exp(-x)/x', 'Bu, \\(p=-1\\) için doğru çarpandı.'],
    ] },
    { ad: 'p = 1', p: '1', f: '1', dog: 2, x: [-2.5, 2.5], y: [-4, 8], ip: '\\int 1\\,dx=x', a: [
      ['1', '0', '1', '1', '0', '1', '\\(\\mu\'=0\\) ama \\(\\mu p=1\\). \\(y\'+y\\) tek başına bir çarpımın türevi değil.'],
      ['x', '1', 'x', 'x', '1', 'x', 'Yalnız \\(x=1\\) noktasında eşitler. Eşitlik her \\(x\\) için gerekir.'],
      ['e^{x}', 'e^{x}', 'e^{x}', 'exp(x)', 'exp(x)', 'exp(x)', ''],
      ['e^{-x}', '-e^{-x}', 'e^{-x}', 'exp(-x)', '-exp(-x)', 'exp(-x)', 'Büyüklük aynı, işaret ters. Bu, \\(p=-1\\) için doğru çarpandı.'],
    ] },
    { ad: 'p = cos x', p: '\\cos x', f: 'cos(x)', dog: 1, x: [-4, 4], y: [-4, 4], ip: '\\int\\cos x\\,dx=\\sin x', a: [
      ['\\sin x', '\\cos x', '\\sin x\\cos x', 'sin(x)', 'cos(x)', 'sin(x)*cos(x)', 'Bu yalnız \\(\\int p\\,dx\\). Onu \\(e\\) üssü yapmayı unutma.'],
      ['e^{\\sin x}', '\\cos x\\,e^{\\sin x}', '\\cos x\\,e^{\\sin x}', 'exp(sin(x))', 'cos(x)*exp(sin(x))', 'cos(x)*exp(sin(x))', ''],
      ['e^{\\cos x}', '-\\sin x\\,e^{\\cos x}', '\\cos x\\,e^{\\cos x}', 'exp(cos(x))', '-sin(x)*exp(cos(x))', 'cos(x)*exp(cos(x))', 'Üste \\(p\\)\'nin kendisi yazılmış. Oraya \\(p\\)\'nin integrali gelir.'],
      ['e^{-\\sin x}', '-\\cos x\\,e^{-\\sin x}', '\\cos x\\,e^{-\\sin x}', 'exp(-sin(x))', '-cos(x)*exp(-sin(x))', 'cos(x)*exp(-sin(x))', 'İşaret ters. \\(p=-\\cos x\\) olsaydı doğruydu.'],
    ] },
    { ad: 'p = 1/x − 3', p: '\\frac{1}{x}-3', f: '1/x-3', dog: 2, x: [0.05, 2.4], y: [-2.4, 2.4], ip: '\\int\\left(\\frac{1}{x}-3\\right)dx=\\ln x-3x', a: [
      ['x', '1', '1-3x', 'x', '1', '1-3*x', '\\(\\frac{1}{x}\\) parçası tamam, \\(-3\\) parçası eksik.'],
      ['e^{-3x}', '-3e^{-3x}', '\\frac{e^{-3x}}{x}-3e^{-3x}', 'exp(-3*x)', '-3*exp(-3*x)', 'exp(-3*x)/x-3*exp(-3*x)', '\\(-3\\) parçası tamam, \\(\\frac{1}{x}\\) parçası eksik.'],
      ['x\\,e^{-3x}', 'e^{-3x}-3x\\,e^{-3x}', 'e^{-3x}-3x\\,e^{-3x}', 'x*exp(-3*x)', 'exp(-3*x)-3*x*exp(-3*x)', 'exp(-3*x)-3*x*exp(-3*x)', 'Üsteki toplam, dışarıda çarpım oldu: iki parçanın çarpanları çarpıldı.'],
      ['x-3x', '-2', '6x-2', 'x-3*x', '-2', '6*x-2', '\\(e^{\\ln x-3x}\\) ayrılırken yapılan hata. Üsteki fark, dışarıda çıkarma değildir.'],
    ] },
  ];
  V.reg.muAra = function (host) {
    const c = G.kart(host, 'Hangi μ sol tarafı bir çarpımın türevi yapar?');
    let i = 0;
    let j = 1;
    G.secim(c, 'p(x) seç', MU.map((q, n) => [String(n), q.ad]), '0', (v) => {
      i = +v;
      j = 0;
      adaylar();
      ciz();
    });
    c.append(el('p', 'k7-ad', 'Aday çarpan:'));
    const ad = el('div', 'k7-aday');
    ad.setAttribute('role', 'group');
    ad.setAttribute('aria-label', 'Aday çarpan');
    const kars = el('div', 'k7-kars');
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(ad, kars, g);
    const sahne = G.sahne(sol, (W) => {
      const q = MU[i];
      const a = q.a[j];
      const D = G.duzlem({ W, H: kutu(W, 0.62, 230, 320), x: [q.x[0] > 0 ? -0.35 : q.x[0], q.x[1]], y: q.y, yad: ' ' });
      D.egri(fn(a[5]), 'iki', q.x).egri(fn(a[4]), 'ayk', q.x);
      return D.svg("μ' ve μp eğrileri" + (dogru() ? ' çakışıyor' : ' farklı'));
    });
    sol.append(el('div', '', renk([['ayk', mat("\\mu'")], ['iki', mat('\\mu p')]])));
    const ac = G.canli();
    g.append(ac);
    const dogru = () => MU[i].a[j][1] === MU[i].a[j][2];
    function adaylar() {
      ad.innerHTML = '';
      MU[i].a.forEach((a, n) => G.dugme(ad, mat('\\mu=' + a[0]), () => {
        j = n;
        ciz();
      }));
    }
    function ciz() {
      const q = MU[i];
      const [m, d, mp, , , , not] = q.a[j];
      const ok = dogru();
      ad.querySelectorAll('button').forEach((b, n) => {
        b.classList.toggle('on', n === j);
        b.setAttribute('aria-pressed', n === j);
      });
      const pr = (t) => (/[+-]/.test(t.slice(1).replace(/\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '')) || t[0] === '-' ? `\\left(${t}\\right)` : t);
      const ilk = m === '1' ? "y'" : `${pr(m)}\\,y'`;
      const cl = ok ? 'k7-ok' : 'k7-no';
      kars.innerHTML =
        `<div class="k7-sat"><b>Çarpınca elde edilen</b><div class="k7-ic"><span class="k7-a">${mat(ilk)}</span>${mat('+')}<span class="${cl}">${mat(pr(mp) + '\\,y')}</span></div></div>` +
        `<div class="k7-sat"><b>İstenen: (μy)′ açılımı</b><div class="k7-ic"><span class="k7-a">${mat(ilk)}</span>${mat('+')}<span class="${cl}">${mat((d === '1' ? '1\\cdot ' : pr(d) + '\\,') + 'y')}</span></div></div>`;
      ac.innerHTML =
        `<p>Denklem ${mat(`y'+p\\,y=q`)}, ${mat('p=' + q.p)}. Sınanan koşul ${mat("\\mu'=\\mu p")}:</p>${matd(`\\mu'=${d}`)}${matd(`\\mu p=${mp}`)}` +
        (ok
          ? `<p class="gr-hukum ok">Eşit: bu bir integral çarpanı</p><p>Kırmızı ve mor eğriler üst üste. Sol taraf artık ${mat(`\\left(${m}\\,y\\right)'`)}.</p>${not ? `<p>${met(not)}</p>` : ''}<p>Formül de bunu veriyor: ${mat(q.ip)}, ${mat('\\mu=e^{\\int p\\,dx}=' + q.a[q.dog][0])}.</p>`
          : `<p class="gr-hukum kotu">Eşit değil</p><p>${met(not)}</p>`);
      sahne();
    }
    adaylar();
    ciz();
  };

  // ---------------------------------------------------------------- 2) adım adım çözüm
  // satır: [etiket, [parça ya da [parça, sınıf]], açıklama]
  const OY = [
    { ad: 'y′ + y = x', a: [
      ['Tür', ["y'+y=x"], 'Lineer ve zaten standart biçimde: \\(p=1\\), \\(q=x\\).'],
      ['Çarpan', ['\\int1\\,dx=x', ['\\mu=e^{x}', 'k7-ok']], '\\(p\\)\'nin integralini al, \\(e\\) üssü yap.'],
      ['Çarp', [["e^{x}y'", 'k7-a'], '+', ['e^{x}y', 'k7-b'], '=xe^{x}'], 'Her terim \\(e^x\\) ile çarpılır. Sağ taraf da!'],
      ['Topla', [["\\left(e^{x}y\\right)'", 'k7-top'], '=xe^{x}'], 'İki renkli terim, \\(e^x\\cdot y\\) çarpımının türevidir: \\((e^x)\'=e^x\\).'],
      ['İntegral', ['e^{x}y=\\int xe^{x}\\,dx', '=(x-1)e^{x}', ['+C', 'k7-c']], 'Kısmi integral: \\(u=x\\), \\(dv=e^x\\,dx\\). \\(C\\) bu satırda yazılır.'],
      ['Böl', [['y=x-1+Ce^{-x}', 'k7-ok']], 'Her terim \\(e^x\\)\'e bölünür. \\(C\\) de bölündüğü için \\(Ce^{-x}\\) oldu.'],
      ['Kontrol', ["y'+y=1-Ce^{-x}+x-1+Ce^{-x}", ['=x', 'k7-ok']], '\\(C\\)\'li terimler birbirini götürdü, sağ taraf çıktı.'],
    ] },
    { ad: "(x + 1)y′ − y = (1 + x)³", a: [
      ['Tür', ["(x+1)y'-y=(1+x)^3"], 'Lineer, ama \\(y\'\\)\'nün katsayısı 1 değil. \\(p\\) henüz okunmaz.'],
      ['Standart', ["y'-\\frac{1}{x+1}y=(1+x)^2"], 'Her terim \\(x+1\\)\'e bölündü (\\(x\\neq-1\\)). Şimdi \\(p=-\\frac{1}{x+1}\\), eksi ona ait.'],
      ['Çarpan', ['\\int-\\frac{dx}{x+1}=-\\ln|x+1|', ['\\mu=\\frac{1}{x+1}', 'k7-ok']], '\\(-1\\) katsayısı üs olur: \\(e^{-\\ln|x+1|}=\\frac{1}{x+1}\\).'],
      ['Çarp', [["\\frac{y'}{x+1}", 'k7-a'], ['-\\frac{y}{(x+1)^2}', 'k7-b'], '=x+1'], 'Sağda \\(\\frac{(1+x)^2}{x+1}=x+1\\) kaldı.'],
      ['Topla', [["\\left(\\frac{y}{x+1}\\right)'", 'k7-top'], '=x+1'], '\\(\\frac{1}{x+1}\\) çarpanının türevi \\(-\\frac{1}{(x+1)^2}\\). İki terim birleşti.'],
      ['İntegral', ['\\frac{y}{x+1}=\\frac{x^2}{2}+x', ['+C', 'k7-c']], 'Türevin integrali, parantezin içidir. Burada logaritma çıkmaz.'],
      ['Çöz', [['y=(x+1)\\left(\\frac{x^2}{2}+x+C\\right)', 'k7-ok']], 'İki taraf \\(x+1\\) ile çarpıldı. \\(C\\) parantezin içinde kaldı.'],
    ] },
    { ad: 'xy′ + 2y = 4x²,  y(1) = 17', a: [
      ['Tür', ["xy'+2y=4x^2,\\quad y(1)=17"], 'Lineer, başlangıç koşullu.'],
      ['Standart', ["y'+\\frac{2}{x}y=4x"], '\\(x\\)\'e bölündü (\\(x\\neq0\\)). \\(p=\\frac{2}{x}\\).'],
      ['Çarpan', ['\\int\\frac{2}{x}\\,dx=\\ln x^2', ['\\mu=x^2', 'k7-ok']], '\\(e^{\\ln x^2}=x^2\\). (\\(2x\\) değil!)'],
      ['Çarp', [["x^2y'", 'k7-a'], '+', ['2x\\,y', 'k7-b'], '=4x^3'], 'Standart biçim \\(x^2\\) ile çarpıldı.'],
      ['Topla', [["\\left(x^2y\\right)'", 'k7-top'], '=4x^3'], '\\(x^2\\)\'nin türevi \\(2x\\), yani \\(y\\)\'nin katsayısı.'],
      ['İntegral', ['x^2y=x^4', ['+C', 'k7-c']], '\\(\\int4x^3\\,dx=x^4\\).'],
      ['Böl', ['y=x^2+\\frac{C}{x^2}'], 'Genel çözüm. \\(C\\) de \\(x^2\\)\'ye bölündü.'],
      ['Koşul', ['17=1+C', 'C=16', ['y=x^2+\\frac{16}{x^2}', 'k7-ok']], '\\(x=1\\), \\(y=17\\) yazıldı. Çözüm \\(x>0\\) için geçerli.'],
    ] },
    { ad: 'dy/dx = 1/(x + y²)   (x’e göre)', a: [
      ['Tür', ['\\frac{dy}{dx}=\\frac{1}{x+y^2}'], '\\(y\\)\'ye göre lineer değil: \\(y^2\\) paydada. \\(x\\) ise sade duruyor.'],
      ['Ters çevir', ['\\frac{dx}{dy}-x=y^2'], 'Şimdi aranan \\(x(y)\\). \\(x\\)\'e göre lineer: \\(p(y)=-1\\).'],
      ['Çarpan', ['\\int(-1)\\,dy=-y', ['\\mu=e^{-y}', 'k7-ok']], 'İntegral \\(y\\)\'ye göre alınır.'],
      ['Çarp', [['e^{-y}\\frac{dx}{dy}', 'k7-a'], ['-e^{-y}x', 'k7-b'], '=y^2e^{-y}'], 'Her terim \\(e^{-y}\\) ile çarpıldı.'],
      ['Topla', [['\\frac{d}{dy}\\left(e^{-y}x\\right)', 'k7-top'], '=y^2e^{-y}'], 'Türev \\(y\\)\'ye göre: \\((e^{-y})\'=-e^{-y}\\).'],
      ['İntegral', ['e^{-y}x=-(y^2+2y+2)e^{-y}', ['+C', 'k7-c']], 'İki kez kısmi integral.'],
      ['Çöz', [['x=-y^2-2y-2+Ce^{y}', 'k7-ok']], '\\(e^y\\) ile çarpıldı. \\(x=\\dots\\) biçiminde bırakılır.'],
    ] },
  ];
  V.reg.lineerOynat = function (host) {
    const P = new V.Player(host, {
      stageClass: 'k7-sahne',
      speed: 0,
      render(f, sure, Q) {
        Q.stage.innerHTML = f.a
          .map(([et, p], j) => `<div class="k6-satir ${j > f.n ? 'gizli' : ''} ${j === f.n ? 'on' : ''}" ${j > f.n ? 'aria-hidden="true"' : ''}><div class="k6-et">${V.esc(et)}</div><div class="k7-ic">${p.map((t) => `<span class="${Array.isArray(t) ? t[1] : ''}">${mat('\\displaystyle ' + [].concat(t)[0])}</span>`).join('')}</div></div>`)
          .join('');
        const o = sure && Q.stage.querySelector('.k6-satir.on');
        if (o && o.animate) o.animate([{ opacity: 0.25, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: sure, easing: 'ease-out' });
      },
    });
    const hiz = P.card.querySelector('.viz-rng input'); // okunacak satır çok: en yavaş hızla başla
    hiz.value = 0;
    hiz.oninput();
    const yukle = (i) => P.load(OY[i].a.map((t, n) => ({ n, a: OY[i].a, msg: met(t[2]) })));
    acilir(P.ops, 'Denklem seç', OY.map((q) => q.ad), yukle);
    yukle(0);
  };

  // ---------------------------------------------------------------- 3) homojen kısım + özel çözüm
  const YP = [
    { ad: 'y′ + y = x', d: "y'+y=x", h: "y'+y=0", yp: 'x-1', yh: 'e^{-x}', q: 'x', fp: 'x-1', fh: 'exp(-x)', fq: 'x', x: [-2, 4], y: [-4, 6], x0: 0.5, m: [-1.5, 3.5],
      son: 'Sağa gidince \\(e^{-x}\\to0\\): kırmızı parça söner, bütün çözümler \\(y_p=x-1\\) doğrusuna yaklaşır.' },
    { ad: 'y′ − y = e²ˣ', d: "y'-y=e^{2x}", h: "y'-y=0", yp: 'e^{2x}', yh: 'e^{x}', q: 'e^{2x}', fp: 'exp(2*x)', fh: 'exp(x)', fq: 'exp(2*x)', x: [-3, 1.5], y: [-4, 8], x0: 0, m: [-2.5, 0.5],
      son: '\\(p\\) eksi olduğu için \\(e^{x}\\) sağa doğru büyür. Çözümler birbirinden uzaklaşır, sola gidince birleşir.' },
    { ad: 'xy′ + 2y = 4x²  (x > 0)', d: "xy'+2y=4x^2", h: "xy'+2y=0", yp: 'x^2', yh: '\\frac{1}{x^2}', q: '4x^2', fp: 'x**2', fh: '1/x**2', fq: '4*x**2', x: [-0.35, 3], y: [-3, 9], x0: 1, m: [0.5, 2.5], dom: [0.05, 3],
      son: '\\(\\frac{1}{x^2}\\) sıfıra yaklaşırken sınırsız büyür. Bu yüzden \\(C\\neq0\\) olan çözümler \\(x=0\\) doğrusunu geçemez.' },
    { ad: 'y′ + 3x²y = x²', d: "y'+3x^2y=x^2", h: "y'+3x^2y=0", yp: '\\frac{1}{3}', yh: 'e^{-x^3}', q: 'x^2', fp: '1/3', fh: 'exp(-(x**3))', fq: 'x**2', x: [-1.5, 2.5], y: [-3, 5], x0: 0.5, m: [-1, 2],
      son: 'Özel çözüm burada sabit bir sayı: \\(y=\\frac{1}{3}\\). Sağa gidince her çözüm ona yaklaşır.' },
  ];
  V.reg.yapiGor = function (host) {
    const c = G.kart(host, 'Çözüm = özel çözüm + C × homojen çözüm');
    let i = 0;
    let C = 2;
    let X = YP[0].x0;
    G.secim(c, 'Denklem', YP.map((q, n) => [String(n), q.ad]), '0', (v) => {
      i = +v;
      X = YP[i].x0;
      yenile();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const sahne = G.sahne(sol, (W) => {
      const q = YP[i];
      const [fp, fh] = [fn(q.fp), fn(q.fh)];
      const H = kutu(W, 0.78, 280, 390);
      const D = G.duzlem({ W, H, x: q.x, y: q.y });
      const kes = (v) => Math.max(q.y[0], Math.min(q.y[1], v));
      const dom = q.dom;
      [-3, -2, -1, 1, 2, 3].forEach((k) => D.egri((x) => fp(x) + k * fh(x), '', dom));
      D.egri((x) => C * fh(x), 'ayk', dom).egri(fp, 'iki', dom).egri((x) => fp(x) + C * fh(x), 'ana', dom);
      const a = fp(X);
      const t = a + C * fh(X);
      // x noktasında iki parçanın üst üste eklenişi (kırpma alanı içinde çizilir)
      D.cizgi([[X, 0], [X, kes(a)]], 'k7-ok2 yp').cizgi([[X, kes(a)], [X, kes(t)]], 'k7-ok2 yh');
      if (a === kes(a)) D.nokta(X, a, '');
      if (t === kes(t)) D.nokta(X, t, 'ok');
      return D.svg(`${q.ad} için C = ${say(C)} çözümü, özel çözüm ve homojen çözüm`);
    });
    const ren = el('div');
    sol.append(ren);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kC = G.kaydir(r, 'C =', { min: -3, max: 3, step: 0.5, val: C }, (v) => ((C = v), ciz()));
    let kX;
    const ac = G.canli();
    g.append(ac);
    function yenile() {
      if (kX) kX.el.remove();
      kX = G.kaydir(r, 'x =', { min: YP[i].m[0], max: YP[i].m[1], step: 0.25, val: X }, (v) => ((X = v), ciz()));
      ciz();
    }
    function ciz() {
      const q = YP[i];
      const [a, h] = [fn(q.fp)(X), C * fn(q.fh)(X)];
      const Ch = C === 0 ? '0' : q.yh[0] === '\\' ? `${C < 0 ? '-' : ''}\\frac{${tsay(Math.abs(C)).replace(/\\frac\{(\d+)\}\{(\d+)\}/, '$1/$2')}}{x^2}` : (C === 1 ? '' : C === -1 ? '-' : tsay(C)) + q.yh;
      sahne();
      ren.innerHTML = renk([['ana', `${mat('y=y_p+Cy_h')} (toplam)`], ['iki', mat('y_p=' + q.yp)], ['ayk', mat('C\\,y_h=' + Ch)]]);
      const on = (v) => `\\approx${v < 0 ? '-' : ''}${say(Math.abs(v)).replace(',', '{,}')}`;
      ac.innerHTML =
        `<p>${mat(q.d)} için genel çözüm:</p>${matd(`y=${q.yp}+C\\,${q.yh}`)}` +
        `<p><b>Mor parça</b> sağ tarafı üretir: ${mat('y_p')} yerine konunca ${mat(q.q)} çıkar.</p>` +
        `<p><b>Kırmızı parça</b> sıfır üretir: ${mat(q.h)}. ${mat('C')} ne olursa olsun sağ taraf bozulmaz.</p>` +
        `<p>${mat(`x=${tsay(X)}`)} noktasında:</p>${matd(`y_p${on(a)},\\quad C\\,y_h${on(h)}`)}${matd(`y${on(a + h)}`)}` +
        (C === 0
          ? `<p class="gr-hukum ara">C = 0: yalnız özel çözüm</p><p>Kırmızı parça yok, kalın eğri mor eğrinin üzerinde. Özel çözüm, ailenin sıradan bir üyesidir.</p>`
          : `<p class="gr-hukum ok">C = ${say(C)}: eğri ${mat('y_p')} eğrisinin ${C > 0 ? 'üstünde' : 'altında'}</p><p>${met(q.son)}</p>`);
    }
    yenile();
  };

  // ---------------------------------------------------------------- 4) başlangıç noktası ve aralık
  const NA = [
    { ad: '(x + 1)y′ − y = (1 + x)³', d: "(x+1)y'-y=(1+x)^3", s: -1, sart: 'x+1\\neq0', p: '-\\frac{1}{x+1}', q: '(1+x)^2', g: 'y=(x+1)\\left(\\frac{x^2}{2}+x+C\\right)', f: (x, C) => (x + 1) * ((x * x) / 2 + x + C),
      C: (x, y) => y / (x + 1) - (x * x) / 2 - x, h: (x, y) => `${tsay(y)}=${par(x + 1)}\\left(${tsay((x * x) / 2 + x)}+C\\right)`, x: [-3.4, 2.4], y: [-5, 6], b: [0, 2], kx: [-3, 2], cs: [-3, -2, -1, 0, 1, 2, 3],
      tek: (y) => (y === 0 ? ['kotu', 'Sonsuz çözüm', 'Genel çözümde \\(x=-1\\) yazınca \\(y=0\\cdot(\\dots)=0\\) çıkar. \\(C\\) ne olursa olsun eğri bu noktadan geçer, koşul \\(C\\)\'yi belirleyemez.', 9] : ['kotu', 'Çözüm yok', 'Denklemde \\(x=-1\\) yaz: \\(0\\cdot y\'-y=0\\), yani \\(y(-1)=0\\) olmak zorunda. Seçtiğin değer sıfır değil.', 0]) },
    { ad: 'xy′ + 2y = 4x²', d: "xy'+2y=4x^2", s: 0, sart: 'x\\neq0', p: '\\frac{2}{x}', q: '4x', g: 'y=x^2+\\frac{C}{x^2}', f: (x, C) => x * x + C / (x * x),
      C: (x, y) => x * x * y - x ** 4, h: (x, y) => `${tsay(y)}=${tsay(x * x)}+\\frac{C}{${tsay(x * x).replace(/\\frac\{(\d+)\}\{(\d+)\}/, '$1/$2')}}`, x: [-3.4, 3.4], y: [-4, 9], b: [1, 3], kx: [-3, 3], cs: [-4, -1, 0, 1, 4],
      tek: (y) => (y === 0 ? ['ara', 'Yalnız y = x² geçiyor', 'Teorem burada söz vermiyor, çünkü \\(a_0(0)=0\\). Yine de elle bakınca tek eğri var: \\(C\\neq0\\) olunca \\(\\frac{C}{x^2}\\) sıfırda tanımsız, yalnız \\(C=0\\) kalır.', 1] : ['kotu', 'Çözüm yok', 'Denklemde \\(x=0\\) yaz: \\(0+2y=0\\), yani \\(y(0)=0\\) olmak zorunda. Seçtiğin değer sıfır değil.', 0]) },
    { ad: 'y′ + y = x', d: "y'+y=x", s: null, sart: '', p: '1', q: 'x', g: 'y=x-1+Ce^{-x}', f: (x, C) => x - 1 + C * Math.exp(-x),
      C: (x, y) => (y - x + 1) * Math.exp(x), h: (x, y) => `${tsay(y)}=${tsay(x - 1)}+C\\,e^{${tsay(-x)}}`, x: [-3.4, 3.4], y: [-5, 6], b: [0, 1], kx: [-3, 3], cs: [-4, -2, -1, 0, 1, 2, 4], yak: 1 },
  ];
  V.reg.noktaAralik = function (host) {
    const c = G.kart(host, 'Başlangıç noktasını taşı: tek çözüm var mı, hangi aralıkta?');
    let i = 0;
    let [x0, y0] = NA[0].b;
    G.secim(c, 'Denklem', NA.map((q, n) => [String(n), q.ad]), '0', (v) => {
      i = +v;
      [x0, y0] = NA[i].b;
      kur();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const duz = (W) => G.duzlem({ W, H: kutu(W, 0.8, 285, 400), x: NA[i].x, y: NA[i].y });
    const sinirla = (v, a, b) => Math.min(b, Math.max(a, Math.round(v * 2) / 2));
    const sahne = G.sahne(sol, (W) => {
      const q = NA[i];
      const D = duz(W);
      const [u, v] = q.x;
      const [a, b] = q.y;
      const kot = x0 === q.s;
      const ar = q.s === null ? [u, v] : x0 > q.s ? [q.s, v] : [u, q.s];
      if (!kot) D.alan([[ar[0], a], [ar[1], a], [ar[1], b], [ar[0], b]], 'ok');
      const parca = q.s === null ? [[u, v]] : [[u, q.s - 0.02], [q.s + 0.02, v]];
      const T = kot ? q.tek(y0) : null;
      q.cs.forEach((k) => parca.forEach((d) => D.egri((x) => q.f(x, k), T && T[3] === 9 ? 'aile' : '', d)));
      if (q.s !== null) D.cizgi([[q.s, a], [q.s, b]], 'ayk').yazi(q.s, a, `x = ${say(q.s)}`, 'ayk', q.s ? -7 : 7, -9, q.s ? 'end' : 'start');
      if (!kot) D.egri((x) => q.f(x, q.C(x0, y0)), 'ana', q.s === null ? q.x : x0 > q.s ? parca[1] : parca[0]);
      else if (T[3] === 1) D.egri((x) => x * x, 'ana');
      const sag = x0 > (u + v) / 2 + 0.6;
      D.nokta(x0, y0, kot ? (T[3] ? '' : 'kotu') : 'ok').yazi(x0, y0, `(${say(x0)}; ${say(y0)})`, '', sag ? -10 : 10, y0 > b - 1.2 ? 20 : -10, sag ? 'end' : 'start');
      return D.svg(`${q.ad}, başlangıç noktası (${say(x0)}; ${say(y0)})`);
    }, (px, py, W) => {
      const D = duz(W);
      x0 = sinirla(D.tx(px), ...NA[i].kx);
      y0 = sinirla(D.ty(py), -3, 5);
      kx.set(x0);
      ky.set(y0);
      ciz();
    });
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    let kx;
    let ky;
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    const git = G.dugme(r2, '', () => {
      if (NA[i].s === null) return;
      x0 = NA[i].s;
      kx.set(x0);
      ciz();
    }, 'primary-soft');
    const ac = G.canli();
    g.append(ac);
    function kur() {
      r.innerHTML = '';
      const [a, b] = NA[i].kx;
      kx = G.kaydir(r, 'x₀ =', { min: a, max: b, step: 0.5, val: x0 }, (v) => ((x0 = v), ciz()));
      ky = G.kaydir(r, 'y₀ =', { min: -3, max: 5, step: 0.5, val: y0 }, (v) => ((y0 = v), ciz()));
      r2.style.display = NA[i].s === null ? 'none' : '';
      git.textContent = `Yasak noktaya git: x₀ = ${say(NA[i].s || 0)}`;
      ciz();
    }
    function ciz() {
      const q = NA[i];
      sahne();
      let h = `<p>${mat(q.d)}</p><p>Standart biçimde ${mat('p=' + q.p)}, ${mat('q=' + q.q)}. ${q.s === null ? 'İkisi de her yerde sürekli.' : `Koşul: ${mat(q.sart)}. Kesikli kırmızı doğru ${mat('x=' + tsay(q.s))}.`}</p>`;
      if (x0 === q.s) {
        const [k, b, m] = q.tek(y0);
        h += `<p class="gr-hukum ${k}">${b}</p><p>${met(m)}</p>`;
      } else {
        const C = q.C(x0, y0);
        const ar = q.s === null ? '(-\\infty,\\infty)' : x0 > q.s ? `(${tsay(q.s)},\\infty)` : `(-\\infty,${tsay(q.s)})`;
        const ct = q.yak && Math.abs(C) > 1e-9 && x0 !== 0 ? `C\\approx${(C < 0 ? '-' : '') + say(Math.abs(C)).replace(',', '{,}')}` : `C=${tsay(C, 40)}`;
        h += `<p class="gr-hukum ok">Tek çözüm var</p><p>Koşul genel çözümde yerine yazılır:</p>${matd(q.g)}${matd(q.h(x0, y0))}${matd(ct)}<p>Geçerli aralık: ${mat(ar)} (yeşil bölge). ${mat('y_0')} değerini değiştir: ${mat('C')} değişir, aralık değişmez. Onu yalnız ${mat('x_0')} belirler.</p>`;
      }
      ac.innerHTML = h;
    }
    kur();
  };

  // ---------------------------------------------------------------- 5) y'ye göre mi, x'e göre mi?
  // k: 'y', 'x', 'iki', 'yok'. y ve x: [yazılış, neden]
  const KG = [
    { ad: 'y′ = 1/(x + y²)', d: '\\frac{dy}{dx}=\\frac{1}{x+y^2}', k: 'x', y: ["y'=\\frac{1}{x+y^2}", '\\(y^2\\) paydada. \\(y\'+p(x)y=q(x)\\) kalıbına sokulamaz.'], x: ['\\frac{dx}{dy}-x=y^2', '\\(x\\) birinci kuvvette, katsayısı \\(-1\\), sağ taraf yalnız \\(y\\).'], mu: '\\mu(y)=e^{-y}', son: 'x=-y^2-2y-2+Ce^{y}' },
    { ad: 'x dy − y dx = 2x³ dx', d: 'x\\,dy-y\\,dx=2x^3\\,dx', k: 'y', y: ["y'-\\frac{1}{x}y=2x^2", '\\(x\\,dx\\)\'e bölünce kalıp hazır.'], x: ['\\frac{dx}{dy}=\\frac{x}{y+2x^3}', '\\(x^3\\) paydada, \\(x\\) birinci kuvvette değil.'], mu: '\\mu(x)=\\frac{1}{x}', son: 'y=x^3+Cx' },
    { ad: 'y dx + (2x − yeʸ) dy = 0', d: 'y\\,dx+(2x-ye^{y})\\,dy=0', k: 'x', y: ["y'=-\\frac{y}{2x-ye^{y}}", '\\(y\\) hem üstte hem altta, üstelik \\(e^{y}\\) içinde.'], x: ['\\frac{dx}{dy}+\\frac{2}{y}x=e^{y}', '\\(y\\,dy\\)\'ye bölünce \\(x\\) sade kaldı.'], mu: '\\mu(y)=y^2', son: 'xy^2=(y^2-2y+2)e^{y}+C' },
    { ad: 'y′ = x + y²', d: "y'=x+y^2", k: 'yok', y: ["y'-y^2=x", '\\(y^2\\) var.'], x: ['\\frac{dx}{dy}=\\frac{1}{x+y^2}', '\\(x\\) paydada.'], not: 'Ters çevirmek her zaman işe yaramaz. Sağ tarafta \\(y^2\\) bulunan bu tür denklemlere Konu 9\'da bakılır.' },
    { ad: 'x dy − y dx = 0', d: 'x\\,dy-y\\,dx=0', k: 'iki', y: ["y'-\\frac{1}{x}y=0", '\\(p=-\\frac{1}{x}\\), \\(q=0\\).'], x: ['\\frac{dx}{dy}-\\frac{1}{y}x=0', '\\(p(y)=-\\frac{1}{y}\\), \\(q(y)=0\\).'], mu: '\\mu(x)=\\frac{1}{x}', son: 'y=Cx', not: 'İkisi de olur. Ayrıca değişkenlerine ayrılır, en kısa yol odur.' },
    { ad: 'y′ = 1/(eʸ − x)', d: '\\frac{dy}{dx}=\\frac{1}{e^{y}-x}', k: 'x', y: ["y'=\\frac{1}{e^{y}-x}", '\\(y\\) üssün içinde.'], x: ['\\frac{dx}{dy}+x=e^{y}', '\\(x\\) birinci kuvvette, sağ taraf yalnız \\(y\\).'], mu: '\\mu(y)=e^{y}', son: 'x=\\frac{1}{2}e^{y}+Ce^{-y}' },
    { ad: 'y′ = (sin²x − y) cos x', d: "y'=(\\sin^2x-y)\\cos x", k: 'y', y: ["y'+(\\cos x)y=\\sin^2x\\cos x", 'Parantez açılınca \\(y\\) birinci kuvvette. Karmaşık olan yalnız \\(x\\).'], x: ['\\frac{dx}{dy}=\\frac{1}{(\\sin^2x-y)\\cos x}', '\\(x\\) sinüsün içinde.'], mu: '\\mu(x)=e^{\\sin x}', son: 'y=\\sin^2x-2\\sin x+2+Ce^{-\\sin x}' },
    { ad: '(1 + y²) dx = (arctan y − x) dy', d: '(1+y^2)\\,dx=(\\arctan y-x)\\,dy', k: 'x', y: ["y'=\\frac{1+y^2}{\\arctan y-x}", '\\(y^2\\) ve \\(\\arctan y\\) var.'], x: ['\\frac{dx}{dy}+\\frac{x}{1+y^2}=\\frac{\\arctan y}{1+y^2}', 'Katsayı ve sağ taraf yalnız \\(y\\)\'ye bağlı.'], mu: '\\mu(y)=e^{\\arctan y}', son: 'x=\\arctan y-1+Ce^{-\\arctan y}' },
    { ad: 'y′ + xy = xy³', d: "y'+xy=xy^3", k: 'yok', y: ["y'+xy=xy^3", 'Sol taraf uygun, ama sağda \\(y^3\\) var.'], x: ['\\frac{dx}{dy}=\\frac{1}{x(y^3-y)}', '\\(x\\) paydada.'], not: 'Bu biçim (Bernoulli) bir dönüşümle lineer yapılır, Konu 8\'de.' },
  ];
  const SEC = [['y', 'Yalnız y’ye göre'], ['x', 'Yalnız x’e göre'], ['iki', 'İkisine göre de'], ['yok', 'Hiçbirine göre']];
  V.reg.kimeGore = function (host) {
    const c = G.kart(host, 'Lineer mi? y’ye göre mi, x’e göre mi?');
    let i = 0;
    let ver = null;
    let dog = 0;
    const cev = new Set();
    const s = acilir(c, 'Denklem seç', KG.map((q, n) => `${n + 1}. ${q.ad}`), (v) => sec(v));
    const den = el('div', 'k1-den');
    const sr = el('div', 'k1-sec');
    const ac = G.canli();
    const alt = el('div', 'viz-row gr-sat');
    c.append(den, el('p', 'k1-soru', 'Bu denklem hangisine göre lineer?'), sr, ac, alt);
    const kut = (ad, [t, n], ok) => `<div class="k7-kut ${ok ? 'ok' : 'kotu'}"><p>${ad}: ${ok ? 'lineer' : 'lineer değil'}</p>${matd(t)}<p>${met(n)}</p></div>`;
    function sec(n) {
      i = n;
      s.value = n;
      ver = null;
      ciz();
    }
    function ciz(odak) {
      const q = KG[i];
      den.innerHTML = mat(q.d);
      sr.innerHTML = '';
      SEC.forEach(([k, t]) => {
        const b = G.dugme(sr, t, () => {
          ver = k;
          if (!cev.has(i)) {
            cev.add(i);
            if (k === q.k) dog++;
          }
          ciz(true);
        }, ver === null ? 'primary-soft' : k === q.k ? 'dogru' : k === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      alt.innerHTML = '';
      if (ver === null) {
        ac.innerHTML = `<p class="gr-not">Önce ${mat("y'")} için kalıbı dene. Olmuyorsa ${mat('\\frac{dx}{dy}')} yaz ve ${mat('x')} için dene. Sonra cevapla.</p>`;
        return;
      }
      const ok = ver === q.k;
      ac.innerHTML =
        `<p class="gr-hukum ${ok ? 'ok' : 'kotu'}">${ok ? 'Doğru' : 'Değil. Doğrusu: ' + SEC.find((x) => x[0] === q.k)[1].toLocaleLowerCase('tr')}</p>` +
        `<div class="k7-iki">${kut('y’ye göre', q.y, q.k === 'y' || q.k === 'iki')}${kut('x’e göre', q.x, q.k === 'x' || q.k === 'iki')}</div>` +
        (q.mu ? `<p>Çarpan ${mat(q.mu)}, çözüm:</p>${matd(q.son)}` : '') + (q.not ? `<p>${met(q.not)}</p>` : '') + `<p class="gr-not">İlk denemede doğru: ${dog} / ${cev.size}</p>`;
      const b = G.dugme(alt, 'Sıradaki denklem', () => {
        sec((i + 1) % KG.length);
        sr.querySelector('button').focus({ preventScroll: true });
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    sec(0);
  };

  V.k7veri = { mu: MU, oynat: OY, yapi: YP, nokta: NA.map((q) => ({ ...q, f: String(q.f), C: String(q.C) })), kime: KG }; // doğrulama betiği okur
})();

/* Konu 8 arayüzleri: kuvvetAra, bernoulliOynat, uyAynasi, bernoulliMi */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd } = G;
  // "\( ... \)" parçalarını formüle çevir
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));
  // "exp(-x)*x" gibi bir yazımı işleve çevir (aynı yazımı doğrulama betiği sympy ile okur)
  const fn = (s) => new Function('x', 'C', 'const {exp, sin, cos, log} = Math; return ' + s);
  // y^k: k = 1 ise y, 0 ise 1
  const kuv = (h, k) => (Math.abs(k) < 1e-9 ? '1' : k === 1 ? h : `${h}^{${tsay(k)}}`);
  const kat = (k, ad) => (k === 1 ? '' : k === -1 ? '-' : tsay(k)) + ad;
  const isa = (k, ad) => (k < 0 ? '-' : '+') + kat(Math.abs(k), ad);

  function acilir(ust, ad, liste, sec) {
    const r = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', ad);
    liste.forEach((q, i) => s.append(new Option(q, i)));
    s.onchange = () => sec(+s.value);
    r.append(s);
    ust.append(r);
    return s;
  }

  // ---------------------------------------------------------------- 1) doğru kuvveti ara
  // u = y^k seçilince  u' + k p u = k q y^(n+k-1)
  V.reg.kuvvetAra = function (host) {
    const c = G.kart(host, 'u = yᵏ dene: hangi k fazlalığı yok eder?');
    let n = 3;
    let k = 1;
    G.secim(c, 'n değeri', [['-1', 'n = −1'], ['0.5', 'n = ½'], ['2', 'n = 2'], ['3', 'n = 3'], ['4', 'n = 4']], '3', (v) => {
      n = +v;
      ciz();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const us = (t, k, cls, x, y, yer) => `<text class="k8-us ${cls}" x="${x}" y="${y}" text-anchor="${yer}">${t}<tspan class="k8-ust" dy="-7">${say(k)}</tspan></text>`;
    const sahne = G.sahne(sol, (W) => {
      // yatay doğru: fazlalığın üssü
      const [a, b] = [-6, 6];
      const H = 178;
      const X = (v) => 22 + ((v - a) / (b - a)) * (W - 44);
      const y0 = 112;
      const e = n + k - 1;
      let s = `<rect class="k8-hedef" x="${X(0) - 15}" y="${y0 - 62}" width="30" height="92" rx="8"/>`;
      s += `<path class="gr-eks" d="M${X(a) - 8},${y0}H${X(b) + 8}"/>`;
      for (let v = a; v <= b; v++) s += `<line class="gr-eks" x1="${X(v)}" x2="${X(v)}" y1="${y0 - 4}" y2="${y0 + 4}"/>` + (v % (W < 420 ? 2 : 1) ? '' : `<text class="gr-t" text-anchor="middle" x="${X(v)}" y="${y0 + 21}">${say(v)}</text>`);
      s += `<text class="gr-y ok" text-anchor="middle" x="${X(0)}" y="${y0 + 46}">hedef: üs 0</text>`;
      if (e) {
        const yon = e > 0 ? 1 : -1;
        if (Math.abs(e) > 1) s += `<path class="k8-ok" d="M${X(e) - yon * 10},${y0 - 24}H${X(0) + yon * 19}m${yon * 7},-5l${-yon * 7},5l${yon * 7},5"/>`;
      }
      s += `<circle class="gr-n ${e ? 'kotu' : 'ok'}" cx="${X(e)}" cy="${y0}" r="8"/>`;
      s += us('y', e, e ? 'kotu' : 'ok', X(e), y0 - 40, e > 4.5 ? 'end' : e < -4.5 ? 'start' : 'middle');
      return `<svg class="gr-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sağ taraftaki fazlalığın üssü ${say(e)}, hedef 0"><text class="gr-t" x="${W / 2}" y="18" text-anchor="middle">sağ tarafta kalan y kuvvetinin üssü: n + k − 1 = ${say(e)}</text>${s}</svg>`;
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kk = G.kaydir(r, 'k =', { min: -4, max: 3, step: 0.5, val: k }, (v) => ((k = v), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    G.dugme(r2, 'k = 1 − n yap', () => {
      k = 1 - n;
      kk.set(k);
      ciz();
    }, 'primary-soft');
    function ciz() {
      sahne();
      const e = n + k - 1;
      let h = `<p>Denklem ${mat(`y'+p\\,y=q\\,${kuv('y', n)}`)}, denediğin dönüşüm ${mat(k === 0 ? 'u=y^{0}=1' : `u=${kuv('y', k)}`)}.</p>`;
      if (k === 0) {
        ac.innerHTML = h + `<p class="gr-hukum kotu">Olmaz: u sabit</p><p>${mat('y^0=1')}. ${mat('u')} içinde ${mat('y')} kalmadı, bilinmeyen yok oldu. ${mat('n=1')} iken ${mat('1-n=0')} çıkması da bu yüzden işe yaramaz.</p>`;
        return;
      }
      h += matd(`u'=${kat(k, k === 1 ? "y'" : `${kuv('y', k - 1)}\\,y'`)}`) + `<p>${mat("y'=q\\,y^n-p\\,y")} yaz ve düzenle:</p>`;
      if (e === 0) {
        h += matd(`u'${isa(k, 'p\\,u')}=${kat(k, 'q')}`);
        h += `<p class="gr-hukum ok">Lineer oldu</p><p>Üsler toplandı: ${mat(`${G.par(n)}+${G.par(k)}-1=0`)}, ve ${mat('y^0=1')}. Fazlalık kayboldu, çünkü ${mat(`k=1-n=${tsay(1 - n)}`)}. Katsayılarda ${mat(`1-n=${tsay(1 - n)}`)} çarpanı var.</p>`;
      } else {
        h += matd(`u'${isa(k, 'p\\,u')}=${kat(k, 'q')}\\,${kuv('y', e)}`);
        h += `<p class="gr-hukum kotu">Hâlâ lineer değil</p><p>Sağda ${mat(kuv('y', e))} kaldı, üssü ${mat(`${G.par(n)}+${G.par(k)}-1=${tsay(e)}`)}. ${k === 1 ? `${mat('u=y')} seçmek hiçbir şey değiştirmez. ` : ''}${mat('u')} cinsinden yazılınca ${mat(`${kuv('y', e)}=${kuv('u', e / k)}`)} olur: yine bir kuvvet.</p><p class="gr-not">k değerini ${e > 0 ? 'küçült' : 'büyüt'}. Her adımda üs de o kadar ${e > 0 ? 'azalır' : 'artar'}.</p>`;
      }
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 2) çözüm oynatıcısı
  // satır: [etiket, parçalar, açıklama]. k7-a: türevli parça, k7-b: u olan parça, k7-top: tek türev, k7-c: sabit, k7-ok: sonuç
  const OY = [
    { ad: 'y′ − y = xy²   (n = 2)', a: [
      ['Tür', ["y'-y=x\\,y^2"], 'Üç terim var ve tek bozan \\(y^2\\): Bernoulli. \\(p=-1\\), \\(q=x\\), \\(n=2\\).'],
      ['Böl', [["\\frac{y'}{y^2}", 'k7-a'], '-', ['\\frac{1}{y}', 'k7-b'], '=x'], 'Bozan kuvvet \\(y^2\\)\'ye bölündü (\\(y\\neq0\\)). Sağ taraf temizlendi.'],
      ['u seç', [['u=\\frac{1}{y}', 'k7-b'], ["u'=-\\frac{y'}{y^2}", 'k7-a']], '\\(u=y^{1-2}\\). Türevi, eksi işaretiyle ilk terimin aynısı.'],
      ['Yaz', [["-u'", 'k7-a'], '-', ['u', 'k7-b'], "=x\\ \\Rightarrow\\ u'+u=-x"], 'Mor kutunun yerine mor, turuncu kutunun yerine turuncu. Sonra \\(-1\\) ile çarpıldı: artık lineer.'],
      ['Çarpan', [['\\mu=e^{x}', 'k7-ok'], ['(e^xu)\'', 'k7-top'], '=-xe^x'], '\\(u\\) teriminin katsayısı 1, integrali \\(x\\).'],
      ['İntegral', ['e^xu=(1-x)e^x', ['+C', 'k7-c']], 'Kısmi integral: \\(\\int xe^x\\,dx=(x-1)e^x\\). Sabit tam bu satırda yazılır.'],
      ['Çöz', ['u=1-x+Ce^{-x}'], '\\(e^x\\)\'e bölündü, \\(C\\) de bölündü.'],
      ['Geri dön', [['y=\\frac{1}{1-x+Ce^{-x}}', 'k7-ok'], ['y=0', 'k7-ok']], '\\(u=\\frac{1}{y}\\) olduğundan bütün ifadenin tersi alınır. Bölerken kaybolan \\(y=0\\) eklendi.'],
    ] },
    { ad: 'xy′ − 4y = x²√y,  y(1) = 2   (n = ½)', a: [
      ['Tür', ["xy'-4y=x^2\\sqrt{y}"], '\\(\\sqrt{y}=y^{1/2}\\): Bernoulli, \\(n=\\frac{1}{2}\\).'],
      ['Standart', ["y'-\\frac{4}{x}y=x\\sqrt{y}"], '\\(x\\)\'e bölündü. Şimdi \\(p=-\\frac{4}{x}\\), \\(q=x\\) okunur.'],
      ['Böl', [["\\frac{y'}{\\sqrt{y}}", 'k7-a'], '-\\frac{4}{x}', ['\\sqrt{y}', 'k7-b'], '=x'], '\\(\\sqrt{y}\\)\'ye bölündü. \\(\\frac{y}{\\sqrt{y}}=\\sqrt{y}\\).'],
      ['u seç', [['u=\\sqrt{y}', 'k7-b'], ["2u'=\\frac{y'}{\\sqrt{y}}", 'k7-a']], '\\(u\'=\\frac{y\'}{2\\sqrt{y}}\\), iki ile çarpılınca ilk terim çıkar.'],
      ['Yaz', [["2u'", 'k7-a'], '-\\frac{4}{x}', ['u', 'k7-b'], "=x\\ \\Rightarrow\\ u'-\\frac{2}{x}u=\\frac{x}{2}"], '2\'ye bölündü, \\(u\'\\) katsayısı 1 oldu.'],
      ['Çarpan', [['\\mu=x^{-2}', 'k7-ok'], ["(x^{-2}u)'", 'k7-top'], '=\\frac{1}{2x}'], '\\(\\int-\\frac{2}{x}\\,dx=\\ln x^{-2}\\).'],
      ['İntegral', ['x^{-2}u=\\frac{1}{2}\\ln x', ['+C', 'k7-c']], '\\(\\int\\frac{1}{2x}\\,dx=\\frac{1}{2}\\ln x\\), \\(x>0\\).'],
      ['Koşul', ['u(1)=\\sqrt{2}', 'C=\\sqrt{2}'], 'Koşul \\(u\\) üzerinden: \\(u=\\sqrt{y}\\geq0\\), bu yüzden \\(-\\sqrt{2}\\) olamaz.'],
      ['Geri dön', [['y=x^4\\left(\\frac{1}{2}\\ln x+\\sqrt{2}\\right)^2', 'k7-ok']], '\\(y=u^2\\). \\(y=0\\) koşulu sağlamadığı için yazılmaz.'],
    ] },
    { ad: 'xy′ + y = y³x⁴,  y(1) = 1   (n = 3)', a: [
      ['Tür', ["xy'+y=x^4y^3"], 'Bernoulli, \\(n=3\\).'],
      ['Standart', ["y'+\\frac{1}{x}y=x^3y^3"], '\\(x\\)\'e bölündü. \\(p=\\frac{1}{x}\\), \\(q=x^3\\).'],
      ['Böl', [["\\frac{y'}{y^3}", 'k7-a'], '+\\frac{1}{x}', ['\\frac{1}{y^2}', 'k7-b'], '=x^3'], '\\(y^3\\)\'e bölündü. \\(\\frac{y}{y^3}=\\frac{1}{y^2}\\).'],
      ['u seç', [['u=\\frac{1}{y^2}', 'k7-b'], ["-\\frac{u'}{2}=\\frac{y'}{y^3}", 'k7-a']], '\\(u=y^{-2}\\), \\(u\'=-2y^{-3}y\'\\). (\\(y^{-3}\\) değil!)'],
      ['Yaz', [["-\\frac{u'}{2}", 'k7-a'], '+\\frac{1}{x}', ['u', 'k7-b'], "=x^3\\ \\Rightarrow\\ u'-\\frac{2}{x}u=-2x^3"], 'Üç terim de \\(-2\\) ile çarpıldı.'],
      ['Çarpan', [['\\mu=x^{-2}', 'k7-ok'], ["(x^{-2}u)'", 'k7-top'], '=-2x'], '\\(x^{-2}\\cdot(-2x^3)=-2x\\).'],
      ['İntegral', ['x^{-2}u=-x^2', ['+C', 'k7-c']], 'Sonra \\(x^2\\) ile çarpılır: \\(u=Cx^2-x^4\\).'],
      ['Koşul', ['1=C-1', 'C=2'], '\\(x=1\\), \\(y=1\\), yani \\(u=1\\) yazıldı.'],
      ['Geri dön', [['\\frac{1}{y^2}=2x^2-x^4', 'k7-ok'], ['y=\\frac{1}{x\\sqrt{2-x^2}}', 'k7-ok']], '\\(y(1)=1>0\\), artı kök. \\(0<x<\\sqrt{2}\\).'],
    ] },
    { ad: '2xyy′ = y² − 2x³,  y(1) = 2   (n = −1)', a: [
      ['Tür', ["2xyy'=y^2-2x^3"], '\\(y\'\\) katsayısında \\(y\\) var. Önce \\(y\'\\) yalnız bırakılır.'],
      ['Standart', ["y'-\\frac{1}{2x}y=-x^2y^{-1}"], '\\(2xy\\)\'ye bölündü. \\(\\frac{1}{y}=y^{-1}\\): Bernoulli, \\(n=-1\\).'],
      ['Böl', [["yy'", 'k7-a'], '-\\frac{1}{2x}', ['y^2', 'k7-b'], '=-x^2'], '\\(y^{-1}\\)\'e bölmek, \\(y\\) ile çarpmaktır.'],
      ['u seç', [['u=y^2', 'k7-b'], ["\\frac{u'}{2}=yy'", 'k7-a']], '\\(u=y^{1-(-1)}=y^2\\), \\(u\'=2yy\'\\).'],
      ['Yaz', [["\\frac{u'}{2}", 'k7-a'], '-\\frac{1}{2x}', ['u', 'k7-b'], "=-x^2\\ \\Rightarrow\\ u'-\\frac{1}{x}u=-2x^2"], '2 ile çarpıldı.'],
      ['Çarpan', [['\\mu=\\frac{1}{x}', 'k7-ok'], ["\\left(\\frac{u}{x}\\right)'", 'k7-top'], '=-2x'], '\\(\\int-\\frac{1}{x}\\,dx=-\\ln x\\).'],
      ['İntegral', ['\\frac{u}{x}=-x^2', ['+C', 'k7-c']], '\\(u=Cx-x^3\\).'],
      ['Koşul', ['4=C-1', 'C=5'], '\\(x=1\\), \\(u=y^2=4\\).'],
      ['Geri dön', [['y=\\sqrt{5x-x^3}', 'k7-ok']], '\\(y(1)=2>0\\), artı kök. \\(n<0\\) olduğu için \\(y=0\\) çözüm değildir.'],
    ] },
    { ad: 'dy/dx = y/(x²y² − x)   (x’e göre, n = 2)', a: [
      ['Tür', ['\\frac{dy}{dx}=\\frac{y}{x^2y^2-x}'], '\\(y\\)\'ye göre kalıba uymuyor. Paydada iki terim var, ters çevirmeyi dene.'],
      ['Ters çevir', ['\\frac{dx}{dy}+\\frac{1}{y}x=y\\,x^2'], 'Aranan artık \\(x(y)\\). Tek bozan \\(x^2\\): \\(x\\)\'e göre Bernoulli.'],
      ['Böl', [['\\frac{1}{x^2}\\frac{dx}{dy}', 'k7-a'], '+\\frac{1}{y}', ['\\frac{1}{x}', 'k7-b'], '=y'], '\\(x^2\\)\'ye bölündü.'],
      ['u seç', [['u=\\frac{1}{x}', 'k7-b'], ['-\\frac{du}{dy}=\\frac{1}{x^2}\\frac{dx}{dy}', 'k7-a']], 'Türev \\(y\\)\'ye göre alınır.'],
      ['Yaz', [['-\\frac{du}{dy}', 'k7-a'], '+\\frac{1}{y}', ['u', 'k7-b'], '=y\\ \\Rightarrow\\ \\frac{du}{dy}-\\frac{1}{y}u=-y'], '\\(-1\\) ile çarpıldı: \\(u\\)\'ya göre lineer.'],
      ['Çarpan', [['\\mu=\\frac{1}{y}', 'k7-ok'], ['\\frac{d}{dy}\\left(\\frac{u}{y}\\right)', 'k7-top'], '=-1'], '\\(\\int-\\frac{dy}{y}=-\\ln y\\).'],
      ['İntegral', ['\\frac{u}{y}=-y', ['+C', 'k7-c']], '\\(u=Cy-y^2\\).'],
      ['Geri dön', [['x=\\frac{1}{Cy-y^2}', 'k7-ok'], ['y=0', 'k7-ok']], '\\(x=\\dots\\) biçiminde bırakılır. Ters çevirirken \\(y\\)\'ye bölünmüştü, \\(y=0\\) ayrıca yazılır.'],
    ] },
  ];
  V.reg.bernoulliOynat = function (host) {
    const P = new V.Player(host, {
      stageClass: 'k7-sahne',
      speed: 0,
      render(f, sure, Q) {
        Q.stage.innerHTML = f.a
          .map(([et, p], j) => `<div class="k6-satir ${j > f.n ? 'gizli' : ''} ${j === f.n ? 'on' : ''}" ${j > f.n ? 'aria-hidden="true"' : ''}><div class="k6-et">${V.esc(et)}</div><div class="k7-ic">${p.map((t) => `<span class="${Array.isArray(t) ? t[1] : ''}">${mat('\\displaystyle ' + [].concat(t)[0])}</span>`).join('')}</div></div>`)
          .join('');
        const o = sure && Q.stage.querySelector('.k6-satir.on');
        if (o && o.animate) o.animate([{ opacity: 0.25, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: sure, easing: 'ease-out' });
      },
    });
    const hiz = P.card.querySelector('.viz-rng input'); // okunacak satır çok: en yavaş hızla başla
    hiz.value = 0;
    hiz.oninput();
    const yukle = (i) => P.load(OY[i].a.map((t, n) => ({ n, a: OY[i].a, msg: met(t[2]) })));
    acilir(P.ops, 'Denklem seç', OY.map((q) => q.ad), yukle);
    yukle(0);
  };

  // ---------------------------------------------------------------- 3) u düzlemi ve y düzlemi
  // g: u = y^(1-n) çözümü (x ve C'ye bağlı, sympy de okur). isr: u eksi olamıyorsa 1
  const UY = [
    { ad: 'y′ + y = y²', n: 2, d: "y'+y=y^2", l: "u'-u=-1", gt: 'u=1+Ce^{x}', yt: 'y=\\frac{1}{u}', g: '1+C*exp(x)', x: [-2.5, 2.5], uy: [-3, 5], yy: [-4, 4], C: -0.5, X: 0, isr: 0 },
    { ad: 'y′ − y = xy²', n: 2, d: "y'-y=xy^2", l: "u'+u=-x", gt: 'u=1-x+Ce^{-x}', yt: 'y=\\frac{1}{u}', g: '1-x+C*exp(-x)', x: [-2, 4], uy: [-3, 5], yy: [-4, 4], C: 1, X: 0, isr: 0 },
    { ad: 'xy′ + y = y³x⁴  (x > 0)', n: 3, d: "xy'+y=y^3x^4", l: "u'-\\frac{2}{x}u=-2x^3", gt: 'u=Cx^2-x^4', yt: 'y=\\frac{1}{\\sqrt{u}}', g: 'C*x**2-x**4', x: [-0.25, 2.25], uy: [-2, 4], yy: [-1, 5], C: 2, X: 1, isr: 1, bas: 0.02 },
    { ad: 'y′ + 2y = 2√y', n: 0.5, d: "y'+2y=2\\sqrt{y}", l: "u'+u=1", gt: 'u=1+Ce^{-x}', yt: 'y=u^2', g: '1+C*exp(-x)', x: [-2, 4], uy: [-3, 4], yy: [-1, 6], C: -1, X: 1, isr: 1 },
  ];
  const geri = (q, u) => (q.n === 2 ? 1 / u : q.n === 3 ? (u > 0 ? 1 / Math.sqrt(u) : NaN) : u >= 0 ? u * u : NaN);
  V.reg.uyAynasi = function (host) {
    const c = G.kart(host, 'Aynı çözüm iki düzlemde: u eğrisi ve y eğrisi');
    let i = 0;
    let { C, X } = UY[0];
    G.secim(c, 'Denklem', UY.map((q, j) => [String(j), q.ad]), '0', (v) => {
      i = +v;
      ({ C, X } = UY[i]);
      kC.set(C);
      kX.set(X);
      ciz();
    });
    const g = el('div', 'k8-cift');
    const [a, b] = [el('div'), el('div')];
    g.append(a, b);
    c.append(g);
    const ba = el('p', 'k8-bas');
    const bb = el('p', 'k8-bas');
    a.append(ba);
    b.append(bb);
    const yuk = (W) => Math.round(Math.min(320, Math.max(230, W * 0.8)));
    const solu = (q) => Math.max(q.x[0], q.bas ?? -99);
    // u = 0 olan x değerleri (işaret değişimi)
    function sifirlar(q) {
      const f = fn(q.g);
      const L = [];
      const [s, t] = [solu(q), q.x[1]];
      const N = 600;
      for (let j = 0; j < N; j++) {
        let p = s + ((t - s) * j) / N;
        let r = s + ((t - s) * (j + 1)) / N;
        if (f(p, C) === 0) L.push(p);
        else if (f(p, C) * f(r, C) < 0) {
          for (let m = 0; m < 50; m++) {
            const o = (p + r) / 2;
            if (f(p, C) * f(o, C) <= 0) r = o;
            else p = o;
          }
          L.push((p + r) / 2);
        }
      }
      return L;
    }
    const icinde = (v, [p, r]) => v >= p && v <= r;
    const sa = G.sahne(a, (W) => {
      const q = UY[i];
      const f = fn(q.g);
      const D = G.duzlem({ W, H: yuk(W), x: q.x, y: q.uy, yad: 'u' });
      if (q.isr) D.alan([[q.x[0], 0], [q.x[1], 0], [q.x[1], q.uy[0]], [q.x[0], q.uy[0]]], 'kotu');
      const dom = [solu(q), q.x[1]];
      [-2, -1, 0, 1, 2, 3].forEach((k) => D.egri((x) => f(x, k), '', dom));
      D.egri((x) => f(x, C), 'iki', dom);
      sifirlar(q).forEach((z) => D.nokta(z, 0, 'kotu'));
      const u = f(X, C);
      if (icinde(u, q.uy)) D.nokta(X, u, 'ok');
      return D.svg(`u düzlemi, C = ${say(C)}`);
    });
    const sb = G.sahne(b, (W) => {
      const q = UY[i];
      const f = fn(q.g);
      const D = G.duzlem({ W, H: yuk(W), x: q.x, y: q.yy, yad: 'y' });
      const Z = sifirlar(q);
      const uc = [solu(q), ...Z, q.x[1]];
      for (let j = 0; j + 1 < uc.length; j++) {
        const e = (uc[j + 1] - uc[j]) * 1e-4;
        const orta = f((uc[j] + uc[j + 1]) / 2, C);
        if (!q.isr || orta > 0) D.egri((x) => geri(q, f(x, C)), 'ana', [uc[j] + e, uc[j + 1] - e]);
      }
      if (q.n !== 0.5) Z.forEach((z) => D.cizgi([[z, q.yy[0]], [z, q.yy[1]]], 'ayk'));
      else Z.forEach((z) => D.nokta(z, 0, 'kotu'));
      const y = geri(q, f(X, C));
      if (isFinite(y) && icinde(y, q.yy)) D.nokta(X, y, 'ok');
      return D.svg(`y düzlemi, C = ${say(C)}`);
    });
    const r = el('div', 'gr-kaylar');
    c.append(r);
    const kC = G.kaydir(r, 'C =', { min: -2, max: 3, step: 0.25, val: C }, (v) => ((C = v), ciz()));
    const kX = G.kaydir(r, 'x =', { min: -2, max: 3, step: 0.25, val: X }, (v) => ((X = v), ciz()));
    const ac = G.canli();
    c.append(ac);
    const yak = (v) => (Number.isInteger(Math.round(v * 1e6) / 1e4) ? '=' : '\\approx') + String(Math.round(v * 100) / 100).replace('.', '{,}');
    function ciz() {
      const q = UY[i];
      const f = fn(q.g);
      ba.innerHTML = `${mat('u')} düzlemi, lineer: ${mat(q.l)}`;
      bb.innerHTML = `${mat('y')} düzlemi, Bernoulli: ${mat(q.d)}`;
      sa();
      sb();
      const Z = sifirlar(q);
      let h = `<p>${mat(q.gt)}, ${mat(`C=${tsay(C)}`)}. Geri dönüş ${mat(q.yt)}.</p>`;
      if (q.bas && X <= 0) h += `<p>${mat(`x=${tsay(X)}`)}: bu denklemde ${mat('x>0')} alıyoruz, x değerini büyüt.</p>`;
      else {
        const u = f(X, C);
        const y = geri(q, u);
        h += `<p>Yeşil nokta, ${mat(`x=${tsay(X)}`)}: ${mat(`u${yak(u)}`)}`;
        if (Math.abs(u) < 1e-9 && q.n !== 0.5) h += `. ${mat('u=0')} olduğundan ${mat('y')} tanımsız.</p>`;
        else if (!isFinite(y)) h += `. ${mat(q.n === 3 ? 'u=\\frac{1}{y^2}' : 'u=\\sqrt{y}')} eksi olamaz, burada ${mat('y')} yok.</p>`;
        else h += `, ${mat(`y${yak(y)}`)}.</p>`;
      }
      if (q.n === 0.5) {
        h += Z.length
          ? `<p class="gr-hukum ara">${mat(`x${yak(Z[0])}`)} noktasında u = 0: çözüm orada y = 0 çözümüne değer</p><p>Kırmızı bölgede ${mat('u<0')}. ${mat('u=\\sqrt{y}')} eksi olamayacağı için eğri yalnız ${mat('u\\geq0')} olan yerde alınır. Değme noktasında teklik bozulur: aynı noktadan ${mat('y=0')} da geçer.</p>`
          : `<p class="gr-hukum ok">u hep artı: çözüm görünen aralığın tamamında geçerli</p><p>${C === 0 ? `${mat('u=1')}, ${mat('y=1')}: sabit çözüm.` : `Sağa gidince ${mat('Ce^{-x}\\to0')}, bütün çözümler ${mat('y=1')} doğrusuna yaklaşır.`}</p>`;
      } else if (Z.length) {
        h += `<p class="gr-hukum kotu">${Z.map((z) => mat(`x${yak(z)}`)).join(' ve ')} ${Z.length > 1 ? 'noktalarında' : 'noktasında'} u = 0: y sonsuza gider</p><p>${mat('u')} eğrisi orada düzgünce geçiyor, ama ${mat(q.yt)} için payda sıfır. Kesikli doğru çözümün <b>sınırıdır</b>. Çözüm onun bir yanında yaşar, hangisinde olduğunu başlangıç koşulu söyler.${q.isr ? ` Kırmızı bölgede ${mat('u<0')}, karşılığında gerçek ${mat('y')} yok.` : ''}</p>`;
      } else if (q.isr && f((solu(q) + q.x[1]) / 2, C) < 0) h += `<p class="gr-hukum kotu">u her yerde eksi: bu C için gerçek çözüm yok</p><p>${mat('u=\\frac{1}{y^2}')} artı olmak zorunda. ${mat('C>0')} seç.</p>`;
      else h += `<p class="gr-hukum ok">Görünen aralıkta u sıfır olmuyor: y kopmadan sürüyor</p><p>${i === 0 && C === 0 ? `${mat('u=1')}, ${mat('y=1')}: sabit çözüm.` : `Hangi C seçilirse seçilsin ${mat('y=\\frac{1}{u}')} hiç sıfır olmaz. ${mat('y=0')} çözümü bu yüzden ayrıca yazılır.`}</p>`;
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 4) Bernoulli mi?
  // t: lin | by | bx | yok.  f: dy/dx (sympy yazımı), P, Q: standart biçimin p ve q'su. s: standart biçim, L: u'ya göre lineer hâli
  const TUR = { lin: 'Lineer (y’ye ya da x’e göre)', by: 'Bernoulli, y’ye göre', bx: 'Bernoulli, x’e göre', yok: 'Hiçbiri' };
  const BM = [
    { ad: "x²y′ − y² = 2xy", d: "x^2y'-y^2=2xy", t: 'by', n: 2, f: '(y**2+2*x*y)/x**2', P: '-2/x', Q: '1/x**2', s: "y'-\\frac{2}{x}y=\\frac{1}{x^2}y^2", L: "u'+\\frac{2}{x}u=-\\frac{1}{x^2}", w: '\\(x^2\\)\'ye böl, \\(y\\) terimini sola al. Üç terim kalır: \\(y\'\\), \\(y\\) ve \\(y^2\\).' },
    { ad: 'y′ + 2xy = x·e^(−x²)', d: "y'+2xy=xe^{-x^2}", t: 'lin', f: 'x*exp(-x**2)-2*x*y', w: '\\(y\\) yalnız birinci kuvvette, sağ tarafta \\(y\\) yok. Dönüşüm gerekmez, doğrudan \\(\\mu\\) bulunur.' },
    { ad: 'xy′ − 4y = x²√y', d: "xy'-4y=x^2\\sqrt{y}", t: 'by', n: 0.5, f: '(4*y+x**2*sqrt(y))/x', P: '-4/x', Q: 'x', s: "y'-\\frac{4}{x}y=x\\,y^{1/2}", L: "u'-\\frac{2}{x}u=\\frac{x}{2}", w: 'Kök de bir kuvvettir: \\(\\sqrt{y}=y^{1/2}\\).' },
    { ad: 'y′ + y = xy² + 1', d: "y'+y=xy^2+1", t: 'yok', f: 'x*y**2+1-y', w: '\\(xy^2\\)\'nin yanında \\(y\\) içermeyen \\(1\\) terimi var. \\(y^2\\)\'ye bölünce \\(\\frac{1}{y^2}\\) kalır, \\(u=\\frac{1}{y}\\) onu temizlemez. Bu tür (Riccati) Konu 9\'da.' },
    { ad: '2xyy′ = y² − 2x³', d: "2xyy'=y^2-2x^3", t: 'by', n: -1, f: '(y**2-2*x**3)/(2*x*y)', P: '-1/(2*x)', Q: '-x**2', s: "y'-\\frac{1}{2x}y=-x^2y^{-1}", L: "u'-\\frac{1}{x}u=-2x^2", w: '\\(2xy\\)\'ye bölünce \\(\\frac{y}{2x}\\) ve \\(\\frac{x^2}{y}\\) kalır. \\(\\frac{1}{y}=y^{-1}\\) de bir kuvvettir.' },
    { ad: 'y′ = y/(x²y² − x)', d: "y'=\\frac{y}{x^2y^2-x}", t: 'bx', n: 2, f: 'y/(x**2*y**2-x)', P: '1/y', Q: 'y', s: '\\frac{dx}{dy}+\\frac{1}{y}x=y\\,x^2', L: '\\frac{du}{dy}-\\frac{1}{y}u=-y', w: 'Ters çevir: \\(\\frac{dx}{dy}=\\frac{x^2y^2-x}{y}=yx^2-\\frac{x}{y}\\). Yalnız \\(x\\) ve \\(x^2\\) var.' },
    { ad: 'y′ = y − xy³e^(−2x)', d: "y'=y-xy^3e^{-2x}", t: 'by', n: 3, f: 'y-x*y**3*exp(-2*x)', P: '-1', Q: '-x*exp(-2*x)', s: "y'-y=-xe^{-2x}y^3", L: "u'+2u=2xe^{-2x}", w: '\\(y\\) sola geçince kalıp görünür. \\(xe^{-2x}\\) yalnız \\(x\\)\'e bağlı, \\(q\\)\'nun parçası.' },
    { ad: 'y′ = 1/(x + y²)', d: "y'=\\frac{1}{x+y^2}", t: 'lin', f: '1/(x+y**2)', w: 'Ters çevir: \\(\\frac{dx}{dy}-x=y^2\\). \\(x\\) yalnız birinci kuvvette, sağ taraf yalnız \\(y\\)\'ye bağlı: \\(x\\)\'e göre <b>lineer</b>. Buradaki \\(y^2\\) bağımsız değişkenin kuvvetidir, zararsızdır.' },
    { ad: 'y′ + 2xy + xy⁴ = 0', d: "y'+2xy+xy^4=0", t: 'by', n: 4, f: '-2*x*y-x*y**4', P: '2*x', Q: '-x', s: "y'+2xy=-x\\,y^4", L: "u'-6xu=3x", w: '\\(y^4\\) terimi sağa geçer ve eksi olur: \\(q=-x\\).' },
    { ad: 'y′ + y = xy² + y³', d: "y'+y=xy^2+y^3", t: 'yok', f: 'x*y**2+y**3-y', w: 'İki ayrı bozan kuvvet var: \\(y^2\\) ve \\(y^3\\). Birini bölerek yok edersen öteki kalır. Tek bir \\(n\\) okunamaz.' },
    { ad: 'y′ = 1/(xy + x²y³)', d: "y'=\\frac{1}{xy+x^2y^3}", t: 'bx', n: 2, f: '1/(x*y+x**2*y**3)', P: '-y', Q: 'y**3', s: '\\frac{dx}{dy}-y\\,x=y^3x^2', L: '\\frac{du}{dy}+y\\,u=-y^3', w: 'Paydada iki terim var, ters çevir: \\(\\frac{dx}{dy}=xy+x^2y^3\\).' },
    { ad: 'x dy − y dx = √(xy) dx', d: 'x\\,dy-y\\,dx=\\sqrt{xy}\\,dx', t: 'by', n: 0.5, f: '(y+sqrt(x*y))/x', P: '-1/x', Q: '1/sqrt(x)', s: "y'-\\frac{1}{x}y=\\frac{1}{\\sqrt{x}}\\,y^{1/2}", L: "u'-\\frac{1}{2x}u=\\frac{1}{2\\sqrt{x}}", w: '\\(x>0\\) için \\(\\sqrt{xy}=\\sqrt{x}\\sqrt{y}\\). \\(dx\\)\'e ve \\(x\\)\'e böl.' },
  ];
  V.reg.bernoulliMi = function (host) {
    const c = G.kart(host, 'Bernoulli mi? Tanı, n değerini oku, u dönüşümünü seç');
    const sonrakine = () => {
      sec((+s.value + 1) % BM.length);
      odakla();
    };
    const s = acilir(c, 'Denklem seç', BM.map((q, i) => `${i + 1}. ${q.ad}`), (i) => sec(i));
    const den = el('div', 'k8-den');
    const oz = el('ul', 'k1-ozet');
    const soru = el('div');
    c.append(den, oz, soru);
    let D;
    let adim;
    let ver;
    const harf = () => (D.t === 'bx' ? 'x' : 'y');
    const N = [-1, 0.5, 2, 3, 4];
    const ADIM = [
      { ad: 'Tür', s: () => 'Hangi tür?', o: () => Object.entries(TUR), d: () => D.t },
      { ad: 'n', s: () => 'n kaç?', o: () => N.map((v) => [v, mat(tsay(v))]), d: () => D.n },
      { ad: 'u', s: () => 'Hangi dönüşüm lineer yapar?', o: () => [...new Set([1 - D.n, -D.n, D.n - 1, D.n, D.n + 1])].filter((v) => v).slice(0, 4).sort((a, b) => a - b).map((v) => [v, mat(`u=${kuv(harf(), v)}`)]), d: () => 1 - D.n },
    ];
    const adimSay = () => (D.n === undefined ? 1 : 3);
    const metin = (i) => ADIM[i].o().find((q) => q[0] === ADIM[i].d())[1];
    function neden(i) {
      if (i === 0) return `<p>${met(D.w)}</p>` + (D.s ? `<p>Standart biçim:</p>${matd(D.s)}` : '');
      if (i === 1) return `<p>Standart biçime bak:</p>${matd(D.s)}<p>Sağdaki kuvvet ${mat(kuv(harf(), D.n))}, öyleyse ${mat(`n=${tsay(D.n)}`)}.</p>`;
      const yan = ver !== 1 - D.n ? `<p>${mat(`u=${kuv(harf(), ver)}`)} seçseydin sağda ${mat(kuv(harf(), D.n + ver - 1))} kalırdı, lineer olmazdı.</p>` : '';
      return `${yan}<p>${mat(`1-n=1-${G.par(D.n)}=${tsay(1 - D.n)}`)}. ${mat('p')} ve ${mat('q')} bu sayıyla çarpılır:</p>${matd(D.L)}<p>Artık Konu 7'deki lineer denklem.</p>`;
    }
    function sec(i) {
      s.value = i;
      D = BM[i];
      adim = 0;
      ver = null;
      ciz();
    }
    const odakla = () => soru.querySelector('.k1-sec button').focus({ preventScroll: true });
    function ciz(odak) {
      den.innerHTML = mat('\\displaystyle ' + D.d);
      oz.innerHTML = ADIM.slice(0, adimSay()).map((a, i) => `<li class="${i === adim ? 'on' : ''}">${i + 1}. ${a.ad}${i < adim || (i === adim && ver !== null) ? ': <b>' + metin(i) + '</b>' : ''}</li>`).join('');
      if (adim === 0 && ver === null) oz.innerHTML = '<li class="on">1. Tür</li>'; // ipucu verme
      soru.innerHTML = '';
      const A = ADIM[adim];
      soru.append(el('p', 'k1-soru', A.s()));
      const r = el('div', 'k1-sec');
      A.o().forEach(([v, t]) => {
        const b = G.dugme(r, t, () => {
          ver = v;
          ciz(true);
        }, ver === null ? 'primary-soft' : v === A.d() ? 'dogru' : v === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      soru.append(r);
      const ac = G.canli();
      soru.append(ac);
      if (ver === null) {
        if (adim === 0) ac.innerHTML = '<p class="gr-not">Önce kendin cevapla. Doğru ya da yanlış, gerekçesi hemen yazılır.</p>';
        return;
      }
      const dg = ver === A.d();
      ac.innerHTML = `<p class="gr-hukum ${dg ? 'ok' : 'kotu'}">${dg ? 'Doğru' : 'Değil. Doğrusu: ' + metin(adim)}</p>${neden(adim)}`;
      const son = adim === adimSay() - 1;
      const b = G.dugme(soru, son ? 'Sıradaki denklem' : adim === 0 ? 'Sonraki adım: n' : 'Sonraki adım: u', () => {
        if (son) return sonrakine();
        adim++;
        ver = null;
        ciz();
        odakla();
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    sec(0);
  };

  V.k8veri = { uy: UY, mi: BM, oynat: OY };
})();

/* Konu 9 arayüzleri: adayDene, riccatiOynat, riccatiAile, tahminLineer, ikiOzel */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd } = G;
  // "\( ... \)" parçalarını formüle çevir
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));
  // "exp(-x)*x" gibi bir yazımı işleve çevir (aynı yazımı doğrulama betiği sympy ile okur)
  const fn = (s) => new Function('x', 'const {exp, tan, cos, log} = Math; return ' + s);
  const kat = (k, ad) => (Math.abs(k) < 1e-9 ? '0' : (k === 1 ? '' : k === -1 ? '-' : tsay(k)) + ad);
  const isa = (k, ad) => (Math.abs(k) < 1e-9 ? '' : (k < 0 ? '-' : '+') + kat(Math.abs(k), ad));
  const yak = (v) => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-7 ? '=' : '\\approx') + String(Math.round(v * 100) / 100 || 0).replace('.', '{,}');
  const yuk = (W) => Math.round(Math.min(400, Math.max(270, W * 0.74)));

  function acilir(ust, ad, liste, sec) {
    const r = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', ad);
    liste.forEach((q, i) => s.append(new Option(q, i)));
    s.onchange = () => sec(+s.value);
    r.append(s);
    ust.append(r);
    return s;
  }

  // ---------------------------------------------------------------- 1) y1 = a/x adayı: birinci grup sıfır oluyor mu?
  // y' + P y^2 + (Q/x) y + R/x^2 = 0,  h(a) = P a^2 + (Q-1) a + R
  const AD = [
    { ad: 'y′ − y² + y/x + 4/x² = 0', P: -1, Q: 1, R: 4, a: 1 },
    { ad: 'y′ − y² + y/x + 1/x² = 0', P: -1, Q: 1, R: 1, a: 2 },
    { ad: 'y′ + 4y² − 4y/x + 1/x² = 0', P: 4, Q: -4, R: 1, a: 0.5 },
    { ad: 'y′ + y² − y/x + 1/x² = 0', P: 1, Q: -1, R: 1, a: -1 },
    { ad: 'y′ + y² + y/x + 1/x² = 0', P: 1, Q: 1, R: 1, a: 1 },
  ];
  const hf = (q, a) => q.P * a * a + (q.Q - 1) * a + q.R;
  V.reg.adayDene = function (host) {
    const c = G.kart(host, 'y₁ = a/x adayını dene: denklem ne zaman lineer olur?');
    let q = AD[0];
    let a = q.a;
    acilir(c, 'Denklem seç', AD.map((t) => t.ad), (i) => {
      q = AD[i];
      a = q.a;
      ka.set(a);
      ciz();
    });
    const g = el('div', 'gr-iki');
    g.style.marginTop = '12px';
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const sahne = G.sahne(sol, (W) => {
      const D = G.duzlem({ W, H: Math.round(Math.min(330, Math.max(240, W * 0.66))), x: [-3.3, 3.3], y: [-6, 8], xad: 'a', yad: 'h(a)', yadim: 2 });
      const h = hf(q, a);
      const ok = Math.abs(h) < 1e-9;
      D.egri((t) => hf(q, t), 'ana');
      const hh = Math.max(-6, Math.min(8, h));
      if (!ok) D.cizgi([[a, 0], [a, hh]], 'ayk');
      D.nokta(a, hh, ok ? 'ok' : 'kotu');
      return D.svg(`h(a) parabolü, a = ${say(a)} için h = ${say(h)}`);
    });
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const ka = G.kaydir(r, 'a =', { min: -3, max: 3, step: 0.25, val: a }, (v) => ((a = v), ciz()));
    const ac = G.canli();
    g.append(ac);
    function ciz() {
      sahne();
      const { P, Q, R } = q;
      const h = hf(q, a);
      const A = 2 * P * a + Q;
      const ok = Math.abs(h) < 1e-9;
      const k = (v, alt) => (Math.abs(v) < 1e-9 ? '0' : `\\frac{${tsay(v)}}{${alt}}`);
      const top = G.bas([-a, P * a * a, Q * a, R].map((v) => (Math.abs(v) < 1e-9 ? '' : G.terim(v, ''))).join(''));
      let H = `<p>${mat(`y=\\frac{${tsay(a)}}{x}+\\frac{1}{u}`)} yazılınca terimler üç gruba ayrılır:</p><ul class="k9-grup">`;
      H += `<li class="g0 ${ok ? 'ok' : ''}"><b>${mat('y_1')} grubu</b><div>${mat(`\\displaystyle\\frac{${top}}{x^2}=${k(h, 'x^2')}`)}</div></li>`;
      H += `<li class="g1"><b>${mat('\\frac{1}{u^2}')} grubu</b><div>${mat(`\\displaystyle\\frac{-u'${isa(P, '').replace(/^([+-])$/, '$11')}}{u^2}`)}</div></li>`;
      H += `<li class="g2"><b>${mat('\\frac{1}{u}')} grubu</b><div>${mat(`\\displaystyle\\frac{2p\\,y_1+q}{u}=${Math.abs(A) < 1e-9 ? '0' : `\\frac{${tsay(A)}}{x\\,u}`}`)}</div></li></ul>`;
      const solT = `u'${Math.abs(A) < 1e-9 ? '' : `${A > 0 ? '-' : '+'}\\frac{${tsay(Math.abs(A))}}{x}\\,u`}`;
      H += `<p>${mat('-u^2')} ile çarp:</p>`;
      if (ok) {
        H += matd(`${solT}=${tsay(P)}`) + `<p class="gr-hukum ok">Birinci grup sıfır: denklem lineer</p><p>${mat(`a=${tsay(a)}`)} parabolün kökü. ${mat(`y_1=\\frac{${tsay(a)}}{x}`)} gerçek bir özel çözüm.</p>`;
      } else {
        H += matd(`${solT}=${tsay(P)}${h < 0 ? '-' : '+'}\\frac{${tsay(Math.abs(h))}}{x^2}\\,u^2`);
        const d = (q.Q - 1) ** 2 - 4 * P * R;
        H += `<p class="gr-hukum kotu">u² terimi kaldı: lineer değil</p><p>${mat(`y_1=\\frac{${tsay(a)}}{x}`)} çözüm olmadığı için birinci grup sıfırlanmadı. `;
        H += d < 0 ? `Bu denklemde parabol yatay ekseni hiç kesmiyor: <b>hiçbir ${mat('a')} olmaz</b>, ${mat('\\frac{a}{x}')} biçiminde özel çözüm yok.` : `Noktayı yatay eksene indir: ${mat('h(a)=0')} olan ${mat('a')} aranıyor${d === 0 ? ' (parabol eksene yalnız değiyor, tek kök var)' : ' (iki tane var)'}.`;
        H += '</p>';
      }
      ac.innerHTML = H;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 2) çözüm oynatıcısı
  // satır: [etiket, parçalar, açıklama]. k7-a: u'lü parça, k7-b: u olan parça, k9-y1: toplamı sıfır olan grup, k7-c: sabit, k7-ok: sonuç
  const OY = [
    { ad: 'Uzun yol: y′ − y² + y/x + 4/x² = 0', a: [
      ['Tür', ["y'-y^2+\\frac{1}{x}y+\\frac{4}{x^2}=0"], '\\(y^2\\) var, \\(y\\) içermeyen \\(\\frac{4}{x^2}\\) de var: Riccati. Standart biçimde. Verilen özel çözüm \\(y_1=\\frac{2}{x}\\).'],
      ['Kontrol', [['-\\frac{2}{x^2}-\\frac{4}{x^2}+\\frac{2}{x^2}+\\frac{4}{x^2}=0', 'k9-y1']], '\\(y_1=\\frac{2}{x}\\) denklemde yerine kondu. Toplam sıfır, gerçekten çözüm.'],
      ['Dönüşüm', ['y=\\frac{2}{x}+\\frac{1}{u},', "y'=-\\frac{2}{x^2}-\\frac{u'}{u^2}"], 'Türevde \\(\\left(\\frac{1}{u}\\right)\'=-\\frac{u\'}{u^2}\\).'],
      ['Kareyi aç', ['y^2=\\frac{4}{x^2}+\\frac{4}{xu}+\\frac{1}{u^2}'], 'Ortadaki terimi unutma: \\(2\\cdot\\frac{2}{x}\\cdot\\frac{1}{u}\\).'],
      ['Yerine koy', [['-\\frac{2}{x^2}-\\frac{4}{x^2}+\\frac{2}{x^2}+\\frac{4}{x^2}', 'k9-y1'], ["-\\frac{u'}{u^2}-\\frac{1}{u^2}", 'k7-a'], ['-\\frac{4}{xu}+\\frac{1}{xu}', 'k7-b'], '=0'], 'Terimler renklerine göre toplandı. Kırmızı grup, kontrol satırındaki toplamın aynısı.'],
      ['Sadeleştir', [["-\\frac{u'+1}{u^2}", 'k7-a'], ['-\\frac{3}{xu}', 'k7-b'], '=0'], 'Kırmızı grup sıfır oldu ve gitti. \\(-4+1=-3\\).'],
      ['Lineer', [["u'", 'k7-a'], ['+\\frac{3}{x}u', 'k7-b'], '=-1'], 'Her terim \\(-u^2\\) ile çarpıldı. Kısa yolun verdiği denklem de bu.'],
      ['Çarpan', [['\\mu=x^3', 'k7-ok'], ["(x^3u)'=-x^3"]], '\\(e^{3\\ln x}=x^3\\).'],
      ['İntegral', ['x^3u=-\\frac{x^4}{4}', ['+c', 'k7-c']], 'Sabit tam bu satırda yazılır.'],
      ['Tek kesir', ['u=\\frac{4c-x^4}{4x^3}'], '\\(x^3\\)\'e bölündü, payda eşitlendi. Ters çevirmek için tek kesir gerekir.'],
      ['Geri dön', [['y=\\frac{2}{x}+\\frac{4x^3}{C-x^4}', 'k7-ok'], ['y=\\frac{2}{x}', 'k7-ok']], '\\(C=4c\\). Özel çözümün kendisi de ayrıca yazıldı.'],
    ] },
    { ad: 'Kısa yol: y′ = y² − y/x − 1/x²', a: [
      ['Tür', ["y'=y^2-\\frac{y}{x}-\\frac{1}{x^2}"], 'Riccati, ama terimler sağda. Katsayıları henüz okuma.'],
      ['Sola topla', ["y'-y^2+\\frac{1}{x}y+\\frac{1}{x^2}=0"], 'Taraf değiştiren her terimin işareti değişti.'],
      ['Oku', ['p=-1', 'q=\\frac{1}{x}'], 'Defterdeki yanlış burada başlamış: işaretler sağdayken okunmuş.'],
      ['Kontrol', [['-\\frac{1}{x^2}-\\frac{1}{x^2}+\\frac{1}{x^2}+\\frac{1}{x^2}=0', 'k9-y1']], '\\(y_1=\\frac{1}{x}\\) çözümdür.'],
      ['2py₁ + q', [['-\\frac{2}{x}+\\frac{1}{x}=-\\frac{1}{x}', 'k7-b']], '\\(2\\cdot(-1)\\cdot\\frac{1}{x}+\\frac{1}{x}\\).'],
      ['Lineer', [["u'", 'k7-a'], ['+\\frac{1}{x}u', 'k7-b'], '=-1'], 'Formül \\(u\'-(2p\\,y_1+q)\\,u=p\\). Eksi ile eksi artı yaptı.'],
      ['Çarpan', [['\\mu=x', 'k7-ok'], ["(xu)'=-x"]], '\\(e^{\\ln x}=x\\), \\(x>0\\).'],
      ['İntegral', ['xu=-\\frac{x^2}{2}', ['+c', 'k7-c']], 'Sonra \\(x\\)\'e bölünür: \\(u=\\frac{2c-x^2}{2x}\\).'],
      ['Geri dön', [['y=\\frac{1}{x}+\\frac{2x}{C-x^2}', 'k7-ok'], ['y=\\frac{1}{x}', 'k7-ok']], '\\(C=2c\\). \\(u\\) ters çevrildi, \\(y_1\\)\'e eklendi.'],
    ] },
    { ad: 'y₁ = xᵐ: xy′ = y² + y − x²', a: [
      ['Tür', ["xy'=y^2+y-x^2"], 'Riccati. Özel çözümün yalnız biçimi biliniyor.'],
      ['m\'yi bul', ['(m-1)x^m=x^{2m}-x^2', ['m=1', 'k7-ok']], '\\(y=x^m\\) yerine kondu. Sağın sıfır olması için \\(2m=2\\), o zaman sol da sıfır. \\(y_1=x\\).'],
      ['Standart', ["y'-\\frac{1}{x}y^2-\\frac{1}{x}y+x=0"], '\\(x\\)\'e bölündü, sola toplandı. \\(p=q=-\\frac{1}{x}\\).'],
      ['2py₁ + q', [['-2-\\frac{1}{x}', 'k7-b']], '\\(2\\cdot\\left(-\\frac{1}{x}\\right)\\cdot x=-2\\).'],
      ['Lineer', [["u'", 'k7-a'], ['+\\left(2+\\frac{1}{x}\\right)u', 'k7-b'], '=-\\frac{1}{x}'], 'Parantezin önündeki eksi iki terimi de artı yaptı.'],
      ['Çarpan', [['\\mu=xe^{2x}', 'k7-ok'], ["(xe^{2x}u)'=-e^{2x}"]], '\\(e^{2x+\\ln x}=e^{2x}\\cdot x\\).'],
      ['İntegral', ['xe^{2x}u=-\\frac{e^{2x}}{2}', ['+c', 'k7-c']], '\\(u=\\frac{2c-e^{2x}}{2xe^{2x}}\\).'],
      ['Geri dön', [['y=x+\\frac{2xe^{2x}}{C-e^{2x}}', 'k7-ok'], ['y=x', 'k7-ok']], '\\(C=2c\\). Payda eşitlenirse \\(y=x\\,\\frac{C+e^{2x}}{C-e^{2x}}\\).'],
    ] },
    { ad: 'Göster: y′ − y²/x⁴ − 5y/x − x² = 0', a: [
      ['Tür', ["y'-\\frac{1}{x^4}y^2-\\frac{5}{x}y-x^2=0"], 'Riccati, standart biçimde. \\(p=-\\frac{1}{x^4}\\), \\(q=-\\frac{5}{x}\\).'],
      ['Göster', [['-3x^2-x^2+5x^2-x^2=0', 'k9-y1']], '\\(y_1\'=-3x^2\\), \\(y_1^2=x^6\\). Soru bunu istiyor, ayrı puandır.'],
      ['2py₁ + q', [['+\\frac{2}{x}-\\frac{5}{x}=-\\frac{3}{x}', 'k7-b']], '\\(2\\cdot\\left(-\\frac{1}{x^4}\\right)\\cdot(-x^3)=+\\frac{2}{x}\\). Defterde buraya \\(-\\frac{2}{x}\\) yazılmış.'],
      ['Lineer', [["u'", 'k7-a'], ['+\\frac{3}{x}u', 'k7-b'], '=-\\frac{1}{x^4}'], '\\(u\'-(2p\\,y_1+q)\\,u=p\\).'],
      ['Çarpan', [['\\mu=x^3', 'k7-ok'], ["(x^3u)'=-\\frac{1}{x}"]], '\\(x^3\\cdot\\frac{1}{x^4}=\\frac{1}{x}\\).'],
      ['İntegral', ['x^3u=-\\ln|x|', ['+C', 'k7-c']], 'Defterde \\(+C\\) unutulmuş.'],
      ['Geri dön', [['y=-x^3+\\frac{x^3}{C-\\ln|x|}', 'k7-ok'], ['y=-x^3', 'k7-ok']], '\\(u=\\frac{C-\\ln|x|}{x^3}\\) ters çevrildi.'],
    ] },
    { ad: 'İki çözüm: y′ − x³y² − y/x + x⁵ = 0', a: [
      ['Tür', ["y'-x^3y^2-\\frac{1}{x}y+x^5=0"], 'Riccati ve iki özel çözüm verilmiş, \\(y_1=x\\) ve \\(y_2=-x\\): kısa formül.'],
      ['Formül', ['\\frac{y-y_1}{y-y_2}=C\\,e^{-\\int p\\,(y_1-y_2)\\,dx}'], 'Yalnız \\(p\\) gerekiyor. \\(p=-x^3\\).'],
      ['Fark', [['y_1-y_2=2x', 'k7-b']], '\\(x-(-x)=2x\\).'],
      ['Üs', ['-\\int(-x^3)(2x)\\,dx=\\frac{2x^5}{5}'], 'İki eksi artı yaptı: \\(\\int2x^4\\,dx\\).'],
      ['Yaz', ['\\frac{y-x}{y+x}=C\\,e^{2x^5/5}=E'], 'Payda \\(y-(-x)=y+x\\). Sağ tarafa kısaca \\(E\\) dendi.'],
      ['Topla', [['y(1-E)', 'k7-a'], '=', ['x(1+E)', 'k7-b']], '\\(y-x=Ey+Ex\\). \\(y\\)\'liler sola, ötekiler sağa.'],
      ['Sonuç', [['y=x\\,\\frac{1+Ce^{2x^5/5}}{1-Ce^{2x^5/5}}', 'k7-ok'], ['y=-x', 'k7-ok']], '\\(C=0\\) verince \\(y_1\\) çıkar, \\(y_2\\) ise ayrıca yazılır.'],
    ] },
  ];
  V.reg.riccatiOynat = function (host) {
    const P = new V.Player(host, {
      stageClass: 'k7-sahne',
      speed: 0,
      render(f, sure, Q) {
        Q.stage.innerHTML = f.a
          .map(([et, p], j) => `<div class="k6-satir ${j > f.n ? 'gizli' : ''} ${j === f.n ? 'on' : ''}" ${j > f.n ? 'aria-hidden="true"' : ''}><div class="k6-et">${V.esc(et)}</div><div class="k7-ic">${p.map((t) => `<span class="${(Array.isArray(t) && t[1]) || ''}">${mat('\\displaystyle ' + [].concat(t)[0])}</span>`).join('')}</div></div>`)
          .join('');
        const o = sure && Q.stage.querySelector('.k6-satir.on');
        if (o && o.animate) o.animate([{ opacity: 0.25, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: sure, easing: 'ease-out' });
      },
    });
    const hiz = P.card.querySelector('.viz-rng input'); // okunacak satır çok: en yavaş hızla başla
    hiz.value = 0;
    hiz.oninput();
    const yukle = (i) => P.load(OY[i].a.map((t, n) => ({ n, a: OY[i].a, msg: met(t[2]) })));
    acilir(P.ops, 'Denklem seç', OY.map((q) => q.ad), yukle);
    yukle(0);
  };

  // ---------------------------------------------------------------- 3) çözüm ailesi
  // y = y1 + 1/u,  u = C a(x) + b(x). bas: aralığın sol ucu (x > 0 ise). dur: denklemin tekil noktası
  const AI = [
    { ad: 'y′ = (y − x)² + 1', d: "y'=(y-x)^2+1", y1: 'x', yt: 'x', a: '1', b: '-x', gt: 'y=x+\\frac{1}{C-x}', x: [-4, 4], y: [-6, 6], C: 1, x0: 0 },
    { ad: 'y′ = y² − y/x − 1/x²', d: "y'=y^2-\\frac{y}{x}-\\frac{1}{x^2}", y1: '1/x', yt: '\\frac{1}{x}', a: '1/(2*x)', b: '-x/2', gt: 'y=\\frac{1}{x}+\\frac{2x}{C-x^2}', x: [-0.25, 4], y: [-6, 6], C: 4, x0: 1, bas: 0.02, s0: ['-1/x', '-\\frac{1}{x}'] },
    { ad: 'xy′ = y² + y − x²', d: "xy'=y^2+y-x^2", y1: 'x', yt: 'x', a: 'exp(-2*x)/(2*x)', b: '-1/(2*x)', gt: 'y=x+\\frac{2xe^{2x}}{C-e^{2x}}', x: [-0.25, 4], y: [-6, 6], C: -4, x0: 1, bas: 0.02, s0: ['-x', '-x'] },
    { ad: '(1 − x³)y′ = y² − x²y − 2x', d: "(1-x^3)y'=y^2-x^2y-2x", y1: '-(x**2)', yt: '-x^2', a: '1/(1-x**3)', b: '-x/(1-x**3)', gt: 'y=-x^2+\\frac{1-x^3}{C-x}', x: [-3, 4], y: [-7, 5], C: 2, x0: 0, dur: 1, s0: ['-1/x', '-\\frac{1}{x}'] },
    { ad: 'y′ = y² − 3y + 2', d: "y'=y^2-3y+2", y1: '1', yt: '1', a: 'exp(x)', b: '1', gt: 'y=1+\\frac{1}{1+Ce^{x}}', x: [-4, 4], y: [-4, 5], C: -2, x0: 0, s0: ['2', '2'] },
  ];
  // u(x) = 0 kökleri ve tekil nokta, [s, t] aralığında
  function sifirlar(U, s, t) {
    const L = [];
    const N = 700;
    for (let j = 0; j < N; j++) {
      let p = s + ((t - s) * j) / N;
      let r = s + ((t - s) * (j + 1)) / N;
      const [up, ur] = [U(p), U(r)];
      if (!isFinite(up) || !isFinite(ur)) continue;
      if (up === 0) L.push(p);
      else if (up * ur < 0) {
        for (let m = 0; m < 50; m++) {
          const o = (p + r) / 2;
          if (U(p) * U(o) <= 0) r = o;
          else p = o;
        }
        L.push((p + r) / 2);
      }
    }
    return L;
  }
  V.reg.riccatiAile = function (host) {
    const c = G.kart(host, 'Özel çözüm ve genel çözüm: C değiştir ya da bir noktaya dokun');
    let q, F1, A, B, C, x0, y0, D;
    const oku = (i) => {
      q = AI[i];
      [F1, A, B] = [fn(q.y1), fn(q.a), fn(q.b)];
      C = q.C;
      x0 = q.x0;
      y0 = Y(x0);
    };
    const U = (x) => C * A(x) + B(x);
    const Y = (x) => F1(x) + 1 / U(x);
    G.secim(c, 'Denklem', AI.map((t, j) => [String(j), t.ad]), '0', (v) => {
      oku(+v);
      ayar();
      ciz();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    const ac = G.canli();
    g.append(sol, ac);
    c.append(g);
    oku(0);
    const solu = () => Math.max(q.x[0], q.bas ?? -99);
    // eğrinin kopma noktaları: u'nun sıfırları (tekil noktadaki sıçrama hariç)
    const kop = () => sifirlar((x) => (q.dur === undefined ? U(x) : U(x) * (1 - x ** 3)), solu() - (q.bas ? 0 : 3), q.x[1] + 3);
    const sahne = G.sahne(
      sol,
      (W) => {
        D = G.duzlem({ W, H: yuk(W), x: q.x, y: q.y });
        const [s, t] = [solu(), q.x[1]];
        const dallar = (Cc, cls, icinde) => {
          const u = (x) => Cc * A(x) + B(x);
          const Z = sifirlar((x) => (q.dur === undefined ? u(x) : u(x) * (1 - x ** 3)), s, t);
          const uc = [s, ...Z, t];
          for (let j = 0; j + 1 < uc.length; j++) {
            const e = (uc[j + 1] - uc[j]) * 2e-4;
            const var0 = x0 >= uc[j] && x0 <= uc[j + 1];
            D.egri((x) => F1(x) + 1 / u(x), cls + (icinde && !var0 ? ' k9-sol' : ''), [uc[j] + e, uc[j + 1] - e]);
          }
        };
        [-6, -3, -1.5, 1.5, 3, 6, 12].forEach((k) => dallar(k, ''));
        D.egri((x) => F1(x), 'iki', [s, t]);
        if (C !== null) {
          kop().filter((z) => z > q.x[0] && z < q.x[1]).forEach((z) => D.cizgi([[z, q.y[0]], [z, q.y[1]]], 'ayk'));
          dallar(C, 'ana', true);
        } else D.egri((x) => F1(x), 'ana', [s, t]);
        if (q.dur !== undefined) D.nokta(1, -1, 'kotu');
        if (y0 >= q.y[0] && y0 <= q.y[1]) D.nokta(x0, y0);
        return D.svg(C === null ? 'Seçilen çözüm özel çözümün kendisi' : `Çözüm ailesi, C = ${say(C)}`);
      },
      (px, py) => {
        const x = Math.round(D.tx(px) * 20) / 20;
        const y = D.ty(py);
        if (x < Math.max(q.x[0], q.bas ? 0.1 : -99) || x > q.x[1] || y < q.y[0] || y > q.y[1]) return;
        x0 = x;
        y0 = Math.abs(D.sy(F1(x)) - py) < 9 ? F1(x) : Math.round(y * 20) / 20;
        noktadan();
      }
    );
    const ren = el('ul', 'k7-ren', '<li><i class="ana"></i>seçilen çözüm</li><li><i class="iki"></i>özel çözüm y₁</li><li><i class="ayk"></i>u = 0: çözüm kopar</li>');
    sol.append(ren);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kC = G.kaydir(r, 'C =', { min: -12, max: 12, step: 0.5, val: C, yaz: () => (C === null ? 'yok' : say(C)) }, (v) => {
      C = v;
      yeniY();
      ayar();
      ciz();
    });
    const kx = G.kaydir(r, 'x₀ =', { min: -3, max: 4, step: 0.25, val: x0 }, (v) => {
      x0 = q.bas && v <= 0 ? 0.25 : v;
      noktadan();
    });
    const ky = G.kaydir(r, 'y₀ =', { min: -6, max: 6, step: 0.05, val: y0, yaz: () => (y0 === 99 ? 'şekil dışında' : say(y0)) }, (v) => {
      y0 = v;
      noktadan();
    });
    const sat = el('div', 'viz-row gr-sat');
    sol.append(sat);
    G.dugme(sat, 'Noktayı y₁ üzerine koy', () => {
      y0 = F1(x0);
      noktadan();
    }, 'primary-soft');
    G.dugme(sat, 'C değerini 10 katına çıkar', () => {
      if (C === null) C = 10;
      else C = Math.abs(C) < 0.1 ? 1 : Math.abs(C) > 1e4 ? C : C * 10;
      yeniY();
      ayar();
      ciz();
    });
    function yeniY() {
      const y = Y(x0);
      y0 = isFinite(y) ? y : 99;
    }
    function ayar() {
      kC.set(C ?? 0);
      kx.set(x0);
      ky.set(y0);
    }
    function noktadan() {
      if (q.dur === x0) x0 += 0.05; // tekil noktadan bir çözüm seçilemez
      const f = y0 - F1(x0);
      C = Math.abs(f) < 1e-9 ? null : (1 / f - B(x0)) / A(x0);
      if (C !== null && Math.abs(C - Math.round(C)) < 1e-9) C = Math.round(C);
      ayar();
      ciz();
    }
    const aral = (a, b) => (a === null && b === null ? 'her x' : a === null ? `x < ${say(b)}` : b === null ? `x > ${say(a)}` : `${say(a)} < x < ${say(b)}`);
    function ciz() {
      sahne();
      let h = matd(q.d);
      if (C === null) {
        ac.innerHTML = h + `<p>Nokta: ${mat(`x_0${yak(x0)}`)}, ${mat(`y_0${yak(y0)}`)}.</p><p class="gr-hukum ara">Nokta y₁ üzerinde: C bulunmaz</p><p>${mat(`y_0=y_1(x_0)`)} olunca ${mat('\\frac{1}{u}=0')} gerekir, hiçbir ${mat('u')} bunu sağlamaz. Bu noktadan geçen çözüm ${mat(`y_1=${q.yt}`)} çözümünün <b>kendisidir</b>. Sonuca “ve ayrıca ${mat(`y=${q.yt}`)}” yazmamızın nedeni bu.</p>`;
        return;
      }
      h += matd(q.gt);
      const gor = y0 !== 99 && y0 >= q.y[0] && y0 <= q.y[1];
      h += `<p>${mat(`C${yak(C)}`)}.${gor ? ` Turuncu nokta: ${mat(`x_0${yak(x0)}`)}, ${mat(`y_0${yak(y0)}`)}.` : ' Bu C için x₀ noktasındaki değer şeklin dışında.'}</p>`;
      if (Math.abs(C) > 60) h += `<p class="gr-hukum ara">C çok büyük: eğri y₁ ile çakışmaya başladı</p><p>${mat('u')} içinde ${mat('C')} çarpan olarak duruyor. ${mat('C')} büyüyünce ${mat('u')} büyür, ${mat('\\frac{1}{u}')} sıfıra yaklaşır. ${mat('y_1')}, ${mat('C\\to\\infty')} sınırıdır.</p>`;
      else if (C === 0 && q.s0) h += `<p class="gr-hukum ok">C = 0: ikinci özel çözüm</p><p>Genel çözüm burada ${mat(`y=${q.s0[1]}`)} olur. ${mat('y_1')} ile birlikte iki özel çözüm eder.</p>`;
      const Z = kop();
      const a = Math.max(...Z.filter((z) => z < x0), q.bas ? 0 : -Infinity, q.dur !== undefined && x0 > q.dur ? q.dur : -Infinity);
      const b = Math.min(...Z.filter((z) => z > x0), q.dur !== undefined && x0 < q.dur ? q.dur : Infinity);
      const gorunen = Z.filter((z) => z > q.x[0] && z < q.x[1]);
      if (gorunen.length) h += `<p class="gr-hukum kotu">${gorunen.map((z) => `x ${Math.abs(z * 100 - Math.round(z * 100)) < 1e-6 ? '=' : '≈'} ${say(z)}`).join(' ve ')}: u = 0, y sonsuza gider</p>`;
      if (gor) h += `<p>Turuncu noktadan geçen çözümün aralığı: <b style="white-space:nowrap">${aral(isFinite(a) ? a : null, isFinite(b) ? b : null)}</b>.${gorunen.length ? ` Yeşil eğrinin soluk parçası aynı ${mat('C')} ile yazılır ama başka bir çözümdür, kopma noktasının öte yanındadır.` : ''}</p>`;
      if (q.dur !== undefined) h += `<p class="gr-not">Kırmızı nokta ${mat('(1,-1)')}: ${mat('1-x^3=0')} olduğu için bütün eğriler oradan geçer. ${mat('x=1')} aralığa alınmaz.</p>`;
      h += `<p class="gr-not">Yeşil eğri (seçilen) mor eğriyi (özel çözüm) hiç kesmez, çünkü ${mat('y-y_1=\\frac{1}{u}\\neq0')}.${q.dur !== undefined ? ` (${mat('x=1')} dışında.)` : ''}</p>`;
      ac.innerHTML = h;
    }
    ayar();
    ciz();
  };

  // ---------------------------------------------------------------- 4) tahmin et, lineer hâli yaz
  // p, q, y1: sympy yazımı. A: [tex, değer, hata türü], L: [tex, u katsayısı, sağ taraf, hata türü]
  const BIC = [['ax', '\\frac{a}{x}'], ['xm', 'a\\,x^m\\ (m>0)'], ['tan', '\\tan x'], ['exp', 'a\\,e^{x}'], ['sab', 'k\\ \\text{(sabit)}']];
  const HATA = {
    sag: 'Katsayılar, terimler <b>sağdayken</b> okunmuş. Önce her şeyi sola al: \\(p\\) ve \\(q\\) işaret değiştirir.',
    isr: '\\(2p\\,y_1\\) çarpımının <b>işareti</b> yanlış. \\(p\\) ve \\(y_1\\) işaretleriyle birlikte çarpılır.',
    iki: '\\(2\\) çarpanı unutulmuş. \\(y^2\\) açılınca orta terim \\(\\frac{2y_1}{u}\\) gelir.',
    ters: 'Toplamın işareti ters çevrilmiş. Şimdi yalnız \\(2p\\,y_1+q\\) soruluyor, formülün eksisi sonraki adımda gelecek.',
    art: 'Formülün <b>eksisi</b> unutulmuş: \\(u\'\\mathbf{-}(2p\\,y_1+q)\\,u=p\\).',
    pek: 'Sağ taraf \\(p\\) olmalı, \\(-p\\) değil. \\(w=y-y_1\\) ile yazılan Bernoulli\'de \\(-p\\) olur, karıştırma.',
  };
  const TL = [
    { ad: 'x²y′ = x²y² + xy − 3', d: "x^2y'=x^2y^2+xy-3", b: 'ax', bn: '\\(x^2\\)\'ye bölününce \\(y^2\\)\'nin katsayısı sabit, ötekiler \\(\\frac{y}{x}\\) ve \\(\\frac{1}{x^2}\\). \\(\\frac{a}{x}\\) her terimi \\(\\frac{\\text{sayı}}{x^2}\\) yapar. \\(a^2+2a-3=0\\), \\(a=1\\) alalım.', s: "y'-y^2-\\frac{1}{x}y+\\frac{3}{x^2}=0", yt: '\\frac{1}{x}', y1: '1/x', p: '-1', q: '-1/x', r: '3/x**2',
      A: [['-\\frac{3}{x}', '-3/x'], ['\\frac{3}{x}', '3/x', 'sag'], ['\\frac{1}{x}', '1/x', 'isr'], ['-\\frac{2}{x}', '-2/x', 'iki']],
      L: [["u'+\\frac{3}{x}u=-1", '3/x', '-1'], ["u'-\\frac{3}{x}u=-1", '-3/x', '-1', 'art'], ["u'+\\frac{3}{x}u=1", '3/x', '1', 'pek']] },
    { ad: 'xy′ = y² + y − x²', d: "xy'=y^2+y-x^2", b: 'xm', bn: 'Katsayılar \\(x\\)\'in kuvvetleri. \\(y=x^m\\) konunca \\((m-1)x^m=x^{2m}-x^2\\), yani \\(m=1\\).', s: "y'-\\frac{1}{x}y^2-\\frac{1}{x}y+x=0", yt: 'x', y1: 'x', p: '-1/x', q: '-1/x', r: 'x',
      A: [['2+\\frac{1}{x}', '2+1/x', 'sag'], ['-2-\\frac{1}{x}', '-2-1/x'], ['2-\\frac{1}{x}', '2-1/x', 'isr'], ['-1-\\frac{1}{x}', '-1-1/x', 'iki']],
      L: [["u'-\\left(2+\\frac{1}{x}\\right)u=-\\frac{1}{x}", '-2-1/x', '-1/x', 'art'], ["u'+\\left(2+\\frac{1}{x}\\right)u=-\\frac{1}{x}", '2+1/x', '-1/x'], ["u'+\\left(2+\\frac{1}{x}\\right)u=\\frac{1}{x}", '2+1/x', '1/x', 'pek']] },
    { ad: 'y′ = sec²x − (tan x)y + y²', d: "y'=\\sec^2x-(\\tan x)\\,y+y^2", b: 'tan', bn: '\\((\\tan x)\'=\\sec^2x\\) denklemde hazır duruyor. Kalan iki terim \\(-\\tan^2x+\\tan^2x=0\\).', s: "y'-y^2+(\\tan x)\\,y-\\sec^2x=0", yt: '\\tan x', y1: 'tan(x)', p: '-1', q: 'tan(x)', r: '-1/cos(x)**2',
      A: [['3\\tan x', '3*tan(x)', 'isr'], ['\\tan x', 'tan(x)', 'sag'], ['-\\tan x', '-tan(x)'], ['0', '0', 'iki']],
      L: [["u'+(\\tan x)\\,u=1", 'tan(x)', '1', 'pek'], ["u'-(\\tan x)\\,u=-1", '-tan(x)', '-1', 'art'], ["u'+(\\tan x)\\,u=-1", 'tan(x)', '-1']] },
    { ad: 'y′ + e^(−x)·y² − 3y + e^x = 0', d: "y'+e^{-x}y^2-3y+e^{x}=0", b: 'exp', bn: '\\(e^{-x}\\cdot(ae^x)^2=a^2e^x\\): bütün terimler \\(e^x\\) türünden olur. \\(a+a^2-3a+1=(a-1)^2=0\\), \\(a=1\\).', s: "y'+e^{-x}y^2-3y+e^{x}=0", yt: 'e^x', y1: 'exp(x)', p: 'exp(-x)', q: '-3', r: 'exp(x)',
      A: [['-1', '-1'], ['1', '1', 'ters'], ['-5', '-5', 'isr'], ['-2', '-2', 'iki']],
      L: [["u'-u=e^{-x}", '-1', 'exp(-x)', 'art'], ["u'+u=e^{-x}", '1', 'exp(-x)'], ["u'+u=-e^{-x}", '1', '-exp(-x)', 'pek']] },
    { ad: 'y′ = y² − 3y + 2', d: "y'=y^2-3y+2", b: 'sab', bn: 'Katsayıların hepsi sayı. Sabitin türevi \\(0\\): \\(k^2-3k+2=0\\), \\(k=1\\) alalım.', s: "y'-y^2+3y-2=0", yt: '1', y1: '1', p: '-1', q: '3', r: '-2',
      A: [['-1', '-1', 'sag'], ['5', '5', 'isr'], ['1', '1'], ['2', '2', 'iki']],
      L: [["u'-u=-1", '-1', '-1'], ["u'+u=-1", '1', '-1', 'art'], ["u'-u=1", '-1', '1', 'pek']] },
    { ad: 'y′ − y²/x⁴ − 5y/x − x² = 0', d: "y'-\\frac{1}{x^4}y^2-\\frac{5}{x}y-x^2=0", b: 'xm', bn: 'Katsayılar kuvvet. \\(y\'\\), \\(\\frac{y}{x}\\) ve \\(x^2\\) aynı türden olsun diye \\(m-1=2\\), \\(m=3\\). \\((a+1)^2=0\\), \\(a=-1\\).', s: "y'-\\frac{1}{x^4}y^2-\\frac{5}{x}y-x^2=0", yt: '-x^3', y1: '-x**3', p: '-1/x**4', q: '-5/x', r: '-x**2',
      A: [['-\\frac{7}{x}', '-7/x', 'isr'], ['-\\frac{3}{x}', '-3/x'], ['\\frac{3}{x}', '3/x', 'ters'], ['-\\frac{4}{x}', '-4/x', 'iki']],
      L: [["u'+\\frac{3}{x}u=-\\frac{1}{x^4}", '3/x', '-1/x**4'], ["u'+\\frac{3}{x}u=\\frac{1}{x^4}", '3/x', '1/x**4', 'pek'], ["u'-\\frac{3}{x}u=-\\frac{1}{x^4}", '-3/x', '-1/x**4', 'art']] },
  ];
  V.reg.tahminLineer = function (host) {
    const c = G.kart(host, 'Özel çözümü tahmin et, lineer denkleme kadar götür');
    const s = acilir(c, 'Denklem seç', TL.map((q, i) => `${i + 1}. ${q.ad}`), (i) => sec(i));
    const den = el('div', 'k8-den');
    const oz = el('ul', 'k1-ozet');
    const soru = el('div');
    c.append(den, oz, soru);
    let D;
    let adim;
    let ver;
    const dog = (L, n) => L.findIndex((t) => t.length === n);
    const ADIM = [
      { ad: 'Biçim', s: () => 'Özel çözüm için hangi biçimi denersin?', o: () => BIC.map((t) => t[1]), d: () => BIC.findIndex((t) => t[0] === D.b) },
      { ad: '2py₁ + q', s: () => `${mat(`y_1=${D.yt}`)} alındı. ${mat('2p\\,y_1+q')} kaç?`, o: () => D.A.map((t) => t[0]), d: () => dog(D.A, 2) },
      { ad: 'Lineer', s: () => 'Lineer denklem hangisi?', o: () => D.L.map((t) => t[0]), d: () => dog(D.L, 3) },
    ];
    function neden() {
      if (adim === 0) return `<p>${met(D.bn)}</p>`;
      const yan = adim === 1 ? D.A[ver][2] : D.L[ver][3];
      const h = yan ? `<p>${met(HATA[yan])}</p>` : '';
      if (adim === 1) return `${h}<p>Standart biçim:</p>${matd(D.s)}<p>${mat(`p=${D.pt}`)}, ${mat(`q=${D.qt}`)}, ${mat(`y_1=${D.yt}`)}, öyleyse ${mat(`2p\\,y_1+q=${D.A[ADIM[1].d()][0]}`)}.</p>`;
      return `${h}<p>${mat("u'-(2p\\,y_1+q)\\,u=p")} formülünde ${mat(`2p\\,y_1+q=${D.A[ADIM[1].d()][0]}`)} ve ${mat(`p=${D.pt}`)} yazıldı:</p>${matd(D.L[ADIM[2].d()][0])}<p>Gerisi Konu 7'deki lineer denklem, sonra ${mat(`y=${D.yt}+\\frac{1}{u}`)}.</p>`;
    }
    function sec(i) {
      s.value = i;
      D = TL[i];
      const tx = (v) => ({ '-1': '-1', '-1/x': '-\\frac{1}{x}', x: 'x', 'tan(x)': '\\tan x', 'exp(-x)': 'e^{-x}', '-3': '-3', 3: '3', '-1/x**4': '-\\frac{1}{x^4}', '-5/x': '-\\frac{5}{x}' }[v]);
      D.pt = tx(D.p);
      D.qt = tx(D.q);
      adim = 0;
      ver = null;
      ciz();
    }
    const odakla = () => soru.querySelector('.k1-sec button').focus({ preventScroll: true });
    function ciz(odak) {
      den.innerHTML = mat('\\displaystyle ' + D.d);
      const A = ADIM[adim];
      oz.innerHTML = ADIM.map((a, i) => `<li class="${i === adim ? 'on' : ''}">${i + 1}. ${a.ad}${i < adim || (i === adim && ver !== null) ? ': <b>' + mat(i ? a.o()[a.d()] : `y_1=${D.yt}`) + '</b>' : ''}</li>`).join('');
      soru.innerHTML = '';
      soru.append(el('p', 'k1-soru', A.s()));
      const r = el('div', 'k1-sec k7-aday');
      A.o().forEach((t, i) => {
        const b = G.dugme(r, mat(t), () => {
          ver = i;
          ciz(true);
        }, ver === null ? 'primary-soft' : i === A.d() ? 'dogru' : i === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      soru.append(r);
      const ac = G.canli();
      soru.append(ac);
      if (ver === null) {
        if (adim === 0) ac.innerHTML = '<p class="gr-not">Önce kendin cevapla. Doğru ya da yanlış, gerekçesi hemen yazılır.</p>';
        return;
      }
      const dg = ver === A.d();
      ac.innerHTML = `<p class="gr-hukum ${dg ? 'ok' : 'kotu'}">${dg ? 'Doğru' : `Değil. Doğrusu: ${mat(A.o()[A.d()])}`}</p>${neden()}`;
      const son = adim === 2;
      const b = G.dugme(soru, son ? 'Sıradaki denklem' : `Sonraki adım: ${ADIM[adim + 1].ad}`, () => {
        if (son) sec((+s.value + 1) % TL.length);
        else {
          adim++;
          ver = null;
          ciz();
        }
        odakla();
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    sec(0);
  };

  // ---------------------------------------------------------------- 5) iki özel çözüm: oran
  // r(x) = (y-y1)/(y-y2) = C e(x),  y = (y1 - r y2)/(1 - r)
  const IK = [
    { ad: 'y′ = y² − 3y + 2', d: "y'=y^2-3y+2", y1: '1', y2: '2', p: '-1', e: 'exp(-x)', et: 'e^{-x}', at: ['1', '2'], x: [-3, 4], y: [-3, 5], C: -1, X: 0, xa: [-3, 4] },
    { ad: 'y′ − x³y² − y/x + x⁵ = 0', d: "y'-x^3y^2-\\frac{1}{x}y+x^5=0", y1: 'x', y2: '-x', p: '-x**3', e: 'exp(2*x**5/5)', et: 'e^{2x^5/5}', at: ['x', '-x'], x: [-0.2, 2.3], y: [-4, 4], C: -1, X: 1, xa: [0, 2.25], bas: 0.02 },
    { ad: 'y′ = y² − y/x − 1/x²', d: "y'=y^2-\\frac{y}{x}-\\frac{1}{x^2}", y1: '1/x', y2: '-1/x', p: '-1', e: 'x**2', et: 'x^2', at: ['\\frac{1}{x}', '-\\frac{1}{x}'], x: [-0.25, 4], y: [-4, 5], C: 0.25, X: 1, xa: [0, 4], bas: 0.02 },
  ];
  V.reg.ikiOzel = function (host) {
    const c = G.kart(host, 'İki uzaklığın oranı: (y − y₁)/(y − y₂)');
    let q, f1, f2, e, C, X;
    const oku = (i) => {
      q = IK[i];
      [f1, f2, e] = [fn(q.y1), fn(q.y2), fn(q.e)];
      ({ C, X } = q);
    };
    oku(0);
    const oran = (x) => C * e(x);
    const Y = (x) => (f1(x) - oran(x) * f2(x)) / (1 - oran(x));
    G.secim(c, 'Denklem', IK.map((t, j) => [String(j), t.ad]), '0', (v) => {
      oku(+v);
      kC.set(C);
      kX.set(X);
      ciz();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    const ac = G.canli();
    g.append(sol, ac);
    c.append(g);
    const xs = () => (q.bas ? Math.max(X, 0.25) : X);
    const sahne = G.sahne(sol, (W) => {
      const D = G.duzlem({ W, H: yuk(W), x: q.x, y: q.y });
      const [s, t] = [Math.max(q.x[0], q.bas ?? -99), q.x[1]];
      const uc = [s, ...sifirlar((x) => 1 - oran(x), s, t), t];
      uc.slice(1, -1).forEach((z) => D.cizgi([[z, q.y[0]], [z, q.y[1]]], 'ayk'));
      for (let j = 0; j + 1 < uc.length; j++) {
        const h = (uc[j + 1] - uc[j]) * 2e-4;
        D.egri(Y, 'ana', [uc[j] + h, uc[j + 1] - h]);
      }
      D.egri(f1, 'iki', [s, t]);
      D.egri(f2, 'k9-y2', [s, t]);
      const x = xs();
      const y = Y(x);
      if (isFinite(y) && y >= q.y[0] && y <= q.y[1]) {
        const k = 4 / (D.sx(1) - D.sx(0));
        D.cizgi([[x - k, y], [x - k, f1(x)]], 'k9-m1');
        D.cizgi([[x + k, y], [x + k, f2(x)]], 'k9-m2');
        D.nokta(x, y, 'ok');
      }
      return D.svg(`İki özel çözüm ve C = ${say(C)} çözümü`);
    });
    sol.append(el('ul', 'k7-ren', '<li><i class="ana"></i>y (çözüm)</li><li><i class="iki"></i>y₁</li><li><i class="k9-ren2"></i>y₂</li><li><i class="ayk"></i>oran = 1: kopma</li>'));
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kX = G.kaydir(r, 'x =', { min: -3, max: 4, step: 0.25, val: X }, (v) => ((X = v), ciz()));
    const kC = G.kaydir(r, 'C =', { min: -3, max: 3, step: 0.25, val: C }, (v) => ((C = v), ciz()));
    function ciz() {
      if (X > q.xa[1]) kX.set((X = q.xa[1]));
      sahne();
      const x = xs();
      const y = Y(x);
      const R = oran(x);
      let h = matd(q.d) + matd(`\\frac{y-y_1}{y-y_2}=C\\,${q.et}`);
      if (Math.abs(1 - R) < 1e-9) h += `<p class="gr-hukum kotu">Oran tam 1: burada y yok</p><p>${mat('y-y_1=y-y_2')} olurdu, ama ${mat('y_1\\neq y_2')}. Oran 1 olan yerde çözüm sonsuza gider.</p>`;
      else {
        h += `<table class="k9-olc"><tbody><tr><td>${mat(`x${yak(x)}`)}</td><td>${mat(`y${yak(y)}`)}</td></tr><tr><td>mor ölçü: ${mat('y-y_1')}</td><td>${say(y - f1(x), 3)}</td></tr><tr><td>turuncu ölçü: ${mat('y-y_2')}</td><td>${say(y - f2(x), 3)}</td></tr><tr><td>oranları = ${mat(`C\\,${q.et}`)}</td><td>${say(R, 3)}</td></tr></tbody></table>`;
        if (C === 0) h += `<p class="gr-hukum ara">C = 0: y, y₁ ile aynı</p><p>Mor ölçü hep sıfır. Bu yazımda ${mat('y_1')} ailenin içindedir, dışarıda kalan ${mat(`y_2=${q.at[1]}`)} çözümüdür.</p>`;
        else if (C < 0) h += `<p class="gr-hukum ok">Oran eksi: y iki özel çözümün arasında</p><p>İki uzaklığın işareti farklı, biri üstünde biri altında demektir. ${mat('C<0')} iken oran hep eksi kalır, 1 olamaz: bu çözüm <b>kopmaz</b>.</p>`;
        else h += `<p class="gr-hukum ${R < 1 ? 'ara' : 'kotu'}">Oran artı ve 1'den ${R < 1 ? 'küçük' : 'büyük'}: y ikisinin ${y > f1(x) ? 'üstünde' : 'altında'}</p><p>Uzaklıkların işareti aynı, çözüm iki özel çözümün aynı yanında. Oran ${mat('1')} değerinden geçerken eğri kopar ve öteki yana atlar.</p>`;
        h += `<p class="gr-not">Oran 0'a yaklaşırsa ${mat('y')}, ${mat('y_1')} eğrisine sokulur. Oran çok büyürse ${mat('y_2')} eğrisine.</p>`;
      }
      ac.innerHTML = h;
    }
    ciz();
  };

  V.k9veri = { aday: AD, oynat: OY, aile: AI, tahmin: TL, iki: IK };
})();

/* Konu 10 arayüzleri: ikiDuzlem, donusumDene, donusumOynat, yontemSec, hangiYontem */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd } = G;
  // "\( ... \)" parçalarını formüle çevir
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));

  function acilir(ust, ad, liste, sec) {
    const r = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', ad);
    liste.forEach((q, i) => s.append(new Option(q, i)));
    s.onchange = () => sec(+s.value);
    r.append(s);
    ust.append(r);
    return s;
  }

  // ---------------------------------------------------------------- 1) aynı çözüm iki düzlemde
  // u = a x + y + c. U(x, C): çözüm, k: sağ taraf u' = k(u), sabit: yatay çözümler, dom(C): çözümün aralığı
  const pi2 = Math.PI / 2;
  const IK = [
    { ad: "y′ = x + y", d: "y'=x+y", a: 1, c: 0, ut: 'u=x+y', nu: "u'=1+u", ct: 'u=Ce^{x}-1', U: (x, C) => C * Math.exp(x) - 1, k: (u) => 1 + u, sabit: [], C: 1, cs: [-2, -1, -0.5, 0, 0.5, 1, 2], cr: [-2, 2, 0.5],
      n: 'Pozitif \\(C\\) değerlerinde \\(u\\) eğrileri birbirinin yatay kaydırılmışıdır. \\(C=0\\), \\(u\\) düzleminde yatay \\(u=-1\\) doğrusudur, \\(y\\) düzleminde \\(y=-x-1\\).' },
    { ad: "y′ = (x + y)²", d: "y'=(x+y)^2", a: 1, c: 0, ut: 'u=x+y', nu: "u'=1+u^2", ct: 'u=\\tan(x+C)', U: (x, C) => (Math.abs(x + C) < pi2 ? Math.tan(x + C) : NaN), k: (u) => 1 + u * u, sabit: [], C: 0, cs: [-2, -1, 0, 1, 2], cr: [-2, 2, 0.5], dom: (C) => [-pi2 - C, pi2 - C],
      n: '\\(1+u^2\\) hiç sıfır olmaz: \\(u\\) düzleminde yatay çözüm yok, her eğri sonlu bir aralıkta \\(+\\infty\\)\'a kaçar.' },
    { ad: "y′ = 1 + √(1 − (y − x)²)", d: "y'=1+\\sqrt{1-(y-x)^2}", a: -1, c: 0, ut: 'u=y-x', nu: "u'=\\sqrt{1-u^2}", ct: 'u=\\sin(x+C)', U: (x, C) => (Math.abs(x + C) <= pi2 ? Math.sin(x + C) : NaN), k: (u) => Math.sqrt(Math.max(0, 1 - u * u)), sabit: [1, -1], C: 0, cs: [-2, -1, 0, 1, 2], cr: [-2, 2, 0.5], dom: (C) => [-pi2 - C, pi2 - C],
      n: 'Kesikli çizgiler bölerken kaybolan çözümlerdir. \\(u\\) düzleminde yatay \\(u=\\pm1\\), \\(y\\) düzleminde \\(y=x\\pm1\\).' },
    { ad: "y′ = 2 − (y − x + 1)²", d: "y'=2-(y-x+1)^2", a: -1, c: 1, ut: 'u=y-x+1', nu: "u'=1-u^2", ct: 'u=\\frac{Ke^{2x}-1}{Ke^{2x}+1},\\ K=e^{2C}', U: (x, C) => Math.tanh(x + C), k: (u) => 1 - u * u, sabit: [1, -1], C: 0, cs: [-2, -1, 0, 1, 2], cr: [-2, 2, 0.5],
      n: 'Kesikli çizgiler sabit çözümler: \\(u=1\\) yani \\(y=x\\), \\(u=-1\\) yani \\(y=x-2\\). Aradaki her eğri birinden ayrılıp ötekine yaklaşır, hiç değmez.' },
  ];
  V.reg.ikiDuzlem = function (host) {
    const c = G.kart(host, 'Aynı çözüm iki düzlemde: y eğrisi ve u eğrisi');
    let q = IK[0];
    let C = q.C;
    let X = 0.5;
    G.secim(c, 'Denklem', IK.map((t, i) => [String(i), t.ad]), '0', (v) => {
      q = IK[+v];
      C = q.C;
      kC.set(C);
      ciz();
    });
    const g = el('div', 'k8-cift');
    const [a, b] = [el('div'), el('div')];
    g.append(a, b);
    c.append(g);
    const ba = el('p', 'k8-bas');
    const bb = el('p', 'k8-bas');
    a.append(ba);
    b.append(bb);
    const yuk = (W) => Math.round(Math.min(320, Math.max(230, W * 0.8)));
    const Y = (x, K) => q.U(x, K) - q.a * x - q.c;
    const sahne = (y) => (W) => {
      const D = G.duzlem({ W, H: yuk(W), x: [-3, 3], y: [-4, 4], yad: y ? 'y' : 'u' });
      const f = y ? Y : q.U;
      const [s, t] = [-3, 3];
      const cz = (K, cls) => {
        const d = q.dom ? q.dom(K) : [s, t];
        D.egri((x) => f(x, K), cls, [Math.max(s, d[0] + 1e-6), Math.min(t, d[1] - 1e-6)]);
      };
      q.cs.forEach((K) => cz(K, 'aile'));
      q.sabit.forEach((u0) => D.egri((x) => (y ? u0 - q.a * x - q.c : u0), 'ayk'));
      cz(C, 'ana');
      const v = f(X, C);
      if (isFinite(v) && Math.abs(v) <= 4) {
        const m = q.k(q.U(X, C));
        D.teget(X, v, y ? m - q.a : m).nokta(X, v, '');
      }
      return D.svg(y ? `${q.ad} denkleminin çözümleri` : 'u denkleminin çözümleri');
    };
    const s1 = G.sahne(a, sahne(true));
    const s2 = G.sahne(b, sahne(false));
    const r = el('div', 'gr-kaylar');
    c.append(r);
    const kC = G.kaydir(r, 'C =', { min: -2, max: 2, step: 0.5, val: C }, (v) => ((C = v), ciz()));
    G.kaydir(r, 'Nokta x =', { min: -2.5, max: 2.5, step: 0.25, val: X }, (v) => ((X = v), ciz()));
    const ac = G.canli();
    c.append(ac);
    const yk = (v) => say(v).replace('−', '-').replace(',', '{,}');
    function ciz() {
      ba.innerHTML = mat(q.d);
      bb.innerHTML = `${mat(q.ut)} ile ${mat(q.nu)}`;
      s1();
      s2();
      const u = q.U(X, C);
      let h = `<p>${mat(q.ct)}</p>`;
      if (isFinite(u)) {
        const m = q.k(u);
        const ek = q.a > 0 ? '1+' : '-1+';
        h += `<p>${mat(`x=${yk(X)}`)} noktasında ${mat(`u\\approx${yk(u)}`)}. u eğrisinin eğimi ${mat(`u'\\approx${yk(m)}`)}, y eğrisinin eğimi ${mat(`y'\\approx${yk(m - q.a)}`)}. Aralarındaki ilişki ${mat(`u'=${ek}y'`)}: u eğrisinin eğimi her zaman tam 1 ${q.a > 0 ? 'fazla' : 'eksik'}.</p>`;
        if (Math.abs(u) > 4 || Math.abs(Y(X, C)) > 4) h += '<p class="gr-not">Nokta çizilen pencerenin dışında kaldı. x değerini değiştir.</p>';
      } else h += `<p class="gr-hukum ara">Bu çözüm x = ${say(X)} noktasında yok</p><p>${mat(q.ct)} çözümü yalnız ${mat('-\\frac{\\pi}{2}<x+C<\\frac{\\pi}{2}')} için geçerli. Noktayı ya da C değerini değiştir.</p>`;
      h += `<p class="gr-not">${met(q.n)}</p>`;
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 2) dönüşümü dene
  // f: y' (sympy yazımı), her aday: t = u'nun TeX'i, u = sympy yazımı, g = u' (x ve u ile), gt = TeX'i,
  // h: ok | ara (olur ama uzun) | kotu, n: açıklama. ters: 1 ise u'nun türevi y'ye göre (f = dx/dy)
  const DD = [
    { ad: "y′ = (x + y + 1)²", d: "y'=(x+y+1)^2", f: '(x+y+1)**2', s: [
      { t: 'x+y+1', u: 'x+y+1', g: '1+u**2', gt: "u'=1+u^2", h: 'ok', tur: 'ayrılabilir', n: 'Parantezin tamamı \\(u\\) oldu. \\(u\'=1+y\'\\), \\(x\\) tamamen gitti.' },
      { t: 'x+y', u: 'x+y', g: '1+(u+1)**2', gt: "u'=1+(u+1)^2", h: 'ok', tur: 'ayrılabilir', n: 'Bu da olur. \\(+1\\) dışarıda kaldı, integral biraz uzadı. Paketin tamamını almak daha temiz.' },
      { t: '\\frac{y}{x}', u: 'y/x', g: '((x+u*x+1)**2-u)/x', gt: "u'=\\frac{(x+ux+1)^2-u}{x}", h: 'kotu', n: 'Denklem homojen değil, içerideki \\(+1\\) bozuyor. \\(x\\) ile \\(u\\) daha da karıştı.' },
      { t: 'y^2', u: 'y**2', g: '2*sqrt(u)*(x+sqrt(u)+1)**2', gt: "u'=2\\sqrt{u}\\,(x+\\sqrt{u}+1)^2", h: 'kotu', n: 'Denklemde \\(y\\,y\'\\) yok, yani \\(y^2\\)\'nin türevi hazır durmuyor. Üstüne kök geldi.' },
    ] },
    { ad: "xy′ + y = 2x(1 + x²y²)", d: "xy'+y=2x(1+x^2y^2)", f: '(2*x*(1+x**2*y**2)-y)/x', s: [
      { t: 'xy', u: 'x*y', g: '2*x*(1+u**2)', gt: "u'=2x(1+u^2)", h: 'ok', tur: 'ayrılabilir', n: 'Sol taraf tam olarak \\((xy)\'\\). Sağda \\(x^2y^2=u^2\\).' },
      { t: 'x^2y^2', u: 'x**2*y**2', g: '4*x*sqrt(u)*(1+u)', gt: "u'=4x\\sqrt{u}\\,(1+u)", h: 'ara', tur: 'ayrılabilir', n: 'Ayrılıyor (\\(xy>0\\) iken), ama gereksiz bir kök geldi. Türevi yanında duran \\(xy\\) idi.' },
      { t: 'x+y', u: 'x+y', g: '1+2+2*x**2*(u-x)**2-(u-x)/x', gt: "u'=3+2x^2(u-x)^2-\\frac{u-x}{x}", h: 'kotu', n: 'Denklemde \\(x+y\\) paketi yok. Yeni bir ad vermek için ifadenin denklemde geçmesi gerekir.' },
      { t: 'y^2', u: 'y**2', g: '4*sqrt(u)*(1+x**2*u)-2*u/x', gt: "u'=4\\sqrt{u}\\,(1+x^2u)-\\frac{2u}{x}", h: 'kotu', n: '\\(y^2\\) tek başına değil, \\(x^2\\) ile birlikte geçiyor.' },
    ] },
    { ad: "y′cos y + (sin y)/x = 2", d: "y'\\cos y+\\frac{1}{x}\\sin y=2", f: '(2-sin(y)/x)/cos(y)', s: [
      { t: '\\sin y', u: 'sin(y)', g: '2-u/x', gt: "u'+\\frac{1}{x}u=2", h: 'ok', tur: 'lineer', n: '\\(\\sin y\\)\'nin türevi \\(y\'\\cos y\\) hemen yanında duruyordu.' },
      { t: 'x\\sin y', u: 'x*sin(y)', g: '2*x', gt: "u'=2x", h: 'ok', tur: 'doğrudan integral', n: 'Usta işi. \\((x\\sin y)\'=\\sin y+x\\,y\'\\cos y\\), denklemin \\(x\\) katı. Lineer yoldaki \\(\\mu=x\\) çarpanı baştan içine alınmış oldu.' },
      { t: '\\cos y', u: 'cos(y)', g: '-(2-sqrt(1-u**2)/x)*sqrt(1-u**2)/u', gt: "u'=-\\frac{\\sqrt{1-u^2}}{u}\\left(2-\\frac{\\sqrt{1-u^2}}{x}\\right)", h: 'kotu', n: '\\(\\cos y\\)\'nin türevi \\(-\\sin y\\,y\'\\). Denklemde \\(y\'\\)\'nün yanında \\(\\sin y\\) değil \\(\\cos y\\) var. Kökler bu yüzden çıktı.' },
      { t: 'xy', u: 'x*y', g: 'u/x+(2*x-sin(u/x))/cos(u/x)', gt: "u'=\\frac{u}{x}+\\frac{2x-\\sin\\frac{u}{x}}{\\cos\\frac{u}{x}}", h: 'kotu', n: 'Sinüsün içinde \\(xy\\) değil \\(y\\) var. Paket yanlış.' },
    ] },
    { ad: "x²yy′ − ½e^(x²y²) = −xy²", d: "x^2yy'-\\frac{1}{2}e^{x^2y^2}=-xy^2", f: '(exp(x**2*y**2)/2-x*y**2)/(x**2*y)', s: [
      { t: 'x^2y^2', u: 'x**2*y**2', g: 'exp(u)', gt: "u'=e^{u}", h: 'ok', tur: 'ayrılabilir', n: '\\(u\'=2(x^2yy\'+xy^2)\\). İki terim de denklemde var, taraf değiştirince birleşiyor.' },
      { t: 'xy', u: 'x*y', g: 'exp(u**2)/(2*u)', gt: "u'=\\frac{e^{u^2}}{2u}", h: 'ara', tur: 'ayrılabilir', n: 'Bu da ayrılıyor: \\(2u\\,e^{-u^2}du=dx\\). Ama integral için bir kez daha \\(s=u^2\\) demek gerekir.' },
      { t: 'y^2', u: 'y**2', g: '(exp(x**2*u)-2*x*u)/x**2', gt: "u'=\\frac{e^{x^2u}-2xu}{x^2}", h: 'kotu', n: 'Üste \\(x^2u\\) kaldı. Paketin yarısını aldın, \\(x^2\\) dışarıda kaldı.' },
      { t: 'e^{x^2y^2}', u: 'exp(x**2*y**2)', g: 'u**2', gt: "u'=u^2", h: 'ok', tur: 'ayrılabilir', n: 'Üstün kendisi de olur: \\(u\'=u\\cdot(x^2y^2)\'=u\\cdot u\\). Türevini almak biraz daha dikkat ister.' },
    ] },
    { ad: "y′ = xe^(−y) − 1", d: "y'=x\\,e^{-y}-1", f: 'x*exp(-y)-1', s: [
      { t: 'e^y', u: 'exp(y)', g: 'x-u', gt: "u'+u=x", h: 'ok', tur: 'lineer', n: 'Denklem \\(e^y\\) ile çarpılınca \\(e^yy\'\\) belirir.' },
      { t: 'x+y', u: 'x+y', g: 'x*exp(x)*exp(-u)', gt: "u'=x\\,e^{x}\\,e^{-u}", h: 'ok', tur: 'ayrılabilir', n: 'Az görülen ama güzel bir seçim: \\(-1\\), \\(u\'=1+y\'\\) içindeki \\(1\\) ile gitti. \\(e^u\\,du=xe^x\\,dx\\).' },
      { t: 'e^{-y}', u: 'exp(-y)', g: 'u-x*u**2', gt: "u'-u=-x\\,u^2", h: 'ara', tur: 'Bernoulli, n = 2', n: 'Çözülür, ama bir dönüşüm daha ister. \\(v=\\frac{1}{u}=e^y\\) ile ilk seçeneğe gelirsin.' },
      { t: '\\ln y', u: 'log(y)', g: '(x*exp(-exp(u))-1)*exp(-u)', gt: "u'=e^{-u}\\left(x\\,e^{-e^{u}}-1\\right)", h: 'kotu', n: '\\(y\\) üste çıkmış, \\(\\ln\\) içinde değil. Tersini almak \\(e^y\\) ile olur.' },
    ] },
    { ad: "y′ = 2 + √(y − 2x + 3)", d: "y'=2+\\sqrt{y-2x+3}", f: '2+sqrt(y-2*x+3)', s: [
      { t: 'y-2x+3', u: 'y-2*x+3', g: 'sqrt(u)', gt: "u'=\\sqrt{u}", h: 'ok', tur: 'ayrılabilir', n: '\\(u\'=y\'-2\\), sağdaki \\(2\\) gitti.' },
      { t: '\\sqrt{y-2x+3}', u: 'sqrt(y-2*x+3)', g: '1/2', gt: "u'=\\frac{1}{2}", h: 'ok', tur: 'doğrudan integral', n: '\\(2u\\,u\'=y\'-2=u\\). \\(u\\)\'ya bölünce tek satırda biter. Bölerken \\(u=0\\), yani \\(y=2x-3\\) kaybolur.' },
      { t: 'y-2x', u: 'y-2*x', g: 'sqrt(u+3)', gt: "u'=\\sqrt{u+3}", h: 'ok', tur: 'ayrılabilir', n: '\\(3\\) kökün içinde kaldı, zararı yok.' },
      { t: '\\frac{y}{x}', u: 'y/x', g: '(2+sqrt(u*x-2*x+3)-u)/x', gt: "u'=\\frac{2+\\sqrt{ux-2x+3}-u}{x}", h: 'kotu', n: 'İçerideki \\(3\\) sabiti yüzünden homojen değil.' },
    ] },
    { ad: "y²dx + (eˣ − y)dy = 0", d: 'y^2dx+(e^x-y)\\,dy=0', f: '(y-exp(x))/y**2', ters: 1, s: [
      { t: 'e^{-x}', u: 'exp(-x)', g: '1/y**2-u/y', gt: '\\frac{du}{dy}+\\frac{1}{y}u=\\frac{1}{y^2}', h: 'ok', tur: 'lineer', n: '\\(x\\) yalnız \\(e^x\\) içinde olduğundan \\(x\\)\'e yeni ad verdik. Türev \\(y\\)\'ye göre.' },
      { t: 'e^{x}', u: 'exp(x)', g: 'u/y-u**2/y**2', gt: '\\frac{du}{dy}-\\frac{1}{y}u=-\\frac{1}{y^2}u^2', h: 'ara', tur: 'Bernoulli, n = 2', n: 'Olur, ama bir dönüşüm daha gerekir: \\(v=\\frac{1}{u}=e^{-x}\\).' },
      { t: 'x+y', u: 'x+y', g: '1+(y-exp(u-y))/y**2', gt: '\\frac{du}{dy}=1+\\frac{y-e^{u-y}}{y^2}', h: 'kotu', n: 'Denklemde \\(x+y\\) paketi yok.' },
      { t: 'xy', u: 'x*y', g: 'u/y+(y-exp(u/y))/y', gt: '\\frac{du}{dy}=\\frac{u}{y}+\\frac{y-e^{u/y}}{y}', h: 'kotu', n: 'Üste \\(\\frac{u}{y}\\) geldi, hiçbir türe uymuyor.' },
    ] },
    { ad: "xy′ − y ln y = x²y", d: "xy'-y\\ln y=x^2y", f: '(y*log(y)+x**2*y)/x', s: [
      { t: '\\ln y', u: 'log(y)', g: 'x+u/x', gt: "u'-\\frac{1}{x}u=x", h: 'ok', tur: 'lineer', n: 'Önce \\(y\\)\'ye bölündü: \\(\\frac{y\'}{y}\\), \\(\\ln y\\)\'nin türevidir.' },
      { t: '\\frac{y}{x}', u: 'y/x', g: 'u*(log(u*x)+x**2-1)/x', gt: "u'=\\frac{u}{x}\\left(\\ln(ux)+x^2-1\\right)", h: 'kotu', n: '\\(\\ln\\) içinde \\(ux\\) kaldı. Homojen değil.' },
      { t: 'y^2', u: 'y**2', g: 'u*(log(u)+2*x**2)/x', gt: "u'=\\frac{u}{x}\\left(\\ln u+2x^2\\right)", h: 'kotu', n: 'Denklem aynı biçimde kaldı: hâlâ \\(u\\ln u\\) var. Bir şey kazanmadın.' },
      { t: 'xy', u: 'x*y', g: 'u*(log(u/x)+x**2+1)/x', gt: "u'=\\frac{u}{x}\\left(\\ln\\frac{u}{x}+x^2+1\\right)", h: 'kotu', n: '\\(xy\'+y\\) yok, bu yüzden \\(xy\\)\'nin türevi hazır durmuyor.' },
    ] },
  ];
  const HK = { ok: ['ok', 'Uygun dönüşüm'], ara: ['ara', 'Çalışır, ama daha uzun'], kotu: ['kotu', 'İşe yaramaz'] };
  V.reg.donusumDene = function (host) {
    const c = G.kart(host, 'Hangi u? Dönüşümü uygula, kalanı gör');
    let q = DD[0];
    let ac = null; // açılan aday
    const bak = new Set();
    acilir(c, 'Denklem seç', DD.map((t) => t.ad), (i) => {
      q = DD[i];
      ac = null;
      bak.clear();
      ciz();
    });
    const den = el('div', 'k8-den');
    const ad = el('p', 'k7-ad', 'u ne olsun?');
    const dg = el('div', 'k7-aday');
    const son = G.canli();
    c.append(den, ad, dg, son);
    function ciz(odak) {
      den.innerHTML = mat('\\displaystyle ' + q.d);
      dg.innerHTML = '';
      q.s.forEach((s, i) => {
        const b = G.dugme(dg, mat(s.t), () => {
          ac = i;
          bak.add(i);
          ciz(i);
        }, bak.has(i) ? 'k10-' + s.h : '');
        b.setAttribute('aria-pressed', ac === i);
        b.classList.toggle('on', ac === i);
        if (odak === i) b.focus({ preventScroll: true });
      });
      if (ac === null) {
        son.innerHTML = '<p class="gr-not">Önce kendine sor: tekrar eden paket ne? Neyin türevi yanında duruyor? Sonra bir seçenek aç.</p>';
        return;
      }
      const s = q.s[ac];
      const kal = q.s.filter((t, i) => t.h !== 'kotu' && !bak.has(i)).length;
      son.innerHTML =
        `<p>${mat('u=' + s.t)} yazılınca:</p><div class="k10-sonuc ${s.h}">${mat('\\displaystyle ' + s.gt)}</div>` +
        `<p class="gr-hukum ${HK[s.h][0]}">${HK[s.h][1]}${s.tur ? ': ' + s.tur : ''}</p><p>${met(s.n)}</p>` +
        (kal ? `<p class="gr-not">Açmadığın seçenekler arasında ${kal} tane daha işe yarayan u var.</p>` : '<p class="gr-not">İşe yarayan bütün seçenekleri buldun.</p>');
    }
    ciz();
  };

  // ---------------------------------------------------------------- 3) çözüm oynatıcısı
  const OY = [
    { ad: 'Köklü: y′ = 1 + √(y − 2x)', a: [
      ['Paket', ["y'=1+", ['\\sqrt{y-2x}', 'k7-b']], '\\(x\\) ile \\(y\\) yalnız kökün içinde. Kökün tamamı \\(u\\) olsun.'],
      ['Türev', [['u^2=y-2x', 'k7-b'], ["2u\\,u'=y'-2", 'k7-a']], 'Kareli yazımın türevi köklüden kolaydır. Solda zincir kuralı: \\(2u\\,u\'\\).'],
      ['Yaz', [["2u\\,u'+2", 'k7-a'], '=1+u', "\\Rightarrow\\ 2u\\,u'=u-1"], '\\(y\'=2uu\'+2\\) yerine yazıldı. \\(x\\) ve \\(y\\) kalmadı: ayrılabilir.'],
      ['Sabit çözüm', [['u=1\\ \\Rightarrow\\ y=2x+1', 'k7-c']], 'Birazdan \\(u-1\\)\'e bölünecek. Önce \\(u=1\\) denendi: \\(y\'=2=1+\\sqrt{1}\\), çözüm.'],
      ['Ayır', ['\\frac{u}{u-1}\\,du=\\frac{1}{2}\\,dx', '\\Rightarrow\\left(1+\\frac{1}{u-1}\\right)du=\\frac{1}{2}\\,dx'], '\\(u=(u-1)+1\\) yazılıp kesir açıldı.'],
      ['İntegral', ['u+\\ln|u-1|=\\frac{x}{2}', ['+C', 'k7-c']], 'Terim terim integral.'],
      ['Geri dön', [['\\sqrt{y-2x}+\\ln\\left|\\sqrt{y-2x}-1\\right|=\\frac{x}{2}+C', 'k7-ok'], ['y=2x+1', 'k7-ok']], '\\(u\\) yerine kök yazıldı. Kaybolan doğru ayrıca eklendi.'],
    ] },
    { ad: 'Sinüslü: y′cos y + (sin y)/x = 2', a: [
      ['İpucu', [["y'\\cos y", 'k7-a'], '+\\frac{1}{x}', ['\\sin y', 'k7-b'], '=2'], '\\(\\sin y\\)\'nin türevi yanında duruyor.'],
      ['Türev', [['u=\\sin y', 'k7-b'], ["u'=y'\\cos y", 'k7-a']], 'Zincir kuralı.'],
      ['Yaz', [["u'", 'k7-a'], '+\\frac{1}{x}', ['u', 'k7-b'], '=2'], '\\(u\\)\'ya göre lineer.'],
      ['Çarpan', [['\\mu=x', 'k7-ok'], ["(xu)'", 'k7-top'], '=2x'], '\\(e^{\\int\\frac{1}{x}dx}=e^{\\ln|x|}\\), \\(x\\) alınır.'],
      ['İntegral', ['xu=x^2', ['+C', 'k7-c'], '\\Rightarrow\\ u=x+\\frac{C}{x}'], 'İki yan \\(x\\)\'e bölündü. \\(C\\) de bölündü.'],
      ['Geri dön', [['\\sin y=x+\\frac{C}{x}', 'k7-ok']], '\\(\\arcsin\\) almak zorunda değilsin, bu yazım daha geneldir.'],
    ] },
    { ad: 'Sınav: x²yy′ − ½e^(x²y²) = −xy²', a: [
      ['Topla', [["x^2yy'+xy^2", 'k7-a'], '=\\frac{1}{2}e^{', ['x^2y^2', 'k7-b'], '}'], 'Türevin iki parçası aynı tarafa alındı.'],
      ['Türev', [['u=x^2y^2', 'k7-b'], ["u'=2(x^2yy'+xy^2)", 'k7-a']], 'Çarpımın türevi: \\(2x\\cdot y^2+x^2\\cdot2yy\'\\).'],
      ['Yaz', [["\\frac{1}{2}u'", 'k7-a'], '=\\frac{1}{2}e^{u}', "\\Rightarrow\\ u'=e^{u}"], 'Sol taraf tam \\(u\'\\)\'nün yarısı.'],
      ['Ayır', ['e^{-u}\\,du=dx'], '\\(e^u\\) hiç sıfır olmaz. Kaybolan çözüm yok.'],
      ['İntegral', ['-e^{-u}=x+c', "\\Rightarrow\\ x+e^{-u}", ['=C', 'k7-c']], '\\(C=-c\\).'],
      ['Geri dön', [['x+e^{-x^2y^2}=C', 'k7-ok']], 'Kâğıttaki koşul \\(C=1\\) verir. Ama \\(x=0\\) noktasından gerçekte hiçbir çözüm geçmez.'],
    ] },
    { ad: 'Sınav: y′ = sec(2x + y) − 2', a: [
      ['Paket', ["y'=\\sec(", ['2x+y', 'k7-b'], ')-2'], '\\(f(ax+by+c)\\) kalıbı.'],
      ['Türev', [['u=2x+y', 'k7-b'], ["u'=2+y'", 'k7-a']], '\\(2x\\)\'in türevi \\(2\\). Bunu unutma.'],
      ['Yaz', [["u'", 'k7-a'], '=2+\\sec u-2=\\frac{1}{\\cos u}'], '\\(+2\\) ile \\(-2\\) gitti.'],
      ['Ayır', ['\\cos u\\,du=dx'], 'Sekant sıfır olmaz.'],
      ['İntegral', ['\\sin u=x', ['+C', 'k7-c']], ''],
      ['Geri dön', [['\\sin(2x+y)=x+C', 'k7-ok']], 'Türev al: \\(\\cos(2x+y)(2+y\')=1\\). Denklem geri geldi.'],
    ] },
    { ad: 'Sınav: sin y·y′ = cos y − x cos²y', a: [
      ['İpucu', [["\\sin y\\,y'", 'k7-a'], '=', ['\\cos y', 'k7-b'], '-x', ['\\cos^2y', 'k7-b']], 'Soruda \\(u=\\cos y\\) verilmiş.'],
      ['Türev', [['u=\\cos y', 'k7-b'], ["u'=-\\sin y\\,y'", 'k7-a']], 'Eksi işareti buradan geliyor.'],
      ['Yaz', [["-u'", 'k7-a'], '=u-xu^2', "\\Rightarrow\\ u'+u=xu^2"], 'Bernoulli, \\(n=2\\). Bir dönüşüm daha gerekiyor.'],
      ['İkinci u', [['v=\\frac{1}{u}', 'k7-b'], ["v'=-\\frac{u'}{u^2}", 'k7-a'], "\\Rightarrow\\ v'-v=-x"], '\\(u^2\\)\'ye bölündü. Kaybolan: \\(\\cos y=0\\).'],
      ['Çarpan', [['\\mu=e^{-x}', 'k7-ok'], ["(e^{-x}v)'", 'k7-top'], '=-xe^{-x}'], 'Lineer denklem.'],
      ['İntegral', ['e^{-x}v=xe^{-x}+e^{-x}', ['+C', 'k7-c'], '\\Rightarrow\\ v=x+1+Ce^{x}'], 'Kısmi integral, sonra \\(e^x\\) ile çarpma.'],
      ['Geri dön', [['\\frac{1}{\\cos y}=x+1+Ce^{x}', 'k7-ok'], ['\\cos y=0', 'k7-ok']], 'İki kez geri dönüldü: \\(v\\to u\\to y\\).'],
    ] },
    { ad: 'x değişiyor: y²dx + (eˣ − y)dy = 0', a: [
      ['Böl', ['\\frac{dx}{dy}+\\frac{e^x}{y^2}-\\frac{1}{y}=0'], '\\(y^2\\,dy\\)\'ye bölündü. \\(x\\) artık \\(y\\)\'nin fonksiyonu.'],
      ['Çarp', [['e^{-x}\\frac{dx}{dy}', 'k7-a'], '-\\frac{1}{y}', ['e^{-x}', 'k7-b'], '=-\\frac{1}{y^2}'], '\\(e^{-x}\\) ile çarpıldı. Türevi yanında belirdi.'],
      ['Türev', [['u=e^{-x}', 'k7-b'], ['\\frac{du}{dy}=-e^{-x}\\frac{dx}{dy}', 'k7-a']], 'Türev \\(y\\)\'ye göre alınır.'],
      ['Yaz', ['\\frac{du}{dy}+\\frac{1}{y}u=\\frac{1}{y^2}'], '\\(-1\\) ile çarpıldı: \\(u\\)\'ya göre lineer.'],
      ['Çarpan', [['\\mu=y', 'k7-ok'], ['\\frac{d}{dy}(yu)', 'k7-top'], '=\\frac{1}{y}'], ''],
      ['İntegral', ['yu=\\ln|y|', ['+C', 'k7-c']], ''],
      ['Geri dön', [['y\\,e^{-x}=\\ln|y|+C', 'k7-ok'], ['y=0', 'k7-ok']], '\\(y^2\\)\'ye bölerken kaybolan \\(y=0\\) eklendi.'],
    ] },
    { ad: 'Basit kesir: y′ + (y − x + 1)² = 2', a: [
      ['Paket', ["y'=2-(", ['y-x+1', 'k7-b'], ')^2'], 'Kareyi açma, paket bozulur.'],
      ['Türev', [['u=y-x+1', 'k7-b'], ["u'=y'-1", 'k7-a']], '\\(-x\\)\'in türevi \\(-1\\).'],
      ['Yaz', [["u'", 'k7-a'], '=2-u^2-1=1-u^2'], 'Ayrılabilir.'],
      ['Sabit çözüm', [['u=1\\Rightarrow y=x', 'k7-c'], ['u=-1\\Rightarrow y=x-2', 'k7-c']], '\\(1-u^2=0\\) olan değerler bölmeden önce denendi.'],
      ['Ayır', ['\\frac{1}{2}\\left(\\frac{1}{1+u}+\\frac{1}{1-u}\\right)du=dx'], 'Basit kesirlere ayırma.'],
      ['İntegral', ['\\frac{1}{2}\\ln\\left|\\frac{1+u}{1-u}\\right|=x+c', '\\Rightarrow\\frac{1+u}{1-u}=', ['Ce^{2x}', 'k7-c']], 'İkinci logaritmanın eksisi, içerideki \\(-u\\)\'dan.'],
      ['Geri dön', [['\\frac{y-x+2}{x-y}=Ce^{2x}', 'k7-ok'], ['y=x', 'k7-ok']], '\\(y=x-2\\), \\(C=0\\) ile içeride. \\(y=x\\) ayrıca yazılır.'],
    ] },
  ];
  // Üs içindeki paket ayrı parça olamaz: bu satır tek formül olarak yazılır
  OY[2].a[0][1] = [["x^2yy'+xy^2", 'k7-a'], ['=\\frac{1}{2}e^{x^2y^2}', '']];
  V.reg.donusumOynat = function (host) {
    const P = new V.Player(host, {
      stageClass: 'k7-sahne',
      speed: 0,
      render(f, sure, Q) {
        Q.stage.innerHTML = f.a
          .map(([et, p], j) => `<div class="k6-satir ${j > f.n ? 'gizli' : ''} ${j === f.n ? 'on' : ''}" ${j > f.n ? 'aria-hidden="true"' : ''}><div class="k6-et">${V.esc(et)}</div><div class="k7-ic">${p.map((t) => `<span class="${Array.isArray(t) ? t[1] : ''}">${mat('\\displaystyle ' + [].concat(t)[0])}</span>`).join('')}</div></div>`)
          .join('');
        const o = sure && Q.stage.querySelector('.k6-satir.on');
        if (o && o.animate) o.animate([{ opacity: 0.25, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: sure, easing: 'ease-out' });
      },
    });
    const hiz = P.card.querySelector('.viz-rng input'); // okunacak satır çok: en yavaş hızla başla
    hiz.value = 0;
    hiz.oninput();
    const yukle = (i) => P.load(OY[i].a.map((t, n) => ({ n, a: OY[i].a, msg: met(t[2] || 'Kuralı uygula.') })));
    acilir(P.ops, 'Denklem seç', OY.map((q) => q.ad), yukle);
    yukle(0);
  };

  // ---------------------------------------------------------------- 4 ve 5) yöntem tanıma
  const YON = [
    { k: 'ayr', ad: 'Ayrılabilir', konu: 3, s: 'Sağ taraf, yalnız x’li bir çarpan ile yalnız y’li bir çarpanın çarpımı olarak yazılabiliyor mu?', i: 'Önce \\(y\'\\)\'yü yalnız bırak. Ortak çarpan parantezine al. \\(e^{x+y}=e^xe^y\\) gibi açılımları unutma. Toplam kalıyorsa cevap hayır.', h: 'Ayır: \\(\\frac{dy}{g(y)}=f(x)\\,dx\\). Böldüğün \\(g(y)=0\\) çözümlerine bak.' },
    { k: 'lin', ad: 'Lineer', konu: 7, s: 'y ve y′ yalnız birinci kuvvette mi? Yani y′ + p(x)y = q(x) oluyor mu?', i: '\\(y^2\\), \\(\\sqrt{y}\\), \\(\\sin y\\), \\(yy\'\\) varsa hayır. \\(x\\) istediği kadar karışık olabilir. Olmuyorsa bir de \\(\\frac{dx}{dy}\\) yazıp \\(x\\)\'e göre dene.', h: '\\(\\mu=e^{\\int p\\,dx}\\) bul, çarp: \\((\\mu y)\'=\\mu q\\).' },
    { k: 'ber', ad: 'Bernoulli', konu: 8, s: 'Lineer kalıbı bozan tek şey, sağdaki bir yⁿ çarpanı mı?', i: '\\(y\'+p(x)y=q(x)y^n\\) kalıbı. \\(y\'\\), \\(y\\) ve tek bir \\(y^n\\) olmalı. \\(y\\)\'siz terim varsa hayır.', h: '\\(y^n\\)\'ye böl, \\(u=y^{1-n}\\) yaz. Lineer çıkar.' },
    { k: 'ric', ad: 'Riccati', konu: 9, s: 'y², y ve y’siz terim birlikte mi var? Bir özel çözüm biliniyor ya da kolay bulunuyor mu?', i: '\\(y\'+p\\,y^2+q\\,y+r=0\\). Özel çözüm verilmemişse \\(\\frac{a}{x}\\), \\(ax\\), sabit dene. Bulamıyorsan devam et.', h: '\\(y=y_1+\\frac{1}{u}\\) yaz. Lineer çıkar.' },
    { k: 'hom', ad: 'Homojen', konu: 4, s: 'Denklem yalnız y/x ile yazılabiliyor mu?', i: '\\(x\\) yerine \\(tx\\), \\(y\\) yerine \\(ty\\) yaz. Bütün \\(t\\)\'ler gidiyorsa homojen. Yalnız duran sabitler bozar.', h: '\\(y=vx\\), \\(y\'=v+xv\'\\) yaz. Ayrılabilir çıkar.' },
    { k: 'tam', ad: 'Tam', konu: 5, s: 'M dx + N dy = 0 biçiminde M_y = N_x oluyor mu?', i: 'Her şeyi sola al. \\(dx\\)\'in çarpanı \\(M\\), \\(dy\\)\'nin çarpanı \\(N\\). \\(M\\)\'yi \\(y\\)\'ye, \\(N\\)\'yi \\(x\\)\'e göre türet.', h: '\\(F=\\int M\\,dx+h(y)\\) kur, \\(F_y=N\\) ile \\(h\\)\'yi bul.' },
    { k: 'car', ad: 'İntegral çarpanı', konu: 6, s: 'M_y − N_x farkı N’ye ya da −M’ye bölününce tek değişken kalıyor mu?', i: '\\(\\frac{M_y-N_x}{N}\\) yalnız \\(x\\)\'li ise \\(\\mu(x)\\). \\(\\frac{N_x-M_y}{M}\\) yalnız \\(y\\)\'li ise \\(\\mu(y)\\). Sabit çıkarsa ikisi de olur.', h: '\\(\\mu\\) ile çarp. Denklem tam olur, sonra \\(F\\)\'yi bul.' },
    { k: 'don', ad: 'Değişken değiştirme', konu: 10, s: 'Tekrar eden bir paket ya da türevi yanında duran bir g(y) var mı?', i: 'Kökün, üssün, trigonometrik fonksiyonun içine bak. Sonra \\(y\'\\cos y\\), \\(\\frac{y\'}{y}\\), \\(xy\'+y\\) gibi hazır türevler ara.', h: '\\(u\\) yaz, \\(u\'\\)\'yü bul, yeni denklemi tanı.' },
  ];
  // Her denklem için sekiz sorunun cevabı: [1 olur | 0 olmaz, gerekçe]. f, M, N: dogrula/konu10.py bunlarla sınar
  const DN = [
    { ad: "y′cos y + 2x − 2x sin y = 0", d: "(\\cos y)\\,y'+2x-2x\\sin y=0", f: '2*x*(sin(y)-1)/cos(y)', M: '2*x-2*x*sin(y)', N: 'cos(y)', c: {
      ayr: [1, '\\(2x\\) ortak: \\(\\cos y\\,y\'=2x(\\sin y-1)\\).'], lin: [0, '\\(y\\), sinüs ve kosinüsün içinde.'], ber: [0, 'Bozan şey \\(y^n\\) değil \\(\\sin y\\).'], ric: [0, '\\(y^2\\) yok.'], hom: [0, 'Sinüsün içinde \\(\\frac{y}{x}\\) değil \\(y\\) var.'], tam: [0, '\\(M_y=-2x\\cos y\\), \\(N_x=0\\).'], car: [1, '\\(\\frac{M_y-N_x}{N}=-2x\\), \\(\\mu=e^{-x^2}\\).'], don: [1, '\\(u=\\sin y\\): \\(u\'-2xu=-2x\\), lineer.'] } },
    { ad: "xy′ = y + x tan(y/x)", d: "xy'=y+x\\tan\\left(\\frac{y}{x}\\right)", f: 'y/x+tan(y/x)', M: 'y+x*tan(y/x)', N: '-x', c: {
      ayr: [0, '\\(\\frac{y}{x}+\\tan\\frac{y}{x}\\) çarpanlara ayrılmaz.'], lin: [0, '\\(y\\), tanjantın içinde.'], ber: [0, 'Tanjant bir \\(y^n\\) değildir.'], ric: [0, '\\(y^2\\) yok, tanjant var.'], hom: [1, 'Yalnız \\(\\frac{y}{x}\\) var: \\(y\'=v+\\tan v\\).'], tam: [0, '\\(M_y=1+\\sec^2\\frac{y}{x}\\), \\(N_x=-1\\).'], car: [0, 'Bölümlerde \\(\\sec^2\\frac{y}{x}\\) kalır, tek değişkene inmez.'], don: [1, '\\(v=\\frac{y}{x}\\) de bir değişken değiştirmedir. Bu türün kendi adı var: homojen.'] } },
    { ad: "(3x² + 3y²sin 3x)dx + (6y² − 2y cos 3x)dy = 0", d: '(3x^2+3y^2\\sin3x)\\,dx+(6y^2-2y\\cos3x)\\,dy=0', f: '-(3*x**2+3*y**2*sin(3*x))/(6*y**2-2*y*cos(3*x))', M: '3*x**2+3*y**2*sin(3*x)', N: '6*y**2-2*y*cos(3*x)', c: {
      ayr: [0, 'İki parantez de \\(x\\) ile \\(y\\)\'yi toplam içinde karıştırıyor.'], lin: [0, '\\(y^2\\) ve \\(y\\,y\'\\) var.'], ber: [0, '\\(y\'\\)\'nün çarpanı \\(6y^2-2y\\cos3x\\). Kalıba girmez.'], ric: [0, '\\(y\'\\) yalnız bırakılınca paydada \\(y\\) kalır.'], hom: [0, '\\(\\sin3x\\) içinde yalnız \\(x\\) var, \\(t\\) gitmez.'], tam: [1, '\\(M_y=6y\\sin3x=N_x\\).'], car: [0, 'Denklem zaten tam, çarpana gerek yok.'], don: [0, 'Tekrar eden bir paket görünmüyor.'] } },
    { ad: "[y(x + y) − 4]dx + [x + 2y − 1]dy = 0", d: '[y(x+y)-4]\\,dx+[x+2y-1]\\,dy=0', f: '-(y*(x+y)-4)/(x+2*y-1)', M: 'y*(x+y)-4', N: 'x+2*y-1', c: {
      ayr: [0, '\\(-4\\) ve \\(-1\\) çarpanlara ayırmayı engeller.'], lin: [0, '\\(y^2\\) ve \\(2y\\,y\'\\) var.'], ber: [0, '\\(y\'\\)\'nün çarpanında \\(y\\) var, \\(y\\)\'siz terim de var.'], ric: [0, '\\(y\'\\) yalnız bırakılınca paydada \\(2y\\) kalır.'], hom: [0, '\\(-4\\) ve \\(-1\\) sabitleri dereceyi bozar.'], tam: [0, '\\(M_y=x+2y\\), \\(N_x=1\\).'], car: [1, '\\(\\frac{M_y-N_x}{N}=\\frac{x+2y-1}{x+2y-1}=1\\), \\(\\mu=e^x\\).'], don: [0, '\\(x+y\\) bir kez geçiyor, ama \\(x+2y\\) ile birlikte. Tek paket yok.'] } },
    { ad: "x dy + (1 − 3x)y dx = 3x²e³ˣ dx", d: 'x\\,dy+(1-3x)\\,y\\,dx=3x^2e^{3x}\\,dx', f: '(3*x**2*exp(3*x)-(1-3*x)*y)/x', M: '(1-3*x)*y-3*x**2*exp(3*x)', N: 'x', c: {
      ayr: [0, 'Sağdaki \\(3x^2e^{3x}\\) teriminde \\(y\\) yok, ortak çarpan çıkmaz.'], lin: [1, '\\(y\'+\\left(\\frac{1}{x}-3\\right)y=3xe^{3x}\\).'], ber: [0, 'Fazladan \\(y^n\\) yok. Denklem zaten lineer.'], ric: [0, '\\(y^2\\) yok.'], hom: [0, '\\(e^{3x}\\) içinde yalnız \\(x\\) var.'], tam: [0, '\\(M_y=1-3x\\), \\(N_x=1\\).'], car: [1, '\\(\\frac{M_y-N_x}{N}=-3\\), \\(\\mu=e^{-3x}\\). Lineer yolun aynısıdır.'], don: [0, 'Gerek yok. \\(y\\) hiçbir fonksiyonun içinde değil.'] } },
    { ad: "xy′ + 2y = −x³y²cos x", d: "xy'+2y=-x^3y^2\\cos x", f: '-2*y/x-x**2*y**2*cos(x)', M: '2*y+x**3*y**2*cos(x)', N: 'x', c: {
      ayr: [0, '\\(y\\) ortak, ama parantezde \\(2\\) ile \\(x^3y\\cos x\\) toplam hâlinde.'], lin: [0, '\\(y^2\\) var.'], ber: [1, '\\(y\'+\\frac{2}{x}y=-x^2\\cos x\\,y^2\\), \\(n=2\\).'], ric: [0, '\\(y\\)\'siz terim yok (\\(r=0\\)). Bu, Bernoulli demektir.'], hom: [0, '\\(\\cos x\\) içinde yalnız \\(x\\) var.'], tam: [0, '\\(M_y=2+2x^3y\\cos x\\), \\(N_x=1\\).'], car: [0, 'Bölümlerde hem \\(x\\) hem \\(y\\) kalır.'], don: [1, '\\(u=\\frac{1}{y}\\) Bernoulli dönüşümüdür. \\(u=x^2y\\) de olur: \\(u\'=-u^2\\cos x\\).'] } },
    { ad: "y′ = y² − y/x − 1/x²  (y₁ = 1/x)", d: "y'=y^2-\\frac{y}{x}-\\frac{1}{x^2},\\quad y_1=\\frac{1}{x}", f: 'y**2-y/x-1/x**2', M: 'y**2-y/x-1/x**2', N: '-1', c: {
      ayr: [0, 'Üç terimin ortak çarpanı yok.'], lin: [0, '\\(y^2\\) var.'], ber: [0, '\\(y\\)\'siz \\(\\frac{1}{x^2}\\) terimi var.'], ric: [1, '\\(y^2\\), \\(y\\), \\(y\\)\'siz terim ve verilmiş \\(y_1\\).'], hom: [0, '\\(y^2\\) \\(t^2\\), \\(\\frac{1}{x^2}\\) ise \\(t^{-2}\\) verir. \\(t\\) gitmez.'], tam: [0, '\\(M_y=2y-\\frac{1}{x}\\), \\(N_x=0\\).'], car: [0, 'Bölümler tek değişkene inmez.'], don: [1, '\\(u=xy\\) de olur: \\(u\'=\\frac{u^2-1}{x}\\), ayrılabilir.'] } },
    { ad: "(1 + y′)sin(x + y) = yy′", d: "(1+y')\\sin(x+y)=yy'", f: 'sin(x+y)/(y-sin(x+y))', M: 'sin(x+y)', N: 'sin(x+y)-y', c: {
      ayr: [0, '\\(\\sin(x+y)\\) çarpım olarak açılmaz.'], lin: [0, '\\(y\\,y\'\\) ve \\(\\sin(x+y)\\) var.'], ber: [0, '\\(y\\), sinüsün içinde.'], ric: [0, 'Sinüs var.'], hom: [0, 'Sinüsün içi \\(\\frac{y}{x}\\) değil \\(x+y\\).'], tam: [1, '\\(\\sin(x+y)\\,dx+(\\sin(x+y)-y)\\,dy=0\\): \\(M_y=N_x=\\cos(x+y)\\).'], car: [0, 'Denklem zaten tam.'], don: [1, '\\(u=x+y\\), \\(u\'=1+y\'\\). Sınavda soru bunu istiyordu.'] } },
    { ad: "y′ = (x + y)²", d: "y'=(x+y)^2", f: '(x+y)**2', M: '(x+y)**2', N: '-1', c: {
      ayr: [0, 'Toplamın karesi çarpıma ayrılmaz.'], lin: [0, 'Açılınca \\(y^2\\) çıkar.'], ber: [0, 'Açılınca \\(y\\)\'siz \\(x^2\\) terimi çıkar.'], ric: [0, 'Biçimi uyar (\\(y^2+2xy+x^2\\)), ama özel çözüm verilmemiş ve kolay bulunmuyor.'], hom: [0, 'Kare \\(t^2\\) verir, \\(t\\) gitmez.'], tam: [0, '\\(M_y=2(x+y)\\), \\(N_x=0\\).'], car: [0, 'Bölümlerde \\(x+y\\) kalır.'], don: [1, '\\(u=x+y\\): \\(u\'=1+u^2\\).'] } },
    { ad: "y′ = sec(2x + y) − 2", d: "y'=\\sec(2x+y)-2", f: '1/cos(2*x+y)-2', M: '1/cos(2*x+y)-2', N: '-1', c: {
      ayr: [0, '\\(\\sec(2x+y)\\) çarpıma ayrılmaz.'], lin: [0, '\\(y\\), sekantın içinde.'], ber: [0, 'Sekant bir \\(y^n\\) değildir.'], ric: [0, '\\(y^2\\) yok.'], hom: [0, 'Sekantın içi \\(\\frac{y}{x}\\) değil.'], tam: [0, '\\(M_y=\\sec\\theta\\tan\\theta\\) (\\(\\theta=2x+y\\)), \\(N_x=0\\).'], car: [0, 'Bölümlerde \\(2x+y\\) kalır.'], don: [1, '\\(u=2x+y\\): \\(u\'=\\sec u\\).'] } },
    { ad: "sin y·y′ = cos y − x cos²y", d: "\\sin y\\,y'=\\cos y-x\\cos^2y", f: '(cos(y)-x*cos(y)**2)/sin(y)', M: 'cos(y)-x*cos(y)**2', N: '-sin(y)', c: {
      ayr: [0, '\\(\\cos y\\) ortak, ama parantezde \\(1-x\\cos y\\) kalır.'], lin: [0, '\\(y\\), sinüs ve kosinüsün içinde.'], ber: [0, '\\(y\\)\'ye göre değil. \\(u=\\cos y\\) yazınca Bernoulli olacak.'], ric: [0, '\\(y^2\\) yok.'], hom: [0, 'Kosinüsün içinde yalnız \\(y\\) var.'], tam: [0, '\\(M_y=-\\sin y+2x\\cos y\\sin y\\), \\(N_x=0\\).'], car: [0, 'Bölümlerde hem \\(x\\) hem \\(y\\) kalır.'], don: [1, '\\(u=\\cos y\\): \\(u\'+u=xu^2\\).'] } },
    { ad: "y²dx + (eˣ − y)dy = 0", d: 'y^2\\,dx+(e^x-y)\\,dy=0', f: 'y**2/(y-exp(x))', M: 'y**2', N: 'exp(x)-y', c: {
      ayr: [0, '\\(e^x-y\\) toplam, ayrılmaz.'], lin: [0, '\\(y\\)\'ye göre \\(y^2\\) var, \\(x\\)\'e göre \\(e^x\\) var.'], ber: [0, '\\(y\\)\'siz çarpan \\(e^x\\) ile \\(y\\) aynı parantezde. \\(x\\)\'e göre de \\(e^x\\) bir \\(x^n\\) değil.'], ric: [0, '\\(y\'\\) yalnız bırakılınca paydada \\(y\\) kalır.'], hom: [0, '\\(e^x\\) dereceyi bozar.'], tam: [0, '\\(M_y=2y\\), \\(N_x=e^x\\).'], car: [0, 'İki bölümde de hem \\(x\\) hem \\(y\\) kalır.'], don: [1, '\\(u=e^{-x}\\), türev \\(y\\)\'ye göre: lineer.'] } },
    { ad: "2xyy′ = x² + y²", d: "2xy\\,y'=x^2+y^2", f: '(x**2+y**2)/(2*x*y)', M: 'x**2+y**2', N: '-2*x*y', c: {
      ayr: [0, '\\(x^2+y^2\\) çarpanlara ayrılmaz.'], lin: [0, '\\(y\\,y\'\\) ve \\(y^2\\) var.'], ber: [1, '\\(2xy\\)\'ye böl: \\(y\'-\\frac{1}{2x}y=\\frac{x}{2}y^{-1}\\), \\(n=-1\\).'], ric: [0, '\\(y\'\\) yalnız bırakılınca \\(\\frac{1}{y}\\) çıkar.'], hom: [1, 'Bütün terimler ikinci dereceden.'], tam: [0, '\\(M_y=2y\\), \\(N_x=-2y\\).'], car: [1, '\\(\\frac{M_y-N_x}{N}=\\frac{4y}{-2xy}=-\\frac{2}{x}\\), \\(\\mu=\\frac{1}{x^2}\\).'], don: [1, '\\(u=y^2\\): \\(u\'-\\frac{1}{x}u=x\\). Bernoulli ile aynı yol.'] } },
    { ad: "xy′ − y ln y = x²y", d: "xy'-y\\ln y=x^2y", f: '(y*log(y)+x**2*y)/x', M: 'y*log(y)+x**2*y', N: '-x', c: {
      ayr: [0, '\\(y\\) ortak, ama parantezde \\(\\ln y+x^2\\) toplamı kalır.'], lin: [0, '\\(\\ln y\\) var.'], ber: [0, '\\(y\\ln y\\) bir \\(y^n\\) değildir.'], ric: [0, '\\(y^2\\) yok.'], hom: [0, '\\(\\ln\\) içinde yalnız \\(y\\) var.'], tam: [0, '\\(M_y=\\ln y+1+x^2\\), \\(N_x=-1\\).'], car: [0, 'Bölümlerde hem \\(x\\) hem \\(y\\) kalır.'], don: [1, '\\(y\\)\'ye böl, \\(u=\\ln y\\): \\(u\'-\\frac{1}{x}u=x\\).'] } },
    { ad: "y′ = e^(x + y)", d: "y'=e^{x+y}", f: 'exp(x+y)', M: 'exp(x+y)', N: '-1', c: {
      ayr: [1, '\\(e^{x+y}=e^x\\cdot e^y\\).'], lin: [0, '\\(y\\) üste çıkmış.'], ber: [0, '\\(e^y\\) bir \\(y^n\\) değildir.'], ric: [0, '\\(y^2\\) yok.'], hom: [0, 'Üstte \\(\\frac{y}{x}\\) değil \\(x+y\\) var.'], tam: [0, '\\(M_y=e^{x+y}\\), \\(N_x=0\\).'], car: [1, '\\(\\frac{N_x-M_y}{M}=-1\\), \\(\\mu=e^{-y}\\).'], don: [1, '\\(u=x+y\\): \\(u\'=1+e^u\\). Ama ayırmak çok daha kısa.'] } },
  ];
  const ilk = (q) => YON.findIndex((y) => q.c[y.k][0]);

  V.reg.yontemSec = function (host) {
    const c = G.kart(host, 'Karar şeması: sekiz soruyla yöntemi bul');
    let q = DN[0]; // null: kendi denklemim
    let i = 0; // soru sırası
    let ver = null; // verilen cevap
    let bitti = false;
    acilir(c, 'Denklem seç', DN.map((t) => t.ad).concat(['Kendi denklemim (kâğıttaki soru)']), (n) => {
      q = DN[n] || null;
      bas();
    });
    const den = el('div', 'k8-den');
    const yol = el('ol', 'k10-yol');
    const alt = el('div');
    c.append(den, yol, alt);
    function bas(odak) {
      i = 0;
      ver = null;
      bitti = false;
      ciz(odak);
    }
    function ciz(odak) {
      den.innerHTML = q ? mat('\\displaystyle ' + q.d) : 'Denklemini kâğıda yaz: ' + mat("y'=f(x,y)") + ' ve ' + mat('M\\,dx+N\\,dy=0') + ' biçimlerinde.';
      yol.innerHTML = YON.map((y, j) => {
        const evet = bitti && j === i;
        const hayir = j < i;
        return `<li class="${evet ? 'evet' : hayir ? 'hayir' : j === i ? 'on' : ''}"><span>${j + 1}</span> ${y.ad}${evet ? ' <b>evet</b>' : hayir ? ' <b>hayır</b>' : ''}</li>`;
      }).join('');
      alt.innerHTML = '';
      const Y = YON[i];
      if (bitti === 'yok') {
        alt.innerHTML = '<p class="gr-hukum ara">Sekizine de hayır</p><p>Başa dönmeden önce iki şey dene: denklemi ' + mat('\\frac{dx}{dy}') + ' ile yaz ve 2. ile 3. soruyu <b>x için</b> sor. Bir de kareleri ve çarpanları topla, paket gizlenmiş olabilir.</p>';
        G.dugme(alt, 'Baştan başla', () => bas(true), 'primary');
        if (odak) alt.querySelector('button').focus({ preventScroll: true });
        return;
      }
      if (!bitti) {
        alt.append(el('p', 'k1-soru', `${i + 1}. ${Y.s}`), el('p', 'k10-ipu', met(Y.i)));
        const r = el('div', 'k1-sec');
        [[1, 'Evet'], [0, 'Hayır']].forEach(([v, t]) => {
          const dg = q && q.c[Y.k][0];
          const b = G.dugme(r, t, () => cevap(v), ver === null ? 'primary-soft' : v === dg ? 'dogru' : v === ver ? 'yanlis' : '');
          b.disabled = ver !== null;
        });
        alt.append(r);
        if (odak && ver === null) r.querySelector('button').focus({ preventScroll: true });
      }
      const ac = G.canli();
      alt.append(ac);
      if (bitti) {
        let h = `<p class="gr-hukum ok">${Y.ad} (Konu ${Y.konu})</p>`;
        if (q) {
          h += `<p>${met(q.c[Y.k][1])}</p>`;
          const da = YON.filter((y, j) => j > i && q.c[y.k][0]);
          if (da.length) h += `<p class="gr-not">Bu denklem başka yolla da çözülür: ${da.map((y) => `<b>${y.ad.toLocaleLowerCase('tr')}</b> (${met(q.c[y.k][1]).replace(/\.$/, '')})`).join('; ')}. Sonuç aynı çıkar.</p>`;
        }
        ac.innerHTML = h + `<p><b>İlk hamle.</b> ${met(Y.h)}</p>`;
        const b = G.dugme(alt, 'Baştan başla', () => bas(true), 'primary');
        if (odak) b.focus({ preventScroll: true });
        return;
      }
      if (ver === null) return;
      const [dg, ned] = q.c[Y.k];
      ac.innerHTML = `<p class="gr-hukum ${ver === dg ? 'ok' : 'kotu'}">${ver === dg ? 'Doğru' : 'Değil. Doğrusu: ' + (dg ? 'evet' : 'hayır')}</p><p>${met(ned)}</p>`;
      const b = G.dugme(alt, dg ? 'Yöntemi göster' : 'Sonraki soru', () => {
        ver = null;
        if (dg) bitti = true;
        else i++;
        ciz(true);
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    function cevap(v) {
      if (q) {
        ver = v;
      } else if (v) bitti = true;
      else if (i === YON.length - 1) bitti = 'yok';
      else i++;
      ciz(true);
    }
    ciz();
  };

  V.reg.hangiYontem = function (host) {
    const c = G.kart(host, 'Hangi yöntem? On beş denklem');
    // Yöntemler ardışık gelmesin diye sabit karışık sıra
    const sira = [9, 4, 14, 1, 5, 11, 2, 0, 6, 8, 3, 12, 7, 13, 10];
    let n = 0;
    let ver = null;
    let puan = 0;
    const bas = el('p', 'k10-say');
    const den = el('div', 'k8-den');
    const r = el('div', 'k1-sec k10-izg');
    const ac = G.canli();
    const alt = el('div');
    c.append(bas, den, r, ac, alt);
    function ciz(odak) {
      alt.innerHTML = '';
      r.innerHTML = '';
      if (n === sira.length) {
        bas.textContent = 'Bitti';
        den.innerHTML = `${puan} / ${sira.length}`;
        ac.innerHTML = `<p class="gr-hukum ${puan > 11 ? 'ok' : 'ara'}">${puan > 11 ? 'Yöntemleri tanıyorsun.' : 'Karar şemasına dön, takıldığın türlerin kalıbını yeniden yaz.'}</p>`;
        const b = G.dugme(alt, 'Yeniden başla', () => {
          n = puan = 0;
          ver = null;
          ciz(true);
        }, 'primary');
        if (odak) b.focus({ preventScroll: true });
        return;
      }
      const q = DN[sira[n]];
      const en = YON[ilk(q)];
      bas.innerHTML = `Denklem ${n + 1} / ${sira.length} <span>Doğru: <b>${puan}</b></span>`;
      den.innerHTML = mat('\\displaystyle ' + q.d);
      YON.forEach((y) => {
        const b = G.dugme(r, y.ad, () => {
          ver = y.k;
          if (q.c[y.k][0]) puan++;
          ciz(true);
        }, ver === null ? '' : q.c[y.k][0] ? 'dogru' : y.k === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      if (ver === null) {
        ac.innerHTML = '<p class="gr-not">Önce türü kendin söyle, sonra düğmeye bas.</p>';
        if (odak) r.querySelector('button').focus({ preventScroll: true });
        return;
      }
      const [ok, ned] = q.c[ver];
      const Y = YON.find((y) => y.k === ver);
      let h = `<p class="gr-hukum ${ok ? 'ok' : 'kotu'}">${ok ? (en.k === ver ? 'Doğru' : 'Olur, ama ' + en.ad.toLocaleLowerCase('tr') + ' yolu şemada daha önce gelir') : Y.ad + ' değil'}</p><p>${met(ned)}</p>`;
      if (!ok || en.k !== ver) h += `<p><b>${en.ad}:</b> ${met(q.c[en.k][1])}</p>`;
      const da = YON.filter((y) => q.c[y.k][0] && y.k !== ver && y.k !== en.k);
      if (da.length) h += `<p class="gr-not">Bunlar da olur: ${da.map((y) => `${y.ad.toLocaleLowerCase('tr')} (${met(q.c[y.k][1]).replace(/\.$/, '')})`).join('; ')}.</p>`;
      ac.innerHTML = h;
      const b = G.dugme(alt, n === sira.length - 1 ? 'Sonucu göster' : 'Sıradaki denklem', () => {
        n++;
        ver = null;
        ciz(true);
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    ciz();
  };

  V.veri10 = { IK, DD, DN, OY }; // dogrula/konu10.py okur
})();

/* Konu 11 arayüzleri: ceviri, katlama, soguma, salgin, karisim */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, mat, matd } = G;
  const tn = (v, d = 2) => say(v, d).replace('−', '-').replace(',', '{,}'); // KaTeX için ondalık
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));
  const guzel = (en) => [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((k) => en / k <= 6) || 2000; // eksen adımı

  // Arayüzlerin kullandığı çözümler (dogrula/konu11.py bu bloğu çalıştırıp sınar)
  const HES = {
    ustel: (y0, r, T, t) => y0 * Math.pow(r, t / T),
    sog: (Td, T0, k, t) => Td + (T0 - Td) * Math.exp(-k * t),
    loj: (N, K, x0, t) => N / (1 + (N / x0 - 1) * Math.exp(-K * t)),
    hacim: (r1, r2, t) => 100 + (r1 - r2) * t,
    tuz: (c, r1, r2, y0, t) => {
      if (r1 === r2) return 100 * c + (y0 - 100 * c) * Math.exp((-r2 * t) / 100);
      const H = 100 + (r1 - r2) * t;
      return c * H + (y0 - 100 * c) * Math.pow(100 / H, r2 / (r1 - r2));
    },
  };
  // HES sonu

  // ---------------------------------------------------------------- 1) cümleden denkleme
  // c: cümle parçaları [metin, adım]; a: adımlar {s soru, o seçenekler [yazı, yanlışsa neden], d doğru sıra, n gerekçe, m adım sonunda model}
  const CUM = [
    {
      ad: 'Bakteri çoğalması',
      c: [['Bir kültürde bakterilerin ', -1], ['çoğalma hızı', 0], [', ', -1], ['mevcut bakteri sayısı ile orantılıdır', 1], ['. Bakteriler ', -1], ['çoğalmaktadır', 2], ['. Başlangıçta 100 bakteri vardır, ', -1], ['4 saat sonra 200 olmuştur', 3], ['.', -1]],
      a: [
        { s: '\\(N(t)\\) bakteri sayısı. Sol tarafa ne yazılır?', o: [['\\(N\\)', 'Bu bakteri <b>sayısı</b>. Cümle sayıyı değil, sayının ne hızla değiştiğini anlatıyor.'], ['\\(\\frac{dN}{dt}\\)'], ['\\(\\frac{dt}{dN}\\)', 'Ters. Hız, sayıdaki değişimin <b>zamana</b> oranıdır, zaman altta durur.']], d: 1, n: '“Hız” sözü türev demektir: sayının zamana göre türevi.', m: '\\frac{dN}{dt}=\\ ?' },
        { s: 'Hız neyle orantılı?', o: [['\\(k\\cdot t\\)', 'Bu “geçen <b>zamanla</b> orantılı” olurdu. Cümlede zaman değil, mevcut sayı geçiyor.'], ['\\(k\\cdot N\\)'], ['\\(k+N\\)', 'Orantı <b>çarpma</b> demektir, toplama değil.']], d: 1, n: '“Mevcut sayı ile orantılı” sözü, sabit çarpı o andaki sayı demektir. Bakteri iki katına çıkarsa hız da iki katına çıkar.', m: '\\frac{dN}{dt}=\\ \\pm\\,k\\,N' },
        { s: '\\(k>0\\) alırsak önüne hangi işaret gelir?', o: [['\\(+\\)'], ['\\(-\\)', 'Eksi olsaydı türev eksi olur, sayı azalırdı.']], d: 0, n: 'Sayı artıyor, türev artı olmalı.', m: '\\frac{dN}{dt}=k\\,N' },
        { s: '\\(k\\) sayısını hangi bilgi verir?', o: [['\\(N(0)=100\\)', 'Bu koşul integral sabitini verir: \\(C=100\\). \\(t=0\\) yazınca \\(e^{0}=1\\) olur, \\(k\\) kaybolur.'], ['\\(N(4)=200\\)']], d: 1, n: '\\(100\\,e^{4k}=200\\) denkleminden \\(k=\\frac{\\ln 2}{4}\\) çıkar.', m: '\\frac{dN}{dt}=k\\,N,\\quad N(0)=100,\\quad N(4)=200' },
      ],
      z: 'Değişkenlerine ayrılabilir. Çözüm: \\(N=100\\cdot 2^{t/4}\\).',
    },
    {
      ad: 'Soğuyan çay',
      c: [['20 °C sıcaklıktaki bir odada duran çayın ', -1], ['sıcaklığının değişim hızı', 0], [', ', -1], ['çay ile oda arasındaki sıcaklık farkıyla orantılıdır', 1], ['. Başlangıçta çay ', -1], ['90 °C, yani odadan sıcaktır', 2], ['. ', -1], ['5 dakika sonra 55 °C', 3], [' olmuştur.', -1]],
      a: [
        { s: '\\(T(t)\\) çayın sıcaklığı. Sol tarafa ne yazılır?', o: [['\\(\\frac{dT}{dt}\\)'], ['\\(T-20\\)', 'Bu fark. Cümlede hızın <b>karşılaştırıldığı</b> şey, yani sağ taraf.'], ['\\(T\\)', 'Bu sıcaklığın kendisi, değişim hızı değil.']], d: 0, n: '“Değişim hızı” türevdir.', m: '\\frac{dT}{dt}=\\ ?' },
        { s: 'Hız neyle orantılı?', o: [['\\(k\\,T\\)', 'O zaman çay 0 °C olana kadar soğurdu. Oysa oda sıcaklığında durmalı.'], ['\\(k\\,(T-20)\\)'], ['\\(k\\cdot 20\\)', 'Bu sabit bir hız olurdu. Çay ilk dakikada da son dakikada da aynı hızla soğurdu.']], d: 1, n: '“Fark” çıkarma demektir: çay eksi oda. Fark sıfır olunca hız da sıfır olur, çay odada durur.', m: '\\frac{dT}{dt}=\\ \\pm\\,k\\,(T-20)' },
        { s: '\\(k>0\\) alırsak önüne hangi işaret gelir?', o: [['\\(+\\)', '\\(T-20\\) artı olduğundan türev artı olur, çay odada kendi kendine ısınırdı.'], ['\\(-\\)']], d: 1, n: 'Çay odadan sıcak, \\(T-20>0\\). Sıcaklığın düşmesi için öne eksi gerekir.', m: '\\frac{dT}{dt}=-k\\,(T-20)' },
        { s: '\\(k\\) sayısını hangi bilgi verir?', o: [['\\(T(0)=90\\)', 'Bu koşul \\(C=70\\) verir, \\(k\\) hakkında bir şey söylemez.'], ['\\(T(5)=55\\)'], ['Oda 20 °C', 'Bu bilgi zaten denklemin içinde kullanıldı.']], d: 1, n: '\\(20+70\\,e^{-5k}=55\\) denkleminden \\(e^{-5k}=\\frac12\\) çıkar.', m: '\\frac{dT}{dt}=-k\\,(T-20),\\quad T(0)=90,\\quad T(5)=55' },
      ],
      z: 'Ayrılabilir, aynı zamanda lineer. Çözüm: \\(T=20+70\\cdot 2^{-t/5}\\).',
    },
    {
      ad: 'Salgın',
      c: [['1001 kişilik bir toplulukta hastalığın ', -1], ['yayılma hızı', 0], [', ', -1], ['hastalarla sağlıklıların karşılaşma sayısıyla orantılıdır', 1], ['. Herkes ', -1], ['ya hastadır ya sağlıklıdır', 2], ['. Başlangıçta 1 hasta vardır, ', -1], ['3 gün sonra 10 hasta', 3], [' olmuştur.', -1]],
      a: [
        { s: '\\(x(t)\\) hasta sayısı, \\(y(t)\\) sağlıklı sayısı. Sol tarafa ne yazılır?', o: [['\\(\\frac{dx}{dt}\\)'], ['\\(x\\cdot y\\)', 'Bu karşılaşma sayısı, yani sağ tarafa ait.'], ['\\(\\frac{dx}{dy}\\)', 'Hız zamana göre alınır, altta \\(dt\\) olmalı.']], d: 0, n: 'Yayılma hızı, hasta sayısının zamana göre türevidir.', m: '\\frac{dx}{dt}=\\ ?' },
        { s: 'Karşılaşma sayısı neyle orantılı?', o: [['\\(k\\,(x+y)\\)', 'Toplam hep 1001, bu sabit bir hız olurdu. Oysa hiç hasta yoksa yayılma da olmamalı.'], ['\\(k\\,x\\)', 'Bu yalnız hastalara bakar. Sağlıklı kimse kalmayınca da yayılma sürerdi.'], ['\\(k\\,x\\,y\\)']], d: 2, n: 'Her hasta her sağlıklıyla karşılaşabilir: \\(x\\) çarpı \\(y\\). Biri sıfırsa karşılaşma da sıfırdır.', m: '\\frac{dx}{dt}=k\\,x\\,y' },
        { s: 'Denklemde iki bilinmeyen var. \\(y\\) yerine ne yazılır?', o: [['\\(1001-x\\)'], ['\\(1001+x\\)', 'Sağlıklılar, topluluktan hastalar <b>çıkınca</b> kalanlardır.'], ['\\(1-x\\)', 'Bu, sayı yerine oran kullanılsaydı doğru olurdu. Burada kişi sayıyoruz.']], d: 0, n: '\\(x+y=1001\\) olduğundan \\(y=1001-x\\). Bilinmeyen teke indi.', m: '\\frac{dx}{dt}=k\\,x\\,(1001-x)' },
        { s: '\\(k\\) sayısını hangi bilgi verir?', o: [['\\(x(3)=10\\)'], ['\\(x(0)=1\\)', 'Bu koşul integral sabitini verir.']], d: 0, n: 'Önce \\(x(0)=1\\) ile sabit, sonra \\(x(3)=10\\) ile \\(k\\) bulunur.', m: '\\frac{dx}{dt}=k\\,x\\,(1001-x),\\quad x(0)=1,\\quad x(3)=10' },
      ],
      z: 'Ayrılabilir, basit kesirlerle çözülür: lojistik denklem (Soru 11.8).',
    },
    {
      ad: 'Tuzlu su tankı',
      c: [['100 litre saf su bulunan bir tanka ', -1], ['dakikada 2 litre, litresinde 3 gram tuz bulunan su giriyor', 1], ['. İyice karışan sıvı ', -1], ['aynı hızla dışarı akıyor', 2], ['. Tanktaki ', -1], ['tuz miktarının değişimi', 0], [' isteniyor. ', -1], ['Başta su saftır', 3], ['.', -1]],
      a: [
        { s: '\\(y(t)\\) tanktaki tuz (gram). Sol tarafa ne yazılır?', o: [['\\(\\frac{y}{100}\\)', 'Bu derişim: bir litredeki tuz. Değişim hızı değil.'], ['\\(\\frac{dy}{dt}\\)']], d: 1, n: 'Değişim türevdir. Birimi gram/dakika. Sağ taraftaki her terim de gram/dakika olmalı.', m: '\\frac{dy}{dt}=\\text{giren}-\\text{çıkan}' },
        { s: 'Dakikada kaç gram tuz giriyor?', o: [['\\(2+3\\)', 'Litre/dakika ile gram/litre toplanmaz, birimleri farklı.'], ['\\(3\\)', 'Bu bir litredeki tuz. Dakikada 2 litre giriyor.'], ['\\(2\\cdot 3=6\\)']], d: 2, n: 'Debi çarpı derişim: litre/dakika çarpı gram/litre, gram/dakika verir.', m: '\\frac{dy}{dt}=6-\\text{çıkan}' },
        { s: 'Dakikada kaç gram tuz çıkıyor?', o: [['\\(2\\cdot\\frac{y}{100}\\)'], ['\\(6\\)', 'Çıkan suyun derişimi girenle aynı değil. Tankın o andaki derişimidir.'], ['\\(2\\,y\\)', 'Bu, dakikada tankın iki katı tuz demek. Bir litrede \\(y\\) değil, \\(\\frac{y}{100}\\) gram var.']], d: 0, n: 'Çıkan su tankın karışımıdır: litresinde \\(\\frac{y}{100}\\) gram. Dakikada 2 litre çıkıyor.', m: '\\frac{dy}{dt}=6-\\frac{y}{50}' },
        { s: 'Başlangıç koşulu nedir?', o: [['\\(y(0)=100\\)', '100 litre <b>suyun</b> hacmi, tuz değil.'], ['\\(y(0)=0\\)'], ['\\(y(0)=3\\)', '3, giren suyun derişimi.']], d: 1, n: 'Saf suda tuz yoktur.', m: '\\frac{dy}{dt}=6-\\frac{y}{50},\\quad y(0)=0' },
      ],
      z: 'Lineer. Denge: \\(6-\\frac{y}{50}=0\\), yani 300 gram. Çözüm: \\(y=300\\,(1-e^{-t/50})\\).',
    },
    {
      ad: 'Uzayan bitki (tuzak)',
      c: [['Bir bitkinin boyunun ', -1], ['uzama hızı', 0], [', ', -1], ['dikildiğinden beri geçen zamanla orantılıdır', 1], ['. Dikildiğinde ', -1], ['boyu 10 cm', 2], [', ', -1], ['2 hafta sonra 18 cm', 3], [' olmuştur.', -1]],
      a: [
        { s: '\\(h(t)\\) bitkinin boyu. Sol tarafa ne yazılır?', o: [['\\(\\frac{dh}{dt}\\)'], ['\\(h\\)', 'Bu boyun kendisi, uzama hızı değil.']], d: 0, n: 'Uzama hızı, boyun türevidir.', m: '\\frac{dh}{dt}=\\ ?' },
        { s: 'Hız neyle orantılı?', o: [['\\(k\\,h\\)', 'Bu “mevcut <b>boyuyla</b> orantılı” olurdu. Cümle geçen zamanı söylüyor.'], ['\\(k\\,t\\)']], d: 1, n: '“Geçen zaman” \\(t\\) harfidir. Büyüme sorusu gördün diye \\(k\\,h\\) yazma, cümleyi oku.', m: '\\frac{dh}{dt}=k\\,t' },
        { s: 'İntegral alınca ne çıkar?', o: [['\\(h=C\\,e^{kt}\\)', 'Bu \\(h^{\\prime}=k\\,h\\) denkleminin çözümü. Burada sağda \\(h\\) yok.'], ['\\(h=\\frac{k\\,t^2}{2}+C\\)']], d: 1, n: 'Sağda yalnız \\(t\\) var, doğrudan integral alınır. \\(h(0)=10\\) olduğundan \\(C=10\\).', m: 'h=\\frac{k\\,t^2}{2}+10' },
        { s: '\\(h(2)=18\\) bilgisinden \\(k\\) kaç çıkar?', o: [['\\(k=9\\)', '\\(\\frac{k\\cdot 4}{2}+10=18\\) yaz: \\(2k=8\\).'], ['\\(k=4\\)']], d: 1, n: '\\(\\frac{k\\cdot 4}{2}+10=18\\), yani \\(2k=8\\).', m: '\\frac{dh}{dt}=4t,\\quad h(0)=10' },
      ],
      z: 'Doğrudan integral. Çözüm: \\(h=2t^2+10\\). Üstel değil.',
    },
    {
      ad: 'Normalin eğimi',
      c: [['Bir eğrinin her noktasındaki ', -1], ['normalinin eğimi', 0], [', o noktanın ', -1], ['apsisinin ordinatına oranına', 1], [' ', -1], ['eşittir', 2], ['. Eğri ', -1], ['(3, 4) noktasından geçer', 3], ['.', -1]],
      a: [
        { s: 'Normalin eğimi nasıl yazılır?', o: [["\\(y'\\)", 'Bu <b>teğetin</b> eğimi. Normal teğete diktir.'], ["\\(\\frac{1}{y'}\\)", 'Dik doğruların eğimleri çarpımı \\(-1\\) olmalı, eksi eksik.'], ["\\(-\\frac{1}{y'}\\)"]], d: 2, n: "Eğimlerin çarpımı \\(-1\\): \\(y'\\cdot\\left(-\\frac{1}{y'}\\right)=-1\\).", m: "-\\frac{1}{y'}=\\ ?" },
        { s: '“Apsisinin ordinatına oranı” nedir?', o: [['\\(\\frac{y}{x}\\)', 'Bu ordinatın apsise oranı. Önce söylenen paya yazılır.'], ['\\(\\frac{x}{y}\\)'], ['\\(x\\,y\\)', 'Bu çarpım. Oran bölmedir.']], d: 1, n: 'Apsis \\(x\\), ordinat \\(y\\). Önce söylenen üstte durur.', m: "-\\frac{1}{y'}=\\frac{x}{y}" },
        { s: "\\(y'\\) yalnız bırakılınca ne çıkar?", o: [["\\(y'=-\\frac{y}{x}\\)"], ["\\(y'=\\frac{y}{x}\\)", 'Ters çevirirken eksi kaybolmuş.'], ["\\(y'=-\\frac{x}{y}\\)", 'İki tarafı da ters çevirmelisin, sağ taraf \\(\\frac{y}{x}\\) olur.']], d: 0, n: "İki tarafı ters çevir: \\(-y'=\\frac{y}{x}\\).", m: "y'=-\\frac{y}{x}" },
        { s: 'Koşul nasıl yazılır?', o: [['\\(y(4)=3\\)', 'Noktada önce \\(x\\) yazılır: \\(x=3\\), \\(y=4\\).'], ['\\(y(3)=4\\)']], d: 1, n: '\\(x=3\\) iken \\(y=4\\).', m: "y'=-\\frac{y}{x},\\quad y(3)=4" },
      ],
      z: 'Ayrılabilir. Çözüm: \\(xy=12\\).',
    },
  ];
  // CUM sonu
  V.reg.ceviri = function (host) {
    const c = G.kart(host, 'Cümleyi denkleme çevir');
    let D;
    let adim = 0;
    let ver = null;
    const ust = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Cümle seç');
    CUM.forEach((q, i) => s.append(new Option(q.ad, i)));
    s.onchange = () => sec(+s.value);
    ust.append(s);
    const cum = el('p', 'k11-cum');
    const den = el('div', 'k11-den');
    const soru = el('div');
    c.append(ust, cum, den, soru);
    const sec = (i) => {
      s.value = i;
      D = CUM[i];
      adim = 0;
      ver = null;
      ciz();
    };
    const odakla = () => soru.querySelector('.k1-sec button').focus({ preventScroll: true });
    function ciz(odak) {
      const A = D.a[adim];
      cum.innerHTML = D.c.map(([t, k]) => (k < 0 ? V.esc(t) : `<span class="${k === adim ? 'on' : k < adim ? 'tm' : ''}">${V.esc(t)}</span>`)).join('');
      den.innerHTML = matd(ver === null ? (adim ? D.a[adim - 1].m : '?\\ =\\ ?') : A.m);
      soru.innerHTML = '';
      soru.append(el('p', 'k1-soru', `${adim + 1}/${D.a.length}. ${met(A.s)}`));
      const r = el('div', 'k1-sec k11-sec');
      A.o.forEach(([t], i) => {
        const b = G.dugme(r, met(t), () => ((ver = i), ciz(true)), ver === null ? 'primary-soft' : i === A.d ? 'dogru' : i === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      soru.append(r);
      const ac = G.canli();
      soru.append(ac);
      if (ver === null) {
        ac.innerHTML = '<p class="gr-not">Boyanan söz, bu adımda çevrilecek yerdir. Önce kendin karar ver.</p>';
        return;
      }
      const dg = ver === A.d;
      const son = adim === D.a.length - 1;
      ac.innerHTML =
        `<p class="gr-hukum ${dg ? 'ok' : 'kotu'}">${dg ? 'Doğru' : 'Değil'}</p>` +
        (dg ? '' : `<p><b>Neden değil?</b> ${met(A.o[ver][1])}</p>`) +
        `<p>${dg ? '' : '<b>Doğrusu:</b> ' + met(A.o[A.d][0]) + '. '}${met(A.n)}</p>` +
        (son ? `<p class="gr-not"><b>Model tamam.</b> ${met(D.z)}</p>` : '');
      const b = G.dugme(soru, son ? 'Sıradaki cümle' : 'Sonraki adım', () => {
        if (son) sec((CUM.indexOf(D) + 1) % CUM.length);
        else {
          adim++;
          ver = null;
          ciz();
        }
        odakla();
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    sec(0);
  };

  // ---------------------------------------------------------------- ortak yerleşim: solda sahne ve kaydırıcılar, sağda açıklama
  function ikili(c) {
    const g = el('div', 'gr-iki');
    const sol = el('div');
    const ac = G.canli();
    g.append(sol, ac);
    c.append(g);
    return { sol, ac };
  }
  const boy = (W, en = 340) => Math.round(Math.min(en, Math.max(240, W * 0.66)));

  // ---------------------------------------------------------------- 2) eşit sürede eşit oran
  const KAT = [['yari', 'Yarıya iner', 0.5, 100, '\\frac12'], ['iki', '2 katına çıkar', 2, 20, '2'], ['uc', '3 katına çıkar', 3, 10, '3']];
  V.reg.katlama = function (host) {
    const c = G.kart(host, 'Eşit sürede eşit oran');
    let q = KAT[1];
    let y0 = q[3];
    let T = 3;
    let t = 6;
    G.secim(c, 'T sürede ne olur?', KAT.map((k) => [k[0], k[1]]), 'iki', (v) => {
      q = KAT.find((k) => k[0] === v);
      y0 = q[3];
      ky.set(y0);
      ciz();
    });
    const { sol, ac } = ikili(c);
    const sahne = G.sahne(sol, (W) => {
      const r = q[2];
      const en = r < 1 ? 112 : 340;
      const D = G.duzlem({ W, H: boy(W), x: [-1.6, 12.4], y: [-en * 0.07, en], xad: 't', yad: 'y', xadim: 2, yadim: r < 1 ? 20 : 50 });
      const f = (x) => HES.ustel(y0, r, T, x);
      D.egri(f, 'ana', [0, 12.4]);
      for (let n = 0; n * T <= 12; n++) {
        const y = f(n * T);
        if (y > en * 0.97) break;
        if (n) D.cizgi([[n * T, 0], [n * T, y]], 'k11-kes');
        D.nokta(n * T, y);
        if (n && (T > 1 || y > en * 0.09)) {
          const ym = f((n - 0.5) * T);
          D.yazi((n - 0.5) * T, ym, r < 1 ? '×½' : '×' + r, 'vur k11-kck', r < 1 ? 8 : -8, -8, r < 1 ? 'start' : 'end');
        }
      }
      if (f(t) <= en) D.cizgi([[t, 0], [t, f(t)]], 'aile').nokta(t, f(t), 'ok');
      return D.svg(`Her ${say(T)} saatte ${say(r)} ile çarpılan miktarın grafiği`);
    });
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const ky = G.kaydir(r, 'y₀ =', { min: 10, max: 100, step: 10, val: y0 }, (v) => ((y0 = v), ciz()));
    G.kaydir(r, 'T =', { min: 1, max: 6, step: 0.5, val: T, yaz: (v) => say(v) + ' saat' }, (v) => ((T = v), ciz()));
    G.kaydir(r, 't =', { min: 0, max: 12, step: 0.5, val: t, yaz: (v) => say(v) + ' saat' }, (v) => ((t = v), ciz()));
    function ciz() {
      sahne();
      const rr = q[2];
      const y = HES.ustel(y0, rr, T, t);
      const n = t / T;
      const tam = Number.isInteger(n);
      const Z = [0, 1, 2, 3].map((i) => `<b class="${tam && i === n ? 'on' : ''}">${say(y0 * rr ** i)}</b>`).join(`<i>${rr < 1 ? '×½' : '×' + rr} →</i>`);
      const kd = q[0] === 'yari' ? '-\\frac{\\ln 2}{T}' : `\\frac{\\ln ${rr}}{T}`;
      ac.innerHTML =
        `<div class="k11-zin">${Z}</div><p>Her adım ${say(T)} saat. Adımlar aynı <b>sayıyı eklemiyor</b>, aynı sayıyla <b>çarpıyor</b>.</p>` +
        `<p>${mat(`k=${kd}\\approx${tn(Math.log(rr) / T, 3)}`)} (1/saat).</p>` +
        `<p>${mat(`t=${tn(t)}`)} saatte ${mat(`\\frac{t}{T}=${tn(n)}`)} tane ${mat('T')} geçti:</p>${matd(`y=${y0}\\cdot${rr < 1 ? '\\left(\\frac12\\right)' : rr}^{${tn(n)}}${Math.abs(y * 100 - Math.round(y * 100)) < 1e-9 ? '=' : '\\approx'}${tn(y)}`)}` +
        (y > 340 ? '<p class="gr-not">Bu nokta grafiğin üstünde kaldı. Üstel büyüme böyle hızlıdır.</p>' : '') +
        `<p class="gr-not">${mat('y_0')} kaydırıcısını oynat: bütün sayılar aynı oranda büyür, ama ${rr < 1 ? 'yarılanma' : 'katlanma'} süresi ${mat('T')} değişmez. ${mat('y_0')} sadeleştiği için.</p>`;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 3) Newton soğuma
  V.reg.soguma = function (host) {
    const c = G.kart(host, 'Soğuma ve ısınma: hızı belirleyen fark');
    let Td = 25;
    let T0 = 150;
    let k = 0.17;
    let t = 3;
    const { sol, ac } = ikili(c);
    const sahne = G.sahne(sol, (W) => {
      const D = G.duzlem({ W, H: boy(W, 360), x: [-3.4, 25], y: [-12, 172], xad: 't', yad: 'T', xadim: 5, yadim: 25 });
      const f = (x) => HES.sog(Td, T0, k, x);
      const y = f(t);
      D.cizgi([[0, Td], [25, Td]], 'ayk').egri(f, 'ana', [0, 25]);
      if (Math.abs(y - Td) > 0.5) D.cizgi([[t, Td], [t, y]], 'k11-frk');
      D.teget(t, y, -k * (y - Td), '', 44).nokta(0, T0).nokta(t, y, 'ok');
      D.yazi(25, Td, `ortam ${say(Td)} °C`, 'ayk', -4, T0 >= Td ? 17 : -9, 'end');
      if (Math.abs(y - Td) > 18) D.yazi(t, t < 6 ? Td : (y + Td) / 2, `fark ${say(y - Td, 1)}`, 'vur', t < 6 ? 7 : -8, t < 6 ? (y > Td ? 16 : -7) : 4, t < 6 ? 'start' : 'end');
      return D.svg(`Ortam ${say(Td)}, başlangıç ${say(T0)} derece için sıcaklık eğrisi`);
    });
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const der = (v) => say(v) + ' °C';
    const k1 = G.kaydir(r, 'Ortam T<sub>d</sub> =', { min: 0, max: 80, step: 5, val: Td, yaz: der }, (v) => ((Td = v), ciz()));
    const k2 = G.kaydir(r, 'Başlangıç T₀ =', { min: 0, max: 160, step: 5, val: T0, yaz: der }, (v) => ((T0 = v), ciz()));
    const k3 = G.kaydir(r, 'k =', { min: 0.05, max: 0.6, step: 0.01, val: k }, (v) => ((k = v), ciz()));
    const k4 = G.kaydir(r, 't =', { min: 0, max: 24, step: 0.5, val: t, yaz: (v) => say(v) + ' dk' }, (v) => ((t = v), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    const ornek = (a, b, d, e) => () => {
      [Td, T0, k, t] = [a, b, d, e];
      k1.set(a);
      k2.set(b);
      k3.set(d);
      k4.set(e);
      ciz();
    };
    G.dugme(r2, 'Fırından çıkan cisim (Soru 11.5)', ornek(25, 150, 0.17, 3), 'primary-soft');
    G.dugme(r2, 'Isınan cisim', ornek(70, 5, 0.2, 2), 'primary-soft');
    function ciz() {
      sahne();
      const f0 = T0 - Td;
      const y = HES.sog(Td, T0, k, t);
      const h = -k * (y - Td);
      let m = `<p>${mat(`T=${Td}${f0 ? `${f0 < 0 ? '-' : '+'}${Math.abs(f0)}\\,e^{-${tn(k)}\\,t}` : ''}`)}</p>`;
      if (!f0) m += '<p class="gr-hukum ara">Sıcaklık değişmiyor</p><p>Cisim zaten ortam sıcaklığında. Fark 0, hız da 0. Bu, ayırırken böldüğümüz sabit çözümdür.</p>';
      else {
        m += `<p class="gr-hukum ${f0 > 0 ? 'kotu' : 'ok'}">${f0 > 0 ? 'Soğuyor' : 'Isınıyor'}: dakikada ${say(Math.abs(h), 1)} derece</p>`;
        m += `<p>${mat(`t=${tn(t)}`)} anında ${mat(`T\\approx${tn(y, 1)}`)}. Ortamla fark ${mat(`${tn(y - Td, 1)}`)} derece. Hız:</p>${matd(`\\frac{dT}{dt}=-${tn(k)}\\cdot(${tn(y - Td, 1)})\\approx${tn(h, 1)}`)}`;
        m += Math.abs(y - Td) < 0.03 * Math.abs(f0)
          ? '<p>Fark neredeyse kapandı. Hız da sıfıra yakın, turuncu teğet yataylaştı.</p>'
          : `<p>${mat('t')}’yi ilerlet: fark (turuncu dik çizgi) kısaldıkça teğet yatıklaşır. Hızı sıcaklığın kendisi değil, bu fark belirliyor.</p>`;
        m += `<p class="gr-not">Farkın yarıya inme süresi ${mat(`\\frac{\\ln 2}{k}\\approx${tn(Math.log(2) / k, 1)}`)} dk. Yalnız ${mat('k')}’ye bağlı. ${f0 > 0 ? '' : 'Fark eksi olduğu için sağ taraf artı çıktı: denklemi değiştirmeden ısınma elde ettin.'}</p>`;
      }
      ac.innerHTML = m;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 4) lojistik salgın
  V.reg.salgin = function (host) {
    const c = G.kart(host, 'Salgın eğrisi: neden önce hızlanır, sonra yavaşlar?');
    let N = 1000;
    let K = 0.8;
    let x0 = 1;
    let t = 6;
    const { sol, ac } = ikili(c);
    const kisi = el('div', 'k11-kisi', '<i></i>'.repeat(100));
    kisi.setAttribute('aria-hidden', 'true');
    const aln = el('p', 'k11-aln');
    const s1 = G.sahne(sol, (W) => {
      const D = G.duzlem({ W, H: boy(W, 300), x: [-3.3, 20.6], y: [-N * 0.06, N * 1.1], xad: 't', yad: 'x', xadim: 5, yadim: guzel(N) });
      const f = (x) => HES.loj(N, K, x0, x);
      const ty = Math.log(N / x0 - 1) / K;
      D.cizgi([[0, N], [20.6, N]], 'ayk').egri(f, 'ana', [0, 20.6]);
      if (ty > 0 && ty < 20) D.cizgi([[ty, 0], [ty, N / 2]], 'k11-kes').nokta(ty, N / 2).yazi(ty, N / 2, 'en hızlı an', 'vur', 10, 5);
      D.cizgi([[t, 0], [t, f(t)]], 'aile').nokta(t, f(t), 'ok');
      return D.svg('Zamana göre hasta sayısı, S biçimli eğri');
    });
    sol.append(kisi, aln, el('p', 'k11-alt', 'Aynı denklemde hız, hasta sayısına göre'));
    const s2 = G.sahne(sol, (W) => {
      const h = (K / N) * 1;
      const en = (K * N) / 4;
      const D = G.duzlem({ W, H: Math.round(boy(W, 300) * 0.72), x: [-N * 0.14, N * 1.06], y: [-en * 0.1, en * 1.2], xad: 'x', yad: "x′ (kişi/gün)", xadim: guzel(N), yadim: guzel(en) });
      D.egri((x) => h * x * (N - x), 'ana', [0, N]);
      const x = HES.loj(N, K, x0, t);
      D.cizgi([[x, 0], [x, h * x * (N - x)]], 'aile').nokta(N / 2, en).nokta(x, h * x * (N - x), 'ok');
      return D.svg('Hasta sayısına göre yayılma hızı, ters parabol');
    });
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    G.kaydir(r, 't =', { min: 0, max: 20, step: 0.5, val: t, yaz: (v) => say(v) + '. gün' }, (v) => ((t = v), ciz()));
    G.kaydir(r, 'Topluluk N =', { min: 100, max: 1000, step: 100, val: N }, (v) => ((N = v), ciz()));
    G.kaydir(r, 'Nk =', { min: 0.2, max: 1.5, step: 0.1, val: K, yaz: (v) => say(v) + ' (1/gün)' }, (v) => ((K = v), ciz()));
    G.kaydir(r, 'İlk hasta x₀ =', { min: 1, max: 40, step: 1, val: x0 }, (v) => ((x0 = v), ciz()));
    function ciz() {
      s1();
      s2();
      const x = HES.loj(N, K, x0, t);
      const p = x / N;
      const h = K * x * (1 - p);
      const d = Math.round(p * 100);
      [...kisi.children].forEach((e, i) => e.classList.toggle('h', i < d));
      aln.innerHTML = `Her nokta topluluğun %1’i. <span class="h">Kırmızı: hasta, %${d}</span>`;
      const ev =
        p < 0.15
          ? ['ok', 'Başlangıç: neredeyse üstel', `Karşılaşılan hemen herkes sağlıklı, yani ${mat('N-x\\approx N')}. Denklem ${mat(`x'\\approx ${tn(K, 1)}\\,x`)} gibi davranıyor. Freni henüz yok.`]
          : p < 0.4
            ? ['ara', 'Hızlanıyor', 'Hasta çoğaldıkça karşılaşma artıyor. Sağlıklı sayısı da hâlâ yüksek.']
            : p <= 0.6
              ? ['kotu', 'En hızlı bölge', `Hasta ve sağlıklı sayıları birbirine yakın. ${mat('x\\,(N-x)')} çarpımı ${mat(`x=\\frac N2=${N / 2}`)} iken en büyüktür (alttaki parabolün tepesi).`]
              : p < 0.97
                ? ['ara', 'Yavaşlıyor', `Hasta çok, ama hastalanacak kişi azaldı. ${mat('N-x')} çarpanı hızı düşürüyor.`]
                : ['ok', 'Doydu', `Neredeyse herkes hastalandı. ${mat('N-x\\approx0')} olduğu için hız sıfıra iniyor. Eğri ${mat(`x=${N}`)} doğrusuna yaklaşır, onu geçmez.`];
      ac.innerHTML =
        `<p class="gr-hukum ${ev[0]}">${ev[1]}</p><p>${ev[2]}</p>` +
        `<p>${mat(`t=${tn(t)}`)}. günde yaklaşık <b>${say(x, 0)}</b> hasta, <b>${say(N - x, 0)}</b> sağlıklı. Hız:</p>${matd(`x'=k\\,x\\,(N-x)\\approx${tn(h, h < 10 ? 1 : 0)}\\ \\text{kişi/gün}`)}` +
        `<p>Çözüm:</p>${matd(`x=\\frac{N}{1+C\\,e^{-Nkt}},\\quad C=\\frac{N-x_0}{x_0}${Number.isInteger((N - x0) / x0) ? '=' : '\\approx'}${tn((N - x0) / x0, 1)}`)}` +
        `<p class="gr-not">${mat('Nk')}’yi büyüt: eğri sola kayar ve dikleşir, ama vardığı yer değişmez. Varılan sayıyı yalnız ${mat('N')} belirler.</p>`;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 5) karışım tankı
  V.reg.karisim = function (host) {
    const c = G.kart(host, 'Karışım tankı: giren eksi çıkan');
    const S = { c: 2, r1: 3, r2: 3, y0: 0 };
    const SON = 60;
    let t = 15;
    let saat = 0;
    const bos = () => (S.r2 > S.r1 ? 100 / (S.r2 - S.r1) : Infinity);
    const { sol, ac } = ikili(c);
    const hal = () => {
      const tt = Math.min(t, bos() - 1e-6);
      const H = HES.hacim(S.r1, S.r2, tt);
      const y = Math.max(0, HES.tuz(S.c, S.r1, S.r2, S.y0, tt));
      return { H, y, d: y / H, gir: S.r1 * S.c, cik: (S.r2 * y) / H, bitti: t >= bos() };
    };
    const tank = G.sahne(sol, (W) => {
      const h = hal();
      const H = 236;
      const w = Math.min(230, W * 0.5);
      const x = (W - w) / 2;
      const [ta, tb] = [52, 200];
      const su = h.bitti ? 0 : Math.max(2, (h.H / 340) * (tb - ta));
      const yS = tb - su;
      const n = (v) => v.toFixed(1);
      const kal = (g) => Math.min(15, 1.5 + g * 1.1).toFixed(1);
      const gx = x + 26;
      let o = `<rect class="k11-su" x="${n(x)}" y="${n(yS)}" width="${n(w)}" height="${n(su)}" opacity="${(0.12 + Math.min(1, h.d / 4) * 0.55).toFixed(2)}"/>`;
      // tuz tanecikleri: sayısı tuz miktarıyla orantılı, yeri sabit
      const ad = h.bitti ? 0 : Math.min(130, Math.round(h.y / 5));
      for (let i = 0; i < ad; i++) {
        const u = (i * 0.61803) % 1;
        const v = (i * 0.75487 + 0.31) % 1;
        o += `<circle class="k11-tz" cx="${n(x + 7 + u * (w - 14))}" cy="${n(yS + 5 + v * Math.max(0, su - 9))}" r="1.7"/>`;
      }
      o += `<path class="k11-kap" d="M${n(x)},${ta - 8}V${tb}H${n(x + w)}V${ta - 8}"/>`;
      if (h.gir > 0) o += `<path class="k11-gir" stroke-width="${kal(h.gir)}" d="M${n(gx)},22V${n(Math.max(40, yS - 12))}"/><path class="k11-ucg" d="M${n(gx - 10)},${n(Math.max(40, yS - 12))}h20l-10,12z"/>`;
      if (!h.bitti && h.cik > 0.005) o += `<path class="k11-cik" stroke-width="${kal(h.cik)}" d="M${n(x + w + 3)},188H${n(x + w + 30)}"/><path class="k11-ucc" d="M${n(x + w + 30)},178v20l12,-10z"/>`;
      o += `<text class="gr-y ok" x="${n(gx + 18)}" y="20">giren tuz ${say(h.gir, 1)} g/dk</text>`;
      o += `<text class="gr-y ayk" text-anchor="end" x="${n(Math.min(W - 4, x + w + 46))}" y="226">çıkan tuz ${say(h.bitti ? 0 : h.cik, 1)} g/dk</text>`;
      o += `<text class="gr-y" text-anchor="middle" x="${n(x + w / 2 + 22)}" y="${n(Math.min(tb - 10, Math.max(ta + 18, yS - 10)))}">${h.bitti ? 'boş' : say(h.H, 0) + ' L'}</text>`;
      return `<svg class="gr-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tank: ${say(h.H, 0)} litre su, ${say(h.y, 0)} gram tuz">${o}</svg>`;
    });
    sol.append(el('p', 'k11-alt', 'Tanktaki tuz (gram)'));
    const graf = G.sahne(sol, (W) => {
      const h = hal();
      const son = Math.min(SON, bos() - 1e-4);
      const f = (x) => HES.tuz(S.c, S.r1, S.r2, S.y0, x);
      let en = 40;
      for (let i = 0; i <= 60; i++) en = Math.max(en, f((son * i) / 60));
      if (S.r1 === S.r2) en = Math.max(en, 100 * S.c);
      en *= 1.12;
      const D = G.duzlem({ W, H: Math.round(boy(W, 300) * 0.8), x: [-8, 62], y: [-en * 0.08, en], xad: 't', yad: 'y', xadim: 10, yadim: guzel(en) });
      if (S.r1 === S.r2) D.cizgi([[0, 100 * S.c], [62, 100 * S.c]], 'ayk').yazi(62, 100 * S.c, `denge ${say(100 * S.c)} g`, 'ayk', -4, S.y0 > 100 * S.c ? 16 : S.c ? 16 : -8, 'end');
      D.egri(f, 'ana', [0, son]).nokta(Math.min(t, son), h.bitti ? 0 : h.y, 'ok');
      return D.svg('Zamana göre tuz miktarı');
    });
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    const oyn = G.dugme(r2, 'Oynat', () => (saat ? dur() : basla()), 'primary');
    G.dugme(r2, 'Başa al', () => (dur(), (t = 0), kt.set(0), ciz()));
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kt = G.kaydir(r, 't =', { min: 0, max: SON, step: 0.5, val: t, yaz: (v) => say(v) + ' dk' }, (v) => (dur(), (t = v), ciz()));
    const ayar = (a) => (v) => ((S[a] = v), ciz());
    G.kaydir(r, 'Giren derişim c₁ =', { min: 0, max: 4, step: 0.5, val: S.c, yaz: (v) => say(v) + ' g/L' }, ayar('c'));
    G.kaydir(r, 'Giren debi r₁ =', { min: 1, max: 5, val: S.r1, yaz: (v) => v + ' L/dk' }, ayar('r1'));
    G.kaydir(r, 'Çıkan debi r₂ =', { min: 1, max: 5, val: S.r2, yaz: (v) => v + ' L/dk' }, ayar('r2'));
    G.kaydir(r, 'Baştaki tuz y₀ =', { min: 0, max: 400, step: 20, val: S.y0, yaz: (v) => v + ' g' }, ayar('y0'));
    function dur() {
      clearInterval(saat);
      saat = 0;
      oyn.textContent = 'Oynat';
    }
    function basla() {
      const az = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (t >= SON) t = 0;
      oyn.textContent = 'Duraklat';
      saat = setInterval(() => {
        t = Math.min(SON, t + (az ? 10 : 0.5));
        kt.set(t);
        if (t >= SON || !host.isConnected) dur();
        ciz(true);
      }, az ? 900 : 90);
    }
    function ciz(oto) {
      tank();
      graf();
      ac.setAttribute('aria-live', oto && saat ? 'off' : 'polite');
      const h = hal();
      const es = S.r1 === S.r2;
      const V1 = es ? '100' : `100${S.r1 > S.r2 ? '+' : '-'}${Math.abs(S.r1 - S.r2) === 1 ? '' : Math.abs(S.r1 - S.r2)}t`;
      const net = h.gir - h.cik;
      let m = `<p>Model:</p>${matd(`\\frac{dy}{dt}=${S.r1}\\cdot${tn(S.c)}-${S.r2}\\cdot\\frac{y}{${V1}}`)}`;
      if (h.bitti) m += `<p class="gr-hukum kotu">Tank boşaldı</p><p>Dakikada ${S.r2 - S.r1} litre eksiliyor, 100 litre ${say(bos(), 1)} dakikada bitti. Model bu andan sonra geçmez, çünkü ${mat('V=0')} paydaya gelir.</p>`;
      else {
        m += `<p>${mat(`t=${tn(t)}`)} dk: tankta <b>${say(h.y, 1)} g</b> tuz, <b>${say(h.H, 0)} L</b> su var. Derişim ${mat(`\\frac yV\\approx${tn(h.d)}`)} g/L.</p>`;
        m += `<p class="gr-hukum ${Math.abs(net) < 0.05 ? 'ara' : net > 0 ? 'ok' : 'kotu'}">${Math.abs(net) < 0.05 ? 'Dengede: giren = çıkan' : net > 0 ? 'Tuz artıyor' : 'Tuz azalıyor'}</p>`;
        m += `<p>Giren ${say(h.gir, 1)}, çıkan ${say(h.cik, 1)}, net ${mat(`${tn(net, 1)}`)} g/dk. ${net > 0.05 ? 'Tuz arttıkça çıkan suyun derişimi de artar. Kırmızı ok kalınlaşır, artış yavaşlar.' : net < -0.05 ? 'Tankın derişimi yüksek olduğu için çıkan tuz girenden çok.' : ''}</p>`;
      }
      m += es
        ? `<p class="gr-not">Debiler eşit, hacim sabit: denklem ${mat('y^{\\prime}=a-b\\,y')} kalıbında. Denge, tankın giren suyla aynı derişime gelmesidir: ${mat(`100\\cdot${tn(S.c)}=${tn(100 * S.c)}`)} g. ${mat('y_0')} dengeyi değiştirmez.</p>`
        : `<p class="gr-not">Debiler farklı, hacim ${mat(`V=${V1}`)}. ${mat('y')}’nin katsayısı artık ${mat('t')}’ye bağlı. Denklem yine lineer, ama ayrılmaz${S.c === 0 ? ' (burada ' + mat('c_1=0') + ' olduğu için ayrılır da)' : ''}.</p>`;
      ac.innerHTML = m;
    }
    ciz();
  };
})();

/* Konu 12 arayüzleri: dikAile, yorungeOynat, egikAci, kutupPsi, adimSec
   Bir aile yön alanıyla verilir: yon(x, y) = [dx, dy]. Dik (eğik) aile aynı alanın 90° (α) döndürülmüşüdür. */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, mat, matd } = G;
  const { sin, cos, tan, log, exp, sqrt, abs, hypot, atan2, PI } = Math;
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));
  const tv = (v, d = 2) => say(v, d).replace('−', '-').replace(',', '{,}'); // KaTeX için ondalık
  const der = (r) => (r * 180) / PI;

  // ---------------------------------------------------------------- yön alanında eğri izleme (Runge-Kutta 4)
  const don = (yon, a) => {
    const c = abs(a - PI / 2) < 1e-9 ? 0 : cos(a);
    const s = sin(a);
    return (x, y) => {
      const [u, v] = yon(x, y);
      return [u * c - v * s, u * s + v * c];
    };
  };
  function iz(yon, p, [a, b, c, d], tekil, ds = 0.03) {
    const birim = (x, y, o) => {
      let [u, v] = yon(x, y);
      const n = hypot(u, v);
      if (!isFinite(n) || n < 1e-9) return null;
      u /= n;
      v /= n;
      return o && u * o[0] + v * o[1] < 0 ? [-u, -v] : [u, v];
    };
    const Y = [];
    for (const yn of [1, -1]) {
      let [x, y] = p;
      const L = [[x, y]];
      let t = birim(x, y);
      if (!t) return L;
      t = [t[0] * yn, t[1] * yn];
      for (let i = 0; i < 1600; i++) {
        const k1 = birim(x, y, t);
        const k2 = k1 && birim(x + (ds / 2) * k1[0], y + (ds / 2) * k1[1], k1);
        const k3 = k2 && birim(x + (ds / 2) * k2[0], y + (ds / 2) * k2[1], k1);
        const k4 = k3 && birim(x + ds * k3[0], y + ds * k3[1], k1);
        if (!k4) break;
        x += (ds * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0])) / 6;
        y += (ds * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])) / 6;
        t = k1;
        L.push([x, y]);
        if (x < a || x > b || y < c || y > d) break;
        const q = tekil.find((r) => hypot(x - r[0], y - r[1]) < 0.07);
        if (q) {
          L.push(q);
          break;
        }
        if (i > 12 && hypot(x - p[0], y - p[1]) < ds * 0.75) {
          L.push(p);
          return L;
        }
      }
      Y.push(L);
    }
    return Y[1].reverse().concat(Y[0].slice(1));
  }
  // Kutuyu seyrek dolduran eğriler: ızgara noktası var olan bir eğriye yakınsa atlanır
  function doldur(yon, A, ara) {
    const [a, b, c, d] = A.kut;
    const L = [];
    const hepsi = [];
    const nx = Math.round((b - a) / 0.42);
    const ny = Math.round((d - c) / 0.42);
    const S = [];
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) S.push([a + ((i + 0.31) / (nx + 1)) * (b - a), c + ((j + 0.37) / (ny + 1)) * (d - c)]);
    S.sort((p, q) => abs(hypot(p[0], p[1]) - 1.6) - abs(hypot(q[0], q[1]) - 1.6));
    for (const p of S) {
      if (A.uy && !A.uy(p[0], p[1])) continue;
      if (hepsi.some((q) => hypot(q[0] - p[0], q[1] - p[1]) < ara)) continue;
      const Y = iz(yon, p, A.kut, A.tekil);
      L.push(Y);
      Y.forEach((q, i) => i % 4 === 0 && hepsi.push(q));
    }
    return L;
  }
  const H = (W, k) => Math.round(34 + ((W - 36) * (k[3] - k[2])) / (k[1] - k[0])); // eş ölçekli yükseklik
  const duz = (W, A) => G.duzlem({ W, H: H(W, A.kut), x: [A.kut[0], A.kut[1]], y: [A.kut[2], A.kut[3]], xadim: 1, yadim: 1 });
  const bir = ([u, v]) => {
    const n = hypot(u, v);
    return n < 1e-9 || !isFinite(n) ? null : [u / n, v / n];
  };
  // (x, y)'de u yönünden başlayan dik açı işareti; r düzlem birimi
  const dikIsaret = (D, x, y, [u, v], r) => D.cizgi([[x + u * r, y + v * r], [x + (u - v) * r, y + (v + u) * r], [x - v * r, y + u * r]], 'k12-dik');
  const yay = (D, x, y, r, b0, b1, cls) => {
    const L = [];
    for (let i = 0; i <= 30; i++) {
      const t = b0 + ((b1 - b0) * i) / 30;
      L.push([x + r * cos(t), y + r * sin(t)]);
    }
    D.cizgi(L, cls);
  };

  // ---------------------------------------------------------------- aileler
  // m: ailenin eğimi (tex), g: dik yörünge denkleminin sağ tarafı, s: çözüm, c(x,y) ve C(x,y): sabitler
  const kare = [-3, 3, -2.5, 2.5];
  const AI = {
    cember: { ad: 'x² + y² = c²', a: 'x^2+y^2=c^2', m: '-\\frac{x}{y}', g: '\\frac{y}{x}', s: 'y=Cx', yon: (x, y) => [y, -x], kut: kare, tekil: [[0, 0]], p: [1.5, 1], not: 'Dik yörüngeler merkezden geçen doğrular: çemberin teğeti yarıçapa diktir.' },
    par: { ad: 'y² = cx', a: 'y^2=cx', m: '\\frac{y}{2x}', g: '-\\frac{2x}{y}', s: 'x^2+\\frac{y^2}{2}=C', yon: (x, y) => [2 * x, y], kut: kare, tekil: [[0, 0]], p: [1, 1.4], C: (x, y) => x * x + (y * y) / 2, not: 'Dik yörüngeler elips. Parabol dikleştikçe elips yataylaşıyor.' },
    cem2: { ad: 'x² + y² = 2cx', a: 'x^2+y^2=2cx', m: '\\frac{y^2-x^2}{2xy}', g: '\\frac{2xy}{x^2-y^2}', s: 'x^2+y^2=Cy', yon: (x, y) => [2 * x * y, y * y - x * x], kut: kare, tekil: [[0, 0]], p: [1.4, 1], C: (x, y) => (x * x + y * y) / y, not: 'Merkezler x ekseninden y eksenine geçti.' },
    ln: { ad: 'y = c ln x', a: 'y=c\\ln x', m: '\\frac{y}{x\\ln x}', g: '-\\frac{x\\ln x}{y}', s: '2y^2+2x^2\\ln x-x^2=C', yon: (x, y) => [x * log(x), y], kut: [0, 4.8, -2, 2], uy: (x) => x > 0.03, tekil: [[1, 0], [0, 0]], p: [2.2, 1.2], C: (x, y) => 2 * y * y + 2 * x * x * log(x) - x * x, not: 'x = 1 doğrusu üzerinde ailenin teğeti düşeydir, orada dik yörünge yataydır.' },
    f25: { ad: 'y = c·eˣ/x  (2025–2026 finali)', a: 'y=c\\frac{e^x}{x}', m: '\\frac{y(x-1)}{x}', g: '-\\frac{x}{y(x-1)}', s: '\\frac{y^2}{2}+x+\\ln|x-1|=C', yon: (x, y) => [x, y * (x - 1)], kut: [-2.2, 3.8, -2.5, 2.5], tekil: [[0, 0]], p: [2, 1.4], C: (x, y) => (y * y) / 2 + x + log(abs(x - 1)), not: 'x = 1 üzerinde ailenin bütün eğrileri yatay. Bu yüzden x = 1 doğrusu da dik yörüngedir.' },
    b25: { ad: 'cy² = x² − 1  (2025 bahar finali)', a: 'cy^2=x^2-1', m: '\\frac{xy}{x^2-1}', g: '-\\frac{x^2-1}{xy}', s: 'x^2+y^2-2\\ln|x|=C', yon: (x, y) => [x * x - 1, x * y], kut: kare, tekil: [[1, 0], [-1, 0]], p: [1.6, 1.2], C: (x, y) => x * x + y * y - 2 * log(abs(x)), not: 'x = 0 üzerinde aile yatay: y ekseni de dik yörüngedir.' },
    b24: { ad: 'cx² + y² = 1  (2024 bahar vizesi)', a: 'cx^2+y^2=1', m: '\\frac{y^2-1}{xy}', g: '-\\frac{xy}{y^2-1}', s: 'x^2+y^2-2\\ln|y|=C', yon: (x, y) => [x * y, y * y - 1], kut: kare, tekil: [[0, 1], [0, -1]], p: [1.2, 1.6], C: (x, y) => x * x + y * y - 2 * log(abs(y)), not: 'y = 0 üzerinde aile düşey: x ekseni de dik yörüngedir.' },
    f24: { ad: 'y = x − 1 + c·e⁻ˣ  (12.01.2024 finali)', a: 'y=x-1+ce^{-x}', m: 'x-y', g: '\\frac{1}{y-x}', s: 'x=y-1+Ce^{-y}', yon: (x, y) => [1, x - y], kut: kare, tekil: [], p: [1, 0.5], C: (x, y) => (x - y + 1) * exp(y), not: 'İki aile y = x doğrusuna göre birbirinin aynası.' },
    f23: { ad: 'y = c·tan x  (2023 finali)', a: 'y=c\\tan x', m: '\\frac{y}{\\sin x\\cos x}', g: '-\\frac{\\sin x\\cos x}{y}', s: 'y^2+\\sin^2x=C', yon: (x, y) => [sin(x) * cos(x), y], kut: kare, tekil: [[0, 0], [PI / 2, 0], [-PI / 2, 0]], p: [0.8, 1], C: (x, y) => y * y + sin(x) ** 2, not: 'Küçük C için kapalı eğriler, C > 1 için dalgalı çizgiler.' },
    f18: { ad: 'x² + 2y² − y = c  (2018 finali)', a: 'x^2+2y^2-y=c', m: '-\\frac{2x}{4y-1}', g: '\\frac{4y-1}{2x}', s: '4y-1=Cx^2', yon: (x, y) => [1 - 4 * y, 2 * x], kut: kare, tekil: [[0, 0.25]], p: [1, 1.4], C: (x, y) => (4 * y - 1) / (x * x), not: 'Bütün paraboller elipslerin merkezinden, (0; 1/4) noktasından geçiyor.' },
    v18: { ad: 'sin y = cx  (2018 vizesi)', a: '\\sin y=cx', m: '\\frac{\\tan y}{x}', g: '-\\frac{x}{\\tan y}', s: '\\frac{x^2}{2}=\\ln|\\cos y|+C', yon: (x, y) => [x * cos(y), sin(y)], kut: kare, tekil: [[0, 0]], p: [1.2, 0.8], C: (x, y) => (x * x) / 2 - log(abs(cos(y))), not: 'y = ±π/2 doğruları da dik yörüngedir: aile orada düşey.' },
    y15: { ad: 'y = x² − cx  (2015 yaz okulu)', a: 'y=x^2-cx', m: '\\frac{x^2+y}{x}', g: '-\\frac{x}{x^2+y}', s: 'x^2=\\frac12-y+Ce^{-2y}', yon: (x, y) => [x, x * x + y], kut: kare, tekil: [[0, 0]], p: [1.3, 0.7], C: (x, y) => (x * x + y - 0.5) * exp(2 * y), not: 'Dönüşümden sonra x(y) için Bernoulli denklemi çıkıyor.' },
    o3: { ad: 'y² − x² = cx  (Örnek Sorular 3)', a: 'y^2-x^2=cx', m: '\\frac{x^2+y^2}{2xy}', g: '-\\frac{2xy}{x^2+y^2}', s: '3x^2y+y^3=C', yon: (x, y) => [2 * x * y, x * x + y * y], kut: kare, tekil: [[0, 0]], p: [1, 1.2], C: (x, y) => 3 * x * x * y + y ** 3, not: 'Eksenlerde (y = 0 ve x = 0) aile düşey, dik yörünge yatay.' },
    vk: { ad: 'x² − xy + y² = c²  (Karışık Sorular)', a: 'x^2-xy+y^2=c^2', m: '\\frac{y-2x}{2y-x}', g: '\\frac{x-2y}{y-2x}', s: '\\frac{y-x}{(y+x)^3}=C', yon: (x, y) => [2 * y - x, y - 2 * x], kut: kare, tekil: [[0, 0]], p: [1.5, 0.5], C: (x, y) => (y - x) / (y + x) ** 3, not: 'y = x ve y = −x elipslerin eksenleri, ikisi de dik yörünge.' },
  };
  const CIZ = new Map(); // aile -> hazır çizgiler
  const hazir = (k, a) => {
    const n = k + a.toFixed(3);
    if (!CIZ.has(n)) CIZ.set(n, doldur(a ? don(AI[k].yon, a) : AI[k].yon, AI[k], a ? 0.5 : 0.42));
    return CIZ.get(n);
  };
  const egim = (u) => (abs(u[0]) < 1e-9 ? null : abs(u[1]) < 1e-9 ? 0 : u[1] / u[0]);
  const mYaz = (m) => (m === null ? '\\ \\text{yok (düşey)}' : (abs(m * 100 - Math.round(m * 100)) < 1e-7 ? '=' : '\\approx') + tv(m));
  const kis = (v, a, b) => Math.min(b, Math.max(a, Math.round(v * 10) / 10));

  // ---------------------------------------------------------------- 1) aile ve dik yörüngeleri
  V.reg.dikAile = function (host) {
    const c = G.kart(host, 'Aile seç, noktayı oynat: eğimler çarpılınca −1');
    let k = 'par';
    let adim = '3';
    let [x0, y0] = AI[k].p;
    const ust = el('div', 'k1-ust k12-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Eğri ailesi seç');
    Object.entries(AI).filter(([, o]) => o.ad).forEach(([q, o], i) => s.append(new Option(`${i + 1}. ${o.ad}`, q)));
    s.value = k;
    ust.append(s);
    c.append(ust);
    G.secim(c, 'Çözüm adımı', [['1', '1. Verilen aile'], ['2', '2. Eğimi 90° çevir'], ['3', '3. Dik yörüngeler']], adim, (v) => ((adim = v), ciz()));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const A = () => AI[k];
    const sahne = G.sahne(sol, (W) => {
      const D = duz(W, A());
      const kk = A().kut;
      hazir(k, 0).forEach((L) => D.cizgi(L, 'k12-aile'));
      if (adim === '2') {
        const F = A().yon;
        for (let x = Math.ceil(kk[0] * 2) / 2 + 0.25; x < kk[1]; x += 0.5)
          for (let y = kk[2] + 0.25; y < kk[3]; y += 0.5) {
            const u = bir(F(x, y));
            if (u) D.cizgi([[x + u[1] * 0.15, y - u[0] * 0.15], [x - u[1] * 0.15, y + u[0] * 0.15]], 'k12-tik');
          }
      }
      if (adim === '3') hazir(k, PI / 2).forEach((L) => D.cizgi(L, 'k12-yor'));
      const u = bir(A().yon(x0, y0));
      if (u) {
        D.cizgi(iz(A().yon, [x0, y0], kk, A().tekil), 'k12-f');
        if (adim === '3') D.cizgi(iz(don(A().yon, PI / 2), [x0, y0], kk, A().tekil), 'k12-g');
        const r = 0.75;
        if (adim !== '3') D.cizgi([[x0 - u[0] * r, y0 - u[1] * r], [x0 + u[0] * r, y0 + u[1] * r]], 'k12-t1');
        if (adim === '2') D.cizgi([[x0 + u[1] * r, y0 - u[0] * r], [x0 - u[1] * r, y0 + u[0] * r]], 'k12-t2');
        if (adim !== '1') dikIsaret(D, x0, y0, u, 0.24);
      }
      D.nokta(x0, y0, u ? '' : 'kotu');
      return D.svg(`${A().ad} ailesi${adim === '3' ? ' ve dik yörüngeleri' : ''}, seçilen nokta (${say(x0)}; ${say(y0)})`);
    }, (px, py, W) => {
      const D = duz(W, A());
      ata(D.tx(px), D.ty(py));
      ciz();
    });
    const lej = el('div', 'viz-legend', '<span><i class="sw k12-lf"></i>verilen aile</span><span><i class="sw k12-lg"></i>dik yörünge</span>');
    sol.append(lej);
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kx = G.kaydir(r, 'x₀ =', { min: -2.9, max: 2.9, step: 0.1, val: x0 }, (v) => ((x0 = v), ciz()));
    const ky = G.kaydir(r, 'y₀ =', { min: -2.4, max: 2.4, step: 0.1, val: y0 }, (v) => ((y0 = v), ciz()));
    function ata(x, y) {
      const q = A().kut;
      x0 = kis(x, q[0] + 0.1, q[1] - 0.1);
      y0 = kis(y, q[2] + 0.1, q[3] - 0.1);
      kx.set(x0);
      ky.set(y0);
    }
    s.onchange = () => {
      k = s.value;
      const q = A().kut;
      [[kx, 0], [ky, 2]].forEach(([o, i]) => {
        const e = o.el.querySelector('input');
        e.min = (q[i] + 0.1).toFixed(1);
        e.max = (q[i + 1] - 0.1).toFixed(1);
      });
      ata(...A().p);
      ciz();
    };
    function ciz() {
      sahne();
      const o = A();
      const u = bir(o.yon(x0, y0));
      let h = `<p>Aile: ${mat(o.a)}. Sabit yok edilince:</p>${matd("y'=" + o.m)}`;
      if (!u) {
        ac.innerHTML = h + `<p class="gr-hukum kotu">Bu noktada tek bir eğim yok</p><p>${mat("y'")} burada ${mat('\\frac00')} oluyor: aileden birden çok eğri geçiyor ya da hiç geçmiyor. Diklik yalnız öteki noktalarda söylenir.</p>`;
        return;
      }
      const m1 = egim(u);
      const m2 = egim([-u[1], u[0]]);
      h += `<p>${mat(`(${tv(x0)};\\,${tv(y0)})`)} noktasında mavi eğrinin eğimi: ${mat('m_1' + mYaz(m1))}</p>`;
      if (adim === '1') h += `<p class="gr-not">Mor kısa çizgi teğet. Noktayı oynat: eğim yalnız yere bağlı, ${mat('c')} değerini bilmek gerekmiyor. Sabiti bunun için yok ettik.</p>`;
      else {
        h += `<p>Tersini al, işaretini değiştir:</p>${matd("y'=" + o.g)}<p>Turuncu eğim: ${mat('m_2' + mYaz(m2))}</p>`;
        if (m1 === null) h += `<p class="gr-hukum ara">Aile düşey, dik yörünge yatay</p><p>${mat('m_1')} tanımsız olduğu için çarpım yazılamaz, ama açı yine 90°.</p>`;
        else if (m2 === null) h += `<p class="gr-hukum ara">Aile yatay, dik yörünge düşey</p><p>${mat('m_1=0')} iken ${mat('-\\frac{1}{m_1}')} yazılamaz. Bölerken kaybolan düşey doğrular böyle yerlerde aranır.</p>`;
        else h += `<p class="gr-hukum ok">${mat('m_1\\cdot m_2=-1')}: açı 90°</p>`;
        if (adim === '2') h += '<p class="gr-not">Her turuncu çizgicik, altındaki mavi eğriye dik. Yeni denklemi çözmek, bu çizgicikleri uç uca birleştiren eğrileri bulmaktır.</p>';
        else {
          h += `<p>Çözüm: ${mat(o.s)}</p>`;
          const C = o.C ? o.C(x0, y0) : x0 ? y0 / x0 : NaN;
          if (isFinite(C)) h += `<p>Bu noktadan geçen dik yörünge için ${mat(`C${abs(C * 100 - Math.round(C * 100)) < 1e-7 ? '=' : '\\approx'}${tv(C)}`)}.</p>`;
          h += `<p class="gr-not">${o.not}</p>`;
        }
      }
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 2) çözüm oynatıcısı
  // @f verilen aileye, @g aranan yörüngeye ait eğim. r: küçük şeklin hâli (1 aile, 2 çevrilen eğimler, 3 yörüngeler)
  const ren = (s) => s.replace(/@f\{([^@]*?)\}@/g, '\\textcolor{blue}{$1}').replace(/@g\{([^@]*?)\}@/g, '\\textcolor{orange}{$1}');
  AI.kard = { yon: (x, y) => { const r = hypot(x, y); const [c, s] = [x / r, y / r]; return [-s * c - s * (1 + c), -s * s + c * (1 + c)]; }, kut: kare, tekil: [[0, 0]] };
  const YO = [
    { ad: 'y² = cx, dik', k: 'par', L: [
      ['y^2=cx', 'Dik yörünge sorusu. Bir keyfi sabit var, bir türev yeter.', 'aile', 1],
      ["2yy'=c", 'Kapalı türev: \\((y^2)\'=2yy\'\\). Sabit gitmedi, henüz dönüşüm <b>yapılmaz</b>.', 'türev al', 1],
      ["2yy'=\\frac{y^2}{x}\\ \\Rightarrow\\ @f{y'=\\frac{y}{2x}}@", 'Aileden \\(c=\\frac{y^2}{x}\\) çekilip yazıldı. Ailenin diferansiyel denklemi budur.', 'sabiti yok et', 1],
      ["@g{y'=-\\frac{2x}{y}}@", 'Tersi alındı, işareti değişti. Artık \\(y\'\\) <b>aranan</b> eğrinin eğimi.', 'dönüştür', 2],
      ['\\int y\\,dy=-\\int2x\\,dx', 'Ayrılabilir. \\(y\\) sola, \\(x\\) sağa.', 'ayır', 2],
      ['x^2+\\frac{y^2}{2}=C', '\\(\\frac{y^2}{2}=-x^2+C\\) düzenlendi. Elipsler.', 'çöz', 3],
    ] },
    { ad: 'cy² = x² − 1, dik (2025 bahar finali)', k: 'b25', L: [
      ['cy^2=x^2-1', '2025 bahar finalinin 1. sorusu. Tek sabit.', 'aile', 1],
      ["2cyy'=2x\\ \\Rightarrow\\ cyy'=x", 'Kapalı türev alındı, 2 ile sadeleşti.', 'türev al', 1],
      ["\\frac{x^2-1}{y^2}\\,yy'=x\\ \\Rightarrow\\ @f{y'=\\frac{xy}{x^2-1}}@", 'Aileden \\(c=\\frac{x^2-1}{y^2}\\) yazıldı.', 'sabiti yok et', 1],
      ["@g{y'=-\\frac{x^2-1}{xy}}@", 'Tersi alındı, işareti değişti.', 'dönüştür', 2],
      ['\\int y\\,dy=-\\int\\Big(x-\\frac1x\\Big)dx', 'Ayrıldı. \\(\\frac{x^2-1}{x}=x-\\frac1x\\).', 'ayır', 2],
      ['\\frac{y^2}{2}=-\\frac{x^2}{2}+\\ln|x|+C_1', 'Her terim ayrı integrallendi.', 'integral', 2],
      ['x^2+y^2-2\\ln|x|=C', '2 ile çarpılıp toplandı. Ayrıca \\(x=0\\) doğrusu.', 'düzenle', 3],
    ] },
    { ad: 'y = x − 1 + ce⁻ˣ, dik (12.01.2024 finali)', k: 'f24', L: [
      ['y=x-1+ce^{-x}', '12.01.2024 finalinin 1. sorusu.', 'aile', 1],
      ["y'=1-ce^{-x}", 'Sabit duruyor.', 'türev al', 1],
      ["y'=1-(y-x+1)\\ \\Rightarrow\\ @f{y'=x-y}@", 'Aileden \\(ce^{-x}=y-x+1\\). Parantezin önündeki eksiye dikkat.', 'sabiti yok et', 1],
      ["@g{y'=\\frac{1}{y-x}}@", '\\(-\\frac{1}{x-y}=\\frac{1}{y-x}\\).', 'dönüştür', 2],
      ['\\frac{dx}{dy}+x=y', 'Ayrılmıyor, homojen değil. Tersi alınınca \\(x(y)\\) için <b>lineer</b>.', 'tersini al', 2],
      ['\\frac{d}{dy}\\big(x\\,e^{y}\\big)=y\\,e^{y}', 'İntegral çarpanı \\(\\mu=e^{y}\\) ile çarpıldı.', 'çarpan', 2],
      ['x\\,e^{y}=y\\,e^{y}-e^{y}+C', 'Sağda kısmi integral.', 'integral', 2],
      ['x=y-1+Ce^{-y}', '\\(e^y\\) ile bölündü. Ailenin \\(y=x\\) aynasındaki görüntüsü.', 'düzenle', 3],
    ] },
    { ad: 'x² + y² = c², 45° (2015 finali, 2023 vizesi)', k: 'cember', a: PI / 4, L: [
      ['x^2+y^2=c^2,\\qquad\\alpha=45^\\circ', 'Açı 90° değil: eğik yörünge. \\(\\tan45^\\circ=1\\).', 'aile', 1],
      ["2x+2yy'=0\\ \\Rightarrow\\ @f{m_f=-\\frac{x}{y}}@", 'Sabit türevle kendiliğinden gitti.', 'türev, sabit', 1],
      ['@g{m_g=\\frac{m_f+1}{1-m_f}}@=\\frac{-\\frac xy+1}{1+\\frac xy}', 'Eğik yörünge formülü: üstte artı, altta eksi. \\(m_f\\) eksi olduğu için altta artı görünüyor.', 'formül', 2],
      ["@g{y'=\\frac{y-x}{y+x}}@", 'Pay ve payda \\(y\\) ile çarpıldı. Homojen.', 'sadeleştir', 2],
      ['x\\frac{dv}{dx}=\\frac{v-1}{v+1}-v=-\\frac{v^2+1}{v+1}', '\\(y=vx\\), \\(y\'=v+x\\frac{dv}{dx}\\).', 'y = vx', 2],
      ['\\frac{v+1}{v^2+1}\\,dv=-\\frac{dx}{x}', 'Ayrıldı. Sol taraf iki kesre bölünür.', 'ayır', 2],
      ['\\tfrac12\\ln(v^2+1)+\\arctan v=-\\ln|x|+C_1', 'Arktanjantın içinde yalnız \\(v\\) var.', 'integral', 2],
      ['\\ln(x^2+y^2)+2\\arctan\\frac yx=C', '2 ile çarpıldı, \\(v=\\frac yx\\) yazıldı. Sarmallar.', 'geri dön', 3],
    ] },
    { ad: 'r = c(1 + cos θ), kutupsal dik', k: 'kard', L: [
      ['r=c\\,(1+\\cos\\theta)', '\\(r\\) ve \\(\\theta\\) var: kutupsal dönüşüm gerekecek.', 'aile', 1],
      ["r'=-c\\sin\\theta", 'Türev \\(\\theta\\)\'ya göre.', 'türev al', 1],
      ["@f{r'=-\\frac{r\\sin\\theta}{1+\\cos\\theta}}@", '\\(c=\\frac{r}{1+\\cos\\theta}\\) yazıldı.', 'sabiti yok et', 1],
      ["@g{r'=-\\frac{r^2}{r_1'}=\\frac{r(1+\\cos\\theta)}{\\sin\\theta}}@", 'Kutupsalda \\(-\\frac{1}{r\'}\\) değil \\(-\\frac{r^2}{r\'}\\). Bir \\(r\\) sadeleşti.', 'dönüştür', 2],
      ['\\frac{dr}{r}=\\frac{1+\\cos\\theta}{\\sin\\theta}\\,d\\theta=\\frac{\\sin\\theta}{1-\\cos\\theta}\\,d\\theta', 'Ayrıldı. Pay ve payda \\(1-\\cos\\theta\\) ile çarpıldı: artık pay, paydanın türevi.', 'ayır', 2],
      ['\\ln|r|=\\ln|1-\\cos\\theta|+\\ln|C|', 'İki tarafta da logaritma.', 'integral', 2],
      ['r=C\\,(1-\\cos\\theta)', 'Sola bakan kardioidler.', 'düzenle', 3],
    ] },
  ];
  V.reg.yorungeOynat = function (host) {
    const ust = el('div', 'k1-ust k12-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Soru seç');
    YO.forEach((d, j) => s.append(new Option(`${j + 1}. ${d.ad}`, j)));
    ust.append(s);
    host.append(ust);
    let resim = '';
    const P = new V.Player(host, {
      speed: 1,
      stageClass: 'k12-sayfa',
      legend: [['k12-lf', 'verilen aile'], ['k12-lg', 'aranan yörünge']],
      render(f, sure, O) {
        const D0 = YO[f.q];
        O.stage.innerHTML = `<div class="k12-iki"><div class="k12-satlar">${f.L.map(([t, , ad], j) => `<div class="k12-sat ${j === f.i ? 'on' : ''}"><span class="k12-no">${j + 1}. ${ad}</span><div class="k12-fo">${matd(ren(t))}</div></div>`).join('')}</div><div class="k12-mini">${mini(D0, f.L[f.i][3])}<p>${['', 'Verilen aile', D0.a ? 'Eğim 45° çevrildi' : 'Eğim 90° çevrildi', D0.a ? 'Eğik yörüngeler' : 'Dik yörüngeler'][f.L[f.i][3]]}</p></div></div>`;
        const son = O.stage.querySelector('.k12-satlar').lastElementChild;
        if (sure && son.animate) son.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: sure, easing: 'ease-out' });
      },
    });
    P.card.setAttribute('aria-label', 'Yörünge sorusu çözümü, adım adım. Sağ ve sol ok tuşları adımı değiştirir.');
    const SAK = {};
    function mini(o, hal) {
      const n = o.k + hal;
      if (SAK[n]) return SAK[n];
      const A = AI[o.k];
      const D = duz(260, A);
      const a = o.a || PI / 2;
      hazir(o.k, 0).forEach((L) => D.cizgi(L, 'k12-aile'));
      if (hal === 2) {
        const F = don(A.yon, a);
        for (let x = A.kut[0] + 0.3; x < A.kut[1]; x += 0.6) for (let y = A.kut[2] + 0.25; y < A.kut[3]; y += 0.6) {
          const u = bir(F(x, y));
          if (u) D.cizgi([[x - u[0] * 0.2, y - u[1] * 0.2], [x + u[0] * 0.2, y + u[1] * 0.2]], 'k12-tik');
        }
      }
      if (hal === 3) hazir(o.k, a).forEach((L) => D.cizgi(L, 'k12-yor'));
      return (SAK[n] = D.svg(['', 'Verilen aile', 'Çevrilen eğimler', 'Aile ve yörüngeleri'][hal]));
    }
    const yukle = () => {
      const q = +s.value;
      const D = YO[q];
      P.load(D.L.map((r, i) => ({ q, i, L: D.L.slice(0, i + 1), msg: `<b>${i + 1}. ${r[2]}.</b> ${met(r[1])}` })));
    };
    s.onchange = yukle;
    yukle();
  };

  // ---------------------------------------------------------------- 3) eğik yörünge: açı kaydırıcısı
  AI.xln = { a: 'y=x\\ln(cx)', m: '\\frac{y}{x}+1', yon: (x, y) => [x, x + y], kut: [0, 4.8, -2, 2], uy: (x) => x > 0.03, tekil: [[0, 0]], p: [2.2, 0.8] };
  AI.hip = { a: 'xy=c', m: '-\\frac{y}{x}', yon: (x, y) => [x, -y], kut: kare, tekil: [[0, 0]], p: [1.3, 1] };
  V.reg.egikAci = function (host) {
    const c = G.kart(host, 'Kesişme açısını değiştir: yeni eğim nasıl oluşuyor?');
    let k = 'cember';
    let alfa = 45;
    let [x0, y0] = AI[k].p;
    G.secim(c, 'Verilen aile', [['cember', 'x² + y² = c²'], ['xln', 'y = x ln(cx)'], ['hip', 'xy = c']], k, (v) => {
      k = v;
      const q = AI[k].kut;
      [[kx, 0], [ky, 2]].forEach(([o, i]) => {
        const e = o.el.querySelector('input');
        e.min = (q[i] + 0.1).toFixed(1);
        e.max = (q[i + 1] - 0.1).toFixed(1);
      });
      ata(...AI[k].p);
      ciz();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const sahne = G.sahne(sol, (W) => {
      const A = AI[k];
      const D = duz(W, A);
      hazir(k, 0).forEach((L) => D.cizgi(L, 'k12-aile'));
      const u = bir(A.yon(x0, y0));
      if (!u) return D.nokta(x0, y0, 'kotu').svg('Bu noktada eğim yok');
      const a = (alfa * PI) / 180;
      let b = atan2(u[1], u[0]);
      if (b < -1e-9) b += PI;
      if (b > PI - 1e-9) b -= PI;
      const F = don(A.yon, a);
      if (alfa) D.cizgi(iz(F, [x0, y0], A.kut, A.tekil), 'k12-g');
      D.cizgi(iz(A.yon, [x0, y0], A.kut, A.tekil), 'k12-f');
      const r = 1.15;
      const t = (q, cls) => D.cizgi([[x0 - r * cos(q), y0 - r * sin(q)], [x0 + r * cos(q), y0 + r * sin(q)]], cls);
      D.cizgi([[x0 - 0.2, y0], [x0 + 1.25, y0]], 'k12-yat');
      t(b, 'k12-t1');
      if (alfa) t(b + a, 'k12-t2');
      if (b > 0.02) yay(D, x0, y0, 0.45, 0, b, 'k12-yb');
      if (alfa) yay(D, x0, y0, 0.8, b, b + a, 'k12-dik');
      const yz = (q, rr, tx, cls) => D.yazi(x0 + rr * cos(q), y0 + rr * sin(q), tx, cls, 0, 5, 'middle');
      if (b > 0.3) yz(b / 2, 0.68, 'β', 'k12-mv');
      if (abs(alfa) > 14) yz(b + a / 2, 1.06, 'α', 'ayk');
      return D.nokta(x0, y0).svg(`${alfa} derecelik eğik yörünge`);
    }, (px, py, W) => {
      const D = duz(W, AI[k]);
      ata(D.tx(px), D.ty(py));
      ciz();
    });
    sol.append(el('div', 'viz-legend', '<span><i class="sw k12-lf"></i>verilen eğri ve teğeti</span><span><i class="sw k12-lg"></i>eğik yörünge ve teğeti</span>'));
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    G.kaydir(r, 'α =', { min: -90, max: 90, step: 5, val: alfa, yaz: (v) => say(v) + '°' }, (v) => ((alfa = v), ciz()));
    const kx = G.kaydir(r, 'x₀ =', { min: -2.9, max: 2.9, step: 0.1, val: x0 }, (v) => ((x0 = v), ciz()));
    const ky = G.kaydir(r, 'y₀ =', { min: -2.4, max: 2.4, step: 0.1, val: y0 }, (v) => ((y0 = v), ciz()));
    function ata(x, y) {
      const q = AI[k].kut;
      x0 = kis(x, q[0] + 0.1, q[1] - 0.1);
      y0 = kis(y, q[2] + 0.1, q[3] - 0.1);
      kx.set(x0);
      ky.set(y0);
    }
    function ciz() {
      sahne();
      const A = AI[k];
      const u = bir(A.yon(x0, y0));
      if (!u) return void (ac.innerHTML = `<p class="gr-hukum kotu">Orijinde tek bir eğim yok</p><p>Noktayı başka yere taşı.</p>`);
      const mf = egim(u);
      let b = der(atan2(u[1], u[0]));
      if (b < -1e-6) b += 180;
      if (b > 180 - 1e-6) b -= 180;
      let h = `<p>${mat('m_f=' + A.m)}, burada ${mat('m_f' + mYaz(mf))}. ${mat(`\\beta\\approx${tv(b, 0)}^\\circ`)}</p>`;
      const gm = b + alfa;
      const gn = ((gm % 180) + 180) % 180;
      h += `<p>Teğeti ${mat(`\\alpha=${alfa}^\\circ`)} çevir: ${mat(`\\gamma=\\beta+\\alpha\\approx${tv(gm, 0)}^\\circ`)}${abs(gn - gm) > 1 ? ` (aynı doğru: ${mat(tv(gn, 0) + '^\\circ')})` : ''}</p>`;
      const T = tan((alfa * PI) / 180);
      if (alfa === 0) h += `<p class="gr-hukum ara">Çevirme yok</p><p>${mat('\\tan0=0')} olduğundan ${mat('m_g=m_f')}. Ailenin kendisi çıkar.</p>`;
      else if (abs(alfa) === 90) {
        h += `<p class="gr-hukum ara">Dik yörünge</p><p>${mat('\\tan90^\\circ')} tanımsız, formül kullanılmaz. Yerine ${mat("m_g=-\\frac{1}{m_f}")} yazılır.</p>`;
        if (mf) h += matd(`m_g\\approx${tv(-1 / mf)}`);
      } else if (mf === null) h += `<p class="gr-hukum ara">Verilen eğri düşey</p><p>${mat('m_f')} yok, formüle sayı konamaz. Açıyla: ${mat(`m_g=\\tan(${tv(gn, 0)}^\\circ)\\approx${tv(-1 / T)}`)}.</p>`;
      else {
        const p = mf + T;
        const q = 1 - mf * T;
        const Ts = tv(T);
        h += matd(`m_g=\\frac{m_f+\\tan\\alpha}{1-m_f\\tan\\alpha}`) + matd(`=\\frac{${tv(mf)}${T < 0 ? '' : '+'}${Ts}}{1-(${tv(mf)})(${Ts})}=\\frac{${tv(p)}}{${tv(q)}}`);
        h += abs(q) < 1e-6
          ? `<p class="gr-hukum ara">Payda 0: eğik yörünge burada düşey</p>`
          : `<p class="gr-hukum ok">${mat(`m_g\\approx${tv(p / q)}`)}</p>`;
      }
      if (k === 'cember' && abs(alfa) !== 90 && alfa) {
        const kt = 2 * T;
        h += `<p>Bütün eğik yörüngeler: ${mat(`\\ln(x^2+y^2)${kt < 0 ? '-' : '+'}${abs(alfa) === 45 ? '2' : tv(abs(kt))}\\arctan\\frac yx=C`)}</p><p class="gr-not">α büyüdükçe sarmal daha az dolanır. 90°'de doğruya dönüşür.</p>`;
      }
      if (k === 'hip' && alfa === 45) h += `<p>Bütün eğik yörüngeler: ${mat('x^2-2xy-y^2=C')} (Ek 2).</p>`;
      if (alfa < 0) h += `<p class="gr-not">Eksi açı, saat yönünde çevirmektir. Sınavda yön söylenmezse artı alınır.</p>`;
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 4) kutupsal ψ açısı
  // f: r(θ), d: r'(θ), o: (r0, θ0)'dan geçen dik yörüngenin noktaları
  const tara = (a, b, f) => {
    const L = [];
    for (let i = 0; i <= 400; i++) {
      const t = a + ((b - a) * i) / 400;
      const q = f(t);
      if (isFinite(q) && q >= 0 && q < 12) L.push([q * cos(t), q * sin(t)]);
    }
    return L;
  };
  const KU = {
    kard: { ad: 'r = 1,5(1 + cos θ)', d: "r'=-\\frac{r\\sin\\theta}{1+\\cos\\theta}", f: (t) => 1.5 * (1 + cos(t)), df: (t) => -1.5 * sin(t), al: [0, 2 * PI], o: (r, t) => tara(0, 2 * PI, (q) => (r / (1 - cos(t))) * (1 - cos(q))), s: 'r=C(1-\\cos\\theta)', t0: 60, dy: 30 },
    sin: { ad: 'r = 2,5 sin θ', d: "r'=\\frac{r\\cos\\theta}{\\sin\\theta}", f: (t) => 2.5 * sin(t), df: (t) => 2.5 * cos(t), al: [0, PI], o: (r, t) => (abs(cos(t)) < 1e-6 ? [[0, 0], [0, 2.9]] : tara(cos(t) > 0 ? -PI / 2 : PI / 2, cos(t) > 0 ? PI / 2 : (3 * PI) / 2, (q) => (r / cos(t)) * cos(q))), s: 'r=C\\cos\\theta', t0: 40 },
    cem: { ad: 'r = 2 (çember)', d: "r'=0", f: () => 2, df: () => 0, al: [0, 2 * PI], o: (r, t) => [[0, 0], [5 * cos(t), 5 * sin(t)]], s: '\\theta=C', t0: 35 },
    sar: { ad: 'r = 0,5 e^(0,3θ)', d: "r'=0{,}3\\,r", f: (t) => 0.5 * exp(0.3 * t), df: (t) => 0.15 * exp(0.3 * t), al: [0, 2 * PI], o: (r, t) => tara(t - 0.65, t + 1.6, (q) => r * exp((-(q - t)) / 0.3)), s: 'r=Ce^{-\\theta/0{,}3}', t0: 100 },
  };
  V.reg.kutupPsi = function (host) {
    const c = G.kart(host, 'ψ açısı: ışın ile teğet arası');
    let k = 'kard';
    let t0 = KU[k].t0;
    let don2 = 'd';
    G.secim(c, 'Eğri', Object.entries(KU).map(([q, o]) => [q, o.ad]), k, (v) => {
      k = v;
      t0 = KU[k].t0;
      const e = kt.el.querySelector('input');
      e.max = Math.round(der(KU[k].al[1])) - 5;
      kt.set(t0);
      ciz();
    });
    c.append(el('br'));
    G.secim(c, 'Dönüşüm', [['d', 'Doğru: −r²/r′'], ['y', 'Nottaki hata: −1/r′']], don2, (v) => ((don2 = v), ciz()));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const kut = [-3.3, 3.3, -2.8, 2.8];
    const hes = () => {
      const o = KU[k];
      const t = (t0 * PI) / 180;
      const r = o.f(t);
      const d = o.df(t);
      const psi = abs(d) < 1e-9 ? PI / 2 : atan2(r, d); // 0..π
      const d2 = don2 === 'd' ? (-r * r) / d : -1 / d;
      const psi2 = abs(d) < 1e-9 ? 0 : atan2(r, d2);
      return { o, t, r, d, psi, d2, psi2 };
    };
    const sahne = G.sahne(sol, (W) => {
      const D = duz(W, { kut });
      const { o, t, r, psi, psi2, d } = hes();
      D.cizgi(tara(...o.al, o.f), 'k12-f');
      if (don2 === 'd') D.cizgi(o.o(r, t), 'k12-g');
      const [x, y] = [r * cos(t), r * sin(t)];
      D.cizgi([[0, 0], [x, y]], 'k12-isin');
      D.cizgi([[x, y], [x + 1.15 * cos(t), y + 1.15 * sin(t)]], 'k12-uz');
      const te = (a, cls) => D.cizgi([[x - 1.1 * cos(a), y - 1.1 * sin(a)], [x + 1.1 * cos(a), y + 1.1 * sin(a)]], cls);
      te(t + psi, 'k12-t1');
      te(t + psi2, don2 === 'd' ? 'k12-t2' : 'k12-yan');
      yay(D, x, y, 0.55, t, t + psi, 'k12-dik');
      D.yazi(x + 0.82 * cos(t + psi / 2), y + 0.82 * sin(t + psi / 2), 'ψ', 'ayk', 0, 5, 'middle');
      if (t > 0.35) {
        yay(D, 0, 0, 0.42, 0, t, 'k12-yb');
        D.yazi(0.68 * cos(t / 2), 0.68 * sin(t / 2), 'θ', 'k12-mv', 0, 5, 'middle');
      }
      return D.nokta(x, y).svg(`${o.ad} eğrisi, θ = ${t0} derece, ψ yaklaşık ${say(der(psi), 0)} derece${d ? '' : ', teğet ışına dik'}`);
    });
    sol.append(el('div', 'viz-legend', '<span><i class="sw k12-lf"></i>verilen eğri ve teğeti</span><span><i class="sw k12-lg"></i>dik yörünge</span><span><i class="sw k12-li"></i>ışın</span>'));
    const ac = G.canli();
    g.append(ac);
    const kr = el('div', 'gr-kaylar');
    sol.append(kr);
    const kt = G.kaydir(kr, 'θ =', { min: 5, max: 355, step: 5, val: t0, yaz: (v) => say(v) + '°' }, (v) => ((t0 = v), ciz()));
    function ciz() {
      sahne();
      const { o, r, d, psi, d2, psi2 } = hes();
      if (r < 0.02) return void (ac.innerHTML = `<p class="gr-hukum kotu">Eğri burada orijinden geçiyor</p><p>${mat('r=0')} iken ışın tanımsız, ${mat('\\psi')} konuşulamaz. ${mat('\\theta')} değerini değiştir.</p>`);
      let h = `<p>${mat(`r\\approx${tv(r)}`)}, \u2002 ${mat(o.d)}, \u2002 burada ${mat(`r'\\approx${tv(d)}`)}</p>`;
      if (abs(d) < 1e-9) {
        h += `<p class="gr-hukum ara">${mat("r'=0")}: teğet ışına dik, ${mat('\\psi=90^\\circ')}</p><p>${mat("\\frac{r}{r'}")} yazılamaz. Dik yörünge ışının kendisi yönündedir${k === 'cem' ? ', yani merkezden geçen doğru' : ''}. ${mat("r'=0")} teğetin yatay olduğu anlamına <b>gelmez</b>.</p>`;
        ac.innerHTML = h;
        return;
      }
      h += matd(`\\tan\\psi=\\frac{r}{r'}\\approx\\frac{${tv(r)}}{${tv(d)}}\\approx${tv(r / d)}\\ \\Rightarrow\\ \\psi\\approx${tv(der(psi), 0)}^\\circ`);
      const T2 = r / d2;
      let f = abs(der(psi - psi2)) % 180;
      f = Math.min(f, 180 - f);
      if (don2 === 'd') {
        h += matd(`r_2'=-\\frac{r^2}{r'}\\approx${tv(d2)},\\quad\\tan\\psi_2=\\frac{r}{r_2'}\\approx${tv(T2)}`);
        h += `<p class="gr-hukum ok">${mat('\\tan\\psi_1\\cdot\\tan\\psi_2=-1')}: açı 90°</p><p>Dik yörünge ailesi: ${mat(o.s)}</p>`;
      } else {
        h += matd(`r_2'=-\\frac{1}{r'}\\approx${tv(d2)},\\quad\\tan\\psi_2=\\frac{r}{r_2'}\\approx${tv(T2)}`);
        const iyi = abs(f - 90) < 0.5;
        h += `<p class="gr-hukum ${iyi ? 'ara' : 'kotu'}">Aradaki açı ≈ ${say(f, 0)}°${iyi ? '' : ', 90° değil'}</p><p>${iyi ? `Burada ${mat('r\\approx1')} olduğu için ${mat('r^2\\approx1')}: hata rastlantıyla görünmüyor. Açıyı değiştir.` : `Çarpım ${mat(`${tv(r / d)}\\cdot${T2 < 0 ? `(${tv(T2)})` : tv(T2)}\\approx${tv((r / d) * T2)}`)} çıktı, ${mat('-1')} değil. ${mat("r'")} eğim olmadığı için kartezyen kural burada çalışmaz, ${mat('r^2')} çarpanı gerekir.`}</p>`;
      }
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 5) iki kararı ver
  // s: [tex, 'dogru' | açıklama]; tur: doğru tür; ok: kabul edilen öteki türler ve notu
  const TUR = [['ayr', 'Ayrılabilir'], ['hom', 'Homojen (y = vx)'], ['lin', "x'e göre lineer"], ['ber', "x'e göre Bernoulli"]];
  const IS = 'Yalnız işaret değişmiş. Tersini de almak gerekir.';
  const TE = 'Yalnız tersi alınmış. İşaret de değişmeli: çarpım \\(+1\\) değil \\(-1\\) olmalı.';
  const AS = [
    { a: 'y=c\\frac{e^x}{x}', k: '2025–2026 finali', m: "y'=\\frac{y(x-1)}{x}", s: [["y'=\\frac{x}{y(x-1)}", TE], ["y'=-\\frac{x}{y(x-1)}", 0], ["y'=-\\frac{y(x-1)}{x}", IS]], tur: 'ayr', nt: '\\(y\\,dy=-\\frac{x}{x-1}\\,dx\\).', son: '\\frac{y^2}{2}+x+\\ln|x-1|=C' },
    { a: 'cy^2=x^2-1', k: '2025 bahar finali', m: "y'=\\frac{xy}{x^2-1}", s: [["y'=-\\frac{x^2-1}{xy}", 0], ["y'=-\\frac{xy}{x^2-1}", IS], ["y'=\\frac{x^2-1}{xy}", TE]], tur: 'ayr', nt: '\\(y\\,dy=-\\left(x-\\frac1x\\right)dx\\).', son: 'x^2+y^2-2\\ln|x|=C' },
    { a: 'y=x-1+ce^{-x}', k: '12.01.2024 finali', m: "y'=x-y", s: [["y'=y-x", IS], ["y'=\\frac{1}{x-y}", TE], ["y'=\\frac{1}{y-x}", 0]], tur: 'lin', nt: 'Ayrılmaz. Tersini al: \\(\\frac{dx}{dy}=y-x\\), yani \\(\\frac{dx}{dy}+x=y\\).', son: 'x=y-1+Ce^{-y}' },
    { a: 'x^2+2y^2-y=c', k: '2018 finali', m: "y'=-\\frac{2x}{4y-1}", s: [["y'=\\frac{2x}{4y-1}", IS], ["y'=\\frac{4y-1}{2x}", 0], ["y'=-\\frac{4y-1}{2x}", TE]], tur: 'ayr', nt: '\\(\\frac{dy}{4y-1}=\\frac{dx}{2x}\\).', son: '4y-1=Cx^2' },
    { a: 'x^2+y^2=c^2,\\ \\ \\alpha=45^\\circ', k: '2015 finali', m: 'm_f=-\\frac{x}{y}', egik: 1, s: [["y'=\\frac{y}{x}", 'Bu dik yörünge. Açı \\(45^\\circ\\), eğik yörünge formülü gerekir.'], ["y'=\\frac{x+y}{x-y}", 'Formülde artı ile eksi yer değiştirmiş: bu \\(-45^\\circ\\) içindir. Doğrusu üstte \\(m_f+1\\), altta \\(1-m_f\\).'], ["y'=\\frac{y-x}{y+x}", 0]], tur: 'hom', nt: 'Bütün terimler birinci dereceden.', son: '\\ln(x^2+y^2)+2\\arctan\\frac yx=C' },
    { a: 'y=x^2-cx', k: '2015 yaz okulu vizesi', m: "y'=\\frac{x^2+y}{x}", s: [["y'=-\\frac{x}{x^2+y}", 0], ["y'=-\\frac{x^2+y}{x}", IS], ["y'=\\frac{x}{x^2+y}", TE]], tur: 'ber', nt: '\\(x^2\\) ikinci, \\(y\\) birinci dereceden: homojen değil. Tersini al: \\(\\frac{dx}{dy}+x=-y\\,x^{-1}\\).', son: 'x^2=\\frac12-y+Ce^{-2y}' },
    { a: 'r=c(1+\\cos\\theta)', k: 'ders notu', m: "r'=-\\frac{r\\sin\\theta}{1+\\cos\\theta}", kutup: 1, s: [["r'=\\frac{1+\\cos\\theta}{r\\sin\\theta}", 'Bu \\(-\\frac{1}{r\'}\\) dönüşümü. Kutupsalda \\(r\'\\) eğim değildir, \\(-\\frac{r^2}{r\'}\\) kullanılır.'], ["r'=\\frac{r(1+\\cos\\theta)}{\\sin\\theta}", 0], ["r'=\\frac{r\\sin\\theta}{1+\\cos\\theta}", IS]], tur: 'ayr', nt: '\\(\\frac{dr}{r}=\\frac{1+\\cos\\theta}{\\sin\\theta}\\,d\\theta\\).', son: 'r=C(1-\\cos\\theta)' },
    { a: 'x^2-xy+y^2=c^2', k: 'Karışık Sorular', m: "y'=\\frac{y-2x}{2y-x}", s: [["y'=\\frac{2y-x}{y-2x}", TE], ["y'=\\frac{x-2y}{y-2x}", 0], ["y'=\\frac{2x-y}{2y-x}", IS]], tur: 'hom', nt: 'Bütün terimler birinci dereceden, ayrılmıyor.', son: '\\frac{y-x}{(y+x)^3}=C' },
  ];
  V.reg.adimSec = function (host) {
    const c = G.kart(host, 'İki kararı kendin ver: dönüşüm ve tür');
    let i = 0;
    let adim = 0;
    let ver = null;
    const puan = new Set();
    const bas = el('div');
    const soru = el('div');
    c.append(bas, soru);
    const kutup = () => AS[i].kutup;
    function ciz(odak) {
      const D = AS[i];
      bas.innerHTML = `<p class="gr-not">Soru ${i + 1} / ${AS.length}, ${D.k}. İlk denemede doğru: ${puan.size}</p><p>Aile: ${mat(D.a)}</p><p>${D.egik ? 'Verilen ailenin eğimi' : 'Sabit yok edildi, ailenin denklemi'}: ${mat(D.m)}</p>${adim ? `<p>${D.egik ? 'Eğik' : 'Dik'} yörüngelerin denklemi: ${mat(D.s.find((q) => !q[1])[0])}</p>` : ''}`;
      soru.innerHTML = '';
      soru.append(el('p', 'k12-soru', adim ? 'Bu denklem hangi yolla çözülür?' : D.egik ? '45° ile kesen eğrilerin denklemi hangisi?' : 'Dik yörüngelerin denklemi hangisi?'));
      const r = el('div', 'k12-sec');
      const L = adim ? TUR.filter(([q]) => !kutup() || q === 'ayr' || q === 'hom').map(([q, t]) => [q, kutup() && q === 'hom' ? 'Homojen' : t, q === D.tur]) : D.s.map(([t, h], j) => [j, mat(t), !h]);
      L.forEach(([q, t, dg]) => {
        const b = G.dugme(r, t, () => {
          ver = q;
          if (dg) puan.add(i + '-' + adim);
          ciz(true);
        }, ver === null ? 'primary-soft' : dg ? 'dogru' : q === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      soru.append(r);
      const ac = G.canli();
      soru.append(ac);
      if (ver === null) return;
      const dg = L.find((q) => q[0] === ver)[2];
      let h = `<p class="gr-hukum ${dg ? 'ok' : 'kotu'}">${dg ? 'Doğru' : 'Değil'}</p>`;
      if (!adim) h += `<p>${dg ? (D.egik ? `${mat('m_g=\\frac{m_f+1}{1-m_f}')} formülünde pay ve payda ${mat('y')} ile çarpıldı.` : kutup() ? `${mat("-\\frac{r^2}{r'}")} alındı, bir ${mat('r')} sadeleşti.` : `Hem tersi alındı hem işareti değişti. Çarpım ${mat('-1')}.`) : met(D.s[ver][1])}</p>`;
      else h += `<p>${met(D.nt)}${dg ? '' : ` Doğrusu: <b>${TUR.find((q) => q[0] === D.tur)[1]}</b>.`}</p><p>Çözüm: ${mat(D.son)}</p>`;
      ac.innerHTML = h;
      const son = adim === 1;
      const b = G.dugme(soru, son ? (i === AS.length - 1 ? 'Baştan başla' : 'Sıradaki aile') : 'Sonraki karar: tür', () => {
        ver = null;
        if (son) {
          i = (i + 1) % AS.length;
          if (!i) puan.clear();
          adim = 0;
        } else adim = 1;
        ciz();
        soru.querySelector('.k12-sec button').focus({ preventScroll: true });
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    ciz();
  };
})();

/* Konu 13 arayüzleri: carpanKur, ikiEgri, zarf, yolSec, cozumOynat */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas, par } = G;
  const { abs, sqrt, exp, round, min, max, sin, cos, log } = Math;
  // "\( ... \)" parçalarını formüle çevir
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));
  const esit = (v) => (abs(v * 100 - round(v * 100)) < 1e-7 || tsay(v).includes('frac') ? '=' : '\\approx') + tsay(v);

  function acilir(ust, ad, liste, sec) {
    const r = el('div', 'k1-ust k13-ust');
    const s = el('select');
    s.setAttribute('aria-label', ad);
    liste.forEach((q, i) => s.append(new Option(q, i)));
    s.onchange = () => sec(+s.value);
    r.append(s);
    ust.append(r);
    return s;
  }

  // ---------------------------------------------------------------- 1) çarpan kurma
  // İfade: terim listesi [katsayı, {atom: üs}]. Atomların yazılışı:
  const AT = { x: 'x', y: 'y', S: '\\sin x', E: 'e^{2x}', K: '\\cos 3x' };
  const anahtar = (m) => Object.keys(AT).map((a) => a + (m[a] || 0)).join('');
  const topla = (...L) => {
    const h = new Map();
    L.flat().forEach(([k, m]) => {
      const a = anahtar(m);
      const o = h.get(a) || [0, m];
      h.set(a, [o[0] + k, m]);
    });
    return [...h.values()].filter(([k]) => k);
  };
  const carp = (A, B) => topla(A.flatMap(([k, m]) => B.map(([q, n]) => {
    const s = {};
    Object.keys(AT).forEach((a) => {
      const u = (m[a] || 0) + (n[a] || 0);
      if (u) s[a] = u;
    });
    return [k * q, s];
  })));
  const eksi = (A) => A.map(([k, m]) => [-k, m]);
  const ayni = (A, B) => !topla(A, eksi(B)).length;
  const kuv = (a, u) => (u === 1 ? AT[a] : a === 'E' ? `e^{${2 * u}x}` : a === 'S' ? `\\sin^{${u}}x` : a === 'K' ? `\\cos^{${u}}3x` : `${AT[a]}^{${u}}`);
  const mono = (m) => {
    const ust = Object.keys(AT).filter((a) => m[a] > 0).map((a) => kuv(a, m[a])).join('\\,');
    const alt = Object.keys(AT).filter((a) => m[a] < 0).map((a) => kuv(a, -m[a])).join('\\,');
    return alt ? `\\frac{${ust || 1}}{${alt}}` : ust;
  };
  const yazT = (A) => A.map(([k, m]) => terim(k, mono(m))).join(''); // işaretli
  const X = (k, m) => [[k, m]];
  const CK = [
    { ad: 'p² − 5p + 6 (ısınma)', u: X(-2, {}), v: X(-3, {}), t: [X(-2, {}), X(-3, {}), X(2, {}), X(3, {})], s: ['y=2x+C', 'y=3x+C'] },
    { ad: 'p² − y² (Soru 13.1)', u: X(-1, { y: 1 }), v: X(1, { y: 1 }), t: [X(1, { y: 1 }), X(-1, { y: 1 }), X(1, { x: 1 }), X(-1, { x: 1 })], s: ['y=Ce^{x}', 'y=Ce^{-x}'] },
    { ad: 'p² − (x + y)p + xy (Soru 13.2)', u: X(-1, { x: 1 }), v: X(-1, { y: 1 }), t: [X(1, { x: 1 }), X(-1, { x: 1 }), X(1, { y: 1 }), X(-1, { y: 1 })], s: ['y=\\frac{x^2}{2}+C', 'y=Ce^{x}'] },
    { ad: 'p² − 3xp + 2x²', u: X(-2, { x: 1 }), v: X(-1, { x: 1 }), t: [X(1, { x: 1 }), X(-1, { x: 1 }), X(2, { x: 1 }), X(-2, { x: 1 })], s: ['y=x^2+C', 'y=\\frac{x^2}{2}+C'] },
    { ad: 'p² − (2x + sin x)p + 2x sin x (Soru 13.16)', u: X(-2, { x: 1 }), v: X(-1, { S: 1 }), t: [X(2, { x: 1 }), X(-2, { x: 1 }), X(1, { S: 1 }), X(-1, { S: 1 })], s: ['y=x^2+C', 'y=-\\cos x+C'] },
    { ad: 'p² + (y/x − x/y)p − 1 (Soru 13.17)', u: X(1, { y: 1, x: -1 }), v: X(-1, { x: 1, y: -1 }), t: [X(1, { y: 1, x: -1 }), X(-1, { y: 1, x: -1 }), X(1, { x: 1, y: -1 }), X(-1, { x: 1, y: -1 })], s: ['xy=C', 'y^2-x^2=C'] },
    { ad: 'p² + (y cos 3x − xye²ˣ)p − xy²e²ˣcos 3x (Soru 13.18)', u: X(1, { y: 1, K: 1 }), v: X(-1, { x: 1, y: 1, E: 1 }), t: [X(1, { y: 1, K: 1 }), X(-1, { y: 1, K: 1 }), X(1, { x: 1, y: 1, E: 1 }), X(-1, { x: 1, y: 1, E: 1 })], s: ['\\ln|y|=-\\frac{\\sin 3x}{3}+C', '\\ln|y|=\\frac{x\\,e^{2x}}{2}-\\frac{e^{2x}}{4}+C'] },
  ];
  const pli = (A) => A.map(([k, m]) => terim(k, mono(m) ? 'p\\,' + mono(m) : 'p')).join(''); // p ile çarpılmış, p önde
  const ortaT = (A) => (A.length === 0 ? '' : A.length === 1 ? pli(A) : A.every(([k]) => k < 0) ? `-\\left(${bas(yazT(eksi(A)))}\\right)p` : `+\\left(${bas(yazT(A))}\\right)p`);
  V.reg.carpanKur = function (host) {
    const c = G.kart(host, 'Çarpanları kur: hangi iki ifade?');
    let q;
    let sec;
    acilir(c, 'Denklem seç', CK.map((t) => t.ad), (n) => al(n));
    const den = el('div', 'k13-den');
    const g = el('div', 'gr-iki');
    const sol = el('div');
    const satir = [0, 1].map((k) => {
      const r = el('div', 'k13-sec');
      r.setAttribute('role', 'group');
      r.setAttribute('aria-label', `${k + 1}. çarpanın ikinci terimi`);
      sol.append(el('p', 'k13-et', `${k + 1}. çarpanda ${mat('p')} yanına:`), r);
      return r;
    });
    const tablo = el('div', 'k13-tab');
    tablo.setAttribute('role', 'img');
    sol.append(tablo);
    const ac = G.canli();
    g.append(sol, ac);
    c.append(den, g);
    function al(n) {
      q = CK[n];
      q.B = topla(q.u, q.v);
      q.D = carp(q.u, q.v);
      sec = [null, null];
      ciz();
    }
    function ciz(odak) {
      den.innerHTML = mat(`p^2${ortaT(q.B)}${yazT(q.D)}=0`);
      satir.forEach((r, k) => {
        r.innerHTML = '';
        q.t.forEach((t, j) => {
          const b = G.dugme(r, mat(yazT(t)), () => {
            sec[k] = j;
            ciz([k, j]);
          }, sec[k] === j ? 'on' : '');
          b.setAttribute('aria-pressed', sec[k] === j);
        });
      });
      if (odak) satir[odak[0]].children[odak[1]].focus({ preventScroll: true });
      const [a, b] = sec.map((j) => (j === null ? null : q.t[j]));
      const h = (A, son) => (A ? mat(bas(son ? pli(A) : yazT(A))) : '<i>?</i>');
      const kutu = (cls, ic) => `<span class="${cls}">${ic}</span>`;
      tablo.setAttribute('aria-label', 'Çarpım tablosu: p kare, iki orta terim ve son terim');
      tablo.innerHTML = kutu('bos', '×') + kutu('bas', mat('p')) + kutu('bas', h(b)) + kutu('bas', mat('p')) + kutu('', mat('p^2')) + kutu('orta', h(b, 'p')) + kutu('bas', h(a)) + kutu('orta', h(a, 'p')) + kutu('son', a && b ? mat(bas(yazT(carp(a, b)))) : '<i>?</i>');
      if (!a || !b) {
        ac.innerHTML = met('<p>İki çarpan \\((p+u)(p+v)\\) biçiminde. \\(u\\) ve \\(v\\) için birer ifade seç.</p><p class="gr-not">Turuncu iki kutunun <b>toplamı</b> orta terimi, yeşil kutu son terimi vermeli. Önce son terime bak: hangi ikisinin çarpımı tutuyor?</p>');
        return;
      }
      const B = topla(a, b);
      const D = carp(a, b);
      const bo = ayni(B, q.B);
      const dogruSon = ayni(D, q.D);
      const rz = (iyi, et, el1, he) => `<li class="${iyi ? 'ok' : 'kotu'}"><b>${et}</b> ${mat(el1 || '0')} <span>${iyi ? 'tuttu' : 'hedef: ' + mat(he || '0')}</span></li>`;
      let t = `<p>${mat(`(p${yazT(a)})(p${yazT(b)})`)} açılınca:</p><ul class="k13-kar">${rz(bo, 'Orta terim', bas(ortaT(B)), bas(ortaT(q.B)))}${rz(dogruSon, 'Son terim', bas(yazT(D)), bas(yazT(q.D)))}</ul>`;
      if (bo && dogruSon) {
        const il = ayni(a, q.u);
        const [c1, c2] = il ? [q.u, q.v] : [q.v, q.u];
        const [s1, s2] = il ? q.s : [q.s[1], q.s[0]];
        t += `<p class="gr-hukum ok">Çarpanlar doğru</p><p>Her çarpanı sıfıra eşitle. Karşıya geçen terimin işareti değişir:</p>${matd(`y'=${bas(yazT(eksi(c1)))}\\ \\Rightarrow\\ ${s1}`)}${matd(`y'=${bas(yazT(eksi(c2)))}\\ \\Rightarrow\\ ${s2}`)}`;
      } else {
        const ters = !topla(B, q.B).length;
        const n = dogruSon && ters ? 'Çarpım doğru, toplamın işareti ters. İki ifadenin de işaretini değiştir: eksi ile eksinin çarpımı artı olduğu için son terim bozulmaz.'
          : dogruSon ? 'Çarpım tuttu ama toplam tutmadı. Aynı çarpımı veren başka bir çift ara.'
          : bo ? 'Toplam tuttu ama çarpım tutmadı.'
          : !topla(D, q.D).length ? 'Son terimin yalnız işareti ters. İki ifadeden birinin işaretini değiştir.'
          : ayni(a, b) ? 'Aynı ifadeyi iki kez seçtin, tam kare çıktı. Bu denklemde çarpanlar farklı.'
          : 'İkisi de tutmadı. Önce son terime bak: içindeki harflerin hepsi çarpımda çıkmalı.';
        t += `<p class="gr-hukum kotu">Henüz değil</p><p>${n}</p>`;
      }
      ac.innerHTML = t;
    }
    al(0);
  };

  // ---------------------------------------------------------------- 2) bir noktadan geçen çözümler
  const R = 3.4;
  const aralik = (a, b, h = 1) => Array.from({ length: round((b - a) / h) + 1 }, (_, i) => a + i * h);
  const EXC = [-3, -1.5, -0.7, -0.3, 0.3, 0.7, 1.5, 3];
  const sag = (x) => (x >= 0 ? x : NaN);
  const kup = (x, k) => (sag(x) ** 1.5 / 3 + k) ** 2;
  const parab = (c) => (x) => (c * x * x) / 2 + 1 / (2 * c);
  const Cust = (ad, C) => (abs(C) < 1e-12 ? 'y=0' : `${ad},\\quad C${esit(C)}`);
  // kok(x, y): [{p, f, t}] eğim, eğri, yazılış. F(x, y, p): denklemin sol tarafı (doğrulama için)
  const IE = [
    { ad: "(y′)² − 1 = 0", d: "(y')^2-1=0", F: (x, y, p) => p * p - 1, pol: () => 'p^2-1=0', car: '(p-1)(p+1)=0', bg: aralik(-6, 6, 1.5).flatMap((c) => [(x) => x + c, (x) => -x + c]), p: [1, 1],
      kok: (x, y) => [{ p: 1, f: (t) => t + y - x, t: 'y=x' + terim(y - x) }, { p: -1, f: (t) => -t + y + x, t: 'y=-x' + terim(y + x) }], n: 'Katsayılarda \\(x\\) ve \\(y\\) yok, bu yüzden eğimler her noktada aynı: 1 ve −1.' },
    { ad: "(y′)² − y² = 0", d: "(y')^2-y^2=0", F: (x, y, p) => p * p - y * y, pol: (x, y) => (y ? `p^2-${G.uslu(y, 2)}=0` : 'p^2=0'), car: '(p-y)(p+y)=0', bg: EXC.flatMap((c) => [(x) => c * exp(x), (x) => c * exp(-x)]), p: [0, 1],
      kok: (x, y) => (y ? [{ p: y, f: (t) => y * exp(t - x), t: Cust('y=Ce^{x}', y * exp(-x)) }, { p: -y, f: (t) => y * exp(x - t), t: Cust('y=Ce^{-x}', y * exp(x)) }] : [{ p: 0, f: () => 0, t: 'y=0' }]), cak: (x, y) => !y, n: 'Eğimler noktanın \\(y\\) değerine bağlı: \\(p=y_0\\) ve \\(p=-y_0\\). \\(y_0=0\\) seçersen ikisi birleşir.',
      cn: 'İki aile de burada aynı eğriyi verir: \\(y=0\\).' },
    { ad: "(y′)² − (x + y)y′ + xy = 0", d: "(y')^2-(x+y)y'+xy=0", F: (x, y, p) => p * p - (x + y) * p + x * y, pol: (x, y) => `p^2${terim(-(x + y), 'p')}${terim(x * y)}=0`, car: '(p-x)(p-y)=0', bg: aralik(-5, 3, 1).map((c) => (x) => (x * x) / 2 + c).concat(EXC.map((c) => (x) => c * exp(x))), p: [0, 1],
      kok: (x, y) => [{ p: x, f: (t) => (t * t) / 2 + y - (x * x) / 2, t: 'y=\\frac{x^2}{2}' + terim(y - (x * x) / 2) }, { p: y, f: (t) => y * exp(t - x), t: Cust('y=Ce^{x}', y * exp(-x)) }], n: 'Bir eğim \\(x_0\\), öteki \\(y_0\\). \\(x_0=y_0\\) yaparsan ikisi eşit olur.',
      cn: 'Nokta \\(y=x\\) doğrusunun üzerinde: \\(\\Delta=(x_0-y_0)^2=0\\). İki farklı eğri var, ama burada birbirine teğetler.' },
    { ad: "(y′)³ + y(y′)² − x²y′ − x²y = 0", d: "(y')^3+y(y')^2-x^2y'-x^2y=0", F: (x, y, p) => p ** 3 + y * p * p - x * x * p - x * x * y, pol: (x, y) => `p^3${terim(y, 'p^2')}${terim(-x * x, 'p')}${terim(-x * x * y)}=0`, car: '(p-x)(p+x)(p+y)=0', bg: aralik(-4, 4, 2).flatMap((c) => [(x) => (x * x) / 2 + c, (x) => (-x * x) / 2 + c]).concat([-2, -0.7, 0.7, 2].map((c) => (x) => c * exp(-x))), p: [1, 2],
      kok: (x, y) => [{ p: x, f: (t) => (t * t) / 2 + y - (x * x) / 2, t: 'y=\\frac{x^2}{2}' + terim(y - (x * x) / 2) }, { p: -x, f: (t) => (-t * t) / 2 + y + (x * x) / 2, t: 'y=-\\frac{x^2}{2}' + terim(y + (x * x) / 2) }, { p: -y, f: (t) => y * exp(x - t), t: Cust('y=Ce^{-x}', y * exp(x)) }], n: 'Üç çarpan, en çok üç eğim: \\(x_0\\), \\(-x_0\\) ve \\(-y_0\\).',
      cn: 'Köklerden en az ikisi eşit. O eğriler bu noktada birbirine teğet.' },
    { ad: "(y′)³ − 2(y′)² + 3y′ − 6 = 0", d: "(y')^3-2(y')^2+3y'-6=0", F: (x, y, p) => p ** 3 - 2 * p * p + 3 * p - 6, pol: () => 'p^3-2p^2+3p-6=0', car: '(p-2)(p^2+3)=0', bg: aralik(-10, 10, 2).map((c) => (x) => 2 * x + c), p: [0, 1],
      kok: (x, y) => [{ p: 2, f: (t) => 2 * (t - x) + y, t: 'y=2x' + terim(y - 2 * x) }], n: 'Derece 3 ama \\(p^2+3\\) hiç sıfır olmaz. Noktayı nereye koyarsan koy tek eğim, tek doğru.' },
    { ad: "(y′)² − xy = 0", d: "(y')^2-xy=0", F: (x, y, p) => p * p - x * y, pol: (x, y) => (x * y ? `p^2${terim(-x * y)}=0` : 'p^2=0'), car: 'p=\\pm\\sqrt{xy}', bg: [-3, -1.8, -1, -0.4, 0.4, 1, 1.6].flatMap((k) => [(x) => kup(x, k), (x) => -kup(-x, k)]), p: [1, 1],
      kot: [[[-R, 0], [0, 0], [0, R], [-R, R]], [[0, 0], [R, 0], [R, -R], [0, -R]]],
      kok: (x, y) => {
        if (x * y < 0) return [];
        const b = x < 0 || y < 0 ? -1 : 1;
        const g = (k) => (t) => b * kup(b * t, k);
        const h = (abs(x) ** 1.5) / 3;
        const yz = b < 0 ? '2\\sqrt{-y}=\\pm\\tfrac23(-x)^{3/2}+C' : '2\\sqrt{y}=\\pm\\tfrac23x^{3/2}+C';
        if (!y) return [{ p: 0, f: g(-h), t: yz + '\\ \\text{ailesinden}' }, { p: 0, f: () => 0, t: 'y=0\\ \\text{(aykırı)}', ayk: 1 }];
        const r = sqrt(abs(y));
        const e = sqrt(x * y);
        return [{ p: e, f: g(r - h), t: yz + `,\\ p=${tsay(e)}` }, { p: -e, f: g(-r - h), t: yz + `,\\ p=${tsay(-e)}` }];
      }, cak: (x, y) => !(x * y), n: 'Boyalı bölgede \\(xy<0\\) olur. Karesi eksi olan gerçek eğim yok.',
      yok: '\\(x_0y_0<0\\). \\(p^2\\) eksi bir sayıya eşit olamaz.', cn: '\\(x_0y_0=0\\), iki eğim de 0. Eksen üzerinde eğriler birbirine teğettir. \\(y_0=0\\) ise aykırı çözüm \\(y=0\\) da buradan geçer.' },
    { ad: "x(y′)² − 2yy′ + x = 0", d: "x(y')^2-2yy'+x=0", F: (x, y, p) => x * p * p - 2 * y * p + x, pol: (x, y) => (x || y ? bas(`${terim(x, 'p^2')}${terim(-2 * y, 'p')}${terim(x)}`) + '=0' : '0=0'), car: '\\Delta=4y^2-4x^2', bg: [-2, -1, -0.5, -0.25, 0.25, 0.5, 1, 2].map(parab), p: [1, 2],
      kot: [[[0, 0], [R, R], [R, -R]], [[0, 0], [-R, R], [-R, -R]]], zarf: [(x) => x, (x) => -x],
      kok: (x, y) => {
        if (!x && !y) return [];
        if (!x) return [{ p: 0, f: parab(1 / (2 * y)), t: Cust('y=\\frac{C}{2}x^2+\\frac{1}{2C}', 1 / (2 * y)) }];
        const D = y * y - x * x;
        if (D < 0) return [];
        const L = (D ? [(y + sqrt(D)) / x, (y - sqrt(D)) / x] : [y / x]).map((p) => ({ p, f: parab(p / x), t: Cust('y=\\frac{C}{2}x^2+\\frac{1}{2C}', p / x) }));
        if (!D) L.push({ p: y / x, f: (t) => (y / x) * t, t: `y=${y / x < 0 ? '-' : ''}x\\ \\text{(aykırı)}`, ayk: 1 });
        return L;
      }, cak: (x, y) => x && abs(x) === abs(y), n: 'Boyalı bölgede \\(|y|<|x|\\) ve \\(\\Delta<0\\): çözüm yok. Noktayı bölgenin sınırına getir.',
      yok: '\\(|y_0|<|x_0|\\), bu yüzden \\(\\Delta<0\\). Bölgenin sınırı aykırı çözümlerdir, hiçbir çözüm sınırın öte yanına geçmez.', cn: '\\(\\Delta=0\\). Bir parabol ile aykırı doğru burada aynı eğimle birbirine değiyor. İşte zarf budur.',
      ozel: (x, y) => (!x && !y ? 'Orijinde denklem \\(0=0\\) olur, hiçbir eğim söylemez. Aykırı çözümler \\(y=x\\) ve \\(y=-x\\) buradan geçer.' : !x ? '\\(x_0=0\\) olunca \\(p^2\\) terimi düşer ve denklem birinci dereceye iner: tek eğim, \\(p=0\\).' : '') },
  ];
  const SIN = ['ana', 'iki', 'aile k13-uc'];
  const farkli = (L) => [...new Set(L.map((k) => round(k.p * 1e6) / 1e6 + 0))];
  V.reg.ikiEgri = function (host) {
    const c = G.kart(host, 'Bir noktadan kaç çözüm eğrisi geçer?');
    let q = IE[0];
    let [x0, y0] = q.p;
    const s = acilir(c, 'Denklem seç', IE.map((t) => t.ad), (n) => {
      q = IE[n];
      koy(...q.p);
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const kut = (W) => G.duzlem({ W, H: round(min(430, max(290, W * 0.9))), x: [-R, R], y: [-R, R] });
    const sahne = G.sahne(sol, (W) => {
      const D = kut(W);
      (q.kot || []).forEach((k) => D.alan(k, 'kotu'));
      q.bg.forEach((f) => D.egri(f));
      (q.zarf || []).forEach((f) => D.egri(f, 'ayk'));
      const L = q.kok(x0, y0);
      L.forEach((k, i) => D.egri(k.f, k.ayk ? 'ayk' : SIN[i]));
      farkli(L).forEach((p) => D.teget(x0, y0, p, '', 26));
      const uc = x0 > 1.2;
      D.nokta(x0, y0, L.length ? '' : 'kotu').yazi(x0, y0, `(${say(x0)}; ${say(y0)})`, 'vur', uc ? -12 : 12, y0 > 2.6 ? 22 : -12, uc ? 'end' : 'start');
      return D.svg(`${q.ad} denkleminin (${say(x0)}; ${say(y0)}) noktasından geçen çözümleri`);
    }, (px, py, W) => {
      const D = kut(W);
      const yv = (v) => min(3, max(-3, round(v * 2) / 2)) + 0;
      koy(yv(D.tx(px)), yv(D.ty(py)));
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kx = G.kaydir(r, 'x₀ =', { min: -3, max: 3, step: 0.5, val: x0 }, (v) => ((x0 = v), ciz()));
    const ky = G.kaydir(r, 'y₀ =', { min: -3, max: 3, step: 0.5, val: y0 }, (v) => ((y0 = v), ciz()));
    function koy(x, y) {
      [x0, y0] = [x, y];
      kx.set(x);
      ky.set(y);
      ciz();
    }
    function ciz() {
      sahne();
      const L = q.kok(x0, y0);
      const P = farkli(L);
      const oz = q.ozel ? q.ozel(x0, y0) : '';
      let h = `<p>${mat(q.d)}</p><p>${mat(`x=${tsay(x0)}`)}, ${mat(`y=${tsay(y0)}`)} yaz, ${mat("y'=p")} de:</p>${matd(q.pol(x0, y0))}<p class="k13-kucuk">Genel hâlde: ${mat(q.car)}</p>`;
      if (oz) h += `<p class="gr-hukum ara">${P.length ? 'Özel nokta: tek eğim' : 'Özel nokta'}</p><p>${met(oz)}</p>`;
      else if (!P.length) h += `<p class="gr-hukum kotu">Gerçek kök yok, çözüm geçmez</p><p>${met(q.yok)}</p>`;
      else {
        const cak = q.cak ? q.cak(x0, y0) : P.length < L.length;
        h += `<p class="gr-hukum ${cak ? 'ara' : 'ok'}">${P.length === 1 ? 'Tek eğim' : P.length === 2 ? 'İki farklı eğim' : 'Üç farklı eğim'}: ${mat(`p${P.length === 1 ? esit(P[0]) : `\\in\\{${P.map((p) => tsay(p)).join(';\\ ')}\\}`}`)}</p>`;
        if (cak) h += `<p>${met(q.cn)}</p>`;
      }
      if (L.length) h += `<ul class="k13-egr">${L.map((k, i) => `<li class="${k.ayk ? 'ayk' : ['ana', 'iki', 'uc'][i]}">${mat(k.t)}</li>`).join('')}</ul>`;
      ac.innerHTML = h + `<p class="gr-not">${met(q.n)}</p>`;
    }
    s.value = 2;
    q = IE[2];
    koy(...q.p);
  };

  // ---------------------------------------------------------------- 3) genel çözüm ve zarfı
  // f(x, C) genel, z aykırı eğriler, pg(x, C) genelin eğimi, k(x, C) türevsiz çarpanın değeri, d(C) değme noktaları
  const ZA = [
    { ad: "x(y′)² − 2yy′ + x = 0", car: '\\left(p^2-1\\right)\\left(\\frac{x}{p}\\frac{dp}{dx}-1\\right)=0', F: IE[6].F, f: (x, C) => (C * x * x) / 2 + 1 / (2 * C), pt: 'p=Cx', pg: (x, C) => C * x, z: [(x) => x, (x) => -x], zt: 'y=x,\\ y=-x', kt: 'p^2-1', k: (x, C) => C * C * x * x - 1, ks: (x, C) => `${G.uslu(C * x, 2)}-1`,
      cs: [-2, -1, -0.5, 0.5, 1, 2], C: 4, dn: (C) => [[1 / C, 1 / C], [-1 / C, 1 / C]], yz: (C) => `y=${bas(terim(C / 2, 'x^2'))}${terim(1 / (2 * C))}`, kut: [-3.4, 3.4, -3, 3], x0: 0.5 },
    { ad: "(y′)²/2 + 2xy′ − y + x² = 0", car: '(p+2x)\\left(\\frac{dp}{dx}+1\\right)=0', F: (x, y, p) => (p * p) / 2 + 2 * x * p - y + x * x, f: (x, C) => (C * C) / 2 + C * x - (x * x) / 2, pt: 'p=C-x', pg: (x, C) => C - x, z: [(x) => -x * x], zt: 'y=-x^2', kt: 'p+2x', k: (x, C) => C + x, ks: (x, C) => `${par(C - x)}+2\\cdot${par(x)}`,
      cs: [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2], C: 6, dn: (C) => [[-C, -C * C]], yz: (C) => `y=-\\frac{x^2}{2}${terim(C, 'x')}${terim((C * C) / 2)}`, kut: [-3.4, 3.4, -4.6, 3], x0: 1 },
    { ad: "y + xy′ = x⁴(y′)²", car: '\\left(1-2x^3p\\right)\\left(2p+x\\frac{dp}{dx}\\right)=0', F: (x, y, p) => y + x * p - x ** 4 * p * p, f: (x, C) => (abs(x) < 1e-9 ? NaN : C * C - C / x), pt: 'p=\\frac{C}{x^2}', pg: (x, C) => C / (x * x), z: [(x) => (abs(x) < 1e-9 ? NaN : -1 / (4 * x * x))], zt: 'y=-\\frac{1}{4x^2}', kt: '1-2x^3p', k: (x, C) => 1 - 2 * C * x, ks: (x, C) => `1-2\\cdot${par(C)}\\cdot${par(x)}`,
      cs: [-1.5, -1, -0.5, -0.25, 0.25, 0.5, 1, 1.5], C: 5, dn: (C) => [[1 / (2 * C), -C * C]], yz: (C) => `y=${tsay(C * C)}${C < 0 ? '+' : '-'}${{ 0.25: '\\frac{1}{4x}', 0.5: '\\frac{1}{2x}', 1: '\\frac{1}{x}', 1.5: '\\frac{3}{2x}' }[abs(C)]}`, kut: [-3.4, 3.4, -3.4, 3], x0: 2, sifir: 1 },
    { ad: "x(y′)² − 2yy′ − x = 0", car: '\\left(p^2+1\\right)\\left(\\frac{x}{p}\\frac{dp}{dx}-1\\right)=0', F: (x, y, p) => x * p * p - 2 * y * p - x, f: (x, C) => (C * x * x) / 2 - 1 / (2 * C), pt: 'p=Cx', pg: (x, C) => C * x, z: [], kt: 'p^2+1', k: (x, C) => C * C * x * x + 1, ks: (x, C) => `${G.uslu(C * x, 2)}+1`,
      cs: [-2, -1, -0.5, 0.5, 1, 2], C: 4, dn: () => [], yz: (C) => `y=${bas(terim(C / 2, 'x^2'))}${terim(-1 / (2 * C))}`, kut: [-3.4, 3.4, -3, 3], x0: 1 },
  ];
  V.reg.zarf = function (host) {
    const c = G.kart(host, 'Genel çözüm aykırı çözüme nerede değiyor?');
    let q = ZA[0];
    let ci = q.C;
    let x0 = q.x0;
    acilir(c, 'Denklem seç', ZA.map((t) => t.ad), (n) => {
      q = ZA[n];
      const i = kC.el.querySelector('input');
      i.max = q.cs.length - 1;
      ci = q.C;
      x0 = q.x0;
      kC.set(ci);
      kx.set(x0);
      ciz();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const sahne = G.sahne(sol, (W) => {
      const [a, b, u, v] = q.kut;
      const D = G.duzlem({ W, H: round(min(430, max(290, W * 0.88))), x: [a, b], y: [u, v] });
      const C = q.cs[ci];
      // x = 0'da kopan eğriler iki parça çizilir
      const cz = (f, cls) => (q.sifir ? D.egri(f, cls, [a, -0.02]).egri(f, cls, [0.02, b]) : D.egri(f, cls));
      q.cs.forEach((k) => cz((x) => q.f(x, k)));
      q.z.forEach((f) => cz(f, 'ayk'));
      cz((x) => q.f(x, C), 'ana');
      q.dn(C).forEach(([x, y]) => y >= u && y <= v && D.nokta(x, y, 'ok'));
      const y0 = q.f(x0, C);
      if (y0 >= u && y0 <= v) {
        D.teget(x0, y0, q.pg(x0, C), '', 30).nokta(x0, y0, abs(q.k(x0, C)) < 1e-9 ? 'ok' : '');
      }
      return D.svg(`${q.ad}: C = ${say(C)} eğrisi${q.z.length ? ' ve aykırı çözüm' : ', aykırı çözüm yok'}`);
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kC = G.kaydir(r, 'C =', { min: 0, max: q.cs.length - 1, step: 1, val: ci, yaz: (i) => say(q.cs[min(i, q.cs.length - 1)]) }, (v) => ((ci = v), ciz()));
    const kx = G.kaydir(r, 'x₀ =', { min: -3, max: 3, step: 0.25, val: x0 }, (v) => ((x0 = v), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    let sira = 0;
    const bd = G.dugme(r2, 'Değme noktasına git', () => {
      const L = q.dn(q.cs[ci]);
      if (!L.length) return;
      x0 = L[sira++ % L.length][0];
      kx.set(x0);
      ciz();
    }, 'primary-soft');
    function ciz() {
      sahne();
      const C = q.cs[ci];
      bd.disabled = !q.dn(C).length;
      let h = `<p>Türev alınca çıkan çarpanlar:</p>${matd(q.car)}<p>Türevli çarpan ${mat(q.pt)} verir. ${mat(`C=${tsay(C)}`)} için kalın eğri:</p>${matd(q.yz(C))}`;
      if (q.sifir && !x0) h += `<p class="gr-hukum kotu">${mat('x=0')} seçilemez</p><p>Bu denklemin çözümleri ${mat('x=0')}'da tanımsız. Eğri orada ikiye kopuyor.</p>`;
      else {
        const k = q.k(x0, C);
        const p = q.pg(x0, C);
        h += `<p>${mat(`x_0=${tsay(x0)}`)} noktasında eğim ${mat('p' + esit(p))}. Türevsiz çarpan:</p>${matd(`${q.kt}=${q.ks(x0, C)}${esit(k)}`)}`;
        if (!q.z.length) h += `<p class="gr-hukum ara">Hiçbir zaman sıfır olmaz</p><p>${mat('p^2+1')} en az 1'dir. Bu yüzden eğrileri saran bir zarf, yani reel aykırı çözüm yok. Hangi ${mat('x_0')} değerini denersen dene sonuç aynı.</p>`;
        else if (abs(k) < 1e-9) h += `<p class="gr-hukum ok">Çarpan sıfır: değme noktası</p><p>Kalın eğri burada aykırı çözüme (${mat(q.zt)}) teğet. İki eğrinin hem noktası hem eğimi aynı, ikisi de denklemi sağlıyor.</p>`;
        else h += `<p class="gr-hukum kotu">Çarpan sıfır değil</p><p>Burada kalın eğri aykırı çözüme değmiyor. ${mat('x_0')} değerini değiştir ya da düğmeye bas: çarpan tam değme noktasında sıfır olur.</p>`;
      }
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 4) hangi yol
  const YOL = ["Çarpanlarına ayır ya da p'yi çek", "y = f(x, p), x'e göre türev", "x = f(y, p), y'ye göre türev", 'Konu 14: Clairaut ya da Lagrange'];
  // c: her yol için [2 en iyi | 1 olur | 0 olmaz, gerekçe]; h: ilk hamle seçenekleri, ilki doğru; hn: neden
  const YS = [
    { d: '(y\')^2-(2x+\\sin x)y\'+2x\\sin x=0', c: [[2, 'Toplam ve çarpım kalıbı: \\(2x+\\sin x\\) ile \\(2x\\sin x\\). \\(\\Delta=(2x-\\sin x)^2\\) tam kare.'], [0, 'Denklemde \\(y\\) hiç yok, yalnız bırakılamaz.'], [0, '\\(x\\) hem dışarıda hem sinüsün içinde, çekilemez.'], [0, 'Clairaut ve Lagrange için \\(y\\) gerekir, burada \\(y\\) yok.']],
      h: ['(p-2x)(p-\\sin x)=0', '(p+2x)(p+\\sin x)=0', '(p-2x)(p+\\sin x)=0'], hn: 'Orta terim eksi, son terim artı: iki işaret de eksi.' },
    { d: "x(y')^2-2yy'+x=0", c: [[0, '\\(\\Delta=4(y^2-x^2)\\) tam kare değil. Kök formülü uzun bir integrale götürür.'], [2, '\\(y\\) yalnız bir terimde ve birinci kuvvette.'], [1, '\\(x(p^2+1)=2yp\\) olduğundan \\(x\\) de yalnız kalır. Ama bölümün türevi daha uzundur.'], [1, '\\(y=x\\cdot\\frac{p^2+1}{2p}\\), Lagrange kalıbına uyar (\\(\\psi=0\\)). Yapılacak iş yine türev almaktır.']],
      h: ['y=\\frac{xp}{2}+\\frac{x}{2p}', 'y=\\frac{xp}{2}-\\frac{x}{2p}', '(p-x)(p-y)=0'], hn: '\\(2yp=xp^2+x\\), iki tarafı \\(2p\\)\'ye böl.' },
    { d: "(y')^3-2(y')^2+3y'-6=0", c: [[2, 'Gruplama: \\(p^2(p-2)+3(p-2)\\).'], [0, '\\(y\\) yok.'], [0, '\\(x\\) yok.'], [0, '\\(y\\) yok, bu kalıplara uymaz.']],
      h: ['(p-2)(p^2+3)=0', '(p+2)(p^2-3)=0', '(p-2)(p^2-3)=0'], hn: '\\(p^2+3\\) reel kök vermez, atılır. Tek aile kalır: \\(y=2x+C\\).' },
    { d: "\\tfrac12(y')^2+2xy'-y+x^2=0", c: [[0, '\\(\\Delta=2x^2+2y\\) tam kare değil.'], [2, '\\(y\\) tek terimde, katsayısı \\(-1\\). Hemen yalnız kalır.'], [0, '\\(x\\) hem \\(2xp\\) hem \\(x^2\\) teriminde.'], [0, '\\(x^2\\) terimi bu kalıpları bozar: \\(y\\), \\(x\\)\'e göre birinci dereceden olmalıydı.']],
      h: ['y=\\frac{p^2}{2}+2xp+x^2', 'y=\\frac{p^2}{2}+2xp-x^2', 'p=-2x'], hn: '\\(-y\\) karşıya geçince artı olur, ötekilerin işareti değişmez.' },
    { d: "y=xy'+(y')^2", c: [[0, '\\(\\Delta=x^2+4y\\) tam kare değil.'], [1, 'Olur, zaten Clairaut da böyle çözülür: \\(x\\)\'e göre türev al.'], [1, '\\(x=\\frac yp-p\\) yazılabilir ama gereksiz uzar.'], [2, '\\(y=xp+g(p)\\), \\(g(p)=p^2\\): tam Clairaut kalıbı.']],
      h: ['p=p+x\\,p\'+2p\\,p\'', 'p=x\\,p\'+2p\\,p\'', 'p=p+x+2p'], hn: '\\((xp)\'=p+x\\,p\'\\) ve \\((p^2)\'=2p\\,p\'\\). \\(p\\)\'ler sadeleşir.' },
    { d: "6(y')^2+(2\\sin x-15y)y'-5y\\sin x=0", c: [[2, '\\(2p(3p+\\sin x)-5y(3p+\\sin x)\\): gruplanıyor.'], [1, '\\(y\\) çekilebilir ama gereksiz: sadeleşince \\(y=\\frac{2p}{5}\\) çıkar, yani zaten bir çarpandır.'], [0, '\\(x\\) sinüsün içinde.'], [0, '\\(\\sin x\\) bu kalıplara uymaz.']],
      h: ['(3p+\\sin x)(2p-5y)=0', '(3p-\\sin x)(2p+5y)=0', '(2p+\\sin x)(3p-5y)=0'], hn: 'Orta terimi denetle: \\(-15yp+2p\\sin x\\).' },
    { d: "y(y')^2-2xy'+y=0", c: [[0, '\\(\\Delta=4(x^2-y^2)\\) tam kare değil.'], [1, '\\(y=\\frac{2xp}{1+p^2}\\) olur, ama kesrin türevi uzundur.'], [2, '\\(x\\) yalnız bir terimde.'], [1, '\\(y=x\\cdot\\frac{2p}{1+p^2}\\), Lagrange kalıbına uyar. \\(x\\)\'i çekmek daha kısa.']],
      h: ['x=\\frac{yp}{2}+\\frac{y}{2p},\\quad\\frac{dx}{dy}=\\frac1p', 'x=\\frac{yp}{2}+\\frac{y}{2p},\\quad\\frac{dx}{dy}=p', '(yp-x)^2=0'], hn: 'Türev \\(y\\)\'ye göre alınır ve \\(\\frac{dx}{dy}\\), \\(\\frac{dy}{dx}\\)\'in tersidir.' },
    { d: "(y')^2-xy=0", c: [[2, '\\(p=\\pm\\sqrt x\\sqrt y\\) hemen yalnız kalıyor ve ayrılabiliyor.'], [1, '\\(y=\\frac{p^2}{x}\\) yazılabilir ama yol uzar.'], [1, '\\(x=\\frac{p^2}{y}\\) yazılabilir ama yol uzar.'], [0, '\\(y=\\frac{p^2}{x}\\) içinde \\(x\\) paydada, kalıba uymaz.']],
      h: ['\\frac{dy}{\\sqrt y}=\\pm\\sqrt x\\,dx,\\ \\text{ayrıca } y=0', '\\frac{dy}{\\sqrt y}=\\sqrt x\\,dx', '(p-x)(p-y)=0'], hn: '\\(\\pm\\) iki aileyi, \\(y=0\\) ise bölerken kaybolan çözümü verir.' },
    { d: "y=(y')^2+2y'", c: [[1, '\\(p=-1\\pm\\sqrt{1+y}\\) çekilip ayrılabilir. İntegrali daha uzundur.'], [2, '\\(y\\) zaten yalnız, \\(x\\) yok. Sonuç parametrik çıkar.'], [0, '\\(x\\) yok.'], [1, 'Lagrange kalıbının \\(\\varphi=0\\) hâli sayılabilir. Yine türev alınır.']],
      h: ['p=(2p+2)\\frac{dp}{dx}', 'y=\\frac{p^3}{3}+p^2', 'p=2p+2'], hn: 'Solda \\(\\frac{dy}{dx}=p\\), sağda zincir kuralı. \\(p\\)\'ye göre integral alınmaz.' },
    { d: "(y')^2-y^2+2e^xy-e^{2x}=0", c: [[2, '\\(p^2-(y-e^x)^2\\): gizli tam kare, sonra iki kare farkı.'], [0, '\\(y\\) hem \\(y^2\\) hem \\(2e^xy\\) teriminde.'], [0, '\\(x\\) üslerin içinde.'], [0, '\\(e^x\\) ve \\(y^2\\) kalıbı bozar.']],
      h: ['(p-y+e^x)(p+y-e^x)=0', '(p-y-e^x)(p+y+e^x)=0', '(p-y+e^x)(p-y-e^x)=0'], hn: '\\(a=p\\), \\(b=y-e^x\\). Eksi, parantezdeki iki terimi de çevirir.' },
    { d: "y=2xy'+(y')^2", c: [[0, '\\(\\Delta=4x^2+4y\\) tam kare değil.'], [1, 'Olur, Lagrange da \\(x\\)\'e göre türev alarak çözülür.'], [1, '\\(x=\\frac{y}{2p}-\\frac p2\\) yazılabilir ama yol uzar.'], [2, '\\(y=x\\,\\varphi(p)+\\psi(p)\\), \\(\\varphi=2p\\): Lagrange. \\(xp\\) değil \\(2xp\\) olduğu için Clairaut değil.']],
      h: ["p=2p+2x\\,p'+2p\\,p'", "p=2+2x\\,p'+2p\\,p'", "p=2p+2x\\,p'"], hn: '\\((2xp)\'=2p+2x\\,p\'\\). \\(p\\)\'ler sadeleşmez.' },
  ];
  V.reg.yolSec = function (host) {
    const c = G.kart(host, 'Hangi yol, ilk hamle ne?');
    let n = 0;
    let as = 0; // 0 yol, 1 hamle
    let ver = null;
    let puan = 0;
    const ust = el('p', 'k13-say');
    const den = el('div', 'k13-den');
    const soru = el('p', 'k13-soru');
    const r = el('div', 'k13-sik');
    const ac = G.canli();
    const alt = el('div');
    c.append(ust, den, soru, r, ac, alt);
    // Doğru hamle hep ilk sırada durmasın: denklem sırasına göre döndür
    const sira = () => [0, 1, 2].map((j) => (j + n) % 3);
    function ciz(odak) {
      r.innerHTML = '';
      alt.innerHTML = '';
      if (n === YS.length) {
        ust.textContent = 'Bitti';
        soru.textContent = '';
        den.innerHTML = `${puan} / ${2 * YS.length}`;
        ac.innerHTML = `<p class="gr-hukum ${puan >= 18 ? 'ok' : 'ara'}">${puan >= 18 ? 'Yolu ve ilk hamleyi tanıyorsun.' : 'Karar şemasına dön, takıldığın denklemleri kâğıtta yeniden dene.'}</p>`;
        const b = G.dugme(alt, 'Yeniden başla', () => {
          n = as = puan = 0;
          ver = null;
          ciz(true);
        }, 'primary');
        if (odak) b.focus({ preventScroll: true });
        return;
      }
      const q = YS[n];
      ust.innerHTML = `<span>Denklem ${n + 1} / ${YS.length}</span><span>Puan: <b>${puan}</b></span>`;
      den.innerHTML = mat(q.d);
      const iyi = q.c.findIndex((t) => t[0] === 2);
      soru.textContent = as ? `Yol: ${YOL[iyi]}. İlk hamle hangisi?` : 'Hangi yolu seçersin?';
      const L = as ? sira().map((j) => [j, mat(q.h[j]), j === 0 ? 2 : 0]) : YOL.map((t, j) => [j, t, q.c[j][0]]);
      L.forEach(([j, t, d]) => {
        const b = G.dugme(r, t, () => {
          ver = j;
          if (d) puan++;
          ciz(true);
        }, ver === null ? '' : d === 2 ? 'dogru' : j === ver ? (d ? 'olur' : 'yanlis') : '');
        b.disabled = ver !== null;
      });
      if (ver === null) {
        ac.innerHTML = as ? '<p class="gr-not">Kâğıda yaz, sonra seç.</p>' : `<p class="gr-not">Önce kendine sor: ${mat('\\Delta')} tam kare mi? ${mat('y')} kaç terimde? ${mat('x')} kaç terimde?</p>`;
        if (odak) r.querySelector('button').focus({ preventScroll: true });
        return;
      }
      if (as) ac.innerHTML = `<p class="gr-hukum ${ver ? 'kotu' : 'ok'}">${ver ? 'Değil. Doğrusu: ' + mat(q.h[0]) : 'Doğru'}</p><p>${met(q.hn)}</p>`;
      else {
        const [d, ned] = q.c[ver];
        ac.innerHTML = `<p class="gr-hukum ${d === 2 ? 'ok' : d ? 'ara' : 'kotu'}">${d === 2 ? 'Doğru' : d ? 'Olur, ama en kısası bu değil' : 'Bu yol burada işlemez'}</p><p>${met(ned)}</p>${d === 2 ? '' : `<p><b>${YOL[iyi]}:</b> ${met(q.c[iyi][1])}</p>`}`;
      }
      const b = G.dugme(alt, !as ? 'İlk hamleyi seç' : n === YS.length - 1 ? 'Sonucu göster' : 'Sıradaki denklem', () => {
        if (as) n++;
        as = 1 - as;
        ver = null;
        ciz(true);
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    ciz();
  };

  // ---------------------------------------------------------------- 5) çözüm oynatıcısı
  // @a türevli çarpan / 1. aile, @b türevsiz çarpan / 2. aile. L: [formül, açıklama, satır adı, çizilecek aile sayısı]
  const ren = (s) => s.replace(/@a\{([^@]*?)\}@/g, '\\textcolor{orange}{$1}').replace(/@b\{([^@]*?)\}@/g, '\\textcolor{blue}{$1}');
  const Cler = [-3, -2, -1, 0, 1, 2, 3];
  const OC = [
    { ad: 'Soru 13.2: çapraz çarpım', F: IE[2].F, e: [[(x, C) => (x * x) / 2 + C, Cler], [(x, C) => C * exp(x), EXC]], L: [
      ["(y')^2-(x+y)y'+xy=0", 'Birinci mertebe, ikinci derece.', 'denklem', 0],
      ['p^2-(x+y)p+xy=0', "\\(y'=p\\) yazıldı. \\(x\\) ve \\(y\\) artık katsayı.", 'p yaz', 0],
      ['@a{(p-x)}@\\,@b{(p-y)}@=0', 'Çarpımı \\(xy\\), toplamı \\(-(x+y)\\) olan ikili: \\(-x\\) ve \\(-y\\).', 'çarpanlar', 0],
      ["@a{y'=x}@\\ \\Rightarrow\\ y=\\frac{x^2}{2}+C", 'Birinci çarpan sıfır. Doğrudan integral.', '1. çarpan', 1],
      ["@b{y'=y}@\\ \\Rightarrow\\ \\ln|y|=x+\\ln|C|\\ \\Rightarrow\\ y=Ce^x", 'İkinci çarpan sıfır. Ayrılabilir denklem.', '2. çarpan', 2],
      ['\\Big(y-\\frac{x^2}{2}-C\\Big)\\big(y-Ce^x\\big)=0', 'Her sonuç sıfıra eşitlenip çarpıldı.', 'birleştir', 2],
    ] },
    { ad: 'Soru 13.3: reel olmayan çarpan', F: IE[4].F, e: [[(x, C) => 2 * x + C, [-6, -4, -2, 0, 2, 4, 6]]], L: [
      ["(y')^3-2(y')^2+3y'-6=0", 'Üçüncü derece, dört terim.', 'denklem', 0],
      ['p^2(p-2)+3(p-2)=0', "\\(y'=p\\). İkişer gruplandı, iki grupta da \\(p-2\\) çıktı.", 'grupla', 0],
      ['@a{(p-2)}@\\,(p^2+3)=0', 'Ortak parantez dışarı alındı.', 'çarpanlar', 0],
      ['p^2=-3', 'Karesi eksi olan gerçek eğim yok. Bu çarpan dikkate alınmaz.', 'reel değil', 0],
      ["@a{y'=2}@\\ \\Rightarrow\\ y=2x+C", 'Kalan tek çarpan. Tek aile, birleştirilecek başka çözüm yok.', 'çöz', 1],
    ] },
    { ad: 'Soru 13.8: gizli tam kare, lineer çarpanlar', F: (x, y, p) => p * p - y * y + 2 * exp(x) * y - exp(2 * x), e: [[(x, C) => (C - x) * exp(x), Cler], [(x, C) => exp(x) / 2 + C * exp(-x), EXC]], L: [
      ["(y')^2-y^2+2e^xy-e^{2x}=0", '\\(p\\)\'nin birinci kuvveti yok: iki kare farkı ara.', 'denklem', 0],
      ['p^2-(y-e^x)^2=0', 'Son üç terim eksi parantezine alındı: \\(y^2-2e^xy+e^{2x}\\) tam kare.', 'tam kare', 0],
      ['@a{(p-y+e^x)}@\\,@b{(p+y-e^x)}@=0', '\\(a^2-b^2=(a-b)(a+b)\\). Eksi, \\(e^x\\)\'in işaretini de değiştirdi.', 'çarpanlar', 0],
      ["@a{y'-y=-e^x}@\\ \\Rightarrow\\ (e^{-x}y)'=-1", 'Lineer. İntegral çarpanı \\(\\mu=e^{-x}\\).', '1. çarpan', 0],
      ['y=(C-x)e^x', '\\(e^{-x}y=-x+C\\), sonra \\(e^x\\) ile çarpıldı.', 'integral', 1],
      ["@b{y'+y=e^x}@\\ \\Rightarrow\\ (e^{x}y)'=e^{2x}", 'Lineer. İntegral çarpanı \\(\\mu=e^{x}\\).', '2. çarpan', 1],
      ['y=\\tfrac12e^x+Ce^{-x}', '\\(e^xy=\\frac12e^{2x}+C\\), sonra \\(e^x\\)\'e bölündü. Sabit de bölünür.', 'integral', 2],
      ['\\big(y-(C-x)e^x\\big)\\big(y-\\tfrac12e^x-Ce^{-x}\\big)=0', 'İki aile tek satırda.', 'birleştir', 2],
    ] },
    { ad: 'Soru 13.16: 12.01.2024 finali', F: (x, y, p) => p * p - (2 * x + sin(x)) * p + 2 * x * sin(x), e: [[(x, C) => x * x + C, [-5, -4, ...Cler]], [(x, C) => -cos(x) + C, Cler]], L: [
      ["(y')^2-(2x+\\sin x)y'+2x\\sin x=0", 'Orta katsayı bir toplam, son terim aynı ikilinin çarpımı.', 'denklem', 0],
      ['@a{(p-2x)}@\\,@b{(p-\\sin x)}@=0', '\\(-2x\\) ve \\(-\\sin x\\): çarpımı ve toplamı tutuyor.', 'çarpanlar', 0],
      ["@a{y'=2x}@\\ \\Rightarrow\\ y=x^2+C", 'Doğrudan integral.', '1. çarpan', 1],
      ["@b{y'=\\sin x}@\\ \\Rightarrow\\ y=-\\cos x+C", 'Sinüsün integrali eksi kosinüstür.', '2. çarpan', 2],
      ['(y-x^2-C)(y+\\cos x-C)=0', '\\(-\\cos x\\) sola geçince artı oldu.', 'birleştir', 2],
    ] },
    { ad: 'Soru 13.19: baş katsayı 6', F: (x, y, p) => 6 * p * p + (2 * sin(x) - 15 * y) * p - 5 * sin(x) * y, e: [[(x, C) => (cos(x) + C) / 3, [-9, -6, -3, 0, 3, 6, 9]], [(x, C) => C * exp(2.5 * x), EXC]], L: [
      ["6(y')^2+(2\\sin x-15y)y'-5y\\sin x=0", 'Baş katsayı 1 değil. Gruplamak en güvenlisi.', 'denklem', 0],
      ['6p^2+2p\\sin x-15yp-5y\\sin x=0', "\\(y'=p\\), parantez açıldı.", 'p yaz, aç', 0],
      ['2p(3p+\\sin x)-5y(3p+\\sin x)=0', 'İlk ikiden \\(2p\\), son ikiden \\(-5y\\) alındı.', 'grupla', 0],
      ['@a{(3p+\\sin x)}@\\,@b{(2p-5y)}@=0', 'Ortak parantez dışarıda.', 'çarpanlar', 0],
      ["@a{y'=-\\frac{\\sin x}{3}}@\\ \\Rightarrow\\ 3y=\\cos x+C", 'İki eksi artı verdi.', '1. çarpan', 1],
      ["@b{y'=\\frac52y}@\\ \\Rightarrow\\ y=Ce^{5x/2}", 'Ayrılabilir.', '2. çarpan', 2],
      ['(3y-\\cos x-C)\\big(y-Ce^{5x/2}\\big)=0', 'İki aile tek satırda.', 'birleştir', 2],
    ] },
    { ad: 'Soru 13.11: genel ve aykırı çözüm', F: IE[6].F, zf: 1, e: [[ZA[0].f, [-2, -1, -0.5, -0.25, 0.25, 0.5, 1, 2]], [(x, C) => C * x, [1, -1]]], L: [
      ["x(y')^2-2yy'+x=0", '\\(\\Delta=4y^2-4x^2\\) tam kare değil. \\(y\\) ise tek terimde.', 'denklem', 0],
      ['y=\\frac{xp}{2}+\\frac{x}{2p}', "\\(y'=p\\) yazıldı, \\(y\\) yalnız bırakıldı.", 'y yi çek', 0],
      ["p=\\frac p2+\\frac x2p'+\\frac{1}{2p}-\\frac{x}{2p^2}p'", "\\(x\\)'e göre türev. Solda \\(\\frac{dy}{dx}=p\\), sağda \\(p'=\\frac{dp}{dx}\\).", 'türev al', 0],
      ["\\frac p2-\\frac{1}{2p}=\\frac xp\\Big(\\frac p2-\\frac{1}{2p}\\Big)p'", "\\(p'\\)'süz terimler solda. Sağdan \\(\\frac xp\\) çıkarıldı, aynı parantez kaldı.", 'topla', 0],
      ["@b{\\Big(\\frac p2-\\frac{1}{2p}\\Big)}@\\,@a{\\Big(\\frac xpp'-1\\Big)}@=0", 'Sadeleştirmedik, çarpanlara ayırdık.', 'çarpanlar', 0],
      ['@a{\\frac{dp}{p}=\\frac{dx}{x}}@\\ \\Rightarrow\\ p=Cx', 'Türevli çarpan sıfır.', 'türevli', 0],
      ['y=\\frac C2x^2+\\frac{1}{2C}', '\\(p=Cx\\), \\(y\\) bağıntısına yazıldı. İntegral <b>alınmadı</b>. Genel çözüm.', 'yerine yaz', 1],
      ['@b{p=\\pm1}@\\ \\Rightarrow\\ y=x,\\quad y=-x', 'Türevsiz çarpan sıfır. \\(C\\) yok: aykırı çözüm.', 'türevsiz', 2],
    ] },
    { ad: 'Soru 13.15: aykırı çözüm bir parabol', F: ZA[1].F, zf: 1, e: [[ZA[1].f, [-2, -1.5, -1, -0.5, 0, 0.5, 1, 1.5, 2]], [(x, C) => -x * x + C, [0]]], L: [
      ["\\tfrac12(y')^2+2xy'-y+x^2=0", '\\(\\Delta=2x^2+2y\\) tam kare değil. \\(y\\) tek terimde.', 'denklem', 0],
      ['y=\\frac{p^2}{2}+2xp+x^2', '\\(y\\) yalnız bırakıldı.', 'y yi çek', 0],
      ["p=p\\,p'+2p+2x\\,p'+2x", "\\(\\big(\\frac{p^2}{2}\\big)'=p\\,p'\\), \\((2xp)'=2p+2x\\,p'\\), \\((x^2)'=2x\\).", 'türev al', 0],
      ["@b{(p+2x)}@\\,@a{(p'+1)}@=0", 'Soldaki \\(p\\) sağa geçti, \\((p+2x)\\) ortak çıktı.', 'çarpanlar', 0],
      ["@a{p'=-1}@\\ \\Rightarrow\\ p=C-x", 'Türevli çarpan sıfır.', 'türevli', 0],
      ['\\begin{aligned}y&=\\tfrac{(C-x)^2}{2}+2x(C-x)+x^2\\\\&=\\tfrac{C^2}{2}+Cx-\\tfrac{x^2}{2}\\end{aligned}', 'Yerine yazılıp açıldı. Genel çözüm.', 'yerine yaz', 1],
      ['\\begin{aligned}@b{p=-2x}@\\ \\Rightarrow\\ y&=2x^2-4x^2+x^2\\\\&=-x^2\\end{aligned}', 'Türevsiz çarpan sıfır. Yine yerine yazılır. Aykırı çözüm.', 'türevsiz', 2],
    ] },
    { ad: 'Soru 13.20: reel aykırı çözüm yok', F: ZA[3].F, zf: 1, e: [[ZA[3].f, [-2, -1, -0.5, -0.25, 0.25, 0.5, 1, 2]]], L: [
      ['xp^2-2yp-x=0', 'Soru 13.11\'den tek fark son işaret.', 'denklem', 0],
      ['y=\\frac{xp}{2}-\\frac{x}{2p}', '\\(y\\) yalnız bırakıldı.', 'y yi çek', 0],
      ["p=\\frac p2+\\frac x2p'-\\frac{1}{2p}+\\frac{x}{2p^2}p'", "\\(x\\)'e göre türev.", 'türev al', 0],
      ["@b{\\Big(\\frac p2+\\frac{1}{2p}\\Big)}@\\,@a{\\Big(\\frac xpp'-1\\Big)}@=0", 'Toplandı, çarpanlara ayrıldı.', 'çarpanlar', 0],
      ['@a{p=Cx}@\\ \\Rightarrow\\ y=\\frac C2x^2-\\frac{1}{2C}', 'Türevli çarpan: genel çözüm.', 'türevli', 1],
      ['@b{p^2=-1}@', 'Gerçek \\(p\\) yok. Kâğıda bu nedeni yaz: reel aykırı çözüm yoktur.', 'türevsiz', 1],
    ] },
  ];
  OC.forEach((q) => q.L.forEach((r) => (r[2] = r[2].replace('y yi', "y'yi"))));
  V.reg.cozumOynat = function (host) {
    const kap = el('div');
    host.append(kap);
    const s = acilir(kap, 'Soru seç', OC.map((q) => q.ad), () => yukle());
    const SAK = {};
    const P = new V.Player(host, {
      speed: 1,
      stageClass: 'k13-sayfa',
      legend: [['k13-la', '1. çarpan / türevli çarpan'], ['k13-lb', '2. çarpan / türevsiz çarpan']],
      render(f, sure, O) {
        const q = OC[f.q];
        const n = q.L[f.i][3];
        O.stage.innerHTML = `<div class="k13-iki"><div class="k13-satlar">${f.L.map(([t, , ad], j) => `<div class="k13-sat ${j === f.i ? 'on' : ''}"><span class="k13-no">${j + 1}. ${ad}</span><div class="k13-fo">${matd(ren(t))}</div></div>`).join('')}</div><div class="k13-mini">${mini(f.q, n)}<p>${n === 0 ? 'Eğriler çarpanlar çözüldükçe çizilir' : n === 1 ? (q.zf ? 'Genel çözüm' : '1. aile') : q.zf ? 'Genel ve aykırı çözüm' : 'İki aile birlikte'}</p></div></div>`;
        const son = O.stage.querySelector('.k13-satlar').lastElementChild;
        if (sure && son.animate) son.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: sure, easing: 'ease-out' });
      },
    });
    P.card.setAttribute('aria-label', 'Çözüm, adım adım. Sağ ve sol ok tuşları adımı değiştirir.');
    function mini(k, n) {
      const a = k + '-' + n;
      if (SAK[a]) return SAK[a];
      const D = G.duzlem({ W: 260, H: 250, x: [-3.2, 3.2], y: [-3.2, 3.2] });
      OC[k].e.slice(0, n).forEach(([f, L], j) => L.forEach((C) => D.egri((x) => f(x, C), j ? (OC[k].zf ? 'k13-b k13-kal' : 'k13-b') : 'k13-a')));
      return (SAK[a] = D.svg(n ? 'Bulunan çözüm eğrileri' : 'Boş koordinat düzlemi'));
    }
    const yukle = () => {
      const q = +s.value;
      const L = OC[q].L;
      P.load(L.map((r, i) => ({ q, i, L: L.slice(0, i + 1), msg: `<b>${i + 1}. ${r[2]}.</b> ${met(r[1])}` })));
    };
    yukle();
  };

  V.veri13 = { IE, ZA, YS, OC, CK, topla, carp }; // dogrula/konu13.py okur
})();

/* Konu 14 arayüzleri: turTani, dogruZarf, kesimKur, paramGez, clairautOynat */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas } = G;
  const { abs, sqrt, exp, log, sin, cos, acos, round, min, max, PI } = Math;
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));
  const tam = (v) => abs(v * 100 - round(v * 100)) < 1e-7 || tsay(v).includes('frac');
  const esit = (v) => (tam(v) ? '=' : '\\approx') + tsay(v);
  const azalt = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nokta = (x, y) => `(${tsay(x)};\\ ${tsay(y)})`;

  function acilir(ust, ad, liste, sec) {
    const r = el('div', 'k1-ust k14-ust');
    const s = el('select');
    s.setAttribute('aria-label', ad);
    liste.forEach((q, i) => s.append(new Option(q, i)));
    s.onchange = () => sec(+s.value);
    r.append(s);
    ust.append(r);
    return s;
  }
  // [a, b] aralığında n+1 örnek
  const ornek = (a, b, n, f) => Array.from({ length: n + 1 }, (_, i) => f(a + ((b - a) * i) / n));

  // ---------------------------------------------------------------- 1) tür tanıma
  const TUR = [['c', 'Clairaut'], ['l', 'Lagrange'], ['h', 'İkisi de değil']];
  // s: 2. sorunun şıkları, ilki doğru. F, ac: doğrulama betiği için (denklem ve açılmış hâli)
  const TT = [
    { d: "(y')^3+y=xy'", y: 'y=xp-p^3', t: 'c', n: '\\(x\\)\'li tek terim \\(xp\\). Geri kalan \\(-p^3\\) yalnız \\(p\\) içeriyor.', q: '\\(f(p)\\) hangisi?', s: ['-p^3', 'p^3', 'xp-p^3'], sn: '\\(p^3\\) karşıya geçerken işaret değiştirdi. \\(xp\\) terimi \\(f\\)\'ye girmez.' },
    { d: "2xy'-y=\\ln y'", y: 'y=2xp-\\ln p', t: 'l', n: '\\(x\\)\'in katsayısı \\(2p\\). Clairaut olması için tam \\(p\\) olmalıydı.', q: '\\(\\varphi\\) ve \\(\\psi\\) hangisi?', s: ['\\varphi=2p,\\ \\psi=-\\ln p', '\\varphi=2p,\\ \\psi=\\ln p', '\\varphi=p,\\ \\psi=-\\ln p'], sn: '\\(\\varphi\\), \\(x\\)\'in katsayısıdır. \\(\\ln p\\) karşıya eksi geçer.' },
    { d: "y=xy'+x^2", y: 'y=xp+x^2', t: 'h', n: '\\(xp\\) terimi tamam, ama ikinci terimde \\(x\\) var. \\(f\\) yalnız \\(p\\)\'ye bağlı olmalıydı.', q: 'Kalıbı bozan terim hangisi?', s: ['x^2', "xy'", 'y'], sn: 'Bu denklem \\(y\'\\)\'ye göre birinci dereceden, yani lineerdir: \\(y\'-\\frac1x\\,y=-x\\). Konu 7\'deki yolla çözülür.' },
    { d: "xy'-4\\sqrt{y'}-y=0", y: 'y=xp-4\\sqrt p', t: 'c', n: '\\(x\\)\'in katsayısı \\(p\\), geri kalan yalnız \\(p\\). Kök olması kalıbı bozmaz.', q: '\\(f(p)\\) hangisi?', s: ['-4\\sqrt p', '4\\sqrt p', '-4p'], sn: '\\(y\\) karşıya geçti, öteki terimlerin işareti aynı kaldı.' },
    { d: "y=(x+1)(y')^2", y: 'y=xp^2+p^2', t: 'l', n: 'Parantezi aç: \\(x\\)\'in katsayısı \\(p^2\\). \\(p\\) değil, ama yalnız \\(p\\)\'ye bağlı.', q: '\\(\\varphi\\) ve \\(\\psi\\) hangisi?', s: ['\\varphi=p^2,\\ \\psi=p^2', '\\varphi=p,\\ \\psi=p^2', '\\varphi=p^2,\\ \\psi=1'], sn: '\\((x+1)p^2=x\\cdot p^2+p^2\\).' },
    { d: "y'=\\sin(y-xy')", y: 'y=xp+\\arcsin p', t: 'c', n: 'Sinüsün tersi alınınca \\(y-xp=\\arcsin p\\) olur. Clairaut\'a dönüşür.', q: '\\(f(p)\\) hangisi?', s: ['\\arcsin p', '\\sin p', '-\\arcsin p'], sn: '\\(y-xp=f(p)\\) demektir. Eksi işareti yalnız \\(xp\\)\'nin önündeydi.' },
    { d: "y=x^2y'+(y')^2", y: 'y=x^2p+p^2', t: 'h', n: '\\(x\\) birinci kuvvette değil: \\(x^2\\). İki kalıpta da \\(x\\) yalnız birinci kuvvettedir.', q: 'Kalıbı bozan terim hangisi?', s: ["x^2y'", "(y')^2", 'y'], sn: '\\((y\')^2\\) yalnız \\(p\\)\'ye bağlıdır, sorun çıkarmaz.' },
    { d: "y=xy'+y(y')^2", y: 'y=x\\cdot\\frac{p}{1-p^2}', t: 'l', n: 'İki terimde \\(y\\) var. Önce yalnız bırak: \\(y(1-p^2)=xp\\). \\(x\\)\'in katsayısı \\(\\frac{p}{1-p^2}\\).', q: '\\(\\varphi\\) ve \\(\\psi\\) hangisi?', s: ['\\varphi=\\frac{p}{1-p^2},\\ \\psi=0', '\\varphi=p,\\ \\psi=yp^2', '\\varphi=\\frac{p}{1+p^2},\\ \\psi=0'], sn: '\\(\\psi\\) içinde \\(y\\) bulunamaz. \\(yp^2\\) sola geçtiği için paydada eksi var.' },
  ];
  V.reg.turTani = function (host) {
    const c = G.kart(host, 'Clairaut mı, Lagrange mı?');
    const ust = el('div', 'k14-say');
    const den = el('div', 'k14-den');
    const govde = el('div');
    c.append(ust, den, govde);
    let i = 0;
    let adim = 0;
    let ver = null;
    let dogru = 0;
    const odakla = () => {
      const b = govde.querySelector('button:not([disabled])');
      if (b) b.focus({ preventScroll: true });
    };
    function ciz(odak) {
      const D = TT[i];
      ust.innerHTML = `<span>Denklem <b>${i + 1} / ${TT.length}</b></span><span>Doğru cevap: <b>${dogru}</b></span>`;
      den.innerHTML = mat(D.d) + (adim > 0 || ver !== null ? `<div class="k14-alt">${mat('p=y\'')} ve ${mat('y')} yalnız: ${mat(D.y)}</div>` : '');
      govde.innerHTML = '';
      const soru = adim === 0 ? "\\(y'=p\\) yaz, \\(y\\)'yi yalnız bırak. Denklem hangi türden?" : D.q;
      govde.append(el('p', 'k14-soru', met(soru)));
      const sik = el('div', 'k14-sik');
      // 2. adımda şıkların sırası soruya göre döner, doğru cevap hep başta durmaz
      const L = adim === 0 ? TUR : [0, 1, 2].map((k) => (k + i) % 3).map((k) => [k, mat(D.s[k])]);
      const iyi = adim === 0 ? D.t : 0;
      L.forEach(([v, t]) => {
        const b = G.dugme(sik, t, () => {
          ver = v;
          if (v === iyi) dogru++;
          ciz(true);
        }, ver === null ? 'primary-soft' : v === iyi ? 'dogru' : v === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      govde.append(sik);
      const ac = G.canli();
      govde.append(ac);
      if (ver === null) {
        ac.innerHTML = '<p class="gr-not">Önce kendin cevapla, gerekçesi hemen yazılır.</p>';
        return;
      }
      const ok = ver === iyi;
      ac.innerHTML = `<p class="gr-hukum ${ok ? 'ok' : 'kotu'}">${ok ? 'Doğru' : 'Değil. Doğrusu: ' + (adim === 0 ? TUR.find((x) => x[0] === iyi)[1] : mat(D.s[0]))}</p><p>${met(adim === 0 ? D.n : D.sn)}</p>`;
      const son = i === TT.length - 1 && adim === 1;
      const b = G.dugme(govde, adim === 0 ? 'Sonraki soru' : son ? 'Baştan başla' : 'Sıradaki denklem', () => {
        ver = null;
        if (adim === 0) adim = 1;
        else {
          adim = 0;
          i = (i + 1) % TT.length;
          if (son) dogru = 0;
        }
        ciz();
        odakla();
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    ciz();
  };

  // ---------------------------------------------------------------- 2) doğrulardan zarf
  // f, g = f'. pr: C aralığı; z: zarfın p aralıkları; fc: f(C) yazılışı; zt: aykırı çözüm; k: kesim bilgisi
  const kare = (C) => tsay(C * C);
  const FP = [
    { ad: 'f(p) = p²  (Soru 14.1)', t: 'p^2', gt: '2p', f: (p) => p * p, g: (p) => 2 * p, pr: [-2.5, 2.5, 0.25], C: 1, x: [-5, 5], y: [-6, 4], z: [[-2.6, 2.6]], fc: (C) => '+' + kare(C), zt: 'y=-\\frac{x^2}{4}' },
    { ad: 'f(p) = −p²  (Soru 14.15)', t: '-p^2', gt: '-2p', f: (p) => -p * p, g: (p) => -2 * p, pr: [-2.5, 2.5, 0.25], C: 1, x: [-5, 5], y: [-4, 6], z: [[-2.6, 2.6]], fc: (C) => (C ? '-' : '+') + kare(C), zt: 'y=\\frac{x^2}{4}' },
    { ad: 'f(p) = −p³  (Soru 14.10)', t: '-p^3', gt: '-3p^2', f: (p) => -p * p * p, g: (p) => -3 * p * p, pr: [-1.5, 1.5, 0.125], C: 1, x: [-1.5, 6.5], y: [-5, 5], z: [[-1.5, 0], [0, 1.5]], fc: (C) => terim(-C * C * C) || '+0', zt: '27y^2=4x^3' },
    { ad: 'f(p) = −4√p  (Soru 14.14)', t: '-4\\sqrt p', gt: '-\\frac{2}{\\sqrt p}', f: (p) => -4 * sqrt(p), g: (p) => -2 / sqrt(p), pr: [0, 6, 0.25], C: 1, x: [-1.5, 7], y: [-8, 2], z: [[0.07, 14]], fc: (C) => (C ? `-4\\sqrt{${tsay(C)}}` : '+0'), zt: 'y=-\\frac4x\\ (x>0)' },
    { ad: 'f(p) = −ln p  (Soru 14.3)', t: '-\\ln p', gt: '-\\frac1p', f: (p) => -log(p), g: (p) => -1 / p, pr: [0.125, 5, 0.125], C: 1, x: [-1.5, 6], y: [-3, 5], z: [[0.15, 60]], fc: (C) => `-\\ln ${C === 1 ? 1 : `\\left(${tsay(C)}\\right)`}`, zt: 'y=1+\\ln x' },
    { ad: 'f(p) = sin p  (Soru 14.11)', t: '\\sin p', gt: '\\cos p', f: sin, g: cos, pr: [0, 3, 0.125], C: 1.5, x: [-1.8, 1.8], y: [-1.5, 4], z: [[0, PI]], fc: (C) => `+\\sin ${C === 0 ? 0 : `\\left(${tsay(C)}\\right)`}`, zt: 'y=x\\arccos(-x)+\\sqrt{1-x^2}' },
    { ad: 'f(p) = √(1+p²)  (Soru 14.4)', t: '\\sqrt{1+p^2}', gt: '\\frac{p}{\\sqrt{1+p^2}}', f: (p) => sqrt(1 + p * p), g: (p) => p / sqrt(1 + p * p), pr: [-4, 4, 0.25], C: 0.75, x: [-2.4, 2.4], y: [-0.8, 3], z: [[-60, 60]], fc: (C) => `+\\sqrt{${tsay(1 + C * C)}}`, zt: 'y=\\sqrt{1-x^2}' },
    { ad: "f(p) = 2p + 1  (f'' = 0, zarf yok)", t: '2p+1', gt: '2', f: (p) => 2 * p + 1, g: () => 2, pr: [-3, 3, 0.25], C: 1, x: [-6, 3], y: [-4, 6], z: [], fc: (C) => terim(2 * C + 1) || '+0', zt: '' },
  ];
  const zx = (q, p) => -q.g(p);
  const zy = (q, p) => q.f(p) - p * q.g(p);
  const ESIK = 12;
  V.reg.dogruZarf = function (host) {
    const c = G.kart(host, 'Doğrular birikince zarf ortaya çıkar');
    let q = FP[0];
    let C = q.C;
    let iz = new Set([C]);
    let zorla = false;
    let saat = 0;
    acilir(c, 'f(p) seç', FP.map((t) => t.ad), (n) => {
      dur();
      q = FP[n];
      C = q.C;
      iz = new Set([C]);
      zorla = false;
      const i = kC.el.querySelector('input');
      i.min = q.pr[0];
      i.max = q.pr[1];
      i.step = q.pr[2];
      kC.set(C);
      ciz();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const acik = () => q.z.length && (zorla || iz.size >= ESIK);
    const sahne = G.sahne(sol, (W) => {
      const D = G.duzlem({ W, H: round(min(440, max(300, W * 0.88))), x: q.x, y: q.y });
      const [a, b] = q.x;
      iz.forEach((k) => D.cizgi([[a, k * a + q.f(k)], [b, k * b + q.f(k)]], 'k14-iz'));
      if (acik()) q.z.forEach(([u, v]) => D.cizgi(ornek(u, v, 260, (p) => [zx(q, p), zy(q, p)]), 'k14-zarf'));
      D.cizgi([[a, C * a + q.f(C)], [b, C * b + q.f(C)]], 'ana');
      const dx = zx(q, C);
      const dy = zy(q, C);
      if (isFinite(dx) && dx >= a && dx <= b && dy >= q.y[0] && dy <= q.y[1]) D.nokta(dx, dy, 'ok');
      return D.svg(`${q.ad}. ${iz.size} doğru çizili, seçili C = ${say(C, 3)}${acik() ? ', zarf görünüyor' : ''}`);
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kC = G.kaydir(r, 'C =', { min: q.pr[0], max: q.pr[1], step: q.pr[2], val: C, yaz: (v) => say(v, 3) }, (v) => {
      dur();
      C = v;
      iz.add(v);
      ciz();
    });
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    const hepsi = () => ornek(q.pr[0], q.pr[1], round((q.pr[1] - q.pr[0]) / q.pr[2]), (v) => round(v * 1000) / 1000);
    const bo = G.dugme(r2, 'Doğruları sırayla çiz', () => {
      if (saat) {
        dur();
        return ciz();
      }
      const L = hepsi();
      if (azalt()) {
        iz = new Set(L);
        return ciz();
      }
      iz = new Set();
      zorla = false;
      let k = 0;
      bo.textContent = 'Durdur';
      ac.setAttribute('aria-live', 'off'); // canlandırma sırasında ekran okuyucu her kareyi okumasın
      const at = () => {
        C = L[k++];
        iz.add(C);
        kC.set(C);
        if (k < L.length) return sahne(); // yazı yalnız sonda yenilenir
        dur();
        C = q.C;
        kC.set(C);
        ciz();
      };
      ac.innerHTML = '<p class="gr-not">Her adımda C biraz büyüyor ve yeni doğru ekleniyor. Doğruların kenarına bak.</p>';
      saat = setInterval(at, 130);
      at();
    }, 'primary');
    const bz = G.dugme(r2, 'Aykırı çözümü göster', () => {
      zorla = !zorla;
      if (!zorla) iz = new Set([C]);
      ciz();
    }, 'primary-soft');
    G.dugme(r2, 'Temizle', () => {
      dur();
      iz = new Set([C]);
      zorla = false;
      ciz();
    });
    function dur() {
      if (!saat) return;
      clearInterval(saat);
      saat = 0;
      bo.textContent = 'Doğruları sırayla çiz';
      ac.setAttribute('aria-live', 'polite');
    }
    function ciz() {
      sahne();
      bz.disabled = !q.z.length;
      bz.textContent = acik() ? 'Zarfı gizle' : 'Aykırı çözümü göster';
      if (!q.z.length) bz.textContent = 'Aykırı çözüm yok';
      const dx = zx(q, C);
      const dy = zy(q, C);
      let h = `<p>Denklem ve kalın doğru:</p>${matd(`y=xy'+f(y'),\\quad f(p)=${q.t}`)}${matd(`C=${tsay(C)}:\\quad y=${bas(terim(C, 'x')) === '0' ? '0\\cdot x' : bas(terim(C, 'x'))}${q.fc(C)}`)}`;
      if (!q.z.length)
        h += `<p class="gr-hukum ara">Zarf oluşmuyor</p><p>${mat("f'(p)=2")} sabit olduğundan her ${mat('C')} için ${mat("x=-f'(C)=-2")} çıkar. Bütün doğrular aynı ${mat('(-2;\\ 1)')} noktasından geçiyor. ${mat("f''(p)=0")}: aykırı çözüm yok.</p>`;
      else if (!isFinite(dx))
        h += `<p class="gr-hukum ara">Değme noktası yok</p><p>${mat('C=0')} için ${mat("f'(C)")} tanımsız. ${mat('y=0')} doğrusu yine çözümdür, ama eğriye sonlu bir noktada değmez.</p>`;
      else {
        h += `<p>Değme noktası, ${mat("x=-f'(C)")} ve ${mat(`f'(p)=${q.gt}`)} ile:</p>${matd(`x${esit(dx)},\\qquad y=Cx+f(C)${esit(dy)}`)}`;
        const ic = dx >= q.x[0] && dx <= q.x[1] && dy >= q.y[0] && dy <= q.y[1];
        h += ic ? `<p>Yeşil nokta burası. Zarfın bu noktadaki eğimi de ${mat(`p=C=${tsay(C)}`)}. Nokta aynı, eğim aynı: doğru zarfa <b>teğet</b>.</p>` : '<p>Bu nokta çizim alanının dışında kaldı.</p>';
        h += acik()
          ? `<p class="gr-hukum ok">Zarf: ${mat(q.zt)}</p><p>Bu eğri hiçbir ${mat('C')} değeriyle elde edilmez: <b>aykırı çözüm</b>.</p>`
          : `<p class="gr-not">${iz.size} doğru çizildi. ${mat('C')}'yi sürükle ya da sırayla çizdir. ${ESIK} doğrudan sonra doğruların kenarındaki eğri de çizilir.</p>`;
      }
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 3) teğetin kestiği yükseklikten f(p)
  const KE = [
    { ad: 'y = −2x²  (Soru 14.17)', yt: '-2x^2', pt: '-4x', f: (x) => -2 * x * x, g: (x) => -4 * x, xr: [-1.5, 1.5, 0.125], x0: 1, X: [-2, 2], Y: [-5, 5], P: [-6.5, 6.5], B: [-1, 5], h: (p) => (p * p) / 8, ht: '\\frac{p^2}{8}', son: "y=xy'+\\frac{(y')^2}{8}" },
    { ad: 'y = x²/4  (Soru 14.15)', yt: '\\frac{x^2}{4}', pt: '\\frac x2', f: (x) => (x * x) / 4, g: (x) => x / 2, xr: [-4, 4, 0.25], x0: 2, X: [-4.5, 4.5], Y: [-4.5, 4.5], P: [-2.3, 2.3], B: [-4.5, 1], h: (p) => -p * p, ht: '-p^2', son: "y=xy'-(y')^2" },
    { ad: 'y = ln x  (Ek 3)', yt: '\\ln x', pt: '\\frac1x', f: log, g: (x) => 1 / x, xr: [0.25, 5, 0.125], x0: 1, X: [-0.8, 5.5], Y: [-3, 3], P: [-0.5, 4.5], B: [-3, 2], h: (p) => (p > 0 ? -1 - log(p) : NaN), ht: '-1-\\ln p', son: "y=xy'-1-\\ln y'" },
    { ad: 'y = 1/x  (Ek 7)', yt: '\\frac1x', pt: '-\\frac{1}{x^2}', f: (x) => 1 / x, g: (x) => -1 / (x * x), xr: [0.5, 4, 0.125], x0: 1, X: [-0.6, 5], Y: [-0.8, 4.5], P: [-4.4, 0.5], B: [-0.6, 4.6], h: (p) => (p <= 0 ? 2 * sqrt(-p) : NaN), ht: '2\\sqrt{-p}', son: "y=xy'+2\\sqrt{-y'}" },
  ];
  V.reg.kesimKur = function (host) {
    const c = G.kart(host, 'Teğetlerden f(p) nasıl okunur?');
    let q = KE[0];
    let x0 = q.x0;
    let iz = new Set([x0]);
    let goster = false;
    acilir(c, 'Aykırı çözüm seç', KE.map((t) => t.ad), (n) => {
      q = KE[n];
      x0 = q.x0;
      iz = new Set([x0]);
      goster = false;
      const i = kx.el.querySelector('input');
      i.min = q.xr[0];
      i.max = q.xr[1];
      i.step = q.xr[2];
      kx.set(x0);
      ciz();
    });
    const g = el('div', 'k14-cift');
    const a1 = el('div');
    const a2 = el('div');
    a1.append(el('p', 'k14-et', 'Eğri ve teğeti'));
    a2.append(el('p', 'k14-et', 'Her teğet burada bir nokta: eğim ve yükseklik'));
    g.append(a1, a2);
    c.append(g);
    const boy = (W) => round(min(330, max(250, W * 0.86)));
    const s1 = G.sahne(a1, (W) => {
      const D = G.duzlem({ W, H: boy(W), x: q.X, y: q.Y });
      const p = q.g(x0);
      const y = q.f(x0);
      const b = y - x0 * p;
      D.egri((x) => (q.xr[0] > 0 && x < 0.03 ? NaN : q.f(x)), 'ana');
      D.cizgi([[q.X[0], p * q.X[0] + b], [q.X[1], p * q.X[1] + b]], 'k14-teg');
      D.cizgi([[0, 0], [0, b]], 'k14-kes');
      D.nokta(x0, y);
      if (b >= q.Y[0] && b <= q.Y[1]) D.nokta(0, b, 'kotu').yazi(0, b, 'b', 'ayk', x0 < 0 ? 10 : -12, b >= y ? -8 : 17, x0 < 0 ? 'start' : 'end');
      return D.svg(`Eğri, x = ${say(x0, 3)} noktasındaki teğeti ve teğetin y eksenini kestiği yer`);
    });
    const s2 = G.sahne(a2, (W) => {
      const D = G.duzlem({ W, H: boy(W), x: q.P, y: q.B, xad: 'p', yad: 'b' });
      if (goster) D.egri(q.h, 'k14-zarf');
      iz.forEach((x) => D.nokta(q.g(x), q.f(x) - x * q.g(x), 'k14-ufak'));
      D.nokta(q.g(x0), q.f(x0) - x0 * q.g(x0), 'kotu');
      return D.svg(`p ve b düzlemi, ${iz.size} nokta işaretli${goster ? ', f(p) eğrisi çizili' : ''}`);
    });
    const r = el('div', 'gr-kaylar');
    c.append(r);
    const kx = G.kaydir(r, 'Noktanın x değeri:', { min: q.xr[0], max: q.xr[1], step: q.xr[2], val: x0, yaz: (v) => say(v, 3) }, (v) => {
      x0 = v;
      iz.add(v);
      ciz();
    });
    const r2 = el('div', 'viz-row gr-sat');
    c.append(r2);
    G.dugme(r2, 'Bütün noktaları işaretle', () => {
      iz = new Set(ornek(q.xr[0], q.xr[1], round((q.xr[1] - q.xr[0]) / q.xr[2]), (v) => round(v * 1000) / 1000));
      ciz();
    }, 'primary');
    const bf = G.dugme(r2, '', () => {
      goster = !goster;
      ciz();
    }, 'primary-soft');
    const ac = G.canli();
    ac.classList.add('gr-sat');
    c.append(ac);
    function ciz() {
      s1();
      s2();
      bf.textContent = goster ? "f(p)'yi gizle" : "f(p)'yi göster";
      const p = q.g(x0);
      const y = q.f(x0);
      const b = y - x0 * p;
      let h = `<p>${mat(`y=${q.yt}`)} eğrisinde ${mat(`x=${tsay(x0)}`)}:</p>${matd(`p=y'=${q.pt}${esit(p)},\\qquad b=y-xp${esit(b)}`)}<p>Eğimi ${mat(tsay(p))} olan teğet, ${mat('y')} eksenini ${mat(tsay(b))} yüksekliğinde kesiyor. Bu, ${mat(`f\\big(${tsay(p)}\\big)${esit(b)}`)} bilgisidir ve ikinci grafikte bir nokta olur.</p>`;
      h += goster
        ? `<p class="gr-hukum ok">${mat(`f(p)=y-xp=${q.ht}`)}</p><p>Clairaut denklemi: ${mat(q.son)}. Noktaların hepsi bu ${mat('f')}'nin grafiği üzerinde.</p>`
        : `<p class="gr-not">Noktayı yürüt, ikinci grafikteki noktalar çoğalsın. Sonra ${mat('x')}'i ${mat('p')} cinsinden yazıp ${mat('f(p)=y-xp')}'yi kendin bul, düğmeyle karşılaştır.</p>`;
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 4) Lagrange: parametrik eğride gez
  // X, Y: (p, C); dX: dx/dp; uc(C): sivri ucun p değeri
  const LG = [
    { ad: "y = 2xy' + (y')²  (metindeki örnek)", d: "y=2xy'+(y')^2", xt: '\\frac{C}{p^2}-\\frac{2p}{3}', yt: '\\frac{2C}{p}-\\frac{p^2}{3}', X: (p, C) => C / (p * p) - (2 * p) / 3, Y: (p, C) => (2 * C) / p - (p * p) / 3, dX: (p, C) => (-2 * C) / p ** 3 - 2 / 3, uc: (C) => Math.cbrt(-3 * C), pr: [-3, 3], F: (x, y, p) => 2 * x * p + p * p - y, sifir: 1, x: [-4, 6], y: [-4, 6] },
    { ad: "2xy' − y = ln y'  (Soru 14.20)", d: "2xy'-y=\\ln y'", xt: '\\frac1p+\\frac{C}{p^2}', yt: '2+\\frac{2C}{p}-\\ln p', X: (p, C) => 1 / p + C / (p * p), Y: (p, C) => 2 + (2 * C) / p - log(p), dX: (p, C) => -1 / (p * p) - (2 * C) / p ** 3, uc: (C) => -2 * C, pr: [0, 5], F: (x, y, p) => 2 * x * p - log(p) - y, sifir: 0, x: [-3, 6], y: [-3, 6] },
    { ad: "y = 2xy' − (y')²  (Ek 5)", d: "y=2xy'-(y')^2", xt: '\\frac{2p}{3}+\\frac{C}{p^2}', yt: '\\frac{p^2}{3}+\\frac{2C}{p}', X: (p, C) => (2 * p) / 3 + C / (p * p), Y: (p, C) => (p * p) / 3 + (2 * C) / p, dX: (p, C) => 2 / 3 - (2 * C) / p ** 3, uc: (C) => Math.cbrt(3 * C), pr: [-3, 3], F: (x, y, p) => 2 * x * p - p * p - y, sifir: 1, x: [-4, 6], y: [-4, 6] },
  ];
  V.reg.paramGez = function (host) {
    const c = G.kart(host, 'Parametrik çözümde p ile gezin');
    let q = LG[0];
    let C = 1;
    let p = 1;
    acilir(c, 'Lagrange denklemi seç', LG.map((t) => t.ad), (n) => {
      q = LG[n];
      const i = kp.el.querySelector('input');
      i.min = q.pr[0];
      i.max = q.pr[1];
      C = 1;
      p = 1;
      kC.set(C);
      kp.set(p);
      ciz();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const sahne = G.sahne(sol, (W) => {
      const D = G.duzlem({ W, H: round(min(430, max(300, W * 0.88))), x: q.x, y: q.y });
      const kol = (u, v) => D.cizgi(ornek(log(u), log(abs(v)), 400, (s) => exp(s)).map((t) => [q.X(t, C), q.Y(t, C)]).filter(([x, y]) => abs(x) < 60 && abs(y) < 60), 'ana');
      const eksi = () => D.cizgi(ornek(log(0.05), log(9), 400, (s) => -exp(s)).map((t) => [q.X(t, C), q.Y(t, C)]).filter(([x, y]) => abs(x) < 60 && abs(y) < 60), 'iki');
      if (q.sifir) D.cizgi([[q.x[0], 0], [q.x[1], 0]], 'ayk');
      kol(0.02, 900);
      if (q.pr[0] < 0) eksi();
      if (p !== 0) {
        const x = q.X(p, C);
        const y = q.Y(p, C);
        if (x >= q.x[0] && x <= q.x[1] && y >= q.y[0] && y <= q.y[1]) D.teget(x, y, p, '', 46).nokta(x, y, 'ok');
      }
      return D.svg(`${q.ad}: C = ${say(C)} eğrisi${p ? `, p = ${say(p)} noktası` : ''}`);
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kC = G.kaydir(r, 'C =', { min: -2, max: 2, step: 0.25, val: C }, (v) => ((C = v), ciz()));
    const kp = G.kaydir(r, 'p =', { min: q.pr[0], max: q.pr[1], step: 0.05, val: p }, (v) => ((p = v), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    const bu = G.dugme(r2, 'Sivri uca git', () => {
      p = q.uc(C);
      kp.set(p);
      ciz();
    }, 'primary-soft');
    const ucVar = () => C !== 0 && q.uc(C) >= q.pr[0] && q.uc(C) <= q.pr[1] && (q.pr[0] < 0 || q.uc(C) > 0);
    function ciz() {
      sahne();
      bu.disabled = !ucVar();
      let h = `<p>${mat(q.d)} için</p>${matd(`x=${q.xt},\\quad y=${q.yt}`)}`;
      if (p === 0)
        h += q.sifir
          ? `<p class="gr-hukum ara">${mat('p=0')}: payda sıfır</p><p>Formül bu değeri vermez. Denkleme ${mat('p=0')} koyarsan ${mat('y=0')} çıkar ve denklemi sağlar. Bölerken kaybolan çözüm budur, kesikli çizgi.</p>`
          : `<p class="gr-hukum kotu">${mat('p=0')} alınamaz</p><p>${mat('\\ln0')} tanımsız. Bu yüzden ${mat('p-\\varphi(p)=-p=0')} kökünden aykırı çözüm gelmez.</p>`;
      else {
        const x = q.X(p, C);
        const y = q.Y(p, C);
        const d = q.dX(p, C);
        h += `<p>${mat(`C=${tsay(C)}`)}, ${mat(`p=${tsay(p)}`)}:</p>${matd(`x${esit(x)},\\qquad y${esit(y)}`)}`;
        const ic = x >= q.x[0] && x <= q.x[1] && y >= q.y[0] && y <= q.y[1];
        if (!ic) h += '<p>Nokta çizim alanının dışında.</p>';
        if (abs(d) < 1e-6) h += `<p class="gr-hukum ara">${mat('\\frac{dx}{dp}=0')}: sivri uç</p><p>${mat('p')} artarken nokta burada geri döner. Eğri sivrilir, ama teğetin eğimi yine ${mat('p')}'dir.</p>`;
        else h += `<p>${mat(`\\frac{dy}{dx}=\\frac{dy/dp}{dx/dp}=p=${tsay(p)}`)}. Turuncu teğetin eğimi, kaydırıcıdaki sayının kendisi. ${p > 0 ? 'Eğri burada yükseliyor.' : 'Eğri burada alçalıyor.'}</p>`;
        h += `<p class="gr-not">${mat('p')} değişince aynı eğri üzerinde yürürsün. ${mat('C')} değişince <b>başka</b> bir çözüm eğrisine geçersin.</p>`;
      }
      if (q.pr[0] < 0) h += `<p class="k14-kucuk">Yeşil kol ${mat('p>0')}, mor kol ${mat('p<0')}.</p>`;
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 5) çözüm oynatıcısı
  // L satırı: [tex, neden, etiket, çizim düzeyi]. @a{..}@ türevli, @b{..}@ türevsiz çarpan. d: 0 boş, 1 genel, 2 aykırı da
  const ren = (s) => s.replace(/@a\{([^@]*?)\}@/g, '\\textcolor{orange}{$1}').replace(/@b\{([^@]*?)\}@/g, '\\textcolor{blue}{$1}');
  const OY = [
    { ad: 'Soru 14.10: 2025–2026 finali', F: FP[2], cs: [-1.25, -1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1, 1.25], x: [-1.5, 5.5], y: [-4, 4], L: [
      ["(y')^3+y=xy'", 'Verilen denklem. \\(y\\) yalnız değil.', 'denklem', 0],
      ['y=xp-p^3', "\\(y'=p\\) yazıldı, \\(p^3\\) karşıya eksi geçti. Clairaut denklemi, \\(f(p)=-p^3\\).", 'düzenle', 0],
      ["p=p+x\\,p'-3p^2\\,p'", "\\(x\\)'e göre türev. Solda \\(y'=p\\), sağda çarpım ve zincir kuralı.", 'türev al', 0],
      ["@a{p'}@\\,@b{(x-3p^2)}@=0", '\\(p\\)\'ler sadeleşti, \\(p\'\\) paranteze alındı.', 'çarpanlar', 0],
      ["@a{p'=0}@\\ \\Rightarrow\\ p=C\\ \\Rightarrow\\ y=Cx-C^3", 'Türevli çarpan sıfır. \\(p\\) sabit, 2. satıra yazıldı. Genel çözüm.', 'genel', 1],
      ['@b{x=3p^2}@', 'Türevsiz çarpan sıfır. Buradan \\(x\\ge0\\).', 'türevsiz', 1],
      ['y=3p^2\\cdot p-p^3=2p^3', '\\(x\\) yerine \\(3p^2\\) yazıldı. Kökle uğraşmaktan kurtulduk.', 'yerine yaz', 1],
      ['\\begin{aligned}x^3=27p^6,\\ y^2&=4p^6\\\\ \\Rightarrow\\ 27y^2&=4x^3\\end{aligned}', '\\(p^6\\) ortak, yok edildi. Aykırı çözüm.', 'p yok et', 2],
    ] },
    { ad: 'Soru 14.11: 18.06.2025 finali, sinüs', F: FP[5], cs: [0, 0.4, 0.8, 1.2, 1.57, 2, 2.4, 2.8, 3.1], x: [-1.8, 1.8], y: [-1.5, 4], L: [
      ["y=xy'+\\sin(y')", 'Clairaut denklemi, \\(f(p)=\\sin p\\).', 'denklem', 0],
      ['y=xp+\\sin p', "\\(y'=p\\) yazıldı.", 'düzenle', 0],
      ["p=p+x\\,p'+\\cos p\\;p'", '\\(\\sin p\\)\'nin türevi \\(\\cos p\\), arkasında \\(p\'\\).', 'türev al', 0],
      ["@a{p'}@\\,@b{(x+\\cos p)}@=0", '\\(p\\)\'ler sadeleşti.', 'çarpanlar', 0],
      ["@a{p=C}@\\ \\Rightarrow\\ y=Cx+\\sin C", 'Türevli çarpan sıfır. Genel çözüm.', 'genel', 1],
      ['@b{\\cos p=-x}@\\ \\Rightarrow\\ p=\\arccos(-x)', 'Türevsiz çarpan sıfır. \\(|x|\\le1\\), \\(0\\le p\\le\\pi\\) alındı.', 'türevsiz', 1],
      ['\\sin p=\\sqrt{1-x^2}', '\\(\\sin^2p+\\cos^2p=1\\). \\(0\\le p\\le\\pi\\) iken sinüs eksi olmaz.', 'sin p', 1],
      ['y=x\\arccos(-x)+\\sqrt{1-x^2}', '2. satıra yazıldı. Aykırı çözüm.', 'yerine yaz', 2],
    ] },
    { ad: 'Soru 14.12: 08.01.2025 finali', F: { f: (p) => -((p + 1) ** 2), g: (p) => -2 * (p + 1), z: [[-4, 2.5]] }, cs: [-3, -2.5, -2, -1.5, -1, -0.5, 0, 0.5, 1], x: [-4, 6], y: [-4, 6], L: [
      ["y=xy'-(y'+1)^2", 'Clairaut denklemi, \\(f(p)=-(p+1)^2\\). Parantezi açma.', 'denklem', 0],
      ['y=xp-(p+1)^2', "\\(y'=p\\) yazıldı.", 'düzenle', 0],
      ["p=p+x\\,p'-2(p+1)\\,p'", 'Karenin türevi: 2, çarpı içi, çarpı içinin türevi \\(p\'\\).', 'türev al', 0],
      ["@a{p'}@\\,@b{\\big(x-2(p+1)\\big)}@=0", '\\(p\\)\'ler sadeleşti.', 'çarpanlar', 0],
      ["@a{p=C}@\\ \\Rightarrow\\ y=Cx-(C+1)^2", 'Türevli çarpan sıfır. Genel çözüm.', 'genel', 1],
      ['@b{p+1=\\tfrac x2}@\\ \\Rightarrow\\ p=\\tfrac x2-1', 'Türevsiz çarpan sıfır. İntegral <b>alınmaz</b>.', 'türevsiz', 1],
      ['\\begin{aligned}y&=x\\big(\\tfrac x2-1\\big)-\\tfrac{x^2}{4}\\\\&=\\tfrac{x^2}{4}-x\\end{aligned}', '2. satıra yazıldı. Aykırı çözüm.', 'yerine yaz', 2],
    ] },
    { ad: 'Soru 14.14: 05.06.2024 finali, kök', F: FP[3], cs: [0, 0.1, 0.25, 0.5, 1, 1.7, 2.6, 4, 6], x: [-1.5, 7], y: [-7, 2], L: [
      ["xy'-4\\sqrt{y'}-y=0", '\\(y\\) karşıya alınacak.', 'denklem', 0],
      ['y=xp-4\\sqrt p', 'Clairaut denklemi, \\(f(p)=-4\\sqrt p\\), \\(p\\ge0\\).', 'düzenle', 0],
      ["p=p+x\\,p'-\\tfrac{2}{\\sqrt p}\\,p'", "\\((\\sqrt p)'=\\frac{1}{2\\sqrt p}\\,p'\\), \\(4\\) ile çarpınca \\(\\frac{2}{\\sqrt p}\\,p'\\).", 'türev al', 0],
      ["@a{p'}@\\,@b{\\big(x-\\tfrac{2}{\\sqrt p}\\big)}@=0", '\\(p\\)\'ler sadeleşti.', 'çarpanlar', 0],
      ['@a{p=C}@\\ \\Rightarrow\\ y=Cx-4\\sqrt C', 'Türevli çarpan sıfır. Genel çözüm, \\(C\\ge0\\).', 'genel', 1],
      ['@b{\\sqrt p=\\tfrac2x}@\\ \\Rightarrow\\ p=\\tfrac{4}{x^2}', 'Türevsiz çarpan sıfır. Kök artı olduğundan \\(x>0\\).', 'türevsiz', 1],
      ['y=\\tfrac4x-\\tfrac8x=-\\tfrac4x', '2. satıra yazıldı. Aykırı çözüm, \\(x>0\\).', 'yerine yaz', 2],
    ] },
    { ad: 'Soru 14.16: 19.01.2023 finali, logaritma', F: { f: (p) => -log(p + 1), g: (p) => -1 / (p + 1), z: [[-0.85, 40]] }, cs: [-0.8, -0.65, -0.5, -0.25, 0, 0.5, 1, 2, 4], x: [-1, 6], y: [-4, 3], L: [
      ["y=xy'-\\ln(y'+1)", 'Clairaut denklemi. Derecesi yok, ama kalıba uyuyor.', 'denklem', 0],
      ['y=xp-\\ln(p+1)', "\\(y'=p\\) yazıldı. \\(p>-1\\) olmalı.", 'düzenle', 0],
      ["p=p+x\\,p'-\\tfrac{1}{p+1}\\,p'", '\\(\\ln\\)\'in türevi: içinin türevi bölü içi.', 'türev al', 0],
      ["@a{p'}@\\,@b{\\big(x-\\tfrac{1}{p+1}\\big)}@=0", '\\(p\\)\'ler sadeleşti.', 'çarpanlar', 0],
      ['@a{p=C}@\\ \\Rightarrow\\ y=Cx-\\ln(C+1)', 'Türevli çarpan sıfır. Genel çözüm, \\(C>-1\\).', 'genel', 1],
      ['@b{p+1=\\tfrac1x}@\\ \\Rightarrow\\ p=\\tfrac1x-1', 'Türevsiz çarpan sıfır, ters çevrildi. \\(x>0\\).', 'türevsiz', 1],
      ['\\begin{aligned}y&=x\\big(\\tfrac1x-1\\big)-\\ln\\tfrac1x\\\\&=1-x+\\ln x\\end{aligned}', '\\(\\ln\\frac1x=-\\ln x\\). Aykırı çözüm.', 'yerine yaz', 2],
    ] },
    { ad: 'Soru 14.20: 25.05.2015 finali, Lagrange', lag: LG[1], cs: [-1, -0.5, 0, 0.5, 1, 2], x: [-2, 5], y: [-2.5, 5.5], L: [
      ["2xy'-y=\\ln y'", '\\(x\\)\'in katsayısına dikkat.', 'denklem', 0],
      ['y=2xp-\\ln p', '\\(x\\)\'in katsayısı \\(2p\\): Clairaut değil, Lagrange. \\(p>0\\).', 'düzenle', 0],
      ["p=2p+2x\\,p'-\\tfrac1p\\,p'", '\\(x\\)\'e göre türev. Bu kez \\(p\\)\'ler yok olmaz.', 'türev al', 0],
      ["-p=\\big(2x-\\tfrac1p\\big)\\tfrac{dp}{dx}", '\\(2p\\) sola alındı.', 'topla', 0],
      ['\\tfrac{dx}{dp}+\\tfrac2p\\,x=\\tfrac{1}{p^2}', 'Ters çevrildi. Bilinmeyen artık \\(x(p)\\), denklem lineer.', 'ters çevir', 0],
      ['\\mu=p^2:\\quad (p^2x)\'=1', '\\(\\mu=e^{\\int 2/p\\,dp}=p^2\\). Buradaki türev \\(p\\)\'ye göre.', 'çarpan', 0],
      ['@a{x=\\tfrac1p+\\tfrac{C}{p^2}}@', '\\(p^2x=p+C\\), sonra \\(p^2\\)\'ye bölündü. Sabit de bölünür.', 'integral', 0],
      ['@a{y=2+\\tfrac{2C}{p}-\\ln p}@', '2. satırda \\(x\\) yerine yazıldı. İkisi birlikte genel çözüm.', 'y yi bul', 1],
      ['@b{p=0}@\\ \\text{alınamaz}', 'Bölünen \\(-p\\)\'nin kökü \\(p=0\\), ama \\(\\ln0\\) tanımsız. Aykırı çözüm yok.', 'bölen', 1],
    ] },
  ];
  OY.forEach((q) => q.L.forEach((r) => (r[2] = r[2].replace('y yi', "y'yi").replace('p yok', "p'yi yok"))));
  V.reg.clairautOynat = function (host) {
    const kap = el('div');
    host.append(kap);
    const s = acilir(kap, 'Soru seç', OY.map((q) => q.ad), () => yukle());
    const SAK = {};
    const P = new V.Player(host, {
      speed: 1,
      stageClass: 'k13-sayfa',
      legend: [['k13-la', 'türevli çarpan / genel çözüm'], ['k13-lb', 'türevsiz çarpan / aykırı çözüm']],
      render(f, sure, O) {
        const q = OY[f.q];
        const n = q.L[f.i][3];
        O.stage.innerHTML = `<div class="k13-iki"><div class="k13-satlar">${f.L.map(([t, , ad], j) => `<div class="k13-sat ${j === f.i ? 'on' : ''}"><span class="k13-no">${j + 1}. ${ad}</span><div class="k13-fo">${matd(ren(t))}</div></div>`).join('')}</div><div class="k13-mini">${mini(f.q, n)}<p>${n === 0 ? 'Çözüm bulundukça çizilir' : n === 1 ? (q.lag ? 'Genel çözüm eğrileri' : 'Genel çözüm: doğrular') : 'Aykırı çözüm, doğruların zarfı'}</p></div></div>`;
        const son = O.stage.querySelector('.k13-satlar').lastElementChild;
        if (sure && son.animate) son.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: sure, easing: 'ease-out' });
      },
    });
    P.card.setAttribute('aria-label', 'Çözüm, adım adım. Sağ ve sol ok tuşları adımı değiştirir.');
    function mini(k, n) {
      const a = k + '-' + n;
      if (SAK[a]) return SAK[a];
      const q = OY[k];
      const D = G.duzlem({ W: 260, H: 250, x: q.x, y: q.y });
      if (n > 0 && q.lag) q.cs.forEach((C) => D.cizgi(ornek(log(0.05), log(900), 300, (t) => exp(t)).map((p) => [q.lag.X(p, C), q.lag.Y(p, C)]).filter(([x, y]) => abs(x) < 40 && abs(y) < 40), 'k13-a'));
      else if (n > 0) q.cs.forEach((C) => D.cizgi(q.x.map((x) => [x, C * x + q.F.f(C)]), 'k13-a'));
      if (n > 1) q.F.z.forEach(([u, v]) => D.cizgi(ornek(u, v, 260, (p) => [zx(q.F, p), zy(q.F, p)]), 'k13-b k13-kal'));
      return (SAK[a] = D.svg(n ? 'Bulunan çözüm eğrileri' : 'Boş koordinat düzlemi'));
    }
    const yukle = () => {
      const q = +s.value;
      const L = OY[q].L;
      P.load(L.map((r, i) => ({ q, i, L: L.slice(0, i + 1), msg: `<b>${i + 1}. ${r[2]}.</b> ${met(r[1])}` })));
    };
    yukle();
  };

  V.veri14 = { TT, FP, KE, LG, OY, zx, zy }; // dogrula/konu14.py okur
})();

/* Konu 15 arayüzleri: aralikBul, superpoz, bagimliMi, wronskianGor, kosulCoz */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas, par } = G;
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t)); // "\( ... \)" parçalarını formüle çevir
  const S = Infinity;

  function secmeli(c, ad, liste, fn) {
    const u = el('div', 'k1-ust k15-ust');
    const s = el('select');
    s.setAttribute('aria-label', ad);
    liste.forEach((t, i) => s.append(new Option(t, i)));
    s.onchange = () => fn(+s.value);
    u.append(s);
    c.append(u);
    return s;
  }
  const gosterge = (L) => `<ul class="k15-gos">${L.map(([k, t]) => `<li><i class="${k}"></i>${t}</li>`).join('')}</ul>`;
  const iki = (c) => {
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    return [g, sol];
  };

  // ---------------------------------------------------------------- 1) varlık ve teklik aralığı
  // s: satırlar. ad = grafikte görünen yazı, iz = sürekli (ve a0 için sıfırdan farklı) olduğu açık aralıklar, n(x0) = bozulma nedeni
  const AR = [
    {
      ad: 'x²y″ − 2xy′ + 9y = √(x − 1)', d: "x^2y''-2xy'+9y=\\sqrt{x-1}", x0: 2,
      s: [
        { ad: 'a₀ = x²,  sıfır değil', iz: [[-S, 0], [0, S]], n: () => '\\(a_0(0)=0^2=0\\). En yüksek türevin katsayısı sıfırlandı.' },
        { ad: 'a₁ = −2x,  a₂ = 9', iz: [[-S, S]] },
        { ad: 'b = √(x − 1)', iz: [[1, S]], n: (x) => (x === 1 ? '\\(x_0=1\\) noktasında \\(b=0\\) hesaplanır, ama bu nokta bölgenin <b>ucudur</b>. Solunda \\(b\\) tanımsız olduğu için 1 noktasını içine alan açık aralık yok.' : `Kökün içi \\(${tsay(x)}-1=${tsay(x - 1)}\\) eksi, \\(b\\) tanımsız.`) },
      ],
    },
    {
      ad: '(x² − 4)y″ + ln(x + 1)y′ + y/(x − 5) = √(8 − x)', d: "(x^2-4)\\,y''+\\ln(x+1)\\,y'+\\frac{1}{x-5}\\,y=\\sqrt{8-x}", x0: 0,
      s: [
        { ad: 'a₀ = x² − 4,  sıfır değil', iz: [[-S, -2], [-2, 2], [2, S]], n: (x) => `\\(a_0(${tsay(x)})=4-4=0\\). En yüksek türevin katsayısı sıfırlandı.` },
        { ad: 'a₁ = ln(x + 1)', iz: [[-1, S]], n: (x) => `Logaritmanın içi \\(${tsay(x)}+1=${tsay(x + 1)}\\). Sıfırdan büyük olmalıydı.` },
        { ad: 'a₂ = 1/(x − 5)', iz: [[-S, 5], [5, S]], n: () => 'Payda \\(5-5=0\\).' },
        { ad: 'b = √(8 − x)', iz: [[-S, 8]], n: (x) => (x === 8 ? '\\(x_0=8\\) kökün tanım bölgesinin <b>ucudur</b>. Sağında \\(b\\) tanımsız, 8 noktasını içine alan açık aralık yok.' : `Kökün içi \\(8-${tsay(x)}=${tsay(8 - x)}\\) eksi.`) },
      ],
    },
    {
      ad: 'x³y‴ − 4x²y″ + 8xy′ − 8y = 0', d: "x^3y'''-4x^2y''+8xy'-8y=0", x0: 1,
      s: [
        { ad: 'a₀ = x³,  sıfır değil', iz: [[-S, 0], [0, S]], n: () => '\\(a_0(0)=0^3=0\\). En yüksek türevin katsayısı sıfırlandı.' },
        { ad: 'a₁ = −4x²,  a₂ = 8x,  a₃ = −8', iz: [[-S, S]] },
        { ad: 'b = 0', iz: [[-S, S]] },
      ],
    },
    {
      ad: '(x − 1)y‴ + y′/(x + 2) + √(x + 4)·y = eˣ', d: "(x-1)\\,y'''+\\frac{1}{x+2}\\,y'+\\sqrt{x+4}\\,y=e^x", x0: 3,
      s: [
        { ad: 'a₀ = x − 1,  sıfır değil', iz: [[-S, 1], [1, S]], n: () => '\\(a_0(1)=1-1=0\\). En yüksek türevin katsayısı sıfırlandı.' },
        { ad: 'a₁ = 0  (y″ terimi yok)', iz: [[-S, S]] },
        { ad: 'a₂ = 1/(x + 2)', iz: [[-S, -2], [-2, S]], n: () => 'Payda \\(-2+2=0\\).' },
        { ad: 'a₃ = √(x + 4)', iz: [[-4, S]], n: (x) => (x === -4 ? '\\(x_0=-4\\) kökün tanım bölgesinin <b>ucudur</b>, açık aralığın içinde olamaz.' : `Kökün içi \\(${tsay(x)}+4=${tsay(x + 4)}\\) eksi.`) },
        { ad: 'b = eˣ', iz: [[-S, S]] },
      ],
    },
    {
      ad: 'y″ − 2y′ + 5y = 0', d: "y''-2y'+5y=0", x0: 0,
      s: [
        { ad: 'a₀ = 1,  sıfır değil', iz: [[-S, S]] },
        { ad: 'a₁ = −2,  a₂ = 5', iz: [[-S, S]] },
        { ad: 'b = 0', iz: [[-S, S]] },
      ],
    },
  ];
  const kesis = (L) => L.reduce((A, B) => A.flatMap(([a, b]) => B.map(([c, d]) => [Math.max(a, c), Math.min(b, d)]).filter(([p, q]) => p < q)), [[-S, S]]);
  const icinde = (iz, x) => iz.find(([a, b]) => a < x && x < b);
  const araTex = ([a, b]) => `\\left(${a === -S ? '-\\infty' : tsay(a)},\\ ${b === S ? '\\infty' : tsay(b)}\\right)`;

  V.reg.aralikBul = function (host) {
    const c = G.kart(host, 'Çözümün var ve tek olduğu aralığı bul');
    let D = AR[0];
    let x0 = D.x0;
    secmeli(c, 'Denklem seç', AR.map((a, i) => `${i + 1}. ${a.ad}`), (i) => {
      D = AR[i];
      x0 = D.x0;
      kx.set(x0);
      ciz();
    });
    const den = el('div', 'k15-den');
    c.append(den);
    const [g, sol] = iki(c);
    const [A, B] = [-5.5, 9.5];
    const olc = (W) => ({ sx: (x) => 12 + ((Math.min(B, Math.max(A, x)) - A) / (B - A)) * (W - 24), tx: (p) => A + ((p - 12) / (W - 24)) * (B - A) });
    const sahne = G.sahne(sol, (W) => {
      const { sx } = olc(W);
      const n = (v) => v.toFixed(1);
      const ort = kesis(D.s.map((q) => q.iz));
      const H = 46 * (D.s.length + 1) + 44;
      let h = '';
      const satir = (iz, i, ad, kls, akls) => {
        const y = 46 * i + 32;
        h += `<text class="k15-ad ${akls}" x="12" y="${y - 11}">${ad}</text><line class="k15-ray" x1="12" x2="${W - 12}" y1="${y}" y2="${y}"/>`;
        iz.forEach((q) => (h += `<line class="${typeof kls === 'function' ? kls(q) : kls}" x1="${n(sx(q[0]))}" x2="${n(sx(q[1]))}" y1="${y}" y2="${y}"/>`));
        new Set(iz.flat().filter(isFinite)).forEach((u) => (h += `<circle class="k15-bos" cx="${n(sx(u))}" cy="${y}" r="5"/>`));
      };
      D.s.forEach((q, i) => satir(q.iz, i, q.ad, 'k15-band', icinde(q.iz, x0) ? '' : 'bozuk'));
      satir(ort, D.s.length, 'ortak kısım', (q) => 'k15-ortak' + (q[0] < x0 && x0 < q[1] ? ' sec' : ''), 'ortak');
      const ye = H - 32;
      h += `<path class="gr-eks" d="M8,${ye}H${W - 6}m-6,-4l6,4l-6,4"/>`;
      for (let x = -5; x <= 9; x++) {
        h += `<line class="gr-eks" x1="${n(sx(x))}" x2="${n(sx(x))}" y1="${ye - 3}" y2="${ye + 3}"/>`;
        if (W > 420 || x % 2 === 0) h += `<text class="gr-t" text-anchor="middle" x="${n(sx(x))}" y="${ye + 17}">${say(x)}</text>`;
      }
      const iyi = icinde(ort, x0);
      h = `<line class="k15-x0" x1="${n(sx(x0))}" x2="${n(sx(x0))}" y1="24" y2="${ye}"/>${h}<circle class="gr-n ${iyi ? 'ok' : 'kotu'}" cx="${n(sx(x0))}" cy="${ye}" r="6"/>`;
      return `<svg class="gr-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Koşulların sayı doğrusunda ortak kısmı, x0 = ${say(x0)}">${h}</svg>`;
    }, (px, py, W) => {
      x0 = Math.min(9, Math.max(-5, Math.round(olc(W).tx(px) * 2) / 2));
      kx.set(x0);
      ciz();
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kx = G.kaydir(r, 'x₀ =', { min: -5, max: 9, step: 0.5, val: x0 }, (v) => ((x0 = v), ciz()));
    function ciz() {
      den.innerHTML = mat(D.d);
      sahne();
      const ort = kesis(D.s.map((q) => q.iz));
      const I = icinde(ort, x0);
      let h = `<p>Başlangıç noktası ${mat(`x_0=${tsay(x0)}`)}.</p>`;
      if (I) {
        h += `<p class="gr-hukum ok">Çözüm var ve tek</p><p>${mat('x_0')}, ortak kısmın şu parçasının içinde:</p>${matd(`I=${araTex(I)}`)}<p>Bütün fonksiyonlar burada sürekli ve ${mat('a_0')} sıfır değil. Çözüm bu aralığın <b>tamamında</b> geçerlidir.</p>`;
        const uc = I.filter(isFinite);
        h += uc.length
          ? `<p>${uc.map((u) => mat(`x=${tsay(u)}`)).join(' ve ')} geçilemez: orada en az bir koşul bozuluyor.${ort.length > 1 ? ' Ortak kısmın öteki parçaları ayrı problemlerdir, cevaba yazılmaz.' : ''}</p>`
          : '<p>Hiçbir koşul kısıt getirmedi, aralık bütün sayı doğrusudur.</p>';
      } else {
        const boz = D.s.filter((q) => !icinde(q.iz, x0));
        h += `<p class="gr-hukum kotu">Garanti yok</p>${boz.map((q) => `<p>${met(q.n(x0))}</p>`).join('')}<p class="gr-not">${boz.some((q) => q.ad.startsWith('a₀') ) && boz.length === 1 ? 'Teorem burada uygulanamaz. Bu, çözüm kesin yok demek değildir: teorem yalnız garanti vermez.' : mat('x_0') + ' değerini yeşil bir parçanın içine taşı.'}</p>`;
      }
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 2) süperpozisyon
  // kal(x,c1,c2) = birleşim denkleme konunca sol taraf eksi sağ taraf
  const SP = [
    { ad: 'y″ + y = 0', d: "y''+y=0", y1: '\\cos x', y2: '\\sin x', a: Math.cos, b: Math.sin, x: [-6.5, 6.5], y: [-5, 5], kal: () => 0, tur: 'hom' },
    { ad: 'x²y″ − 6xy′ + 12y = 0', d: "x^2y''-6xy'+12y=0", y1: 'x^3', y2: 'x^4', a: (x) => x ** 3, b: (x) => x ** 4, x: [-2.2, 2.2], y: [-6, 6], kal: () => 0, tur: 'hom' },
    { ad: 'y″ + y = x  (homojen değil)', d: "y''+y=x", y1: 'x', y2: '(x+2\\sin x)', a: (x) => x, b: (x) => x + 2 * Math.sin(x), x: [-6.5, 6.5], y: [-8, 8], kal: (x, p, q) => (p + q - 1) * x, tur: 'nh' },
    { ad: '(y′)² = 4y  (lineer değil)', d: "(y')^2=4y", y1: 'x^2', y2: '(x-2)^2', a: (x) => x * x, b: (x) => (x - 2) ** 2, x: [-2.5, 4.5], y: [-9, 9], kal: (x, p, q) => (2 * p * x + 2 * q * (x - 2)) ** 2 - 4 * (p * x * x + q * (x - 2) ** 2), tur: 'nl' },
  ];
  V.reg.superpoz = function (host) {
    const c = G.kart(host, 'İki çözümü birleştir: sonuç yine çözüm mü?');
    let D = SP[0];
    let [c1, c2] = [2, 1];
    secmeli(c, 'Denklem seç', SP.map((a, i) => `${i + 1}. ${a.ad}`), (i) => ((D = SP[i]), ciz()));
    const [g, sol] = iki(c);
    const sahne = G.sahne(sol, (W) => {
      const P = G.duzlem({ W, H: Math.round(Math.min(380, Math.max(270, W * 0.74))), x: D.x, y: D.y });
      P.egri(D.a, 'aile').egri(D.b, 'k15-uc');
      P.egri((x) => c1 * D.a(x) + c2 * D.b(x), 'ana');
      P.egri((x) => D.kal(x, c1, c2), 'ayk');
      return P.svg(`Birleşim eğrisi ve denklemde artan kısım, c1 = ${say(c1)}, c2 = ${say(c2)}`);
    });
    const gos = el('div');
    sol.append(gos);
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const k1 = G.kaydir(r, 'c₁ =', { min: -3, max: 3, step: 0.5, val: c1 }, (v) => ((c1 = v), ciz()));
    const k2 = G.kaydir(r, 'c₂ =', { min: -3, max: 3, step: 0.5, val: c2 }, (v) => ((c2 = v), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    const ayar = (a, b) => (k1.set((c1 = a)), k2.set((c2 = b)), ciz());
    G.dugme(r2, 'Yalnız y₁', () => ayar(1, 0), 'primary-soft');
    G.dugme(r2, 'Yalnız y₂', () => ayar(0, 1), 'primary-soft');
    G.dugme(r2, 'Topla: y₁ + y₂', () => ayar(1, 1), 'primary-soft');
    function ciz() {
      sahne();
      gos.innerHTML = gosterge([['aile', mat('y_1=' + D.y1.replace(/^\((.*)\)$/, '$1'))], ['uc', mat('y_2=' + D.y2.replace(/^\((.*)\)$/, '$1'))], ['ana', 'birleşim'], ['ayk', 'artan kısım (sol − sağ)']]);
      const y = bas(terim(c1, D.y1) + terim(c2, D.y2));
      let h = `<p>Denklem ${mat(D.d)}. ${mat('y_1')} ve ${mat('y_2')} ayrı ayrı çözüm.</p>${matd('y=' + y)}`;
      if (D.tur === 'hom') {
        h += `<p>Sol tarafa koyunca parçalar ayrılır:</p>${matd(`${par(c1)}\\cdot\\underbrace{0}_{y_1\\text{'den}}+${par(c2)}\\cdot\\underbrace{0}_{y_2\\text{'den}}=0`)}<p class="gr-hukum ok">Çözüm</p>`;
        h += c1 === 0 && c2 === 0 ? `<p>İki sabit de sıfır: aşikâr çözüm ${mat('y=0')}. O da homojen denklemin çözümüdür.</p>` : '<p>Sabitleri nasıl seçersen seç kesikli kırmızı çizgi sıfırda kalır. Denklem hem <b>lineer</b> hem <b>homojen</b>, süperpozisyon çalışıyor.</p>';
      } else if (D.tur === 'nh') {
        const t = c1 + c2;
        h += `<p>Her çözüm sol taraftan ${mat('x')} çıkarır. Birleşim ise şunu çıkarır:</p>${matd(`${par(c1)}\\cdot x+${par(c2)}\\cdot x=${t === 0 ? '0' : bas(terim(t, 'x'))}`)}`;
        h += t === 1
          ? `<p class="gr-hukum ok">Çözüm, çünkü c₁ + c₂ = 1</p><p>Sağ taraf tam ${mat('x')} çıktı. Bu özel bir durumdur, sabitler serbest değil.</p>`
          : `<p class="gr-hukum kotu">Çözüm değil</p><p>Sağ tarafta ${mat('x')} istenirken ${mat(t === 0 ? '0' : bas(terim(t, 'x')))} çıktı. Denklem homojen olmadığı için sağ taraf da ${mat('c_1+c_2')} katına çıkıyor.</p>`;
        if (t === 0) h += `<p class="gr-not">Sonuç 0: bu birleşim <b>homojen</b> denklemin çözümü. İki çözümün farkı hep böyledir.</p>`;
      } else {
        const sf = c1 * c1 === c1 && c2 * c2 === c2 && c1 * c2 === 0;
        h += sf
          ? `<p class="gr-hukum ok">Çözüm</p><p>${c1 + c2 === 0 ? 'İki sabit de sıfır: ' + mat('y=0') + ' denklemi sağlıyor.' : 'Bu, verilen çözümlerden birinin kendisi. Şimdi sabiti 2 yap ya da ikisini topla.'}</p>`
          : `<p class="gr-hukum kotu">Çözüm değil</p><p>${c1 && c2 ? `Kare açılınca ${mat("2c_1c_2\\,y_1'y_2'")} çapraz terimi doğuyor, sağ tarafta karşılığı yok.` : `Türevin karesi katsayıyı ${mat(G.uslu(c1 || c2, 2) + '=' + tsay((c1 || c2) ** 2))} yapıyor, sağ tarafta ise katsayı ${mat(tsay(c1 || c2))} kalıyor.`} Denklem lineer olmadığı için süperpozisyon çalışmıyor.</p>`;
      }
      ac.innerHTML = h;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 3) bağımlı mı?
  const BG = [
    { ad: '1, sin²x, cos²x', f: [['1', () => 1], ['\\sin^2x', (x) => Math.sin(x) ** 2], ['\\cos^2x', (x) => Math.cos(x) ** 2]], x: [-4, 4], y: [-4, 4], bag: [-1, 1, 1], n: 'Bağıntı \\(\\sin^2x+\\cos^2x=1\\) özdeşliğinden gelir.' },
    { ad: 'eˣ, 3eˣ', f: [['e^x', Math.exp], ['3e^x', (x) => 3 * Math.exp(x)]], x: [-3, 2], y: [-6, 6], bag: [3, -1], n: 'İkinci fonksiyon birincinin 3 katı.' },
    { ad: '1, x, 2x − 3', f: [['1', () => 1], ['x', (x) => x], ['(2x-3)', (x) => 2 * x - 3]], x: [-4, 4], y: [-7, 7], bag: [3, -2, 1], n: '\\(2x-3\\) zaten \\(x\\) ile \\(1\\) fonksiyonlarından kurulmuş.' },
    { ad: 'x, x²', f: [['x', (x) => x], ['x^2', (x) => x * x]], x: [-3, 3], y: [-6, 6], n: '\\(x=1\\) koy: \\(c_1+c_2=0\\). \\(x=-1\\) koy: \\(-c_1+c_2=0\\). Topla: \\(c_2=0\\), sonra \\(c_1=0\\). Başka seçim yok.' },
    { ad: 'eˣ, e⁻ˣ', f: [['e^x', Math.exp], ['e^{-x}', (x) => Math.exp(-x)]], x: [-3, 3], y: [-6, 6], n: '\\(x=0\\) koy: \\(c_1+c_2=0\\). Türevini alıp \\(x=0\\) koy: \\(c_1-c_2=0\\). Topla: \\(c_1=0\\), sonra \\(c_2=0\\). Başka seçim yok.' },
  ];
  V.reg.bagimliMi = function (host) {
    const c = G.kart(host, 'Birleşimi sıfıra yapıştırabilir misin?');
    let D = BG[0];
    let C = [1, 1, 1];
    let ac2 = false; // neden açıldı mı
    secmeli(c, 'Fonksiyon kümesi seç', BG.map((a, i) => `${i + 1}. ${a.ad}`), (i) => {
      D = BG[i];
      ayar([1, 1, 1]);
    });
    const [g, sol] = iki(c);
    const KL = ['aile', 'k15-uc', 'iki'];
    const top = (x) => D.f.reduce((s, q, i) => s + C[i] * q[1](x), 0);
    const sahne = G.sahne(sol, (W) => {
      const P = G.duzlem({ W, H: Math.round(Math.min(360, Math.max(260, W * 0.7))), x: D.x, y: D.y });
      D.f.forEach((q, i) => P.egri(q[1], KL[i]));
      P.egri(top, 'ana');
      return P.svg('Fonksiyonlar ve seçilen birleşimleri');
    });
    const gos = el('div');
    sol.append(gos);
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const K = ['c₁ =', 'c₂ =', 'c₃ ='].map((ad, i) => G.kaydir(r, ad, { min: -3, max: 3, step: 1, val: 1 }, (v) => ((C[i] = v), ciz())));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    G.dugme(r2, 'Nedenini göster', () => {
      ac2 = true;
      if (D.bag) D.bag.forEach((v, i) => K[i].set((C[i] = v)));
      ciz();
    }, 'primary-soft');
    G.dugme(r2, 'Hepsini sıfırla', () => {
      C = [0, 0, 0];
      K.forEach((k) => k.set(0));
      ciz();
    });
    function ayar(L) {
      C = L.slice();
      ac2 = false;
      K.forEach((k, i) => k.set(C[i]));
      ciz();
    }
    function ciz() {
      K[2].goster(D.f.length > 2);
      sahne();
      gos.innerHTML = gosterge(D.f.map((q, i) => [['aile', 'uc', 'iki'][i], mat(q[0].replace(/^\((.*)\)$/, '$1'))]).concat([['ana', 'birleşim']]));
      const cc = C.slice(0, D.f.length);
      const hep0 = cc.every((v) => v === 0);
      const sifir = [-1.7, -0.6, 0, 0.9, 1.8].every((x) => Math.abs(top(x)) < 1e-9);
      const ifade = bas(cc.map((v, i) => (D.f[i][0] === '1' ? terim(v) : terim(v, D.f[i][0]))).join(''));
      let h = `<p>Birleşim:</p>${matd(ifade + (sifir ? '=0' : ''))}`;
      if (hep0) h += '<p class="gr-hukum ara">Bu sayılmaz</p><p>Bütün sabitler sıfırken sonuç her zaman sıfırdır, hangi fonksiyonlar olursa olsun. En az bir sabit sıfırdan farklı olmalı.</p>';
      else if (sifir) h += `<p class="gr-hukum ok">Bağıntı bulundu: lineer bağımlı</p><p>Sabitlerin hepsi sıfır değil, ama birleşim her ${mat('x')} için sıfır. ${met(D.n)}</p>`;
      else {
        const x1 = [1, 0, -1, 2].find((x) => Math.abs(top(x)) > 1e-9);
        h += `<p class="gr-hukum kotu">Sıfır değil</p><p>Örneğin ${mat(`x=${x1}`)} için değer ${Number.isInteger(top(x1)) ? '' : 'yaklaşık '}${mat(tsay(top(x1)))}. Tek bir noktada sıfır olması yetmez, eğri <b>baştan sona</b> eksene yapışmalı.</p>`;
        if (!D.bag && ac2) h += `<p class="gr-hukum ara">Olmaz: lineer bağımsız</p><p>${met(D.n)}</p>`;
        else h += '<p class="gr-not">Birkaç seçim dene. Olmuyorsa nedenini aç.</p>';
      }
      ac.innerHTML = h;
    }
    ayar([1, 1, 1]);
  };

  // ---------------------------------------------------------------- 4) Wronskian
  // m: satır satır [tex, işlev]; a: açılış adımları [açıklama, tex]; w: W(x)
  const E = Math.exp;
  const { sin, cos } = Math;
  const WS = [
    {
      ad: 'x³, x⁴', den: "x^2y''-6xy'+12y=0", x: [-2, 2], y: [-2, 8], x0: 1, w: (x) => x ** 6,
      m: [[['x^3', (x) => x ** 3], ['x^4', (x) => x ** 4]], [['3x^2', (x) => 3 * x * x], ['4x^3', (x) => 4 * x ** 3]]],
      a: [['Köşegenleri çarp, çıkar', 'x^3\\cdot4x^3-x^4\\cdot3x^2'], ['Üsleri topla', '4x^6-3x^6'], ['Sonuç', 'W=x^6']],
      s: 'bag', n: '\\(x\\neq0\\) için \\(W\\neq0\\). \\(x=0\\) noktasında \\(W=0\\), ama orada \\(a_0=x^2\\) de sıfırdır, nokta çalışma aralığına girmez.',
    },
    {
      ad: 'sin x, cos x, 1', den: "y'''+y'=0", x: [-4, 4], y: [-3, 3], x0: 0, w: () => -1,
      m: [[['\\sin x', sin], ['\\cos x', cos], ['1', () => 1]], [['\\cos x', cos], ['-\\sin x', (x) => -sin(x)], ['0', () => 0]], [['-\\sin x', (x) => -sin(x)], ['-\\cos x', (x) => -cos(x)], ['0', () => 0]]],
      a: [['Üçüncü sütuna göre aç, iki sıfır var', '1\\cdot\\begin{vmatrix}\\cos x&-\\sin x\\\\-\\sin x&-\\cos x\\end{vmatrix}'], ['Köşegenler', '-\\cos^2x-\\sin^2x'], ['Özdeşlik: kareler toplamı 1', 'W=-1']],
      s: 'bag', n: '\\(W\\) sabit ve sıfırdan farklı. İşaretin eksi olması önemli değil.',
    },
    {
      ad: 'eˣ cos 2x, eˣ sin 2x', den: "y''-2y'+5y=0", x: [-2, 1.5], y: [-2, 12], x0: 0, w: (x) => 2 * E(2 * x),
      m: [[['e^x\\cos2x', (x) => E(x) * cos(2 * x)], ['e^x\\sin2x', (x) => E(x) * sin(2 * x)]], [['e^x(\\cos2x-2\\sin2x)', (x) => E(x) * (cos(2 * x) - 2 * sin(2 * x))], ['e^x(\\sin2x+2\\cos2x)', (x) => E(x) * (sin(2 * x) + 2 * cos(2 * x))]]],
      a: [['Her sütundan \\(e^x\\) çıkar', 'e^{2x}\\begin{vmatrix}\\cos2x&\\sin2x\\\\\\cos2x-2\\sin2x&\\sin2x+2\\cos2x\\end{vmatrix}'], ['Çarp, \\(\\sin2x\\cos2x\\) terimleri gider', 'e^{2x}(2\\cos^22x+2\\sin^22x)'], ['Özdeşlik', 'W=2e^{2x}']],
      s: 'bag', n: '\\(e^{2x}\\) hiçbir yerde sıfır olmaz. Grafik sola gidince eksene yaklaşır ama değmez.',
    },
    {
      ad: 'eˣ, xeˣ, e⁻²ˣ', den: "y'''-3y'+2y=0", x: [-2, 2], y: [-2, 12], x0: 0, w: () => 9,
      m: [[['e^x', E], ['xe^x', (x) => x * E(x)], ['e^{-2x}', (x) => E(-2 * x)]], [['e^x', E], ['(1+x)e^x', (x) => (1 + x) * E(x)], ['-2e^{-2x}', (x) => -2 * E(-2 * x)]], [['e^x', E], ['(2+x)e^x', (x) => (2 + x) * E(x)], ['4e^{-2x}', (x) => 4 * E(-2 * x)]]],
      a: [['Sütunlardan \\(e^x\\cdot e^x\\cdot e^{-2x}=1\\) çıkar', '\\begin{vmatrix}1&x&1\\\\1&1+x&-2\\\\1&2+x&4\\end{vmatrix}'], ['2. ve 3. satırdan 1. satırı çıkar', '\\begin{vmatrix}1&x&1\\\\0&1&-3\\\\0&2&3\\end{vmatrix}'], ['Birinci sütuna göre aç', 'W=3+6=9']],
      s: 'bag', n: 'Sayılar \\(x\\) ile değişiyor, ama determinant hep 9.',
    },
    {
      ad: 'x, x², x⁴', den: "x^3y'''-4x^2y''+8xy'-8y=0", x: [-1.6, 1.6], y: [-3, 12], x0: 1, w: (x) => 6 * x ** 4,
      m: [[['x', (x) => x], ['x^2', (x) => x * x], ['x^4', (x) => x ** 4]], [['1', () => 1], ['2x', (x) => 2 * x], ['4x^3', (x) => 4 * x ** 3]], [['0', () => 0], ['2', () => 2], ['12x^2', (x) => 12 * x * x]]],
      a: [['Birinci sütuna göre aç', 'x\\,(24x^3-8x^3)-1\\cdot(12x^4-2x^4)'], ['Parantezleri topla', '16x^4-10x^4'], ['Sonuç', 'W=6x^4']],
      s: 'bag', n: '\\(x\\neq0\\) için \\(W\\neq0\\). \\(x=0\\) noktasında \\(a_0=x^3\\) de sıfırdır.',
    },
    {
      ad: 'eˣ, 3eˣ', den: "y''-y=0", x: [-2, 2], y: [-3, 3], x0: 0, w: () => 0,
      m: [[['e^x', E], ['3e^x', (x) => 3 * E(x)]], [['e^x', E], ['3e^x', (x) => 3 * E(x)]]],
      a: [['Köşegenler', 'e^x\\cdot3e^x-3e^x\\cdot e^x'], ['Sonuç', 'W=0']],
      s: 'lin', n: 'İkinci sütun birincinin 3 katı. Bir sütun ötekinin katıysa determinant her \\(x\\) için sıfırdır. Bağıntı: \\(3y_1-y_2=0\\).',
    },
    {
      ad: '1, sin²x, cos²x', den: null, x: [-4, 4], y: [-3, 3], x0: 1, w: () => 0,
      m: [[['1', () => 1], ['\\sin^2x', (x) => sin(x) ** 2], ['\\cos^2x', (x) => cos(x) ** 2]], [['0', () => 0], ['\\sin2x', (x) => sin(2 * x)], ['-\\sin2x', (x) => -sin(2 * x)]], [['0', () => 0], ['2\\cos2x', (x) => 2 * cos(2 * x)], ['-2\\cos2x', (x) => -2 * cos(2 * x)]]],
      a: [['Birinci sütuna göre aç', '1\\cdot\\begin{vmatrix}\\sin2x&-\\sin2x\\\\2\\cos2x&-2\\cos2x\\end{vmatrix}'], ['Köşegenler', '-2\\sin2x\\cos2x+2\\sin2x\\cos2x'], ['Sonuç', 'W=0']],
      s: 'lin', n: '\\(\\sin^2x+\\cos^2x-1=0\\) bağıntısı var. \\(W=0\\) buna uyuyor.',
    },
    {
      ad: 'x³, |x|³', den: null, x: [-2, 2], y: [-3, 3], x0: 1, w: () => 0,
      m: [[['x^3', (x) => x ** 3], ['|x|^3', (x) => Math.abs(x) ** 3]], [['3x^2', (x) => 3 * x * x], ['3x|x|', (x) => 3 * x * Math.abs(x)]]],
      a: [['Köşegenler', 'x^3\\cdot3x|x|-|x|^3\\cdot3x^2'], ['\\(|x|^3=x^2|x|\\) yaz', '3x^4|x|-3x^4|x|'], ['Sonuç', 'W=0']],
      s: 'tuzak', n: '\\(W=0\\) çıktı, ama fonksiyonlar bütün doğruda <b>bağımsız</b>: sağda oran 1, solda −1, tek bir sabit yok. Teorem yalnız sürekli katsayılı ve \\(a_0\\neq0\\) olan bir homojen denklemin çözümleri için söylenir.',
    },
  ];
  const det = (M) => (M.length === 1 ? M[0][0] : M[0].reduce((t, v, j) => t + (j % 2 ? -1 : 1) * v * det(M.slice(1).map((r) => r.filter((_, k) => k !== j))), 0));
  const matris = (M) => `\\begin{vmatrix}${M.map((r) => r.join('&')).join('\\\\')}\\end{vmatrix}`;

  V.reg.wronskianGor = function (host) {
    const c = G.kart(host, 'Wronskian: kur, aç, yorumla');
    let D = WS[0];
    let x0 = D.x0;
    let ad = 0; // açılan adım sayısı
    const sl = secmeli(c, 'Fonksiyon kümesi seç', WS.map((a, i) => `${i + 1}. ${a.ad}`), (i) => {
      D = WS[i];
      x0 = D.x0;
      ad = 0;
      kx.set(x0);
      ciz();
    });
    const [g, sol] = iki(c);
    const sahne = G.sahne(sol, (W) => {
      const P = G.duzlem({ W, H: Math.round(Math.min(330, Math.max(240, W * 0.64))), x: D.x, y: D.y, yad: 'W(x)' });
      P.egri(D.w, 'k15-w');
      const w = D.w(x0);
      if (x0 >= D.x[0] && x0 <= D.x[1] && w <= D.y[1]) P.nokta(x0, w, Math.abs(w) > 1e-9 ? 'ok' : 'kotu');
      return P.svg(`Wronskian grafiği, x = ${say(x0)} için W = ${say(w)}`);
    });
    const sa = el('div', 'gr-acik');
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kx = G.kaydir(r, 'x =', { min: -1.5, max: 1.5, step: 0.5, val: x0 }, (v) => ((x0 = v), ciz()));
    sol.append(sa);
    const sag = el('div');
    g.append(sag);
    const ac = G.canli();
    sag.append(ac);
    const r2 = el('div', 'viz-row gr-sat');
    sag.append(r2);
    const ileri = G.dugme(r2, 'Sonraki adım', () => (ad < D.a.length ? ad++ : (ad = 0), ciz()), 'primary');
    G.dugme(r2, 'Sıradaki küme', () => {
      sl.value = (WS.indexOf(D) + 1) % WS.length;
      sl.onchange();
    });
    function ciz() {
      sahne();
      const n = D.m.length;
      const sayi = D.m.map((q) => q.map((h) => h[1](x0)));
      const w = det(sayi);
      const tam = sayi.flat().every((v) => Math.abs(v * 24 - Math.round(v * 24)) < 1e-9);
      sa.innerHTML = `<p style="margin-top:12px">${mat(`x=${tsay(x0)}`)} noktasında sayılarla:</p>${matd(`${matris(sayi.map((q) => q.map((v) => tsay(v))))}${tam ? '=' : '\\approx'}${tsay(w)}`)}`;
      let h = `<p>${D.den ? `Denklem: ${mat(D.den)}. ` : 'Bunlar yalnız fonksiyon, ortak bir denklem verilmedi. '}${n} fonksiyon, ${n} satır: her satır üsttekinin türevi.</p>${matd('W=' + matris(D.m.map((q) => q.map((x) => x[0]))))}`;
      h += `<ol class="k15-adim">${D.a.slice(0, ad).map(([t, f], i) => `<li class="${i === ad - 1 ? 'son' : ''}"><p>${met(t)}</p>${matd((/^W=/.test(f) ? '' : '=') + f)}</li>`).join('')}</ol>`;
      if (ad === D.a.length)
        h += (D.s === 'bag' ? '<p class="gr-hukum ok">Lineer bağımsız</p>' : D.s === 'lin' ? '<p class="gr-hukum kotu">Lineer bağımlı</p>' : '<p class="gr-hukum ara">Tuzak: W = 0 ama bağımsız</p>') + `<p>${met(D.n)}</p>`;
      else if (!ad) h += '<p class="gr-not">Önce kâğıtta kendin aç, sonra adımlarla karşılaştır.</p>';
      ac.innerHTML = h;
      ileri.textContent = ad < D.a.length ? 'Sonraki adım' : 'Baştan al';
    }
    ciz();
  };

  // ---------------------------------------------------------------- 5) başlangıç şartları ve W(x0)
  const KC = {
    cs: { ad: 'y″ + y = x', a: [cos, (x) => -sin(x)], b: [sin, cos], p: [(x) => x, () => 1], x: [-6.5, 6.5], y: [-8, 8], bas: [0, 1, 3] },
    kuv: { ad: 'x²y″ − 6xy′ + 12y = 0', a: [(x) => x ** 3, (x) => 3 * x * x], b: [(x) => x ** 4, (x) => 4 * x ** 3], p: [() => 0, () => 0], x: [-3, 3], y: [-8, 8], bas: [1, 1, 5] },
  };
  const coz = (K, x0, A, B) => {
    const [a, a1, b, b1] = [K.a[0](x0), K.a[1](x0), K.b[0](x0), K.b[1](x0)];
    const [p, q] = [A - K.p[0](x0), B - K.p[1](x0)];
    const W = a * b1 - b * a1;
    if (Math.abs(W) < 1e-12) return { W: 0, n: p === 0 && q === 0 ? 9 : 0, p, q, M: [a, b, a1, b1] };
    return { W, n: 1, c1: (p * b1 - b * q) / W, c2: (a * q - p * a1) / W, p, q, M: [a, b, a1, b1] };
  };
  V.reg.kosulCoz = function (host) {
    const c = G.kart(host, 'Başlangıç şartları sabitleri belirler mi?');
    let k = 'cs';
    let [x0, A, B] = KC.cs.bas;
    G.secim(c, 'Denklem', Object.entries(KC).map(([q, v]) => [q, v.ad]), 'cs', (v) => {
      k = v;
      ayar(...KC[v].bas);
    });
    const [g, sol] = iki(c);
    const sahne = G.sahne(sol, (W) => {
      const K = KC[k];
      const s = coz(K, x0, A, B);
      const P = G.duzlem({ W, H: Math.round(Math.min(380, Math.max(280, W * 0.76))), x: K.x, y: K.y });
      const y = (x, p, q) => p * K.a[0](x) + q * K.b[0](x) + K.p[0](x);
      const dom = k === 'cs' ? K.x : x0 > 0 ? [0, 3] : [-3, 0];
      if (k === 'cs') P.egri(K.p[0], 'k15-yp');
      if (s.n === 1) P.egri((x) => y(x, s.c1, s.c2), 'ana', dom).teget(x0, A, B);
      else if (s.n) [-2, -1, 1, 2].forEach((p) => [-1, 0, 1].forEach((q) => P.egri((x) => y(x, p, q), 'aile')));
      else P.teget(x0, A, B);
      P.nokta(x0, A, s.n === 1 ? 'ok' : s.n ? '' : 'kotu');
      return P.svg(s.n === 1 ? 'Şartları sağlayan tek çözüm' : s.n ? 'Şartları sağlayan sonsuz çözüm' : 'Çözüm yok');
    });
    const gos = el('div');
    sol.append(gos);
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kx = G.kaydir(r, 'x₀ =', { min: -2, max: 2, step: 0.5, val: x0 }, (v) => ((x0 = v), ciz()));
    const kA = G.kaydir(r, 'y(x₀) =', { min: -4, max: 4, step: 1, val: A }, (v) => ((A = v), ciz()));
    const kB = G.kaydir(r, 'y′(x₀) =', { min: -5, max: 5, step: 1, val: B }, (v) => ((B = v), ciz()));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    const d1 = G.dugme(r2, 'x₀ = 0, çözümsüz', () => ayar(0, 1, 0), 'primary-soft');
    const d2 = G.dugme(r2, 'x₀ = 0, sonsuz çözüm', () => ayar(0, 0, 0), 'primary-soft');
    function ayar(x, a, b) {
      [x0, A, B] = [x, a, b];
      kx.set(x);
      kA.set(a);
      kB.set(b);
      ciz();
    }
    function ciz() {
      sahne();
      d1.style.display = d2.style.display = k === 'kuv' ? '' : 'none';
      const s = coz(KC[k], x0, A, B);
      gos.innerHTML = gosterge(k === 'cs' ? [['ana', 'çözüm'], ['iki', mat('y_p=x') + ' (kesikli)']] : [s.n === 9 ? ['aile', 'şartları sağlayan çözümler'] : s.n ? ['ana', 'çözüm'] : ['vur', 'istenen değer ve eğim, çözüm eğrisi yok']]);
      const [a, b, a1, b1] = s.M;
      const yk = (v) => (Math.abs(v * 24 - Math.round(v * 24)) < 1e-9 ? '=' : '\\approx');
      const sat = (p, q, t) => `${par(p)}\\,c_1+${par(q)}\\,c_2=${tsay(t)}`;
      let h = `<p>Genel çözüm ${mat(k === 'cs' ? 'y=c_1\\cos x+c_2\\sin x+x' : 'y=c_1x^3+c_2x^4')}. Şartları ${mat(`x_0=${tsay(x0)}`)} noktasında yaz${k === 'cs' ? `, ${mat('y_p')} payını sağa geçir` : ''}:</p>`;
      h += matd(`\\begin{aligned}${sat(a, b, s.p).replace('=', '&=')}\\\\${sat(a1, b1, s.q).replace('=', '&=')}\\end{aligned}`);
      h += `<p>Bu sistemin determinantı Wronskian'dır: ${mat(k === 'cs' ? 'W=\\cos^2x_0+\\sin^2x_0=1' : `W(x_0)=x_0^6${yk(s.W)}${Math.abs(s.W) < 0.1 && s.W ? tsay(s.W, 64) : tsay(s.W)}`)}.</p>`;
      if (s.n === 1) {
        h += `<p class="gr-hukum ok">W ≠ 0: tek çözüm</p>${matd(`c_1${yk(s.c1)}${tsay(s.c1)},\\qquad c_2${yk(s.c2)}${tsay(s.c2)}`)}`;
        h += k === 'cs'
          ? '<p>Değerleri nasıl değiştirirsen değiştir sabitler bulunur, çünkü W hiç sıfırlanmaz. Turuncu çizgi istediğin eğimdir.</p>'
          : `<p>Çözüm ${mat(x0 > 0 ? '(0,\\infty)' : '(-\\infty,0)')} aralığında çizildi. ${mat('a_0=x^2')} sıfırlandığı için garanti ${mat('x=0')} noktasını geçmez.</p>`;
      } else if (s.n) h += `<p class="gr-hukum ara">W = 0: sonsuz çözüm</p><p>İki satır da ${mat('0=0')} oldu. Şartlar sabitler hakkında hiçbir şey söylemiyor, bütün eğriler ${mat('(0,0)')} noktasından yatay geçiyor. Teklik bozuldu.</p>`;
      else h += `<p class="gr-hukum kotu">W = 0: çözüm yok</p><p>Sol taraflar sıfır, sağ taraflar ise ${mat(tsay(s.p))} ve ${mat(tsay(s.q))}. ${mat('0')} sıfırdan farklı bir sayıya eşit olamaz. ${mat('a_0(0)=0')} olduğu için teorem zaten garanti vermiyordu.</p>`;
      ac.innerHTML = h;
    }
    ayar(...KC.cs.bas);
  };

  V.k15 = { AR, SP, BG, WS, KC, det, coz, kesis }; // tex/dogrula/konu15.py bu verileri sınar
})();

/* Konu 16 arayüzleri: kokDuzlem, hornerOynat, kokKur, sinirda */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas } = G;
  const S0 = 1e-9;

  // ---------------------------------------------------------------- ortak hesaplar
  const TUREV = ['y', "y'", "y''", "y'''"];
  const tur = (n) => TUREV[n] || `y^{(${n})}`;
  const kuv = (n) => (n === 0 ? '' : n === 1 ? 'r' : `r^{${n}}`);
  // katsayılar büyük kuvvetten küçüğe
  const polTex = (c) => bas(c.map((k, i) => terim(k, kuv(c.length - 1 - i))).join(''));
  const denTex = (c) => bas(c.map((k, i) => terim(k, tur(c.length - 1 - i))).join('')) + '=0';
  const carp = (a, b) => {
    const s = Array(a.length + b.length - 1).fill(0);
    a.forEach((p, i) => b.forEach((q, j) => (s[i + j] += p * q)));
    return s;
  };
  const deger = (c, x) => c.reduce((s, k) => s * x + k, 0);
  // e^{ax}: a = 0 ise boş, a = 1 ise e^{x}
  const us = (a) => (Math.abs(a) < S0 ? '' : `e^{${bas(terim(a, 'x'))}}`);
  const cs = (ad, b) => `\\${ad} ${Math.abs(b - 1) < S0 ? 'x' : tsay(b) + 'x'}`;

  // ================================================================ 1) kök düzlemi
  // Koşullar sabit: y(0) = 2, y'(0) = 0
  function cozum(mod, p, q) {
    if (mod === 'cift' && q > 0) {
      const c2 = (-2 * p) / q;
      return { tip: 'karmasik', c: [2, c2], f: (x) => Math.exp(p * x) * (2 * Math.cos(q * x) + c2 * Math.sin(q * x)), zarf: Math.hypot(2, c2), kat: [1, -2 * p, p * p + q * q] };
    }
    if (mod === 'cift' || p === q) return { tip: 'katli', c: [2, -2 * p], f: (x) => (2 - 2 * p * x) * Math.exp(p * x), kat: [1, -2 * p, p * p] };
    const c = [(-2 * q) / (p - q), (2 * p) / (p - q)];
    return { tip: 'reel', c, f: (x) => c[0] * Math.exp(p * x) + c[1] * Math.exp(q * x), kat: [1, -(p + q), p * q] };
  }
  V.reg.kokDuzlem = function (host) {
    const c = G.kart(host, 'Kökü taşı, çözüm değişsin');
    let mod = 'cift';
    let a = -0.5;
    let b = 3;
    let r1 = -2;
    let r2 = -0.5;
    G.secim(c, 'Kök türü', [['cift', 'a ± bi çifti'], ['reel', 'İki reel kök']], mod, (v) => {
      mod = v;
      ciz();
    });
    const g = el('div', 'k16-iki');
    const sol = el('div');
    const sag = el('div');
    sol.append(el('p', 'k16-bas', 'Kökler (yatay: reel kısım, dikey: sanal kısım)'));
    sag.append(el('p', 'k16-bas', 'Çözüm: y(0) = 2, y′(0) = 0'));
    g.append(sol, sag);
    c.append(g);
    const YUK = 300;
    const duz = (W) => G.duzlem({ W, H: YUK, x: [-2.7, 2.7], y: [-4.6, 4.6], xadim: 1, yadim: 1, xad: 'a', yad: 'bi' });
    const kis = (v, k, e) => Math.min(e, Math.max(k, Math.round(v * 2) / 2));
    let tut = null;
    const tasi = (px, py, W, hangi) => {
      const D = duz(W);
      const x = kis(D.tx(px), -2, 2);
      if (mod === 'cift') {
        a = x;
        b = kis(Math.abs(D.ty(py)), 0, 4);
      } else if (hangi === 2) r2 = x;
      else r1 = x;
      ciz();
    };
    const yakin = (px, W) => {
      const D = duz(W);
      return Math.abs(px - D.sx(r2)) < Math.abs(px - D.sx(r1)) ? 2 : 1;
    };
    const sahne1 = G.sahne(sol, (W) => {
      const D = duz(W);
      const N = mod === 'cift' ? (b > 0 ? [[a, b, ''], [a, -b, 'es']] : [[a, 0, '']]) : r1 === r2 ? [[r1, 0, '']] : [[r1, 0, ''], [r2, 0, 'es']];
      D.alan([[-2.7, -4.6], [0, -4.6], [0, 4.6], [-2.7, 4.6]], 'ok').alan([[0, -4.6], [2.7, -4.6], [2.7, 4.6], [0, 4.6]], 'kotu');
      D.yazi(-2.6, 4.6, 'söner', 'ok', 0, 14).yazi(2.6, 4.6, 'büyür', 'ayk', 0, 14, 'end');
      const tek = N.length === 1;
      const solda = a > 1 || (a < 0 && a > -1.5); // etiket dikey eksenin üstüne binmesin
      if (mod === 'reel') N.forEach(([x], i) => D.yazi(x, 0, tek ? 'r₁ = r₂' : i ? 'r₂' : 'r₁', '', 0, -15, 'middle'));
      else if (!tek) D.yazi(a, b, 'a + bi', '', solda ? -12 : 12, 4, solda ? 'end' : 'start').yazi(a, -b, 'a − bi', '', solda ? -12 : 12, 4, solda ? 'end' : 'start');
      const ek =
        (mod === 'cift' && !tek ? `<line class="k16-bag" x1="${D.sx(a)}" x2="${D.sx(a)}" y1="${D.sy(b)}" y2="${D.sy(-b)}"/>` : '') +
        N.map(([x, y, s]) => `<circle class="k16-kok ${s}" cx="${D.sx(x)}" cy="${D.sy(y)}" r="7"/><circle class="k16-tut" cx="${D.sx(x)}" cy="${D.sy(y)}" r="22"/>`).join('') +
        (tek ? `<circle class="k16-halka" cx="${D.sx(N[0][0])}" cy="${D.sy(0)}" r="12"/>` : '');
      return D.svg(`Karmaşık düzlemde kökler: ${mod === 'cift' ? `${say(a)} artı eksi ${say(b)} i` : `${say(r1)} ve ${say(r2)}`}`).replace('</svg>', ek + '</svg>');
    }, (px, py, W) => tasi(px, py, W, yakin(px, W)));
    const st = sol.querySelector('.gr-sahne');
    const yer = (e) => {
      const v = st.querySelector('svg');
      const r = v.getBoundingClientRect();
      const W = +v.getAttribute('width');
      return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * W) / r.width, W];
    };
    st.addEventListener('pointerdown', (e) => {
      if (!e.target.classList.contains('k16-tut')) return;
      const [px, , W] = yer(e);
      tut = yakin(px, W);
      st.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    st.addEventListener('pointermove', (e) => {
      if (tut) tasi(...yer(e), tut);
    });
    ['pointerup', 'pointercancel'].forEach((t) => st.addEventListener(t, () => setTimeout(() => (tut = null))));

    const sahne2 = G.sahne(sag, (W) => {
      const C = cozum(mod, mod === 'cift' ? a : r1, mod === 'cift' ? b : r2);
      const D = G.duzlem({ W, H: YUK, x: [-0.4, 8], y: [-6, 6], xadim: 1, yadim: 2 });
      if (C.zarf) D.egri((x) => C.zarf * Math.exp(a * x), 'ayk', [0, 8]).egri((x) => -C.zarf * Math.exp(a * x), 'ayk', [0, 8]);
      D.egri(C.f, 'ana', [0, 8]).nokta(0, 2, 'ok');
      return D.svg('Seçilen köklere karşılık gelen çözümün grafiği');
    });
    const r = el('div', 'gr-kaylar');
    c.append(r);
    const kA = G.kaydir(r, 'a =', { min: -2, max: 2, step: 0.5, val: a }, (v) => ((a = v), ciz()));
    const kB = G.kaydir(r, 'b =', { min: 0, max: 4, step: 0.5, val: b }, (v) => ((b = v), ciz()));
    const k1 = G.kaydir(r, 'r₁ =', { min: -2, max: 2, step: 0.5, val: r1 }, (v) => ((r1 = v), ciz()));
    const k2 = G.kaydir(r, 'r₂ =', { min: -2, max: 2, step: 0.5, val: r2 }, (v) => ((r2 = v), ciz()));
    const ac = G.canli();
    ac.classList.add('k16-alt');
    c.append(ac);
    function yorum(C) {
      if (C.tip === 'karmasik')
        return (
          `<p class="gr-hukum ara">Durum 3: karmaşık eşlenik çift</p><p>Sanal kısım ${mat(`b=${tsay(b)}`)} açıya gider: eğri her ${mat(`\\frac{2\\pi}{b}\\approx${say((2 * Math.PI) / b)}`.replace(',', '{,}'))} birimde bir tam salınım yapar. ` +
          (a < 0 ? `Reel kısım eksi: kesikli zarf ${mat(us(a))} ile küçülür, salınım <b>söner</b>.` : a > 0 ? `Reel kısım artı: kesikli zarf ${mat(us(a))} ile büyür, salınım <b>genişler</b>.` : 'Reel kısım 0: zarf düz çizgidir, salınım hiç sönmez. Çözüm <b>periyodiktir</b>.') +
          '</p>'
        );
      if (C.tip === 'katli') {
        const k = mod === 'cift' ? a : r1;
        return `<p class="gr-hukum ara">Durum 2: çift katlı reel kök</p><p>${mod === 'cift' ? 'b = 0 olunca iki eşlenik kök reel eksende birleşti.' : 'İki kök üst üste geldi.'} ${mat(us(k) ? `c_1${us(k)}+c_2${us(k)}` : 'c_1+c_2')} tek sabite iner, bu yüzden ikinci çözüm ${mat('x' + us(k))}. ${k < 0 ? 'Kök eksi: x çarpanına rağmen çözüm 0 değerine gider.' : k > 0 ? 'Kök artı: çözüm sınırsız büyür.' : 'Kök 0: çözümler <b>doğrudur</b>. Eğim 0 seçildiği için burada yatay doğru görünüyor.'}</p>`;
      }
      const m = Math.max(r1, r2);
      return `<p class="gr-hukum ara">Durum 1: iki farklı reel kök</p><p>Her kök kendi üstelini verir, salınım yoktur. Uzun vadede büyük kök ${mat(`r=${tsay(m)}`)} baskındır: ${m < 0 ? 'iki kök de eksi, çözüm 0 değerine <b>gider</b>.' : m > 0 ? 'artı olduğu için çözüm <b>sınırsız büyür</b>.' : `sabit terim kalır, çözüm ${mat(tsay(C.c[r1 > r2 ? 0 : 1]))} değerine yaklaşır.`} Kökleri birbirine yaklaştır ve üst üste getir.</p>`;
    }
    function ciz() {
      const C = cozum(mod, mod === 'cift' ? a : r1, mod === 'cift' ? b : r2);
      kA.goster(mod === 'cift');
      kB.goster(mod === 'cift');
      k1.goster(mod === 'reel');
      k2.goster(mod === 'reel');
      kA.set(a);
      kB.set(b);
      k1.set(r1);
      k2.set(r2);
      sahne1();
      sahne2();
      const k = mod === 'cift' ? a : r1;
      let gen, oz;
      if (C.tip === 'karmasik') {
        const ic = `c_1${cs('cos', b)}+c_2${cs('sin', b)}`;
        gen = us(a) ? `${us(a)}\\left(${ic}\\right)` : ic;
        const io = `2${cs('cos', b)}${terim(C.c[1], cs('sin', b))}`;
        oz = us(a) ? `${us(a)}\\left(${io}\\right)` : io;
      } else if (C.tip === 'katli') {
        gen = us(k) ? `(c_1+c_2x)\\,${us(k)}` : 'c_1+c_2x';
        oz = us(k) ? `\\left(2${terim(-2 * k, 'x')}\\right)${us(k)}` : '2';
      } else {
        gen = [r1, r2].map((q, i) => `c_${i + 1}${us(q)}`).join('+');
        oz = bas(C.c.map((q, i) => terim(q, us([r1, r2][i]))).join('')) || '0';
      }
      ac.innerHTML =
        yorum(C) +
        `<p>Karakteristik denklem ve diferansiyel denklem:</p>${matd(`${polTex(C.kat)}=0\\quad\\longrightarrow\\quad ${denTex(C.kat)}`)}` +
        `<p>Genel çözüm ve iki koşulu sağlayan çözüm:</p>${matd(`y=${gen}`)}${matd(`y=${oz}`)}`;
    }
    ciz();
  };

  // ================================================================ 2) Horner oynatıcısı
  const bolen = (n) => {
    n = Math.abs(n);
    const L = [];
    for (let i = 1; i <= n; i++) if (n % i === 0) L.push(i);
    return L;
  };
  const obeb = (p, q) => (q ? obeb(q, p % q) : p);
  function adaylar(c) {
    const L = [];
    bolen(c[c.length - 1]).forEach((p) => bolen(c[0]).forEach((q) => obeb(p, q) === 1 && L.push([p, q])));
    L.sort((s, t) => s[0] / s[1] - t[0] / t[1]);
    const arti = c.every((k) => k >= 0); // bütün katsayılar artı ise artı kök olamaz
    return L.flatMap(([p, q]) => (arti ? [-p / q] : [p / q, -p / q]));
  }
  // √D için D = k²·m, m karesiz
  function kokAyir(D) {
    if (D === 0) return [0, 1]; // çift katlı kök: tam kare sayılır
    let k = 1;
    let m = D;
    for (let i = 2; i * i <= m; i++) while (m % (i * i) === 0) (m /= i * i), (k *= i);
    return [k, m];
  }
  // ikinci derece: {tex kök, terimler}
  function ikinci([A, B, C]) {
    const D = B * B - 4 * A * C;
    const a = -B / (2 * A);
    // kesirli katsayı olmaz: baş katsayı tam sayı kalır
    const [k, m] = kokAyir(Math.abs(D));
    const o = k / (2 * Math.abs(A));
    const kk = m === 1 ? '' : `\\sqrt{${m}}`;
    const btex = kk ? (Math.abs(o - 1) < S0 ? kk : Number.isInteger(o) ? o + kk : tsay(o).replace(/\\frac\{(\d+)\}\{(\d+)\}/, (_, p, q) => `\\frac{${p === '1' ? '' : p}${kk}}{${q}}`)) : tsay(o);
    return { D, a, b: Math.sqrt(Math.abs(D)) / (2 * Math.abs(A)), btex, kare: m === 1 };
  }
  // kökler: [{r}] reel rasyonel, {a, btex, i: true} karmaşık çift, {a, btex} köklü reel çift
  function genelCozum(reel, son) {
    let n = 0;
    const T = [];
    const say2 = new Map();
    reel.forEach((r) => say2.set(r, (say2.get(r) || 0) + 1));
    const cc = () => `c_${++n}`;
    [...say2].forEach(([r, k]) => {
      const ic = Array.from({ length: k }, (_, i) => cc() + (i ? (i > 1 ? `x^${i}` : 'x') : '')).join('+');
      T.push(k > 1 && us(r) ? `(${ic})${us(r)}` : ic + us(r));
    });
    if (son && son.i) {
      const bx = son.btex === '1' ? 'x' : son.btex + 'x';
      const ic = `${cc()}\\cos ${bx}+${cc()}\\sin ${bx}`;
      T.push(us(son.a) ? `${us(son.a)}\\left(${ic}\\right)` : ic);
    } else if (son) {
      const e = (s) => (Math.abs(son.a) < S0 ? `e^{${s === '+' ? '' : '-'}${son.btex}x}` : `e^{\\left(${tsay(son.a)}${s}${son.btex}\\right)x}`);
      T.push(`${cc()}${e('+')}+${cc()}${e('-')}`);
    }
    return 'y=' + T.join('+');
  }
  // çarpan yazımı: kök 1/2 ise (r - 1/2)
  const carpan = (r) => (Math.abs(r) < S0 ? 'r' : `\\left(r${terim(-r)}\\right)`);
  const carpanlar = (L) => {
    const M = new Map();
    L.forEach((r) => M.set(r, (M.get(r) || 0) + 1));
    return [...M].map(([r, k]) => carpan(r) + (k > 1 ? `^{${k}}` : '')).join('');
  };
  function kareler(P0) {
    const F = [];
    const bul = [];
    let c = P0.slice();
    let elenen = [];
    const ust = () => carpanlar(bul) + (bul.length ? `\\left(${polTex(c)}\\right)` : polTex(c)) + '=0';
    const ekle = (msg, o = {}) => F.push(Object.assign({ msg, pol: ust() }, o));
    ekle(`<p>Denklem ${mat(denTex(P0))}. Türevlerin yerine ${mat('r')} kuvvetleri yazılır. Derece ${P0.length - 1}, demek ki ${P0.length - 1} kök aranıyor.</p>`);
    while (c.length > 3) {
      if (Math.abs(c[c.length - 1]) < S0) {
        c = c.slice(0, -1);
        bul.push(0);
        ekle(`<p>Sabit terim yok. ${mat('r')} parantezine alınır: <b>${mat('r=0')} köktür</b>. ${mat('r')} ile bölüp atma, bu kök genel çözüme sabit terim verir.</p>`);
        continue;
      }
      const hep = adaylar(c).filter((q) => !elenen.includes(q));
      const son = bul.length ? bul[bul.length - 1] : null;
      const A = hep.includes(son) ? [son, ...hep.filter((q) => q !== son)] : hep;
      const cip = (i, d) => A.slice(0, 14).map((q, j) => [say(q, 3), j < i ? 'yok' : j === i ? d : '']);
      const artiMi = c.every((k) => k >= 0);
      ekle(`<p>Adaylar: sabit terim ${mat(tsay(c[c.length - 1]))} sayısının bölenleri${Math.abs(c[0]) > 1 ? `, baş katsayı ${mat(tsay(c[0]))} sayısının bölenlerine bölünerek` : ''}.${artiMi ? ' Bütün katsayılar artı (ya da 0), artı kök olamaz. Yalnız eksi adaylar kaldı.' : ''}${A[0] === son && son !== null ? ` Az önce bulunan ${mat(`r=${tsay(son)}`)} <b>yeniden</b> denenir, çünkü kök katlı olabilir.` : ''}${elenen.length ? ' Daha önce tutmayanlar burada da tutmaz, listeden çıktı.' : ''}</p>`, { aday: cip(-1, '') });
      const s = A.findIndex((q) => Math.abs(deger(c, q)) < 1e-7);
      A.slice(0, s < 0 ? A.length : s).forEach((q, i) => {
        elenen.push(q);
        if (i < 6) ekle(`<p>${mat(`r=${tsay(q)}`)} dene: polinomun değeri ${mat(tsay(deger(c, q)))}. Sıfır değil, kök <b>değil</b>.</p>`, { aday: cip(i, 'simdi') });
      });
      if (s < 0) {
        ekle(`<p class="gr-hukum kotu">Rasyonel kök yok</p><p>Hiçbir aday tutmadı. Horner burada ilerleyemez. ${mat('s=r^2')} yazmayı ya da iki kare farkına tamamlamayı dene (Soru 16.12 ve 16.16).</p>`, { aday: cip(A.length, '') });
        return { F, bul, son: null, kalan: c };
      }
      const q = A[s];
      const ad = cip(s, 'var');
      const n = c.length;
      const alt = [c[0]];
      const orta = [null];
      const tab = (o) => Object.assign({ q, c: c.slice(), orta: orta.slice(), alt: alt.slice() }, o);
      ekle(`<p>${mat(`r=${tsay(q)}`)} dene. Katsayılar üst satıra yazılır${c.includes(0) ? ', eksik kuvvetin yerine <b>0</b> konur' : ''}. İlk katsayı ${mat(tsay(c[0]))} aynen aşağı iner.</p>`, { aday: ad, tab: tab({ y: ['a', 0], k: ['c', 0] }) });
      for (let i = 1; i < n; i++) {
        orta[i] = alt[i - 1] * q;
        ekle(`<p><b>Çarp:</b> ${mat(`${G.par(alt[i - 1])}\\cdot${G.par(q)}=${tsay(orta[i])}`)}, sonraki sütuna yaz.</p>`, { aday: ad, tab: tab({ y: ['o', i], k: ['a', i - 1] }) });
        alt[i] = c[i] + orta[i];
        ekle(`<p><b>Topla:</b> ${mat(`${tsay(c[i])}+${G.par(orta[i])}=${tsay(alt[i])}`)}.${i === n - 1 ? ` Son sayı kalandır ve 0 çıktı: <b>${mat(`r=${tsay(q)}`)} köktür.</b>` : ''}</p>`, { aday: ad, tab: tab({ y: ['a', i], k: ['c', i] }) });
      }
      bul.push(q);
      const T = tab({ son: 1 });
      c = alt.slice(0, -1);
      ekle(`<p>Kalanın önündeki sayılar bölümün katsayılarıdır: ${mat(polTex(c))}. Derece bir azaldı.</p>`, { aday: ad, tab: T });
    }
    if (c.length < 3) return { F, bul, son: null, kalan: c };
    const I = ikinci(c);
    const [A, B, C] = c;
    let msg = `<p>Derece 2 kaldı, artık formül yeter: ${mat(`\\Delta=${G.par(B)}^2-4\\cdot${G.par(A)}\\cdot${G.par(C)}=${tsay(I.D)}`)}.</p>`;
    let son = null;
    if (I.D >= 0 && I.kare) {
      const L = [I.a + I.b, I.a - I.b].map((v) => (Math.abs(v) < S0 ? 0 : v));
      bul.push(...L);
      msg += I.D === 0 ? `<p>${mat('\\Delta=0')}: çift katlı kök ${mat(`r=${tsay(L[0])}`)}.</p>` : `<p>Kökler ${mat(`r=${tsay(L[0])}`)} ve ${mat(`r=${tsay(L[1])}`)}.</p>`;
    } else {
      son = { a: I.a, btex: I.btex, b: I.b, i: I.D < 0 };
      const kok = `${Math.abs(I.a) < S0 ? '' : tsay(I.a)}\\pm ${I.btex === '1' && son.i ? '' : I.btex}${son.i ? '\\,i' : ''}`;
      msg += `<p>${son.i ? `${mat('\\Delta<0')}: karmaşık eşlenik çift` : 'Kökler reel ve köklü sayı'}: ${mat(`r=${kok}`)}.</p>`;
    }
    const usP = ust();
    F.push({ msg, pol: usP.replace(/^(.*)$/, son ? '$1' : carpanlar(bul) + '=0') });
    const Y = genelCozum(bul, son);
    const kat = bul.some((v, i) => bul.indexOf(v) !== i);
    F.push({
      msg: `<p class="gr-hukum ok">Bütün kökler bulundu</p><p>${kat ? 'Tekrarlanan kökün terimine ' + mat('x') + ' kuvvetleri gelir. ' : ''}${son && son.i ? 'Karmaşık çiftin reel kısmı üstele, sanal kısmı açıya gider. ' : ''}Sabit sayısı ${P0.length - 1}, mertebeye eşit.</p>`,
      pol: F[F.length - 1].pol,
      son: Y,
    });
    return { F, bul, son, kalan: null, Y };
  }
  const HAZIR = [
    [[1, 0, -7, 6], 'y‴ − 7y′ + 6y = 0 (eksik terim)'],
    [[1, -4, 9, -10], 'y‴ − 4y″ + 9y′ − 10y = 0 (Soru 16.20)'],
    [[1, -5, 4, 16, -32, 16], '5. mertebe (Soru 16.10)'],
    [[1, -5, 8, -4], 'y‴ − 5y″ + 8y′ − 4y = 0 (Soru 16.14)'],
    [[1, 2, -3, 0, 0], 'y⁗ + 2y‴ − 3y″ = 0 (Soru 16.15)'],
    [[2, -3, -3, 2], '2y‴ − 3y″ − 3y′ + 2y = 0 (kesirli kök)'],
    [[1, 0, 0, 0, 1], 'y⁗ + y = 0 (rasyonel kök yok)'],
  ];
  function oku(s) {
    const L = s.trim().replace(/−/g, '-').split(/[\s;,]+/).map(Number);
    if (L.length < 3 || L.length > 6 || L.some((v) => !Number.isInteger(v))) return 'En az 3, en çok 6 tam sayı yaz. Örnek: 1 -4 9 -10';
    if (L[0] === 0) return 'İlk katsayı 0 olamaz, mertebe düşer.';
    if (L.some((v) => Math.abs(v) > 999)) return 'Sayılar −999 ile 999 arasında olsun.';
    return L;
  }
  V.reg.hornerOynat = function (host) {
    const P = new V.Player(host, {
      speed: 1,
      stageClass: 'k16-stage',
      render(f) {
        let h = `<div class="k16-pol">${mat(f.pol)}</div>`;
        if (f.aday) h += `<ul class="k16-aday" aria-label="Kök adayları">${f.aday.map(([t, d]) => `<li class="${d}">${t}</li>`).join('')}</ul>`;
        if (f.tab) {
          const { q, c, orta, alt, y, k, son } = f.tab;
          const s = (ad, i) => (y && y[0] === ad && y[1] === i ? 'yeni' : k && k[0] === ad && k[1] === i ? 'kay' : '');
          const n = c.length;
          const sat = (ad, L, bas0) => `<tr>${bas0}${c.map((_, i) => `<td class="${L[i] == null ? '' : 'dolu'} ${ad === 'a' && i === n - 1 && L[i] != null ? 'sfr' : ''} ${s(ad, i)}">${L[i] == null ? '' : say(L[i], 3)}</td>`).join('')}</tr>`;
          h += `<table class="k16-tab"><tbody>${sat('c', c, `<td class="kk">${say(q, 3)}</td>`)}${sat('o', orta, '<td class="kk"></td>')}${sat('a', alt, '<td class="kk"></td>')}</tbody></table>`;
          if (son) h += `<div class="k16-pol">${mat(`\\text{bölüm: }${polTex(alt.slice(0, -1))}`)}</div>`;
        }
        if (f.son) h += `<div class="k16-son gr-hukum ok"><div class="k16-pol">${mat(f.son)}</div></div>`;
        this.stageEl.innerHTML = `<div class="k16-hs">${h}</div>`;
      },
    });
    P.cfg.stageEl = P.stage;
    P.card.setAttribute('role', 'group');
    P.card.setAttribute('aria-label', 'Horner yöntemi oynatıcısı');
    const r = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Polinom seç');
    HAZIR.forEach(([, ad], i) => s.append(new Option(ad, i)));
    s.onchange = () => {
      uy.textContent = '';
      P.load(kareler(HAZIR[+s.value][0]).F);
    };
    r.append(s);
    P.ops.append(r);
    const g = V.opsRow(P, 'Kendi katsayıların', '1 -4 9 -10', 'büyük kuvvetten küçüğe, eksik kuvvete 0', [['Çöz', (v) => {
      const L = oku(v);
      uy.textContent = typeof L === 'string' ? L : '';
      if (typeof L !== 'string') P.load(kareler(L).F);
    }, 'primary-soft']]);
    g.setAttribute('aria-label', 'Katsayılar');
    const uy = el('p', 'k16-uy');
    uy.setAttribute('aria-live', 'polite');
    P.ops.append(uy);
    P.load(kareler(HAZIR[0][0]).F);
  };

  // ================================================================ 3) köklerden denklem ve çözüm
  // kök: {r, k} ya da {a, b, k}
  const der = (L) => L.reduce((s, q) => s + (q.b ? 2 : 1) * q.k, 0);
  const pol = (L) => L.reduce((p, q) => {
    for (let i = 0; i < q.k; i++) p = carp(p, q.b ? [1, -2 * q.a, q.a * q.a + q.b * q.b] : [1, -q.r]);
    return p;
  }, [1]);
  const cTex = (q) => {
    const s = q.k > 1 ? `^{${q.k}}` : '';
    if (!q.b) return q.r === 0 ? 'r' + s : `(r${terim(-q.r)})${s}`;
    const kare = q.a === 0 ? 'r^2' : `(r${terim(-q.a)})^2`;
    return `${q.a === 0 ? '(' : '['}${kare}+${q.b * q.b}${q.a === 0 ? ')' : ']'}${s}`;
  };
  const kTex = (q) => (!q.b ? tsay(q.r) : `${q.a ? tsay(q.a) : ''}\\pm ${q.b === 1 ? '' : q.b}i`);
  function terimler(L) {
    let n = 0;
    const p = (k) => {
      const t = Array.from({ length: k }, (_, i) => `c_{${++n}}${i ? (i > 1 ? `x^{${i}}` : 'x') : ''}`).join('+');
      return k > 1 ? `(${t})` : t;
    };
    return L.map((q) => {
      if (!q.b) return us(q.r) ? `${p(q.k)}\\,${us(q.r)}` : p(q.k).replace(/^\((.*)\)$/, '$1');
      const ic = `${p(q.k)}${cs('cos', q.b)}+${p(q.k)}${cs('sin', q.b)}`;
      return us(q.a) ? `${us(q.a)}\\big[${ic}\\big]` : ic;
    });
  }
  const neden = (q) => {
    const x = ['', '1', '1,\\ x', '1,\\ x,\\ x^2', '1,\\ x,\\ x^2,\\ x^3', '1,\\dots,x^4', '1,\\dots,x^5'][q.k];
    if (!q.b)
      return `${mat(`r=${tsay(q.r)}`)}, ${q.k === 1 ? 'tek katlı' : q.k + ' katlı'}: ${q.r === 0 ? `${mat('e^{0x}=1')} olduğu için ${q.k === 1 ? 'yalnız bir sabit' : `üstel görünmez, geriye ${mat(x)} kalır`}.` : q.k === 1 ? `bir üstel, ${mat(us(q.r))}.` : `${mat(us(q.r))} sırayla ${mat(x)} ile çarpılır.`}`;
    return `${mat(kTex(q))}, ${q.k === 1 ? 'tek katlı' : q.k + ' katlı'}: ${q.a ? `reel kısım üstele (${mat(us(q.a))}), ` : 'reel kısım 0, üstel yok; '}sanal kısım açıya. ${q.k > 1 ? `Kosinüsün ve sinüsün önüne <b>ayrı</b> polinomlar gelir, toplam ${2 * q.k} sabit.` : 'İki sabit.'}`;
  };
  const ORNEK = [
    ['16.2', [{ r: -2, k: 1 }, { r: 1, k: 1 }, { r: -1, k: 1 }]],
    ['16.9', [{ a: 0, b: 2, k: 2 }]],
    ['16.15', [{ r: 0, k: 2 }, { r: 1, k: 1 }, { r: -3, k: 1 }]],
    ['16.20', [{ r: 2, k: 1 }, { a: 1, b: 2, k: 1 }]],
    ['16.25', [{ r: 1, k: 2 }, { a: 0, b: 2, k: 1 }]],
  ];
  const ENB = 6;
  V.reg.kokKur = function (host) {
    const c = G.kart(host, 'Kökleri seç, denklemi ve çözümü kur');
    let L = [{ r: 2, k: 1 }, { a: 1, b: 2, k: 1 }];
    let gizli = false;
    let R = -1;
    let A = 0;
    let B = 1;
    const or = el('div', 'viz-row');
    or.append(el('span', 'viz-lbl', 'Hazır kökler'));
    ORNEK.forEach(([ad, K]) => G.dugme(or, 'Soru ' + ad, () => ((L = K.map((q) => ({ ...q }))), ciz())));
    c.append(or);
    const e = el('div', 'k16-ek');
    const d1 = el('div', '', '<p>Reel kök</p>');
    const d2 = el('div', '', '<p>Karmaşık çift a ± bi</p>');
    e.append(d1, d2);
    c.append(e);
    G.kaydir(d1, 'r =', { min: -4, max: 4, step: 1, val: R }, (v) => (R = v));
    const b1 = G.dugme(d1, 'Bu kökü ekle', () => ekle({ r: R, k: 1 }), 'primary-soft');
    G.kaydir(d2, 'a =', { min: -3, max: 3, step: 1, val: A }, (v) => (A = v));
    G.kaydir(d2, 'b =', { min: 1, max: 5, step: 1, val: B }, (v) => (B = v));
    const b2 = G.dugme(d2, 'Bu çifti ekle', () => ekle({ a: A, b: B, k: 1 }), 'primary-soft');
    const kl = el('ul', 'k16-kler');
    const rr = el('div', 'viz-row');
    const bg = G.dugme(rr, '', () => ((gizli = !gizli), ciz()));
    G.dugme(rr, 'Hepsini sil', () => ((L = []), ciz()));
    const ac = G.canli();
    c.append(kl, rr, ac);
    ac.classList.add('k16-alt');
    function ekle(q) {
      const v = L.find((t) => (q.b ? t.b === q.b && t.a === q.a : !t.b && t.r === q.r));
      if (v) v.k++;
      else L.push(q);
      ciz();
    }
    function ciz() {
      const n = der(L);
      b1.disabled = n + 1 > ENB;
      b2.disabled = n + 2 > ENB;
      bg.textContent = gizli ? 'Cevabı göster' : 'Cevabı gizle, önce ben yazayım';
      kl.innerHTML = '';
      L.forEach((q, i) => {
        const li = el('li', `k16-r${i % 6}`, `${mat(kTex(q))}<small>${q.k} kat</small>`);
        const eks = el('button', '', '−');
        const art = el('button', '', '+');
        eks.type = art.type = 'button';
        eks.setAttribute('aria-label', 'Katlılığı azalt ya da kökü çıkar');
        art.setAttribute('aria-label', 'Katlılığı artır');
        art.disabled = n + (q.b ? 2 : 1) > ENB;
        eks.onclick = () => {
          if (--q.k < 1) L.splice(i, 1);
          ciz();
          odak(i, 0);
        };
        art.onclick = () => {
          q.k++;
          ciz();
          odak(i, 1);
        };
        li.append(eks, art);
        kl.append(li);
      });
      if (!n) {
        ac.innerHTML = '<p class="gr-not">Kök yok. Yukarıdan bir kök ekle.</p>';
        return;
      }
      const p = pol(L);
      let h = n >= ENB - 1 && n + 1 > ENB ? `<p class="gr-not">Burada en çok ${ENB}. mertebeye kadar kuruluyor. Yer açmak için bir kökü azalt.</p>` : '';
      if (gizli) h += `<p class="gr-hukum ara">Sıra sende</p><p>${n} kök var. Kâğıda üç şeyi yaz: çarpanların çarpımı, ${n}. mertebeden denklem ve ${n} sabitli genel çözüm. Sonra “Cevabı göster” düğmesine bas.</p>`;
      else
        h +=
          `<p>1) Her kök bir çarpan verir:</p><div class="k16-toplam">${L.map((q, i) => `<span class="k16-t k16-r${i % 6}">${mat(cTex(q))}</span>`).join('')}${mat('=0')}</div>` +
          `<p>2) Çarpılınca karakteristik denklem ve diferansiyel denklem (${n}. mertebe):</p>${matd(polTex(p) + '=0')}${matd(denTex(p))}` +
          `<p>3) Genel çözüm, aynı renkler aynı kökten:</p><div class="k16-toplam">${mat('y=')}${terimler(L).map((t, i) => `<span class="k16-t k16-r${i % 6}">${mat(t)}</span>`).join(mat('+'))}</div>` +
          `<ul class="k16-ned">${L.map((q) => `<li>${neden(q)}</li>`).join('')}</ul><p class="gr-not">Kök sayısı ${n}, sabit sayısı ${n}, mertebe ${n}. Üçü eşit değilse bir şey unutulmuştur.</p>`;
      ac.innerHTML = h;
    }
    const odak = (i, k) => {
      const b = kl.querySelectorAll('li')[Math.min(i, L.length - 1)];
      const t = b && b.querySelectorAll('button')[k];
      if (t) (t.disabled ? b.querySelector('button') : t).focus({ preventScroll: true });
      else b1.focus({ preventScroll: true });
    };
    ciz();
  };

  // ================================================================ 4) sonsuzdaki davranış
  // t: 'r' iki reel [r, s] (s büyük), 'k' katlı r, 'c' a ± bi
  const SD = [
    { ad: "y″ + 2y′ − 3y = 0", t: 'r', r: -3, s: 1 },
    { ad: "y″ + 2y′ = 0", t: 'r', r: -2, s: 0 },
    { ad: "y″ + 4y′ + 4y = 0", t: 'k', r: -2 },
    { ad: "y″ + 9y = 0", t: 'c', a: 0, b: 3 },
    { ad: "y″ + 2y′ + 5y = 0", t: 'c', a: -1, b: 2 },
    { ad: "y″ − y′ + 4,25y = 0", t: 'c', a: 0.5, b: 2 },
  ];
  function sabit(q, A, B) {
    if (q.t === 'r') {
      const c2 = (B - q.r * A) / (q.s - q.r);
      return [A - c2, c2];
    }
    if (q.t === 'k') return [A, B - q.r * A];
    return [A, (B - q.a * A) / q.b];
  }
  function fonk(q, c) {
    if (q.t === 'r') return (x) => c[0] * Math.exp(q.r * x) + c[1] * Math.exp(q.s * x);
    if (q.t === 'k') return (x) => (c[0] + c[1] * x) * Math.exp(q.r * x);
    return (x) => Math.exp(q.a * x) * (c[0] * Math.cos(q.b * x) + c[1] * Math.sin(q.b * x));
  }
  const kats = (q) => (q.t === 'c' ? [1, -2 * q.a, q.a * q.a + q.b * q.b] : q.t === 'k' ? [1, -2 * q.r, q.r * q.r] : [1, -(q.r + q.s), q.r * q.s]);
  V.reg.sinirda = function (host) {
    const c = G.kart(host, 'Başlangıç koşulu ve sonsuzdaki davranış');
    let i = 0;
    let A = 2;
    let B = -4;
    const u = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    SD.forEach((q, j) => s.append(new Option(q.ad, j)));
    s.onchange = () => ((i = +s.value), ciz());
    u.append(s);
    c.append(u);
    const g = el('div', 'gr-iki');
    g.style.marginTop = '12px';
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const sahne = G.sahne(sol, (W) => {
      const q = SD[i];
      const k = sabit(q, A, B);
      const D = G.duzlem({ W, H: Math.round(Math.min(360, Math.max(270, W * 0.72))), x: [-0.3, 6], y: [-6, 6], xadim: 1, yadim: 2 });
      if (q.t === 'r') D.egri((x) => k[0] * Math.exp(q.r * x), 'aile', [0, 6]).egri((x) => k[1] * Math.exp(q.s * x), 'ayk', [0, 6]);
      if (q.t === 'c') {
        const R = Math.hypot(...k);
        D.egri((x) => R * Math.exp(q.a * x), 'ayk', [0, 6]).egri((x) => -R * Math.exp(q.a * x), 'ayk', [0, 6]);
      }
      D.egri(fonk(q, k), 'ana', [0, 6]).teget(0, A, B, '', 24).nokta(0, A, 'ok');
      return D.svg(`${q.ad} denkleminin y(0) = ${say(A)}, y′(0) = ${say(B)} koşullarını sağlayan çözümü`);
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    G.kaydir(r, 'y(0) =', { min: -3, max: 3, step: 1, val: A }, (v) => ((A = v), ciz()));
    G.kaydir(r, "y′(0) =", { min: -10, max: 10, step: 1, val: B }, (v) => ((B = v), ciz()));
    const ley = el('p', 'gr-not k16-alt');
    sol.append(ley);
    function hukum(q, k) {
      const sf = Math.abs(k[0]) < S0 && Math.abs(k[1]) < S0;
      if (sf) return ['ok', 'y = 0: aşikâr çözüm', 'İki koşul da 0. Çözüm her yerde sıfırdır.'];
      if (q.t === 'r' && q.s > 0)
        return Math.abs(k[1]) < S0
          ? ['ok', 'Çözüm 0 değerine gider', `Büyüyen ${mat(us(q.s))} teriminin katsayısı tam 0 oldu. Geriye yalnız sönen terim kaldı.`]
          : ['kotu', `Çözüm ${k[1] > 0 ? '+∞' : '−∞'} yönüne gider`, `${mat('c_2\\neq0')}. Başta küçük olsa bile ${mat(us(q.s))} sonunda baskın çıkar, yönünü ${mat('c_2')} işareti belirler. Söndürmek için ${mat(`y'(0)=${tsay(q.r)}\\,y(0)=${tsay(q.r * A)}`)} seçilmeli.`];
      if (q.t === 'r') return ['ara', `Çözüm ${say(k[1])} değerine yaklaşır`, `Kökler ${mat(tsay(q.r))} ve ${mat('0')}. ${mat(us(q.r))} söner, geriye sabit terim ${mat('c_2')} kalır.`];
      if (q.t === 'k') return ['ok', 'Çözüm 0 değerine gider', `Kök eksi ve çift katlı. ${mat('x')} büyüse de ${mat(us(q.r))} daha hızlı küçülür. Hangi koşulu seçersen seç sonuç aynı.`];
      if (q.a === 0) return ['ara', 'Limit yok: çözüm periyodik ve sınırlı', `Reel kısım 0. Eğri ${mat(`\\pm\\sqrt{c_1^2+c_2^2}\\approx\\pm${say(Math.hypot(...k)).replace(',', '{,}')}`)} arasında kalır, hiç sönmez.`];
      if (q.a < 0) return ['ok', 'Çözüm salınarak 0 değerine gider', `Reel kısım ${mat(tsay(q.a))}, eksi. Zarf ${mat(us(q.a))} ile küçülür. Koşullar yalnız ilk genliği değiştirir.`];
      return ['kotu', 'Genliği büyüyen salınım, limit yok', `Reel kısım ${mat(tsay(q.a))}, artı. Zarf ${mat(us(q.a))} ile büyür. ${mat('y=0')} dışında hiçbir koşul bunu durduramaz.`];
    }
    function ciz() {
      const q = SD[i];
      const k = sabit(q, A, B);
      sahne();
      ley.innerHTML = q.t === 'r' ? `Kalın eğri çözüm. İnce eğri ${mat(`c_1${us(q.r)}`)}, kesikli eğri ${mat(`c_2${us(q.s)}`)} terimi.` : q.t === 'c' ? 'Kalın eğri çözüm, kesikli eğriler zarf.' : 'Kalın eğri çözüm.';
      let gen, k1, k2;
      if (q.t === 'r') {
        gen = `c_1${us(q.r)}+c_2${us(q.s)}`;
        k1 = `c_1+c_2=${tsay(A)}`;
        k2 = `${bas(terim(q.r, 'c_1') + terim(q.s, 'c_2'))}=${tsay(B)}`;
      } else if (q.t === 'k') {
        gen = `(c_1+c_2x)\\,${us(q.r)}`;
        k1 = `c_1=${tsay(A)}`;
        k2 = `${bas(terim(q.r, 'c_1'))}+c_2=${tsay(B)}`;
      } else {
        const ic = `c_1${cs('cos', q.b)}+c_2${cs('sin', q.b)}`;
        gen = us(q.a) ? `${us(q.a)}\\left(${ic}\\right)` : ic;
        k1 = `c_1=${tsay(A)}`;
        k2 = `${bas(terim(q.a, 'c_1') + terim(q.b, 'c_2'))}=${tsay(B)}`;
      }
      const [cl, ba, ne] = hukum(q, k);
      ac.innerHTML =
        `<p>${mat(polTex(kats(q)) + '=0')} köklerinden:</p>${matd('y=' + gen)}<p>${mat('x=0')} yazınca iki koşul:</p>${matd(k1)}${matd(k2)}<p>Sonuç: ${mat(`c_1=${tsay(k[0])}`)}, ${mat(`c_2=${tsay(k[1])}`)}.</p>` +
        `<p class="gr-hukum ${cl}">${ba}</p><p>${ne}</p>`;
    }
    ciz();
  };

  // doğrulama betiği için
  V.k16 = { cozum, kareler, HAZIR, oku, pol, terimler, der, ORNEK, SD, sabit, fonk, kats, genelCozum, denTex, polTex };
})();

/* Konu 17 arayüzleri: turevZinciri, tahminKur, katsayiOynat, rezonans.
   Hesaplar tek motorla yapılır: terim = x^k e^{ax} cos bx / sin bx, anahtarı "k|a|b|c" ya da "k|a|b|s". */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, mat, matd, bas } = G;
  // Bu konuda paydalar büyüyebilir (31/108 gibi): ondalığa çevirmeden kesir yaz
  const tsay = (v) => G.tsay(v, 400);
  const terim = (k, ad) => {
    if (Math.abs(k) < 1e-9) return '';
    const a = Math.abs(k);
    return (k < 0 ? '-' : '+') + (ad && Math.abs(a - 1) < 1e-9 ? '' : tsay(a)) + (ad || '');
  };

  // ---------------------------------------------------------------- terim cebiri
  const an = (k, a, b, t) => `${k}|${a}|${b}|${b ? t : 'c'}`;
  const co = (s) => {
    const [k, a, b, t] = s.split('|');
    return { k: +k, a: +a, b: +b, t };
  };
  const kx = (a) => (a === 1 ? '' : a === -1 ? '-' : a) + 'x';
  const tt = (s) => {
    const { k, a, b, t } = co(s);
    const u = (k ? (k === 1 ? 'x' : `x^{${k}}`) : '') + (a ? `e^{${kx(a)}}` : '') + (b ? `\\${t === 'c' ? 'cos' : 'sin'} ${kx(b)}` : '');
    return u || '1';
  };
  const ekle = (M, s, v) => {
    if (Math.abs(v) < 1e-12) return;
    const y = (M.get(s) || 0) + v;
    if (Math.abs(y) < 1e-12) M.delete(s);
    else M.set(s, y);
  };
  const turev = (M) => {
    const N = new Map();
    M.forEach((v, s) => {
      const { k, a, b, t } = co(s);
      if (k) ekle(N, an(k - 1, a, b, t), v * k);
      if (a) ekle(N, s, v * a);
      if (b) ekle(N, an(k, a, b, t === 'c' ? 's' : 'c'), t === 'c' ? -v * b : v * b);
    });
    return N;
  };
  const nturev = (M, n) => {
    for (let i = 0; i < n; i++) M = turev(M);
    return M;
  };
  const yazF = (M) => bas([...M].map(([s, v]) => terim(v, tt(s) === '1' ? '' : tt(s))).join(''));
  // Kendisi ve türevlerinden çıkan küme, geliş sırasıyla
  const kume = (s) => {
    const S = [s];
    let M = new Map([[s, 1]]);
    for (let i = 0; i < 12; i++) {
      M = turev(M);
      M.forEach((_, q) => S.includes(q) || S.push(q));
    }
    return S;
  };
  const HARF = 'ABCDEFGHIJK';

  // Doğrusal denklem takımı: sat = [[katsayılar], sağ]. Tek çözüm yoksa null
  const cozum = (sat, n) => {
    const M = sat.map(([a, s]) => [...a, s]);
    let r = 0;
    for (let c = 0; c < n; c++) {
      let p = r;
      for (let i = r; i < M.length; i++) if (Math.abs(M[i][c]) > Math.abs(M[p] ? M[p][c] : 0)) p = i;
      if (!M[p] || Math.abs(M[p][c]) < 1e-9) return null;
      [M[r], M[p]] = [M[p], M[r]];
      const d = M[r][c];
      M[r] = M[r].map((q) => q / d);
      M.forEach((R, i) => {
        if (i !== r) {
          const f = R[c];
          M[i] = R.map((q, j) => q - f * M[r][j]);
        }
      });
      r++;
    }
    for (let i = r; i < M.length; i++) if (Math.abs(M[i][n]) > 1e-9) return null;
    return M.slice(0, n).map((R) => R[n]);
  };
  // L: [en yüksek türevin katsayısı, ..., y'nin katsayısı]; Y: tahmindeki terimler; b: Map
  // Her tür için: hangi türevden ne geliyor, toplam, sağ taraf
  const satirlar = (L, Y, b) => {
    const n = L.length - 1;
    const R = new Map();
    const al = (s) => R.get(s) || (R.set(s, { s, kol: L.map(() => Y.map(() => 0)), top: Y.map(() => 0), sag: 0 }), R.get(s));
    Y.forEach((q, j) =>
      L.forEach((c, i) => {
        if (c)
          nturev(new Map([[q, 1]]), n - i).forEach((v, s) => {
            const r = al(s);
            r.kol[i][j] += c * v;
            r.top[j] += c * v;
          });
      })
    );
    b.forEach((v, s) => (al(s).sag = v));
    const sira = (s) => {
      const { k, a, b: be, t } = co(s);
      return [a ? 0 : be ? 1 : 2, a, be, -k, t === 'c' ? 0 : 1];
    };
    return [...R.values()].sort((p, q) => {
      const [x, y] = [sira(p.s), sira(q.s)];
      for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
      return 0;
    });
  };
  const harfli = (v) => bas(v.map((c, j) => terim(c, HARF[j])).join(''));
  // Tahmini aynı e^{ax} ortak olacak biçimde topla
  const yaz = (Y, kat) => bas(Y.map((s, j) => {
    if (!kat) return '+' + HARF[j] + (tt(s) === '1' ? '' : tt(s));
    return terim(kat[j], tt(s) === '1' ? '' : tt(s));
  }).join(''));

  // ---------------------------------------------------------------- 1) türev zinciri
  const kd = (...q) => new Map(q);
  const ZN = [
    { ad: 'x³', b: '3|0|0|c' },
    { ad: 'e²ˣ', b: '0|2|0|c' },
    { ad: 'sin 3x', b: '0|0|3|s' },
    { ad: 'x²e²ˣ', b: '2|2|0|c' },
    { ad: 'x cos x', b: '1|0|1|c' },
    { ad: 'eˣ sin 2x', b: '0|1|2|s' },
    { ad: '1/x', f: '\\frac1x', z: [['-\\frac{1}{x^2}', ['\\frac{1}{x^2}']], ['\\frac{2}{x^3}', ['\\frac{1}{x^3}']], ['-\\frac{6}{x^4}', ['\\frac{1}{x^4}']], ['\\frac{24}{x^5}', ['\\frac{1}{x^5}']]], n: 'Paydadaki kuvvet her türevde bir artıyor.' },
    { ad: 'tan x', f: '\\tan x', z: [['1+\\tan^{2} x', ['1', '\\tan^{2} x']], ['2\\tan x+2\\tan^{3} x', ['\\tan^{3} x']], ['2+8\\tan^{2} x+6\\tan^{4} x', ['\\tan^{4} x']], ['16\\tan x+40\\tan^{3} x+24\\tan^{5} x', ['\\tan^{5} x']]], n: 'Her türevde tanjantın bir üst kuvveti geliyor.' },
    { ad: 'ln x', f: '\\ln x', z: [['\\frac{1}{x}', ['\\frac1x']], ['-\\frac{1}{x^2}', ['\\frac{1}{x^2}']], ['\\frac{2}{x^3}', ['\\frac{1}{x^3}']], ['-\\frac{6}{x^4}', ['\\frac{1}{x^4}']]], n: 'İlk türevden sonra 1/x zincirine giriyor, o da bitmiyor.' },
  ];
  const zincir = (q) => {
    if (!q.b) return { f: q.f, ilk: [q.f], z: q.z, uc: false };
    const S = [q.b];
    let M = kd([q.b, 1]);
    const z = [];
    for (let i = 0; i < 12; i++) {
      M = turev(M);
      const yeni = [...M.keys()].filter((s) => !S.includes(s));
      S.push(...yeni);
      z.push([M.size ? yazF(M) : '0', yeni.map(tt)]);
      if (!yeni.length) break;
    }
    return { f: tt(q.b), ilk: [tt(q.b)], z, uc: true, S };
  };
  V.reg.turevZinciri = function (host) {
    const c = G.kart(host, 'Türev al, kümeyi kur');
    let q = ZN[3];
    let Z = zincir(q);
    let n = 0;
    G.secim(c, 'Fonksiyon', ZN.map((x, i) => [String(i), x.ad]), '3', (i) => {
      q = ZN[+i];
      Z = zincir(q);
      n = 0;
      ciz();
    });
    const g = el('div', 'gr-iki');
    const sol = el('div');
    const zin = el('ol', 'k17-zin');
    const r = el('div', 'viz-row gr-sat');
    sol.append(zin, r);
    const sag = el('div');
    const kum = el('div', 'k17-kume');
    const ac = G.canli();
    sag.append(el('p', 'k17-bas', 'Küme'), kum, ac);
    g.append(sol, sag);
    c.append(g);
    const dt = G.dugme(r, 'Türev al', () => {
      n++;
      ciz();
    }, 'primary');
    G.dugme(r, 'Baştan', () => {
      n = 0;
      ciz();
    });
    function ciz() {
      const son = n >= Z.z.length;
      zin.innerHTML = [[Z.f, Z.ilk], ...Z.z.slice(0, n)]
        .map(([t, y], i) => `<li class="${i === n ? 'on' : ''}"><span class="k17-no">${i ? i + '. türev' : 'başlangıç'}</span><span class="k17-tr">${mat(t)}</span></li>`)
        .join('');
      const L = [Z.f];
      Z.z.slice(0, n).forEach(([, y]) => L.push(...y));
      const yeni = n ? Z.z[n - 1][1] : Z.ilk;
      kum.innerHTML = L.map((t) => `<span class="k17-c ${yeni.includes(t) ? 'yeni' : ''}">${mat(t)}</span>`).join('') + (Z.uc && son ? '' : '<span class="k17-c bos">…</span>');
      let h = '';
      if (!n) h = `<p>Kümeye önce fonksiyonun kendisi yazılır. Türev al ve <b>yeni</b> bir fonksiyon çıkıp çıkmadığına bak. Sayı çarpanları kümeye yazılmaz.</p>`;
      else if (yeni.length) h = `<p>${n}. türevde yeni gelen: ${yeni.map(mat).join(' ve ')}. Kümeye eklendi, çerçevesi turuncu.</p>`;
      else h = `<p>${n}. türev ${mat(Z.z[n - 1][0])}. ${Z.z[n - 1][0] === '0' ? 'Sıfır, yeni bir fonksiyon değil.' : 'İçindeki bütün fonksiyonlar zaten kümede.'}</p>`;
      if (son && Z.uc)
        h += `<p class="gr-hukum ok">Küme tamam: ${L.length} eleman, ${L.length} harf</p>${matd('y_p=' + yaz(Z.S))}<p class="gr-not">Çakışma yoksa tahmin budur. Bundan sonra kaç türev alırsan al yeni bir şey çıkmaz.</p>`;
      if (son && !Z.uc) h += `<p class="gr-hukum kotu">UC fonksiyonu değil</p><p>${q.n} Küme hiç tamamlanmaz. Sonsuz tane harf yazılamayacağı için bu yöntem uygulanamaz.</p>`;
      ac.innerHTML = h;
      dt.disabled = son;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 2) tahmin kurucu
  // kok: [a, b, kat]; b>0 ise a ± bi çifti
  const DN = [
    { ad: 'y″ − 3y′ + 2y', d: "y''-3y'+2y", L: [1, -3, 2], kok: [[1, 0, 1], [2, 0, 1]] },
    { ad: 'y″ − 4y′ + 3y', d: "y''-4y'+3y", L: [1, -4, 3], kok: [[1, 0, 1], [3, 0, 1]] },
    { ad: 'y″ − 4y′ + 4y', d: "y''-4y'+4y", L: [1, -4, 4], kok: [[2, 0, 2]] },
    { ad: 'y″ − y′', d: "y''-y'", L: [1, -1, 0], kok: [[0, 0, 1], [1, 0, 1]] },
    { ad: 'y‴ + y″', d: "y'''+y''", L: [1, 1, 0, 0], kok: [[0, 0, 2], [-1, 0, 1]] },
    { ad: 'y″ + 4y', d: "y''+4y", L: [1, 0, 4], kok: [[0, 2, 1]] },
    { ad: 'y″ − 2y′ + 5y', d: "y''-2y'+5y", L: [1, -2, 5], kok: [[1, 2, 1]] },
  ];
  const TR = [['1', '0|0|0|c'], ['x', '1|0|0|c'], ['x²', '2|0|0|c'], ['eˣ', '0|1|0|c'], ['e²ˣ', '0|2|0|c'], ['x e²ˣ', '1|2|0|c'], ['sin x', '0|0|1|s'], ['cos 2x', '0|0|2|c'], ['eˣ cos 2x', '0|1|2|c']];
  const sayiT = (a, b) => (b ? `${a ? a : ''}\\pm ${b === 1 ? '' : b}i` : String(a));
  const homojen = (D) => {
    const L = [];
    D.kok.forEach(([a, b, m]) => {
      for (let k = 0; k < m; k++) (b ? ['c', 's'] : ['c']).forEach((t) => L.push(an(k, a, b, t)));
    });
    return L;
  };
  const kur = (D, sec) => {
    const H = homojen(D);
    const K = sec.map((s) => ({ s, S: kume(s) }));
    K.forEach((q, i) => {
      const j = K.findIndex((w, k) => k !== i && q.S.every((e) => w.S.includes(e)) && (w.S.length > q.S.length || k < i));
      q.at = j < 0 ? null : j;
      const { a, b } = co(q.s);
      q.a = a;
      q.b = b;
      const kk = D.kok.find(([x, y]) => x === a && y === b);
      q.m = kk ? kk[2] : 0;
      q.cak = q.S.filter((e) => H.includes(e));
      q.Y = q.S.map((e) => {
        const o = co(e);
        return an(o.k + q.m, o.a, o.b, o.t);
      });
    });
    const Y = K.filter((q) => q.at === null).flatMap((q) => q.Y);
    const b = new Map();
    sec.forEach((s) => ekle(b, s, 1));
    const R = satirlar(D.L, Y, b);
    return { H, K, Y, b, R, kat: cozum(R.map((r) => [r.top, r.sag]), Y.length) };
  };
  const chip = (L, cls) => L.map((s) => `<span class="k17-c ${typeof cls === 'function' ? cls(s) : cls || ''}">${mat(tt(s))}</span>`).join('');
  V.reg.tahminKur = function (host) {
    const c = G.kart(host, 'Sağ taraftan özel çözümün biçimine');
    let D = DN[0];
    let sec = ['0|2|0|c', '1|0|0|c', '0|0|0|c'];
    let ac = 1;
    const ust = el('div', 'k17-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Sol taraf seç');
    DN.forEach((d, i) => s.append(new Option(`${d.ad} = …`, i)));
    s.onchange = () => {
      D = DN[+s.value];
      ac = 1;
      ciz();
    };
    ust.append(el('span', 'k17-et', 'Sol taraf'), s);
    const tr = el('div', 'k17-ust');
    tr.append(el('span', 'k17-et', 'Sağ taraf (en çok 3)'));
    const dg = TR.map(([ad, q]) => {
      const b = G.dugme(tr, ad, () => {
        if (sec.includes(q)) {
          if (sec.length === 1) return;
          sec = sec.filter((x) => x !== q);
        } else {
          if (sec.length === 3) return;
          sec = [...sec, q];
        }
        ac = 1;
        ciz();
      }, 'k17-sec');
      return [q, b];
    });
    const den = el('div', 'k17-den');
    const lis = el('ol', 'k17-adim');
    lis.setAttribute('aria-live', 'polite');
    const r = el('div', 'viz-row gr-sat');
    c.append(ust, tr, den, lis, r);
    const son = G.dugme(r, 'Sonraki adım', () => {
      ac++;
      ciz();
    }, 'primary');
    const hep = G.dugme(r, 'Hepsini aç', () => {
      ac = 6;
      ciz();
    });
    G.dugme(r, 'Baştan', () => {
      ac = 1;
      ciz();
    });
    const AD = ['Homojen çözüm', 'UC kümeleri', 'Kapsanan küme var mı?', 'Çakışma var mı?', 'Özel çözümün biçimi', 'Katsayılar'];
    function adim(i, Q) {
      const kal = Q.K.filter((q) => q.at === null);
      if (i === 0) {
        const k = D.kok.map(([a, b, m]) => `${mat('r=' + sayiT(a, b))} (${m === 1 ? 'tek katlı' : 'çift katlı'})`).join(', ');
        return `<p>Kökler: ${k}. Homojen çözümün parçaları:</p><div class="k17-kume">${chip(Q.H, 'hom')}</div>`;
      }
      if (i === 1) return Q.K.map((q, j) => `<div class="k17-kume"><span class="k17-s">${mat(`S_${j + 1}`)}</span>${chip(q.S)}</div>`).join('') + '<p>Her terimin kendisi ve türevlerinden çıkan fonksiyonlar. Sayı çarpanı yazılmaz.</p>';
      if (i === 2) {
        const at = Q.K.map((q, j) => [q, j]).filter(([q]) => q.at !== null);
        if (!at.length) return `<p>${Q.K.length === 1 ? 'Tek küme var, atılacak bir şey yok.' : 'Hiçbiri ötekinin içinde değil. <b>Hepsi kalır.</b>'}</p>`;
        return at.map(([q, j]) => `<div class="k17-kume"><span class="k17-s">${mat(`S_${j + 1}`)}</span>${chip(q.S, 'atil')}</div><p>${mat(`S_${j + 1}${Q.K[q.at].S.length === q.S.length ? '=' : '\\subset '}S_${q.at + 1}`)}: bütün elemanları ${mat(`S_${q.at + 1}`)} içinde. <b>Atılır</b>, yoksa aynı fonksiyona iki harf vermiş oluruz.</p>`).join('');
      }
      if (i === 3)
        return kal
          .map((q) => {
            const j = Q.K.indexOf(q) + 1;
            const sy = mat(sayiT(q.a, q.b));
            if (!q.m) return `<div class="k17-kume"><span class="k17-s">${mat(`S_${j}`)}</span>${chip(q.S, 'iyi')}</div><p>Kümenin sayısı ${sy}. Kökler arasında yok: <b>çakışma yok</b>, küme aynen kalır.</p>`;
            return `<div class="k17-kume"><span class="k17-s">${mat(`S_${j}`)}</span>${chip(q.S, (e) => (q.cak.includes(e) ? 'cak' : ''))}</div><p>Kümenin sayısı ${sy} ve bu ${q.m === 1 ? 'tek' : 'çift'} katlı bir kök. Kırmızı eleman${q.cak.length > 1 ? 'lar' : ''} ${mat('y_h')} içinde: sol tarafa konunca ${mat('0')} verir. Kümenin <b>tamamı</b> ${mat(q.m === 1 ? 'x' : `x^{${q.m}}`)} ile çarpılır:</p><div class="k17-kume"><span class="k17-s">${mat(`S_${j}'`)}</span>${chip(q.Y, 'iyi')}</div>`;
          })
          .join('');
      if (i === 4) return `<p>Kalan her elemana bir harf ver ve topla:</p>${matd('y_p=' + yaz(Q.Y))}`;
      const esit = Q.R.filter((w) => w.top.some((v) => Math.abs(v) > 1e-9)).map((w) => `<li>${mat(tt(w.s))} <span>için</span> ${mat(`${harfli(w.top)}=${tsay(w.sag)}`)}</li>`).join('');
      return `<p>Denklemde yerine yaz, her türün miktarını eşitle:</p><ul class="k17-es">${esit}</ul><p>Çözünce ${mat(Q.kat.map((v, j) => `${HARF[j]}=${tsay(v)}`).join(',\\ '))}.</p>${matd('y=y_h' + yaz(Q.Y, Q.kat).replace(/^(?!-)/, '+'))}`;
    }
    function ciz() {
      const Q = kur(D, sec);
      dg.forEach(([q, b]) => {
        const v = sec.includes(q);
        b.classList.toggle('on', v);
        b.setAttribute('aria-pressed', v);
        b.disabled = !v && sec.length === 3;
      });
      den.innerHTML = matd(`${D.d}=${sec.map(tt).join('+')}`);
      lis.innerHTML = AD.map((a, i) => (i < ac ? `<li class="${i === ac - 1 ? 'on' : ''}"><b class="k17-ab">${i + 1}. ${a}</b>${adim(i, Q)}</li>` : '')).join('') + (ac < 6 ? `<li class="bek">${ac + 1}. ${AD[ac]} <span>Önce kendin düşün, sonra aç.</span></li>` : '');
      son.disabled = hep.disabled = ac >= 6;
    }
    ciz();
  };

  // ---------------------------------------------------------------- 3) katsayı eşitleme oynatıcısı
  const E = (k, a, b, t) => an(k, a, b, t || 'c');
  const KS = [
    { ad: 'Soru 17.6', d: "y''-5y'+6y=x^2+2x-1", L: [1, -5, 6], Y: [E(2, 0, 0), E(1, 0, 0), E(0, 0, 0)], b: [[E(2, 0, 0), 1], [E(1, 0, 0), 2], [E(0, 0, 0), -1]] },
    { ad: 'Soru 17.5', d: "y''-3y'+2y=e^x-\\sin x", L: [1, -3, 2], Y: [E(1, 1, 0), E(0, 0, 1, 's'), E(0, 0, 1)], b: [[E(0, 1, 0), 1], [E(0, 0, 1, 's'), -1]] },
    { ad: 'Soru 17.10', d: "y''-y'-2y=e^{-x}-2x", L: [1, -1, -2], Y: [E(1, -1, 0), E(1, 0, 0), E(0, 0, 0)], b: [[E(0, -1, 0), 1], [E(1, 0, 0), -2]] },
    { ad: 'Soru 17.12', d: "y''-2y'+5y=4e^x-10\\cos x", L: [1, -2, 5], Y: [E(0, 1, 0), E(0, 0, 1), E(0, 0, 1, 's')], b: [[E(0, 1, 0), 4], [E(0, 0, 1), -10]] },
    { ad: 'Soru 17.21', d: "y''+y'-6y=18x^2-19", L: [1, 1, -6], Y: [E(2, 0, 0), E(1, 0, 0), E(0, 0, 0)], b: [[E(2, 0, 0), 18], [E(0, 0, 0), -19]] },
  ];
  const bastaki = (c, ad) => (c === 1 ? '' : c === -1 ? '-' : c) + ad;
  // Oynatıcı kareleri
  const kareler = (q) => {
    const R = satirlar(q.L, q.Y, new Map(q.b));
    const n = q.L.length - 1;
    const F = [];
    const T = R.map(() => ({ ac: 0 }));
    const bul = {};
    // msg ve alt gösterim anında üretilir: KaTeX geç yüklenirse ham metin önbellekte kalmasın
    const kare = ({ msg, alt, ...o }) => F.push({ R, q, T: T.map((t) => ({ ...t })), bul: { ...bul }, ...o, get msg() { return msg(); }, get alt() { return alt(); } });
    const tm = (d) => bas(q.Y.map((s, j) => {
      const M = nturev(kd([s, 1]), d);
      if (!M.size) return '';
      const ic = yazF(M);
      return M.size > 1 ? `+${HARF[j]}(${ic})` : [...M].map(([w, v]) => terim(v, HARF[j] + (tt(w) === '1' ? '' : tt(w)))).join('');
    }).join(''));
    kare({ msg: () => 'Tahmin hazır. Harfleri bulmak için türevleri alıp denkleme koyacağız.', alt: () => matd('y_p=' + yaz(q.Y)) });
    kare({ msg: () => 'Türevler alındı.', alt: () => matd("y_p'=" + tm(1)) + matd("y_p''=" + tm(2)) });
    R.forEach((r, i) => {
      T[i].ac = 1;
      const sfr = r.top.every((v) => Math.abs(v) < 1e-9);
      const gel = q.L.map((c, k) => [c, k]).filter(([c, k]) => c && r.kol[k].some((v) => v)).map(([c, k]) => mat(`${bastaki(c, "y_p" + "'".repeat(n - k))}`));
      kare({
        si: i,
        msg: () => sfr
          ? `${mat(tt(r.s))} satırı: hepsi birbirini götürdü. Çakışmayı ${mat('x')} ile çarparak doğru düzelttiğimizin işareti budur.`
          : `${mat(tt(r.s))} satırı: ${gel.join(', ')} parçalarından gelen ${mat(tt(r.s) === '1' ? '1' : tt(r.s))} miktarlarını topla. Sağda ${r.sag ? `${mat(tsay(r.sag))} tane var.` : 'hiç yok, miktarı 0.'}`,
        alt: () => matd(`${harfli(r.top)}=${tsay(r.sag)}`),
      });
    });
    // Çözüm: tek bilinmeyenli satır varsa o, yoksa iki satırı birlikte
    let kal = R.map((r, i) => i).filter((i) => R[i].top.some((v) => Math.abs(v) > 1e-9));
    const bil = (i) => R[i].top.map((v, j) => [v, j]).filter(([v, j]) => Math.abs(v) > 1e-9 && !(j in bul));
    const sagi = (i) => R[i].sag - R[i].top.reduce((t, v, j) => t + (j in bul ? v * bul[j] : 0), 0);
    let gv = 20;
    while (kal.length && gv--) {
      const tek = kal.find((i) => bil(i).length === 1);
      if (tek != null) {
        const [[v, j]] = bil(tek);
        const s = sagi(tek);
        const yerine = R[tek].top.some((w, k) => Math.abs(w) > 1e-9 && k in bul);
        const ilk = `${harfli(R[tek].top)}=${tsay(R[tek].sag)}`;
        bul[j] = s / v;
        T[tek].cz = 1;
        kal = kal.filter((i) => i !== tek);
        kare({ si: tek, msg: () => `${yerine ? 'Bulunan harfleri yerine koyunca' : 'Bu satırda'} tek bilinmeyen var: ${mat(HARF[j])}.`, alt: () => matd(`${ilk}${yerine ? `\\ \\Rightarrow\\ ${bas(terim(v, HARF[j]))}=${tsay(s)}` : ''}\\ \\Rightarrow\\ ${HARF[j]}=${tsay(bul[j])}`) });
        continue;
      }
      // iki bilinmeyenli çift: sağı 0 olan satırdan birini ötekiyle yaz
      const i1 = kal.find((i) => bil(i).length === 2 && Math.abs(sagi(i)) < 1e-9);
      const i2 = kal.find((i) => i !== i1 && bil(i).length === 2);
      const [[p, u], [r, w]] = bil(i1);
      // |oran| tam sayı olan harfi yalnız bırak
      const [U, W, or] = Number.isInteger(-r / p) ? [u, w, -r / p] : [w, u, -p / r];
      const k2 = R[i2].top[W] + R[i2].top[U] * or;
      const s2 = sagi(i2);
      kare({ si: i1, msg: () => `Sağı 0 olan satırdan bir harfi ötekiyle yaz.`, alt: () => matd(`${harfli(R[i1].top)}=0\\ \\Rightarrow\\ ${HARF[U]}=${bas(terim(or, HARF[W]))}`) });
      bul[W] = s2 / k2;
      T[i2].cz = 1;
      kare({ si: i2, msg: () => `Öteki satıra koy: tek bilinmeyen kaldı.`, alt: () => matd(`${harfli(R[i2].top)}=${tsay(R[i2].sag)}\\ \\Rightarrow\\ ${bas(terim(k2, HARF[W]))}=${tsay(s2)}\\ \\Rightarrow\\ ${HARF[W]}=${tsay(bul[W])}`) });
      bul[U] = or * bul[W];
      T[i1].cz = 1;
      kare({ si: i1, msg: () => 'Geri koy.', alt: () => matd(`${HARF[U]}=${bas(terim(or, HARF[W]))}=${tsay(bul[U])}`) });
      kal = kal.filter((i) => i !== i1 && i !== i2);
    }
    const kat = q.Y.map((_, j) => bul[j]);
    kare({ msg: () => 'Harflerin hepsi bulundu. Son iş: tahmin ettiğin biçime geri dönüp fonksiyonu tam yaz.', alt: () => matd('y_p=' + yaz(q.Y, kat)), son: kat });
    return F;
  };
  V.reg.katsayiOynat = function (host) {
    const P = new V.Player(host, {
      speed: 1,
      stageClass: 'k17-os',
      render(f, sure, Pl) {
        const n = f.q.L.length - 1;
        const kol = f.q.L.map((c, k) => [c, k]).filter(([c]) => c);
        const hc = (i, h, cls = '') => `<td class="${cls} ${f.T[i].ac ? 'dolu' : ''}">${f.T[i].ac ? h : ''}</td>`;
        Pl.stage.innerHTML =
          `<div class="k17-den">${matd(f.q.d)}</div><div class="k17-tk"><table class="k17-tab"><thead><tr><th>tür</th>${kol.map(([c, k]) => `<th>${mat(`${k ? (c < 0 ? '' : '+') : ''}${bastaki(c, 'y' + "'".repeat(n - k))}`)}</th>`).join('')}<th>toplam</th><th>sağ</th></tr></thead><tbody>` +
          f.R.map((r, i) => `<tr class="${i === f.si ? 'on' : ''} ${f.T[i].cz ? 'cz' : ''}"><th>${mat(tt(r.s))}</th>${kol.map(([, k]) => hc(i, mat(harfli(r.kol[k])))).join('')}${hc(i, mat(harfli(r.top)), 'top')}${hc(i, mat(tsay(r.sag)), 'sag')}</tr>`).join('') +
          `</tbody></table></div><div class="k17-alt">${f.alt}</div><div class="k17-kume">${f.q.Y.map((s, j) => `<span class="k17-c ${j in f.bul ? 'iyi' : 'bos'}">${mat(HARF[j] + '=' + (j in f.bul ? tsay(f.bul[j]) : '?'))}</span>`).join('')}</div>`;
      },
    });
    const r = V.btnRow(P, 'Denklem', KS.map((q, i) => [q.ad, () => sec(i)]));
    const sec = (i) => {
      r.querySelectorAll('button').forEach((b, k) => {
        b.classList.toggle('on', k === i);
        b.setAttribute('aria-pressed', k === i);
      });
      P.load(kareler(KS[i]), false);
    };
    sec(0);
  };

  // ---------------------------------------------------------------- 4) rezonans
  const XS = 30;
  const rezo = (w) => (Math.abs(w - 2) < 1e-9 ? { f: (x) => (x * Math.sin(2 * x)) / 4, z: (x) => x / 4 } : { f: (x) => (Math.cos(w * x) - Math.cos(2 * x)) / (4 - w * w), z: (x) => Math.abs((2 * Math.sin(((w - 2) * x) / 2)) / (4 - w * w)) });
  V.reg.rezonans = function (host) {
    const c = G.kart(host, 'y″ + 4y = cos ωx: tempoyu değiştir');
    let w = 1;
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const sahne = G.sahne(sol, (W) => {
      const R = rezo(w);
      const D = G.duzlem({ W, H: Math.round(Math.min(360, Math.max(260, W * 0.62))), x: [-2.6, XS], y: [-8, 8], xadim: 5, yadim: 2 });
      D.egri(R.z, 'ayk', [0, XS]).egri((x) => -R.z(x), 'ayk', [0, XS]);
      const p = [];
      for (let i = 0; i <= 900; i++) p.push([(XS * i) / 900, R.f((XS * i) / 900)]);
      D.cizgi(p, 'ana');
      return D.svg(`omega ${say(w)} için çözüm eğrisi ve zarfı`);
    });
    const ac = G.canli();
    g.append(ac);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    const kw = G.kaydir(r, 'ω =', { min: 1, max: 3, step: 0.05, val: w }, (v) => ayar(Math.round(v * 100) / 100));
    const r2 = el('div', 'viz-row gr-sat');
    sol.append(r2);
    [['ω = 1', 1], ['ω = 1,8', 1.8], ['ω = 1,95', 1.95], ['ω = 2 (çakışma)', 2]].forEach(([t, v]) =>
      G.dugme(r2, t, () => {
        kw.set(v);
        ayar(v);
      }, 'primary-soft')
    );
    function ayar(v) {
      w = v;
      sahne();
      const T = String(w).replace('.', '{,}');
      const wx = w === 1 ? 'x' : T + 'x';
      const pd = 4 - w * w;
      let h = `<p>Koşullar hep ${mat('y(0)=0')}, ${mat("y'(0)=0")}. Kökler ${mat('\\pm2i')}, sağ tarafın sayısı ${mat(`\\pm ${w === 1 ? '' : T}i`)}.</p>`;
      if (w === 2)
        h += `<p class="gr-hukum kotu">Çakışma: genlik sınırsız büyür</p>${matd('y=\\tfrac14x\\sin2x')}<p>Payda ${mat('4-2^2=0')} olduğu için eski formül kullanılamaz. ${mat('A\\cos2x+B\\sin2x')} zaten homojen çözümdür. ${mat('x')} ile çarpınca zarf ${mat('\\pm\\frac x4')} doğruları olur ve hiç kapanmaz.</p>`;
      else {
        h += matd(`y=\\frac{\\cos ${wx}-\\cos2x}{4-${w === 1 ? '1' : T + '^2'}}=\\frac{\\cos ${wx}-\\cos2x}{${String(Math.round(pd * 1e4) / 1e4).replace('.', '{,}')}}`);
        const yk = Math.abs(w - 2) <= 0.3;
        h += `<p class="gr-hukum ${yk ? 'ara' : 'ok'}">${yk ? 'Yakın tempo: uzun süre büyür, sonra söner' : 'Çakışma yok: sınırlı salınım'}</p>`;
        h += yk
          ? `<p>Payda sıfıra yaklaştı, zarfın tepesi ${mat(`\\frac{2}{|4-\\omega^2|}\\approx${String(Math.round(200 / Math.abs(pd)) / 100).replace('.', '{,}')}`)}. İtişler uzun süre salınımla aynı yönde kalıyor, sonra tempolar ayrışıyor. ${mat('\\omega')} sayısı 2'ye yaklaştıkça bu ayrışma daha geç gelir.</p>`
          : `<p>${mat('y_p=A\\cos\\omega x')} yeterli, ${mat('x')} çarpanı yok. Eğri en çok ${mat(`\\frac{2}{|4-\\omega^2|}\\approx${String(Math.round(200 / Math.abs(pd)) / 100).replace('.', '{,}')}`)} yüksekliğe çıkabilir.</p>`;
      }
      ac.innerHTML = h + '<p class="gr-not">Kesikli kırmızı çizgi zarftır: salınımın tepeleri onun içinde kalır.</p>';
    }
    ayar(1);
  };

  V.k17 = { ZN, zincir, DN, TR, kur, KS, kareler, rezo, tt, yaz, kume, harfli };
})();

/* Konu 18 arayüzleri: ikiEksen, donusumOynat, indisKur, sagTaraf */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas } = G;
  const S0 = 1e-9;
  const sifir = (v) => Math.abs(v) < S0;
  const tam = (v) => Math.abs(v - Math.round(v)) < S0;

  // ---------------------------------------------------------------- ortak yazım
  const NOK = ['y', '\\dot y', '\\ddot y', '\\overset{...}{y}']; // t'ye göre türevler
  const TUR = ['y', "y'", "y''", "y'''"]; // x'e göre türevler
  const KUV = ['', 'r', 'r^2', 'r^3'];
  // Düşen çarpımın katsayıları (küçük kuvvetten büyüğe): r(r-1) = -r + r^2
  const DUS = [[1], [0, 1], [0, -1, 1], [0, 2, -3, 1]];
  const topla = (c, ad) => bas(c.map((k, i) => (i === 0 && ad[0] === '' ? terim(k) : terim(k, ad[i]))).reverse().join(''));
  // x^k ve ln^m x çarpımı
  const xk = (k) => (sifir(k) ? '' : sifir(k - 1) ? 'x' : `x^{${tsay(k)}}`);
  const lnm = (m) => (m === 0 ? '' : m === 1 ? '\\ln x' : `\\ln^{${m}}x`);
  const ek = (k) => (sifir(k) ? '' : `e^{${bas(terim(k, 't'))}}`);
  const tm = (m) => (m === 0 ? '' : m === 1 ? 't' : `t^{${m}}`);

  // ================================================================ 1) iki eksen
  const FN = {
    kare: { ad: 'y = x²', tx: 'x^2', tt: 'e^{2t}', f: (x) => x * x, d: (x) => 2 * x, d2: () => 2 },
    ters: { ad: 'y = 1/x', tx: '\\frac1x', tt: 'e^{-t}', f: (x) => 1 / x, d: (x) => -1 / x ** 2, d2: (x) => 2 / x ** 3 },
    ln: { ad: 'y = ln x', tx: '\\ln x', tt: 't', f: Math.log, d: (x) => 1 / x, d2: (x) => -1 / x ** 2 },
    xln: { ad: 'y = x ln x', tx: 'x\\ln x', tt: 't\\,e^{t}', f: (x) => x * Math.log(x), d: (x) => Math.log(x) + 1, d2: (x) => 1 / x },
  };
  V.reg.ikiEksen = function (host) {
    const c = G.kart(host, 'Aynı fonksiyon, iki eksen: eğimler nasıl bağlı?');
    let k = 'kare';
    let t = 0.5;
    G.secim(c, 'Fonksiyon', Object.entries(FN).map(([q, v]) => [q, v.ad]), k, (v) => ((k = v), ciz()));
    const g = el('div', 'k18-cift');
    const [a, b] = [el('div'), el('div')];
    a.append(el('p', 'k18-alt', 'x ekseninde'));
    b.append(el('p', 'k18-alt', 't = ln x ekseninde'));
    g.append(a, b);
    c.append(g);
    const yuk = (W) => Math.round(Math.min(300, Math.max(220, W * 0.72)));
    const sx = G.sahne(a, (W) => {
      const F = FN[k];
      const x = Math.exp(t);
      const D = G.duzlem({ W, H: yuk(W), x: [-0.4, 5], y: [-2.5, 5] });
      D.egri(F.f, 'ana', [0.02, 5]).teget(x, F.f(x), F.d(x), '', 46).nokta(x, F.f(x));
      return D.svg(`x ekseninde ${F.ad}, x = ${say(x)} noktasında eğim ${say(F.d(x))}`);
    });
    const st = G.sahne(b, (W) => {
      const F = FN[k];
      const x = Math.exp(t);
      const D = G.duzlem({ W, H: yuk(W), x: [-2.4, 2.2], y: [-2.5, 5], xad: 't' });
      D.egri((s) => F.f(Math.exp(s)), 'iki').teget(t, F.f(x), x * F.d(x), '', 46).nokta(t, F.f(x));
      return D.svg(`t ekseninde aynı fonksiyon, t = ${say(t)} noktasında eğim ${say(x * F.d(x))}`);
    });
    const r = el('div', 'gr-kaylar');
    c.append(r);
    G.kaydir(r, 't =', { min: -1.5, max: 1.5, step: 0.1, val: t }, (v) => ((t = v), ciz()));
    const ac = G.canli();
    c.append(ac);
    function ciz() {
      sx();
      st();
      const F = FN[k];
      const x = Math.exp(t);
      const [d1, d2] = [F.d(x), F.d2(x)];
      const n1 = x * d1;
      const n2 = x * x * d2 + n1;
      const s = (v) => say(v).replace('−', '-').replace(',', '{,}');
      ac.innerHTML =
        `<p>${mat(`x=e^{${s(t)}}\\approx${s(x)}`)}. Fonksiyon ${mat('y=' + F.tx)}, ${mat('t')} ile yazılınca ${mat('y=' + F.tt)}. Nokta iki grafikte de aynı yükseklikte: ${mat(`y\\approx${s(F.f(x))}`)}.</p>` +
        `<table class="k18-tab"><thead><tr><th></th><th>${mat('x')} ekseni</th><th>çarpan</th><th>${mat('t')} ekseni</th></tr></thead><tbody>` +
        `<tr><th>Eğim</th><td>${mat(`y'\\approx${s(d1)}`)}</td><td>${mat(`\\times\\,x=${s(x)}`)}</td><td class="iyi">${mat(`\\dot y\\approx${s(n1)}`)}</td></tr>` +
        `<tr><th>2. türev</th><td>${mat(`y''\\approx${s(d2)}`)}</td><td>${mat(`\\times\\,x^2=${s(x * x)}`)}</td><td class="iyi">${mat(`\\ddot y-\\dot y\\approx${s(x * x * d2)}`)}</td></tr></tbody></table>` +
        (Math.abs(t) < 0.05
          ? `<p class="gr-not">Burada ${mat('x=1')}. Çarpan 1 olduğu için iki eğim aynı.</p>`
          : `<p class="gr-not">${x > 1 ? `${mat('x>1')}: ${mat('t')} ekseni bu bölgeyi yatayda sıkıştırıyor, eğri dikleşiyor. Eğim ${s(x).replace('{,}', ',')} katına çıkıyor.` : `${mat('x<1')}: ${mat('t')} ekseni bu bölgeyi yatayda açıyor, eğri yatıklaşıyor. Eğim ${s(x).replace('{,}', ',')} katına iniyor.`}</p>`) +
        `<p>İkinci türevde ${mat(`\\ddot y\\approx${s(n2)}`)} tek başına ${mat("x^2y''")} değerini vermez. Aradaki fark tam ${mat('\\dot y')} kadardır.</p>`;
    }
    ciz();
  };

  // ================================================================ 2) dönüşüm oynatıcısı
  // k: katsayılar küçük mertebeden büyüğe; sx, st: sağ taraf; bol: bölünen ortak sayı
  const DN = [
    { ad: 'x²y″ + 3xy′ + y = 0', u: 'x', a: 1, k: [1, 3, 1], sx: '0', st: '0', kr: '(r+1)^2=0,\\quad r=-1\\ \\text{(çift)}', yt: 'y=(c_1+c_2t)\\,e^{-t}', yx: 'y=\\frac{c_1+c_2\\ln x}{x}', dn: 'Çift kök geldiği için \\(t\\,e^{-t}\\) var. \\(t=\\ln x\\) olunca \\(\\frac{\\ln x}{x}\\) olur.' },
    { ad: 'x²y″ − xy′ + 2y = ln x', u: 'x', a: 1, k: [2, -1, 1], sx: '\\ln x', st: 't', kr: 'r^2-2r+2=0,\\quad r=1\\pm i', yt: 'y=e^t(c_1\\cos t+c_2\\sin t)+\\tfrac12t+\\tfrac12', yx: 'y=x\\,[c_1\\cos(\\ln x)+c_2\\sin(\\ln x)]+\\tfrac12\\ln x+\\tfrac12', sn: '\\(\\ln x\\), dönüşümün kendisidir: \\(\\ln x=t\\).', dn: '\\(e^t=x\\) ve kosinüsün içindeki \\(t\\) de \\(\\ln x\\) olur.' },
    { ad: 'x²y″ − 6y = ln x²', u: 'x', a: 1, k: [-6, 0, 1], sx: '\\ln x^2', st: '2t', kr: '(r-3)(r+2)=0,\\quad r=3,\\,-2', yt: 'y=c_1e^{3t}+c_2e^{-2t}-\\tfrac13t+\\tfrac1{18}', yx: 'y=c_1x^3+\\frac{c_2}{x^2}-\\tfrac13\\ln x+\\tfrac1{18}', sn: '\\(\\ln x^2=2\\ln x=2t\\). Üs logaritmanın önüne iner, \\(t^2\\) olmaz.', dn: '\\(e^{3t}=x^3\\), \\(e^{-2t}=\\frac{1}{x^2}\\).' },
    { ad: '(1+2x)²y″ + 2(1+2x)y′ − 4y = 4 ln(1+2x)', u: '(1+2x)', a: 2, k: [-4, 2, 1], sx: '4\\ln(1+2x)', st: '4t', bol: 4, bt: '\\ddot y-y=t', kr: 'r^2-1=0,\\quad r=\\pm1', yt: 'y=c_1e^{-t}+c_2e^{t}-t', yx: 'y=\\frac{c_1}{1+2x}+c_2(1+2x)-\\ln(1+2x)', sn: '\\(\\ln(1+2x)=t\\), önündeki 4 kalır.', dn: '\\(e^t=1+2x\\). Geri dönerken \\(x\\) değil bütün parantez yazılır.' },
    { ad: '(1−2x)²y″ − 3(1−2x)y′ + y = 0', u: '(1-2x)', a: -2, k: [1, -3, 1], sx: '0', st: '0', kr: '4r^2+2r+1=0,\\quad r=\\tfrac{-1\\pm\\sqrt3\\,i}{4}', yt: 'y=e^{-t/4}\\left(c_1\\cos\\tfrac{\\sqrt3}{4}t+c_2\\sin\\tfrac{\\sqrt3}{4}t\\right)', yx: 'y=|1-2x|^{-1/4}\\left[c_1\\cos\\left(\\tfrac{\\sqrt3}{4}\\ln|1-2x|\\right)+c_2\\sin\\left(\\tfrac{\\sqrt3}{4}\\ln|1-2x|\\right)\\right]', dn: '\\(t=\\ln|1-2x|\\). Üs kesirli olduğu için mutlak değer kalır.' },
    { ad: 'x³y‴ + 2x²y″ − xy′ + y = 0', u: 'x', a: 1, k: [1, -1, 2, 1], sx: '0', st: '0', kr: '(r-1)^2(r+1)=0,\\quad r=1\\ \\text{(çift)},\\ -1', yt: 'y=(c_1+c_2t)\\,e^{t}+c_3e^{-t}', yx: 'y=c_1x+c_2x\\ln x+\\frac{c_3}{x}', dn: '\\(t\\,e^t=x\\ln x\\), \\(e^{-t}=\\frac1x\\).' },
  ];
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, q) => mat(q));
  // n mertebeli terimin t'deki katsayıları (küçükten büyüğe)
  const satir = (D, n) => DUS[n].map((d) => d * D.k[n] * D.a ** n);
  const toplam = (D) => {
    const s = Array(D.k.length).fill(0);
    D.k.forEach((_, n) => satir(D, n).forEach((v, i) => (s[i] += v)));
    return s;
  };
  const sol = (D, n) => {
    const u = n === 0 ? '' : n === 1 ? D.u : `${D.u}^${n}`;
    return terim(D.k[n], u + TUR[n]);
  };
  function kareler(D) {
    const N = D.k.length - 1;
    const L = [];
    const par = D.u === 'x' ? 'x' : D.u.slice(1, -1);
    const top = toplam(D);
    const den = bas(D.k.map((_, n) => n).reverse().map((n) => (D.k[n] ? sol(D, n) : '')).join('')) + '=' + D.sx;
    const ekle = (msg, o) => L.push({ msg, D, den, top, n: o.n, tur: o.tur || 0, sag: !!o.sag });
    ekle(`<b>1. Biçime bak.</b> Her türevin önündeki kuvvet türev sayısına eşit mi? Evet: Cauchy-Euler denklemi.${D.a === 1 && D.u === 'x' ? '' : ` Parantez ${mat(par)}, ${mat('x')} katsayısı ${mat('a=' + D.a)}.`}`, { n: N + 1 });
    ekle(`<b>2. Dönüşüm.</b> ${mat((D.a < 0 ? `|${par}|` : par) + '=e^t')}, ${mat('t=' + (D.a < 0 ? `\\ln|${par}|` : D.u === 'x' ? '\\ln x' : `\\ln(${par})`))}. Şimdi her terimi sırayla çevireceğiz.`, { n: N + 1 });
    for (let n = N; n >= 0; n--) {
      const u = n === 1 ? D.u : `${D.u}^${n}`;
      const an = D.a ** n;
      const ic = ['y', '\\dot y', '\\ddot y-\\dot y', '\\overset{...}{y}-3\\ddot y+2\\dot y'][n];
      const sg = n < 2 ? bas(terim(an, ic)) : an === 1 ? ic : `${an}(${ic})`;
      if (!D.k[n]) {
        ekle(`${mat(TUR[n])} terimi denklemde yok, satırı boş. Ama yukarıdaki ${mat('-\\dot y')} yerinde duruyor.`, { n });
        continue;
      }
      if (n === 0) ekle(`${mat('y')} teriminde türev yok, hiç değişmez.`, { n });
      else ekle(`${mat(`${u}${TUR[n]}=${sg}`)}.${D.k[n] === 1 ? '' : ` Önündeki ${mat(tsay(D.k[n]))} ile çarpılır.`} ${n > 1 ? `Turuncu terimler ${mat('e^{-t}')} çarpanının türevinden geliyor.` : D.a === 1 ? '' : `Zincir kuralı ${mat('a=' + D.a)} çarpanını getiriyor.`}`, { n });
    }
    ekle(D.st === '0' ? '<b>Sağ taraf</b> 0, değişmez.' : `<b>Sağ taraf.</b> ${met(D.sn)} Artık hiçbir yerde ${mat('x')} yok.`, { n: 0, sag: 1 });
    ekle(`<b>Topla.</b> Her sütunu kendi içinde topla. Katsayılar artık yalnız sayı: <b>sabit katsayılı</b> denklem.${sifir(top[1]) ? ` ${mat('\\dot y')} sütunu birbirini götürdü.` : ''}${D.bol ? ` ${D.bol} ile bölünebilir.` : ''}`, { n: 0, sag: 1, tur: 1 });
    ekle(`<b>Kökler.</b> ${mat('\\dot y\\to r')}, ${mat('\\ddot y\\to r^2')} yazılır. Gerisi Konu 16.`, { n: 0, sag: 1, tur: 2 });
    ekle(`<b>${mat('t')} ile çözüm.</b> ${D.st === '0' ? 'Sağ taraf 0 olduğu için yalnız homojen çözüm var.' : 'Homojen çözüme, belirsiz katsayılarla bulunan özel çözüm eklenir (Konu 17).'}`, { n: 0, sag: 1, tur: 3 });
    ekle(`<b>Geri dön.</b> ${met(D.dn)} Cevap budur.`, { n: 0, sag: 1, tur: 4 });
    return L;
  }
  V.reg.donusumOynat = function (host) {
    const P = new V.Player(host, {
      stageClass: 'k18-don',
      speed: 1,
      render(f, sure, Q) {
        const { D, top } = f;
        const N = D.k.length - 1;
        const sut = [];
        for (let i = N; i >= 0; i--) sut.push(i);
        const bir = (v, i, ek2) => (sifir(v) ? '' : mat(bas(terim(v, NOK[i])).replace(/^(?=[^-])/, ek2 ? '+' : '')));
        let h = `<div class="k18-den">${matd(f.den)}</div><div class="k18-kay"><table class="k18-tab k18-don-tab"><thead><tr><th>terim</th>${sut.map((i) => `<th>${mat(NOK[i])}</th>`).join('')}</tr></thead><tbody>`;
        for (let n = N; n >= 0; n--) {
          const ac = n >= f.n;
          const s = satir(D, n);
          h += `<tr class="${n === f.n && !f.sag ? 'on' : ''}"><th>${D.k[n] ? mat(bas(sol(D, n))) : '–'}</th>${sut.map((i) => `<td class="${ac && i < n && s[i] ? 'vur' : ''}">${ac && i <= n && s[i] ? `<span data-k="h${n}${i}">${bir(s[i], i, 1)}</span>` : ''}</td>`).join('')}</tr>`;
        }
        if (f.tur) h += `<tr class="top"><th>toplam</th>${sut.map((i) => `<td><span data-k="t${i}">${sifir(top[i]) ? mat('0') : bir(top[i], i, 1)}</span></td>`).join('')}</tr>`;
        h += '</tbody></table></div>';
        const ln = [];
        if (f.sag) ln.push(['sağ taraf', `${D.sx}${D.st === '0' ? '' : '\\ \\to\\ ' + D.st}`]);
        if (f.tur > 0) ln.push(['yeni denklem', topla(top, NOK) + '=' + D.st + (D.bt ? `\\ \\Rightarrow\\ ${D.bt}` : '')]);
        if (f.tur > 1) ln.push(['kökler', D.kr]);
        if (f.tur > 2) ln.push(['t ile', D.yt]);
        if (f.tur > 3) ln.push(['x ile', D.yx]);
        h += `<div class="k18-son">${ln.map(([ad, q], i) => `<div data-k="s${i}" class="${f.tur === 4 && i === ln.length - 1 ? 'iyi' : ''}"><span>${ad}</span>${mat(q)}</div>`).join('')}</div>`;
        V.flip(Q.stage, h, sure);
      },
    });
    const row = el('div', 'viz-row k18-sec');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    DN.forEach((d, i) => s.append(new Option(d.ad, i)));
    s.onchange = () => P.load(kareler(DN[+s.value]));
    row.append(el('span', 'viz-lbl', 'Denklem'), s);
    P.ops.append(row);
    P.load(kareler(DN[0]));
  };

  // ================================================================ 3) indis denklemi, kökler, çözüm
  // x²y″ + p x y′ + q y = 0  ->  r² + (p−1) r + q = 0
  function indis(p, q) {
    const B = p - 1;
    const del = B * B - 4 * q;
    if (sifir(del)) return { tip: 'katli', B, del, r: -B / 2 };
    if (del > 0) return { tip: 'reel', B, del, r: [(-B + Math.sqrt(del)) / 2, (-B - Math.sqrt(del)) / 2] };
    return { tip: 'karmasik', B, del, al: -B / 2, be: Math.sqrt(-del) / 2 };
  }
  // y(1) = 1, y'(1) = 1 yani t = 0 için y = 1, dy/dt = 1
  function ozelEgri(I) {
    if (I.tip === 'katli') return (t) => (1 + (1 - I.r) * t) * Math.exp(I.r * t);
    if (I.tip === 'reel') {
      const [r, s] = I.r;
      const A = (1 - s) / (r - s);
      return (t) => A * Math.exp(r * t) + (1 - A) * Math.exp(s * t);
    }
    return (t) => Math.exp(I.al * t) * (Math.cos(I.be * t) + ((1 - I.al) / I.be) * Math.sin(I.be * t));
  }
  const kokAyir = (n) => {
    let m = 1;
    for (let i = 2; i * i <= n; i++) while (n % (i * i) === 0) (n /= i * i), (m *= i);
    return [m, n];
  };
  // (−B ± m√n)/2 biçimi, sadeleşmiş; im: sanal
  function kokTex(B, del, isr) {
    const [m, n] = kokAyir(Math.abs(del));
    const cift = B % 2 === 0 && m % 2 === 0;
    const kk = (cift ? m / 2 : m) === 1 && n > 1 ? '' : String(cift ? m / 2 : m);
    const g = (n > 1 ? `${kk}\\sqrt{${n}}` : kk) + (del < 0 ? '\\,i' : '');
    const gg = del < 0 && n === 1 && kk === '1' ? 'i' : g;
    const b0 = cift ? -B / 2 : -B;
    const pay = (b0 === 0 ? (isr === '+' ? '' : isr) : `${b0}${isr}`) + gg;
    return cift ? pay : `\\frac{${pay}}{2}`;
  }
  const HAZIR = [[3, 2, 'x²y″+3xy′+2y'], [3, 1, 'x²y″+3xy′+y'], [3, -3, 'x²y″+3xy′−3y'], [0, -6, 'x²y″−6y'], [-1, 2, 'x²y″−xy′+2y'], [-2, -4, 'x²y″−2xy′−4y']];
  V.reg.indisKur = function (host) {
    const c = G.kart(host, 'Katsayıları seç: indis denklemi, kökler, çözüm');
    let [p, q] = [3, 2];
    let eks = 'x';
    const den = el('div', 'k18-den');
    c.append(den);
    const g = el('div', 'gr-iki');
    const so = el('div');
    g.append(so);
    c.append(g);
    G.secim(so, 'Yatay eksen', [['x', 'x ekseni'], ['t', 't = ln x ekseni']], 'x', (v) => ((eks = v), ciz()));
    const sahne = G.sahne(so, (W) => {
      const f = ozelEgri(indis(p, q));
      const X = eks === 'x';
      const D = G.duzlem({ W, H: Math.round(Math.min(340, Math.max(250, W * 0.72))), x: X ? [-0.5, 8] : [-3.2, 2.3], y: [-4, 6], xad: eks });
      const L = [];
      for (let i = 0; i <= 600; i++) {
        const t = -5 + (i * 7.1) / 600;
        L.push([X ? Math.exp(t) : t, Math.max(-60, Math.min(60, f(t)))]);
      }
      const [a, b] = X ? [1, 1] : [0, 1];
      return D.cizgi(L, X ? 'ana' : 'iki').teget(a, b, 1).nokta(a, b).svg(`Çözüm eğrisi, ${eks} ekseninde`);
    });
    const r = el('div', 'gr-kaylar');
    so.append(r);
    const kp = G.kaydir(r, 'p =', { min: -6, max: 7, val: p }, (v) => ((p = v), ciz()));
    const kq = G.kaydir(r, 'q =', { min: -8, max: 10, val: q }, (v) => ((q = v), ciz()));
    const ac = G.canli();
    g.append(ac);
    const h = el('div', 'viz-row gr-sat k18-haz');
    h.append(el('span', 'viz-lbl', 'Sınavdan'));
    c.append(h);
    HAZIR.forEach(([a, b, ad]) => G.dugme(h, ad, () => ((p = a), (q = b), kp.set(a), kq.set(b), ciz()), 'primary-soft'));
    function ciz() {
      sahne();
      const I = indis(p, q);
      den.innerHTML = matd(bas("x^2y''" + terim(p, "xy'") + terim(q, 'y')) + '=0');
      const ind = 'r^2' + terim(I.B, 'r') + terim(q);
      let s = `<p>İndis denklemi. ${mat("x^2y''\\to r(r-1)")}, ${mat("xy'\\to r")}:</p>${matd(`r(r-1)${terim(p, 'r')}${terim(q)}=0`)}${matd(`${ind}=0`)}`;
      s += `<p>${mat(`\\Delta=${G.uslu(I.B, 2)}-4\\cdot${G.par(q)}=${tsay(I.del)}`)}</p>`;
      let Y;
      if (I.tip === 'reel') {
        const n = I.r.map((v) => tam(v));
        const T = n[0] ? I.r.map((v) => tsay(v)) : ['+', '-'].map((z) => kokTex(I.B, I.del, z));
        const us = (i) => (n[i] ? xk(I.r[i]) : `x^{r_${i + 1}}`);
        s += `<p class="gr-hukum ok">Farklı reel kökler</p>${matd(`r_1=${T[0]}${n[0] ? '' : `\\approx${tsay(Math.round(I.r[0] * 100) / 100, 1)}`}`)}${matd(`r_2=${T[1]}${n[1] ? '' : `\\approx${tsay(Math.round(I.r[1] * 100) / 100, 1)}`}`)}`;
        Y = `y=c_1${us(0)}+c_2${us(1)}`;
        s += `<p>Her kök bir ${mat('x^r')} verir.${I.r.some(sifir) ? ` Kök 0 olunca ${mat('x^0=1')}: yalnız sabit.` : ''}${I.r[1] < -S0 ? ` Eksi kök yüzünden ${mat('x\\to0')} iken terim sonsuza gider.` : ''}</p>`;
      } else if (I.tip === 'katli') {
        s += `<p class="gr-hukum ara">Çift katlı kök</p>${matd(`r_1=r_2=${tsay(I.r)}`)}`;
        Y = sifir(I.r) ? 'y=c_1+c_2\\ln x' : `y=${xk(I.r)}\\,(c_1+c_2\\ln x)`;
        s += `<p>${mat('\\Delta=0')}: tek kuvvet çıktı. İkinci çözüm ${mat(`t\\,${ek(I.r) || '1'}`)} fonksiyonundan, yani ${mat('\\ln x')} çarpanıyla gelir.</p>`;
      } else {
        const bT = tam(I.be) || tam(2 * I.be) ? bas(terim(I.be, '\\ln x')) : `\\beta\\ln x`;
        s += `<p class="gr-hukum">Karmaşık kökler</p>${matd(`r=${kokTex(I.B, I.del, '\\pm ')}`)}`;
        if (bT[0] === '\\' && bT[1] === 'b') s += matd(`\\beta=${kokTex(0, -I.del, '+')}\\approx${tsay(Math.round(I.be * 100) / 100, 1)}`);
        Y = `y=${xk(I.al)}\\left[c_1\\cos(${bT})+c_2\\sin(${bT})\\right]`;
        s += `<p>${mat('\\Delta<0')}: çözüm salınır. ${eks === 'x' ? `${mat('x')} ekseninde dalga sıfıra doğru sıkışır. ${mat('t')} eksenine geç, aralıklar eşitlenir.` : `${mat('t')} ekseninde aralıklar eşit, çünkü içerde ${mat('\\beta t')} var.`} ${I.al > S0 ? 'Genlik sağa doğru büyür.' : I.al < -S0 ? 'Genlik sağa doğru küçülür.' : 'Genlik sabit kalır.'}</p>`;
      }
      s += `<p>Genel çözüm (${mat('x>0')}):</p>${matd(Y)}<p class="gr-not">Çizilen eğri ${mat("y(1)=1,\\ y'(1)=1")} koşullarını sağlayan çözümdür.</p>`;
      ac.innerHTML = s;
    }
    ciz();
  };

  // ================================================================ 4) sağ taraf
  const HM = {
    a: { ad: 'kökler 1, 3', p: -3, q: 3, k: [1, 3], yh: 'c_1x+c_2x^3' },
    b: { ad: 'kök 1 (çift)', p: -1, q: 1, k: [1, 1], yh: 'x\\,(c_1+c_2\\ln x)' },
    c: { ad: 'kökler 3, −2', p: 0, q: -6, k: [3, -2], yh: 'c_1x^3+c_2x^{-2}' },
    d: { ad: 'kökler 0, −2', p: 3, q: 0, k: [0, -2], yh: 'c_1+c_2x^{-2}' },
    e: { ad: 'kökler 1 ± i', p: -1, q: 2, k: [], yh: 'x\\,[c_1\\cos(\\ln x)+c_2\\sin(\\ln x)]' },
  };
  // Özel çözüm: terimler [katsayı, t'nin kuvveti], hepsi e^{kt} ile çarpılı
  function ozel(p, q, tur, k) {
    const B = p - 1;
    if (tur === 'us') {
      const Pk = k * k + B * k + q;
      if (!sifir(Pk)) return { m: 0, Pk, L: [[1 / Pk, 0]] };
      const T = 2 * k + B;
      return sifir(T) ? { m: 2, Pk, T, L: [[0.5, 2]] } : { m: 1, Pk, T, L: [[1 / T, 1]] };
    }
    if (tur === 'ln') {
      if (q) return { m: 0, L: [[1 / q, 1], [-B / q ** 2, 0]] };
      return { m: 1, L: [[1 / (2 * B), 2], [-1 / B ** 2, 1]] };
    }
    if (q) {
      const A = 1 / q;
      const b = (-2 * B * A) / q;
      return { m: 0, L: [[A, 2], [b, 1], [-(2 * A + B * b) / q, 0]] };
    }
    return { m: 1, L: [[1 / (3 * B), 3], [-1 / B ** 2, 2], [2 / B ** 3, 1]] };
  }
  V.K18 = { indis, ozelEgri, ozel, HM, DN, toplam, HAZIR };
  V.reg.sagTaraf = function (host) {
    const c = G.kart(host, 'Sağ tarafı seç, özel çözümü kur');
    let h = 'a';
    let tur = 'us';
    let k = 4;
    const s1 = el('p', 'k18-alt', 'Homojen kısım');
    c.append(s1);
    G.secim(c, 'Homojen kısım', Object.entries(HM).map(([a, v]) => [a, v.ad]), h, (v) => ((h = v), ciz()));
    c.append(el('p', 'k18-alt', 'Sağ taraf'));
    G.secim(c, 'Sağ taraf', [['us', 'x<sup>k</sup>'], ['ln', 'ln x'], ['ln2', '(ln x)²'], ['yok', 'x<sup>4</sup>e<sup>x</sup>']], tur, (v) => ((tur = v), ciz()));
    const den = el('div', 'k18-den');
    c.append(den);
    const g = el('div', 'gr-iki');
    const so = el('div');
    g.append(so);
    c.append(g);
    const sahne = G.sahne(so, (W) => {
      const M = HM[h];
      const f = (r) => r * r + (M.p - 1) * r + M.q;
      const D = G.duzlem({ W, H: Math.round(Math.min(330, Math.max(250, W * 0.7))), x: [-3.6, 4.6], y: [-7, 16], xad: 'r', yad: 'P(r)', yadim: 5 });
      D.egri(f, 'ana');
      M.k.forEach((r) => D.nokta(r, 0, 'ok'));
      if (tur !== 'yok') {
        const n = tur === 'us' ? k : 0;
        const v = f(n);
        if (sifir(v)) D.nokta(n, 0, 'kotu').yazi(n, 0, 'çakışma', 'ayk', 0, -14, 'middle');
        else {
          const vy = Math.min(16, v);
          D.cizgi([[n, 0], [n, vy]], 'ayk').nokta(n, vy).yazi(n, vy, `P(${say(n)}) = ${say(v)}${v > 16 ? ' ↑' : ''}`, 'vur', n > 1 ? -10 : 10, vy > 12 ? 18 : v < 0 ? 20 : -10, n > 1 ? 'end' : 'start');
        }
      }
      return D.svg('İndis polinomunun grafiği, kökler ve sağ tarafın sayısı');
    });
    const r = el('div', 'gr-kaylar');
    so.append(r);
    const kk = G.kaydir(r, 'k =', { min: -3, max: 4, val: k }, (v) => ((k = v), ciz()));
    const ac = G.canli();
    g.append(ac);
    const ytex = (O, kk0, x) => bas(O.L.map(([a, m]) => terim(a, (x ? xk(kk0) + lnm(m) : tm(m) + ek(kk0)) || undefined)).join(''));
    function ciz() {
      kk.goster(tur === 'us');
      sahne();
      const M = HM[h];
      const sgx = { us: sifir(k) ? '1' : xk(k), ln: '\\ln x', ln2: '(\\ln x)^2', yok: 'x^4e^x' }[tur];
      den.innerHTML = matd(bas("x^2y''" + terim(M.p, "xy'") + terim(M.q, 'y')) + '=' + sgx);
      const sol2 = '\\ddot y' + terim(M.p - 1, '\\dot y') + terim(M.q, 'y');
      const sgt = { us: ek(k) || '1', ln: 't', ln2: 't^2', yok: 'e^{4t}\\,e^{e^t}' }[tur];
      let s = `<p><b>1. Çevir.</b></p>${matd(`${sol2}=${sgt}`)}`;
      if (tur === 'yok') {
        s += `<p class="gr-hukum kotu">Belirsiz katsayılar uymaz</p><p>Üssün içinde bir üs daha var. Türev aldıkça ${mat('e^{5t}e^{e^t},\\ e^{6t}e^{e^t},\\dots')} diye yeni terimler çıkar, küme bitmez.</p><p>Homojen çözümlerden birini, ${mat('y_1')} diyelim, al ve ${mat('y=y_1u')} yaz (Soru 18.6, Konu 19).</p>`;
      } else {
        const n = tur === 'us' ? k : 0;
        const O = ozel(M.p, M.q, tur, k);
        const kat = M.k.filter((x) => x === n).length;
        const govde = { us: 'A' + (ek(k) ? '\\,' + ek(k) : ''), ln: 'At+B', ln2: 'At^2+Bt+C' }[tur];
        const th = kat ? (tur === 'us' ? `A\\,${tm(kat)}${ek(k)}` : `${tm(kat)}\\,(${govde})`) : govde;
        s += `<p><b>2. Çakışma var mı?</b> Sağ tarafın sayısı ${mat(tsay(n))}. ${kat ? `Bu sayı ${kat === 2 ? '<b>çift katlı</b>' : ''} kök.` : 'Kök değil.'}</p>`;
        s += kat
          ? `<p class="gr-hukum ara">Çakışma: tahmin ${mat(tm(kat))} ile çarpılır</p>`
          : '<p class="gr-hukum ok">Çakışma yok, tahmin olduğu gibi</p>';
        s += matd(`y_p=${th}`);
        s += `<p><b>3. Katsayı.</b> `;
        if (tur === 'us') s += kat === 0 ? `Yükseklik ${mat(`P(${tsay(k)})=${tsay(O.Pk)}`)}, öyleyse ${mat(`A=\\frac{1}{P(${tsay(k)})}=${tsay(1 / O.Pk)}`)}.` : kat === 1 ? `Yükseklik 0, bölünemez. Eğim ${mat(`P'(${tsay(k)})=${tsay(O.T)}`)} devreye girer: ${mat(`A=${tsay(1 / O.T)}`)}.` : `Yükseklik de eğim de 0. ${mat('\\ddot y_p')} içindeki 2 kalır: ${mat('2A=1,\\ A=\\frac12')}.`;
        else s += `Yerine yazıp ${mat('t')} kuvvetlerini eşitle.`;
        s += `</p>${matd(`y_p=${ytex(O, n, false)}`)}<p><b>4. Geri dön.</b> ${mat('t=\\ln x')}${tur === 'us' && k ? `, ${mat(`${ek(k)}=${xk(k)}`)}` : ''}:</p>${matd(`y=${M.yh}${/^-/.test(ytex(O, n, true)) ? '' : '+'}${ytex(O, n, true)}`)}`;
        if (kat) s += `<p class="gr-not">Çakışmanın izi ${mat(lnm(kat))} çarpanıdır. ${mat('x')} ile çarpılmaz.</p>`;
      }
      ac.innerHTML = s;
    }
    ciz();
  };
})();

/* Konu 19 arayüzleri: mdTerim (terimlerin yok oluşu), mdAday (aday çözüm mü?), mdCarpim (y2 = y1·u), mdYontem (yöntem seçici) */
(function () {
  'use strict';
  const V = window.BZV;
  const G = V.G;
  const el = V.el;
  const { say, tsay, mat, matd, terim, bas } = G;
  const met = (s) => s.replace(/\\\((.+?)\\\)/g, (_, t) => mat(t));

  // ================================================================ 1) terimler nasıl yok oluyor
  // r: satırlar a2·y, a1·y', a0·y''; her satırda [u, u', u''] katsayıları. top: sütun toplamları
  const DN = [
    {
      ad: 'y″ − 2y′ + y = 0,  y₁ = eˣ', den: "y''-2y'+y=0", y1: 'e^x', tr: ["e^x(u+u')", "e^x(u+2u'+u'')"],
      sol: ['1\\cdot y', "-2\\,y'", "1\\cdot y''"],
      r: [['e^x', '', ''], ['-2e^x', '-2e^x', ''], ['e^x', '2e^x', 'e^x']], top: ['0', '0', 'e^x'],
      uz: 'e^x-2e^x+e^x=0', kal: "e^x\\,u''=0\\ \\Rightarrow\\ u''=0", kn: "Bu denklemde \\(u'\\) sütunu da sıfır çıktı. Çift katlı kökte hep böyle olur.",
      v: "v'=0", vn: 'Türevi sıfır olan fonksiyon sabittir.', vs: 'v=c_1', us: 'u=c_1x+c_2', ys: 'y=e^x(c_1x+c_2)', son: 'Çift katlı kökteki \\(x\\,e^x\\) çözümü buradan geliyor.',
    },
    {
      ad: 'xy″ − (x+1)y′ + y = 0,  y₁ = eˣ', den: "x\\,y''-(x+1)\\,y'+y=0", y1: 'e^x', tr: ["e^x(u+u')", "e^x(u+2u'+u'')"],
      sol: ['1\\cdot y', "-(x+1)\\,y'", "x\\,y''"],
      r: [['e^x', '', ''], ['-(x+1)e^x', '-(x+1)e^x', ''], ['xe^x', '2xe^x', 'xe^x']], top: ['0', '(x-1)e^x', 'xe^x'],
      uz: 'e^x-(x+1)e^x+xe^x=0', kal: "x\\,u''+(x-1)\\,u'=0", kn: 'Ortak \\(e^x\\) çarpanı bölünüp atıldı.',
      v: "x\\,v'+(x-1)\\,v=0", vn: "Ayır: \\(\\frac{v'}{v}=-1+\\frac1x\\), yani \\(\\ln|v|=-x+\\ln|x|+k\\).", vs: 'v=c_1\\,x\\,e^{-x}', us: 'u=-c_1(x+1)e^{-x}+c_2', ys: 'y=-c_1(x+1)+c_2e^x', son: '\\(-c_1\\) de keyfi bir sabit. İkinci çözüm \\(x+1\\).',
    },
    {
      ad: 'y″ + 3tan x·y′ + (1+3tan²x)y = 0,  y₁ = cos x', den: "y''+3\\tan x\\,y'+(1+3\\tan^2x)\\,y=0", y1: '\\cos x', tr: ["u'\\cos x-u\\sin x", "u''\\cos x-2u'\\sin x-u\\cos x"],
      sol: ['(1+3\\tan^2x)\\,y', "3\\tan x\\,y'", "1\\cdot y''"],
      r: [['\\cos x+\\frac{3\\sin^2x}{\\cos x}', '', ''], ['-\\frac{3\\sin^2x}{\\cos x}', '3\\sin x', ''], ['-\\cos x', '-2\\sin x', '\\cos x']], top: ['0', '\\sin x', '\\cos x'],
      uz: '\\cos x+\\frac{3\\sin^2x}{\\cos x}-\\frac{3\\sin^2x}{\\cos x}-\\cos x=0', kal: "\\cos x\\,u''+\\sin x\\,u'=0", kn: '\\(3\\tan x\\cdot\\cos x=3\\sin x\\) olduğu için ikinci sütun kısaldı.',
      v: "\\cos x\\,v'+\\sin x\\,v=0", vn: "Ayır: \\(\\frac{v'}{v}=-\\frac{\\sin x}{\\cos x}\\). Pay, paydanın türevi: \\(\\ln|v|=\\ln|\\cos x|+k\\).", vs: 'v=c_1\\cos x', us: 'u=c_1\\sin x+c_2', ys: 'y=c_1\\sin x\\cos x+c_2\\cos x', son: 'İkinci çözüm \\(\\sin x\\cos x\\).',
    },
    {
      ad: 'x²y″ − x(x+2)y′ + (x+2)y = 2x³,  y₁ = x', den: "x^2y''-x(x+2)\\,y'+(x+2)\\,y=2x^3", y1: 'x', tr: ["u+x\\,u'", "2u'+x\\,u''"],
      sol: ['(x+2)\\,y', "-x(x+2)\\,y'", "x^2\\,y''"],
      r: [['x(x+2)', '', ''], ['-x(x+2)', '-x^2(x+2)', ''], ['0', '2x^2', 'x^3']], top: ['0', '-x^3', 'x^3'],
      uz: 'x(x+2)-x(x+2)+0=0', kal: "u''-u'=2", kn: 'Sağ taraf \\(2x^3\\) yerinde duruyor. İki taraf da \\(x^3\\)\'e bölündü.',
      v: "v'-v=2", vn: 'Sağ taraf var, bu yüzden ayırma yerine integral çarpanı: \\(\\mu=e^{-x}\\), \\((e^{-x}v)\'=2e^{-x}\\).', vs: 'v=-2+c_1e^x', us: 'u=-2x+c_1e^x+c_2', ys: 'y=c_1xe^x+c_2x-2x^2', son: 'Sabitli terimler \\(y_h\\), sabitsiz \\(-2x^2\\) ise \\(y_p\\).',
    },
  ];
  const SAT = ["a_2\\,y", "a_1\\,y'", "a_0\\,y''"];
  function kareler(D) {
    const f = (n, t, m, vur) => ({ D, n, t, vur, msg: met(m) });
    return [
      f(0, 0, `Bilinen çözüm \\(y_1=${D.y1}\\). \\(y=y_1u\\) yazıp türevleri çarpım kuralıyla aldık. Şimdi denklemin terimlerini tek tek yerine koyacağız.`),
      f(1, 0, `1. terim: \\(${D.sol[0]}\\). Türev yok, yalnız \\(u\\) sütununa katkı verir.`, 0),
      f(2, 0, `2. terim: \\(${D.sol[1]}\\). Çarpımın türevi iki parça, iki sütuna dağılır.`, 1),
      f(3, 0, `3. terim: \\(${D.sol[2]}\\). İkinci türevde \\(y_1'u'\\) iki kez çıkar, ortadaki 2 bu yüzden var.`, 2),
      f(3, 1, `Yeşil sütunun toplamı aşağıda: sıfır. Bu toplam, sol tarafta \\(y\\) yerine \\(y_1\\) yazmaktır. \\(y_1\\) homojen denklemin çözümü olduğu için sonuç sıfır olmak zorunda.`),
      f(3, 2, `Öteki sütunlar kaldı. \\(u\\) yok, yalnız \\(u'\\) ve \\(u''\\) var. ${D.kn}`),
      f(3, 3, `\\(u'=v\\), \\(u''=v'\\) yaz. Bilinmeyen \\(v\\), en yüksek türev \\(v'\\): <b>mertebe 2'den 1'e indi.</b>`),
      f(3, 4, D.vn + ' İlk sabit \\(c_1\\) geldi.'),
      f(3, 5, "\\(u'=v\\) idi. Bir integral daha: \\(u=\\int v\\,dx\\). İkinci sabit \\(c_2\\) geldi."),
      f(3, 6, `\\(y=y_1u\\) ile geri dön. ${D.son}`),
    ];
  }
  V.reg.mdTerim = function (host) {
    const P = new V.Player(host, {
      stageClass: 'k19-o',
      speed: 1,
      render(f, sure, Q) {
        const { D, n, t } = f;
        let h = `<div class="k19-den">${matd(D.den)}</div><div class="k19-kay"><table class="k19-tab"><thead><tr><th>terim</th><th>${mat('u')}</th><th>${mat("u'")}</th><th>${mat("u''")}</th></tr></thead><tbody>`;
        for (let i = 0; i < 3; i++)
          h += `<tr class="${f.vur === i ? 'on' : ''}"><th>${mat(D.sol[i])}</th>${[0, 1, 2].map((j) => `<td class="s${j}${t > 0 && j === 0 && t !== 1 ? ' sonuk' : ''}">${i < n && D.r[i][j] ? `<span data-k="h${i}${j}">${mat(D.r[i][j])}</span>` : ''}</td>`).join('')}</tr>`;
        h += `<tr class="top"><th>toplam</th>${[0, 1, 2].map((j) => `<td class="s${j}${j === 0 && t > 0 ? ' sifir' : ''}">${t > (j ? 1 : 0) ? `<span data-k="t${j}">${mat(D.top[j])}</span>` : ''}</td>`).join('')}</tr></tbody></table></div>`;
        const L = [['y′', `y'=${D.tr[0]}`], ['y″', `y''=${D.tr[1]}`]];
        if (t > 0) L.push(['u toplamı', D.uz]);
        if (t > 1) L.push(['kalan', D.kal]);
        if (t > 2) L.push(["u′ = v", D.v]);
        if (t > 3) L.push(['v bulundu', D.vs]);
        if (t > 4) L.push(['u bulundu', D.us]);
        if (t > 5) L.push(['sonuç', D.ys]);
        h += `<div class="k19-son">${L.map(([a, q], i) => `<div data-k="s${i}" class="${t === 6 && i === L.length - 1 ? 'iyi' : ''}"><span>${a}</span>${mat(q)}</div>`).join('')}</div>`;
        V.flip(Q.stage, h, sure);
      },
    });
    const row = el('div', 'viz-row k19-sec');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    DN.forEach((d, i) => s.append(new Option(d.ad, i)));
    s.onchange = () => P.load(kareler(DN[+s.value]));
    row.append(el('span', 'viz-lbl', 'Denklem'), s);
    P.ops.append(row);
    P.load(kareler(DN[1]));
    s.value = 1;
  };

  // ================================================================ 2) aday gerçekten çözüm mü?
  // Polinomlar katsayı dizisi: [c0, c1, c2...]. Aday: p(x)·e^{kx}
  const topla = (a, b) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] || 0) + (b[i] || 0));
  const carp = (a, b) => a.reduce((s, q, i) => topla(s, [...Array(i).fill(0), ...b.map((r) => r * q)]), [0]);
  const tur = (a) => (a.length > 1 ? a.slice(1).map((q, i) => q * (i + 1)) : [0]);
  const kat = (a, q) => a.map((r) => r * q);
  const kirp = (a) => { const b = a.slice(); while (b.length > 1 && Math.abs(b[b.length - 1]) < 1e-12) b.pop(); return b; };
  const deg = (a, x) => a.reduceRight((s, q) => s * x + q, 0);
  const sifir = (a) => a.every((q) => Math.abs(q) < 1e-12);
  const ust = (a, k) => topla(tur(a), kat(a, k)); // (p e^{kx})' = (p' + kp) e^{kx}
  const polT = (a) => bas(kirp(a).map((q, i) => terim(q, i === 0 ? '' : i === 1 ? 'x' : `x^{${i}}`)).reverse().join(''));
  const AD = [
    { ad: 'xy″ − (x+1)y′ + y = 0', den: "x\\,y''-(x+1)\\,y'+y=0", a: [[0, 1], [-1, -1], [1]], iki: { ex: 'x+1', x1: 'e^x' } },
    { ad: 'y″ − 2y′ + y = 0', den: "y''-2y'+y=0", a: [[1], [-2], [1]], iki: { ex: 'x\\,e^x', xex: 'e^x' } },
    { ad: 'x²y″ − 2xy′ + 2y = 0', den: "x^2y''-2x\\,y'+2y=0", a: [[0, 0, 1], [0, -2], [2]], iki: { x: 'x^2', x2: 'x' } },
    { ad: 'x²y″ − x(x+2)y′ + (x+2)y = 0', den: "x^2y''-x(x+2)\\,y'+(x+2)\\,y=0", a: [[0, 0, 1], [0, -2, -1], [2, 1]], iki: { x: 'x\\,e^x', xex: 'x' } },
  ];
  const ADAY = { ex: ['eˣ', [1], 1, 'e^x'], x: ['x', [0, 1], 0, 'x'], x1: ['x + 1', [1, 1], 0, 'x+1'], x2: ['x²', [0, 0, 1], 0, 'x^2'], xex: ['x·eˣ', [0, 1], 1, 'x\\,e^x'], emx: ['e⁻ˣ', [1], -1, 'e^{-x}'] };
  // Sütun katsayıları (e^{kx} çarpanı ayrı)
  function sutun(E, A) {
    const [, p, k] = A;
    const p1 = ust(p, k);
    const p2 = ust(p1, k);
    const [a0, a1, a2] = E.a;
    return [topla(topla(carp(a0, p2), carp(a1, p1)), carp(a2, p)), topla(kat(carp(a0, p1), 2), carp(a1, p)), carp(a0, p)].map(kirp);
  }
  // Ortak x^m çarpanını ve ortak sayıyı at (yalnız kalan denklemi sade yazmak için)
  function sade(L) {
    const D = L.filter((a) => !sifir(a));
    let m = 0;
    while (D.every((a) => Math.abs(a[m] || 0) < 1e-12)) m++;
    return L.map((a) => (sifir(a) ? [0] : a.slice(m)));
  }
  const carpT = (a, ad) => { const k = kirp(a); const n = k.filter((q) => Math.abs(q) > 1e-12).length; return sifir(k) ? '' : n > 1 ? `+\\left(${polT(k)}\\right)${ad}` : terim(k[k.length - 1], (k.length > 2 ? `x^{${k.length - 1}}` : k.length > 1 ? 'x' : '') + ad); };
  V.reg.mdAday = function (host) {
    const c = G.kart(host, 'Aday fonksiyonu dene: u yok oluyor mu?');
    let E = AD[0];
    let k = 'ex';
    const ust1 = el('div', 'k19-sec');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    AD.forEach((q, i) => s.append(new Option(q.ad, i)));
    s.onchange = () => ((E = AD[+s.value]), ciz());
    ust1.append(s);
    c.append(ust1);
    G.secim(c, 'Aday çözüm', Object.entries(ADAY).map(([q, A]) => [q, A[0]]), k, (v) => ((k = v), ciz()));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const sahne = G.sahne(sol, (W) => {
      const A = ADAY[k];
      const S = sutun(E, A);
      const D = G.duzlem({ W, H: Math.round(Math.min(340, Math.max(240, W * 0.66))), x: [-3, 3], y: [-5, 5], yad: 'u’nun katsayısı' });
      const ok = sifir(S[0]);
      D.egri((x) => deg(S[0], x) * Math.exp(A[2] * x), ok ? 'k19-ok' : 'ayk');
      if (ok) D.yazi(0, 0, 'her x için 0', 'ok', 14, -14);
      return D.svg(ok ? 'u katsayısı her x için sıfır' : 'u katsayısı sıfır değil');
    });
    const ac = G.canli();
    g.append(ac);
    function ciz() {
      const A = ADAY[k];
      const S = sutun(E, A);
      const ok = sifir(S[0]);
      const e = A[2] === 0 ? '' : A[2] === 1 ? 'e^{x}' : 'e^{-x}';
      const hc = (a) => { const q = kirp(a); return sifir(q) ? '0' : e ? (q.length === 1 ? (Math.abs(q[0]) === 1 ? (q[0] < 0 ? '-' : '') : tsay(q[0])) + e : `${q.filter((r) => r).length > 1 ? `(${polT(q)})` : polT(q)}\\,${e}`) : polT(q); };
      sahne();
      const R = sade(S);
      const kal = bas(carpT(R[2], "u''") + carpT(R[1], "u'"));
      let h = `<p>${mat(E.den)} denkleminde ${mat(`y=${/\+/.test(A[3]) ? `(${A[3]})` : A[3]}\\,u`)} yazıldı. Sütun toplamları:</p>` +
        `<table class="k19-tab"><thead><tr><th>${mat('u')}</th><th>${mat("u'")}</th><th>${mat("u''")}</th></tr></thead><tbody><tr><td class="${ok ? 'sifir' : 'kaldi'}">${mat(hc(S[0]))}</td><td class="s1">${mat(hc(S[1]))}</td><td class="s2">${mat(hc(S[2]))}</td></tr></tbody></table>`;
      if (ok) {
        h += `<p class="gr-hukum ok">Aday çözüm: u yok oldu, mertebe düşer</p><p>Kalan denklem ${mat(kal + '=0')}. ${mat("u'=v")} yazınca birinci mertebe olur.</p><p>Buradan bulunan öteki çözüm: ${mat('y_2=' + E.iki[k])}.</p>`;
        const n = Object.keys(E.iki).length;
        if (n > 1) h += `<p class="gr-not">Bu listede denklemin iki çözümü de var. Öteki adayı seçersen bu kez şu anki ${mat('y_1')} çıkar. Hangi çözümle başlarsan başla aynı aileye varırsın.</p>`;
      } else
        h += `<p class="gr-hukum kotu">Aday çözüm değil: u kaldı</p><p>${mat('u')}'nun katsayısı, sol tarafta ${mat('y')} yerine adayı yazınca çıkan ifadedir. Sıfır olmadığı için ${mat('u')} denklemde kalır. ${mat("u'=v")} yazsan bile hem ${mat('u')} hem ${mat('v')} görünür, <b>mertebe düşmez</b>.</p><p class="gr-not">Eğrinin ekseni bir iki noktada kesmesi yetmez. Her ${mat('x')} için sıfır olmalı.</p>`;
      ac.innerHTML = h;
    }
    ciz();
  };

  // ================================================================ 3) y2 = y1·u
  const L2 = (x) => 0.5 * Math.log((1 + x) / (1 - x));
  const CR = [
    { ad: 'y₁ = eˣ (Soru 19.1)', den: "x\\,y''-(x+1)y'+y=0", x: [-2.4, 2.4], y: [-3.5, 4.5], dom: [-2.4, 2.4], x0: 1, adim: 0.2,
      y1: Math.exp, u: (x) => (x + 1) * Math.exp(-x), du: (x) => -x * Math.exp(-x), t: ['e^x', '(x+1)e^{-x}', 'x+1'],
      w: (x) => -x * Math.exp(x), wt: '-x\\,e^{x}', wn: "\\(x=0\\) noktasında \\(W=0\\). Orada \\(y''\\) teriminin katsayısı da sıfır. \\(x>0\\) ya da \\(x<0\\) aralığında \\(W\\) hiç sıfır olmaz." },
    { ad: 'y₁ = cos x (Soru 19.2)', den: "y''+3\\tan x\\,y'+(1+3\\tan^2x)y=0", x: [-1.7, 1.7], y: [-1.6, 1.6], dom: [-1.5, 1.5], x0: 0.8, adim: 0.1,
      y1: Math.cos, u: Math.sin, du: Math.cos, t: ['\\cos x', '\\sin x', '\\sin x\\cos x'], w: (x) => Math.cos(x) ** 3, wt: '\\cos^3x', wn: '\\(-\\frac\\pi2<x<\\frac\\pi2\\) aralığında \\(\\cos x>0\\), \\(W\\) hiç sıfır olmaz.' },
    { ad: 'y₁ = eˣ, çift kök', den: "y''-2y'+y=0", x: [-3, 2], y: [-2.5, 5], dom: [-3, 2], x0: 1, adim: 0.2,
      y1: Math.exp, u: (x) => x, du: () => 1, t: ['e^x', 'x', 'x\\,e^x'], w: (x) => Math.exp(2 * x), wt: 'e^{2x}', wn: 'Üstel fonksiyon hiç sıfır olmaz.' },
    { ad: 'y₁ = x² (Ek 1)', den: "x^2y''-3x\\,y'+4y=0", x: [-0.3, 2.6], y: [-2, 5], dom: [0.05, 2.6], x0: 1.5, adim: 0.05,
      y1: (x) => x * x, u: Math.log, du: (x) => 1 / x, t: ['x^2', '\\ln x', 'x^2\\ln x'], w: (x) => x ** 3, wt: 'x^3', wn: '\\(x>0\\) iken \\(W>0\\).' },
    { ad: 'y₁ = x (Ek 2)', den: "(1-x^2)y''-2x\\,y'+2y=0", x: [-0.15, 1.1], y: [-3, 2], dom: [0.05, 0.98], x0: 0.5, adim: 0.01,
      y1: (x) => x, u: (x) => L2(x) - 1 / x, du: (x) => 1 / (x * x * (1 - x * x)), t: ['x', '\\frac12\\ln\\frac{1+x}{1-x}-\\frac1x', '\\frac x2\\ln\\frac{1+x}{1-x}-1'], w: (x) => 1 / (1 - x * x), wt: '\\frac{1}{1-x^2}', wn: '\\(0<x<1\\) iken \\(W>0\\).' },
  ];
  V.reg.mdCarpim = function (host) {
    const c = G.kart(host, 'İkinci çözüm bir çarpımdır: y₂ = y₁ · u');
    let D = CR[0];
    let mod = 'c';
    let x0 = D.x0;
    let c1 = 1;
    let c2 = -1;
    const u1 = el('div', 'k19-sec');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    CR.forEach((q, i) => s.append(new Option(q.ad, i)));
    s.onchange = () => {
      D = CR[+s.value];
      kur();
      ciz();
    };
    u1.append(s);
    c.append(u1);
    G.secim(c, 'Görünüm', [['c', 'Noktada çarpım'], ['g', 'Genel çözüm']], mod, (v) => ((mod = v), ciz()));
    const g = el('div', 'gr-iki');
    const sol = el('div');
    g.append(sol);
    c.append(g);
    const y2 = (x) => D.y1(x) * D.u(x);
    const sahne = G.sahne(sol, (W) => {
      const P = G.duzlem({ W, H: Math.round(Math.min(380, Math.max(270, W * 0.78))), x: D.x, y: D.y, xadim: D.x[1] - D.x[0] < 2 ? 0.25 : D.x[1] - D.x[0] < 4 ? 0.5 : 1 });
      if (mod === 'c') {
        P.egri(D.u, 'k19-u', D.dom).egri(D.y1, 'ana', D.dom).egri(y2, 'iki', D.dom);
        const [a, b, d] = [D.y1(x0), D.u(x0), y2(x0)];
        P.cizgi([[x0, D.y[0]], [x0, D.y[1]]]);
        const ic = (v) => v > D.y[0] && v < D.y[1];
        if (ic(b)) P.nokta(x0, b, 'ok');
        if (ic(a)) P.nokta(x0, a, 'k19-n1');
        if (ic(d)) P.nokta(x0, d, 'k19-n2');
      } else {
        P.egri(D.y1, '', D.dom).egri(y2, '', D.dom).egri((x) => c1 * D.y1(x) + c2 * y2(x), 'ayk', D.dom);
      }
      return P.svg(mod === 'c' ? 'y1, u ve y2 eğrileri' : 'Genel çözümden seçilen eğri');
    });
    const lej = el('div', 'k19-lej');
    sol.append(lej);
    const r = el('div', 'gr-kaylar');
    sol.append(r);
    let kx;
    const kutu = el('div');
    r.append(kutu);
    const k1 = G.kaydir(r, 'c₁ =', { min: -2, max: 2, step: 0.5, val: c1 }, (v) => ((c1 = v), ciz()));
    const k2 = G.kaydir(r, 'c₂ =', { min: -2, max: 2, step: 0.5, val: c2 }, (v) => ((c2 = v), ciz()));
    const ac = G.canli();
    g.append(ac);
    function kur() {
      x0 = D.x0;
      kutu.innerHTML = '';
      kx = G.kaydir(kutu, 'x =', { min: D.dom[0], max: D.dom[1], step: D.adim, val: x0 }, (v) => ((x0 = v), ciz()));
    }
    function ciz() {
      kutu.style.display = mod === 'c' ? '' : 'none';
      k1.goster(mod === 'g');
      k2.goster(mod === 'g');
      sahne();
      const o = (v) => say(v).replace(',', '{,}').replace('−', '-');
      const pa = (v) => (v < 0 && o(v) !== '0' ? `(${o(v)})` : o(v));
      let h = `<p>Denklem: ${mat(D.den)}</p>`;
      if (mod === 'c') {
        lej.innerHTML = `<span class="l1"><i></i>${mat('y_1=' + D.t[0])}</span><span class="lu"><i></i>${mat('u=' + D.t[1])}</span><span class="l2"><i></i>${mat('y_2=' + D.t[2])}</span>`;
        const [a, b, d, w] = [D.y1(x0), D.u(x0), y2(x0), D.w(x0)];
        h += `<p>${mat(`x=${o(x0)}`)} noktasında:</p>${matd(`y_2=y_1\\cdot u\\approx${o(a)}\\cdot${pa(b)}\\approx${o(d)}`)}`;
        h += Math.abs(b) < 1e-9
          ? `<p class="gr-hukum ara">u = 0, bu yüzden y₂ de 0</p>`
          : b < 0
            ? `<p class="gr-hukum ara">u eksi: y₂, y₁'in ters tarafında</p>`
            : `<p class="gr-hukum ara">u artı: y₂, y₁ ile aynı tarafta</p>`;
        h += `<p>${mat('u')} sabit olsaydı ${mat('y_2')} yalnız ${mat('y_1')}'in katı olurdu. ${mat('u')} eğrisi (kesikli) yatay bir doğru değil, demek ki iki çözüm <b>bağımsız</b>.</p>`;
        h += `<p>Wronskian: ${mat(`W=y_1^2u'=${D.wt}`)}, bu noktada ${mat(`W\\approx${o(w)}`)}.</p><p class="gr-not">${met(D.wn)}</p>`;
      } else {
        lej.innerHTML = `<span class="lk"><i></i>${mat('y=c_1y_1+c_2y_2')}</span><span><i></i>${mat('y_1')} ve ${mat('y_2')}</span>`;
        const p = (q) => (/[+-]/.test(q.replace(/^-/, '').replace(/\{[^{}]*\}/g, '')) ? `\\left(${q}\\right)` : q);
        const f = bas(terim(c1, p(D.t[0])) + terim(c2, p(D.t[2])));
        h += `<p>Genel çözüm ${mat(`y=c_1\\,${p(D.t[0])}+c_2\\,${p(D.t[2])}`)}. Seçtiğin sabitlerle:</p>${matd('y=' + f)}`;
        h += c1 === 0 && c2 === 0
          ? '<p class="gr-hukum ara">İki sabit de 0: aşikâr çözüm y = 0</p>'
          : c2 === 0
            ? '<p class="gr-hukum ara">c₂ = 0: yalnız verilen çözümün katı</p><p>Mertebe düşürmeden önce elindeki tek aile buydu.</p>'
            : c1 === 0
              ? '<p class="gr-hukum ara">c₁ = 0: yalnız bulduğun yeni çözüm</p>'
              : '<p class="gr-hukum ok">İki çözüm birlikte</p><p>Bu eğri ne yalnız y₁\'in ne de yalnız y₂\'nin katıdır. İki başlangıç şartını karşılayabilmek için iki sabit gerekir.</p>';
        h += `<p class="gr-not">Çizilen her eğri denklemin çözümüdür, çünkü denklem lineer ve homojendir (süperpozisyon).</p>`;
      }
      ac.innerHTML = h;
    }
    kur();
    ciz();
  };

  // ================================================================ 4) yöntem seçici
  // t: [tex, etiket]; adımlar: [soru anahtarı, doğru cevap(lar), gerekçe, boyanacak terimler]
  const SR = {
    lin: { ad: 'Lineerlik', s: 'Denklem lineer mi?', o: [['e', 'Lineer'], ['h', 'Lineer değil']] },
    yok: { ad: 'Görünmeyen', s: 'Hangisi hiç görünmüyor?', o: [['y', 'y (bağımlı değişken)'], ['x', 'x (bağımsız değişken)']] },
    kat: { ad: 'Katsayılar', s: 'Katsayılar nasıl?', o: [['s', 'Hepsi sayı'], ['c', 'Kuvvet = türev sayısı'], ['d', 'İkisi de değil']] },
    ipu: { ad: 'İpucu', s: 'Hangi ipucu var?', o: [['1', 'Bir çözüm biliniyor'], ['y', 'y terimi yok']] },
    sag: { ad: 'Sağ taraf', s: 'Sağ taraf nasıl?', o: [['0', 'Sıfır'], ['t', 'Tahmin tablosuna uyuyor'], ['u', 'Tabloya uymuyor']] },
  };
  const Y = [
    { ad: 'y″ − 5y′ + 6y = 0', t: ["y''", '-', '5', "y'", '+', '6', 'y', '=', '0'],
      a: [['lin', 'e', "\\(y\\) ve türevleri birinci kuvvette, birbiriyle çarpılmıyor.", [0, 3, 6]], ['kat', 's', 'Katsayılar \\(1,-5,6\\): hepsi sayı.', [2, 5]], ['sag', '0', 'Sağ taraf \\(0\\), \\(y_p\\) gerekmez.', [8]]],
      y: 'Karakteristik denklem (Konu 16)', i: 'r^2-5r+6=0\\ \\Rightarrow\\ r=2,\\ 3' },
    { ad: 'xy″ − (x+1)y′ + y = 0,  y₁ = eˣ', t: ['x', "y''", '-', '(x+1)', "y'", '+', 'y', '=', '0', ',', 'y_1=e^x'],
      a: [['lin', 'e', 'Katsayılar yalnız \\(x\\)\'e bağlı, \\(y\\) ve türevleri birinci kuvvette.', [1, 4, 6]], ['kat', 'd', '\\(x+1\\) içindeki \\(1\\) düzeni bozuyor. \\(x\\) ile çarpsan \\(x^2+x\\) olur, yine tek kuvvet değil.', [3]], ['ipu', '1', '\\(y_1=e^x\\) soruda verilmiş.', [10]]],
      y: 'Mertebe düşürme: y = y₁u (Bölüm 3)', i: "y=e^xu\\ \\Rightarrow\\ x\\,v'+(x-1)v=0" },
    { ad: 'x²y″ − 6y = ln x²', t: ['x^2', "y''", '-', '6', 'y', '=', '\\ln x^2'],
      a: [['lin', 'e', '\\(\\ln x^2\\) içinde \\(y\\) yok, lineerliği bozmaz.', [1, 4]], ['kat', 'c', '\\(x^2\\) ile \\(y\'\'\\), \\(x^0\\) ile \\(y\\) eşleşiyor. \\(y\'\\) teriminin olmaması düzeni bozmaz.', [0, 3]], ['sag', 't', '\\(\\ln x^2=2t\\): \\(t\\) değişkeninde polinom.', [6]]],
      y: 'Cauchy-Euler, x = eᵗ (Konu 18)', i: '\\ddot y-\\dot y-6y=2t' },
    { ad: 'y″ − 4y′ − 5y = 2x + e⁵ˣ + 1', t: ["y''", '-', '4', "y'", '-', '5', 'y', '=', '2x+e^{5x}+1'],
      a: [['lin', 'e', 'Sol taraf \\(y\\) ve türevlerine göre birinci dereceden.', [0, 3, 6]], ['kat', 's', 'Katsayılar \\(1,-4,-5\\).', [2, 5]], ['sag', 't', 'Polinom ve üstel terim: ikisi de tabloda var. \\(r=5\\) kök olduğu için \\(e^{5x}\\) çakışır, \\(x\\) ile çarpılır.', [8]]],
      y: 'Belirsiz katsayılar (Konu 17)', i: 'y_p=Ax+B+Cx\\,e^{5x}' },
    { ad: 'yy″ + (y′)² = 0', t: ['y', "y''", '+', "(y')^2", '=', '0'],
      a: [['lin', 'h', '\\(y\\,y\'\'\\) çarpımı ve \\((y\')^2\\) var.', [0, 1, 3]], ['yok', 'x', 'Denklemde yalnız \\(y\\), \\(y\'\\) ve \\(y\'\'\\) var. \\(x\\) yok, bu yüzden \\(p\\) fonksiyonu \\(y\\)\'ye bağlı sayılır.', [0, 1, 3]]],
      y: "x yok: y′ = p, y″ = p·dp/dy (Bölüm 6)", i: 'y\\,p\\,\\frac{dp}{dy}+p^2=0' },
    { ad: 'y″ + 4y′ + 4y = e⁻²ˣ/x²', t: ["y''", '+', '4', "y'", '+', '4', 'y', '=', '\\frac{e^{-2x}}{x^2}'],
      a: [['lin', 'e', 'Sol taraf lineer.', [0, 3, 6]], ['kat', 's', 'Katsayılar \\(1,4,4\\).', [2, 5]], ['sag', 'u', '\\(\\frac1{x^2}\\) polinom değil. Türevleri hep yeni kuvvet üretir, tahmin yazılamaz.', [8]]],
      y: 'y₁ karakteristik denklemden, sonra y = y₁u (Ek 4)', i: "y=e^{-2x}u\\ \\Rightarrow\\ u''=\\frac{1}{x^2}" },
    { ad: 'xy″ + y′ = 0', t: ['x', "y''", '+', "y'", '=', '0'],
      a: [['lin', 'e', 'Lineer: katsayılar \\(x\\) ve \\(1\\).', [1, 3]], ['kat', 'cd', 'Bu hâliyle kuvvetler türev sayısından bir eksik. \\(x\\) ile çarpınca \\(x^2y\'\'+xy\'=0\\), yani gizli Cauchy-Euler. İki cevap da savunulur.', [0]], ['ipu', 'y', '\\(y\\) terimi hiç yok, en kısa yol bu.', [1, 3]]],
      y: "y yok: y′ = p (Soru 19.4)", i: "x\\,p'+p=0" },
    { ad: "2y″ − 2xy‴ − (y‴)² = 0", t: ['2', "y''", '-', '2x', "y'''", '-', "(y''')^2", '=', '0'],
      a: [['lin', 'h', '\\((y\'\'\')^2\\) var: en yüksek türev ikinci kuvvette.', [6]], ['yok', 'y', '\\(y\\) de \\(y\'\\) de yok. Görünen en düşük türev \\(y\'\'\\), ona ad verilir.', [1, 4, 6]]],
      y: 'p = y″ (Soru 19.3)', i: "p=x\\,p'+\\tfrac12(p')^2" },
    { ad: 'x³y‴ − x²y″ + xy′ = 0', t: ['x^3', "y'''", '-', 'x^2', "y''", '+', 'x', "y'", '=', '0'],
      a: [['lin', 'e', 'Türevler birinci kuvvette, katsayılar yalnız \\(x\\)\'li.', [1, 4, 7]], ['kat', 'c', '\\(x^3y\'\'\'\\), \\(x^2y\'\'\\), \\(xy\'\\): her terimde eşit.', [0, 3, 6]], ['sag', '0', 'Sağ taraf \\(0\\).', [9]]],
      y: 'Cauchy-Euler, y = xʳ (Konu 18)', i: 'r(r-1)(r-2)-r(r-1)+r=0' },
    { ad: 'x²y″ − 2xy′ + 2y = x⁴eˣ', t: ['x^2', "y''", '-', '2x', "y'", '+', '2', 'y', '=', 'x^4e^x'],
      a: [['lin', 'e', 'Sol taraf lineer.', [1, 4, 7]], ['kat', 'c', '\\(x^2y\'\'\\), \\(xy\'\\), \\(y\\): düzen tam.', [0, 3, 6]], ['sag', 'u', '\\(x=e^t\\) yazınca \\(e^{4t}e^{e^t}\\) çıkar, tahmin yazılamaz.', [9]]],
      y: 'y₁ = x bul, sonra y = xu (Soru 18.6)', i: "y=xu\\ \\Rightarrow\\ u''=x\\,e^x" },
    { ad: 'y″ = 1 + (y′)²', t: ["y''", '=', '1', '+', "(y')^2"],
      a: [['lin', 'h', '\\((y\')^2\\) lineerliği bozar.', [4]], ['yok', 'xy', '\\(x\\) de \\(y\\) de yok, iki yol da çalışır. \\(y\'=p(x)\\) daha kısadır, zincir kuralı istemez.', [0, 4]]],
      y: 'y′ = p(x) (Bölüm 6)', i: '\\frac{dp}{dx}=1+p^2' },
  ];
  V.reg.mdYontem = function (host) {
    const c = G.kart(host, 'Bu denklemi hangi yöntemle çözersin?');
    const u1 = el('div', 'k1-ust');
    const s = el('select');
    s.setAttribute('aria-label', 'Denklem seç');
    Y.forEach((d, i) => s.append(new Option(`${i + 1}. ${d.ad}`, i)));
    s.onchange = () => sec(+s.value);
    u1.append(s);
    G.dugme(u1, 'Sıradaki denklem', () => sec((+s.value + 1) % Y.length));
    const den = el('div', 'k1-den');
    const oz = el('ul', 'k1-ozet');
    const soru = el('div');
    c.append(u1, den, oz, soru);
    let D, i, ver;
    const adi = (a) => SR[a[0]].o.filter((q) => a[1].includes(q[0])).map((q) => q[1]).join(' / ');
    function sec(k) {
      s.value = k;
      D = Y[k];
      i = 0;
      ver = null;
      ciz();
    }
    function ciz(odak) {
      const A = D.a[i];
      const boya = ver !== null ? A[3] : [];
      const kotu = ver !== null && ((A[0] === 'lin' && A[1] === 'h') || (A[0] === 'kat' && A[1] === 'd') || (A[0] === 'sag' && A[1] === 'u'));
      den.innerHTML = D.t.map((q, k) => `<span class="k1-t ${boya.includes(k) ? (kotu ? 'boz' : 'iyi') : ''}">${mat(q)}</span>`).join('');
      oz.innerHTML = D.a.slice(0, i + 1).map((a, k) => `<li class="${k === i ? 'on' : ''}">${k + 1}. ${SR[a[0]].ad}${k < i || ver !== null ? ': <b>' + adi(a) + '</b>' : ''}</li>`).join('');
      soru.innerHTML = '';
      const Q = SR[A[0]];
      soru.append(el('p', 'k1-soru', Q.s));
      const r = el('div', 'k1-sec');
      Q.o.forEach(([v, t]) => {
        const b = G.dugme(r, t, () => ((ver = v), ciz(true)), ver === null ? 'primary-soft' : A[1].includes(v) ? 'dogru' : v === ver ? 'yanlis' : '');
        b.disabled = ver !== null;
      });
      soru.append(r);
      const ac = G.canli();
      soru.append(ac);
      if (ver === null) {
        if (!i) ac.innerHTML = '<p class="gr-not">Önce kendin cevapla. Yanlışsa nedeni ve doğrusu hemen yazılır.</p>';
        return;
      }
      const dg = A[1].includes(ver);
      const son = i === D.a.length - 1;
      ac.innerHTML = `<p class="gr-hukum ${dg ? 'ok' : 'kotu'}">${dg ? 'Doğru' : 'Değil. Doğrusu: ' + adi(A)}</p><p>${met(A[2])}</p>` + (son ? `<p class="gr-hukum ara">Yöntem: ${D.y}</p><p>İlk satır:</p>${matd(D.i)}` : '');
      const b = G.dugme(soru, son ? 'Sıradaki denklem' : 'Sonraki soru', () => {
        if (son) sec((Y.indexOf(D) + 1) % Y.length);
        else {
          i++;
          ver = null;
          ciz();
        }
        soru.querySelector('.k1-sec button').focus({ preventScroll: true });
      }, 'primary');
      if (odak) b.focus({ preventScroll: true });
    }
    sec(0);
  };

  V.K19 = { DN, AD, ADAY, sutun, sade, CR, Y, SR };
})();
